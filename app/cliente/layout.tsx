import type { Metadata } from "next";

// Es lo que aparece al compartir el enlace (Teams, WhatsApp, correo): sin esto saldría el texto del portal de colaboradores.
export const metadata: Metadata = {
  title: "Portal de clientes · INER",
  description: "Sigue tu proyecto con INER: en qué fase está, qué documentos faltan y cuándo se te paga",
  robots: { index: false, follow: false },
};

export default function ClienteRaiz({ children }: { children: React.ReactNode }) { return children; }
