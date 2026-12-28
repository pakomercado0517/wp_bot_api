# API del panel — guía para frontend

Documento de integración del dashboard del dueño con el backend de TresAssist.  
Base URL local típica: `http://localhost:3000`

---

## 1. Contexto de la aplicación

TresAssist es un backend multi-tenant para negocios que atienden clientes por **WhatsApp** (vía Evolution API).

| Pieza                 | Rol                                                                               |
| --------------------- | --------------------------------------------------------------------------------- |
| WhatsApp + Evolution  | Canal donde el cliente habla con el bot (menú, catálogo, citas, handoff a humano) |
| Backend Express       | Webhook, lógica del bot, agenda y **API REST del panel** bajo `/api`              |
| Panel (este frontend) | UI para el dueño/staff: ver chats, configurar negocio, catálogo y control del bot |

Cada usuario autenticado pertenece a **un** `businessId`. Ese id **nunca** se envía en el body ni en el query: el servidor lo toma del JWT. Un usuario del negocio A no puede leer ni modificar datos del negocio B.

### Qué hace el bot (WhatsApp), no el panel

Desde el celular el cliente puede:

1. Ver catálogo
2. Agendar cita (servicio → persona, si hay más de una → día → slot → confirmación)
3. Consultar horario / ubicación / pagos
4. Pedir hablar con una persona (handoff)

El panel **no** envía mensajes a WhatsApp todavía. Sí puede:

- Ver conversaciones y mensajes
- Tomar el control de un chat (`HUMAN_HANDLING`) o devolverlo al bot (`BOT_HANDLING`)
- Apagar/prender el bot del negocio
- Editar textos del negocio, horarios, catálogo y personal
- Ver las citas de un día, agrupadas en la UI por persona
- Ver el libro de reservaciones de un rango de fechas
- Cancelar una cita (no se avisa por WhatsApp)

### Fuera de alcance actual del panel

- Enviar mensajes humanos a WhatsApp desde la UI
- Crear o reprogramar citas desde el panel (las crea el bot)
- WebSockets / SSE (hay que hacer polling o recargar)

---

## 2. Requisitos para que funcione

### Backend

1. PostgreSQL con migraciones aplicadas
2. Backend en marcha (`pnpm dev`, puerto `3000` por defecto)
3. Usuario dueño existente (seed o registro)

**Cuenta demo (tras `pnpm prisma:seed`):**

| Campo    | Valor                |
| -------- | -------------------- |
| Email    | `demo@barberia.test` |
| Password | `Demo1234!`          |

### CORS

- En **production**, `PANEL_ORIGIN` es **obligatorio** (URL válida, ej. `https://panel.tudominio.com`)
- En development/test es opcional: si está definida, el backend solo acepta ese origen; si no, CORS queda permisivo
- El origin del panel (protocolo + host + puerto) debe coincidir con `PANEL_ORIGIN`

Configura en el frontend la URL del API (ej. `VITE_API_URL=http://localhost:3000`) y alinea `PANEL_ORIGIN` en producción (y conviene fijarlo también en local, ej. `http://localhost:5173`).

### Rate limit

| Ámbito                               | Límite                 | Ventana |
| ------------------------------------ | ---------------------- | ------- |
| Global `/api/*`                      | 100 peticiones / IP    | 15 min  |
| Auth: `register`, `login`, `refresh`, `forgot-password`, `reset-password`, `verify-email`, `resend-verification` | **10** peticiones / IP | 15 min  |
| `/api/operator` (solo production)     | **20** fallos de `X-Operator-Key` / IP | 15 min  |
| `POST /api/operator/whatsapp/connection` | 120 peticiones / IP | 15 min  |

`POST /api/auth/logout` solo entra en el límite global de `/api`.

`/api/operator` no entra en el límite global de 100. En production, 20 respuestas `401 OPERATOR_UNAUTHORIZED` desde la misma IP bloquean 15 minutos. Las peticiones con clave válida no consumen ese cupo.

No aplica al webhook. Ante exceso → **429** con `RATE_LIMITED` (detalle en [auth.md](./auth.md)).

### Content-Type

Todas las peticiones con body: `Content-Type: application/json`.

---

## 3. Autenticación

> Guía completa (password, errores, rate limits, CORS, checklist): **[auth.md](./auth.md)**.

### Flujo

1. `POST /api/auth/login` o `POST /api/auth/register`
2. Guardar `accessToken` y `refreshToken` (memory + `sessionStorage`/`localStorage`, según política del equipo)
3. En cada ruta protegida: header

```http
Authorization: Bearer <accessToken>
```

4. El access token expira en **15 minutos**. Ante `401` con código `UNAUTHORIZED`, llamar a `POST /api/auth/refresh` con `{ "refreshToken" }`, guardar el par nuevo (el refresh rota y dura 30 días) y reintentar. Si el refresh responde `INVALID_REFRESH_TOKEN`, limpiar sesión y redirigir a login.

### Password (resumen)

- **Register:** mínimo 8 caracteres, con mayúscula, minúscula y número (símbolo recomendado, no obligatorio).
- **Login:** el body exige mínimo 8 caracteres; el mensaje de fallo es genérico (`INVALID_CREDENTIALS`).

### Rutas públicas vs protegidas

| Públicas                              | Protegidas (requieren Bearer) |
| ------------------------------------- | ----------------------------- |
| `POST /api/auth/login`                | `GET /api/users/me`           |
| `POST /api/auth/refresh`              | Todo `/api/conversations/*`   |
| `POST /api/auth/logout`               | Todo `/api/business/*`        |
| `POST /api/auth/forgot-password`      | Todo `/api/catalog/*`         |
| `POST /api/auth/reset-password`       |                               |
| `POST /api/auth/verify-email`         |                               |
| `POST /api/auth/resend-verification`  |                               |
| `GET /health`                         |                               |

`POST /api/auth/register` no usa el Bearer del panel. Exige un `inviteToken` válido en el body.

---

## 4. Forma de errores

Cualquier error de negocio o auth responde JSON así:

```json
{
  "error": {
    "code": "CODIGO_ESTABLE",
    "message": "Texto legible para UI o logs"
  }
}
```

Validación Zod (body/params inválidos) → **400**:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": {}
  }
}
```

`details` es el resultado de `ZodError.flatten()` (campos `formErrors` / `fieldErrors`).

Ruta inexistente → **404** con `code: "NOT_FOUND"`.

### Códigos útiles para la UI

| code                       | HTTP | Cuándo                                          |
| -------------------------- | ---- | ----------------------------------------------- |
| `UNAUTHORIZED`             | 401  | Sin token, token inválido/expirado              |
| `INVALID_CREDENTIALS`      | 401  | Login fallido (no revela si el email existe)    |
| `EMAIL_TAKEN`              | 409  | Registro con email ya usado                     |
| `EVOLUTION_INSTANCE_TAKEN` | 409  | `evolutionInstanceName` ya existe               |
| `RATE_LIMITED`             | 429  | Demasiados intentos en `/api`, en auth (límite de 10) o 20 fallos de `X-Operator-Key` en production |
| `INVALID_REFRESH_TOKEN`    | 401  | Refresh ausente, revocado o vencido. Ir a login |
| `VALIDATION_ERROR`         | 400  | Body/params inválidos                           |
| `USER_NOT_FOUND`           | 404  | `/users/me` si el usuario ya no existe          |
| `CONVERSATION_NOT_FOUND`   | 404  | Chat de otro negocio o id inexistente           |
| `BUSINESS_NOT_FOUND`       | 404  | Negocio no encontrado                           |
| `CATALOG_ITEM_NOT_FOUND`   | 404  | Ítem de otro negocio o inexistente              |
| `CATALOG_ITEM_IN_USE`      | 409  | Borrar servicio con citas asociadas             |
| `STAFF_NOT_FOUND`          | 404  | Persona de otro negocio o inexistente           |
| `APPOINTMENT_NOT_FOUND`    | 404  | Cita de otro negocio o inexistente              |
| `STAFF_IN_USE`             | 409  | Borrar persona con citas asociadas              |
| `CLOSURE_NOT_FOUND`        | 404  | Día cerrado de otro negocio o inexistente       |
| `CLOSURE_DATE_TAKEN`       | 409  | Esa fecha ya está cerrada                       |
| `OPERATOR_UNAUTHORIZED`    | 401  | Clave de operador ausente o incorrecta          |
| `PAYMENT_NOT_FOUND`        | 404  | Pago de otro negocio o inexistente              |
| `PAYMENT_REFERENCE_TAKEN`  | 409  | Referencia SPEI ya registrada                   |
| `PAYMENT_ALREADY_VOIDED`   | 409  | El pago ya estaba anulado                       |
| `PAYMENT_NOT_VOIDABLE`     | 409  | La vigencia cambió después de ese pago          |
| `INTERNAL_ERROR`           | 500  | Error no controlado                             |

**Recomendación:** ramificar la UI por `error.code`, no solo por status HTTP.

---

## 5. Fechas y tipos especiales

- Fechas (`createdAt`, `updatedAt`, `lastMessageAt`, etc.) llegan como **ISO 8601** en JSON (UTC).
- `price` del catálogo es **string** con dos decimales (ej. `"250.00"`), no number. Al crear/editar se envía como **number**.
- `weekday` del horario: `0` = domingo … `6` = sábado.
- Horas `opensAt` / `closesAt`: string `"HH:mm"` (24 h).
- Comida opcional del día: `breakStartsAt` y `breakEndsAt`, ambas `"HH:mm"` o ambas ausentes/`null`. Deben cumplir `opensAt < breakStartsAt < breakEndsAt < closesAt`. El receso es del negocio y el bot no ofrece huecos en ese tramo.

---

## 6. Enums

```ts
type UserRole = "OWNER" | "STAFF";

type HandoffStatus = "BOT_HANDLING" | "HUMAN_HANDLING" | "RESOLVED";

type FlowStep =
  | "MENU"
  | "CATALOG"
  | "CATALOG_DETAIL"
  | "BOOK_SERVICE"
  | "BOOK_DATE"
  | "BOOK_SLOT"
  | "BOOK_CONFIRM"
  | "MY_APPOINTMENTS"
  | "APPOINTMENT_ACTION"
  | "CANCEL_CONFIRM"
  | "RESCHEDULE_DATE"
  | "RESCHEDULE_SLOT"
  | "RESCHEDULE_CONFIRM";

type MessageAuthor = "CUSTOMER" | "BOT" | "HUMAN";
type MessageDirection = "INBOUND" | "OUTBOUND";
```

Para la bandeja de chats, el estado operativo principal es `handoffStatus`:

- `BOT_HANDLING` → el bot responde
- `HUMAN_HANDLING` → silencio del bot; el humano atiende (hoy desde WhatsApp Business / número del negocio)
- `RESOLVED` → existe en el modelo; el panel actual no lo asigna en take/return

---

## 7. Endpoints

### 7.1 Auth

Detalle completo (política de password, rate limits, expiración, checklist): **[auth.md](./auth.md)**.

#### `POST /api/auth/register` → **201**

Crea negocio + usuario `OWNER` en una transacción. Exige `inviteToken` en el body. Sin una invitación válida responde 400 `INVALID_INVITE`. El detalle está en [auth.md](./auth.md).

**Body**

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

- `password`: mínimo 8 + mayúscula + minúscula + número (símbolo recomendado, no obligatorio)
- `timezone`: opcional; cualquier zona IANA válida (default `America/Mexico_City`)
- `evolutionInstanceName`: opcional; si se omite, el backend autogenera un slug único (ej. `barberia-centro-4f9a`)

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

Nunca se devuelve `passwordHash`. Errores típicos: `VALIDATION_ERROR`, `EMAIL_TAKEN`, `EVOLUTION_INSTANCE_TAKEN`, `RATE_LIMITED`.

#### `POST /api/auth/login` → **200**

**Body**

```json
{
  "email": "demo@barberia.test",
  "password": "Demo1234!"
}
```

**Response:** igual que register (`accessToken`, `refreshToken` y `user.emailVerified`).

Errores típicos: `VALIDATION_ERROR`, `INVALID_CREDENTIALS`, `RATE_LIMITED`.

---

### 7.2 Usuario

#### `GET /api/users/me` → **200**

Perfil del token actual.

```json
{
  "id": "clx...",
  "businessId": "clx...",
  "email": "demo@barberia.test",
  "name": "Dueño Demo",
  "role": "OWNER",
  "emailVerified": true
}
```

Útil al arrancar la app (validar sesión) o tras F5.

---

### 7.3 Conversaciones

#### `GET /api/conversations` → **200**

Lista del negocio, ordenada por actividad (`lastMessageAt` desc).

```json
[
  {
    "id": "clx...",
    "handoffStatus": "BOT_HANDLING",
    "flowStep": "MENU",
    "lastMessageAt": "2026-03-27T03:10:00.000Z",
    "createdAt": "2026-03-27T02:00:00.000Z",
    "customer": {
      "id": "clx...",
      "name": "Cliente",
      "phoneNumber": "52155..."
    },
    "appointment": {
      "id": "clx...",
      "startsAt": "2026-04-07T16:00:00.000Z",
      "endsAt": "2026-04-07T16:30:00.000Z",
      "status": "CONFIRMED",
      "serviceName": "Corte clásico",
      "staffName": "Luis"
    }
  }
]
```

`appointment` es la próxima cita `PENDING` o `CONFIRMED` del cliente (`startsAt` desde ahora, en UTC). Si no tiene una activa hacia adelante, es la última cita por `startsAt`, con cualquier estado. Si nunca agendó, es `null`.

#### `GET /api/conversations/:id/messages` → **200**

Mensajes del chat, orden cronológico ascendente.

```json
[
  {
    "id": "clx...",
    "whatsappMessageId": "...",
    "body": "1",
    "author": "CUSTOMER",
    "direction": "INBOUND",
    "createdAt": "2026-03-27T03:10:00.000Z"
  },
  {
    "id": "clx...",
    "whatsappMessageId": "...",
    "body": "*Catálogo*\n...",
    "author": "BOT",
    "direction": "OUTBOUND",
    "createdAt": "2026-03-27T03:10:01.000Z"
  }
]
```

Si el id no pertenece al negocio del token → **404** `CONVERSATION_NOT_FOUND`.

#### `POST /api/conversations/:id/handoff/take` → **200**

Pone el chat en `HUMAN_HANDLING` (el bot deja de responder en ese chat).

```json
{
  "id": "clx...",
  "handoffStatus": "HUMAN_HANDLING",
  "flowStep": "MENU",
  "lastMessageAt": "2026-03-27T03:10:00.000Z"
}
```

Sin body.

#### `POST /api/conversations/:id/handoff/return` → **200**

Devuelve el chat a `BOT_HANDLING` (no resetea `flowStep`).

```json
{
  "id": "clx...",
  "handoffStatus": "BOT_HANDLING",
  "flowStep": "MENU",
  "lastMessageAt": "2026-03-27T03:10:00.000Z"
}
```

Sin body.

**Nota:** si el cliente eligió “hablar con una persona” en WhatsApp, el chat ya queda en `HUMAN_HANDLING`. Desde el panel se usa `return` para reactivar el bot en ese chat. El plazo del negocio (default 45 minutos, entre 30 y 60) también lo devuelve a `BOT_HANDLING` al cumplirse, aunque el cliente no escriba. Si el cliente escribe después de ese plazo y el barrido aún no corrió, el webhook hace lo mismo.

---

### 7.4 Negocio

#### `GET /api/business` → **200**

Settings + horarios del negocio del usuario. Justo después de `/register`, `hours` viene como `[]` y los textos (`welcomeMessage`, `address`, `mapsUrl`, `paymentMethods`) traen valores iniciales por defecto listos para editarse. `bookingConfirmationNote` llega como `""` hasta que el negocio escriba la nota que WhatsApp agrega al confirmar una cita. `welcomeMessage` es solo el saludo: el bot añade solo las opciones numéricas.

```json
{
  "id": "clx...",
  "name": "Barbería Demo",
  "timezone": "America/Mexico_City",
  "evolutionInstanceName": "barberia-demo",
  "isBotActive": true,
  "welcomeMessage": "¡Hola! Bienvenido...",
  "bookingConfirmationNote": "Llega 10 min antes.",
  "address": "Av. Insurgentes Sur 1234...",
  "mapsUrl": "https://maps.google.com/...",
  "paymentMethods": "Efectivo, transferencia SPEI...",
  "handoffTimeoutMinutes": 45,
  "cleanupMinutes": 0,
  "hours": [
    {
      "id": "clx...",
      "weekday": 1,
      "opensAt": "10:00",
      "closesAt": "19:00",
      "breakStartsAt": "14:00",
      "breakEndsAt": "16:00"
    }
  ]
}
```

#### `PATCH /api/business` → **200**

Actualización parcial. Hay que enviar **al menos un** campo (`timezone`, `welcomeMessage`, `bookingConfirmationNote`, `address`, `mapsUrl`, `paymentMethods`, `handoffTimeoutMinutes`, `cleanupMinutes` o `hours`). Response: mismo shape que `GET`.
`welcomeMessage` tiene entre 1 y 240 caracteres. `bookingConfirmationNote` puede ir vacío y tiene como máximo 160 caracteres.
Para limpiar `address` o `mapsUrl`, puedes enviar `null` o `""` (se normalizan a `""`).
`handoffTimeoutMinutes` es un entero entre 30 y 60. `cleanupMinutes` es un entero entre 0 y 120: minutos de limpieza después de cada cita, los mismos para todos los servicios. `0` no agrega tiempo.

**Body (ejemplos)**

```json
{
  "welcomeMessage": "Bienvenido a la barbería.",
  "address": "Nueva dirección",
  "mapsUrl": "https://maps.google.com/?q=...",
  "paymentMethods": "Efectivo y SPEI",
  "handoffTimeoutMinutes": 45,
  "cleanupMinutes": 10
}
```

```json
{
  "hours": [
    {
      "weekday": 1,
      "opensAt": "10:00",
      "closesAt": "19:00",
      "breakStartsAt": "14:00",
      "breakEndsAt": "16:00"
    },
    { "weekday": 2, "opensAt": "10:00", "closesAt": "19:00" }
  ]
}
```

Si se envía `hours`, **reemplaza** el horario completo del negocio (delete + create en transacción). Weekdays sin duplicar.

`breakStartsAt` y `breakEndsAt` son opcionales y van juntas. Omitirlas o enviar `null` deja el día sin comida. Si llega solo una, o el tramo no queda estrictamente dentro de `opensAt`–`closesAt`, la respuesta es `400` con `VALIDATION_ERROR`. El receso aplica a todo el personal: el bot no ofrece huecos que empiecen o terminen dentro de esa hora.

#### `PATCH /api/business/bot` → **200**

Apaga o prende el bot **de todo el negocio** (no solo un chat).

**Body**

```json
{ "isBotActive": false }
```

**Response**

```json
{
  "id": "clx...",
  "isBotActive": false
}
```

Con `isBotActive: false` el bot no responde en ningún chat; los mensajes entrantes **sí** se guardan y se ven en el panel.

---

### 7.5 Catálogo

Base: `/api/catalog`

| Método   | Ruta      | Status  | Descripción                             |
| -------- | --------- | ------- | --------------------------------------- |
| `GET`    | `/`       | 200     | Lista (orden `sortOrder`, luego nombre) |
| `POST`   | `/`       | 201     | Crear                                   |
| `POST`   | `/import` | 201     | Crear varios servicios de una vez       |
| `GET`    | `/:id`    | 200     | Detalle                                 |
| `PATCH`  | `/:id`    | 200     | Actualizar parcial                      |
| `DELETE` | `/:id`    | **204** | Borrar (sin body)                       |

**Ítem (response)**

```json
{
  "id": "clx...",
  "name": "Corte clásico",
  "description": "Corte de cabello con lavado incluido.",
  "price": "250.00",
  "currency": "MXN",
  "durationMinutes": 30,
  "isAvailable": true,
  "sortOrder": 1,
  "createdAt": "2026-03-27T00:00:00.000Z",
  "updatedAt": "2026-03-27T00:00:00.000Z"
}
```

**Crear — body**

```json
{
  "name": "Corte clásico",
  "description": "Opcional; puede ser null",
  "price": 250,
  "currency": "MXN",
  "durationMinutes": 30,
  "isAvailable": true,
  "sortOrder": 1
}
```

- `price`: number positivo
- `currency`, `isAvailable`, `sortOrder`, `description`: opcionales al crear
- Default de moneda en backend si se omite: `MXN`
- `description` omitido o `null` permitido

**Importar — `POST /api/catalog/import` → 201**

Crea varios servicios y los **agrega** al catálogo actual. No borra ni reemplaza los que ya existen. El `businessId` sale del JWT.

El backend no recibe CSV, Excel ni PDF. El panel parsea la plantilla y manda JSON:

```json
{
  "items": [
    {
      "name": "Corte clásico",
      "description": "Corte con lavado",
      "price": 250,
      "currency": "MXN",
      "durationMinutes": 30,
      "isAvailable": true,
      "sortOrder": 1
    },
    {
      "name": "Barba",
      "price": 150.5,
      "durationMinutes": 20
    }
  ]
}
```

- `items`: arreglo de 1 a 100 servicios
- Cada ítem usa las mismas reglas que `POST /api/catalog`
- Si una fila es inválida, la respuesta es **400** `VALIDATION_ERROR` y no se crea ningún servicio del lote
- Nombres duplicados se permiten
- Response: arreglo de ítems creados, mismo shape que `GET /api/catalog` (`price` como string, ej. `"250.00"`)

Horarios y textos no se importan por esta ruta. Siguen en `PATCH /api/business`.

**Actualizar — body:** al menos un campo de los mismos (parcial).

Solo los servicios con `isAvailable: true` aparecen en el menú de WhatsApp “Ver catálogo”.

---

### 7.6 Personal

Base: `/api/staff`. Contrato para la pantalla: [personal.md](./personal.md).

| Método   | Ruta   | Status  | Descripción                                      |
| -------- | ------ | ------- | ------------------------------------------------ |
| `GET`    | `/`    | 200     | Lista (orden `sortOrder`, luego nombre)          |
| `POST`   | `/`    | 201     | Crear persona que atiende                        |
| `PATCH`  | `/:id` | 200     | Actualizar nombre, `isActive` o `sortOrder`      |
| `DELETE` | `/:id` | **204** | Borrar. 409 `STAFF_IN_USE` si tiene citas        |

El alta de un negocio ya crea una persona con el nombre del dueño. Con una sola persona activa el bot no pregunta con quién. Con dos o más, pregunta y ofrece “Quien esté disponible”. `isActive: false` la oculta del bot y conserva sus citas.

**Persona (response)**

```json
{
  "id": "clx...",
  "name": "Luis",
  "isActive": true,
  "sortOrder": 1,
  "createdAt": "2026-03-27T00:00:00.000Z",
  "updatedAt": "2026-03-27T00:00:00.000Z"
}
```

**Crear — body:** `name` obligatorio. `isActive` y `sortOrder` opcionales.

---

### 7.7 Citas del día

`GET /api/appointments?date=YYYY-MM-DD`

La fecha es un día de pared en la zona del negocio. La respuesta trae las citas de ese día, ordenadas por hora y persona. El frontend agrupa por `staff.id`.

```json
{
  "date": "2026-04-07",
  "appointments": [
    {
      "id": "clx...",
      "startsAt": "2026-04-07T16:00:00.000Z",
      "endsAt": "2026-04-07T16:30:00.000Z",
      "status": "CONFIRMED",
      "staff": { "id": "clx...", "name": "Luis" },
      "service": { "id": "clx...", "name": "Corte clásico" },
      "customer": {
        "id": "clx...",
        "name": "Ana",
        "phoneNumber": "5215512345678"
      }
    }
  ]
}
```

`status` puede ser `PENDING`, `CONFIRMED` o `CANCELLED`.

### 7.8 Libro de reservaciones

`GET /api/appointments/book?from=YYYY-MM-DD&to=YYYY-MM-DD`

`from` y `to` son días de pared en la zona del negocio, inclusive. El rango máximo es 92 días. `from` posterior a `to`, una fecha inválida o un rango más largo responden 400 `VALIDATION_ERROR`.

Query opcional:

- `staffId`: solo esa persona. Si no es del negocio, 404 `STAFF_NOT_FOUND`.
- `status`: `PENDING`, `CONFIRMED` o `CANCELLED`.

La respuesta usa el mismo ítem de la agenda y agrega `createdAt` (UTC). El orden es hora, luego persona.

```json
{
  "from": "2026-04-07",
  "to": "2026-05-07",
  "appointments": [
    {
      "id": "clx...",
      "startsAt": "2026-04-07T16:00:00.000Z",
      "endsAt": "2026-04-07T16:30:00.000Z",
      "status": "CONFIRMED",
      "createdAt": "2026-04-01T18:12:00.000Z",
      "staff": { "id": "clx...", "name": "Luis" },
      "service": { "id": "clx...", "name": "Corte clásico" },
      "customer": {
        "id": "clx...",
        "name": "Ana",
        "phoneNumber": "5215512345678"
      }
    }
  ]
}
```

Para próximas citas, el panel puede pedir desde hoy hasta hoy + 30. Para recientes, un rango hacia atrás. El API no elige esa ventana.

### 7.9 Cancelar una cita

`POST /api/appointments/:id/cancel`

Sin body. Responde 200 con el ítem del libro y `status: "CANCELLED"`. Si ya estaba cancelada, responde 200 con el mismo cuerpo y no vuelve a escribir. Una cita de otro negocio o un id inexistente responden 404 `APPOINTMENT_NOT_FOUND`.

Cancelar libera ese inicio para una reserva nueva. No se envía mensaje por WhatsApp.

---

### 7.11 Días festivos

Cierra una fecha concreta sin cambiar `hours`. Borrar la fila vuelve a abrir ese día. El cierre vale para todo el personal. Las citas ya agendadas no se cancelan y no se avisa por WhatsApp.

`date` es `YYYY-MM-DD` en la zona del negocio (`GET /api/business` → `timezone`). Solo hoy o una fecha futura.

#### `GET /api/closures` → **200**

Arreglo de cierres desde hoy, ordenado por fecha.

```json
[
  { "id": "clx...", "date": "2026-12-25", "label": "Navidad" }
]
```

`label` es `string | null`.

#### `POST /api/closures` → **201**

```json
{ "date": "2026-12-25", "label": "Navidad" }
```

`label` es opcional. Se recorta; vacío o ausente se guarda como `null` (máximo 80 caracteres). Fecha pasada: `400` `VALIDATION_ERROR`. Fecha ya cerrada: `409` `CLOSURE_DATE_TAKEN`.

#### `DELETE /api/closures/:id` → **204**

Sin body. Otro negocio o id inexistente: `404` `CLOSURE_NOT_FOUND`.

---

### 7.10 Health (opcional para el panel)

#### `GET /health`

Comprueba que el proceso responde. No requiere auth. Útil para pantallas de “API caída” en desarrollo. (En el checklist del piloto aún se planea que también verifique la base de datos.)

---

### 7.12 Pagos y vigencia

El dueño consulta `GET /api/business/billing`. El operador registra, anula y ajusta con `X-Operator-Key` bajo `/api/operator/businesses/:businessId`. Contratos, estados y pantallas: `frontend/docs/draft/pagos.md`.

---

## 8. Sugerencias de implementación en el frontend

### Cliente HTTP

```ts
async function api<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  const res = await fetch(`${import.meta.env.VITE_API_URL}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json();
  if (!res.ok) {
    throw data.error; // { code, message, details? }
  }
  return data as T;
}
```

### Pantallas mínimas del MVP

1. **Login** (y opcionalmente registro de negocio)
2. **Inbox** — lista de conversaciones (con `appointment`) + detalle de mensajes
3. **Handoff** — botones take / return según `handoffStatus`
4. **Bot on/off** — switch ligado a `PATCH /api/business/bot`
5. **Settings** — bienvenida, dirección, mapa, pagos, horarios
6. **Catálogo** — CRUD
7. **Personal** — CRUD de quien atiende
8. **Agenda del día** — `GET /api/appointments?date=` agrupada por persona
9. **Libro de reservaciones** — `GET /api/appointments/book` y cancelar con `POST /api/appointments/:id/cancel`

### Multi-tenant

No mandes `businessId` en requests. Si un id de chat/catálogo “no existe” (404), puede ser de otro negocio: no intentes “adivinar”; muestra no encontrado.

### Polling

Sin realtime: refrescar inbox/mensajes cada N segundos mientras la vista esté abierta, o botón “Actualizar”.

---

## 9. Mapa rápido de rutas

```
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/refresh
POST   /api/auth/logout
POST   /api/auth/forgot-password
POST   /api/auth/reset-password
POST   /api/auth/verify-email
POST   /api/auth/resend-verification
GET    /api/users/me

GET    /api/conversations
GET    /api/conversations/:id/messages
POST   /api/conversations/:id/handoff/take
POST   /api/conversations/:id/handoff/return

GET    /api/business
PATCH  /api/business
PATCH  /api/business/bot
GET    /api/business/billing

GET    /api/operator/businesses/:businessId/billing
GET    /api/operator/businesses/:businessId/payments
POST   /api/operator/businesses/:businessId/payments
POST   /api/operator/businesses/:businessId/payments/:paymentId/void
PATCH  /api/operator/businesses/:businessId/subscription

GET    /api/catalog
POST   /api/catalog
POST   /api/catalog/import
GET    /api/catalog/:id
PATCH  /api/catalog/:id
DELETE /api/catalog/:id

GET    /api/staff
POST   /api/staff
PATCH  /api/staff/:id
DELETE /api/staff/:id

GET    /api/appointments?date=YYYY-MM-DD
GET    /api/appointments/book?from=YYYY-MM-DD&to=YYYY-MM-DD
POST   /api/appointments/:id/cancel

GET    /health
```

---

## 10. Contacto con backend

- Auth para frontend: [auth.md](./auth.md)
- Personal y agenda: [personal.md](./personal.md)
- UI de reservaciones: [reservaciones.md](./reservaciones.md)
- Fuente de verdad de schemas Zod: `src/types/{auth,business,catalog,conversations,staff,appointments}.ts`

Si un contrato cambia, actualizar este documento (y `auth.md` si afecta login/registro) junto con el cambio de API.
