import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Entrada de otras aplicaciones de INER (hoy, Expedientes CAE del Centro de control).
 * Sin dependencias de Next ni de Supabase para poder probarlo solo.
 */

/** Mismos límites que las pantallas de la plataforma (app/actions.ts). */
export const MAX_NOMBRE = 200;
export const MAX_MWH = 1_000_000;
/** Tope del precio por MWh: el mismo que la restricción de la tabla clientes_directos. */
export const MAX_PRECIO = 100_000;
export const MAX_NUMERO = 60;
export const MAX_COLABORADOR = 80;
/** Expedientes que se aceptan en una sola llamada. */
export const MAX_LOTE = 50;
/** Tamaño máximo del cuerpo de la petición, en bytes. */
export const MAX_CUERPO = 100_000;
export const MIN_CLAVE = 32;
/** Nombre con el que esta entrada apunta el origen en integracion_origenes. */
export const ORIGEN_APP = "expedientes-cae";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_ORIGEN = /^[A-Za-z0-9_.-]{1,80}$/;
/** Como fichas_tipo.codigo en la base de datos: único y de 40 caracteres como máximo. */
const CODIGO_FICHA = /^[A-Za-z0-9_.\- ]{1,40}$/;

/** True si hay una clave configurada y es lo bastante larga. Sin ella la entrada queda cerrada. */
export const claveConfigurada = (esperada: string | undefined): boolean => !!esperada && esperada.length >= MIN_CLAVE;

/** Compara la clave recibida (cabecera «Authorization: Bearer …») con la esperada, sin dar pistas por el tiempo que tarda. */
export function claveValida(cabecera: string | null, esperada: string | undefined): boolean {
  if (!claveConfigurada(esperada)) return false;
  const m = /^Bearer (.+)$/.exec(cabecera ?? "");
  if (!m) return false;
  const a = createHash("sha256").update(m[1]).digest();
  const b = createHash("sha256").update(esperada as string).digest();
  return timingSafeEqual(a, b);
}

export type EntradaExpediente = {
  /** Identificador estable del expediente en la aplicación de origen. Evitará duplicados cuando se escriba. */
  origenId: string;
  nombre: string;
  numero: string | null;
  mwh: number | null;
  /** Precio por MWh del cliente (€/MWh). Si no llega, la plataforma deja el valor por defecto (100). */
  precioMwh: number | null;
  /** Código del tipo de ficha (fichas_tipo.codigo). */
  ficha: string;
  /** Solo si el expediente tiene colaborador; si no, es un cliente directo de INER («Mis clientes»). */
  colaboradorId: string | null;
  /** Nombre del colaborador (Expedientes solo conoce el nombre). La plataforma lo busca entre sus colaboradores activos. */
  colaborador: string | null;
  /** Fase en la que nace el cliente: 0 «Cálculo de CAEs» … 5 «CAE expedido». Por defecto 0. */
  fase: number;
};

/** Nombre para comparar: sin mayúsculas, sin tildes y con los espacios y signos reducidos a un espacio. */
export const nombreNormalizado = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9ñ]+/g, " ").trim();

export type Validacion = { ok: true; valor: EntradaExpediente } | { ok: false; origenId: string | null; errores: string[] };

const esTexto = (v: unknown): v is string => typeof v === "string";
const limpio = (v: unknown): string => (esTexto(v) ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "");

/** Valida un expediente recibido. Nunca lanza: devuelve los motivos del rechazo, uno por problema. */
export function validarExpediente(x: unknown): Validacion {
  const errores: string[] = [];
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;

  const origenId = esTexto(o.origenId) && ID_ORIGEN.test(o.origenId) ? o.origenId : null;
  if (!origenId) errores.push("origenId: obligatorio, solo letras, números, punto, guion y guion bajo (máximo 80).");

  const nombre = limpio(o.nombre);
  if (!nombre) errores.push("nombre: obligatorio.");
  else if (nombre.length > MAX_NOMBRE) errores.push(`nombre: no puede superar ${MAX_NOMBRE} caracteres.`);

  let numero: string | null = null;
  if (o.numero !== undefined && o.numero !== null && o.numero !== "") {
    numero = limpio(o.numero);
    if (!numero || numero.length > MAX_NUMERO) errores.push(`numero: hasta ${MAX_NUMERO} caracteres.`);
  }

  let mwh: number | null = null;
  if (o.mwh !== undefined && o.mwh !== null && o.mwh !== "") {
    if (typeof o.mwh !== "number" || !Number.isFinite(o.mwh) || o.mwh < 0 || o.mwh > MAX_MWH) errores.push("mwh: un número entre 0 y 1.000.000.");
    else mwh = o.mwh;
  }
  let precioMwh: number | null = null;
  if (o.precioMwh !== undefined && o.precioMwh !== null && o.precioMwh !== "") {
    if (typeof o.precioMwh !== "number" || !Number.isFinite(o.precioMwh) || o.precioMwh < 0 || o.precioMwh > MAX_PRECIO) errores.push("precioMwh: un número entre 0 y 100.000.");
    else precioMwh = o.precioMwh;
  }

  const ficha = esTexto(o.ficha) ? o.ficha.trim() : "";
  if (!ficha) errores.push("ficha: obligatoria. Sin ficha el expediente no se envía.");
  else if (!CODIGO_FICHA.test(ficha)) errores.push("ficha: código no válido.");

  let colaboradorId: string | null = null;
  if (o.colaboradorId !== undefined && o.colaboradorId !== null && o.colaboradorId !== "") {
    if (!esTexto(o.colaboradorId) || !UUID.test(o.colaboradorId)) errores.push("colaboradorId: debe ser un identificador válido.");
    else colaboradorId = o.colaboradorId.toLowerCase();
  }

  let colaborador: string | null = null;
  if (o.colaborador !== undefined && o.colaborador !== null && o.colaborador !== "") {
    const c = limpio(o.colaborador);
    if (!c || c.length > MAX_COLABORADOR) errores.push(`colaborador: hasta ${MAX_COLABORADOR} caracteres.`);
    else colaborador = c;
  }

  let fase = 0;
  if (o.fase !== undefined && o.fase !== null) {
    if (typeof o.fase !== "number" || !Number.isInteger(o.fase) || o.fase < 0 || o.fase > 5) errores.push("fase: un número entero entre 0 y 5.");
    else fase = o.fase;
  }

  if (errores.length) return { ok: false, origenId, errores };
  return { ok: true, valor: { origenId: origenId as string, nombre, numero, mwh, precioMwh, ficha, colaboradorId, colaborador, fase } };
}

/** Comprueba la forma del cuerpo: { expedientes: [...] } con entre 1 y MAX_LOTE elementos. */
export function extraerLote(cuerpo: unknown): { ok: true; items: unknown[] } | { ok: false; estado: number; error: string } {
  const lista = cuerpo && typeof cuerpo === "object" ? (cuerpo as { expedientes?: unknown }).expedientes : undefined;
  if (!Array.isArray(lista) || lista.length === 0) return { ok: false, estado: 400, error: "Se esperaba { expedientes: [ … ] } con al menos un expediente." };
  if (lista.length > MAX_LOTE) return { ok: false, estado: 413, error: `Como máximo ${MAX_LOTE} expedientes por llamada.` };
  return { ok: true, items: lista };
}

/* ---------- cambios posteriores: solo fase y MWh ---------- */

export type CambioExpediente = { origenId: string; fase: number | null; mwh: number | null; precioMwh: number | null };
export type ValidacionCambio = { ok: true; valor: CambioExpediente } | { ok: false; origenId: string | null; errores: string[] };

/** Valida un cambio recibido: el identificador de origen y, al menos, la fase o los MWh. Nunca lanza. */
export function validarCambio(x: unknown): ValidacionCambio {
  const errores: string[] = [];
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const origenId = typeof o.origenId === "string" && ID_ORIGEN.test(o.origenId) ? o.origenId : null;
  if (!origenId) errores.push("origenId: obligatorio, solo letras, números, punto, guion y guion bajo (máximo 80).");

  let fase: number | null = null;
  if (o.fase !== undefined && o.fase !== null) {
    if (typeof o.fase !== "number" || !Number.isInteger(o.fase) || o.fase < 0 || o.fase > 5) errores.push("fase: un número entero entre 0 y 5.");
    else fase = o.fase;
  }
  let mwh: number | null = null;
  if (o.mwh !== undefined && o.mwh !== null) {
    if (typeof o.mwh !== "number" || !Number.isFinite(o.mwh) || o.mwh < 0 || o.mwh > MAX_MWH) errores.push("mwh: un número entre 0 y 1.000.000.");
    else mwh = o.mwh;
  }
  let precioMwh: number | null = null;
  if (o.precioMwh !== undefined && o.precioMwh !== null) {
    if (typeof o.precioMwh !== "number" || !Number.isFinite(o.precioMwh) || o.precioMwh < 0 || o.precioMwh > MAX_PRECIO) errores.push("precioMwh: un número entre 0 y 100.000.");
    else precioMwh = o.precioMwh;
  }
  if (fase === null && mwh === null && precioMwh === null && !errores.length) errores.push("Hace falta la fase, los MWh o el precio por MWh.");
  if (errores.length) return { ok: false, origenId, errores };
  return { ok: true, valor: { origenId: origenId as string, fase, mwh, precioMwh } };
}

/** Comprueba la forma del cuerpo: { cambios: [...] } con entre 1 y MAX_LOTE elementos. */
export function extraerCambios(cuerpo: unknown): { ok: true; items: unknown[] } | { ok: false; estado: number; error: string } {
  const lista = cuerpo && typeof cuerpo === "object" ? (cuerpo as { cambios?: unknown }).cambios : undefined;
  if (!Array.isArray(lista) || lista.length === 0) return { ok: false, estado: 400, error: "Se esperaba { cambios: [ … ] } con al menos un cambio." };
  if (lista.length > MAX_LOTE) return { ok: false, estado: 413, error: `Como máximo ${MAX_LOTE} cambios por llamada.` };
  return { ok: true, items: lista };
}

/**
 * Qué pasaría con un cliente ya creado. Mismas reglas que la función de la base de datos integracion_actualizar_cliente_directo:
 * la fase solo avanza (nunca retrocede, para no pisar lo que alguien haya movido a mano) y los MWh se sustituyen cuando llega uno nuevo
 * (si no llega ninguno, se conserva el que hay).
 */
export function calcularCambio(actual: { fase: number; mwh: number | null; precioMwh: number | null }, c: CambioExpediente) {
  const fase = Math.max(actual.fase, c.fase ?? actual.fase);
  const mwh = c.mwh ?? actual.mwh;
  const precioMwh = c.precioMwh ?? actual.precioMwh;
  return { fase: { de: actual.fase, a: fase }, mwh: { de: actual.mwh, a: mwh }, precioMwh: { de: actual.precioMwh, a: precioMwh }, cambia: fase !== actual.fase || mwh !== actual.mwh || precioMwh !== actual.precioMwh };
}

/**
 * Escritura real: solo si la llamada lo pide ({ aplicar: true }) Y la variable INTEGRACION_ESCRITURA vale «si».
 * Sin la variable, las rutas solo simulan (y pedir aplicar responde 403). Dos interruptores a propósito: la petición
 * dice qué quiere hacer; la variable, si este entorno está autorizado a escribir (la vista previa no lo estará).
 */
export const pideAplicar = (cuerpo: unknown): boolean =>
  !!cuerpo && typeof cuerpo === "object" && (cuerpo as { aplicar?: unknown }).aplicar === true;
export const escrituraAutorizada = (valor: string | undefined): boolean => valor === "si";
