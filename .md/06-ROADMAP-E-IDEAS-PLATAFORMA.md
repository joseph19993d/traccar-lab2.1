# 06 — Roadmap, Ideas y Arquitectura de Evolución (MotoTrack GPS)

Documento maestro de ideas, mejoras de producto, diferenciales comerciales y evolución técnica para llevar **MotoTrack GPS** (sobre **Traccar v6.18.1** + **Dokploy**) desde una plataforma funcional en producción hacia un **SaaS comercial completo** de rastreo satelital para motos, carros, flotas de domicilios y empresas.

> **Estado actual de referencia:** Producción viva en `https://trackergpsx.gpssegurity.com` (frontend full-bleed con paneles flotantes, modal popups, estela en vivo, 9 capas de mapa con Google Híbrido, 5 diseños visuales, backend Express/TS dual PostgreSQL + SQLite, RBAC Multi-Empresa, 12 tipos de alertas, integración webhook/sync Traccar GT06 en puerto `5023`, Swagger en `/docs`).

---

## 1. Diagnóstico Actual de MotoTrack GPS

### Lo que ya está sólido
- **Arquitectura desacoplada lista para escalar:** 3 servicios separados en Dokploy (`mototrack-db` PostgreSQL, `mototrack-backend`, `mototrack-frontend`) más servidor **Traccar v6.18.1** dedicado para protocolos físicos (`Concox VL03`, `Waygo / WanWay`, `GL06 / Gnxys` en `5023/TCP`).
- **Base API-first para futuras apps:** JWT (`accessToken` + `refreshToken`), RBAC Multi-Empresa con cupos (`maxVehicles`), WebSocket en vivo (`/ws`) y documentación **OpenAPI / Swagger** en `/docs`.
- **Experiencia de monitoreo moderna:** mapa al 100% con **Google Híbrido** por defecto, 9 capas gratuitas, 5 presets de diseño (`Flotante Basic`, `Barra Pro`, `Clásico`, `Kiosco`, `Monitor`), 5 colores de acento, estela coloreada por velocidad en tiempo real y ventanas modales sobre el mapa difuminado.

### Principales brechas antes de vender suscripciones reales
- Personalización visual por vehículo y perfil (íconos por tipo de moto/carro y avatares comprimidos).
- Herramientas interactivas sobre el mapa (dibujar geocercas con clic, reproductor de historial `▶ Play`, enlaces directos a Google Maps / Street View).
- Canales de notificación fuera del navegador (PWA Push, Bot de Telegram, WhatsApp, Correo SMTP).
- Módulos de negocio y monetización (vencimientos de suscripción, inventario de SIMs, documentos legales como SOAT/Tecnomecánica, reportes ejecutivos PDF/Excel).
- Endurecimiento de producción (`SHOW_DEMO_ACCOUNTS=false`, restringir simulador a administradores, auditoría, backups automáticos y revisión HTTP/3 QUIC).

---

## 2. Bloque 1 — Personalización Visual, Íconos Ligeros y Marca Blanca

### 2.1 Catálogo ligero de íconos SVG por tipo de vehículo
- **Objetivo:** Diferenciar visualmente cada unidad en el mapa y en la lista sin penalizar velocidad de carga (`< 15 KB` totales en SVG inline).
- **Categorías sugeridas:**
  - *Motos:* urbana/calle, deportiva, touring/enduro, scooter/domicilios.
  - *Automóviles:* sedán, camioneta/SUV, furgón de carga, camión.
  - *Micromovilidad y otros:* bicicleta eléctrica, peatón/portátil, maquinaria.
- **Opciones por vehículo:**
  - Selector de ícono + paleta de color personalizado (o color automático según estado: verde moviendo, amarillo detenido, rojo bloqueado, gris sin señal).
  - **Rotación automática por rumbo (`course`):** aprovechar el campo `last_course` (`0°–360°`) que ya almacena el backend para girar suavemente el ícono hacia la dirección de avance.
- **Notas técnicas:**
  - *BD:* columnas `icon_key VARCHAR(32) DEFAULT 'moto_urban'`, `icon_color VARCHAR(16)` en `devices`.
  - *UI:* componente `VehicleIcon.tsx` con SVGs minimalistas y preview en el modal `Detalles` / `Registrar moto`.

### 2.2 Foto de perfil y foto del vehículo (ultraligera)
- **Compresión en cliente antes de subir:** usar `Canvas` en el navegador para redimensionar automáticamente a **`160×160` px** en formato **WebP/JPEG** (`≤ 25 KB`), evitando inflar PostgreSQL o el disco.
- **Fallback automático:** si no hay foto cargada, mostrar iniciales + color (para usuarios) o el ícono SVG seleccionado (para vehículos).
- **Notas técnicas:**
  - *BD:* `avatar_data` (o `avatar_url` en almacenamiento S3/volumen) en `users` y `photo_data`/`photo_url` en `devices`.
  - *API:* `POST /api/v1/auth/me/avatar` y `POST /api/v1/devices/:id/photo` (con validación estricta de MIME y tamaño máximo).

### 2.3 Etiquetas personalizables en el mapa
- Permitir elegir qué campos aparecen en la píldora flotante del marcador: **placa**, **nombre**, **velocidad**, **batería**, **ignición** o **nombre del conductor**.

### 2.4 Marca Blanca (White-Label) por Empresa
- Permitir que cada empresa cliente (o distribuidor) tenga su propio **logo**, **nombre comercial en la cabecera**, **color de acento corporativo** y subdominio (ej. `flota-xyz.gpssegurity.com`).
- **Notas técnicas:**
  - *BD:* columnas `logo_url`, `brand_name`, `accent_color` en `companies`.

---

## 3. Bloque 2 — Mapa Pro, Geocercas Interactivas y Reproductor de Rutas

### 3.1 Geocercas visuales dibujadas directo en el mapa
- Reemplazar la captura manual de `lat`, `lng` y `radio` por edición interactiva:
  - **Círculos:** clic en el mapa para fijar el centro + deslizador de radio en tiempo real.
  - **Polígonos:** dibujar barrios, bodegas o zonas de alto riesgo haciendo clic en vértices.
  - **Corredores de ruta (polilíneas con tolerancia en metros):** alerta si un vehículo de carga o mensajería se desvía de la ruta autorizada.
  - **Horarios (Curfew):** activar geocercas solo en franjas específicas (ej. no salir de casa entre 22:00 y 05:00).
- **Notas técnicas:** tabla `geofences` (con `shape_type: circle|polygon|polyline`, `geometry_json`, `schedule_json`) + tabla puente `device_geofences` (muchos a muchos).

### 3.2 Reproductor de historial de rutas (Playback)
- Sobre la polilínea ya existente en `Historial`:
  - Barra flotante inferior con **`▶ Play / Pausa`**, selector de velocidad (**`1x`, `2x`, `5x`, `10x`, `20x`**) y línea de tiempo deslizable (`scrubber`).
  - Marcador animado que avanza siguiendo `lat`/`lng`/`course` junto con indicador de velocidad, hora exacta y estado de ignición.
  - Botones para **saltar entre paradas `P`** y una **mini gráfica sincronizada de velocidad** bajo la barra.

### 3.3 Puntos de Interés (POI)
- Marcadores fijos propios del cliente o empresa: **Casa**, **Taller**, **Parqueadero seguro**, **Sede principal**, **Clientes frecuentes**.
- Mostrar el nombre del POI más cercano en la dirección y en los reportes de paradas.

### 3.4 Acciones de campo en 1 clic
- En el `.map-hud` inferior y en el popup del marcador:
  - **Abrir en Google Maps** (navegación turn-by-turn hacia la moto).
  - **Abrir Google Street View** (ver fachada o entorno exacto donde quedó parqueada).
  - **Copiar coordenadas** o **Enviar ubicación por WhatsApp** (`https://wa.me/?text=...`).

### 3.5 Mapas de calor y Clustering para flotas grandes
- **Agrupación (`Leaflet.markercluster`):** cuando una empresa tiene **50–1,000+ vehículos**, agrupar marcadores cercanos con contador para mantener fluidez de 60 fps.
- **Mapa de calor (`leaflet.heat`):** visualizar zonas de paradas frecuentes, puntos de exceso de velocidad o zonas de mayor actividad de domicilios.

---

## 4. Bloque 3 — Seguridad Antirrobo Comercial (Especial Motos y Carros)

### 4.1 Modo Recuperación / Botón "Me la robaron"
- Flujo de emergencia guiado en **1 solo botón**:
  1. Envía comando de rastreo de alta frecuencia al GPS (ej. reporte cada 5–10 s).
  2. Ofrece **corte seguro de motor protegido por PIN**.
  3. Genera un **enlace temporal público de solo lectura** (1h / 4h / 24h / hasta cancelar) para compartir con la policía o aseguradora sin exponer la cuenta.
  4. Exporta automáticamente la evidencia de los últimos 30 minutos (mapa, coordenadas, hora exacta, CSV/KML).

### 4.2 Modo Parqueo Seguro (Escudo 1-clic)
- Al parquear, el usuario pulsa **"Activar escudo"**:
  - Crea automáticamente una geocerca circular ajustada de **50–80 m** alrededor de la posición actual.
  - Si la moto se mueve (incluso empujada o en grúa con ignición `OFF`), dispara alerta crítica inmediata con sirena sonora / Push / Telegram.
  - Se desactiva automáticamente con 1 clic al volver por la moto.

### 4.3 PIN de seguridad / 2FA para acciones críticas
- Pedir un **PIN de 4–6 dígitos** o código **2FA TOTP** antes de:
  - Bloquear o desbloquear motor.
  - Desactivar alertas de seguridad o eliminar un vehículo.
  - Generar enlaces públicos de seguimiento.

### 4.4 Detección de sabotaje, jammer y sensores GT06
- **Antijammer / "Ghosting":** detectar pérdida súbita de señal mientras el vehículo venía en movimiento o fuera de parqueadero habitual.
- **Corte de batería principal con respaldo interno:** diferenciar alerta cuando el GPS sigue vivo por batería interna tras desconexión de la batería de la moto.
- **Eventos del acelerómetro / sensor G (VL03 / WanWay / GL06):** integrar alertas de **vibración**, **remolque**, **golpe** y **caída/accidente** recibidas desde Traccar.

---

## 5. Bloque 4 — Notificaciones Multicanal y Automatización

### 5.1 PWA instalable + Web Push (antes de la app nativa)
- Agregar `manifest.json`, iconos y Service Worker (`vite-plugin-pwa`) para que el cliente instale **MotoTrack GPS** en Android/iOS desde Chrome/Safari con **notificaciones Push en segundo plano** y pantalla completa sin barras del navegador.

### 5.2 Bot de Telegram (gratis, instantáneo y muy valorado)
- Integrar bot oficial de Telegram vinculado al perfil de cada usuario (`telegram_chat_id`):
  - Alertas críticas con **ubicación tipo mapa (Pin)** + velocidad + botón rápido.
  - Comandos interactivos desde el chat: `/donde`, `/estado`, `/alertas`, `/bloquear <placa> <PIN>`, `/desbloquear <placa> <PIN>`.

### 5.3 WhatsApp y Correo SMTP
- **WhatsApp:** notificaciones críticas vía **WhatsApp Cloud API** (Meta) o servidor propio (**Evolution API** en Dokploy) para alertas SOS, corte de energía o enlaces de emergencia a familiares.
- **Correo SMTP:** recuperación de contraseña (*"Olvidé mi contraseña"*), bienvenida de clientes, resúmenes semanales/mensuales y respaldo de alertas críticas.

### 5.4 Reglas inteligentes y antispam
- **Horarios por alerta:** ej. disparar `ignition_on` solo de `22:00` a `06:00`.
- **Cooldown / antispam:** evitar 50 alertas seguidas de exceso de velocidad en 2 minutos (ej. 1 cada 5 min).
- **Escalamiento:** si una alerta crítica (`SOS` o `power_cut`) no se marca como leída en 3 minutos, enviarla automáticamente a un contacto secundario o al administrador.

---

## 6. Bloque 5 — Mantenimiento, Documentos Legales, Combustible y Conductores

### 6.1 Odómetro virtual por GPS y mantenimiento preventivo
- Acumular automáticamente kilómetros recorridos a partir de posiciones GPS (con opción de calibrar el odómetro inicial al instalar el equipo).
- Planes de mantenimiento por **km o fecha**: cambio de aceite, kit de arrastre, pastillas de freno, llantas, batería y sincronización.
- **Semáforo visual:** al día (verde), próximo (ámbar), vencido (rojo).

### 6.2 Alertas de documentos legales (enfoque Colombia / LATAM)
- Registro con fecha de vencimiento y archivo adjunto/foto opcional:
  - **SOAT**
  - **Revisión Tecnomecánica**
  - **Licencia de conducción**
  - **Póliza todo riesgo / seguro**
  - **Impuesto vehicular**
- Avisos automáticos a los **30, 15, 7 y 1 día** antes del vencimiento.

### 6.3 Registro de combustible y gastos
- Bitácora rápida de tanqueos (fecha, odómetro, galones/litros, valor pagado), peajes, lavados y reparaciones.
- Cálculo automático de **rendimiento (`km/gal` o `km/L`)** y **costo por kilómetro** por moto o empresa.
- Para equipos con sensor de combustible analógico/BLE: detección de caídas bruscas anómalas (posible robo de combustible).

### 6.4 Conductores, EcoDrive Score e Inspección Preoperacional
- **Entidad `drivers`:** ficha de conductor (nombre, cédula, teléfono, licencia, foto) asignable a vehículos (o identificación automática vía RFID/iButton si el hardware lo soporta).
- **EcoDrive Score (`0–100`):** calificación automática basada en frenadas bruscas, acelerones, curvas fuertes, excesos de velocidad y tiempo en ralentí.
- **Checklist preoperacional diario:** formulario corto (luces, frenos, llantas, casco, nivel de aceite) requerido para empresas de domicilios y flotas corporativas.

---

## 7. Bloque 6 — Reportes Ejecutivos, Analítica y Monetización SaaS

### 7.1 Reportes ejecutivos exportables (PDF / Excel `.xlsx` / CSV)
- Catálogo de reportes clave:
  1. **Viajes y paradas** (inicio, fin, duración, dirección/POI, distancia).
  2. **Resumen diario/mensual de kilómetros y horas de motor**.
  3. **Excesos de velocidad** (ranking por conductor/vehículo).
  4. **Visitas y tiempo dentro de geocercas** (control de entregas en clientes).
  5. **Eventos y alertas** (auditoría de seguridad).
- **Reportes programados:** envío automático por correo (ej. cada lunes a las 07:00 AM al gerente de la empresa).

### 7.2 Dashboard ejecutivo de analítica
- Modal / vista con KPIs comparativos y gráficas (Recharts/Chart.js):
  - Kilómetros por día / semana / mes.
  - Horas en movimiento vs horas en ralentí vs estacionado.
  - Vehículos más activos y alertas más frecuentes.

### 7.3 Operación SaaS y facturación recurrente
- **Suscripciones y vencimiento por vehículo:** columna `expires_at` y `plan_name` en `devices`; aviso previo al cliente y **modo suspendido** (bloquea comandos/historial y muestra recordatorio de pago sin borrar datos) al vencer.
- **Inventario de Hardware GPS y tarjetas SIM:** control de `ICCID`, operador (Claro/Movistar/Tigo/M2M), número de línea, fecha de recarga, modelo de equipo (`VL03`, `WanWay`, `GL06`), IMEI, fecha de instalación y técnico instalador.
- **Pasarela de pagos:** integración con **Wompi**, **MercadoPago** o **Stripe** para renovación mensual/anual automática.
- **Sub-roles granulares dentro de una empresa:**
  - `admin` (dueño global del SaaS)
  - `company_admin` (gerente de empresa cliente)
  - `monitor` (solo lectura para central/operadores)
  - `driver` (ve solo su vehículo asignado y preoperacional)
  - `viewer` (enlace familiar/temporal de solo lectura)

---

## 8. Bloque 7 — App Android, Telemetría IoT, Video y Asistente IA

### 8.1 App Android nativa (o Flutter / React Native) sobre `/api/v1/*`
- Notificaciones **FCM** de alta prioridad con sonido tipo sirena (incluso con pantalla bloqueada).
- **Desbloqueo/bloqueo con huella o biometría.**
- **Widget en pantalla de inicio** con estado rápido de la moto (encendida/bloqueada/batería/dirección).
- **Modo "Celular como GPS":** reporte opcional desde el teléfono del mensajero hacia Traccar (protocolo **OsmAnd**).

### 8.2 Hardware avanzado e IoT (aprovechando Traccar v6.18.1)
- **OBD-II / CAN bus (carros y camiones):** lectura de códigos de falla (`DTC`), RPM, temperatura de refrigerante, voltaje real de batería y nivel de combustible.
- **Sensores Bluetooth BLE:** temperatura en cadena de frío, apertura de puerta/baúl, identificador de conductor.
- **Vehículos eléctricos (EV / motos eléctricas):** monitoreo de porcentaje de carga (`SoC`), ciclos y autonomía estimada.
- **Video telemática (Dashcams / MDVR):** aprovechar el soporte nativo de streaming HLS en Traccar 6.18 (`/api/stream/{deviceId}/{channel}/live.m3u8`) para mostrar cámara en vivo sincronizada con la ruta.

### 8.3 Asistente IA y webhooks de salida
- **Consultas en lenguaje natural:** chat ligero en la plataforma (*"¿Cuántos km hizo la Yamaha MT-03 esta semana?"*, *"¿Dónde estuvo parqueada ayer a las 9 pm?"*, *"¿Qué motos tienen el SOAT por vencer?"*).
- **Webhooks salientes firmados (`HMAC-SHA256`):** para que empresas clientes conecten eventos de entrada/salida a su ERP, sistema de domicilios o CRM.

---

## 9. Bloque 8 — Seguridad, Rendimiento e Infraestructura de Producción

### 9.1 Endurecimiento (Hardening) para clientes reales
- **Ocultar cuentas demo en producción:** variable `VITE_SHOW_DEMO_ACCOUNTS=false` en el frontend.
- **Proteger Sandbox de pruebas:** restringir `/api/v1/test/*` exclusivamente a `admin` o deshabilitarlo cuando `NODE_ENV=production`.
- **Rotar secretos:** asegurar `JWT_SECRET`, `JWT_REFRESH_SECRET` y `TRACCAR_WEBHOOK_SECRET` largos y aleatorios solo en las variables `Environment` de Dokploy.
- **Rate limiting** en `/api/v1/auth/login`, `/api/v1/auth/register` y endpoints de comandos de motor.
- **Tabla `audit_logs`:** registrar quién, cuándo y desde qué IP ejecutó acciones sensibles (bloqueo, apagado, cambio de geocerca, eliminación de dispositivo, cambio de cupos).

### 9.2 Estabilidad de red, backups y escalado
- **Revisar HTTP/3 / QUIC en proxy Traefik/Dokploy:** resolver errores intermitentes `net::ERR_QUIC_PROTOCOL_ERROR` observados en recargas en frío (deshabilitar HTTP/3 o ajustar cabeceras/timeouts).
- **Backups automáticos diarios de PostgreSQL:** tarea programada (`pg_dump` cifrado hacia S3 / Backblaze B2 / almacenamiento externo) con prueba periódica de restauración.
- **Retención y escalado de `positions`:** política de archivo/limpieza (ej. conservar detalle fino 6–12 meses) y, al superar cientos de vehículos activos, migrar la tabla `positions` a **TimescaleDB** (hypertable particionada por fecha).
- **Monitoreo de salud y alertas técnicas:** uptime check en `/api/v1/health`, alerta si Traccar deja de enviar webhooks por X minutos y observabilidad básica de logs/errores.

---

## 10. Hoja de Ruta Sugerida por Fases (Impacto vs Esfuerzo)

| Fase | Nombre | Funcionalidades incluidas | Impacto | Esfuerzo |
|---|---|---|---|---|
| **Fase 1** | **Personalización y Pulido Prod** | Catálogo SVG ligero (motos/carros) + rotación por `course`, foto de perfil/vehículo comprimida, botones Google Maps / Street View, ocultar cuentas demo en prod, restringir `/test/*` y revisar QUIC/HTTP3. | Muy alto | Bajo–Medio |
| **Fase 2** | **Mapa Pro y Antirrobo** | Geocercas interactivas con clic en el mapa (círculos/polígonos), reproductor de historial (`▶ Play`), Modo Parqueo Seguro (Escudo 1-clic), Modo Recuperación + link temporal público, PIN para bloqueo de motor y POIs. | Muy alto | Medio |
| **Fase 3** | **Notificaciones y SaaS** | PWA instalable + Web Push, Bot de Telegram (`/donde`, `/bloquear`), Correo SMTP (recuperar clave + reportes), alertas SOAT/Tecnomecánica/aceite, vencimiento de suscripción, inventario de SIMs, `audit_logs` y backups automáticos. | Muy alto | Medio–Alto |
| **Fase 4** | **Flotas Pro, Android e IoT/IA** | Reportes ejecutivos PDF/Excel automáticos, Dashboard analítico, Conductores + EcoDrive Score, checklist preoperacional, pasarela Wompi/MercadoPago, Marca Blanca por empresa, App Android nativa, Dashcams HLS, OBD-II y asistente IA. | Alto (Escala B2B) | Alto |

---

## Referencias Relacionadas en este Repositorio
- [Índice Maestro (`.md/README.md`)](./README.md)
- [Historial de Cambios (`.md/05-HISTORIAL-CAMBIOS.md`)](./05-HISTORIAL-CAMBIOS.md)
- [Guía de GPS Físicos VL03 / WanWay / GL06](../despliegues/03-dokploy/guia-gps-fisicos-vl03-wanway-gl06.md)
- [Guía de Despliegue Opción A en Dokploy](../despliegues/03-dokploy/guia-mototrack-opcion-a.md)
