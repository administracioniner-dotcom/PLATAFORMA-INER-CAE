import { getSessionProfile } from "@/lib/auth";
import { FASES } from "@/lib/utils";
import type { ClienteStaff, Profile } from "@/lib/types";

const PAGO = { none: "Sin solicitar", requested: "Solicitado", paid: "Pagado" } as const;
// Un texto que empiece por = + - @ lo ejecutaría Excel como fórmula; se antepone una comilla para que sea solo texto.
const seguro = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const celda = (v: string | number | null) => `"${seguro(String(v ?? "")).replace(/"/g, '""')}"`;
const decimal = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));
const dia = (s: string | null) => (s ? s.slice(0, 10) : "");

/** CSV con todos los clientes (activos y archivados), listo para abrir en Excel. Solo equipo. */
export async function GET() {
  const { supabase, profile } = await getSessionProfile();
  if (!profile || profile.rol === "colaborador") return new Response("No autorizado", { status: 403 });
  const [{ data: ps }, { data: cs }] = await Promise.all([
    supabase.from("profiles").select("*").eq("rol", "colaborador").order("nombre"),
    supabase.from("clientes").select("*").order("created_at"),
  ]);
  const colab = new Map(((ps ?? []) as Profile[]).map((p) => [p.id, p]));
  const filas = [["Colaborador", "Correo", "Cliente", "Fase", "MWh", "Precio (€/MWh)", "% colaborador", "Importe total (€)", "A pagar al cliente (€)", "Comisión (€)", "Pago", "Alta", "Archivado"]];
  for (const c of (cs ?? []) as ClienteStaff[]) {
    const p = colab.get(c.colaborador_id);
    const importe = c.mwh == null ? null : Math.round(c.mwh * c.precio_mwh * 100) / 100;
    const comision = c.mwh == null ? null : Math.round(c.mwh * c.precio_mwh * c.pct) / 100;
    const alCliente = importe == null || comision == null ? null : Math.round((importe - comision) * 100) / 100;
    filas.push([p?.nombre ?? "", p?.email ?? "", c.nombre, FASES[c.fase], decimal(c.mwh), decimal(c.precio_mwh), decimal(c.pct), decimal(importe), decimal(alCliente), decimal(comision), PAGO[c.pago], dia(c.created_at), dia(c.archivado_at)] as string[]);
  }
  // BOM + punto y coma: Excel en español lo abre con tildes y columnas bien separadas.
  const csv = "﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="clientes-iner-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
