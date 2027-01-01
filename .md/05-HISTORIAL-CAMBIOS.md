# 05 — Historial Resumido de Cambios del Proyecto

Resumen cronológico y ejecutivo de todas las funcionalidades, guías, configuraciones y herramientas agregadas sobre el repositorio base **Traccar Server v6.18.1** (`traccar-lab2.1`).

---

## Tabla Resumen de Hitos

| Fecha | Tipo | Resumen | Carpeta / Archivos clave | Rama / Commit |
|---|---|---|---|---|
| `2026-12-13` | Documentación y Despliegue | Arquitectura técnica completa en `.md/`, 4 diagramas `.drawio/` y guías de despliegue (Windows Docker, Linux Debian, Dokploy, comparativa y carpeta `docker/`). | `.md/`, `.drawio/`, `despliegues/` | `master` (`0eb48d1ea`) |
| `2026-12-14` | Configuración y Dokploy | Plantillas `.env.example` limpias, protección `.gitignore` de despliegues, Compose para BD aparte y guía maestra `guia.md` de Dokploy. | `despliegues/**/.env.example`, `despliegues/03-dokploy/guia.md`, `docker-compose.db-aparte.yml` | `master` (`b64590bdd`) |
| `2026-12-16` | Producción y Asistente Web | `Dockerfile` y `.dockerignore` multi-stage en la raíz para producción, guía VPS multi-instancia y asistente web interactivo HTML/CSS/JS para Dokploy. | `Dockerfile`, `.dockerignore`, `despliegues/03-dokploy/asistente-web/`, `guia-vps-y-segunda-instancia.md` | `master` (`e44b449e9`) |
| `2026-12-20` | Nueva funcionalidad | Plataforma web + API REST **MotoTrack GPS** (Admin/Clientes con RBAC, mapas libres Leaflet, bloqueo remoto y programado por hora, alarmas, WebSocket, exportación GPX/KML/CSV/GeoJSON, Swagger 3.0.3, 25 tests Vitest y Docker). | `plataforma-gps/` | `feat/web-dashboard-and-api` |
| `2026-12-29` | Mantenimiento y Docs | Exclusión de `plataforma-gps/` en `.dockerignore` raíz, creación de este historial resumido y separación limpia en 5 commits profesionales. | `.dockerignore`, `.md/05-HISTORIAL-CAMBIOS.md`, `.md/README.md` | `feat/web-dashboard-and-api` |
| `2027-01-01` | Mejora funcional, BD dual y UI 2027 | Sistema **Multi-Empresa**, encendido remoto, rediseño 2027, soporte dual **PostgreSQL (`DATABASE_URL`) + SQLite**, despliegue **Opción A** en Dokploy (`mototrack.gpssegurity.com`), **Webhook + Sync por IMEI** para equipos físicos (`VL03`, `WanWay`, `GL06`) y asistente web actualizado. | `plataforma-gps/`, `despliegues/03-dokploy/`, `docs/openapi.*` | `master` |

---

## Detalle Cronológico por Día

### `2026-12-13` — Documentación Técnica y Guías de Despliegue Base (`0eb48d1ea`)
- **Qué se hizo:** Se auditó todo el servidor Java 21 de Traccar v6.18.1 (Netty, `ProcessingHandler`, Jetty, Jersey, Liquibase y los 269 protocolos GPS).
- **Archivos agregados:**
  - `.md/`: `README.md`, `01-ARQUITECTURA-Y-FLUJO-DATOS.md`, `02-API-REST-ENDPOINTS-Y-RUTAS.md`, `03-BASE-DE-DATOS-Y-MODELOS.md`, `04-PROTOCOLOS-CONFIGURACION-Y-DESARROLLO.md`.
  - `.drawio/`: 4 diagramas de arquitectura, pipeline de posiciones, mapa de API/autenticación y ERD de las 52 tablas `tc_*`.
  - `despliegues/`: guías iniciales para local Windows con Docker, producción Linux/Debian (+ Nginx SSL), Dokploy, diferencias local vs Dokploy y documentación de la carpeta original `docker/`.
- **Estado:** Integrado en `master` y en `origin/master`.

### `2026-12-14` — Plantillas `.env.example` y Guía Dokploy BD Aparte (`b64590bdd`)
- **Qué se hizo:** Se limpiaron los `docker-compose.*.yml` (sin mensajes `:?` con caracteres especiales y con `required: false` en `env_file`), se protegió `.env` con `despliegues/.gitignore` y se documentó el despliegue en Dokploy con verificación de puertos libres/ocupados y manejo de variables `Environment` desde la UI.
- **Archivos agregados/actualizados:** `.env.example` en cada entorno, `docker-compose.db-aparte.yml`, `.env.compose-integrado.example` y `despliegues/03-dokploy/guia.md`.
- **Estado:** Integrado en `master` y en `origin/master`.

### `2026-12-16` — `Dockerfile` de Producción y Asistente Web Dokploy (`e44b449e9`)
- **Qué se hizo:**
  - Se creó el `Dockerfile` multi-stage en la raíz (compilación Java 21 + caché Gradle + descarga automática de `traccar-web` si el submódulo está vacío + JRE reducido con `jlink` + `HEALTHCHECK` + `JAVA_OPTS`) y `.dockerignore`.
  - Se creó `despliegues/03-dokploy/guia-vps-y-segunda-instancia.md` para operar el VPS Contabo (`161.97.138.93`), pasar a HTTPS y montar instancias GPS independientes (rango `6000s`, `7000s`, etc.).
  - Se desarrolló la herramienta interactiva HTML/CSS/JS `despliegues/03-dokploy/asistente-web/` con modos para nueva instancia, paso a HTTPS, CI/CD Compose y despliegue **GitHub + Dockerfile (Application)** con servicios separados (BD, Frontend, Redis/Webhook).
- **Estado:** Commit local `e44b449e9` en `master` (y base de `feat/web-dashboard-and-api`).

### `2026-12-20` — Nueva Funcionalidad: Plataforma Web + API REST `MotoTrack GPS` (`plataforma-gps/`)
- **Backend (`plataforma-gps/backend/`):**
  - API REST en Express + TypeScript con JWT (`accessToken` + `refreshToken`) y RBAC estricto (**Administrador** con vista global y gestión de clientes; **Cliente** aislado únicamente a su perfil y sus dispositivos).
  - Persistencia SQLite en `sql.js` (WebAssembly puro sin módulos nativos) + datos demo automáticos (`seed.ts`).
  - Bloqueo remoto (`engineStop` / `engineResume`) y **bloqueo programado por horario (`LockScheduler`)** con validación de seguridad vial (si la moto supera `safeMaxSpeedKmh`, activa `pendingLock` hasta que reduzca velocidad).
  - Motor de alarmas y notificaciones en vivo vía WebSocket (`/ws?token=<JWT>`).
  - Exportación de rutas históricas con estadísticas en **GPX**, **KML**, **CSV** (UTF-8 BOM) y **GeoJSON**.
  - Conector `TraccarClient` (`TRACCAR_MODE=simulator|hybrid|live`) y geocodificación inversa libre con Nominatim OSM.
  - Endpoints de prueba en `/api/v1/test/*`, documentación **Swagger / OpenAPI 3.0.3** (`/docs`, `docs/openapi.yaml`, `docs/openapi.json`) y guía para futura app Android (`docs/API-ANDROID-GUIA.md`).
  - **25 tests automatizados** con Vitest + Supertest (6 suites, 100% pasando).
- **Frontend (`plataforma-gps/frontend/`):**
  - SPA oscura en React 18 + TypeScript + Vite + **Leaflet** con 3 capas gratuitas (CartoDB Dark, OpenStreetMap, Esri Satélite).
  - Vistas: Login/Registro con acceso demo, Mapa en vivo + Drawer de moto/geocerca/bloqueo, Rutas descargables, Bloqueo por hora, Alarmas y notificaciones en tiempo real, Panel Admin, Sandbox de pruebas/simulador y Perfil.
- **Docker:** `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/nginx.conf` y `docker-compose.yml` independientes.
- **Impacto en Traccar Java:** Ninguno. El código base en `src/`, `schema/`, `build.gradle`, `setup/` y `templates/` permanece intacto.

### `2026-12-29` — Higiene de Build, Historial y Commits Separados
- Se agregó `plataforma-gps/` al `.dockerignore` de la raíz para que editar la plataforma web/API no entre al contexto de compilación Docker del servidor Java de Traccar.
- Se creó este documento `.md/05-HISTORIAL-CAMBIOS.md` y se enlazó desde `.md/README.md`.
- Se organizaron todos los cambios pendientes en 5 commits atómicos siguiendo Conventional Commits (`feat(backend)`, `test(backend)`, `feat(frontend)`, `chore(docker)`, `docs`) en la rama `feat/web-dashboard-and-api`.

### `2027-01-01` — Multi-Empresa, Encendido Remoto y Rediseño Visual 2027 (`plataforma-gps/`)
- **Backend (`plataforma-gps/backend/`):**
  - **Multi-Empresa y cupos (`companies`):** nueva tabla `companies` con `max_vehicles` y FK `company_id` en `users` y `devices` (incluye migración automática `ensureMigrations()` para bases SQLite existentes). CRUD completo en `/api/v1/admin/companies`, validación de cupo (`409 Conflict`) al crear o reasignar vehículos y filtro `?companyId=` para administradores en `GET /api/v1/devices`.
  - **Multi-vehículo por dueño:** datos demo actualizados con 2 empresas (`Domicilios Rápidos S.A.S.`, 25 cupos, Carlos con 2 motos; `MotoExpress Medellín`, 15 cupos, Laura con 1 moto).
  - **Encendido / Apagado remoto de moto:** nuevo endpoint `POST /api/v1/devices/:id/ignition` (`{ action: 'start' | 'stop', forceImmediate?: boolean }`) con comando `engineStart` y protección vial (`202 pending_stop` si supera 20 km/h).
  - **Swagger y pruebas:** `docs/openapi.yaml` y `docs/openapi.json` regenerados; soporte `PUBLIC_URL` para Swagger detrás de HTTPS/Nginx/Dokploy; 5 nuevos tests en `tests/companies-and-ignition.test.ts` (**7/7 archivos, 30/30 tests aprobados**).
- **Frontend (`plataforma-gps/frontend/`):**
  - **Estética 2027 familiar:** tema Dual alternable en 1 clic (**Oscuro OLED glassmorphism** / **Claro Clásico**) guardado en `localStorage`, KPIs Bento, LEDs de estado animados y navegación lateral clásica.
  - **HUD flotante y controles directos:** barra `.map-hud` inferior sobre el mapa, filtros en lista lateral (búsqueda, estado y empresa para Admin) y botones rápidos de **Bloquear/Desbloquear Motor** y **Encender/Apagar Moto** en tarjetas, HUD y panel lateral de detalles.
  - **Panel Admin Multi-Empresa:** tarjetas de empresas con barras de uso de cupo, edición rápida de `maxVehicles`, creación de usuarios con empresa y reasignación de empresa/dueño por vehículo. Build verificado con `tsc && vite build`.
- **Producción Dokploy:** se agregó `plataforma-gps/docker-compose.dokploy.yml` (sin puertos host fijos, volumen persistente `mototrack_data`, healthcheck en `backend` y red externa `dokploy-network`) y cabeceras `X-Forwarded-*` en `location /docs`.
- **Base de datos separada en Dokploy (`DATABASE_URL`) y servicios independientes:**
  - `AppDatabase` migrado a motor dual **PostgreSQL (`pg`) + SQLite (`sql.js`)** completamente `async`/`await` con helper `asyncHandler` en Express 4 y traducción automática de placeholders `?` → `$1..$N` + `RETURNING id`. En tests unitarios (`:memory:`) mantiene SQLite aislado.
  - `frontend/nginx.conf.template` + `NGINX_ENVSUBST_FILTER=^BACKEND_UPSTREAM$` permiten desplegar **PostgreSQL + Backend + Frontend** como servicios separados en Dokploy o juntos en Compose sin tocar código.
- **Integración en vivo Traccar ↔ MotoTrack (VL03, WanWay, GL06):**
  - Nuevo `TraccarSyncService`, endpoint webhook `POST /api/v1/webhooks/traccar` (formato oficial `forward.json` con conversión de nudos a km/h, formato plano JSON, auto-vinculación de `traccarDeviceId` por IMEI y protección opcional `TRACCAR_WEBHOOK_SECRET`).
  - Sincronización periódica y endpoint `POST /api/v1/admin/traccar/sync` con botón **Sincronizar Traccar** en el panel Admin.
  - Guía SMS de equipos físicos en `despliegues/03-dokploy/guia-gps-fisicos-vl03-wanway-gl06.md` y documentación Swagger actualizada.
- **Suite de Alertas, Eventos y UI estilo TrackeraX:**
  - Suite de Alertas, Eventos y UI estilo TrackeraX: 12 tipos de alerta (`overspeed`, `geofence_exit`, `geofence_enter`, `unauthorized_movement`, `low_battery`, `power_cut`, `sos`, `ignition_on`, `ignition_off`, `movement_start`, `idle_time`, `offline`), nombres personalizados y endpoints `GET /api/v1/alarms` + `POST /api/v1/alarms/bulk` con migraciones automáticas en PostgreSQL y SQLite.
  - Rediseño **Mapa Full-Bleed + Paneles Flotantes + Modal Popups**: el mapa (Google Híbrido por defecto, 9 capas) ocupa el 100% del viewport en todo momento; dock izquierdo flotante y colapsable (`Dispositivos` agrupados por empresa con checkboxes de visibilidad, `Eventos` en vivo e `Historial` con rutas coloreadas por velocidad y paradas `P` directo en el mapa principal); barra superior derecha con menú `Herramientas`, tema Dual, notificaciones y perfil; barra vertical derecha de capas/zoom/toggles; marcadores con píldora superior (`LED + placa + velocidad`); y todas las ventanas secundarias (`Alertas`, `Eventos`, `Bloqueo por hora`, `Enviar Comando`, `Administración`, `Pruebas`, `Configuración`, `Mi perfil`, `Registrar moto`, `Detalles`) como popups centrados sobre el mapa difuminado.
  - **Estela / Ruta en vivo y Apariencia avanzada**: cada tick del simulador o GPS real dibuja al instante la ruta coloreada por velocidad sobre el mapa (con botón `Ruta en vivo` en la barra derecha y opción `Limpiar estela`); `Cambiar Apariencia` ahora incluye acceso directo con ícono de paleta, 5 diseños visuales (`Flotante Basic`, `Barra Pro`, `Clásico`, `Kiosco` y `Monitor` a la derecha), 5 colores de acento, modo Claro/Oscuro, densidad y toggle de efecto cristal.
  - **Pack Personalización y Producción Comercial (Fase 1)**: catálogo ligero de **10 íconos SVG** (4 de motos, 5 de carros/carga, 1 bici eléctrica) con color personalizable y flecha de rumbo (`course`); foto de perfil y vehículo comprimida automáticamente en navegador (`160×160` WebP); **geocercas interactivas con clic directo en el mapa** + slider de radio; **reproductor de historial (`▶ Play / 1x–10x`)**; botones 1-clic a **Google Maps**, **Street View** y **WhatsApp**; control de **suscripción/vencimiento por vehículo** (bloqueo `402` a comandos vencidos para clientes); tabla **`audit_logs`** de acciones sensibles; y banderas `SHOW_DEMO_ACCOUNTS` / `ALLOW_CLIENT_SANDBOX` expuestas en `/api/v1/health`. **11/11 suites, 50/50 tests backend aprobados.**
  - **Login comercial separado (`/`) + Portal Demo (`/demo`)**: nueva pantalla dividida estilo comercial para usuarios reales (columna negra con logo `MotoTrack` y pin coral, formulario carbón con etiquetas flotantes, ver/ocultar contraseña, `Recordarme en este equipo` con `localStorage`/`sessionStorage`, checkboxes y modales de Términos y Política de Datos Ley 1581, selector de idioma ES/EN, botón `Continuar con Google` informativo e instrucciones para instalar en el teléfono). El login anterior con accesos rápidos de Admin y Clientes permanece intacto en **`/demo`** (enlazado discretamente cuando `SHOW_DEMO_ACCOUNTS=true`).
  - **Historial Pro, línea de tiempo y espectro de velocidad**: rango rápido **`Hoy` / `Ayer` + selector de día** (`3 días`, `7 días`, `Este mes`, `Todo`, `Rango`); resumen 2×3 (**`Recorrido`**, **`Velocidad máxima`**, **`En marcha`**, **`Detenido`**, **`Primer encendido`**, **`Último apagado`**); tarjetas interactivas de **`Parada`** y **`Viaje`** que saltan al punto exacto del reproductor; **`.playback-bar`** apilado siempre encima de **`.map-hud`** en `.bottom-map-stack`; y escala continua de velocidad por colores (7 paradas) con leyenda flotante **`0 - XX km/h`** sobre el mapa.
  - **PWA instalable real (Celular / PC), pantalla QR y notificaciones del sistema**: manifiesto `manifest.webmanifest`, `sw.js` e íconos PNG reales (`192×192`, `512×512`, `apple-touch-icon`); pantalla **"MotoTrack en tu teléfono"** con código QR escaneable (`qrcode`) e instalación nativa en Android Chrome / PC (`beforeinstallprompt`) y guía Safari iOS; recuadro estilo nativo **`¿Permitir que MotoTrack te envíe notificaciones?`** que activa notificaciones reales del sistema operativo vía Service Worker para alertas en vivo + control de prueba en `Configuración → Alertas y Sonido`.
  - **Rediseño Login 2027 Telemetría (50/50)**: columna izquierda con mapa urbano vectorial oscuro, ruta GPS brillante animada, radar pulsante, píldora flotante `ABC-12F 62 km/h`, marca `MotoTrack EN VIVO` y 5 características; columna derecha con fondo orbital/circuitos, selector ES/EN, **toggle Claro/Oscuro sincronizado con la app**, tarjeta glass, botones azul eléctrico, acceso directo al QR PWA, modal *Recuperar contraseña*, *Google* informativo y portal `/demo`.
  - **Modo móvil sin superposiciones (`<= 860px`)**: dock de flota y resumen de estados inician cerrados dejando el mapa libre al abrir; barra superior compacta con ícono de marca y `+`; jerarquía estricta de capas (`z-index`) para que el panel, popovers y capas de mapa nunca queden bloqueados por la barra derecha; botón `Flota (N)`, botón `X` móvil, backdrop al abrir el panel y autocierre al seleccionar vehículo, evento, historial o parada.
  - **Catálogo de 14 íconos vectoriales a todo color**: ilustraciones de perfil lateral (`viewBox 64×42`) con pintura dinámica, sombras, vidrios polarizados y detalles (Adventure/Trail, Superbike, Naked, Scooter, Domicilio, Cross/Enduro, Cruiser, ATV, Sedán, SUV, Pickup, Van, Camión, E-Bike), selector por categorías (`VehicleIconPicker`), pines circulares `46×46` oscuros en el mapa y badges mejorados en la lista de flota y Admin.
  - **Admin Modo Profesional (ERP, Cobranza, Finanzas y Webhooks n8n)**: toggle **Modo Profesional** en `AdminPanel` con 6 pestañas (*Resumen & Finanzas* con recaudo, gastos, utilidad neta, MRR y gráfico de 6 meses; *Cobranza por Dispositivo* con tarifas, avisos y política por mora `none / warn_only / hide_tracking / lock_and_hide`; *Medios de Pago*; *Ingresos y Gastos*; *Webhooks & n8n* firmados con HMAC-SHA256 + receptor `POST /api/v1/webhooks/n8n/payment` + guía y JSON copiables; y *Flota/Empresas/Auditoría*). Redacción real de coordenadas y `402 PAYMENT_REQUIRED` en backend, paywall/banner para clientes, `BillingScheduler` automático y guía `.md/07-GUIA-FACTURACION-Y-N8N.md`. **12/12 suites, 56/56 tests aprobados.**
  - **Filtros completos en Panel Administrativo (Básico y Pro)**: barras de búsqueda instantánea y filtros combinables en *Empresas*, *Clientes/Usuarios*, *Dispositivos/Suscripciones*, *Auditoría*, *Cobranza por Dispositivo*, *Pagos recibidos*, *Gastos operativos* (con subtotal filtrado) y *Entregas Webhook*.
  - **Edición completa desde Admin**: formularios en línea para editar **empresas** (nombre, NIT, cupo, contacto, estado), **usuarios/clientes** (datos, rol, empresa, estado y **cambio/generación de contraseña** con ver/ocultar), **dispositivos** (nombre, IMEI único con validación `409`, placa, marca, modelo, Traccar ID, límite de velocidad, plan y vencimiento), **medios de pago**, **gastos operativos** y **webhooks n8n**, con registros en `audit_logs`. **12/12 suites, 57/57 tests backend aprobados.**
  - **Documentos Legales (Colombia/LATAM) y Alerta de Pico y Placa**: módulo `CompliancePanel` para **SOAT, Tecnomecánica, Licencia, Póliza Todo Riesgo e Impuesto Vehicular** con foto adjunta comprimida y avisos automáticos sin duplicar a los **30, 15, 7 y 1 días** (y vencido). Motor de **Pico y Placa** con festivos reales de Colombia (`api-colombia.com` → `date.nager.at` → fallback fijo), parser de dígitos para placas de moto/carro (`ABC-12F` / `KTR-901`), reglas de Bogotá/Medellín/Cali/Bucaramanga/Cartagena/Pereira/Barranquilla + modo personalizado, gancho opcional `PICO_PLACA_API_URL` validado con Zod, alertas críticas al moverse en horario restringido y eventos webhook `compliance.document_expiring` / `compliance.pico_placa` para n8n. **13/13 suites, 61/61 tests aprobados.**
  - **Clientes independientes (Sin empresa / Particulares)**: el Admin ahora puede asignar vehículos directamente a cualquier cliente (con o sin empresa) al crear o reasignar, filtrar el dock izquierdo por **`Sin empresa / Particulares`** o por **cliente/dueño**, y ver agrupados cada dueño particular (`Sin empresa · Nombre`).
  - **Escalabilidad para 3,000+ usuarios (Paginación y Desplegables con Buscador)**: nuevos componentes reutilizables `SearchableSelect` (portalizado, insensible a acentos, muestra resultados por tanda con botón *Mostrar más*) y `PaginationBar` (navegación + selector de elementos por página en línea) aplicados en el dock izquierdo (grupos y vehículos dentro de cada grupo, eventos e historial), modal de registro de moto, `AdminPanel` (empresas, usuarios, dispositivos/reasignación y auditoría), `AdminProBillingPanel` (cobranza, pagos, gastos y entregas webhook) y `CompliancePanel` (documentos legales y Pico y Placa). Tamaños por defecto configurables (`listPageSize` y `dropdownPageSize`, ambos `10` por defecto) desde **`Configuración → Principal`**.
  - **Manual interactivo y guía de instalación de GPS real**: nuevo modal `GpsInstallManualModal` accesible desde **`Herramientas → Manual: Instalar GPS Real`**, desde **`+ Registrar Nueva Moto`** y desde **`Administración`**, con diagnóstico en vivo de `/api/v1/health`, diagrama de cableado y relé 12V en moto, lectura de LEDs, generador de comandos SMS con copia en 1 clic (Concox VL03, WanWay/Waygo, GL06/Gnxys, Sinotrack ST-901, Coban TK303, Teltonika FMB920 y APNs Colombia), pasos de alta por IMEI y solución de fallas. Documentado también en `.md/08-MANUAL-INSTALACION-GPS-REAL.md`.
  - **Guía del Admin integrada en la app**: nuevo panel `AdminGuidePanel` activable con el botón **`Guía del Admin`** (visible en modo Básico y Profesional) con 5 pestañas (*IMEI y GPS Real*, *Empresas y Clientes*, *Cobranza y n8n (Pro)*, *Filtros, 3,000+ y Legal*, *Checklist Producción*) + aviso en línea sobre `IMEI` y `Traccar Device ID` dentro del formulario de edición de dispositivos.
  - **Rebranding a `trackergpsX`**: nombre visible actualizado en toda la plataforma (título HTML, manifiesto PWA, Login pantalla dividida y `/demo`, píldora de marca, prompt de notificaciones, Swagger/OpenAPI, GPX export, mensajes de seed y guías en la app), conservando intactos claves `localStorage`, correos demo, URL en producción y headers `X-MotoTrack-*` de webhooks n8n.

---

## Checklist Antes de Llevar `plataforma-gps/` a Producción

- [ ] Cambiar `JWT_SECRET` y `JWT_REFRESH_SECRET` por claves largas aleatorias en las variables `Environment`.
- [ ] Reemplazar `CORS_ORIGIN=*` por el dominio real del frontend (ej. `https://app.tudominio.com`).
- [ ] Cambiar la contraseña del usuario administrador demo (`admin@mototrack.gps`) y eliminar los usuarios cliente demo.
- [ ] Restringir `/api/v1/test/*` solo a administradores o deshabilitarlos cuando `NODE_ENV=production`.
- [ ] Configurar `TRACCAR_MODE=hybrid` (o `live`), `TRACCAR_URL`, credenciales (`TRACCAR_TOKEN` o email/password) y vincular `traccarDeviceId` en cada moto real.
- [ ] Montar un volumen persistente en `/app/data` (para conservar `mototrack.sqlite`) y mantener 1 sola réplica del backend.
