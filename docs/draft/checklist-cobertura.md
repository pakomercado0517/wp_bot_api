# Checklist para cubrir los cinco puntos

Orden de trabajo: de arriba hacia abajo. Se marca `[x]` al cerrar cada tarea.
Lo que ya está en el código queda marcado. Lo demás es lo que falta para cubrir el punto entero.

## 1. Recordatorio anti-ausentismo

Un barrido periódico, fuera del webhook, avisa por WhatsApp unas 24 h y unas 2 h antes de la cita. El cliente responde `1` para confirmar o `2` para reagendar. La cita guarda si cada aviso ya se envió.

- [x] Guardar en la cita si el recordatorio de 24 h y el de 2 h ya se enviaron, para no repetirlos
- [x] Un proceso periódico (no el webhook) que busque citas `PENDING` o `CONFIRMED` cuya hora de inicio, en la zona del negocio, caiga en la ventana de 24 h o de 2 h
- [x] Enviar por WhatsApp un texto con el nombre, la hora local y dos opciones: `1` confirmar, `2` reagendar
- [x] Si responden `1`, dejar la cita confirmada y contestarlo en ese chat
- [x] Si responden `2`, entrar al flujo de reagendado que ya existe y liberar el horario anterior al guardar el nuevo
- [x] No mandar el aviso si la cita ya está cancelada, si el chat está en mano de una persona o si el bot del negocio está apagado
- [x] Prueba sin teléfono: una cita dentro de la ventana genera el texto una sola vez; fuera de la ventana, no

## 2. Pausa automática cuando responde una persona

Si el dueño escribe desde el teléfono vinculado, el chat pasa a `HUMAN_HANDLING` y el bot calla. Tomar o devolver el chat desde el panel también existe. El plazo default es 45 minutos, se puede cambiar entre 30 y 60 en `PATCH /api/business`, y un barrido lo devuelve al bot al cumplirse aunque el cliente no escriba.

- [x] Mensaje `fromMe`: guardarlo como humano y pausar ese chat
- [x] Botón del panel para tomar y devolver el chat
- [x] Bajar el plazo a un valor entre 30 y 60 minutos (hoy el default es 120) y permitir cambiarlo en `PATCH /api/business`
- [x] Al cumplirse ese plazo, devolver el chat al bot aunque el cliente no haya escrito todavía
- [ ] Si más adelante el panel envía el mensaje de la persona, ese envío debe pausar el chat igual que `fromMe`. Hoy el panel no manda WhatsApp
- [x] Prueba: un mensaje del dueño silencia al bot; pasado el plazo, el siguiente mensaje del cliente lo vuelve a recibir el bot

## 3. Comida, festivo y minutos entre citas

La comida semanal y el día festivo ya cierran huecos sin reescribir la apertura y el cierre. El negocio guarda un margen de limpieza, en minutos, y la cita ocupa el servicio más ese margen.

- [x] Hora de comida opcional por día (`breakStartsAt`, `breakEndsAt`), para todo el personal
- [x] Día festivo por fecha (`POST` y `DELETE /api/closures`), sin tocar el horario semanal
- [x] Un margen de limpieza, en minutos, en el negocio (por ejemplo 10). El mismo para todos los servicios
- [x] Al armar huecos, el siguiente turno no empieza hasta que pase el servicio más ese margen. Una cita que termina a las 10:30 con 10 minutos de limpieza no ofrece las 10:30
- [x] El margen no se muestra como parte de la duración del servicio en el menú. La cita en la base sigue ocupando solo el tiempo del servicio más el margen, para que otro cliente no lo pise
- [x] `GET` y `PATCH /api/business` leen y guardan el número. `0` es el comportamiento de hoy
- [x] Brief en `frontend/docs/draft/` para que el panel muestre el campo junto al horario
- [x] Prueba: con 10 minutos, el hueco que arranca al terminar el servicio no sale; con 0, sí

## 4. Cancelar y reagendar por el cliente

El cliente ya puede cancelar o mover la cita desde Mis citas, y el horario queda libre para otro. Falta reconocer la frase con la que lo piden desde el menú.

- [x] Opción 5, `citas`, `cancelar` y `reagendar` abren las citas próximas
- [x] Cancelar marca la cita `CANCELLED`. El índice único solo ocupa `PENDING` y `CONFIRMED`, así que otro cliente puede tomar ese inicio
- [x] Reagendar mueve la misma cita y rechaza el horario si ya lo tomó alguien
- [ ] Desde el menú, `cambiar mi cita` (y variantes cortas como `cambiar cita`) entra al mismo flujo que `reagendar`, sin exigir la palabra exacta
- [ ] Prueba de router: `cambiar mi cita` abre Mis citas y no responde «No reconocí esa opción»

## 5. Aviso si WhatsApp se desconecta

El webhook acepta `CONNECTION_UPDATE`. Si el estado es `close`, avisa por correo al dueño una sola vez por caída. Un `open` deja el negocio listo para avisar otra vez. El panel sigue pudiendo consultar el estado.

- [x] Aceptar en el webhook el evento `CONNECTION_UPDATE` de Evolution, además de `messages.upsert`
- [x] Si el estado es `close`, identificar el negocio por la instancia y registrarlo sin el texto del chat
- [x] Mandar un correo al dueño de ese negocio, una sola vez por caída (no un correo por cada evento repetido)
- [x] El panel puede seguir consultando el estado; este aviso no depende de que alguien abra la pantalla
- [x] Prueba: un payload `close` dispara el correo una vez; un segundo `close` seguido no lo repite; `open` deja el negocio listo para avisar otra vez si vuelve a cerrarse
