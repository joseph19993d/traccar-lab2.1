# Guía de Integración API para Futura App Android (Kotlin / Retrofit)

La API REST de **MotoTrack GPS** (`/api/v1/*`) y su canal WebSocket (`/ws`) están diseñados desde el primer día para que la futura app móvil Android consuma exactamente los mismos endpoints que la Web.

## 1. Contrato OpenAPI / Swagger
Importa el archivo **[`openapi.yaml`](./openapi.yaml)** en **Postman**, **Insomnia** o usa `openapi-generator` para autogenerar los modelos Kotlin + interfaces Retrofit.

## 2. Flujo de Autenticación JWT
1. `POST /api/v1/auth/login` con `{ "email", "password" }`.
2. Guardar `accessToken` y `refreshToken` en `EncryptedSharedPreferences` / Keystore.
3. Agregar cabecera en todas las peticiones con un `Interceptor` de OkHttp:
   ```http
   Authorization: Bearer <accessToken>
   ```
4. Cuando un endpoint responda `401`, llamar a `POST /api/v1/auth/refresh` con `{ "refreshToken": "..." }`.

## 3. WebSocket en Tiempo Real (OkHttp)
Conectar a:
```text
wss://tu-dominio.com/ws?token=<accessToken>
```
Eventos JSON recibidos:
- `connected` — confirmación de sesión autenticada.
- `position_update` — `{ device, position }` en vivo cada vez que se mueve una moto del cliente.
- `device_update` — cambios de estado (`engineLocked`, `pendingLock`, nombre, geocerca).
- `notification_new` — nueva alarma lista para mostrar como notificación local o push en Android.

## 4. Endpoints Principales para la App Android
- `GET /api/v1/devices` — Lista las motos del cliente autenticado.
- `GET /api/v1/devices/{id}/location` — Ubicación + dirección legible.
- `POST /api/v1/devices/{id}/lock` — Bloquear motor (si devuelve `202`, mostrar aviso *"Bloqueo en espera hasta bajar velocidad"*).
- `POST /api/v1/devices/{id}/unlock` — Desbloquear motor.
- `GET /api/v1/devices/{id}/route?from=&to=` — Puntos de ruta para dibujar en `osmdroid` o `MapLibre`.
- `GET /api/v1/devices/{id}/route/export?format=gpx|kml|csv|geojson` — Descarga de ruta.
- `GET/POST/PUT/DELETE /api/v1/devices/{id}/lock-schedules` — Horarios de bloqueo automático.
- `GET/PUT /api/v1/devices/{id}/alarms` y `GET /api/v1/notifications` — Alarmas y bandeja de alertas.
