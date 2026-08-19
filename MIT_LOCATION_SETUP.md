# Configuración de ubicación en MIT App Inventor (AtukyRide)

La parte web de AtukyRide ya gestiona los estados de ubicación (permiso no
concedido, GPS apagado, ubicación disponible) y se comunica con MIT App
Inventor mediante `WebViewString`. Para que funcione al **instalar la app por
primera vez**, debes configurar el lado nativo con **LocationSensor** (que
solicita el permiso de ubicación de Android automáticamente) y el **WebViewer**.

## Componentes necesarios

Añade estos componentes a la pantalla que contiene el WebViewer:

| Componente   | Tipo                        | Nota |
|--------------|-----------------------------|------|
| `WebViewer1` | WebViewer                   | El que carga AtukyRide |
| `LocationSensor1` | LocationSensor (no visible) | Solicita el permiso de forma nativa y entrega la posición |

## Propiedades del WebViewer1

- `HomeUrl`: la URL donde está publicado AtukyRide (Vercel, etc.).
- `UsesLocation`: **marcada**. Esto habilita la geolocalización dentro del
  WebView para que `navigator.geolocation` también pueda funcionar.
- `WebViewString`: inicialmente vacía.

## Protocolo de mensajes

### Web → MIT (`WebViewer1.WebViewString` cambia desde la web)

- `LOCATION|REQUEST|n` — la web pide que MIT solicite el permiso de ubicación
  y encienda el sensor (el `n` es un contador para que el evento se dispare).
- `LOCATION|ACK` — la web confirma que ya consumió un mensaje entrante.

### MIT → Web (bloques setean `WebViewer1.WebViewString`)

- `LOCATION|DATA|lat,lng` — posición actual del sensor.
- `LOCATION|GRANTED` — permiso concedido (ubicación disponible o no).
- `LOCATION|NO_PERMISSION` — el usuario negó el permiso.
- `LOCATION|GPS_OFF` — permiso concedido pero la ubicación del teléfono está
  desactivada.

## Bloques a construir

### 1. WebViewer1.WebViewStringChanged

Cuando `text` contiene "LOCATION|REQUEST|":

- `call LocationSensor1.Start`

Cuando `text` es "LOCATION|ACK":

- `set WebViewer1.WebViewString to ""`  (resetea para recibir mensajes nuevos)

### 2. LocationSensor1.LocationChanged

- `set WebViewer1.WebViewString to "LOCATION|DATA|" + latitude + "|" + longitude`

(Al cambiar `WebViewString`, la web lo detecta y muestra el mapa. No necesitas
volver a abrir la app.)

### 3. LocationSensor1.StatusChanged

- Si el texto del estado indica **permiso denegado**:
  `set WebViewer1.WebViewString to "LOCATION|NO_PERMISSION"`
- Si `LocationSensor1.Available` es **falso** (ubicación del teléfono apagada):
  `set WebViewer1.WebViewString to "LOCATION|GPS_OFF"`
- En otro caso (disponible / ejecutándose):
  `set WebViewer1.WebViewString to "LOCATION|GRANTED"`

## Flujo resultante

1. El usuario instala y abre AtukyRide.
2. La web detecta que no tiene permiso y envía `LOCATION|REQUEST|1`.
3. `LocationSensor1.Start` dispara el diálogo nativo de Android de permiso de
   ubicación.
4. El usuario concede el permiso.
5. Si la ubicación del teléfono está activa, `LocationChanged` envía
   `LOCATION|DATA|lat,lng` → la web muestra el mapa centrado en el usuario.
6. Si está apagada, la web muestra "Activa tu ubicación"; en cuanto el usuario
   la activa, el sensor vuelve a entregar posición y la web lo detecta **sin
   cerrar la app**.
7. Mientras el usuario se desplaza, `LocationChanged` sigue enviando posición y
   el marcador se actualiza en tiempo real.

## Notas

- No intentes encender el GPS automáticamente: Android no lo permite. La app
  solo guía al usuario para activar la ubicación.
- Mantén el resto de bloques existentes de AtukyRide (foto de perfil, etc.)
  intactos; el protocolo de ubicación usa su propio prefijo `LOCATION|`.
- Si pruebas en un navegador de escritorio, la app funciona con
  `navigator.geolocation` sin necesidad del LocationSensor.