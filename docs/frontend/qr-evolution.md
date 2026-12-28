# QR de WhatsApp (consola de operador)

En `/operador`, el detalle de un negocio muestra el QR para que el dueño lo escanee con WhatsApp. El frontend no llama a Evolution. Pide esta ruta y pinta la imagen.

Usa la clave de operador de la consola. El `businessId` es el del negocio abierto.

## Petición

`POST /api/operator/whatsapp/connection`

```http
POST /api/operator/whatsapp/connection
Content-Type: application/json
X-Operator-Key: <clave que escribiste en la pantalla>
```

```json
{
  "businessId": "clx..."
}
```

```ts
const response = await fetch(`${apiBase}/api/operator/whatsapp/connection`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Operator-Key": operatorKey,
  },
  body: JSON.stringify({ businessId }),
});
```

La primera llamada crea la instancia en Evolution, le deja el webhook y devuelve el QR. Las siguientes, mientras el número no esté conectado, devuelven el QR vigente.

## Respuesta 200

Todavía hay que escanear:

```json
{
  "evolutionInstanceName": "barberia-centro-ab12",
  "state": "connecting",
  "qr": "data:image/png;base64,..."
}
```

Número conectado:

```json
{
  "evolutionInstanceName": "barberia-centro-ab12",
  "state": "open",
  "qr": null
}
```

`qr` ya es una URL de imagen. Se pone directo en el `src` de un `img`.

```tsx
{qr ? <img src={qr} alt="Código QR de WhatsApp" /> : null}
```

`state` es `open`, `connecting` o `close`.

## Cómo consultar

El QR caduca. Vuelve a llamar la misma ruta cada 10 segundos hasta que `state` sea `open`. Entonces quita la imagen y muestra que el número quedó conectado.

No pidas más seguido: hay un límite de 120 llamadas cada 15 minutos. Si te pasas, la respuesta es 429 `RATE_LIMITED`. En production, 20 claves de operador inválidas desde la misma IP en 15 minutos también responden 429; las consultas con la clave correcta no cuentan para ese tope.

Si `state` no es `open` y `qr` viene `null`, sigue consultando. Evolution a veces tarda un momento en armar el código.

## Errores

| Status | Código | Qué hacer en la pantalla |
| --- | --- | --- |
| 401 | `OPERATOR_UNAUTHORIZED` | La clave falta o no coincide. |
| 400 | `VALIDATION_ERROR` | Falta `businessId`. |
| 404 | `BUSINESS_NOT_FOUND` | Ese negocio no existe. |
| 503 | `API_PUBLIC_URL_REQUIRED` | El servidor no tiene la URL pública del API. Sin eso Evolution no puede avisar los mensajes. |
| 502 | `EVOLUTION_CONNECT_FAILED` | Evolution no respondió o rechazó la conexión. Se puede reintentar. |
| 429 | `RATE_LIMITED` | Demasiadas consultas, o 20 fallos de clave en production. Espera y vuelve a pedir. |

El alta sigue en [alta-operador.md](./alta-operador.md). Esta ruta tampoco usa el Bearer del dueño.
