# Autenticación del panel (frontend)

Guía para integrar login/registro y rutas protegidas contra el backend de TresAssist.

**Estado actual:** access token JWT (15 minutos) + `refreshToken` opaco con rotación (30 días), recuperación de contraseña y verificación de email.

---

## 1. Endpoints

| Método | Ruta | Auth | Descripción |
|--------|------|------|-------------|
| `POST` | `/api/auth/register` | `inviteToken` en el body | Crea negocio + usuario `OWNER` |
| `POST` | `/api/auth/login` | No | Devuelve access token, refresh token y usuario |
| `POST` | `/api/auth/refresh` | No | Rota el refresh token y devuelve nuevos tokens |
| `POST` | `/api/auth/logout` | No | Revoca el refresh token |
| `POST` | `/api/auth/forgot-password` | No | Envía correo de recuperación (si el email existe) |
| `POST` | `/api/auth/reset-password` | No | Restablece contraseña con token de un solo uso |
| `POST` | `/api/auth/verify-email` | No | Marca el email como verificado |
| `POST` | `/api/auth/resend-verification` | No | Reenvía el correo de verificación |
| `GET` | `/api/users/me` | Bearer | Perfil del usuario autenticado |

El resto del panel (`/api/business`, `/api/catalog`, `/api/conversations`, etc.) también exige Bearer.

---

## 2. Registro

### `POST /api/auth/register` → **201**

La pantalla de alta, la invitación y el `fetch` están en [alta-operador.md](./alta-operador.md).

El registro no usa `X-Operator-Key`. El body incluye `inviteToken` del enlace `/alta?invite=...`. Sin una invitación válida, vigente y sin usar, la respuesta es 400 `INVALID_INVITE`.

**Request**

```json
{
  "inviteToken": "token-del-enlace",
  "email": "dueño@negocio.com",
  "password": "Demo1234!",
  "name": "Ana Pérez",
  "businessName": "Barbería Centro",
  "timezone": "America/Mexico_City",
  "evolutionInstanceName": "barberia-centro"
}
```

- `inviteToken` (obligatorio): token de un solo uso creado en la consola de operador.
- `timezone` (opcional): cualquier zona IANA válida; si se omite usa `America/Mexico_City`.
- `evolutionInstanceName` (opcional): si se omite, el backend autogenera un slug único a partir de `businessName`.

**Response**

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "refreshToken": "opaque-token",
  "user": {
    "id": "clx...",
    "businessId": "clx...",
    "email": "dueño@negocio.com",
    "name": "Ana Pérez",
    "role": "OWNER",
    "emailVerified": false
  }
}
```

Nunca se devuelve `passwordHash`.

### Errores frecuentes

| Status | Código | Cuándo |
|--------|--------|--------|
| 400 | `INVALID_INVITE` | Invitación ausente, vencida o ya usada |
| 400 | `VALIDATION_ERROR` | Body inválido (Zod) |
| 409 | `EMAIL_TAKEN` | Email ya registrado |
| 409 | `EVOLUTION_INSTANCE_TAKEN` | Nombre de instancia Evolution en uso |
| 429 | `RATE_LIMITED` | Demasiados intentos |

---

## 3. Login

### `POST /api/auth/login` → **200**

**Request**

```json
{
  "email": "demo@barberia.test",
  "password": "Demo1234!"
}
```

**Response:** igual que register (`accessToken`, `refreshToken` y `user`, con `emailVerified` según el usuario).

### Errores frecuentes

| Status | Código | Cuándo |
|--------|--------|--------|
| 400 | `VALIDATION_ERROR` | Email inválido o password con menos de 8 caracteres |
| 401 | `INVALID_CREDENTIALS` | Email o password incorrectos (mensaje genérico; no revela si el email existe) |
| 429 | `RATE_LIMITED` | Demasiados intentos |

---

## 4. Política de password

### Registro (obligatorio en backend)

El formulario de registro debe validar **antes** de enviar:

- Mínimo **8** caracteres
- Al menos **una minúscula** (`a-z`)
- Al menos **una mayúscula** (`A-Z`)
- Al menos **un número** (`0-9`)
- Símbolo: **recomendado** en UX, **no obligatorio** en el API

Ejemplo válido: `Demo1234!`, `MiClave99`

### Login

El backend solo exige mínimo 8 caracteres en el body. La contraseña almacenada ya pasó la política de registro.

---

## 5. Access token (Bearer)

Tras login/register, guarda `accessToken` (memoria + `sessionStorage`/`localStorage` según tu criterio de seguridad).

En **todas** las peticiones protegidas:

```http
Authorization: Bearer <accessToken>
```

### Ejemplo con `fetch`

```ts
const res = await fetch(`${API_URL}/api/users/me`, {
  headers: {
    Authorization: `Bearer ${accessToken}`,
  },
});
```

### Errores de auth en rutas protegidas

| Status | Código | Cuándo |
|--------|--------|--------|
| 401 | `UNAUTHORIZED` | Falta header, formato inválido, token expirado/inválido, o usuario inexistente |

---

## 6. Expiración, refresh y correo

El access token dura **15 minutos**. El `refreshToken` es opaco, dura **30 días** y rota en cada refresh: hay que guardar el par nuevo y descartar el anterior.

Guarda `accessToken` y `refreshToken` al hacer login o registro. Si una ruta protegida responde `401` / `UNAUTHORIZED`, llama a refresh antes de mandar al login.

### `POST /api/auth/refresh` → **200**

```json
{ "refreshToken": "opaque-token-actual" }
```

**Response:** el mismo cuerpo que login (`accessToken`, `refreshToken` nuevo y `user`).

| Status | Código | Cuándo |
|--------|--------|--------|
| 401 | `INVALID_REFRESH_TOKEN` | Token ausente, revocado o vencido. Limpiar sesión y ir a login |

### `POST /api/auth/logout` → **200**

```json
{ "refreshToken": "opaque-token-actual" }
```

**Response:** `{ "message": "Sesión cerrada" }`. Revoca ese refresh. Después, borrar los tokens locales.

### `POST /api/auth/forgot-password` → **200**

```json
{ "email": "dueño@negocio.com" }
```

**Response:** `{ "message": "Si el correo existe, recibirás instrucciones para restablecer tu contraseña." }` aunque el email no esté registrado.

### `POST /api/auth/reset-password` → **200**

```json
{ "token": "token-del-enlace", "password": "NuevaClave1" }
```

La contraseña nueva usa la misma política que el registro. **Response:** `{ "message": "Contraseña actualizada correctamente" }`. Los refresh de ese usuario quedan revocados.

| Status | Código | Cuándo |
|--------|--------|--------|
| 400 | `INVALID_ACTION_TOKEN` | Token de un solo uso ausente, usado o vencido (1 hora) |

### `POST /api/auth/verify-email` → **200**

```json
{ "token": "token-del-enlace" }
```

**Response:** `{ "message": "Correo verificado correctamente" }`. El login no exige el correo verificado; `user.emailVerified` pasa a `true`.

El mismo `INVALID_ACTION_TOKEN` aplica si el token no sirve (vence a las 24 horas).

### `POST /api/users/email` → **200**

Autenticado. Pide cambiar el correo de acceso. El login sigue siendo el correo actual hasta que se confirme el enlace.

```json
{ "email": "nuevo@negocio.com", "password": "Demo1234!" }
```

**Response:** `{ "message": "Te enviamos un enlace para confirmar el correo nuevo." }`

`GET /api/users/me` pasa a incluir `pendingEmail` con ese correo. El enlace del correo apunta a `{PANEL_URL}/confirm-email?token=…` y vence a las 24 horas. Un pedido nuevo invalida el enlace anterior.

| Status | Código | Cuándo |
|--------|--------|--------|
| 400 | `EMAIL_UNCHANGED` | El correo nuevo es el actual |
| 401 | `INVALID_CREDENTIALS` | La contraseña no coincide |
| 409 | `EMAIL_TAKEN` | Otro usuario ya usa ese correo, o lo tiene pendiente |

### `POST /api/auth/confirm-email-change` → **200**

```json
{ "token": "token-del-enlace" }
```

**Response:** `{ "message": "Correo actualizado correctamente" }`. El correo de login pasa a ser el pendiente, queda verificado y `pendingEmail` vuelve a `null`.

`INVALID_ACTION_TOKEN` si el token no es de cambio, ya se usó, venció o ya no hay correo pendiente. `EMAIL_TAKEN` si ese correo lo tomó otra cuenta antes de confirmar.

### `POST /api/auth/resend-verification` → **200**

```json
{ "email": "dueño@negocio.com" }
```

**Response:** `{ "message": "Si el correo existe y no está verificado, recibirás un nuevo enlace." }`

Los enlaces de los correos apuntan a `{PANEL_URL}/verify-email?token=…`, `{PANEL_URL}/reset-password?token=…` y `{PANEL_URL}/confirm-email?token=…`. El cliente lee `token` de la query y lo manda en el body.

---

## 7. Rate limits

| Ámbito | Límite | Ventana |
|--------|--------|---------|
| Global `/api/*` | 100 peticiones / IP | 15 min |
| Auth: `register`, `login`, `refresh`, `forgot-password`, `reset-password`, `verify-email`, `confirm-email-change`, `resend-verification`, `POST /api/users/email` | **10** peticiones / IP | 15 min |
| `/api/operator` (solo production) | **20** fallos de `X-Operator-Key` / IP | 15 min |

`POST /api/auth/logout` no tiene el límite de 10. Solo entra en el global de `/api`.

Al superar el límite:

- Status **429**
- Body típico:

```json
{
  "error": {
    "code": "RATE_LIMITED",
    "message": "Demasiados intentos. Intenta de nuevo más tarde."
  }
}
```

**UX:** deshabilitar el botón de login/register unos minutos, mostrar mensaje claro y evitar reintentos automáticos agresivos.

---

## 8. CORS y `PANEL_ORIGIN`

- En **production**, el backend exige `PANEL_ORIGIN` (URL válida, ej. `https://panel.tudominio.com`).
- El origin del panel (protocolo + host + puerto) **debe coincidir** con ese valor.
- En development, si `PANEL_ORIGIN` no está definido, CORS queda permisivo; aun así conviene fijarlo a `http://localhost:5173` (o el puerto de Vite).

Configura en el frontend algo como `VITE_API_URL=http://localhost:3000` y alinea el origen con el backend.

---

## 9. Forma de errores de validación (Zod)

Status **400**, código `VALIDATION_ERROR`:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": {
      "formErrors": [],
      "fieldErrors": {
        "password": [
          "La contraseña debe incluir al menos una letra mayúscula"
        ],
        "email": ["Email inválido"]
      }
    }
  }
}
```

Muestra `fieldErrors` junto a cada input del formulario.

---

## 10. Perfil autenticado

### `GET /api/users/me` → **200**

```json
{
  "id": "clx...",
  "businessId": "clx...",
  "email": "demo@barberia.test",
  "name": "Dueño Demo",
  "role": "OWNER",
  "emailVerified": true,
  "pendingEmail": null
}
```

Útil al montar el panel: validar sesión y cargar `businessId` / `role`.

---

## 11. Checklist de implementación frontend

- [ ] Formulario de registro con validación de password fuerte (min 8 + mayúscula + minúscula + número)
- [ ] Formulario de login (email + password ≥ 8)
- [ ] Guardar `accessToken`, `refreshToken` y `user` (incluye `emailVerified`) tras login/register/refresh
- [ ] Adjuntar `Authorization: Bearer …` en el cliente HTTP
- [ ] Ante `401`/`UNAUTHORIZED`, llamar a `POST /api/auth/refresh` y guardar el par nuevo
- [ ] Ante `INVALID_REFRESH_TOKEN`, limpiar sesión y ir a login
- [ ] Pantallas de verificar correo y de recuperar/restablecer contraseña
- [ ] `POST /api/auth/logout` con el refresh actual y limpiar el almacenamiento local
- [ ] Manejar `VALIDATION_ERROR` con `fieldErrors` en los forms
- [ ] Manejar `INVALID_CREDENTIALS`, `INVALID_INVITE`, `EMAIL_TAKEN`, `EVOLUTION_INSTANCE_TAKEN`, `INVALID_ACTION_TOKEN`
- [ ] Manejar `429` / `RATE_LIMITED` con mensaje amigable
- [ ] `VITE_API_URL` (o equivalente) + origin alineado con `PANEL_ORIGIN` en prod

---

## 12. Lo que aún no existe

- MFA / roles en middleware distinto de lo que ya filtra el token

Cuando existan, se documentarán aparte.
