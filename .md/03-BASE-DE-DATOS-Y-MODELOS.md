# 03 — Base de Datos, Liquibase, Storage API y Modelos

Traccar utiliza una arquitectura de acceso a datos ligera, tipada y de muy baja sobrecarga en `org.traccar.storage` (sin depender de Hibernate/JPA), respaldada por **HikariCP** y migraciones declarativas con **Liquibase**.

---

## 1. Motores SQL Soportados y Migraciones (`DatabaseModule`)

### Motores Compatibles
- **H2 Database** (`org.h2.Driver`): Usado en `debug.xml` y `setup/traccar.xml` por defecto para pruebas rápidas (no recomendado para producción con alta carga).
- **MySQL 8+ / MariaDB** (`com.mysql.cj.jdbc.Driver` / `org.mariadb.jdbc.Driver`).
- **PostgreSQL / TimescaleDB** (`org.postgresql.Driver`): Excelente para millones de posiciones históricas (ver `docker/compose/traccar-timescaledb.yaml`).
- **Microsoft SQL Server** (`com.microsoft.sqlserver.jdbc.SQLServerDriver`).
- **Modo en Memoria (`database.memory = true`)**: Usa `MemoryStorage` sin base de datos SQL (útil para tests o gateways efímeros).

### Liquibase (`schema/`)
Al iniciar `DatabaseModule`, si `database.changelog` está definido (por defecto `./schema/changelog-master.xml`), Traccar ejecuta automáticamente todas las migraciones pendientes desde `changelog-4.0-clean.xml` hasta `changelog-6.18.0.xml`.

> **Nota de desbloqueo:** Si el servidor se cerró abruptamente durante una migración, Liquibase puede dejar bloqueada la tabla `DATABASECHANGELOGLOCK`. Se desbloquea ejecutando:
> `UPDATE DATABASECHANGELOGLOCK SET locked = 0;`

---

## 2. Cómo Funciona el Motor `Storage` (`org.traccar.storage`)

En lugar de escribir SQL disperso por el código, Traccar usa la interfaz `Storage` implementada por `DatabaseStorage` y `QueryBuilder`:

1. **Mapeo Modelo → Tabla:** Cada clase en `org.traccar.model` lleva la anotación `@StorageName("tc_nombre")` (ej. `Device.java` → `@StorageName("tc_devices")`).
2. **Mapeo Propiedad → Columna:** `QueryBuilder` inspecciona por reflexión los *getters* y *setters* JavaBeans.
   - Si un método tiene `@QueryIgnore`, no se lee ni escribe en SQL (ej. campos transitorios o calculados en memoria).
   - El campo `Map<String, Object> attributes` heredado de `ExtendedModel` se serializa/deserializa automáticamente como **texto JSON** en la columna `attributes` de cada tabla.
3. **Consultas Declarativas (`Request`):**
   ```java
   Device device = storage.getObject(Device.class, new Request(
       new Columns.All(),
       new Condition.Equals("uniqueId", imei)
   ));
   ```
   - `Columns`: `Columns.All()`, `Columns.Include(...)`, `Columns.Exclude("id", "attributes")`.
   - `Condition`: `Equals`, `Compare`, `Between`, `Contains` (búsqueda por keyword), `Permission` (hace `INNER JOIN` automático con las tablas `tc_user_*` / `tc_group_*`, incluyendo herencia por jerarquía de grupos), `LatestPositions`, `Merge` (`AND` / `OR`).
   - `Order`: Ordenamiento ascendente/descendente + `LIMIT` y `OFFSET`.
   - `getObjectsStream(...)`: Devuelve un `Stream<T>` que mantiene el `ResultSet` en streaming para no saturar la memoria RAM en reportes grandes.

---

## 3. Jerarquía de Clases en `org.traccar.model`

```text
BaseModel (id: long)
 └── ExtendedModel (attributes: Map<String, Object> + helpers getString/getDouble/getBoolean/getInteger/getLong)
      ├── Schedulable (calendarId: long)
      │    ├── Geofence, Notification, Report
      ├── GroupedModel (groupId: long)
      │    └── Device, Group
      ├── BaseCommand (deviceId, type, textChannel)
      │    ├── Command (description — comando guardado en tc_commands)
      │    └── QueuedCommand (comando en cola offline en tc_commands_queue)
      ├── Position (protocol, serverTime, deviceTime, fixTime, valid, latitude, longitude, altitude, speed, course, address, accuracy, network, geofenceIds)
      ├── Event (type, eventTime, deviceId, positionId, geofenceId, maintenanceId)
      ├── User (name, email, login, hashedPassword, salt, readonly, administrator, map, latitude, longitude, zoom, coordinateFormat, disabled, expirationTime, deviceLimit, userLimit, deviceReadonly, limitCommands, disableReports, fixedEmail, poiLayer, totpKey, temporary)
      ├── Server, Attribute, Calendar, Driver, Maintenance, Order, Point, Statistics
```

> **Unidades internas importantes en `Position` y `Device`:**
> - **`Position.speed`**: Siempre se almacena internamente en **nudos (`knots`)** (`UnitsConverter` convierte desde km/h, mph o m/s al decodificar).
> - **Distancias (`distance`, `totalDistance`, radios de geocerca)**: Siempre en **metros (`m`)**.
> - **Horas de motor (`hours`) y duraciones**: Siempre en **milisegundos (`ms`)**.
> - **Fechas (`fixTime`, `deviceTime`, `serverTime`, `eventTime`)**: Siempre en **UTC (`java.util.Date`)**.

---

## 4. Diccionario Completo de las 52 Tablas SQL (`tc_*`)

### 4.1. Tablas de Entidades Principales (22 tablas)

| Tabla SQL | Modelo Java | Propósito y Columnas Clave |
|---|---|---|
| `tc_servers` | `Server` | Fila única con configuración global del servidor (registro abierto, solo lectura, mapa por defecto, URL anuncios, OIDC, `attributes`). |
| `tc_users` | `User` / `ManagedUser` | Cuentas de usuario, hashes PBKDF2 (`hashedpassword`, `salt`), límites (`devicelimit`, `userlimit`), rol `administrator`, secreto 2FA `totpkey`, expiración y `attributes`. |
| `tc_devices` | `Device` / `LinkedDevice` | Dispositivos GPS registrados: `name`, `uniqueid` (IMEI), `lastupdate`, `positionid` (puntero a última posición), `groupid`, `phone`, `model`, `contact`, `category`, `disabled`, `expirationtime`, `motionstate`/`overspeedstate`, `attributes`. |
| `tc_groups` | `Group` | Agrupación jerárquica de dispositivos: `name`, `groupid` (grupo padre recursivo hasta `MAX_GROUP_DEPTH`), `attributes`. |
| `tc_positions` | `Position` | **Tabla de series temporales más grande del sistema.** Almacena cada punto GPS: `protocol`, `deviceid`, `servertime`, `devicetime`, `fixtime`, `valid`, `latitude`, `longitude`, `altitude`, `speed` (nudos), `course`, `address`, `accuracy`, `network` (JSON torres/WiFi), `geofenceids`, `attributes` (JSON telemetría: `ignition`, `batteryLevel`, `sat`, `rssi`, `odometer`, `totalDistance`, `hours`, `fuel`, `io*`, etc.). |
| `tc_events` | `Event` | Historial de eventos y alertas disparadas: `type`, `eventtime`, `deviceid`, `positionid`, `geofenceid`, `maintenanceid`, `attributes`. |
| `tc_geofences` | `Geofence` | Geocercas: `name`, `description`, `area` (WKT: `CIRCLE`, `POLYGON`, `LINESTRING`), `calendarid`, `attributes` (ej. `speedLimit`, `color`, `polylineDistance`). |
| `tc_points` | `Point` | Puntos de interés (POIs) en el mapa: `name`, `latitude`, `longitude`, `attributes`. |
| `tc_notifications` | `Notification` | Reglas de alerta: `type` (tipo de evento), `notificators` (canales separados por coma), `always` (aplicar a todos los dispositivos del usuario), `commandid` (comando automático), `calendarid`, `description`, `attributes`. |
| `tc_commands` | `Command` | Plantillas de comandos guardados reutilizables: `description`, `type`, `textchannel` (SMS vs GPRS), `attributes`. |
| `tc_commands_queue` | `QueuedCommand` | Cola persistente de comandos pendientes para dispositivos desconectados; se despachan automáticamente en cuanto el dispositivo reconecta (`CommandsManager`). |
| `tc_drivers` | `Driver` | Conductores de flota: `name`, `uniqueid` (código RFID / iButton / tarjeta), `attributes`. |
| `tc_maintenances` | `Maintenance` | Planes de mantenimiento preventivo: `name`, `type` (atributo monitoreado, ej. `totalDistance` u `hours`), `start`, `period`, `attributes`. |
| `tc_attributes` | `Attribute` | Atributos computados con expresiones **Apache Commons JEXL**: `description`, `attribute` (clave destino), `expression` (fórmula JEXL), `type` (`String`, `Number`, `Boolean`), `priority`. |
| `tc_calendars` | `Calendar` | Horarios en formato iCalendar (`.ics` binario/Base64 en `data`) para restringir cuándo aplican notificaciones, geocercas o reportes agendados. |
| `tc_reports` | `Report` | Configuraciones de reportes programados por email: `type` (`route`, `events`, `trips`, `stops`, `summary`), `description`, `calendarid`, `attributes`. |
| `tc_orders` | `Order` | Órdenes de despacho/entregas: `uniqueid`, `description`, `fromaddress`, `toaddress`, `attributes`. |
| `tc_protocols` | `ProtocolSettings` | Configuración dinámica por protocolo: `protocol` (nombre), `port` (`5001`–`5269`), `transport` (`ALL`, `TCP`, `UDP`, `DISABLED`). |
| `tc_actions` | `Action` | Registro de auditoría (`AuditResource`): `actiontime`, `userid`, `actiontype` (`login`, `create`, `edit`, `remove`, `link`, `unlink`, `command`, etc.), `objecttype`, `objectid`, `attributes` (IP, detalles). |
| `tc_statistics` | `Statistics` | Estadísticas operativas agregadas por día (`capturetime`, `activeusers`, `activedevices`, `requests`, `messagesreceived`, `messagesstored`, `mailsent`, `smssent`, `geocoderrequests`, `geolocationrequests`). |
| `tc_keystore` | `KeystoreModel` | Par de claves criptográficas ECDSA (`publickey`, `privatekey`) autogeneradas por `CryptoManager` para firmar y verificar tokens de acceso, compartición y OIDC en clúster. |
| `tc_revoked_tokens` | `RevokedToken` | Lista negra de IDs de tokens revocados explícitamente antes de su expiración (`id`). |

---

### 4.2. Tablas Relacionales de Permisos Dinámicos (30 tablas)

Traccar implementa un modelo uniforme muchos-a-muchos gestionado por `org.traccar.model.Permission`.
La convención de nombres es `tc_<propietario>_<propiedad>` con dos columnas con `ON DELETE CASCADE`: `<propietario>id` y `<propiedad>id`.

#### Permisos de Usuario (`tc_user_*` — 13 tablas)
Definen a qué objetos tiene acceso un `User`:
- `tc_user_user` (`userid`, `manageduserid`) — Relación Manager → Sub-usuarios gestionados (`ManagedUser`).
- `tc_user_device` (`userid`, `deviceid`) — Acceso directo Usuario → Dispositivo.
- `tc_user_group` (`userid`, `groupid`) — Acceso Usuario → Grupo *(otorga acceso heredado a todos los dispositivos y subgrupos de ese grupo)*.
- `tc_user_geofence` (`userid`, `geofenceid`)
- `tc_user_notification` (`userid`, `notificationid`)
- `tc_user_command` (`userid`, `commandid`)
- `tc_user_driver` (`userid`, `driverid`)
- `tc_user_maintenance` (`userid`, `maintenanceid`)
- `tc_user_attribute` (`userid`, `attributeid`)
- `tc_user_calendar` (`userid`, `calendarid`)
- `tc_user_report` (`userid`, `reportid`)
- `tc_user_order` (`userid`, `orderid`)
- `tc_user_point` (`userid`, `pointid`)

#### Asignaciones a Nivel de Grupo (`tc_group_*` — 8 tablas)
Todo elemento vinculado a un `Group` se aplica automáticamente a todos los dispositivos pertenecientes a ese grupo (y sus subgrupos):
- `tc_group_geofence` (`groupid`, `geofenceid`)
- `tc_group_notification` (`groupid`, `notificationid`)
- `tc_group_command` (`groupid`, `commandid`)
- `tc_group_driver` (`groupid`, `driverid`)
- `tc_group_maintenance` (`groupid`, `maintenanceid`)
- `tc_group_attribute` (`groupid`, `attributeid`)
- `tc_group_report` (`groupid`, `reportid`)
- `tc_group_order` (`groupid`, `orderid`)

#### Asignaciones Directas a Dispositivo (`tc_device_*` — 9 tablas)
Elementos aplicados exclusivamente a un `Device` individual:
- `tc_device_device` (`deviceid`, `linkeddeviceid`) — Vinculación Dispositivo → Dispositivo (`LinkedDevice`, ej. remolque o sensor vinculado).
- `tc_device_geofence` (`deviceid`, `geofenceid`)
- `tc_device_notification` (`deviceid`, `notificationid`)
- `tc_device_command` (`deviceid`, `commandid`)
- `tc_device_driver` (`deviceid`, `driverid`)
- `tc_device_maintenance` (`deviceid`, `maintenanceid`)
- `tc_device_attribute` (`deviceid`, `attributeid`)
- `tc_device_report` (`deviceid`, `reportid`)
- `tc_device_order` (`deviceid`, `orderid`)
