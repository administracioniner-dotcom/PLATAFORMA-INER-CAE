import { createServiceClient } from "@/lib/supabase/server";
import { MAX_CUERPO, ORIGEN_APP, claveConfigurada, claveValida, extraerLote, nombreNormalizado, validarExpediente, type EntradaExpediente } from "@/lib/integracion";

export const dynamic = "force-dynamic";

const json = (cuerpo: unknown, estado = 200) =>
  Response.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });

type Resultado = {
  origenId: string | null;
  resultado: "se_crearia" | "ya_existe" | "posible_duplicado" | "rechazado";
  destino?: "mis_clientes";
  fase?: number;
  ficha?: { codigo: string; nombre: string };
  clienteId?: string;
  /** Si ya hay un cliente con el mismo nombre (sin mayúsculas ni tildes): dónde. No se crea hasta que una persona lo decida. */
  existeEn?: "mis_clientes" | "cliente_de_colaborador";
  errores?: string[];
};

/**
 * Recibe expedientes de Expedientes CAE (Centro de control).
 *
 * PASO 2 DEL PLAN: SOLO SIMULACIÓN. Esta ruta valida y responde qué crearía, pero no escribe nada en la base de datos:
 * solo hace lecturas. La escritura llegará en su propio paso, detrás de un interruptor aparte, usando la función
 * integracion_crear_cliente_directo (ya aplicada en la base de datos).
 *
 * Antes de crear se avisa de los posibles duplicados por nombre (clientes que ya existen en «Mis clientes» o en un colaborador).
 *
 * Primera versión: solo clientes directos («Mis clientes»). Un expediente con colaborador se rechaza hasta que ese
 * destino exista, porque crear un cliente de colaborador envía un mensaje automático al colaborador y le aplica una comisión por defecto.
 *
 * Seguridad: no usa la sesión de la plataforma (el middleware deja pasar /api/integracion) y se protege con una clave
 * compartida en INTEGRACION_SECRETO. Sin clave configurada responde 503 y no acepta nada.
 */
export async function POST(req: Request) {
  if (!claveConfigurada(process.env.INTEGRACION_SECRETO)) return json({ error: "Entrada no configurada." }, 503);
  if (!claveValida(req.headers.get("authorization"), process.env.INTEGRACION_SECRETO)) return json({ error: "No autorizado." }, 401);

  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > MAX_CUERPO) return json({ error: "Petición demasiado grande." }, 413);
  let cuerpo: unknown;
  try {
    const texto = await req.text();
    if (texto.length > MAX_CUERPO) return json({ error: "Petición demasiado grande." }, 413);
    cuerpo = JSON.parse(texto);
  } catch {
    return json({ error: "El cuerpo no es JSON válido." }, 400);
  }
  const lote = extraerLote(cuerpo);
  if (!lote.ok) return json({ error: lote.error }, lote.estado);

  const validados = lote.items.map(validarExpediente);
  const buenos = validados.flatMap((v) => (v.ok ? [v.valor] : []));

  // Lecturas, nunca escrituras: qué fichas existen y qué expedientes ya se crearon antes.
  const fichas = new Map<string, { codigo: string; nombre: string }>();
  const yaCreados = new Map<string, string>();
  const nombresExistentes = new Map<string, "mis_clientes" | "cliente_de_colaborador">();
  try {
    const supabase = createServiceClient();
    const codigos = [...new Set(buenos.map((e) => e.ficha))];
    if (codigos.length) {
      const { data, error } = await supabase.from("fichas_tipo").select("codigo,nombre").in("codigo", codigos);
      if (error) throw error;
      for (const f of data ?? []) fichas.set(f.codigo, f);
    }
    const ids = [...new Set(buenos.map((e) => e.origenId))];
    if (ids.length) {
      const { data, error } = await supabase
        .from("integracion_origenes").select("origen_id,cliente_directo_id").eq("origen_app", ORIGEN_APP).in("origen_id", ids);
      if (error) throw error;
      for (const o of data ?? []) yaCreados.set(o.origen_id, o.cliente_directo_id);
    }
    // Nombres que ya existen, para avisar de posibles duplicados. Se lee por páginas porque Supabase da como máximo 1.000 filas por consulta.
    for (const [tabla, donde] of [["clientes_directos", "mis_clientes"], ["clientes", "cliente_de_colaborador"]] as const) {
      for (let desde = 0; desde < 20000; desde += 1000) {
        const { data, error } = await supabase.from(tabla).select("nombre").order("nombre").range(desde, desde + 999);
        if (error) throw error;
        for (const c of data ?? []) { const k = nombreNormalizado(String(c.nombre ?? "")); if (k && !nombresExistentes.has(k)) nombresExistentes.set(k, donde); }
        if (!data || data.length < 1000) break;
      }
    }
  } catch (e) {
    console.error("integracion/expedientes", e);
    return json({ error: "No se pudo comprobar con la base de datos." }, 502);
  }

  const vistos = new Set<string>();
  const resultados: Resultado[] = validados.map((v) => {
    if (!v.ok) return { origenId: v.origenId, resultado: "rechazado", errores: v.errores };
    const e: EntradaExpediente = v.valor;
    const errores: string[] = [];
    if (vistos.has(e.origenId)) errores.push("origenId repetido en esta misma llamada.");
    vistos.add(e.origenId);
    const f = fichas.get(e.ficha);
    if (!f) errores.push(`ficha: no existe ningún tipo de ficha con el código «${e.ficha}».`);
    if (e.colaboradorId) errores.push("colaboradorId: de momento solo se crean clientes directos; el expediente queda en espera.");
    if (errores.length) return { origenId: e.origenId, resultado: "rechazado", errores };
    const previo = yaCreados.get(e.origenId);
    if (previo) return { origenId: e.origenId, resultado: "ya_existe", destino: "mis_clientes", clienteId: previo };
    const parecido = nombresExistentes.get(nombreNormalizado(e.nombre));
    if (parecido) return { origenId: e.origenId, resultado: "posible_duplicado", destino: "mis_clientes", existeEn: parecido, errores: ['Ya hay un cliente con ese nombre. No se crea hasta que una persona decida si es el mismo.'] };
    return { origenId: e.origenId, resultado: "se_crearia", destino: "mis_clientes", fase: e.fase, ficha: f };
  });

  const cuenta = (r: Resultado["resultado"]) => resultados.filter((x) => x.resultado === r).length;
  return json({
    simulacion: true,
    nota: "No se ha escrito nada en la base de datos.",
    resumen: { recibidos: resultados.length, seCrearian: cuenta("se_crearia"), yaExisten: cuenta("ya_existe"), posiblesDuplicados: cuenta("posible_duplicado"), rechazados: cuenta("rechazado") },
    resultados,
  });
}
