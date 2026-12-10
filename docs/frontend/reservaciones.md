# Reservaciones en el panel

Guía para implementar en la UI el libro de citas, la cita visible en el chat y la cancelación. El cliente agenda, cancela y cambia la hora por WhatsApp; el libro refleja el resultado. El panel no crea ni reprograma citas, y cancelar desde el panel no envía un mensaje.

Contrato HTTP: [api-panel.md](./api-panel.md) (secciones 7.3, 7.7, 7.8 y 7.9) y [personal.md](./personal.md).

Todas las rutas usan `Authorization: Bearer <accessToken>`. No envíes `businessId`.

La zona para armar `from`, `to` y `date`, y para mostrar la hora, sale de `GET /api/business` → `timezone` (IANA, por ejemplo `America/Mexico_City`). `startsAt`, `endsAt` y `createdAt` llegan en UTC.

---

## Qué construir

1. **Libro de reservaciones** en `/reservaciones`.
2. **Cita del cliente** en cada fila del inbox (`appointment` de `GET /api/conversations`).
3. **Cancelar** desde el libro, con confirmación. La agenda del día, si ya existe, puede usar el mismo botón.

## Qué no construir

- Formulario para crear una cita.
- Reprogramar (cambiar día, hora, servicio o persona).
- Aviso por WhatsApp al cancelar. El copy debe decir que el cliente no recibe mensaje.
- Elegir el rango en el servidor. El panel manda `from` y `to`.

---

## Libro

`GET /api/appointments/book?from=YYYY-MM-DD&to=YYYY-MM-DD`

Query opcional: `staffId`, `status` (`PENDING`, `CONFIRMED` o `CANCELLED`).

Al abrir la pantalla:

- Próximas: `from` = hoy en la zona del negocio, `to` = hoy + 30 días.
- Recientes: un control aparte que pide hacia atrás, por ejemplo hoy − 30 hasta hoy. Sigue siendo el mismo endpoint.
- El rango que se envía no pasa de 92 días, inclusive. Si el usuario pide más, no llames al API: muestra que el máximo es 92 días.

Filtros en la misma pantalla:

- Persona: opciones de `GET /api/staff` (incluye inactivas, porque pueden tener citas viejas). Vacío = todas.
- Estado: todos, o uno de los tres.

Respuesta:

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

La lista ya viene ordenada por hora y persona. No la reordenes.

Columnas: cuándo (día y hora en la zona del negocio), cliente, teléfono, servicio, persona, estado, creada el. `customer.name` puede ser `null`: muestra el teléfono.

Estados en la UI:

| `status` | Texto |
| --- | --- |
| `PENDING` | Pendiente |
| `CONFIRMED` | Confirmada |
| `CANCELLED` | Cancelada |

Vacío: “No hay reservaciones en este rango.” Error de red o 500: mensaje para reintentar, sin borrar los filtros. `400 VALIDATION_ERROR`: el rango no es válido. `404 STAFF_NOT_FOUND`: la persona ya no está; vuelve a cargar `GET /api/staff` y quita el filtro.

La agenda de un día (`GET /api/appointments?date=YYYY-MM-DD`) sigue siendo la vista por columnas de persona. El libro es el registro. No sustituyas una por la otra.

---

## Cita en el inbox

Cada ítem de `GET /api/conversations` trae `appointment` o `null`.

```json
{
  "id": "clx...",
  "startsAt": "2026-04-07T16:00:00.000Z",
  "endsAt": "2026-04-07T16:30:00.000Z",
  "status": "CONFIRMED",
  "serviceName": "Corte clásico",
  "staffName": "Luis"
}
```

Regla del backend, para el copy:

- Si hay una cita `PENDING` o `CONFIRMED` desde ahora, `appointment` es la más próxima.
- Si no, es la última cita, con cualquier estado.
- Si el cliente nunca agendó, es `null`. No muestres un hueco que diga “sin cita” en voz alta; omite la línea.

En la fila del chat, una sola línea: servicio, persona, día y hora. Si `status` es `CANCELLED`, márcala como cancelada para no leerla como vigente. El hilo de mensajes no cambia: no hay otro endpoint.

Al hacer polling del inbox, esta cita se refresca con la misma query de conversaciones.

---

## Cancelar

`POST /api/appointments/:id/cancel`, sin body.

Solo en citas que no estén `CANCELLED`. Pide confirmación: “¿Cancelar la cita de {cliente} del {día y hora}? El horario queda libre. El cliente no recibe un WhatsApp.”

- 200: el cuerpo es la cita del libro, con `createdAt` y `status: "CANCELLED"`. Actualiza esa fila. No hace falta recargar todo el libro.
- 200 si ya estaba cancelada: mismo cuerpo. Déjala como cancelada.
- 404 `APPOINTMENT_NOT_FOUND`: “Esa cita ya no está disponible.” Quita la fila o vuelve a pedir el libro.
- No hay request a WhatsApp.

Después de cancelar, invalida también la query del inbox para que `appointment` del chat coincida.

---

## Horas en pantalla

Interpreta el ISO UTC en `business.timezone`.

Ejemplo: `2026-04-07T16:00:00.000Z` con `America/Mexico_City` se muestra como 7 abr 2026, 10:00.

`from`, `to` y `date` son el día de pared en esa zona (`YYYY-MM-DD`), no la fecha UTC del navegador. “Hoy” se calcula en `business.timezone`.

---

## Tipos

```ts
type AppointmentStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED';

type AppointmentCustomer = {
  id: string;
  name: string | null;
  phoneNumber: string;
};

type AppointmentBookItem = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  createdAt: string;
  staff: { id: string; name: string };
  service: { id: string; name: string };
  customer: AppointmentCustomer;
};

type AppointmentBookResponse = {
  from: string;
  to: string;
  appointments: AppointmentBookItem[];
};

type ConversationAppointment = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  serviceName: string;
  staffName: string;
};
```

En el ítem de conversación, `appointment: ConversationAppointment | null`.

---

## Checklist

- El libro abre en próximas (hoy → hoy + 30) y puede pedir un rango reciente sin pasar de 92 días.
- Filtrar por persona y por estado cambia la query, no solo la lista en memoria.
- Una cita de otro negocio no aparece. Un `staffId` ajeno muestra el 404, no una lista vacía silenciosa.
- Cancelar deja la fila en Cancelada, libera el cupo en el backend y no promete un WhatsApp.
- El inbox muestra la próxima cita activa o, si no hay, la última.
- Las horas se leen en la zona del negocio.
