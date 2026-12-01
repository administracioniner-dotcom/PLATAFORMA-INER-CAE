import { cambiarMiContrasena, guardarNombre } from "@/app/actions";
import { Avatar } from "@/components/Avatar";
import { FormEstado } from "@/components/FormEstado";
import { Kpi } from "@/components/Fase";
import { InputContrasena } from "@/components/InputContrasena";
import { Submit } from "@/components/Submit";
import { fecha } from "@/lib/utils";

export function Perfil({ nombre, email, rol, desde, datos, puedeEditarNombre, soloLectura = false }: {
  nombre: string | null; email: string; rol: string; desde: string; puedeEditarNombre: boolean; datos?: { etiqueta: string; valor: string; tono?: "ink" | "batt" | "net" }[]; soloLectura?: boolean;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <section className="tarjeta flex flex-wrap items-center gap-5 p-6 sm:p-8">
        <Avatar nombre={nombre ?? email} tamano="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-bold tracking-[-0.02em]">{nombre ?? email}</h1>
          <p className="text-muted">{email}</p>
          <p className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full bg-ink px-3 py-1 text-white">{rol}</span>
            <span className="rounded-full bg-soft px-3 py-1 text-muted">Con INER desde {fecha(desde)}</span>
          </p>
        </div>
      </section>

      {datos && (
        <section className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          {datos.map((d) => <Kpi key={d.etiqueta} etiqueta={d.etiqueta} valor={d.valor} tono={d.tono} />)}
        </section>
      )}

      {puedeEditarNombre && !soloLectura ? (
        <FormEstado action={guardarNombre} className="tarjeta space-y-4 p-6">
          <h2 className="text-xl font-bold">Tu nombre</h2>
          <p className="text-sm text-muted">Es el que se muestra en el portal y en los mensajes.</p>
          <div className="max-w-md">
            <label className="label" htmlFor="nombre">Nombre</label>
            <input id="nombre" name="nombre" required maxLength={120} defaultValue={nombre ?? ""} className="input" />
          </div>
          <Submit className="btn-primary" pendiente="Guardando…">Guardar nombre</Submit>
        </FormEstado>
      ) : (
        <section className="tarjeta p-6">
          <h2 className="text-xl font-bold">Tu nombre</h2>
          <p className="mt-2 text-lg font-semibold">{nombre ?? email}</p>
          <p className="mt-1 text-sm text-muted">Es el nombre con el que INER te registra y te paga la comisión. Si necesitas cambiarlo, escríbenos desde Mensajes.</p>
        </section>
      )}

      {soloLectura ? (
        <p className="rounded-xl bg-soft p-4 text-sm text-muted">Vista de solo lectura: el cambio de contraseña no aparece porque no es tu cuenta.</p>
      ) : (
      <FormEstado action={cambiarMiContrasena} className="tarjeta space-y-4 p-6">
        <h2 className="text-xl font-bold">Cambiar contraseña</h2>
        <p className="text-sm text-muted">Escribe la actual y elige una nueva de al menos 10 caracteres.</p>
        <div className="max-w-md space-y-4">
          <div><label className="label" htmlFor="actual">Contraseña actual</label><InputContrasena id="actual" name="actual" autoComplete="current-password" required /></div>
          <div><label className="label" htmlFor="password">Contraseña nueva</label><InputContrasena id="password" name="password" autoComplete="new-password" minLength={10} required /></div>
          <div><label className="label" htmlFor="password2">Repite la nueva</label><InputContrasena id="password2" name="password2" autoComplete="new-password" minLength={10} required /></div>
        </div>
        <Submit className="btn-primary" pendiente="Cambiando…">Cambiar contraseña</Submit>
        <p className="text-xs text-muted">Si no recuerdas la actual, pide a INER que te asigne una nueva.</p>
      </FormEstado>
      )}
    </div>
  );
}
