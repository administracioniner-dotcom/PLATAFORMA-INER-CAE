import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Panel del equipo · INER",
  description: "Gestión de colaboradores, clientes, fases y pagos CAE",
  robots: { index: false, follow: false },
};

export default function EquipoRaiz({ children }: { children: React.ReactNode }) { return children; }
