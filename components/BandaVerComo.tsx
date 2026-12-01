import Link from "next/link";
import { dejarDeVerComo } from "@/app/actions";

/** Franja que avisa a un administrador de que está viendo el portal de otra persona, solo en lectura. */
export function BandaVerComo({ nombre, portal }: { nombre: string; portal: "colaborador" | "cliente" }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-ink px-4 py-2 text-sm text-white">
      <p><b>Estás viendo el portal como {nombre}</b> <span className="text-white/75">· solo lectura: nada de lo que hagas aquí cambia sus datos</span></p>
      <div className="flex items-center gap-4">
        <Link href={`/ver-como?portal=${portal}`} className="font-semibold underline underline-offset-2">Cambiar</Link>
        <form action={dejarDeVerComo}><button className="rounded-full bg-white px-3.5 py-1 text-xs font-bold text-ink hover:bg-soft">Volver al panel del equipo</button></form>
      </div>
    </div>
  );
}
