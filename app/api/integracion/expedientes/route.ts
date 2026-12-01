import { createServiceClient } from "@/lib/supabase/server";
import { MAX_CUERPO, ORIGEN_APP, claveConfigurada, claveValida, escrituraAutorizada, extraerLote, nombreNormalizado, pideAplicar, validarExpediente, type EntradaExpediente } from "@/lib/integracion";

export const dynamic = "force-dynamic";

const json = (cuerpo: unknown, estado = 200) =>
  Response.json(cuerpo, { status: estado, headers: { "Cache-Control": "no-store" } });

type Resultado = {
  origenId: string | null;
  resultado: "se_crearia" | "creado" | "ya_existe" | "posible_duplicado" | "rechazado" | "error";
  destino?: "mis_clientes" | "cliente_de_colaborador";
  /** Nombre del colaborador de la plataforma al que iría o fue el cliente. */
  colaborador?: string;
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
 * Por defecto SOLO SIMULA: valida y responde qué crearía, sin escribir nada (solo lecturas).
 * Escribe únicamente si la llamada trae { aplicar: true } Y el entorno tiene INTEGRACION_ESCRITURA=si; entonces crea cada
 * cliente con la función integracion_crear_cliente_directo (todo o nada por cliente, sin duplicar un origen ya creado).
 * Pedir aplicar sin tener la escritura autorizada responde 403 y no hace nada. Los posibles duplicados por nombre NUNCA se
 * crean solos: esperan a que una persona decida.
 *
 * Antes de crear se avisa de los posibles duplicados por nombre (clientes que ya existen en «Mis clientes» o en un colaborador).
 *
 * Destinos: «Mis clientes» (clientes directos) y cliente de colaborador (tabla clientes). Si el expediente trae el nombre de un
 * colaborador, se busca entre los colaboradores activos de la plataforma (sin mayúsculas ni tildes); si no coincide ninguno, se rechaza.
 * Un cliente de colaborador nace en la fase 0 y se sube a su fase: el disparador de la base avisa al colaborador de las dos cosas.
 * La comisión (porcentaje) queda en el valor por defecto de la tabla. Un expediente ya creado nunca cambia de destino.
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
  const aplicar = pideAplicar(cuerpo);
  if (aplicar && !escrituraAutorizada(process.env.INTEGRACION_ESCRITURA)) return json({ error: "La escritura no está activada en este entorno." }, 403);

  const validados = lote.items.map(validarExpediente);
  const buenos = validados.flatMap((v) => (v.ok ? [v.valor] : []));

  // Lecturas, nunca escrituras: qué fichas existen y qué expedientes ya se crearon antes.
  const fichas = new Map<string, { codigo: string; nombre: string }>();
  const yaCreados = new Map<string, { clienteId: string; destino: "mis_clientes" | "cliente_de_colaborador" }>();
  const colaboradores = new Map<string, { id: string; nombre: string }>();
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
      for (const o of data ?? []) yaCreados.set(o.origen_id, { clienteId: o.cliente_directo_id, destino: "mis_clientes" });
      const { data: dc, error: ec } = await supabase
        .from("integracion_origenes_colaborador").select("origen_id,cliente_id").eq("origen_app", ORIGEN_APP).in("origen_id", ids);
      if (ec) throw ec;
      for (const o of dc ?? []) if (!yaCreados.has(o.origen_id)) yaCreados.set(o.origen_id, { clienteId: o.cliente_id, destino: "cliente_de_colaborador" });
    }
    if (buenos.some((e) => e.colaborador || e.colaboradorId)) {
      const { data, error } = await supabase.from("profiles").select("id,nombre").eq("rol", "colaborador").eq("estado", "activo");
      if (error) throw error;
      for (const c of data ?? []) { const k = nombreNormalizado(String(c.nombre ?? "")); if (k && !colaboradores.has(k)) colaboradores.set(k, { id: c.id, nombre: String(c.nombre) }); }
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
    let colab: { id: string; nombre: string } | undefined;
    if (e.colaboradorId || e.colaborador) {
      colab = e.colaboradorId
        ? [...colaboradores.values()].find((c) => c.id === e.colaboradorId)
        : colaboradores.get(nombreNormalizado(e.colaborador as string));
      if (!colab) errores.push(`colaborador: no existe ningún colaborador activo con ese nombre; el expediente queda en espera.`);
    }
    const previo = yaCreados.get(e.origenId);
    if (previo) return { origenId: e.origenId, resultado: "ya_existe", destino: previo.destino, clienteId: previo.clienteId };
    if (errores.length) return { origenId: e.origenId, resultado: "rechazado", errores };
    const parecido = nombresExistentes.get(nombreNormalizado(e.nombre));
    if (parecido) return { origenId: e.origenId, resultado: "posible_duplicado", destino: colab ? "cliente_de_colaborador" : "mis_clientes", existeEn: parecido, errores: ['Ya hay un cliente con ese nombre. No se crea hasta que una persona decida si es el mismo.'] };
    if (colab) return { origenId: e.origenId, resultado: "se_crearia", destino: "cliente_de_colaborador", colaborador: colab.nombre, fase: e.fase, ficha: f };
    return { origenId: e.origenId, resultado: "se_crearia", destino: "mis_clientes", fase: e.fase, ficha: f };
  });

  if (aplicar) {
    // Escritura real, de uno en uno: cada llamada a la función es todo o nada y un fallo no frena a los demás.
    const supabase = createServiceClient();
    const porId = new Map(buenos.map((e) => [e.origenId, e]));
    for (const r of resultados) {
      if (r.resultado !== "se_crearia" || !r.origenId) continue;
      const e = porId.get(r.origenId)!;
      const colabId = r.destino === "cliente_de_colaborador"
        ? [...colaboradores.values()].find((c) => c.nombre === r.colaborador)?.id
        : undefined;
      const { data, error } = colabId
        ? await supabase.rpc("integracion_crear_cliente_colaborador", {
            p_origen_app: ORIGEN_APP, p_origen_id: e.origenId, p_colaborador_id: colabId, p_nombre: e.nombre,
            p_mwh: e.mwh, p_fase: e.fase, p_precio_mwh: e.precioMwh,
          })
        : await supabase.rpc("integracion_crear_cliente_directo", {
            p_origen_app: ORIGEN_APP, p_origen_id: e.origenId, p_nombre: e.nombre, p_ficha_codigo: e.ficha,
            p_mwh: e.mwh, p_numero: e.numero, p_fase: e.fase, p_precio_mwh: e.precioMwh,
          });
      if (error) { console.error("integracion/expedientes crear", e.origenId, error.message); r.resultado = "error"; r.errores = ["No se pudo crear el cliente."]; continue; }
      const fila = Array.isArray(data) ? data[0] : data;
      r.clienteId = fila?.cliente_id;
      r.resultado = fila?.creado ? "creado" : "ya_existe";
    }
  }

  const cuenta = (r: Resultado["resultado"]) => resultados.filter((x) => x.resultado === r).length;
  return json({
    simulacion: !aplicar,
    nota: aplicar ? "Escritura real: los clientes «creado» ya existen en la plataforma." : "No se ha escrito nada en la base de datos.",
    resumen: { recibidos: resultados.length, seCrearian: cuenta("se_crearia"), creados: cuenta("creado"), yaExisten: cuenta("ya_existe"), posiblesDuplicados: cuenta("posible_duplicado"), rechazados: cuenta("rechazado"), errores: cuenta("error") },
    resultados,
  });
}
