import { createServiceClient } from "@/lib/supabase/server";
import { MAX_CUERPO, ORIGEN_APP, calcularCambio, claveConfigurada, claveValida, escrituraAutorizada, extraerCambios, pideAplicar, validarCambio } from "@/lib/integracion";

export const dynamic = "force-dynamic";

const json = (cuerpo: unknown, estado = 200) =>
  Response.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });

type Resultado = {
  origenId: string | null;
  resultado: "se_actualizaria" | "actualizado" | "sin_cambios" | "aun_no_existe" | "rechazado" | "error";
  fase?: { de: number; a: number };
  mwh?: { de: number | null; a: number | null };
  precioMwh?: { de: number | null; a: number | null };
  errores?: string[];
};

/**
 * Cambios posteriores de un expediente que ya es cliente de la plataforma: solo la fase y los MWh.
 *
 * Por defecto SOLO SIMULA (como la ruta de creación). Escribe únicamente con { aplicar: true } y INTEGRACION_ESCRITURA=si
 * en el entorno (si no, pedir aplicar responde 403), usando la función integracion_actualizar_cliente_directo.
 *
 * Reglas: la fase solo avanza (nunca retrocede, para no pisar lo que alguien haya movido a mano) y los MWh se sustituyen
 * cuando llega uno nuevo. Un expediente que todavía no se ha creado en la plataforma responde «aun_no_existe» y se ignora.
 */
export async function POST(req: Request) {
  if (!claveConfigurada(process.env.INTEGRACION_SECRETO)) return json({ error: "Entrada no configurada." }, 503);
  if (!claveValida(req.headers.get("authorization"), process.env.INTEGRACION_SECRETO)) return json({ error: "No autorizado." }, 401);

  if (Number(req.headers.get("content-length") ?? 0) > MAX_CUERPO) return json({ error: "Petición demasiado grande." }, 413);
  let cuerpo: unknown;
  try {
    const texto = await req.text();
    if (texto.length > MAX_CUERPO) return json({ error: "Petición demasiado grande." }, 413);
    cuerpo = JSON.parse(texto);
  } catch {
    return json({ error: "El cuerpo no es JSON válido." }, 400);
  }
  const lote = extraerCambios(cuerpo);
  if (!lote.ok) return json({ error: lote.error }, lote.estado);
  const aplicar = pideAplicar(cuerpo);
  if (aplicar && !escrituraAutorizada(process.env.INTEGRACION_ESCRITURA)) return json({ error: "La escritura no está activada en este entorno." }, 403);

  const validados = lote.items.map(validarCambio);
  const ids = [...new Set(validados.flatMap((v) => (v.ok ? [v.valor.origenId] : [])))];

  // Solo lecturas: a qué cliente corresponde cada expediente y cómo está hoy.
  const clientePorOrigen = new Map<string, { id: string; destino: "mis_clientes" | "cliente_de_colaborador" }>();
  const estado = new Map<string, { fase: number; mwh: number | null; precioMwh: number | null }>();
  try {
    if (ids.length) {
      const supabase = createServiceClient();
      const { data: origenes, error } = await supabase
        .from("integracion_origenes").select("origen_id,cliente_directo_id").eq("origen_app", ORIGEN_APP).in("origen_id", ids);
      if (error) throw error;
      for (const o of origenes ?? []) clientePorOrigen.set(o.origen_id, { id: o.cliente_directo_id, destino: "mis_clientes" });
      const { data: origenesC, error: eo } = await supabase
        .from("integracion_origenes_colaborador").select("origen_id,cliente_id").eq("origen_app", ORIGEN_APP).in("origen_id", ids);
      if (eo) throw eo;
      for (const o of origenesC ?? []) if (!clientePorOrigen.has(o.origen_id)) clientePorOrigen.set(o.origen_id, { id: o.cliente_id, destino: "cliente_de_colaborador" });
      for (const [tabla, destino] of [["clientes_directos", "mis_clientes"], ["clientes", "cliente_de_colaborador"]] as const) {
        const clienteIds = [...new Set([...clientePorOrigen.values()].filter((c) => c.destino === destino).map((c) => c.id))];
        if (!clienteIds.length) continue;
        const { data: clientes, error: e2 } = await supabase.from(tabla).select("id,fase,mwh,precio_mwh").in("id", clienteIds);
        if (e2) throw e2;
        for (const c of clientes ?? []) estado.set(c.id, { fase: Number(c.fase), mwh: c.mwh == null ? null : Number(c.mwh), precioMwh: c.precio_mwh == null ? null : Number(c.precio_mwh) });
      }
    }
  } catch (e) {
    console.error("integracion/expedientes/cambios", e);
    return json({ error: "No se pudo comprobar con la base de datos." }, 502);
  }

  const resultados: Resultado[] = validados.map((v) => {
    if (!v.ok) return { origenId: v.origenId, resultado: "rechazado", errores: v.errores };
    const clienteId = clientePorOrigen.get(v.valor.origenId)?.id;
    const actual = clienteId ? estado.get(clienteId) : undefined;
    if (!actual) return { origenId: v.valor.origenId, resultado: "aun_no_existe" };
    const r = calcularCambio(actual, v.valor);
    return { origenId: v.valor.origenId, resultado: r.cambia ? "se_actualizaria" : "sin_cambios", fase: r.fase, mwh: r.mwh, precioMwh: r.precioMwh };
  });

  if (aplicar) {
    const supabase = createServiceClient();
    const porId = new Map(validados.flatMap((v) => (v.ok ? [[v.valor.origenId, v.valor] as const] : [])));
    for (const r of resultados) {
      if (r.resultado !== "se_actualizaria" || !r.origenId) continue;
      const c = porId.get(r.origenId)!;
      const funcion = clientePorOrigen.get(r.origenId)?.destino === "cliente_de_colaborador" ? "integracion_actualizar_cliente_colaborador" : "integracion_actualizar_cliente_directo";
      const { error } = await supabase.rpc(funcion, {
        p_origen_app: ORIGEN_APP, p_origen_id: c.origenId, p_fase: c.fase, p_mwh: c.mwh, p_precio_mwh: c.precioMwh,
      });
      if (error) { console.error("integracion/expedientes/cambios", c.origenId, error.message); r.resultado = "error"; r.errores = ["No se pudo actualizar el cliente."]; continue; }
      r.resultado = "actualizado";
    }
  }

  const cuenta = (r: Resultado["resultado"]) => resultados.filter((x) => x.resultado === r).length;
  return json({
    simulacion: !aplicar,
    nota: aplicar ? "Escritura real: los clientes «actualizado» ya tienen la fase y los MWh nuevos." : "No se ha escrito nada en la base de datos.",
    resumen: { recibidos: resultados.length, seActualizarian: cuenta("se_actualizaria"), actualizados: cuenta("actualizado"), sinCambios: cuenta("sin_cambios"), aunNoExisten: cuenta("aun_no_existe"), rechazados: cuenta("rechazado"), errores: cuenta("error") },
    resultados,
  });
}
