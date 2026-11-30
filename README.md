# Portal de colaboradores CAE · INER

Next.js 15 + Tailwind + Supabase (proyecto `portal-colaboradores-cae`, Fráncfort), desplegado en Vercel.

## Variables de entorno (Vercel → Settings → Environment Variables)
| Variable | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto de Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave pública (*publishable*) de Supabase. Es pública por diseño: la seguridad la dan las políticas RLS. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | *(opcionales)* Cuenta de correo para los avisos de mensajes nuevos. `SMTP_PASS` es un secreto. Ver «Avisos de mensajes nuevos». |
| `MFA_ADMIN_OBLIGATORIO` | *(opcional)* Con valor `1`, todos los administradores deben activar la verificación en dos pasos (TOTP) para entrar al panel. Sin ella, es voluntaria; pero quien la activa siempre debe usarla. Se activa en `/equipo/2fa`; otro administrador puede restablecerla desde «Crear colaborador → Gestionar cuenta». |
| `INTEGRACION_SECRETO` | *(opcional)* Clave compartida con otras aplicaciones de INER (hoy, Expedientes CAE) para `/api/integracion/*`. Mínimo 32 caracteres aleatorios. **Solo servidor, marcar como *Sensitive*.** Sin ella esas rutas responden 503 y no aceptan nada. Por defecto solo simulan. |
| `INTEGRACION_ESCRITURA` | *(opcional)* Con el valor `si`, las rutas `/api/integracion/*` pueden escribir cuando la llamada trae `{ "aplicar": true }`. Sin ella (o con otro valor) pedir aplicar responde 403 y no se escribe nada. **Dejarla solo en producción, nunca en la vista previa.** |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → *secret*. **Solo servidor, nunca en el código.** Marcar como *Sensitive*. |

## Cuentas
No se usa el correo para dar de alta ni para recuperar contraseñas:
- Un administrador crea cada cuenta en `/equipo/invitar` ("Crear colaborador") con correo, contraseña y rol, y se la entrega a la persona.
- Si alguien olvida la contraseña, el administrador la cambia desde esa misma pantalla (lista "Cuentas") o desde la ficha del colaborador. Cada cuenta puede cambiar la suya desde "Mi perfil".
- El alta y el cambio de contraseña por un administrador quedan en `audit_log` (sin guardar nunca la contraseña).

## Avisos de mensajes nuevos
Cuando un colaborador escribe en el portal, las cuentas de **administrador** reciben un correo sencillo: «Mensaje nuevo de [colaborador]» con un enlace a la conversación (no incluye el texto del mensaje).
- **Destinatarios:** el correo de cada cuenta con rol administrador (tabla `profiles`); si entra un administrador nuevo, lo recibe sin tocar nada.
- **Si ya estás en el portal, no hay correo:** mientras un administrador tiene abierta la conversación con ese colaborador (pestaña a la vista y ventana en primer plano), su navegador avisa cada 25 s (`presencia_staff`) y no se le escribe. Si están los dos, no se manda nada. A quien está fuera, o en otra pantalla del portal, sí le llega. Si no se puede consultar la presencia, se avisa a todos.
- **Agrupado:** como máximo un correo cada 10 minutos por colaborador; una ráfaga de mensajes genera uno solo (`lib/avisos.ts`, tabla `avisos_mensajes`). Si nadie queda por avisar, no se gasta ese plazo.
- **No avisa** de los mensajes del equipo ni de los avisos automáticos del sistema.
- **Configurarlo:** variables de entorno en Vercel (Production) y nuevo despliegue. Sin ellas, no se envía nada.

| Variable | Google Workspace (Gmail) | Microsoft 365 |
|---|---|---|
| `SMTP_HOST` | `smtp.gmail.com` | `smtp.office365.com` |
| `SMTP_PORT` | `465` | `587` |
| `SMTP_USER` | el buzón que envía, p. ej. `portal@iner.es` | ídem |
| `SMTP_PASS` | contraseña de aplicación (Cuenta de Google → Seguridad → Verificación en dos pasos → Contraseñas de aplicaciones) | contraseña del buzón, con «SMTP autenticado» activado |
| `SMTP_FROM` | *(opcional)* p. ej. `Portal INER <portal@iner.es>`; por defecto, `SMTP_USER` | ídem |

- Si el correo no sale, el mensaje ya está guardado y el siguiente mensaje lo reintenta.
- Con Resend se puede usar `smtp.resend.com`, puerto `465`, usuario `resend` y la clave de API como contraseña, pero para enviar a direcciones de `@iner.es` hay que verificar el dominio.

## Seguridad
- **Registro cerrado en la base de datos:** el disparador `handle_new_user` solo crea perfiles para cuentas con `app_metadata.creada_por_admin = true`, algo que solo se puede escribir con la clave de servidor. El registro público de Supabase no puede crear cuentas aunque esté activo. Recomendado además: Authentication → Sign In / Providers → desactivar *Allow new users to sign up*.
- **RLS en todas las tablas** y permisos mínimos para el rol `authenticated` (sin `TRUNCATE`, sin escritura en vistas ni en auditoría). Los colaboradores solo ven y tocan lo suyo; crear clientes, cambiar fase, MWh, % y marcar pagos es solo del equipo.
- **El navegador nunca habla con Supabase:** todo pasa por el servidor. No hay clientes de Supabase en el frontend, ni `localStorage`, ni contraseñas o tokens en JavaScript. Las cookies de sesión son `httpOnly`.
- **Cabeceras:** CSP estricta, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS (ver `next.config.mjs`).
- **Límite de intentos de acceso** (`lib/intentos.ts`, tabla `intentos_login`): 5 fallos por cuenta desde una misma IP, 20 por IP o 30 por cuenta (ataque distribuido) en 15 minutos bloquean nuevos intentos. Se cuenta con la IP real del visitante porque Supabase, al recibir el login desde Vercel, no la ve. Los fallos se borran a los 7 días.
- **Validación en el servidor** de todos los datos de entrada (longitudes, formatos, rangos) en `app/actions.ts`.
- La exportación a Excel neutraliza fórmulas (`=`, `+`, `-`, `@`).

## Rutas
- Colaborador: `/login`, `/` (panel), `/mensajes`, `/perfil`, `/soporte`
- Equipo: `/equipo/login`, `/equipo`, `/equipo/colaboradores/[id]` (alta de clientes y pagos), `/equipo/mensajes`, `/equipo/perfil`, `/equipo/invitar` (solo admin), `/equipo/exportar` (CSV para Excel), `/equipo/mis-clientes` (clientes que lleva INER directamente), `/equipo/mis-clientes/fichas` (solo admin: fichas y sus documentos)

## Mis clientes y fichas
Los clientes que INER lleva directamente (sin colaborador ni cuenta) están en `clientes_directos`: nombre, ficha, MWh, precio por MWh (100 € por defecto), fase y cobro. Todo el equipo los ve y los edita; el cobro solo se marca con el CAE expedido.

Cada **ficha** (`fichas_tipo`, por ejemplo RES060 o RES080) es una lista de documentos (`fichas_documento`) que escribe y ordena un administrador en `/equipo/mis-clientes/fichas`: grupo (carpeta), nombre, ayuda, «depende de» (no se marca si no está marcado el anterior) y «pide fecha y avisa a los N años» (para la fecha de la factura). Lo marcado como listo de cada cliente está en `clientes_directos_docs`. RLS: el equipo lee y marca; solo un administrador cambia fichas.

El rol siempre lo decide el servidor según la cuenta (tabla `profiles`), no la URL.
