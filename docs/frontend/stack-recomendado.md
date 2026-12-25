# Stack recomendado — panel TresAssist

Guía para el equipo de frontend: qué usar, por qué, y qué dejar fuera en esta implementación.

Documentos relacionados:

- Contratos de API: [`api-panel.md`](./api-panel.md)
- Reservaciones en la UI: [`reservaciones.md`](./reservaciones.md)
- Brief UX / Stitch: [`stitch-ux-brief.md`](./stitch-ux-brief.md)

---

## Decisión

**Usar: Vite + React + TypeScript (SPA).**

El panel es un backoffice privado que consume la API Express existente (`/api` + JWT Bearer). No requiere SSR ni SEO. Un SPA con Vite encaja con el alcance actual y con el origen típico de desarrollo (`http://localhost:5173` / `PANEL_ORIGIN`).

---

## Por qué esta opción

| Criterio | Encaje |
|----------|--------|
| Backend ya separado (Express) | El frontend solo habla HTTP; no hace falta BFF |
| Auth JWT 15 min en `Authorization` | Natural en SPA; sin pelear cookies de framework full-stack |
| App operativa (chats, forms, CRUD) | 100 % interactiva → React, no generador de sitios |
| Velocidad de entrega del MVP | Menos capas que Next para el mismo panel |
| Multi-tenant por token | El `businessId` viene del JWT; el cliente no lo inventa |

---

## Stack viable (MVP)

| Capa | Elección | Notas |
|------|----------|--------|
| Runtime UI | **React 19** (o la estable actual del equipo) | Componentes del panel |
| Lenguaje | **TypeScript** estricto | Alinear tipos con `api-panel.md` |
| Bundler / DX | **Vite** | Dev server + build |
| Routing | **React Router** | Login, inbox, negocio, catálogo |
| Datos / cache | **TanStack Query** | Listas, detalle de chat, polling, reintentos |
| HTTP | `fetch` tipado o cliente fino propio | Header `Bearer`; tratar `error.code` |
| Estilos | **Tailwind CSS** | Rápido y consistente con el brief UX |
| Componentes | **shadcn/ui** (recomendado) | Forms, dialogs, tables, switch del bot |
| Formularios | **React Hook Form** + **Zod** | Misma idea de validación que el backend |
| Iconos | **lucide-react** | Ligero; encaja con shadcn |

### Auth (cliente)

- Guardar `accessToken` y `refreshToken` tras login/register (definir política: `sessionStorage` vs `localStorage`).
- Adjuntar `Authorization: Bearer <token>` en rutas protegidas.
- Ante `401` + `UNAUTHORIZED`, intentar `POST /api/auth/refresh`. Si falla (`INVALID_REFRESH_TOKEN`), limpiar sesión y mandar a login.
- Opcional al boot: `GET /api/users/me` para validar sesión.

### Tiempo real

No hay WebSockets en el backend. Para el inbox: **polling** con TanStack Query (`refetchInterval`) o botón “Actualizar”.

### Variables de entorno (ejemplo)

```env
VITE_API_URL=http://localhost:3000
```

En el backend, cuando el origen del panel sea estable:

```env
PANEL_ORIGIN=http://localhost:5173
```

---

## Alternativas evaluadas (no elegir ahora)

| Opción | Veredicto |
|--------|-----------|
| **Next.js** | Viable más adelante (Vercel, rewrites, cookies httpOnly). Hoy el SSR no aporta y complica CORS/auth con la API Express. |
| **Astro** | Ideal para marketing/docs. Un dashboard casi todo-cliente queda forzado. |
| **CRA / React sin Vite** | CRA está deprecado; no usar. |
| **Vue / Svelte / Solid** | Técnicamente bien; el ecosistema del equipo y el brief ya asumen React. |

### Cuándo reconsiderar Next.js

- Deploy del panel en Vercel con proxy al API  
- Auth con cookies httpOnly y BFF  
- Necesidad real de RSC/SSR en el producto  

Hasta entonces, Vite + React evita complejidad innecesaria.

---

## Estructura de app sugerida

```text
src/
  api/           # cliente HTTP + funciones por recurso (auth, conversations, …)
  features/      # inbox, business, catalog, auth
  components/    # UI compartida (layout, badges de handoff)
  routes/        # definición de rutas + guards de sesión
  lib/           # queryClient, env, utils
```

Rutas mínimas alineadas al alcance:

1. `/login` (y opcional `/register`)
2. `/conversations` + `/conversations/:id`
3. `/reservaciones`
4. `/business`
5. `/catalog`

Shell: navegación Conversaciones · Reservaciones · Servicios · Negocio + switch “Bot activo” + usuario. La agenda de un día puede vivir dentro de Reservaciones.

---

## Fuera de alcance del frontend (no implementar)

- Enviar mensajes a WhatsApp desde el panel  
- Crear o reprogramar citas (el libro y cancelar sí: [`reservaciones.md`](./reservaciones.md))  
- Analytics o dashboards de métricas  
- Onboarding QR de Evolution  
- WebSockets  

Detalle de producto/UX: `stitch-ux-brief.md`. Contratos: `api-panel.md`.

---

## Criterios de “stack OK”

- Typecheck y build de Vite pasan en CI  
- Login → token → llamadas protegidas funcionan contra `localhost:3000`  
- Errores de API se muestran usando `error.code` (no solo status HTTP)  
- Inbox se actualiza sin recargar la página entera (polling o refresh manual)  
- `PANEL_ORIGIN` alineado cuando el origen deje de ser libre  

---

## Resumen

> **Vite + React + TypeScript**, con React Router, TanStack Query, Tailwind y shadcn/ui.  
> Consumir la API documentada en `api-panel.md`.  
> Reservar Next.js para una fase posterior si el deploy o la auth lo exigen.
