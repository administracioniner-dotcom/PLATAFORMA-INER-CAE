import { metadatos } from "@/lib/metadatos";

// Es lo que aparece al compartir el enlace (Teams, WhatsApp, correo): sin esto saldría el texto del portal de colaboradores.
export const metadata = metadatos("Portal de clientes · INER", "Sigue tu proyecto con INER: en qué fase está, qué documentos faltan y cuándo se te paga");

export default function ClienteRaiz({ children }: { children: React.ReactNode }) { return children; }
