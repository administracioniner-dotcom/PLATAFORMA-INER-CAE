import { PanelColaborador } from "@/components/vistas/PanelColaborador";
import { AutoRefresh } from "@/components/AutoRefresh";
import { requireColaborador } from "@/lib/auth";
import type { Cambio, ClienteColab } from "@/lib/types";

/** Cambios de fase de sus clientes. El propio colaborador usa la función de la base de datos; un administrador que lo está viendo, la tabla directa. */
async function historialDe(supabase: Awaited<ReturnType<typeof requireColaborador>>["supabase"], colaboradorId: string, viendoComo: boolean) {
  if (!viendoComo) return supabase.rpc("mis_historial");
  const { data: ids } = await supabase.from("clientes").select("id").eq("colaborador_id", colaboradorId);
  return supabase.from("fase_log").select("cliente_id,fase_anterior,fase_nueva,fecha").in("cliente_id", (ids ?? []).map((c) => c.id)).order("fecha", { ascending: false }).limit(500);
}

export default async function Panel({ searchParams }: { searchParams: Promise<{ archivados?: string }> }) {
  const { archivados } = await searchParams;
  const { supabase, profile, viendoComo } = await requireColaborador();
  const [{ data }, { count: sinLeer }, { data: hist }] = await Promise.all([
    supabase.from("mis_clientes").select("*").eq("colaborador_id", profile.id).order("created_at", { ascending: false }),
    supabase.from("mensajes").select("id", { count: "exact", head: true }).eq("colaborador_id", profile.id).eq("leido", false).neq("remitente", "colaborador"),
    historialDe(supabase, profile.id, viendoComo),
  ]);
  return (
    <>
      <AutoRefresh cada={60} />
      <PanelColaborador nombre={profile.nombre ?? profile.email} clientes={(data ?? []) as ClienteColab[]} verArchivados={archivados === "1"} sinLeer={sinLeer ?? 0} historial={(hist ?? []) as Cambio[]} soloLectura={viendoComo} />
    </>
  );
}
