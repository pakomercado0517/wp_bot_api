# WP Bot — backend

API del bot de WhatsApp (Evolution), la agenda y el panel del negocio.

## Local

Postgres corre en DBngin (u otro Postgres del Mac). Docker no hace falta para el día a día.

1. Copia `.env.example` a `.env` y completa `DATABASE_URL`, `JWT_SECRET`, `WEBHOOK_SECRET` y `EVOLUTION_API_KEY`.
2. Crea la base `wp_bot`.
3. Instala, migra y arranca:

```sh
pnpm install
pnpm prisma:migrate
pnpm dev
```

`GET http://localhost:3000/health` responde `200` con `{ "status": "ok" }` si la base contesta. Si no, responde `503`.

La cuenta de prueba, tras `pnpm prisma:seed`, es `demo@barberia.test` / `Demo1234!`.

Evolution en local puede vivir fuera del Mac. El webhook es `POST /webhooks/evolution/<WEBHOOK_SECRET>`.

El canal activo es `WHATSAPP_PROVIDER`. Con `meta`, Meta llama a `GET` y `POST /webhooks/meta`: la verificación usa `WHATSAPP_VERIFY_TOKEN` y cada POST va firmado con `WHATSAPP_APP_SECRET`. El seed copia `WHATSAPP_PHONE_NUMBER_ID` a Barbería Demo. Con `evolution`, ese POST responde sin procesar y vuelve a usarse el webhook de Evolution. Cambiar de canal es editar la variable y reiniciar. El compose de Evolution se queda.

## Producción con Docker

Un solo contenedor de `api`. El entrypoint aplica `pnpm prisma:deploy` y después arranca el proceso. Dos réplicas a la vez no deben migrar juntas.

El compose levanta Postgres 18 (bases `wp_bot` y `evolution`), Redis 7, Evolution `evoapicloud/evolution-api:v2.3.7` y el API. El puerto `8080` de Evolution queda en `127.0.0.1`. El API publica el `3000`.

1. En `.env` (Compose lo lee para interpolar) define, además de los secretos del API:

   - `POSTGRES_PASSWORD` (sin `@`, `:`, `/` ni espacios: el compose la mete en la URL)
   - `PANEL_ORIGIN` y `APP_URL` con la URL pública del panel (`APP_URL` no puede ser `http://localhost:5173`)
   - `RESEND_API_KEY` y `EMAIL_FROM`
   - `TRUST_PROXY=1` si hay nginx o Cloudflare delante. Sin proxy, `TRUST_PROXY=0`
   - `EVOLUTION_SERVER_URL` si Evolution se abre por un dominio distinto de `http://localhost:8080`

2. Arranca:

```sh
docker compose up -d --build
```

3. `GET /health` en el puerto `3000` solo queda en verde cuando Postgres responde.

El registro crea el negocio y un `evolutionInstanceName`. No crea la instancia en Evolution ni el QR. Hay que crear la instancia a mano, con ese nombre, y apuntar el webhook a:

`https://<api>/webhooks/evolution/<WEBHOOK_SECRET>`

Si Evolution y el API comparten este compose, también sirve la URL interna `http://api:3000/webhooks/evolution/<WEBHOOK_SECRET>`.

`TRUST_PROXY` no se enciende solo por `NODE_ENV=production`. Sin un proxy delante, confiar en `X-Forwarded-For` permite falsificar la IP del rate limit.

### Sesión de WhatsApp

Evolution usa WhatsApp Web. La sesión del QR vive en el volumen `evolution_instances` (`/evolution/instances`). Un reinicio del contenedor no debería pedir el QR otra vez. Si la sesión cae, hay que escanear de nuevo: el número puede desconectarse y el bot deja de contestar aunque el API siga en verde.

## Recorrido manual antes de dar el piloto por bueno

Con un número de prueba, desde el celular y desde la API:

- menú, catálogo y una cita
- paso a una persona desde el teléfono y toma/devolución del chat desde el panel
- reiniciar Evolution y comprobar que el volumen conserva la sesión
# wp_bot_api
