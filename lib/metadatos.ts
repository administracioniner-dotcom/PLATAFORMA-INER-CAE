import type { Metadata } from "next";

/** Dirección pública del portal: hace falta para que la imagen de la vista previa tenga dirección completa. */
export const URL_PORTAL = "https://plataforma-iner-cae.vercel.app";

/**
 * Título, descripción e imagen que se ven al compartir un enlace (Teams, WhatsApp, correo).
 * Cada portal debe definir los suyos: si solo lo hace el raíz, los demás heredan los del portal de colaboradores.
 */
export function metadatos(titulo: string, descripcion: string): Metadata {
  return {
    title: titulo,
    description: descripcion,
    robots: { index: false, follow: false },
    openGraph: { title: titulo, description: descripcion, siteName: "INER", type: "website", locale: "es_ES", images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "INER" }] },
    twitter: { card: "summary_large_image", title: titulo, description: descripcion, images: ["/og.jpg"] },
  };
}
