import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { User } from "@supabase/supabase-js";
import type { Profile } from "@/lib/types";

type Sesion = { supabase: Awaited<ReturnType<typeof createClient>>; user: User | null; profile: Profile | null; mfaPendiente?: boolean };

/** ¿Tiene esta persona una verificación en dos pasos (TOTP) ya confirmada? */
export const tieneDosPasos = (user: Pick<User, "factors">) => (user.factors ?? []).some((f) => f.factor_type === "totp" && f.status === "verified");
/** Interruptor: con MFA_ADMIN_OBLIGATORIO=1 todos los administradores deben activar los dos pasos para entrar. */
export const dosPasosObligatorio = () => process.env.MFA_ADMIN_OBLIGATORIO === "1";

// `cache` evita repetir las consultas de sesión y perfil entre layout y página en la misma petición.
export const getSessionProfile = cache(async (): Promise<Sesion> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null };
  // Cuenta desactivada por un administrador: una sesión que ya estaba abierta deja de valer al instante.
  if (user.banned_until && new Date(user.banned_until).getTime() > Date.now()) return { supabase, user: null, profile: null };
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  const profile = data as Profile | null;
  // Un administrador con dos pasos activados (o con el interruptor obligatorio) solo entra con el segundo factor ya verificado (aal2).
  // Sin él no hay sesión a efectos de la aplicación, tampoco en las acciones del servidor.
  if (profile?.rol === "admin" && (tieneDosPasos(user) || dosPasosObligatorio())) {
    const { data: c } = await supabase.auth.getClaims();
    if ((c?.claims as { aal?: string } | undefined)?.aal !== "aal2") return { supabase, user: null, profile: null, mfaPendiente: true };
  }
  return { supabase, user, profile };
});

/* «Ver como»: un administrador puede ver los portales de colaboradores y de clientes tal como los ve cada persona, solo en lectura.
   La elección va en una cookie que solo el servidor escribe y lee; sin ella, el administrador debe elegir a quién ver. */
export const VER_COMO_COOKIE = "iner_ver_como";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function leerVerComo(): Promise<{ tipo: "colaborador" | "cliente"; id: string } | null> {
  const v = (await cookies()).get(VER_COMO_COOKIE)?.value ?? "";
  const [tipo, id] = v.split(":");
  return (tipo === "colaborador" || tipo === "cliente") && UUID.test(id ?? "") ? { tipo, id } : null;
}

export async function requireColaborador() {
  const s = await getSessionProfile();
  if (!s.user || !s.profile) redirect("/login");
  if (s.profile.rol === "admin") {
    const v = await leerVerComo();
    if (v?.tipo !== "colaborador") redirect("/ver-como?portal=colaborador");
    const { data: obj } = await s.supabase.from("profiles").select("*").eq("id", v.id).eq("rol", "colaborador").maybeSingle();
    if (!obj) redirect("/ver-como?portal=colaborador");
    // Se actúa como el colaborador elegido para leer sus datos; las pantallas ocultan todo lo que escribe.
    return { ...s, user: { id: obj.id } as User, profile: obj as Profile, viendoComo: true as const };
  }
  if (s.profile.rol === "cliente") redirect("/cliente");
  if (s.profile.rol !== "colaborador") redirect("/equipo");
  return { ...s, profile: s.profile, viendoComo: false as const };
}

export async function requireStaff() {
  const s = await getSessionProfile();
  if (!s.user || !s.profile) redirect(s.mfaPendiente ? "/equipo/2fa" : "/equipo/login");
  if (s.profile.rol === "cliente") redirect("/cliente");
  if (s.profile.rol === "colaborador") redirect("/");
  return { ...s, profile: s.profile };
}

/** Cliente directo de INER: solo entra a su propio portal. Un administrador lo ve en solo lectura con «Ver como». */
export async function requireCliente() {
  const s = await getSessionProfile();
  if (!s.user || !s.profile) redirect("/cliente/login");
  if (s.profile.rol === "admin") {
    const v = await leerVerComo();
    if (v?.tipo !== "cliente") redirect("/ver-como?portal=cliente");
    const { data: cli } = await s.supabase.from("clientes_directos").select("id,nombre,email,created_at").eq("id", v.id).maybeSingle();
    if (!cli) redirect("/ver-como?portal=cliente");
    const profile: Profile = { id: cli.id, rol: "cliente", nombre: cli.nombre, email: cli.email ?? "", estado: "activo", created_at: cli.created_at };
    return { ...s, profile, viendoComo: true as const, clienteId: cli.id as string | null };
  }
  if (s.profile.rol !== "cliente") redirect(s.profile.rol === "colaborador" ? "/" : "/equipo");
  return { ...s, profile: s.profile, viendoComo: false as const, clienteId: null as string | null };
}
