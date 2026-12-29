# MotoTrack GPS — Plataforma Web + API REST (Lista para Futuro Android)

Aplicación completa de rastreo GPS pensada para **motos y vehículos**, construida como un proyecto modular en `plataforma-gps/` que deja intacto el servidor Java de Traccar en `src/`.

## Qué Incluye

- **Roles con aislamiento estricto (RBAC):**
  - **Administrador (`admin`):** Ve toda la flota, gestiona clientes (crear/editar/desactivar/eliminar), reasigna motos entre clientes, revisa KPIs globales y recibe alertas.
  - **Cliente (`client`):** Solo ve y administra **su propio perfil** y **sus propias motos** (`403 Forbidden` automático si intenta acceder a un recurso de otro cliente).
- **Mapas 100% libres (sin API Key ni tarjeta):**
  - **Leaflet** con selector de 3 mapas: **Oscuro (CartoDB Dark Matter)**, **Calles (OpenStreetMap)** y **Satélite (Esri World Imagery)**.
  - Geocodificación inversa gratuita con **Nominatim OSM** (caché en memoria + fallback offline).
- **Control remoto de motor y Bloqueo Programado por Hora:**
  - Bloqueo (`engineStop`) y desbloqueo (`engineResume`) manual desde el mapa o panel.
  - **Horarios automáticos** (`lockTime` / `unlockTime`, días de la semana y zona horaria).
  - **Validación de seguridad vial:** ¿Se puede bloquear una moto a cierta hora? **Sí.** Técnicamente Traccar y la API soportan corte programado (`engineStop` vía `LockScheduler`), **pero** por seguridad vial nunca se recomienda cortar el motor en marcha. Por eso el sistema verifica `lastSpeedKmh <= safeMaxSpeedKmh` (default `10 km/h`): si va rápido, activa **`pending_lock = true`** y ejecuta el corte automáticamente en cuanto la moto reduzca velocidad o se detenga.
- **Rutas históricas descargables:**
  - Cálculo de distancia total (Haversine), velocidad máxima, velocidad promedio y duración.
  - Descarga en **GPX**, **KML** (Google Earth), **CSV** (con BOM UTF-8 para Excel) y **GeoJSON**.
- **Alarmas y notificaciones en tiempo real (WebSocket `/ws`):**
  - Exceso de velocidad, salida de geocerca, movimiento no autorizado (estando bloqueada), batería baja, corte de energía, SOS y encendido de ignición.
- **Swagger / OpenAPI 3.0.3 completo:**
  - Interfaz interactiva: `http://localhost:4000/docs`
  - Archivo estático YAML: [`backend/docs/openapi.yaml`](./backend/docs/openapi.yaml)
  - Archivo JSON: [`backend/docs/openapi.json`](./backend/docs/openapi.json)
- **Sandbox de pruebas integrado (`/api/v1/test/*`):**
  - Simula posiciones GPS, dispara alarmas SOS/velocidad/geocerca, enciende/apaga el simulador automático y prueba el scheduler de bloqueo programado a cualquier hora simulada sin esperar a las 11 PM.
- **25 tests unitarios e integración automatizados** con **Vitest + Supertest** (SQLite en memoria).

---

## Cuentas Demo Precargadas

Al iniciar el backend por primera vez, se crea la base SQLite (`backend/data/mototrack.sqlite`) con estos datos demo:

| Rol | Correo | Contraseña | Motos vinculadas |
|---|---|---|---|
| **Administrador** | `admin@mototrack.gps` | `Admin1234!` | Ve las 3 motos |
| **Cliente 1 (Carlos)** | `carlos@cliente.gps` | `Cliente1234!` | Yamaha MT-03 (`ABC-12F`) + Honda CB190R (`XYZ-89G`) |
| **Cliente 2 (Laura)** | `laura@cliente.gps` | `Cliente1234!` | Suzuki Gixxer 250 (`KLM-45H`) |

---

## Cómo Ejecutar en Local (Windows PowerShell)

### 1. Arrancar el Backend API (Puerto `4000`)
```powershell
cd plataforma-gps\backend
npm run dev
```
- API REST: `http://localhost:4000/api/v1`
- Swagger UI: `http://localhost:4000/docs`
- WebSocket: `ws://localhost:4000/ws?token=<JWT>`

### 2. Arrancar el Frontend Web (Puerto `5173`)
En otra terminal:
```powershell
cd plataforma-gps\frontend
npm run dev
```
Abre `http://localhost:5173` y usa los botones **"Entrar como Admin"** o **"Entrar como Cliente"**.

### 3. Ejecutar los Tests Unitarios y Exportar Swagger
```powershell
cd plataforma-gps\backend
npm test
npm run export-swagger
```

---

## Cómo Conectar a tu Servidor Traccar Real

En `plataforma-gps/.env` (copia desde `.env.example`):

```env
# simulator -> modo autónomo de pruebas (por defecto)
# hybrid    -> usa Traccar real en motos que tengan traccarDeviceId, y simulador en las demás
# live      -> envía siempre comandos reales a Traccar
TRACCAR_MODE=hybrid
TRACCAR_URL=http://161.97.138.93:8082
TRACCAR_TOKEN=<TU_BEARER_TOKEN_DE_TRACCAR>
```

Luego en el perfil de cada moto (API `PUT /api/v1/devices/:id`), asignas su `traccarDeviceId` real y los botones **Bloquear / Desbloquear** enviarán los comandos `engineStop` / `engineResume` reales a tu GPS vía Traccar.

---

## Cómo Levantar con Docker Compose

```powershell
cd plataforma-gps
docker compose up -d --build
```
- Web: `http://localhost:5173`
- API + Swagger: `http://localhost:4000/docs`

---

## Documentación Adicional

- **[backend/docs/openapi.yaml](./backend/docs/openapi.yaml)** — Contrato Swagger / OpenAPI 3.0.3 completo.
- **[backend/docs/API-ANDROID-GUIA.md](./backend/docs/API-ANDROID-GUIA.md)** — Guía para conectar la futura app Android (Kotlin + Retrofit + OkHttp WebSocket).
