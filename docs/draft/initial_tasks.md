# Checklist inicial del backend

Orden de trabajo: de arriba hacia abajo. Se marca `[x]` al cerrar cada tarea.
Dentro de un bloque, el orden también es el sugerido.

La base del servidor, las reglas y Postgres en el Mac ya están. Lo que sigue es el modelo de datos, luego el bot, la agenda y la API del panel. Docker queda para producción.

## Hecho

- [x] Proyecto Node 22, TypeScript estricto, ESM (`NodeNext`) y pnpm
- [x] Express 5 con `createApp`: helmet, cors, JSON, cookies, rate limit y logs con pino
- [x] Variables de entorno validadas con Zod (`src/config/env.ts`) y `.env.example`
- [x] Cliente Prisma 7 con adaptador `pg` (`src/lib/prisma.ts`); el cliente generado no se commitea
- [x] Errores centralizados: `AppError`, Zod → 400, 404 y 500 sin filtrar detalle en producción
- [x] `asyncHandler` para controladores async
- [x] `GET /health` con prueba en Vitest
- [x] Carpetas reservadas `src/modules/auth` y `src/modules/users`

## 0. Reglas del proyecto

Las reglas del repositorio están en `.cursor/rules`.

- [x] Redactar las reglas del repositorio y dejarlas en el proyecto
- [x] Estructura de un módulo: `routes.ts`, `controller.ts` y `service.ts`
- [x] Multi-tenant: toda lectura y escritura lleva `business_id` resuelto en el servidor
- [x] Errores y validación: `AppError`, Zod, forma JSON `{ error: { code, message } }`
- [x] El router del bot es una función pura, sin Express ni Evolution
- [x] Prisma: el esquema es la fuente de verdad; no se edita `src/generated`
- [x] Imports ESM con sufijo `.js`, env solo desde `src/config/env.ts`
- [x] Logs: no guardar el cuerpo completo de los mensajes de WhatsApp
- [x] Pruebas: el router se cubre con Vitest sin un teléfono conectado

## 1. Infra local

Postgres corre en DBngin. Express corre en el Mac con `pnpm dev`. Docker no se usa en esta etapa.

- [x] PostgreSQL en DBngin (`postgres_local`, 18.4, puerto 5432) y base `wp_bot` creada en TablePlus
- [x] `DATABASE_URL` apuntando a `localhost:5432/wp_bot`
- [x] Prisma conectó: en TablePlus se ve `_prisma_migrations` y todavía no hay tablas de negocio

## 2. Modelo de datos

- [x] Modelos Prisma: `Business`, `BusinessHour`, `User`, `ProductService`, `Customer`, `Conversation`, `Message`, `Appointment`
- [x] `handoff_status` y `flow_step` en conversaciones, separados
- [x] Precios en `Decimal`, citas en `timestamptz`, teléfono único por negocio
- [x] `whatsapp_message_id` único en mensajes
- [x] Unicidad de cita por negocio y hora de inicio (un solo recurso)
- [x] Primera migración con modelos aplicada sobre `wp_bot` (`_prisma_migrations` sola no cuenta)
- [x] Semilla de un negocio ficticio: horario, textos (mapa, pagos, bienvenida) y catálogo

## 3. Webhook y adaptador de WhatsApp

- [x] Sacar el rate limit global de la ruta del webhook; el límite de 100 peticiones / 15 min se queda para el panel
- [x] Puerto interno de mensajería: recibir un texto y enviar un texto, con Evolution detrás
- [x] `POST` del webhook: validar secreto y payload con Zod, responder 200
- [x] Ignorar eventos que no sean mensaje de texto
- [x] Mensaje `fromMe`: guardarlo como humano y pasar la conversación a `HUMAN_HANDLING`
- [x] Idempotencia por `whatsapp_message_id`
- [x] Resolver instancia de Evolution → `business_id` y hacer upsert del cliente
- [x] Guardar el mensaje siempre, también cuando el bot está apagado o en modo humano
- [x] Prueba con un número desechable: Evolution corre fuera del Mac, `cloudflared` entrega el webhook a `localhost:3000` y un `sendText` de prueba responde

## 4. Bot: menú, catálogo, FAQ y handoff

- [x] Función pura del router (`flow_step` + contexto + texto → respuesta + nuevo step) y sus pruebas
- [x] Estado `MENU`: catálogo, agendar, hablar con una persona; `0` o "menú" vuelve al inicio
- [x] Catálogo leído de `ProductService` de ese negocio
- [x] FAQ con horario, dirección, liga de Maps y métodos de pago del negocio
- [x] Paso a humano por opción del menú, con mensaje de transferencia y silencio posterior
- [x] Si `is_bot_active` es falso o el handoff es `HUMAN_HANDLING`, no hay respuesta automática
- [x] Timeout de handoff configurable (default 2 horas), calculado al recibir el mensaje
- [x] El step solo avanza si el envío a WhatsApp tuvo éxito

## 5. Agenda

- [x] Huecos a partir del horario semanal, la duración del servicio y la zona horaria del negocio
- [x] Flujo: servicio → día → slot → confirmación
- [x] Reserva en transacción, respetando la unicidad de horario
- [x] Prueba de dos reservas simultáneas del mismo slot: queda una sola cita

## 6. API del panel

- [x] Registro y login del dueño; contraseñas con bcrypt; JWT
- [x] Cada query del panel usa el `business_id` del usuario autenticado
- [x] Listar conversaciones y mensajes de un chat
- [x] Apagar y prender el bot del negocio
- [x] Tomar el control de un chat y devolverlo al bot
- [x] CRUD de catálogo (nombre, descripción, precio, disponibilidad, duración)
- [x] Editar bienvenida, horario, dirección, mapa y métodos de pago
- [x] Prueba de aislamiento: el usuario del negocio A no lee datos del negocio B
- [x] CORS limitado al origen del panel cuando ese origen exista

## 7. Cierre del piloto

- [x] `GET /health` también comprueba que la base responde
- [x] Cierre ordenado del proceso (dejar de aceptar tráfico y desconectar Prisma)
- [ ] Recorrer un día de prueba: menú, catálogo, cita, humano desde el celular y desde la API
- [x] Anotar en el piloto que Evolution usa WhatsApp Web y el número puede desconectarse

## 8. Producción con Docker

El compose es el entorno de pruebas. En el Mac el día a día sigue con DBngin y `pnpm dev`.

- [x] `docker-compose` con PostgreSQL, Redis y Evolution API
- [x] Volumen de Evolution para conservar la sesión del QR
- [x] Variables de Evolution y del webhook en `.env.example` (secreto, URL, instancia)
- [x] Documentar en el README el flujo local (DBngin, `pnpm prisma:migrate`, `pnpm dev`) y el de producción (compose)
- [x] Confirmar que un `GET /health` responde con el compose arriba
