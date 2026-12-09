# Alta de un negocio (pantalla de operador)

Pantalla tuya, fuera del menú del panel del cliente. Sirve para dar de alta un negocio cuando cierras una venta. El dueño de ese negocio entra después por el login normal.

La clave de operador no va en el código, ni en una variable `VITE_`, ni en el body. La escribes en un campo de esta pantalla. La página puede guardarla en memoria mientras la pestaña sigue abierta. Al cerrarla, se olvida.

## Petición

`POST /api/auth/register`

```http
POST /api/auth/register
Content-Type: application/json
X-Operator-Key: <clave que escribiste en la pantalla>
```

```json
{
  "email": "dueno@negocio.com",
  "password": "Demo1234",
  "name": "Ana Pérez",
  "businessName": "Barbería Centro",
  "timezone": "America/Mexico_City",
  "evolutionInstanceName": "barberia-centro"
}
```

| Campo | Obligatorio | Regla |
| --- | --- | --- |
| `email` | sí | Correo válido. Es el login del dueño. |
| `password` | sí | Mínimo 8 caracteres, con una minúscula, una mayúscula y un número. |
| `name` | sí | Nombre del dueño. |
| `businessName` | sí | Nombre del negocio. |
| `timezone` | no | Zona IANA. Si se omite, el backend usa `America/Mexico_City`. |
| `evolutionInstanceName` | no | Nombre de la instancia de Evolution. Si se omite, el backend arma un slug único a partir de `businessName`. |

Ejemplo con `fetch`:

```ts
const response = await fetch(`${apiBase}/api/auth/register`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Operator-Key": operatorKey,
  },
  body: JSON.stringify({
    email,
    password,
    name,
    businessName,
    timezone,
  }),
});
```

`operatorKey` sale del campo de la pantalla. `apiBase` es el origen del API (`http://localhost:3000` en local).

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

Esa sesión es del dueño recién creado, no tuya. No la guardes como sesión del panel. El backend además le manda el correo de verificación a ese `email`.

Muestra el alta como hecha y deja el formulario listo para el siguiente negocio. La clave de operador puede seguir en memoria.

## Errores

El cuerpo de error es `{ "error": { "code", "message" } }`. En validación también viene `error.details`.

| Status | Código | Qué hacer en la pantalla |
| --- | --- | --- |
| 401 | `OPERATOR_UNAUTHORIZED` | La clave falta o no coincide. Pide que la vuelva a escribir. |
| 400 | `VALIDATION_ERROR` | Muestra los campos inválidos. La contraseña no cumplió la regla o el correo no es válido. |
| 409 | `EMAIL_TAKEN` | Ese correo ya tiene cuenta. |
| 409 | `EVOLUTION_INSTANCE_TAKEN` | Ese nombre de instancia ya existe. Omite el campo o usa otro. |
| 429 | `RATE_LIMITED` | Demasiados intentos. El límite es 10 cada 15 minutos en las rutas de auth. |

## Qué no hacer

- No pongas la clave en el repositorio del frontend.
- No la mandes en la URL ni en el body.
- No uses el access token de un negocio para esta petición. Esta ruta no acepta `Authorization: Bearer`.

Cuando el alta responde 201, el QR se pide aparte. El contrato está en [qr-evolution.md](./qr-evolution.md).
