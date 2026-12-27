# TresAssist — backend

API multi-tenant para negocios que atienden clientes por WhatsApp: bot (menú, catálogo, citas, handoff), agenda y panel del dueño.

| Pieza | Rol |
| --- | --- |
| WhatsApp (Evolution o Meta Cloud API) | Canal del cliente con el bot |
| Este API (Express) | Webhooks, lógica del bot, agenda y REST del panel bajo `/api` |
| Panel (frontend aparte) | Chats, configuración del negocio, catálogo, personal y citas |

Cada usuario autenticado pertenece a un `businessId`. Ese id sale del JWT o de la instancia de WhatsApp, nunca del body ni del query.

## Stack

- Node.js ≥ 22.12, TypeScript (ESM `NodeNext`), pnpm
- Express 5, Zod, Pino, Luxon, bcrypt, JWT
- PostgreSQL + Prisma 7 (`@prisma/adapter-pg`)
- WhatsApp: Evolution API o Meta Cloud API (`WHATSAPP_PROVIDER`)
- Correo (producción): Brevo
- Tests: Vitest + Supertest

## Requisitos

- Node.js ≥ 22.12 y pnpm
- PostgreSQL (en local suele bastar DBngin u otro Postgres del Mac)
- En local con Evolution: instancia alcanzable y, si hace falta, un túnel hacia `localhost:3000` para el webhook

## Arranque local

Postgres corre en el Mac. Docker no hace falta para el día a día.

1. Copia `.env.example` a `.env` y completa al menos `DATABASE_URL`, `JWT_SECRET`, `WEBHOOK_SECRET`, `OPERATOR_ACCESS_KEY` y `EVOLUTION_API_KEY`.
2. Crea la base `wp_bot`.
3. Instala, migra y arranca:

```sh
pnpm install
pnpm prisma:migrate
pnpm prisma:seed   # opcional: negocio demo
pnpm dev
```

`GET http://localhost:3000/health` responde `200` con `{ "status": "ok" }` si la base contesta; si no, `503`.

Cuenta de prueba tras el seed:

| Campo | Valor |
| --- | --- |
| Email | `demo@barberia.test` |
| Password | `Demo1234!` |

### Canal de WhatsApp

`WHATSAPP_PROVIDER` elige quién procesa mensajes. Cambiar de canal es editar la variable y reiniciar.

**Evolution** (`evolution`, default):

- Webhook: `POST /webhooks/evolution/<WEBHOOK_SECRET>`
- En local Evolution puede vivir fuera del Mac; un túnel (p. ej. Cloudflare) entrega el webhook a `localhost:3000`
- Conviene fijar `API_PUBLIC_URL` con la URL pública del API (túnel) para el flujo del QR
- Los correos cargan el logo desde `{API_PUBLIC_URL}/brand/tresassist-logo.png`. En production esa URL tiene que ser alcanzable desde internet

**Meta Cloud API** (`meta`):

- Verificación: `GET /webhooks/meta` con `WHATSAPP_VERIFY_TOKEN`
- Eventos: `POST /webhooks/meta` firmados con `WHATSAPP_APP_SECRET`
- Exige las variables `WHATSAPP_*` del `.env.example`; el seed puede copiar `WHATSAPP_PHONE_NUMBER_ID` al negocio demo
- Con `meta`, el POST de Evolution no procesa mensajes (y al revés)

El compose de Evolution se queda aunque uses Meta.

## Scripts

| Script | Uso |
| --- | --- |
| `pnpm dev` | API en watch (`tsx`) |
| `pnpm build` | `prisma generate` + `tsc` |
| `pnpm start` | `node dist/index.js` |
| `pnpm typecheck` | Typecheck sin emitir |
| `pnpm test` / `pnpm test:run` | Vitest |
| `pnpm prisma:migrate` | Migraciones en desarrollo |
| `pnpm prisma:deploy` | Migraciones en producción |
| `pnpm prisma:seed` | Semilla demo |
| `pnpm prisma:studio` | Prisma Studio |

## API (mapa)

| Prefijo | Uso |
| --- | --- |
| `GET /health` | Salud + ping a Postgres |
| `GET /brand/*` | Logo e isotipo PNG/SVG para los correos |
| `/webhooks/evolution/:secret` | Webhook Evolution |
| `/webhooks/meta` | Webhook Meta (GET verify + POST) |
| `/api/auth` | Registro, login, refresh, verificación y recuperación |
| `/api/users` | Usuario autenticado |
| `/api/business` | Negocio, horarios, bot on/off |
| `/api/catalog` | Catálogo de servicios |
| `/api/staff` | Personal |
| `/api/appointments` | Citas / reservaciones |
| `/api/conversations` | Conversaciones, mensajes, handoff |
| `/api/operator` | Consola: invitaciones, negocios, carga de datos y QR de WhatsApp |

Detalle de contratos para el panel: [docs/frontend/api-panel.md](docs/frontend/api-panel.md).

Errores: `{ "error": { "code": "CODE", "message": "..." } }`. Rate limit del panel: 100 req / IP / 15 min en `/api` (auth tiene límites más bajos; el webhook no entra).

## Producción con Docker

Un solo contenedor `api`. El entrypoint corre `pnpm prisma:deploy` y luego arranca el proceso. Dos réplicas no deben migrar a la vez.

El compose levanta Postgres 18 (bases `wp_bot` y `evolution`), Redis 7, Evolution `evoapicloud/evolution-api:v2.3.7` y el API. Evolution publica `8080` solo en `127.0.0.1`; el API publica `3000`.

1. En `.env` (Compose lo lee para interpolar), además de los secretos del API:

   - `POSTGRES_PASSWORD` (sin `@`, `:`, `/` ni espacios: el compose la mete en la URL)
   - `PANEL_ORIGIN` y `PANEL_URL` con la URL pública del panel (`PANEL_URL` no puede ser `http://localhost:5173`; no uses la URL del API)
   - `BREVO_API_KEY`, `EMAIL_FROM` y `BREVO_SENDER_NAME`
   - `API_PUBLIC_URL` con la URL pública del API (webhook del QR y logo de los correos)
   - `TRUST_PROXY=1` si hay nginx o Cloudflare delante; sin proxy, `TRUST_PROXY=0`
   - `EVOLUTION_SERVER_URL` si Evolution se abre por un dominio distinto de `http://localhost:8080`

2. Arranca:

```sh
docker compose up -d --build
```

3. `GET /health` en el puerto `3000` solo queda en verde cuando Postgres responde.

El dueño se registra en `/alta` con una invitación. Eso crea el negocio y un `evolutionInstanceName`. La instancia de Evolution y el QR se piden después desde la consola `/operador`, con `POST /api/operator/whatsapp/connection`. El webhook de Evolution debe apuntar a:

`https://<api>/webhooks/evolution/<WEBHOOK_SECRET>`

Si Evolution y el API comparten este compose, también sirve `http://api:3000/webhooks/evolution/<WEBHOOK_SECRET>`.

`TRUST_PROXY` no se enciende solo por `NODE_ENV=production`. Sin un proxy delante, confiar en `X-Forwarded-For` permite falsificar la IP del rate limit.

### Sesión de WhatsApp (Evolution)

Evolution usa WhatsApp Web. La sesión del QR vive en el volumen `evolution_instances` (`/evolution/instances`). Un reinicio del contenedor no debería pedir el QR otra vez. Si la sesión cae, hay que escanear de nuevo: el número puede desconectarse y el bot deja de contestar aunque el API siga en verde.

## Estructura

```
src/
  config/          # env (Zod)
  lib/             # prisma, logger, correo
assets/brand/      # SVG y PNG de la marca
  middleware/      # auth, validate, errores
  modules/         # routes → controller → service
  bot/             # router puro del flujo (sin Express ni Prisma)
  types/           # esquemas Zod e inferencias
prisma/            # schema y migraciones
docs/frontend/     # guías de integración del panel
```

## Documentación del panel

| Doc | Contenido |
| --- | --- |
| [api-panel.md](docs/frontend/api-panel.md) | Contrato REST del dashboard |
| [auth.md](docs/frontend/auth.md) | Auth, cookies/JWT, rate limits |
| [alta-operador.md](docs/frontend/alta-operador.md) | Invitación, alta del dueño y consola |
| [qr-evolution.md](docs/frontend/qr-evolution.md) | QR / instancia Evolution |
| [reservaciones.md](docs/frontend/reservaciones.md) | Citas desde el panel |
| [personal.md](docs/frontend/personal.md) | Staff |

## Recorrido manual antes del piloto

Con un número de prueba, desde el celular y desde la API:

- menú, catálogo y una cita
- paso a una persona desde el teléfono y toma/devolución del chat desde el panel
- reiniciar Evolution y comprobar que el volumen conserva la sesión
