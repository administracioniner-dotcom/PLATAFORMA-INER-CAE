import { iniciarSesion } from "@/app/actions";
import { FormEstado } from "@/components/FormEstado";
import { Submit } from "@/components/Submit";
import { InputContrasena } from "@/components/InputContrasena";
import Link from "next/link";
import { Marca } from "@/components/Marca";
import { ENLACES_LEGALES } from "@/lib/legal";

export function LoginForm({ equipo = false, cliente = false }: { equipo?: boolean; cliente?: boolean }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative flex min-h-[24rem] flex-col justify-between overflow-hidden bg-ink p-8 text-white lg:p-14">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/iner-hero.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[78%_center]" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-ink via-ink/80 to-ink/25" />
        <Marca claro className="relative h-12 self-start" />
        <div className="relative max-w-lg">
          <p className="eyebrow !text-marca">{equipo ? "Equipo INER" : cliente ? "Portal de clientes" : "Portal de colaboradores"}</p>
          <h1 className="text-4xl font-bold leading-[1.1] tracking-[-0.02em] sm:text-5xl">
            {equipo ? <>Panel del <span className="resalte resalte-solido">equipo</span> INER</> : cliente ? <>Sigue tu <span className="resalte resalte-solido">proyecto</span> con Iner</> : <>Tus clientes y tus <span className="resalte resalte-solido">comisiones</span>, en un solo sitio</>}
          </h1>
          <p className="mt-5 text-lg font-light leading-relaxed text-white/90">
            {equipo ? "Gestiona colaboradores, fases de los CAE y pagos." : cliente ? "Mira en qué fase está tu expediente, qué documentos nos faltan y cuándo se te paga." : "Mira en qué fase está cada cliente que nos has pasado y cuánto te corresponde cobrar."}
          </p>
        </div>
      </section>
      <section className="flex flex-col items-center justify-center gap-10 p-6">
        <FormEstado action={iniciarSesion} className="w-full max-w-sm space-y-5">
          <div>
            <h2 className="text-3xl font-bold tracking-[-0.02em]">{equipo ? "Acceso del equipo" : cliente ? "Accede a tu proyecto" : "Entrar"}</h2>
            <p className="mt-1 text-sm text-muted">{equipo ? "Solo administradores." : cliente ? "Con el correo y la contraseña que te dio INER." : "Con el correo y la contraseña que te dio INER."}</p>
          </div>
          <input type="hidden" name="portal" value={equipo ? "equipo" : cliente ? "cliente" : "colaborador"} />
          <div>
            <label className="label" htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Contraseña</label>
            <InputContrasena id="password" name="password" autoComplete="current-password" required />
          </div>
          <Submit className="btn-primary flecha w-full !py-3" pendiente="Entrando…">Entrar</Submit>
          <p className="text-sm text-muted">{cliente ? "¿No recuerdas tu contraseña o no tienes acceso? Escríbenos a info@iner.es o llama al 900 84 84 02." : "¿No recuerdas tu contraseña? Pídesela a tu contacto en INER."}</p>
        </FormEstado>
        <nav aria-label="Información legal" className="flex flex-wrap justify-center gap-x-5 gap-y-0.5 text-xs text-muted">
          {ENLACES_LEGALES.map((e) => <Link key={e.href} href={e.href} className="inline-block py-1 underline-offset-2 hover:text-ink hover:underline">{e.texto}</Link>)}
        </nav>
      </section>
    </main>
  );
}
