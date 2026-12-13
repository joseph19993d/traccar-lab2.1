# 04 — Protocolos GPS, Configuración y Guía de Desarrollo (Contexto IA)

Este documento explica el funcionamiento de los **269 protocolos GPS**, el sistema jerárquico de configuración (`Keys.java`) y las **reglas y recetas de desarrollo** que deben seguirse en futuras peticiones sobre este repositorio.

---

## 1. Arquitectura de los 269 Protocolos GPS (`org.traccar.protocol`)

Cada fabricante de GPS tiene su propio formato de trama (binario, ASCII delimitado, HTTP JSON/Query, Protobuf o MQTT). Traccar aísla cada protocolo en el paquete `org.traccar.protocol` usando una convención estricta:

1. **Registro y Puerto (`ProtocolConfig.java`):**
   - Registra las **269 clases `*Protocol.java`** asignándoles puertos consecutivos desde **`5001` hasta `5269`**.
   - El nombre interno del protocolo se deriva quitando el sufijo `Protocol` en minúsculas (`BaseProtocol.nameFromClass`), por ejemplo: `TeltonikaProtocol` → `"teltonika"`.
2. **Componentes típicos de un protocolo `<Nombre>`:**
   - `<Nombre>Protocol.java` *(extiende `BaseProtocol`)*: Define si usa TCP, UDP o ambos (`addServer(new TrackerServer(config, getName(), isDatagram) { ... })`), declara comandos soportados (`setSupportedDataCommands(...)`) y ensambla el pipeline de handlers.
   - `<Nombre>FrameDecoder.java` *(opcional, extiende `BaseFrameDecoder`)*: Fragmenta el stream TCP en paquetes completos cuando los delimitadores estándar de Netty no bastan.
   - `<Nombre>ProtocolDecoder.java`: Decodifica el paquete entrante (`ByteBuf`, `String`, `FullHttpRequest` o `MqttPublishMessage`) y retorna una `Position`, una `Collection<Position>` o `null` (ej. en paquetes de login/heartbeat tras enviar el ACK correspondiente).
     - Clases base según transporte:
       - `BaseProtocolDecoder` (TCP / UDP binario o texto)
       - `BaseHttpProtocolDecoder` (HTTP POST/GET como `OsmAnd`, `Flespi`, `OwnTracks`, `TtnHttp`)
       - `BaseMqttProtocolDecoder` (MQTT directo al puerto del protocolo)
       - `BaseMediaProtocolDecoder` (protocolos con cámaras/video/fotos)
   - `<Nombre>ProtocolEncoder.java` *(opcional, extiende `BaseProtocolEncoder` o `StringProtocolEncoder`)*: Codifica objetos `Command` (ej. `engineStop`, `engineResume`, `positionSingle`, `rebootDevice`, `custom`) al formato nativo del GPS.

### Tabla de Protocolos Frecuentes y Puertos por Defecto

| Protocolo | Clase | Puerto Default | Uso Típico / Dispositivos Populares |
|---|---|---|---|
| `gps103` | `Gps103Protocol` | `5001` | Coban GPS103, TK102, TK103 clones |
| `tk103` | `Tk103Protocol` | `5002` | Rastreadores TK103 / Xexun variantes |
| `gl200` | `Gl200Protocol` | `5004` | Queclink serie GV / GL (GL200, GL300, GV300, GV500...) |
| `xexun` | `XexunProtocol` | `5006` | Xexun TK101/102/103 originales |
| `suntech` | `SuntechProtocol` | `5011` | Suntech ST300, ST310U, ST600, ST940, ST4310 |
| `h02` | `H02Protocol` | `5013` | Sinotrack ST-901 / H02 genéricos económicos |
| `meitrack` | `MeitrackProtocol` | `5020` | Meitrack MVT380, T366, T333, P99G |
| `gt06` | `Gt06Protocol` | `5023` | Concox / Jimi IoT (GT06N,JM-VL01, VL02, VL03, AT4, WeTrack2) |
| `teltonika` | `TeltonikaProtocol` | `5027` | Teltonika FMB920, FMC130, FMC150, FMB120, FMM130, TAT100 (Codec 8, 8E, 12, 16) |
| `ruptela` | `RuptelaProtocol` | `5046` | Ruptela FM-Eco4, FM-Pro4, Trace5 |
| `osmand` | `OsmAndProtocol` | `5055` | **App móvil oficial Traccar Client** y OsmAnd (HTTP) |
| `calamp` | `CalAmpProtocol` | `5082` | CalAmp LMU series (UDP) |
| `watch` | `WatchProtocol` | `5093` | Relojes GPS / Smartwatches infantiles 3G/4G |
| `jt808` | `Jt808Protocol` | `5130` | Estándar chino JT/T 808 (flotas, MDVRs, transporte público) |
| `wialon` | `WialonProtocol` | `5163` | Wialon IPS 1.1 / 2.0 (reenvío entre plataformas) |
| `huabao` | `HuabaoProtocol` | `5155` | Variantes JT808 / Huabao |
| `queclink` / `fifotrack` / `eelink` | Varios | `5064` (`eelink`), `5150` (`fifotrack`) | Dispositivos industriales Eelink / Fifotrack |
| `jt1078` | `Jt1078Protocol` | `5263` | **Streaming de video MDVR en tiempo real** (convertido a HLS en `/api/stream/...`) |

> **Nota sobre habilitación de puertos en `6.18.1`:**
> `ServerManager` almacena la lista de los 269 protocolos en la tabla `tc_protocols`. Por defecto todos arrancan habilitados en su puerto (`ALL`), pero se pueden filtrar en el XML con `protocols.enable` (lista separada por comas) o activar/desactivar individualmente en caliente desde la API (`PUT /api/protocols/{id}`).

---

## 2. Sistema de Configuración Jerárquico (`Config` y `Keys.java`)

Todas las llaves de configuración existen tipadas en **`src/main/java/org/traccar/config/Keys.java`** (~2,457 líneas).

### 2.1. Fuentes de Configuración Global
1. **Archivo XML** (`debug.xml` en desarrollo, `traccar.xml` en producción):
   ```xml
   <entry key='web.port'>8082</entry>
   ```
2. **Variables de Entorno** (si `config.useEnvironmentVariables = true` o `TRACCAR_CONFIG_USE_ENVIRONMENT_VARIABLES=true`):
   - Convierte puntos y camelCase a `UPPER_SNAKE_CASE` con prefijo `TRACCAR_` (ej. `database.url` → `TRACCAR_DATABASE_URL`).

### 2.2. Jerarquía de Prioridad por Atributos (`AttributeUtil` / `LookupContext`)
Muchas claves en `Keys.java` declaran múltiples ámbitos (`KeyType.DEVICE`, `KeyType.GROUP`, `KeyType.USER`, `KeyType.SERVER`, `KeyType.CONFIG`). Cuando Traccar evalúa una propiedad para un dispositivo (ej. `event.overspeed.notRepeat` o `speedLimit`), busca en orden del más específico al más general:

```text
1. Atributos del Dispositivo (Device.attributes)
   ▼ (si no existe)
2. Atributos del Grupo -> Grupo Padre (Group.attributes recursivo)
   ▼ (si no existe)
3. Atributos del Servidor (Server.attributes en BD)
   ▼ (si no existe)
4. Archivo XML de Configuración / Variable de Entorno + Valor por defecto en Keys.java
```

### 2.3. Llaves de Configuración Más Importantes

| Categoría | Llaves Clave (`Keys.java`) |
|---|---|
| **Web / API / MCP** | `web.port` (`8082`), `web.address`, `web.path`, `web.override`, `web.origin` (CORS), `web.sessionTimeout`, `web.persistSession`, `web.serviceAccountToken`, `web.mcp.enable`, `web.console` |
| **Base de Datos** | `database.driver`, `database.url`, `database.user`, `database.password`, `database.maxPoolSize`, `database.changelog` (`./schema/changelog-master.xml`), `database.saveOriginal`, `database.positionsHistoryDays` |
| **Servidor Red GPS** | `server.timeout`, `server.buffering.threshold`, `server.delayAcknowledgement`, `server.forward`, `protocols.enable`, `<protocolo>.port`, `<protocolo>.timeout`, `<protocolo>.ssl` |
| **Filtrado** | `filter.enable`, `filter.invalid`, `filter.zero`, `filter.duplicate`, `filter.future`, `filter.accuracy`, `filter.approximate`, `filter.static`, `filter.distance`, `filter.maxSpeed`, `filter.minPeriod` |
| **Geocodificación** | `geocoder.enable`, `geocoder.type` (`nominatim`, `google`, `mapbox`, `pluscodes`, `here`, `locationiq`...), `geocoder.url`, `geocoder.key`, `geocoder.cacheSize`, `geocoder.onRequest`, `geocoder.ignorePositions` |
| **Reenvío Externo** | `forward.type` (`url`, `json`, `kafka`, `mqtt`, `amqp`, `redis`, `wialon`), `forward.url`, `forward.header`, `forward.topic`, `event.forward.type`, `event.forward.url` |
| **Notificaciones** | `notificator.types` (ej. `web,mail,firebase,telegram`), `mail.smtp.host`, `mail.smtp.port`, `sms.http.url`, `notificator.telegram.key`, `notificator.firebase.serviceAccount` |
| **Viajes y Eventos** | `report.trip.minimalTripDistance`, `report.trip.minimalTripDuration`, `report.trip.minimalParkingDuration`, `report.trip.useIgnition`, `event.motion.speedThreshold`, `status.timeout` |

---

## 3. Reglas Obligatorias de Desarrollo y Contexto para Futuras Peticiones

> **IMPORTANTE PARA AGENTES DE IA Y DESARROLLADORES:** Antes de modificar código en este repositorio, respeta siempre estas convenciones del proyecto.

### 3.1. Reglas de Pruebas Unitarias (`AGENTS.md`)
Definidas explícitamente en `AGENTS.md` en la raíz del repositorio:
1. **Seguir el estilo de los tests de protocolo existentes** (extender `ProtocolTest`, instanciar el decoder con `inject(new MiProtocolDecoder(null))`, usar `verifyPosition`, `verifyPositions`, `verifyAttributes`, `verifyNull`, `binary(...)`, `text(...)`, `request(...)`).
2. **Verificar como máximo UN (1) atributo por caso de prueba, y DOS (2) únicamente si es estrictamente necesario.**
   - En lugar de encadenar 10 `assertEquals` de distintos sensores en un mismo mensaje, enfoca cada aserción/caso siguiendo el patrón de `position(Checks.ATTRIBUTES)` o los helpers de `ProtocolTest`.

### 3.2. Estilo de Código y Checkstyle (`gradle/checkstyle.xml` y `.editorconfig`)
- **Java 21**, indentación de **4 espacios** (sin tabs), codificación **UTF-8**.
- Siempre ejecutar `.\gradlew.bat check` después de editar archivos `.java`: Gradle ejecuta **Checkstyle 14.4.0** además de JUnit 5; cualquier import sin usar, línea mal formateada o llave fuera de estándar hará fallar `checkstyleMain` o `checkstyleTest`.
- Usar `jakarta.inject.Inject`, `jakarta.inject.Singleton`, `jakarta.ws.rs.*` y `jakarta.servlet.*` (ecosistema **Jakarta EE 10**, nunca `javax.ws.rs` ni `javax.servlet`).

---

## 4. Recetas Rápidas para Peticiones Frecuentes

### Receta A: Agregar un Nuevo Endpoint REST
1. Si pertenece a un dominio existente, edita la clase correspondiente en `src/main/java/org/traccar/api/resource/` (por ejemplo, `DeviceResource.java`).
2. Si es un recurso nuevo, crea `MiRecursoResource.java` dentro de `org.traccar.api.resource`:
   - `ApiResourceConfig` escanea automáticamente todo el paquete `org.traccar.api.resource`, por lo que **no requiere registro manual** si está en ese paquete.
   - Extiende `BaseResource` (o `SimpleObjectResource<MiModelo>` / `ExtendedObjectResource<MiModelo>` si es un CRUD estándar).
   - Añade `@Path("mi-ruta")`, `@Produces(MediaType.APPLICATION_JSON)`, `@Consumes(MediaType.APPLICATION_JSON)`.
   - Usa `permissionsService.checkPermission(...)` o `permissionsService.checkAdmin(getUserId())` para validar seguridad (por defecto `SecurityRequestFilter` ya exige usuario autenticado salvo que pongas `@PermitAll`).
3. Documenta el endpoint en `openapi.yaml` (y agrega `x-mcp: true` si quieres que quede disponible automáticamente en `/api/mcp` para agentes IA).

### Receta B: Agregar una Nueva Tabla o Columna en Base de Datos
1. Crea o actualiza el changelog XML en `schema/` e inclúyelo al final de `schema/changelog-master.xml` (usando tipos agnósticos de Liquibase como `BIGINT`, `VARCHAR(...)`, `BOOLEAN`, `TIMESTAMP`, `TEXT`/`CLOB`).
2. Crea o actualiza el POJO en `src/main/java/org/traccar/model/`:
   - Extiende `BaseModel` o `ExtendedModel`.
   - Anota la clase con `@StorageName("tc_mi_tabla")`.
   - Asegúrate de que los nombres de *getters/setters* coincidan (case-insensitive) con las columnas SQL, y marca con `@QueryIgnore` cualquier propiedad que no exista como columna física en la tabla.
3. Si el modelo participa en el sistema de permisos (`tc_user_*`, `tc_group_*`, `tc_device_*`), crea las tablas de unión en Liquibase y agrega la clase a la lista `CLASSES` en `src/main/java/org/traccar/model/Permission.java` (y si requiere caché en tiempo real, en `CacheGraph` / `CacheManager`).

### Receta C: Modificar o Crear un Protocolo GPS
1. Crea `<Nombre>Protocol.java` y `<Nombre>ProtocolDecoder.java` en `src/main/java/org/traccar/protocol/`.
2. Si es un protocolo nuevo, regístralo con el siguiente puerto libre en `src/main/java/org/traccar/config/ProtocolConfig.java`.
3. En el decoder, resuelve siempre el dispositivo con:
   ```java
   DeviceSession deviceSession = getDeviceSession(channel, remoteAddress, uniqueId);
   if (deviceSession == null) {
       return null;
   }
   Position position = new Position(getProtocolName());
   position.setDeviceId(deviceSession.getDeviceId());
   ```
   *(Si la trama no contiene coordenadas GPS válidas sino solo telemetría/estado, llama a `getLastLocation(position, deviceTime)`).*
4. Crea su test en `src/test/java/org/traccar/protocol/<Nombre>ProtocolDecoderTest.java` extendiendo `ProtocolTest` y respetando estrictamente `AGENTS.md`.

### Receta D: Agregar Nueva Lógica al Procesar Cada Posición GPS
- **Para enriquecer/modificar/filtrar la posición antes de guardarla en BD:** Crea una subclase de `BasePositionHandler` en `src/main/java/org/traccar/handler/` e insértala en la posición adecuada de la lista `positionHandlers` dentro de `ProcessingHandler.java` (y su `@Provides` en `MainModule.java` si es opcional por configuración).
- **Para detectar un nuevo tipo de alerta/evento:** Añade la constante `TYPE_*` en `Event.java`, crea una subclase de `BaseEventHandler` en `src/main/java/org/traccar/handler/events/`, agrégala a `eventHandlers` en `ProcessingHandler.java` y crea sus plantillas Velocity `.vm` en `templates/short/` y `templates/full/`.
