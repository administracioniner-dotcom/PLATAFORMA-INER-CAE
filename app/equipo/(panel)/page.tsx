import { ListaColaboradores, type FilaColab } from "@/components/vistas/ListaColaboradores";
import { AutoRefresh } from "@/components/AutoRefresh";
import { requireStaff } from "@/lib/auth";
import { FASES, alClienteDe, claveMes, comisionDe, ultimosMeses, FASE_FINAL } from "@/lib/utils";
import type { ClienteStaff, Profile } from "@/lib/types";

export default async function Colaboradores({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { q = "", f = "todos" } = await searchParams;
  const { supabase, profile } = await requireStaff();
  const meses = ultimosMeses(6);
  const desde = `${meses[0].clave}-01T00:00:00Z`;
  const [{ data: ps }, { data: cs }, { data: log }] = await Promise.all([
    supabase.from("profiles").select("*").eq("rol", "colaborador").order("nombre"),
    supabase.from("clientes").select("*").is("archivado_at", null),
    supabase.from("fase_log").select("fase_nueva,fecha").gte("fecha", desde),
  ]);
  const avances = FASES.map((_, i) => i).map((f) => meses.map((m) => (log ?? []).filter((l) => l.fase_nueva === f && claveMes(l.fecha) === m.clave).length));
  const clientes = (cs ?? []) as ClienteStaff[];
  const comision = comisionDe;
  const filas: FilaColab[] = ((ps ?? []) as Profile[]).map((p) => {
    const mios = clientes.filter((c) => c.colaborador_id === p.id);
    return {
      p, n: mios.length,
      pendientes: mios.filter((c) => c.pago === "requested").length,
      porCobrar: mios.filter((c) => c.fase === FASE_FINAL && c.pago !== "paid").reduce((a, c) => a + comision(c), 0),
      aClientes: mios.filter((c) => c.fase === FASE_FINAL && c.pago !== "paid").reduce((a, c) => a + alClienteDe(c), 0),
      valor: mios.reduce((a, c) => a + (c.mwh ?? 0) * c.precio_mwh, 0),
      porFase: FASES.map((_, i) => i).map((fase) => mios.filter((c) => c.fase === fase).length),
    };
  }).filter((r) => {
    const t = q.trim().toLowerCase();
    if (t && !(`${r.p.nombre ?? ""} ${r.p.email}`.toLowerCase().includes(t))) return false;
    if (f === "pendientes") return r.pendientes > 0;
    if (f === "invitados") return r.p.estado === "invitado";
    return true;
  });
  const tot = filas.reduce((a, r) => ({ n: a.n + r.n, pend: a.pend + r.pendientes, valor: a.valor + r.valor, porCobrar: a.porCobrar + r.porCobrar, aClientes: a.aClientes + r.aClientes }), { n: 0, pend: 0, valor: 0, porCobrar: 0, aClientes: 0 });
  const conteos = FASES.map((_, i) => i).map((i) => filas.reduce((a, r) => a + r.porFase[i], 0));
  return (
    <>
      <AutoRefresh cada={60} />
      <ListaColaboradores filas={filas} tot={tot} conteos={conteos} q={q} f={f} esAdmin={profile.rol === "admin"} meses={meses.map((m) => m.etiqueta)} avances={avances} />
    </>
  );
}
