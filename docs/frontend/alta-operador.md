# Alta de un negocio

El dueño crea su cuenta en `/alta` con un enlace de invitación. Elige su correo y su contraseña en su dispositivo. El QR de WhatsApp no aparece en esa pantalla.

La consola de operador vive en `/operador`. Ahí se crea la invitación, se ven los negocios, se cargan horarios y servicios, se genera el QR y se puede encender el bot. Esa consola pide `X-Operator-Key`. No se enlaza desde la home ni desde el login.

## Crear invitación

`POST /api/operator/invites`

```http
POST /api/operator/invites
X-Operator-Key: <clave de operador>
```

Respuesta **201**:

```json
{
  "inviteUrl": "https://panel.tudominio.com/alta?invite=...",
  "expiresAt": "2027-01-03T22:00:00.000Z"
}
```

La invitación dura 7 días y se usa una sola vez. El token en claro solo viaja en `inviteUrl`.

## Registro del dueño

`POST /api/auth/register`

```http
POST /api/auth/register
Content-Type: application/json
```

```json
{
  "inviteToken": "token-del-enlace",
  "email": "dueno@negocio.com",
  "password": "Demo1234",
  "name": "Ana Pérez",
  "businessName": "Barbería Centro",
  "timezone": "America/Mexico_City"
}
```

| Campo | Obligatorio | Regla |
| --- | --- | --- |
| `inviteToken` | sí | Token de la query `invite` del enlace. |
| `email` | sí | Correo válido. Es el login del dueño. |
| `password` | sí | Mínimo 8 caracteres, con una minúscula, una mayúscula y un número. |
| `name` | sí | Nombre del dueño. |
| `businessName` | sí | Nombre del negocio. |
| `timezone` | no | Zona IANA. Si se omite, el backend usa `America/Mexico_City`. |
| `evolutionInstanceName` | no | Si se omite, el backend arma un slug único a partir de `businessName`. |

Esta ruta no usa `X-Operator-Key` ni Bearer.

## Respuesta 201

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "refreshToken": "opaque-token",
  "user": {
    "id": "clx...",
    "businessId": "clx...",
    "email": "dueno@negocio.com",
    "name": "Ana Pérez",
    "role": "OWNER",
    "emailVerified": false
  }
}
```

La pantalla `/alta` guarda esa sesión y entra al panel. El backend manda el correo de verificación.

## Errores del registro

| Status | Código | Qué hacer en la pantalla |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Muestra los campos inválidos. |
| 400 | `INVALID_INVITE` | La invitación falta, vencío o ya se usó. |
| 409 | `EMAIL_TAKEN` | Ese correo ya tiene cuenta. |
| 409 | `EVOLUTION_INSTANCE_TAKEN` | Ese nombre de instancia ya existe. |
| 429 | `RATE_LIMITED` | Demasiados intentos. El límite es 10 cada 15 minutos. |

## Consola

Todas estas rutas piden `X-Operator-Key`. En production, 20 claves inválidas o ausentes desde la misma IP en 15 minutos responden `429 RATE_LIMITED`. El uso con la clave correcta no consume ese cupo.

| Método | Ruta | Uso |
| --- | --- | --- |
| `GET` | `/api/operator/businesses` | Lista negocios |
| `GET` | `/api/operator/businesses/:businessId` | Settings y horarios |
| `PATCH` | `/api/operator/businesses/:businessId` | Actualiza datos y horarios |
| `PATCH` | `/api/operator/businesses/:businessId/bot` | Enciende o apaga el bot |
| `GET` | `/api/operator/businesses/:businessId/catalog` | Catálogo |
| `POST` | `/api/operator/businesses/:businessId/catalog/import` | Importa servicios |
| `GET` | `/api/operator/businesses/:businessId/staff` | Personal |
| `POST` | `/api/operator/businesses/:businessId/staff` | Agrega personal |
| `GET` | `/api/operator/businesses/:businessId/whatsapp` | Estado, sin QR |

El QR se pide con `POST /api/operator/whatsapp/connection`. El contrato está en [qr-evolution.md](./qr-evolution.md).
