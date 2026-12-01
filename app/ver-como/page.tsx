import Link from "next/link";
import { redirect } from "next/navigation";
import { cerrarSesion, verComo } from "@/app/actions";
import { Marca } from "@/components/Marca";
import { getSessionProfile } from "@/lib/auth";
import type { Profile } from "@/lib/types";

// Solo administradores. Fuera de los portales a propósito: es la pantalla previa a entrar en ellos.
export default async function VerComo({ searchParams }: { searchParams: Promise<{ portal?: string }> }) {
  const s = await getSessionProfile();
  if (!s.user || !s.profile) redirect(s.mfaPendiente ? "/equipo/2fa" : "/equipo/login");
  if (s.profile.rol !== "admin") redirect(s.profile.rol === "cliente" ? "/cliente" : s.profile.rol === "colaborador" ? "/" : "/equipo");
  const portal = (await searchParams).portal === "cliente" ? "cliente" : "colaborador";
  const { supabase } = s;
  const filas: { id: string; titulo: string; detalle: string; etiqueta?: string }[] = [];
  if (portal === "colaborador") {
    const [{ data: ps }, { data: cs }] = await Promise.all([
      supabase.from("profiles").select("id,nombre,email").eq("rol", "colaborador").order("nombre"),
      supabase.from("clientes").select("colaborador_id").is("archivado_at", null),
    ]);
    const n = new Map<string, number>();
    for (const c of cs ?? []) n.set(c.colaborador_id, (n.get(c.colaborador_id) ?? 0) + 1);
    for (const p of (ps ?? []) as Pick<Profile, "id" | "nombre" | "email">[]) filas.push({ id: p.id, titulo: p.nombre ?? p.email, detalle: p.email, etiqueta: `${n.get(p.id) ?? 0} cliente${n.get(p.id) === 1 ? "" : "s"}` });
  } else {
    const [{ data: cs }, { data: fs }] = await Promise.all([
      supabase.from("clientes_directos").select("id,nombre,email,ficha_id,usuario_id").order("nombre"),
      supabase.from("fichas_tipo").select("id,codigo"),
    ]);
    const ficha = new Map((fs ?? []).map((f) => [f.id, f.codigo]));
    for (const c of cs ?? []) filas.push({ id: c.id, titulo: c.nombre, detalle: c.email ?? "Sin correo", etiqueta: `${ficha.get(c.ficha_id) ?? ""} · ${c.usuario_id ? "con acceso" : "sin acceso"}` });
  }
  const tabs = [["colaborador", "Colaboradores"], ["cliente", "Clientes"]] as const;
  return (
    <main className="mx-auto min-h-screen max-w-2xl space-y-5 p-6">
      <Marca className="h-10" />
      <div>
        <h1 className="text-2xl font-bold tracking-[-0.02em]">¿A quién quieres ver?</h1>
        <p className="mt-1 text-sm text-muted">Verás el portal exactamente como lo ve esa persona, en solo lectura. Cada acceso queda registrado.</p>
      </div>
      <nav className="flex gap-2" aria-label="Tipo de portal">
        {tabs.map(([k, t]) => (
          <Link key={k} href={`/ver-como?portal=${k}`} aria-current={portal === k ? "page" : undefined}
            className={portal === k ? "rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-white" : "rounded-full bg-panel px-4 py-1.5 text-sm font-semibold text-muted shadow-card hover:text-ink"}>{t}</Link>
        ))}
      </nav>
      <ul className="tarjeta divide-y divide-line">
        {filas.length === 0 && <li className="p-6 text-center text-sm text-muted">No hay nadie en esta lista todavía.</li>}
        {filas.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate font-bold">{f.titulo}</p>
              <p className="truncate text-xs text-muted">{f.detalle}{f.etiqueta ? ` · ${f.etiqueta}` : ""}</p>
            </div>
            <form action={verComo}>
              <input type="hidden" name="tipo" value={portal} /><input type="hidden" name="id" value={f.id} />
              <button className="btn btn-primary !px-4 !py-1.5">Ver como</button>
            </form>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-line pt-4 text-sm">
        <Link href="/equipo" className="font-semibold text-net-700 underline underline-offset-2">Volver al panel del equipo</Link>
        <form action={cerrarSesion}><button className="font-semibold text-muted underline underline-offset-2">Salir</button></form>
      </div>
    </main>
  );
}
