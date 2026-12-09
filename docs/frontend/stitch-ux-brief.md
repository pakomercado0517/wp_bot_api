# Brief UX — WP Bot Panel (para Stitch AI)

Usa este documento como contexto al pedir pantallas en Stitch. El producto es un **panel web para dueños de negocios** que atienden clientes por WhatsApp con un bot.

---

## Prompt base (copiar / adaptar)

```
Diseña la UX de un panel web (desktop-first, usable en tablet) para dueños de
negocios locales (barberías, clínicas, salones) que usan un bot de WhatsApp.

El panel NO es el chat de WhatsApp para el cliente. Es la herramienta del dueño:
ver conversaciones, tomar el control humano, encender/apagar el bot, editar
datos del negocio y administrar el catálogo de servicios.

Idioma de la UI: español (México). Tono claro, operativo, sin jerga técnica.
Evita look genérico “AI SaaS purple”: nada de gradientes púrpura, glow, pills
exagerados ni dashboards sobrecargados de stats. Prioriza una composición limpia,
tipografía legible, mucho aire y foco en la bandeja de chats + configuración.

Público: dueño de negocio, no desarrollador. Una sesión típica: revisar chats,
responder desde WhatsApp cuando el bot cede el control, ajustar precios/horarios.

Incluye estados vacíos, loading y error de sesión (JWT expirado → volver a login).
No inventes features fuera del alcance listado abajo.
```

---

## Qué es el producto (1 párrafo)

**WP Bot Panel** es el backoffice de un negocio conectado a WhatsApp. Los clientes hablan con un bot (menú: catálogo, agendar cita, ubicación, hablar con persona). El dueño entra al panel para monitorear esas conversaciones, apagar el bot si hace falta, tomar un chat en modo humano y mantener catálogo + textos del negocio al día. Multi-tenant: cada usuario solo ve su negocio.

---

## Alcance UX (solo esto)

### Incluir

1. **Login** (email + contraseña). Opcional: registro de nuevo negocio (nombre, timezone, nombre de instancia WhatsApp).
2. **Inbox / conversaciones** — lista de chats con cliente (nombre/teléfono), estado de handoff, última actividad.
3. **Detalle de chat** — hilo de mensajes (cliente / bot / humano), acciones “Tomar control” y “Devolver al bot”.
4. **Control global del bot** — switch encendido/apagado del negocio.
5. **Configuración del negocio** — bienvenida, dirección, liga de Maps, métodos de pago, horario semanal.
6. **Catálogo de servicios** — listado + crear/editar/eliminar (nombre, descripción, precio, duración, disponibilidad, orden).
7. **Reservaciones** — libro por rango, cita en la fila del chat y cancelar. Detalle de UI: `reservaciones.md`. El panel no crea ni reprograma citas.

### No incluir (fuera de alcance)

- Enviar mensajes a WhatsApp desde el panel  
- Crear o reprogramar citas (ver y cancelar sí: `reservaciones.md`)  
- Analytics / KPIs / gráficos de conversión  
- Multi-negocio en un mismo usuario  
- App móvil nativa  
- Onboarding de QR de WhatsApp (eso vive en Evolution, fuera del panel)  
- Chat en tiempo real tipo WebSocket (asume refresh/polling)

---

## Conceptos de dominio (para copy y badges)

| Concepto | Cómo mostrarlo al dueño |
|----------|-------------------------|
| `BOT_HANDLING` | “Bot atendiendo” |
| `HUMAN_HANDLING` | “En atención humana” / “Tú tienes el control” |
| `isBotActive: false` | “Bot apagado” (afecta a todo el negocio) |
| Mensaje `CUSTOMER` | Burbuja del cliente |
| Mensaje `BOT` | Burbuja del asistente |
| Mensaje `HUMAN` | Burbuja del equipo / dueño (llega desde WhatsApp, no desde el panel) |

Diferencia importante en la UX:

- **Apagar bot** = silencio total del asistente.  
- **Tomar control de un chat** = solo ese cliente deja de recibir respuestas automáticas.

---

## Flujos a diseñar

### A. Entrar

Login → si OK, landing en Inbox.  
Si el token expiró (15 min), pantalla o modal “Sesión expirada” → Login.

### B. Atender un chat

Inbox → abrir conversación → leer hilo → **Tomar control** → el dueño responde en WhatsApp (indicar en UI con un callout: “Responde desde WhatsApp; el panel no envía mensajes aún”) → cuando termine → **Devolver al bot**.

### C. Ajustar negocio

Nav “Negocio” → editar textos y horarios → guardar → confirmación discreta.

### D. Catálogo

Nav “Servicios” → lista → crear/editar → marcar disponible/no disponible (los no disponibles no salen en WhatsApp).

### E. Emergencia

Desde header o settings: apagar bot del negocio → confirmación (“Los clientes escribirán pero el bot no responderá”) → poder reactivar.

---

## Estructura de pantallas sugerida (Stitch)

Pide a Stitch **una pantalla por frame**, desktop ~1440×900 (o similar), y variantes mobile si aplica:

1. **Login**  
2. **Registro de negocio** (si cabe en el MVP)  
3. **Inbox vacío**  
4. **Inbox con conversaciones** (mezcla bot / humano)  
5. **Detalle de chat — bot atendiendo**  
6. **Detalle de chat — control humano** (con callout de WhatsApp)  
7. **Configuración del negocio** (formulario + horario)  
8. **Catálogo — lista**  
9. **Catálogo — crear/editar servicio** (modal o página)  
10. **Estado bot apagado** (banner global en layout)  
11. **Sesión expirada / error de API**

Shell de navegación sugerido:

- Sidebar o top nav: Conversaciones · Servicios · Negocio  
- Header: nombre del negocio + switch “Bot activo” + usuario  

---

## Contenido de ejemplo (para no usar lorem)

**Negocio:** Barbería Demo  
**Dueño:** Dueño Demo · demo@barberia.test  

**Chats de ejemplo:**

- María · +52 55 1234 5678 · Bot atendiendo · “Quiero el corte clásico”  
- Luis · +52 55 9876 5432 · En atención humana · “¿Tienen lugar mañana?”  

**Servicios:**

- Corte clásico — $250 MXN — 30 min — Disponible  
- Corte + barba — $380 MXN — 45 min — Disponible  
- Tinte — $450 MXN — 60 min — No disponible  

**Horario:** Lun–Vie 10:00–19:00, Sáb 09:00–14:00 · CDMX  

---

## Principios de diseño (instrucciones a Stitch)

- Desktop-first; densidad media (operativo, no marketing).  
- La **bandeja de chats** es el corazón del producto: listado + panel de conversación.  
- Una acción primaria clara por vista (Tomar control, Guardar, Crear servicio).  
- Badges de estado sobrios (no neon).  
- Formularios largos (horario) en secciones colapsables o tabla simple día/abre/cierra.  
- Estados vacíos con una sola frase y CTA (“Aún no hay conversaciones. Cuando un cliente escriba por WhatsApp aparecerán aquí.”).  
- Accesible: contraste AA, focus visible, labels en inputs.  
- No uses cards decorativas en el hero del login si restan claridad; el login puede ser simple split o centrado.  
- Evita: purple SaaS, glassmorphism excesivo, emoji en navegación, métricas inventadas.

### Dirección visual sugerida

Negocio local latinoamericano, confianza y claridad:

- Fondo neutro claro (gris muy suave o blanco cálido ligero, no cream genérico de plantilla).  
- Acento único (verde bosque o azul petróleo — elige uno y manténlo).  
- Tipografía con carácter pero legible (evitar Inter/Roboto por defecto si Stitch lo permite; sans moderna).  
- Iconografía mínima (chat, storefront, scissors/services, power).

---

## Criterios de aceptación UX

- Un dueño entiende en &lt;10 s si el bot está on/off.  
- En un chat se entiende quién habla (cliente / bot / humano).  
- “Tomar control” y “Devolver al bot” no se confunden con apagar el bot global.  
- Catálogo y settings se editan sin jerga (`flowStep`, `JWT`, etc. no aparecen en UI).  
- No hay pantallas de features inexistentes (citas, métricas, enviar WhatsApp).

---

## Referencia técnica (no mostrar en UI)

La API real del panel está documentada en `docs/frontend/api-panel.md`.  
Auth: Bearer JWT 15 min. Multi-tenant por `businessId` del token.

Si Stitch pide “user stories”, resume así:

> Como dueño, quiero ver los chats de WhatsApp de mi negocio, tomar el control cuando un cliente pide humano, apagar el bot si es necesario, y mantener actualizados mi catálogo y datos del negocio.
