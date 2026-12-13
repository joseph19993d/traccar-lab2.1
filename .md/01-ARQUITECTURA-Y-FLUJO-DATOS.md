# 01 — Arquitectura Interna y Flujo de Datos

Este documento detalla cómo viaja la información dentro de Traccar desde que un rastreador GPS envía bytes por la red hasta que la posición se almacena en la base de datos, genera alertas/eventos, se transmite por WebSocket y se reenvía a sistemas externos.

---

## 1. Visión Global de los Subsistemas

Traccar se divide en **cuatro planos de ejecución concurrentes** coordinados mediante **Google Guice**:

1. **Plano de Ingesta IoT/GPS (Netty — `ServerManager`):**
   - Maneja miles de conexiones TCP/UDP/HTTP/MQTT concurrentes y no bloqueantes en los puertos `5001`–`5269`.
   - Decodifica tramas propietarias binarias o de texto hacia objetos normalizados `org.traccar.model.Position`.
2. **Plano de Procesamiento y Reglas de Negocio (`ProcessingHandler`):**
   - Encola posiciones secuencialmente por `deviceId` (garantizando orden por dispositivo sin bloquear a otros dispositivos).
   - Ejecuta una cadena de **19 Position Handlers** (enriquecimiento, filtrado, geocercas, geocodificación, odómetro, persistencia) seguida de **12 Event Handlers** (exceso de velocidad, ignición, geocercas, alarmas, mantenimiento, combustible, conducción).
3. **Plano de Estado en Memoria y Tiempo Real (`CacheManager` + `ConnectionManager` + `BroadcastService`):**
   - Mantiene un grafo en memoria (`CacheGraph`) con los dispositivos activos, sus grupos, usuarios asociados, geocercas, atributos computados y últimas posiciones para evitar consultas SQL repetitivas en cada paquete GPS.
   - Emite actualizaciones instantáneas a clientes WebSocket (`/api/socket`) y sincroniza nodos en clúster vía Redis o Multicast.
4. **Plano Web, API y Tareas de Fondo (`WebServer` + `ScheduleManager`):**
   - Jetty sirve la API REST (`/api/*`), WebSocket (`/api/socket`), MCP (`/api/mcp`), OIDC (`/api/oidc/*`), archivos multimedia (`/api/media/*`) y streaming HLS (`/api/stream/*`).
   - `ScheduleManager` ejecuta tareas periódicas de limpieza, reportes por correo, verificación de dispositivos inactivos y expiración de usuarios/dispositivos.

---

## 2. Pipeline de Red en Netty (`BasePipelineFactory`)

Cada protocolo registrado en `ProtocolConfig` extiende `BaseProtocol` y declara uno o más conectores (`TrackerServer` para TCP/UDP o `TrackerClient` para protocolos basados en polling/MQTT externo).

Cuando un dispositivo abre conexión o envía un datagrama, `BasePipelineFactory#initChannel` construye el siguiente pipeline Netty en orden:

```text
[Socket TCP / Datagrama UDP]
   │
   ▼
1. Transport Handlers (SSL opcional, HTTP codec, MQTT codec o FrameDecoder del protocolo)
   │  (Ej: LengthFieldBasedFrameDecoder, LineBasedFrameDecoder, CharacterDelimiterFrameDecoder)
   ▼
2. IdleStateHandler (cierra conexiones TCP inactivas tras `server.timeout` o `<protocolo>.timeout`)
   │
   ▼
3. OpenChannelHandler (registra/desregistra el canal abierto en el TrackerConnector)
   │
   ▼
4. NetworkForwarderHandler [Opcional: `server.forward`]
   │  (Reenvía paquetes TCP/UDP crudos en espejo a otro servidor IP:Puerto)
   ▼
5. NetworkMessageHandler (desempaqueta/empaqueta `NetworkMessage` con dirección remota)
   │
   ▼
6. StandardLoggingHandler (registra en logs el HEX crudo recibido/enviado con nombre de protocolo)
   │
   ▼
7. AcknowledgementHandler [Opcional: `server.delayAcknowledgement`]
   │  (Retiene respuestas ACK del protocolo hasta que la posición termine de procesarse/guardarse)
   ▼
8. Protocol Handlers (`BaseProtocolEncoder` + `BaseProtocolDecoder`)
   │  - Identifica el dispositivo por IMEI/uniqueId (`getDeviceSession`)
   │  - Guarda archivos multimedia si aplica (`MediaManager` / `VideoStreamManager`)
   │  - Convierte el payload del fabricante en `Position` (o `List<Position>`)
   ▼
9. RemoteAddressHandler (añade la IP del dispositivo en `position.attributes.ip` si está habilitado)
   │
   ▼
10. ProcessingHandler (orquestador central de negocio, eventos y base de datos)
   │
   ▼
11. MainEventHandler (gestiona cierre por idle timeout, excepciones de canal y logging de conexión)
```

---

## 3. Pipeline de Posiciones (`ProcessingHandler`)

Cuando `ProcessingHandler` recibe un objeto `Position`:

1. **Registro en `CacheManager`:** Asegura que el árbol de entidades del `deviceId` (dispositivo, grupos, geocercas, atributos, mantenimientos, notificaciones) esté cargado en memoria.
2. **Reordenamiento Temporal (`BufferingManager`):** Si `server.buffering.threshold` > 0, retiene brevemente las posiciones para ordenarlas cronológicamente por `fixTime` antes de procesarlas.
3. **Cola FIFO por Dispositivo (`Map<Long, Queue<QueuedPosition>>`):** Si un dispositivo envía una ráfaga de posiciones, se procesan estrictamente una tras otra para que cálculos dependientes del estado anterior (distancia, horas de motor, viajes/paradas, entrada/salida de geocerca) sean exactos, mientras otros dispositivos se procesan en paralelo.

### 3.1. Los 19 Position Handlers (Orden Exacto de Ejecución)

Cada handler extiende `BasePositionHandler` y llama a `callback.processed(filtered)`. Si `filtered == true`, la cadena se detiene y la posición no se persiste ni dispara eventos.

| # | Handler (`org.traccar.handler.*`) | Función Principal |
|---|---|---|
| 1 | `ComputedAttributesHandler.Early` | Evalúa expresiones JEXL configuradas con flag `early` (ej. transformar un atributo crudo o corregir `valid` antes de filtrar). |
| 2 | `OutdatedHandler` | Si la posición no tiene fix GPS válido (`valid=false`), opcionalmente rellena coordenadas y fecha de la última posición conocida marcándola como `outdated=true`. |
| 3 | `TimeHandler` | Sobrescribe `fixTime` con `deviceTime` o `serverTime` si se configuró `time.override` para corregir relojes GPS defectuosos. |
| 4 | `GeolocationHandler` | *(Opcional: `geolocation.enable`)* Si no hay GPS válido pero la trama trae torres celulares (`CellTower`) o redes WiFi (`WifiAccessPoint`), obtiene lat/lon mediante Google/OpenCellID/Unwired. |
| 5 | `HemisphereHandler` | Corrige signo de latitud/longitud si se configuró `location.latitudeHemisphere` / `longitudeHemisphere`. |
| 6 | `MapMatcherHandler` | *(Opcional: `mapMatcher.enable`)* Ajusta las coordenadas GPS a la geometría vial real (snap-to-road). |
| 7 | `DistanceHandler` | Calcula la distancia incremental (`distance`) respecto a la última posición y acumula el odómetro total (`totalDistance`). |
| 8 | `FilterHandler` | *(Opcional: `filter.enable`)* Filtra y descarta posiciones inválidas, duplicadas, con velocidad excesiva irreal, saltos de distancia, futuras o estáticas (`filter.zero`, `filter.duplicate`, `filter.distance`, `filter.maxSpeed`, etc.). |
| 9 | `GeofenceHandler` | Evalúa todas las geocercas vinculadas al dispositivo/grupo y guarda la lista de IDs activos en `position.geofenceIds`. |
| 10 | `GeocoderHandler` | *(Opcional: `geocoder.enable`)* Resuelve lat/lon a dirección postal legible (`position.address`) usando caché LRU y cualquiera de los 24 proveedores (Nominatim, Google, PlusCodes, Mapbox, etc.). |
| 11 | `SpeedLimitHandler` | *(Opcional: `speedLimit.enable`)* Consulta el límite de velocidad real de la calle vía Overpass (OpenStreetMap) y lo asigna en el atributo `speedLimit`. |
| 12 | `MotionHandler` | Determina si el vehículo está en movimiento (`motion = true/false`) basándose en el umbral de velocidad (`event.motion.speedThreshold`) si el GPS no lo reportó nativamente. |
| 13 | `BusinessHandler` | Marca si la posición ocurrió en horario laboral (`business`) según calendarios vinculados. |
| 14 | `ComputedAttributesHandler.Late` | Evalúa los atributos computados JEXL normales (ej. convertir voltaje ADC a nivel de combustible, detectar alarmas personalizadas, mapear estados CAN). |
| 15 | `DriverHandler` | Identifica el conductor (`driverUniqueId`) desde iButton/RFID reportado o atributo heredado. |
| 16 | `CopyAttributesHandler` | *(Opcional: `processing.copyAttributes.enable`)* Copia atributos persistentes configurados en `processing.copyAttributes` (ej. `ignition`, `driverUniqueId`, `power`) desde la última posición cuando la trama actual no los incluye. |
| 17 | `EngineHoursHandler` | Calcula y acumula las horas de motor (`hours`) mientras `ignition == true`. |
| 18 | `PositionForwardingHandler` | *(Opcional: `forward.url`)* Reenvía asíncronamente la posición enriquecida hacia sistemas externos (Webhook JSON/URL, Kafka, MQTT, RabbitMQ AMQP, Redis o Wialon) con reintentos. |
| 19 | `DatabaseHandler` | Inserta la `Position` en la tabla `tc_positions` (individualmente o mediante `PositionBatchWriter`) y registra estadísticas (`StatisticsManager`). |

---

### 3.2. Los 12 Event Handlers (Detección de Alertas y Eventos)

Si la posición no fue filtrada, pasa a la fase de análisis de eventos (`org.traccar.handler.events.*`). Cada evento detectado se envía a `NotificationManager#updateEvents`:

| # | Event Handler | Tipos de `Event` que Genera |
|---|---|---|
| 1 | `MediaEventHandler` | `media` (cuando el dispositivo adjunta foto, audio o video). |
| 2 | `CommandResultEventHandler` | `commandResult` (cuando el dispositivo responde a un comando enviado). |
| 3 | `OverspeedEventHandler` | `deviceOverspeed` (exceso de velocidad por atributo de dispositivo, geocerca o límite vial OSM, respetando duración mínima y no repetición). |
| 4 | `BehaviorEventHandler` | `hardAcceleration`, `hardBraking`, `hardCornering` (conducción brusca). |
| 5 | `FuelEventHandler` | `deviceFuelDrop`, `deviceFuelIncrease` (robo/caída brusca o recarga de combustible). |
| 6 | `MotionEventHandler` | `deviceMoving`, `deviceStopped` (máquina de estados de viajes y paradas `MotionProcessor` / `NewMotionProcessor`). |
| 7 | `GeofenceEventHandler` | `geofenceEnter`, `geofenceExit` (comparando `geofenceIds` de la posición anterior vs actual y validando calendario de la geocerca). |
| 8 | `ProximityEventHandler` | Eventos de proximidad respecto a puntos o geocercas. |
| 9 | `AlarmEventHandler` | `alarm` (SOS, batería baja, corte de energía, remolque, jamming, choque, puerta abierta, etc., desde `position.attributes.alarm`). |
| 10 | `IgnitionEventHandler` | `ignitionOn`, `ignitionOff` (cambio de estado de encendido del motor). |
| 11 | `MaintenanceEventHandler` | `maintenance` (cuando un acumulador como `totalDistance` u `hours` cruza el intervalo periódico de un mantenimiento configurado). |
| 12 | `DriverEventHandler` | `driverChanged` (cambio de `driverUniqueId`). |

> **Eventos adicionales fuera del pipeline de posición:** `ConnectionManager` y `TaskDeviceInactivityCheck` generan `deviceOnline`, `deviceUnknown`, `deviceOffline`, `deviceInactive` y `queuedCommandSent`.

---

### 3.3. Post-Procesamiento (`PostProcessHandler`)

Finalmente, `PostProcessHandler`:
1. Verifica si la posición recibida es cronológicamente la más reciente del dispositivo.
2. Si lo es, actualiza `CacheManager` y la columna `positionid` en `tc_devices` (`DeviceUpdateManager`).
3. Notifica a `ConnectionManager#updatePosition`, que empuja el JSON en tiempo real a todos los usuarios autorizados conectados por **WebSocket (`/api/socket`)** y lo propaga por `BroadcastService`.
4. Libera el `AcknowledgementHandler` para confirmar recepción al GPS y desencola la siguiente posición de ese dispositivo.

---

## 4. Notificaciones, Reenvío Externo y Escalado Horizontal

### 4.1. Sistema de Notificaciones (`NotificationManager` + `NotificatorManager`)
Cuando se genera un `Event`:
1. Se persiste en `tc_events`.
2. Se reenvía externamente si hay un `EventForwarder` activo (`event.forward.url`: JSON HTTP, Kafka, MQTT o AMQP).
3. Se buscan reglas `Notification` (`tc_notifications`) activas para ese tipo de evento (y calendario válido) vinculadas a los usuarios que tienen permiso sobre el dispositivo.
4. Se renderiza el mensaje usando plantillas **Apache Velocity** ubicadas en `templates/short/` y `templates/full/` (con soporte multi-idioma).
5. Se despacha de forma aislada a través de los **9 Notificadores** disponibles en `org.traccar.notificators`:
   - `web` (`NotificatorWeb` — alerta emergente vía WebSocket)
   - `mail` (`NotificatorMail` — correo electrónico SMTP)
   - `sms` (`NotificatorSms` — vía pasarela HTTP o AWS SNS)
   - `firebase` (`NotificatorFirebase` — push notifications FCM a apps móviles)
   - `traccar` (`NotificatorTraccar` — servicio oficial push de Traccar Manager)
   - `telegram` (`NotificatorTelegram` — Bot API de Telegram)
   - `whatsapp` (`NotificatorWhatsapp` — WhatsApp Business Cloud API)
   - `pushover` (`NotificatorPushover` — notificaciones Pushover)
   - `command` (`NotificatorCommand` — ejecuta automáticamente un comando guardado sobre el GPS al ocurrir el evento, ej. cortar motor al salir de una geocerca).

### 4.2. Escalado Horizontal (`BroadcastService`)
Si se despliegan múltiples instancias de Traccar detrás de un balanceador de carga compartiendo la misma base de datos (`web.persistSession = true`):
- `broadcast.type = multicast` (UDP Multicast en red local) o `broadcast.type = redis` (Pub/Sub en Redis).
- Sincroniza entre todos los nodos: actualizaciones de `Device`, `Position`, `Event`, invalidación de objetos/permisos en `CacheManager` y revocación de tokens.

### 4.3. Tareas Programadas (`org.traccar.schedule`)
`ScheduleManager` ejecuta periódicamente:
- `TaskReports`: Evalúa reportes agendados (`tc_reports` con `calendarId`) y los envía en Excel por correo (`ReportMailer`).
- `TaskDeviceInactivityCheck`: Detecta dispositivos sin reportar durante su umbral de inactividad y lanza `deviceInactive`.
- `TaskExpirations`: Deshabilita usuarios o dispositivos cuya fecha `expirationTime` haya vencido y limpia enlaces compartidos.
- `TaskClearStatus`: Limpia estados de conexión al reiniciar.
- `TaskDeleteTemporary`: Limpia archivos temporales/multimedia antiguos.
- `TaskWebSocketKeepalive`: Envía tramas vacías `{}` periódicas para mantener vivos los WebSockets detrás de proxies (Nginx/Cloudflare).
- `TaskSessionTimeout` y `TaskHealthCheck`: Control de timeouts y monitoreo interno de salud de la JVM.

