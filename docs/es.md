# APRS

Siga estaciones **APRS** de radioaficionado en Gladys: el rastreador de un coche, un portátil, una
estación meteorológica, un digipeater. La integración lee la red mundial **APRS-IS**, que
retransmite los paquetes recibidos por miles de estaciones receptoras (igates).

**Solo recepción: nunca se transmite nada.** La integración se conecta a APRS-IS sin código
(`pass -1`), lo que la red solo permite para escuchar. No necesita radio ni licencia para seguir
una estación; sí para tener un rastreador.

## Qué obtiene

Un dispositivo por estación recibida, con el nombre de su indicativo y su SSID (`F4ABC-9`). Una
estación solo tiene las funciones que ya ha transmitido:

- **Posición** (latitud, longitud, como texto), **Distancia de casa** (km) y **En casa**, cuando su
  casa Gladys tiene ubicación;
- **Velocidad** (km/h), **Rumbo** (grados) y **Altitud** (m) de una estación móvil;
- **Último paquete** (fecha y hora) y **Comentario** (el comentario o estado de la estación);
- **Último mensaje**: el último mensaje APRS dirigido a la estación (`F1XYZ: texto`);
- para una estación meteorológica: **Temperatura**, **Humedad**, **Presión** (hPa), **Viento**,
  **Ráfaga** (km/h), **Dirección del viento**, **Lluvia (última hora)** y **Lluvia (24 h)**.

Cuando una estación transmite algo nuevo (su primera velocidad, un primer mensaje), su dispositivo
gana la función: Gladys propone actualizarlo en la pestaña Descubrimiento.

## Configuración

1. Instale la integración y abra su configuración.
2. **Indicativos que seguir**: los indicativos con su SSID, separados por comas, por ejemplo
   `F4ABC-9, F4ABC-13`. Un comodín sigue todos los indicativos que empiezan igual: `F4ABC*` (F4ABC-9, F4ABC-13… y también F4ABCD); `F4ABC` solo designa el SSID 0. 20 entradas
   como máximo, al menos 3 caracteres antes de un `*`, y 50 estaciones en total.
3. **Su indicativo** (opcional): el identificador en APRS-IS. Vacío, se usa el anónimo `N0CALL`.
4. **Servidor APRS-IS**: `rotate.aprs2.net:14580` por defecto, un servidor de la red elegido para
   usted. `euro.aprs2.net`, `noam.aprs2.net`, `asia.aprs2.net`… eligen una región.
5. **Casa Gladys** y **Radio de la casa**: la distancia se mide desde la ubicación de la casa
   (Ajustes → Casas); una estación está en casa dentro del radio (200 m por defecto).
6. **Idioma de los nombres y textos**: nombres de las funciones, frases, horas.
7. Haga clic en **Probar la conexión** y abra la pestaña **Descubrimiento** cuando se hayan
   recibido las estaciones (un rastreador transmite cada 1 a 30 minutos) y añádalas.

## Acciones

- **Probar la conexión**: se conecta al servidor APRS-IS con sus indicativos e indica el servidor
  que ha respondido.

## Escenas

Disparadores:

- **Una estación APRS llega a casa** y **Una estación APRS sale de casa**: la última posición ha
  cruzado el radio de la casa (la primera posición tras un arranque sirve de referencia, no es un
  movimiento). Variables: estación, hora, distancia.
- **Mensaje APRS recibido**: un mensaje dirigido a un indicativo seguido, una sola vez aunque el
  remitente lo repita. Variables: estación, indicativo del remitente, texto, hora.

Deje la estación vacía para reaccionar a todas las estaciones seguidas.

Acción **Leer el estado de una estación APRS**: una frase como «F4ABC-9 está a 12,3 km de casa,
último paquete a las 14:05.», y la posición, la distancia, la velocidad, la temperatura, el
comentario, el último mensaje y un enlace aprs.fi, para un mensaje o una condición. La distancia y la
velocidad valen -1 cuando se desconocen, la temperatura -100.

Los valores de los dispositivos (distancia, en casa, temperatura…) también sirven en las
condiciones y disparadores «estado de un dispositivo» habituales de las escenas.

## Panel

Widget **Estaciones APRS**: cada estación seguida con su distancia o «En casa», y la hora de su
último paquete. Toque una estación para ver sus detalles (posición, velocidad, tiempo,
comentario, último mensaje) y su página en aprs.fi; un ajuste oculta los enlaces aprs.fi.

## Límites

- **Solo recepción**: la integración no puede enviar mensajes ni posiciones, por diseño.
- APRS-IS solo transporta lo que un igate ha recibido: un rastreador fuera del alcance de todos
  los igates se calla, y su última posición sigue siendo la última conocida.
- Tras un reinicio, los valores vuelven con el siguiente paquete de cada estación.
- Los objetos e items (repetidores, eventos anunciados por una estación) no se siguen.
- Probada en la red APRS-IS real, sin rastreador propio: sus comentarios son bienvenidos en el
  foro.

## Solución de problemas

- **Ningún dispositivo en la pestaña Descubrimiento**: las estaciones no se han recibido desde el
  arranque. Compruébelas en [aprs.fi](https://aprs.fi/) (mismo indicativo, mismo SSID) y espere su
  próximo paquete.
- **«No se puede acceder al servidor APRS-IS»**: la integración lo reintenta sola, con 5 segundos
  a 5 minutos de intervalo. Compruebe que Gladys accede a Internet por el puerto 14580, o elija
  otro servidor.
- **Un comodín se ignora**: necesita al menos 3 caracteres antes del `*`.
- Registros detallados: configure `LOG_LEVEL=debug` en la integración.
