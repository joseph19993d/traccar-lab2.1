# 02 — API REST, Endpoints, Rutas Web, WebSocket y MCP

Sí, **Traccar cuenta con una API REST completa, un canal WebSocket en tiempo real, un proveedor OIDC y un servidor MCP para IA**, todo servido desde el mismo servidor embebido **Eclipse Jetty** (puerto por defecto: **`8082`**, configurable con `web.port`).

La especificación formal OpenAPI 3.1.0 se encuentra en la raíz del repositorio en **`openapi.yaml`** (~5,037 líneas).

---

## 1. Mapa Completo de Rutas HTTP en Jetty (`WebServer` + `WebModule`)

Fuera de `/api/*` y dentro de `/api/*`, Jetty monta los siguientes Servlets y Filtros:

| Ruta Base | Componente Java | Descripción |
|---|---|---|
| `/` | `ResourceServlet` + `OverrideFileFilter` + `OverrideTextFilter` | Sirve la aplicación frontend (`web.path`, por defecto `traccar-web`). Si existe un archivo con la misma ruta en `web.override`, lo sirve con prioridad (útil para white-labeling). |
| `POST /` y `/client-proxy/*` | `AsyncProxyServlet.Transparent` | Proxy inverso transparente hacia `http://localhost:5055` (protocolo **OsmAnd**). Permite que la app móvil *Traccar Client* reporte posiciones al puerto web `8082` / `443` sin abrir el puerto `5055`. |
| `/override/*` | `ResourceServlet` | Acceso directo a recursos personalizados ubicados en la carpeta `web.override`. |
| `/console/*` | `ConsoleServlet` | Consola web de base de datos H2. **Solo disponible si `web.console = true`** (activo en `debug.xml`, desactivado en producción). |
| `/.well-known/*` | `WellKnownServlet` | Metadatos estándar de descubrimiento OAuth2 / OpenID Connect / MCP:<br>• `GET /.well-known/openid-configuration`<br>• `GET /.well-known/oauth-authorization-server`<br>• `GET /.well-known/oauth-protected-resource` |
| `/api/socket` | `AsyncSocketServlet` / `AsyncSocket` | **Conexión WebSocket** en tiempo real para recibir posiciones, estados de dispositivos, eventos y logs de protocolo. |
| `/api/media/*` | `ResourceServlet` + `MediaFilter` | Descarga de fotos, audios y videos enviados por dispositivos GPS (`media.path`), ej. `/api/media/{uniqueId}/{filename}`. Protegido por sesión/permisos de dispositivo en `MediaFilter`. |
| `/api/mcp` | `McpServerHolder` + `McpAuthFilter` | **Servidor MCP (Model Context Protocol)** sobre Streamable HTTP. Activo cuando `web.mcp.enable = true`. |
| `/api/*` | Jersey `ServletContainer` (`ApiResourceConfig`) | **API REST principal** (27 clases Resource JAX-RS en `org.traccar.api.resource`). |

---

## 2. Autenticación y Seguridad (`SecurityRequestFilter` & `LoginService`)

Todas las peticiones a `/api/*` (excepto las anotadas con `@PermitAll` y `OPTIONS` CORS) pasan por `SecurityRequestFilter`, que soporta **4 mecanismos de autenticación**:

1. **Cookie de Sesión (`JSESSIONID`) — Ideal para Frontend Web y WebSocket:**
   - Iniciar sesión con `POST /api/session` (`Content-Type: application/x-www-form-urlencoded` con `email`, `password` y opcionalmente `code` si tiene 2FA TOTP activo).
   - O iniciar sesión con un token mediante `GET /api/session?token={token}`.
   - Devuelve la cookie `JSESSIONID` (`HttpOnly`).
2. **HTTP Basic Auth:**
   - Cabecera `Authorization: Basic base64(email:password)`.
   - Soportado en llamadas REST directas (no funciona si el usuario tiene 2FA TOTP activado).
3. **Bearer Token (API Key / Token firmado) — Recomendado para integraciones y scripts:**
   - Cabecera `Authorization: Bearer <token>`.
   - El token de usuario se genera en `POST /api/session/token` (firmado criptográficamente con ECDSA por `TokenManager` / `CryptoManager`, con fecha de expiración opcional y revocable en `POST /api/session/token/revoke`).
   - También soporta un **Token de Cuenta de Servicio** estático de administrador si se configura `web.serviceAccountToken` en el XML (`ServiceAccountUser`).
4. **OpenID Connect (SSO externo) y LDAP:**
   - **LDAP:** Si `ldap.url` está configurado, `LoginService` valida credenciales contra Active Directory / OpenLDAP y auto-provisiona el usuario.
   - **OIDC Cliente:** Flujo `GET /api/session/openid/auth` → IdP externo → `GET /api/session/openid/callback`.

### Roles y Jerarquía de Usuarios (`PermissionsService`)
- **Administrador (`administrator = true`):** Acceso total al servidor, configuración global, auditoría, estadísticas y todos los objetos (`?all=true`).
- **Manager (`userLimit != 0`):** Sub-administrador / revendedor que puede crear y gestionar sus propios usuarios vinculados (`ManagedUser`, tabla `tc_user_user`) hasta su `userLimit` y `deviceLimit`.
- **Usuario Regular:** Accede únicamente a los objetos vinculados directamente a su usuario (`tc_user_*`) o heredados a través de grupos (`tc_user_group` → `tc_group_*`).
- **Restricciones por usuario/servidor:** `readonly` (solo lectura general), `deviceReadonly` (no puede crear/editar/borrar dispositivos), `limitCommands` (solo puede enviar comandos guardados, no comandos nuevos/custom), `disableReports` (bloquea reportes).

---

## 3. Patrón Estándar de Recursos CRUD y Filtros de Consulta

La mayoría de los endpoints REST heredan de tres clases genéricas en `org.traccar.api`:

1. **`BaseObjectResource<T>`**: Provee automáticamente:
   - `GET /api/{recurso}/{id}` — Obtener un objeto por ID.
   - `POST /api/{recurso}` — Crear objeto (y auto-vincular permiso al usuario creador).
   - `PUT /api/{recurso}/{id}` — Actualizar objeto completo (enviar JSON con `id` incluido).
   - `DELETE /api/{recurso}/{id}` — Eliminar objeto.
2. **`SimpleObjectResource<T>`** *(extiende `BaseObjectResource`)*: Añade listado `GET /api/{recurso}` con query params:
   - `all` (`boolean`): Si es `true`, lista todos los registros del sistema (para admins) o todos a los que tiene acceso.
   - `userId` (`long`): Filtra objetos asignados a un usuario específico.
   - `excludeAttributes` (`boolean`): Omite la columna JSON `attributes` para respuestas más ligeras.
   - `limit` (`int`) y `offset` (`int`): Paginación SQL.
   - `keyword` (`String`): Búsqueda parcial (`ILIKE`/`LIKE`) sobre las columnas clave del recurso (ej. `name`, `uniqueId`, `phone`, `email`).
3. **`ExtendedObjectResource<T>`** *(extiende `BaseObjectResource`)*: Igual que `SimpleObjectResource`, pero añade además:
   - `groupId` (`long`): Filtra objetos vinculados a un grupo específico.
   - `deviceId` (`long`): Filtra objetos vinculados a un dispositivo específico.

---

## 4. Catálogo Exhaustivo de Endpoints REST (`/api/*`)

> **Prefijo base:** Todos los endpoints listados a continuación cuelgan de **`/api`** (por ejemplo, `@Path("devices")` corresponde a `http://localhost:8082/api/devices`).
> **Formato de fechas:** Todas las fechas en query params (`from`, `to`, `expiration`) y JSON usan **ISO 8601 UTC** (ej. `2026-12-13T18:00:00Z`).

---

### 4.1. Servidor y Salud (`ServerResource`, `HealthResource`, `ProtocolResource`)

| Método | Ruta Completa | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/health` | Público (`@PermitAll`) | Healthcheck en texto plano (`OK` `200`, o `500` si falla conexión a BD o memoria libre baja). |
| `GET` | `/api/server` | Público (`@PermitAll`) | Obtiene la configuración pública e información de versión del servidor (`Server`). |
| `PUT` | `/api/server` | Admin | Actualiza la configuración global del servidor (`tc_servers`). |
| `GET` | `/api/server/geocode` | Usuario | Geocodificación inversa manual. Query: `?latitude={lat}&longitude={lon}`. Devuelve texto con la dirección. |
| `GET` | `/api/server/timezones` | Usuario | Lista todos los IDs de zonas horarias soportados por Java (`TimeZone.getAvailableIDs()`). |
| `GET` | `/api/server/file` | Admin | Lista archivos existentes dentro del directorio `web.override`. |
| `POST` | `/api/server/file/{path}` | Admin | Sube o reemplaza un archivo de personalización (logo, CSS, etc.) en `web.override/{path}`. |
| `DELETE` | `/api/server/file/{path}` | Admin | Elimina un archivo dentro de `web.override/{path}`. |
| `GET` | `/api/server/gc` | Admin | Ejecuta `System.gc()` manualmente en la JVM. |
| `GET` | `/api/server/cache` | Admin | Devuelve representación de diagnóstico del grafo en memoria (`CacheManager`). |
| `POST` | `/api/server/reboot` | Admin | Termina el proceso (`System.exit(0)`) para forzar reinicio por systemd/Docker. |
| `GET` | `/api/protocols` | Admin | Lista los 269 protocolos (`ProtocolSettings`: `protocol`, `port`, `transport`: `ALL`, `TCP`, `UDP`, `DISABLED`). |
| `PUT` | `/api/protocols/{id}` | Admin | Cambia en caliente el puerto o transporte (`DISABLED`/`TCP`/`UDP`/`ALL`) de un protocolo sin reiniciar Traccar. |

---

### 4.2. Sesión, Contraseñas y Proveedor OIDC (`SessionResource`, `PasswordResource`, `OidcResource`)

| Método | Ruta Completa | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/session` | Público / Cookie | Obtiene el `User` de la sesión actual, o inicia sesión si se envía `?token={token}`. |
| `GET` | `/api/session/{id}` | Admin / Manager | Asume (impersonate) la sesión del usuario `{id}` y devuelve su objeto `User`. |
| `POST` | `/api/session` | Público (`@PermitAll`) | Login por formulario (`application/x-www-form-urlencoded`): `email`, `password` y `code` (opcional 2FA TOTP). Si falta `code` y el usuario tiene TOTP, responde `401` con cabecera `WWW-Authenticate: TOTP`. |
| `DELETE` | `/api/session` | Usuario | Cierra la sesión actual e invalida la cookie `JSESSIONID`. |
| `POST` | `/api/session/token` | Usuario | Genera un Bearer token de acceso (`application/x-www-form-urlencoded`: `expiration` opcional ISO 8601). |
| `POST` | `/api/session/token/revoke` | Usuario | Revoca permanentemente un Bearer token (`application/x-www-form-urlencoded`: `token`), guardándolo en `tc_revoked_tokens` y cerrando sus WebSockets activos. |
| `GET` | `/api/session/openid/auth` | Público (`@PermitAll`) | Redirige (`303`) al proveedor externo OpenID Connect configurado (`openid.clientId`). |
| `GET` | `/api/session/openid/callback` | Público (`@PermitAll`) | Callback de retorno del proveedor externo OpenID Connect. |
| `POST` | `/api/password/reset` | Público (`@PermitAll`) | Solicita correo de recuperación de contraseña (`form`: `email`). |
| `POST` | `/api/password/update` | Público (`@PermitAll`) | Establece nueva contraseña usando el token recibido por correo (`form`: `token`, `password`). |
| `GET` | `/api/oidc/authorize` | Sesión / Público | *(Traccar como IdP OIDC)* Endpoint de autorización OAuth2/OIDC (`response_type=code`, PKCE `S256`). |
| `POST` | `/api/oidc/token` | Público (`@PermitAll`) | *(Traccar como IdP OIDC)* Intercambia `authorization_code` por `access_token` e `id_token`. |
| `GET` | `/api/oidc/userinfo` | Bearer | *(Traccar como IdP OIDC)* Devuelve claims del usuario autenticado (`sub`, `name`, `email`, `traccar_admin`). |
| `GET` | `/api/oidc/jwks` | Público (`@PermitAll`) | *(Traccar como IdP OIDC)* Claves públicas JWK para verificar firmas de `id_token`. |

---

### 4.3. Usuarios, Permisos, Compartir y Desuscripción (`UserResource`, `PermissionsResource`, `ShareResource`, `UnsubscribeResource`)

| Método | Ruta Completa | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/users` | Admin / Manager | Lista usuarios. Query: `?userId={managerId}`, `?deviceId={deviceId}`, `?excludeAttributes`, `?limit`, `?offset`, `?keyword`, `?temporary`. |
| `GET` | `/api/users/{id}` | Usuario / Admin | Obtiene un usuario por ID. |
| `POST` | `/api/users` | Público / Admin | Crea un usuario (auto-registro público si `server.registration = true`, o creación por Admin/Manager). |
| `PUT` | `/api/users/{id}` | Usuario / Admin | Actualiza datos del usuario (incluyendo cambio de contraseña si se envía `password`, preferencias o tokens FCM). |
| `DELETE` | `/api/users/{id}` | Usuario / Admin | Elimina un usuario. |
| `POST` | `/api/users/totp` | Público (`@PermitAll`) | Genera una clave secreta Base32 aleatoria para configurar 2FA TOTP (Google Authenticator). |
| `GET` | `/api/permissions` | Admin | Consulta relaciones crudas de una tabla de permisos (`?ownerType=userId&ownerId=1&propertyType=deviceId`). |
| `POST` | `/api/permissions` | Usuario / Admin | Vincula dos entidades enviando JSON con 2 claves, ej. `{"userId": 2, "deviceId": 5}` o `{"deviceId": 5, "geofenceId": 3}` o `{"groupId": 1, "notificationId": 4}`. |
| `DELETE` | `/api/permissions` | Usuario / Admin | Desvincula dos entidades (mismo body JSON `{"userId": 2, "deviceId": 5}`). |
| `POST` | `/api/permissions/bulk` | Usuario / Admin | Vincula múltiples permisos en lote (recibe un Array JSON de pares). |
| `DELETE` | `/api/permissions/bulk` | Usuario / Admin | Desvincula múltiples permisos en lote (recibe un Array JSON de pares). |
| `GET` | `/api/share/device` | Usuario | Consulta si existe enlace temporal activo para un dispositivo (`?deviceId={id}`). Devuelve `{token, expiration}`. |
| `POST` | `/api/share/device` | Usuario | Crea un usuario temporal de solo lectura y devuelve `{token, expiration}` para compartir un dispositivo (`form`: `deviceId`, `expiration`). |
| `DELETE` | `/api/share/device/{id}` | Usuario | Elimina el enlace compartido activo del dispositivo `{id}`. |
| `GET` | `/api/share/group` | Usuario | Consulta si existe enlace temporal activo para un grupo (`?groupId={id}`). |
| `POST` | `/api/share/group` | Usuario | Crea un enlace temporal `{token, expiration}` para compartir un grupo completo (`form`: `groupId`, `expiration`). |
| `DELETE` | `/api/share/group/{id}` | Usuario | Elimina el enlace compartido activo del grupo `{id}`. |
| `GET` | `/api/unsubscribe` | Público (`@PermitAll`) | Lista notificaciones por correo del usuario usando token de desuscripción (`?token={token}`). |
| `DELETE` | `/api/unsubscribe/{id}` | Público (`@PermitAll`) | Desactiva el canal `mail` de la notificación `{id}` usando `?token={token}`. |

---

### 4.4. Dispositivos, Grupos, Posiciones, Eventos y Video (`DeviceResource`, `GroupResource`, `PositionResource`, `EventResource`, `VideoStreamResource`)

| Método | Ruta Completa | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/devices` | Usuario | Lista dispositivos. Soporta `?all`, `?userId`, `?groupId` (múltiples), `?id` (múltiples), `?uniqueId` (múltiples), `?excludeAttributes`, `?limit`, `?offset`, `?keyword`. |
| `GET` | `/api/devices/{id}` | Usuario | Obtiene un dispositivo por ID. |
| `POST` | `/api/devices` | Usuario | Crea un dispositivo (`name`, `uniqueId`, `groupId`, `phone`, `model`, `contact`, `category`, `attributes`). |
| `PUT` | `/api/devices/{id}` | Usuario | Actualiza un dispositivo. |
| `DELETE` | `/api/devices/{id}` | Usuario | Elimina un dispositivo (y sus archivos multimedia). |
| `PUT` | `/api/devices/{id}/accumulators` | Usuario | Actualiza manualmente el odómetro (`totalDistance`, en metros) y/o las horas de motor (`hours`, en ms) del dispositivo (`DeviceAccumulators`). |
| `POST` | `/api/devices/{id}/image` o `/icon` | Usuario | Sube imagen o ícono personalizado del dispositivo (`Content-Type: image/*`, máx 500 KB), guardándolo en `media/{uniqueId}/` y retornando el nombre del archivo. |
| `GET` | `/api/groups` | Usuario | Lista grupos de dispositivos (`SimpleObjectResource`: `?all`, `?userId`, `?excludeAttributes`, `?limit`, `?offset`, `?keyword`). |
| `GET` | `/api/groups/{id}` | Usuario | Obtiene un grupo por ID. |
| `POST` | `/api/groups` | Usuario | Crea un grupo (`name`, `groupId` padre opcional con profundidad máxima `Storage.MAX_GROUP_DEPTH`, `attributes`). |
| `PUT` | `/api/groups/{id}` | Usuario | Actualiza un grupo (valida que no existan ciclos ni exceso de profundidad en la jerarquía). |
| `DELETE` | `/api/groups/{id}` | Usuario | Elimina un grupo. |
| `GET` | `/api/positions` | Usuario | Obtiene posiciones:<ul><li>Sin parámetros: devuelve las **últimas posiciones actuales** de todos los dispositivos del usuario.</li><li>Con `?id={posId}` (repetible): devuelve esas posiciones específicas.</li><li>Con `?deviceId={id}&from={iso}&to={iso}`: devuelve el historial crudo del rango de fechas (con `?geofenceId` opcional).</li></ul> |
| `PUT` | `/api/positions/{id}/business` | Usuario | Marca o desmarca una posición histórica como viaje de negocios (`?business=true\|false`). |
| `DELETE` | `/api/positions/{id}` | Usuario | Elimina una posición específica por ID (requiere no ser `readonly` y que no esté deshabilitado el borrado). |
| `DELETE` | `/api/positions` | Usuario | Elimina todas las posiciones de un dispositivo en un rango (`?deviceId={id}&from={iso}&to={iso}`). |
| `GET` | `/api/positions/csv` | Usuario | Exporta posiciones a **CSV** (`?deviceId={id}&from={iso}&to={iso}&geofenceId={opt}`). |
| `GET` | `/api/positions/kml` o `/kmz` | Usuario | Exporta ruta de posiciones a **Google Earth KML / KMZ** (`?deviceId={id}&from={iso}&to={iso}`). |
| `GET` | `/api/positions/gpx` | Usuario | Exporta ruta de posiciones a **GPX XML** (`?deviceId={id}&from={iso}&to={iso}`). |
| `GET` | `/api/events/{id}` | Usuario | Obtiene el detalle de un evento específico por su `id` (verifica permiso sobre el `deviceId` del evento). |
| `GET` | `/api/stream/{deviceId}/{channel}/live.m3u8` | Usuario | Obtiene la playlist **HLS en vivo** (`application/vnd.apple.mpegurl`) de una cámara MDVR (ej. protocolo JT1078). |
| `GET` | `/api/stream/{deviceId}/{channel}/{index}.ts` | Usuario | Descarga un segmento de video MPEG-TS (`video/MP2T`) del stream activo. |

---

### 4.5. Comandos, Geocercas, Puntos y Notificaciones (`CommandResource`, `GeofenceResource`, `PointResource`, `NotificationResource`)

| Método | Ruta Completa | Auth | Descripción |
|---|---|---|---|
| `GET` | `/api/commands` | Usuario | Lista comandos guardados (`ExtendedObjectResource`: `?all`, `?userId`, `?groupId`, `?deviceId`, `?limit`, `?offset`, `?keyword`). |
| `GET` | `/api/commands/{id}` | Usuario | Obtiene un comando guardado. |
| `POST` | `/api/commands` | Usuario | Crea una plantilla de comando guardado (`description`, `type`, `textChannel`, `attributes`). |
| `PUT` | `/api/commands/{id}` | Usuario | Actualiza un comando guardado. |
| `DELETE` | `/api/commands/{id}` | Usuario | Elimina un comando guardado. |
| `GET` | `/api/commands/send` | Usuario | Lista los comandos guardados que son compatibles con el protocolo del dispositivo (`?deviceId={id}`). |
| `POST` | `/api/commands/send` | Usuario | **Envía un comando real** a un dispositivo (`entity.deviceId`) o a todo un grupo (`?groupId={id}`). Si el dispositivo está offline, lo encola en `tc_commands_queue` y responde `202 Accepted` con el `QueuedCommand`; si se envía en línea, responde `200 OK`. |
| `GET` | `/api/commands/types` | Usuario | Lista los tipos de comando soportados (`?deviceId={id}&textChannel=true\|false` o `?protocol={nombre}`). |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/geofences` y `/api/geofences/{id}` | Usuario | CRUD completo de Geocercas (`ExtendedObjectResource`). El campo `area` usa formato WKT: `CIRCLE (lat lon, radioMetros)`, `POLYGON ((lat lon, ...))`, o `LINESTRING (lat lon, ...)`. |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/points` y `/api/points/{id}` | Usuario | CRUD completo de Puntos de Interés / POI (`SimpleObjectResource`: `name`, `latitude`, `longitude`, `attributes`). |
| `GET` | `/api/points/kml` | Usuario | Exporta todos los puntos de interés del usuario en formato KML. |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/notifications` y `/api/notifications/{id}` | Usuario | CRUD completo de Reglas de Notificación (`ExtendedObjectResource`: `type`, `notificators` separados por coma ej. `"web,mail,firebase"`, `always`, `commandId`, `calendarId`, `attributes`). |
| `GET` | `/api/notifications/types` | Usuario | Lista todos los tipos de eventos soportados en `Event.ALL_EVENTS`. |
| `GET` | `/api/notifications/notificators` | Usuario | Lista los canales de notificación configurados y habilitados en el servidor (`?announcement=true` filtra los que soportan difusión masiva). |
| `POST` | `/api/notifications/test` | Usuario | Envía un mensaje de prueba al usuario actual por **todos** los notificadores activos. |
| `POST` | `/api/notifications/test/{notificator}` | Usuario | Envía un mensaje de prueba por un canal específico (ej. `/api/notifications/test/mail` o `/telegram`). |
| `POST` | `/api/notifications/send/{notificator}` | Admin | Envía un anuncio personalizado (`NotificationMessage`: `subject`, `body`) a una lista de usuarios (`?userId=1&userId=2`) o a todos. |

---

### 4.6. Reportes (`ReportResource`)

Además del CRUD de configuraciones de reportes programados (`GET`, `POST`, `PUT`, `DELETE` en `/api/reports` y `/api/reports/{id}`), expone la generación de reportes bajo demanda:

> **Parámetros comunes de reportes:** `?deviceId={id}` (repetible) y/o `?groupId={id}` (repetible), `?from={ISO8601}`, `?to={ISO8601}`. Protegidos contra abuso por `ReportRateLimitFilter` (Bucket4j).

| Método | Ruta Completa | Formato Respuesta | Descripción |
|---|---|---|---|
| `GET` | `/api/reports/combined` | JSON | Reporte combinado por dispositivo: ruta de coordenadas + posiciones + eventos en una sola respuesta. |
| `GET` | `/api/reports/route` | JSON o `.xlsx` *(según header `Accept`)* | Historial completo de posiciones (`Position`) del periodo. |
| `GET` | `/api/reports/route/xlsx` o `/mail` | `.xlsx` o `204 No Content` (envío por email) | Descarga directa en Excel o envío asíncrono del Excel al correo del usuario (`?mail=true` también soportado). |
| `GET` | `/api/reports/events` | JSON o `.xlsx` | Reporte de eventos del periodo. Filtros adicionales: `?type={eventType}` (repetible, soporta `%` para todos) y `?alarm={alarmType}` (repetible). |
| `GET` | `/api/reports/events/xlsx` o `/mail` | `.xlsx` o Email | Exportación Excel / envío por correo del reporte de eventos. |
| `GET` | `/api/reports/trips` | JSON o `.xlsx` | Reporte de **Viajes** detectados (inicio/fin, coordenadas, direcciones, duración, distancia, velocidad media/máxima, gasto combustible, conductor). |
| `GET` | `/api/reports/trips/xlsx` o `/mail` | `.xlsx` o Email | Exportación Excel / envío por correo del reporte de viajes. |
| `GET` | `/api/reports/stops` | JSON o `.xlsx` | Reporte de **Paradas** detectadas (ubicación, inicio/fin, duración, horas de motor en ralentí). |
| `GET` | `/api/reports/stops/xlsx` o `/mail` | `.xlsx` o Email | Exportación Excel / envío por correo del reporte de paradas. |
| `GET` | `/api/reports/summary` | JSON o `.xlsx` | Resumen por dispositivo (o desglosado día por día con `?daily=true`): distancia, odómetro inicio/fin, velocidades, horas de motor, combustible. |
| `GET` | `/api/reports/summary/xlsx` o `/mail` | `.xlsx` o Email | Exportación Excel / envío por correo del resumen. |
| `GET` | `/api/reports/geofences` | JSON | Tiempo de permanencia (entrada/salida) dentro de geocercas (`?geofenceId={id}` opcional). |
| `GET` | `/api/reports/devices/xlsx` o `/mail` | `.xlsx` o Email | Reporte de inventario/estado general de dispositivos en Excel. |

---

### 4.7. Flota, Atributos Computados, Órdenes, Calendarios, Estadísticas y Auditoría

| Recurso | Método(s) | Ruta(s) | Auth | Descripción |
|---|---|---|---|---|
| **Atributos Computados** (`AttributeResource`) | `GET`, `POST`, `PUT`, `DELETE` | `/api/attributes/computed`<br>`/api/attributes/computed/{id}` | Usuario / Admin | CRUD de atributos dinámicos JEXL (`description`, `attribute`, `expression`, `type`, `priority`). *Crear/editar/borrar requiere Admin por defecto salvo configuración.* |
| **Test Atributo JEXL** (`AttributeResource`) | `POST` | `/api/attributes/computed/test?deviceId={id}` | Admin / Usuario | Prueba una expresión JEXL contra la última posición real en memoria del `deviceId` y devuelve el valor calculado sin guardarlo. |
| **Conductores** (`DriverResource`) | `GET`, `POST`, `PUT`, `DELETE` | `/api/drivers`<br>`/api/drivers/{id}` | Usuario | CRUD de conductores (`ExtendedObjectResource`: `name`, `uniqueId` de RFID/iButton, `attributes`). |
| **Mantenimientos** (`MaintenanceResource`) | `GET`, `POST`, `PUT`, `DELETE` | `/api/maintenance`<br>`/api/maintenance/{id}` | Usuario | CRUD de planes de mantenimiento (`ExtendedObjectResource`: `name`, `type` ej. `totalDistance` o `hours`, `start`, `period`). |
| **Calendarios** (`CalendarResource`) | `GET`, `POST`, `PUT`, `DELETE` | `/api/calendars`<br>`/api/calendars/{id}` | Usuario | CRUD de calendarios iCalendar (`SimpleObjectResource`: `name`, `data` en Base64 del archivo `.ics`). |
| **Órdenes** (`OrderResource`) | `GET`, `POST`, `PUT`, `DELETE` | `/api/orders`<br>`/api/orders/{id}` | Usuario | CRUD de órdenes de trabajo/despacho (`SimpleObjectResource`: `uniqueId`, `description`, `fromAddress`, `toAddress`, `attributes`). |
| **Estadísticas** (`StatisticsResource`) | `GET` | `/api/statistics?from={iso}&to={iso}` | Admin | Métricas diarias del servidor (`tc_statistics`: usuarios activos, dispositivos activos, peticiones, mensajes recibidos/almacenados, emails, SMS, geocoder). |
| **Estadísticas por Dispositivo** (`StatisticsResource`) | `GET` | `/api/statistics/devices?from={iso}&to={iso}&limit={n}` | Admin | Ranking de dispositivos con más mensajes almacenados en el rango de fechas. |
| **Auditoría** (`AuditResource`) | `GET` | `/api/audit?from={iso}&to={iso}` | Admin | Historial de acciones administrativas (`tc_actions`: logins, creación/edición/eliminación de objetos y cambios de permisos, IP de origen). |

---

## 5. Protocolo WebSocket en Tiempo Real (`/api/socket`)

### Conexión
- **URL:** `ws://localhost:8082/api/socket` (o `wss://...` en HTTPS).
- **Autenticación:** Utiliza la cookie `JSESSIONID` establecida previamente vía `/api/session`, o cabecera `Authorization: Bearer <token>` / query param si el cliente lo envía en la solicitud HTTP Upgrade (`AsyncSocketServlet`).

### Mensajes del Servidor al Cliente
Al abrir la conexión, `AsyncSocket` envía inmediatamente un JSON con las últimas posiciones de todos los dispositivos del usuario. Posteriormente envía mensajes incrementales cada vez que ocurre un cambio:

```json
{
  "positions": [ { "id": 105, "deviceId": 1, "latitude": 4.711, "longitude": -74.072, "speed": 24.5, "attributes": { "ignition": true } } ],
  "devices":   [ { "id": 1, "name": "Camión 01", "uniqueId": "123456789012345", "status": "online" } ],
  "events":    [ { "id": 42, "type": "geofenceEnter", "deviceId": 1, "geofenceId": 3, "eventTime": "2026-12-13T17:30:00Z" } ],
  "logs":      [ { "protocol": "teltonika", "uniqueId": "123456789012345", "message": "00000000..." } ]
}
```
*(Cada mensaje contiene únicamente las claves que cambiaron, o `{}` en tramas de keepalive).*

### Mensajes del Cliente al Servidor
Para activar o desactivar la recepción en vivo de tramas crudas HEX de los protocolos (`logs`), el cliente envía por el socket:
```json
{ "logs": true }
```

---

## 6. Servidor MCP Integrado para Agentes de IA (`/api/mcp`)

A partir de las versiones recientes (6.18.x), Traccar incorpora soporte nativo para **Model Context Protocol (MCP)**:

- **Activación:** `<entry key='web.mcp.enable'>true</entry>` (activado por defecto en `debug.xml`).
- **Endpoint:** `/api/mcp` (`HttpServletStreamableServerTransportProvider`).
- **Seguridad (`McpAuthFilter`):** Requiere `Authorization: Bearer <token>` (soporta tokens OIDC emitidos por `/api/oidc`, tokens de `/api/session/token` o `web.serviceAccountToken`). Si no está autenticado, responde `401` apuntando a `/.well-known/oauth-protected-resource/api/mcp`.
- **Herramientas expuestas (`McpToolRegistry`):** Lee dinámicamente todas las operaciones de `openapi.yaml` marcadas con `x-mcp: true` y las registra como herramientas MCP invocables (`McpApiInvoker`), incluyendo:
  - Consultas de lectura (`readOnlyHint: true`): `getServer`, `getUsers`, `getDevices`, `getGroups`, `getPositions`, `getEvents` / `getReportsEvents`, `getReportsCombined`, `getReportsRoute`, `getReportsSummary`, `getReportsTrips`, `getReportsStops`, `getGeofences`, `getPoints`, `getDrivers`, `getMaintenance`, `getCalendars`, `getAttributesComputed`, `getCommands`, `getOrders`.
  - Acciones de escritura: `postCommandsSend` (enviar comandos a dispositivos), entre otras marcadas con `x-mcp: true` en `openapi.yaml`.
