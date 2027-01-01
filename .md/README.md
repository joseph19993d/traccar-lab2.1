# Guía Maestra y Contexto del Proyecto — Traccar (`traccar-lab2.1`)

> **Propósito de esta carpeta (`.md/`):** Servir como **documentación técnica integral** para desarrolladores y como **contexto estructurado de referencia rápida** para asistentes de IA en futuras peticiones sobre este repositorio.

---

## 1. Resumen Ejecutivo del Repositorio

Este repositorio contiene el servidor **backend oficial de Traccar (versión `6.18.1`)**, una plataforma open-source de rastreo satelital GPS de alto rendimiento escrita en **Java 21**.

- **Soporte nativo:** **269 protocolos GPS** (`src/main/java/org/traccar/protocol/`) que cubren más de 2,000 modelos de dispositivos GPS (TCP, UDP, HTTP, MQTT y flujos de video).
- **Servidor Web y API:** Servidor embebido **Eclipse Jetty 12 (EE10)** en el puerto `8082` (por defecto) que expone:
  - **API RESTful (JAX-RS / Jersey 4)** bajo `/api/*` documentada en `openapi.yaml` (OpenAPI 3.1.0).
  - **WebSocket en tiempo real** en `/api/socket` para posiciones, estados de dispositivos, eventos y logs.
  - **Servidor MCP (Model Context Protocol)** integrado en `/api/mcp` para integración directa con agentes de IA.
  - **Proveedor y Cliente OpenID Connect (OIDC)** en `/api/oidc/*`, `/api/session/openid/*` y `/.well-known/*`.
  - **Streaming de Video en Vivo (HLS)** en `/api/stream/{deviceId}/{channel}/live.m3u8`.
  - **Archivos estáticos del Frontend (`traccar-web`)** y sistema de overrides en `/` y `/override/*`.
- **Persistencia SQL Agnóstica:** Soporta **H2** (desarrollo/debug), **MySQL**, **MariaDB**, **PostgreSQL / TimescaleDB** y **Microsoft SQL Server**, gestionados con **HikariCP** y migraciones automáticas con **Liquibase**.

---

## 2. Índice de Documentación (`.md/`) y Diagramas (`.drawio/`)

### Documentos Técnicos en `.md/`
1. **[`README.md`](./README.md)** *(este archivo)* — Visión global, stack tecnológico, estructura del repositorio, ciclo de arranque y comandos de compilación/ejecución.
2. **[`01-ARQUITECTURA-Y-FLUJO-DATOS.md`](./01-ARQUITECTURA-Y-FLUJO-DATOS.md)** — Arquitectura interna, inyección de dependencias (Guice), pipeline Netty, `ProcessingHandler` (los 19 handlers de posición y 12 de eventos), caché, escalado horizontal (Redis/Multicast), reenvío externo (Kafka, MQTT, AMQP, Webhook), notificadores y tareas programadas.
3. **[`02-API-REST-ENDPOINTS-Y-RUTAS.md`](./02-API-REST-ENDPOINTS-Y-RUTAS.md)** — Mapa completo de rutas HTTP, autenticación (Sesión, Basic, Bearer Token, TOTP, LDAP, OIDC), WebSocket (`/api/socket`), Servidor MCP (`/api/mcp`) y catálogo exhaustivo de **todos los endpoints REST** de los 27 recursos en `org.traccar.api.resource`.
4. **[`03-BASE-DE-DATOS-Y-MODELOS.md`](./03-BASE-DE-DATOS-Y-MODELOS.md)** — Motor `Storage` propio (`QueryBuilder` sin Hibernate), migraciones Liquibase, diccionario de las **52 tablas SQL (`tc_*`)**, sistema dinámico de permisos (`Permission`) y modelos Java.
5. **[`04-PROTOCOLOS-CONFIGURACION-Y-DESARROLLO.md`](./04-PROTOCOLOS-CONFIGURACION-Y-DESARROLLO.md)** — Arquitectura de los 269 protocolos GPS, tabla de puertos principales (`5001`–`5269`), sistema jerárquico de configuración (`Keys.java`), reglas obligatorias de tests (`AGENTS.md`) y recetas paso a paso para futuras modificaciones.
6. **[`05-HISTORIAL-CAMBIOS.md`](./05-HISTORIAL-CAMBIOS.md)** — Historial cronológico resumido de funcionalidades, guías, despliegues y commits del proyecto (incluyendo `plataforma-gps/`).
7. **[`06-ROADMAP-E-IDEAS-PLATAFORMA.md`](./06-ROADMAP-E-IDEAS-PLATAFORMA.md)** — Roadmap completo e ideas de producto, personalización, seguridad antirrobo, notificaciones, mantenimiento, monetización SaaS, IoT/IA y endurecimiento de producción para MotoTrack GPS.
8. **[`07-GUIA-FACTURACION-Y-N8N.md`](./07-GUIA-FACTURACION-Y-N8N.md)** — Guía del **Modo Profesional** (cobranza por dispositivo, políticas de corte/paywall, medios de pago, recaudo mensual vs gastos) y webhooks bidireccionales firmados para **n8n**.
9. **[`08-MANUAL-INSTALACION-GPS-REAL.md`](./08-MANUAL-INSTALACION-GPS-REAL.md)** — Manual completo paso a paso para instalar y configurar un **GPS físico real** fuera de la plataforma (SIM, APNs Colombia, cableado y relé en la moto, LEDs, comandos SMS) y dentro de la plataforma (IMEI en MotoTrack y Traccar, variables Dokploy y diagnóstico).

### Diagramas Visuales en `../.drawio/`
1. **[`01-arquitectura-general.drawio`](../.drawio/01-arquitectura-general.drawio)** — Arquitectura de alto nivel y componentes de Traccar.
2. **[`02-flujo-pipeline-posiciones.drawio`](../.drawio/02-flujo-pipeline-posiciones.drawio)** — Pipeline de red Netty y cadena secuencial de `ProcessingHandler`.
3. **[`03-mapa-api-y-autenticacion.drawio`](../.drawio/03-mapa-api-y-autenticacion.drawio)** — Mapa de Servlets/Rutas HTTP, filtros de seguridad y jerarquía de recursos JAX-RS.
4. **[`04-modelo-entidad-relacion.drawio`](../.drawio/04-modelo-entidad-relacion.drawio)** — Diagrama Entidad-Relación (ERD) de las tablas principales y matriz de permisos `tc_*`.

---

## 3. Stack Tecnológico Principal (`build.gradle`)

| Capa / Función | Tecnología / Librería | Versión | Uso en Traccar |
|---|---|---|---|
| **Lenguaje / Runtime** | Java (JDK) | `21` | Bytecode target 21, records, pattern matching |
| **Build & Linting** | Gradle + Checkstyle | Checkstyle `14.4.0` | Compilación (`target/tracker-server.jar`) y reglas de estilo (`gradle/checkstyle.xml`) |
| **Inyección de Dependencias** | Google Guice + HK2 Bridge | `7.0.0` | Cableado central (`MainModule`, `DatabaseModule`, `WebModule`) y puente con Jersey |
| **Servidor TCP/UDP/MQTT GPS** | Netty | `4.2.21.Final` | Recepción asíncrona non-blocking para los 269 protocolos GPS |
| **Servidor HTTP / WebSocket** | Eclipse Jetty (EE10) | `12.1.15` | Servidor HTTP, Servlets, sesiones, proxy OsmAnd y WebSockets |
| **Framework API REST** | Eclipse Jersey (JAX-RS) | `4.0.3` | Endpoints `/api/*`, filtros de seguridad, serialización JSON |
| **JSON / YAML** | Jackson (`databind`, `blackbird`, `yaml`) | Jersey BOM | Serialización JSON de modelos, `AttributeMap` y lectura de `openapi.yaml` |
| **Agentes IA (MCP)** | Model Context Protocol SDK | `2.2.0` | Servidor MCP Streamable HTTP en `/api/mcp` |
| **Pool BD & Migraciones** | HikariCP + Liquibase | `7.1.0` / `5.0.4` | Pool JDBC de alto rendimiento y versionado SQL en `schema/` |
| **Drivers JDBC** | H2, MySQL, MariaDB, PostgreSQL, MSSQL | Varios | Soporte multi-motor out-of-the-box |
| **Geoespacial** | Spatial4j + JTS Core + OpenLocationCode | `0.8` / `1.20.0` | Geocercas (polígonos, círculos, polilíneas) y PlusCodes |
| **Expresiones Dinámicas** | Apache Commons JEXL3 | `3.7.1` | Evaluación de **Atributos Computados** |
| **Reportes y Plantillas** | JXLS (Apache POI) + Apache Velocity | `2.14.0` / `2.4.1` | Exportación Excel (`.xlsx`) en `templates/export/` y plantillas de notificaciones |
| **Calendarios** | iCal4j | `4.5.0` | Reglas de horario (`.ics`) para geocercas, notificaciones y reportes |
| **Seguridad / Auth** | Nimbus OAuth2/OIDC + GoogleAuth + Bucket4j | `11.39` / `1.5.0` / `8.17.0` | SSO OpenID Connect, 2FA TOTP y rate limiting de reportes |
| **Mensajería / Brokers** | Kafka, HiveMQ MQTT, RabbitMQ AMQP, Jedis Redis, AWS SNS, Firebase | Varios | Forwarding de posiciones/eventos, broadcast multi-nodo, SMS y Push |
| **Testing** | JUnit Jupiter + Mockito | `6.1.3` / `5.25.0` | Pruebas unitarias de protocolos (`ProtocolTest`), handlers y reportes |

---

## 4. Estructura de Directorios del Repositorio

```text
traccar-lab2.1/
├── .editorconfig                # Reglas de formato de código (4 espacios, UTF-8)
├── .gitmodules                  # Submódulo git hacia traccar-web (frontend React)
├── AGENTS.md                    # Reglas obligatorias para agentes IA (estilo de unit tests)
├── build.gradle                 # Configuración Gradle, dependencias y empaquetado en target/
├── debug.xml                    # Configuración por defecto en desarrollo (H2 local, consola, MCP activo)
├── openapi.yaml                 # Especificación OpenAPI 3.1.0 completa (5,000+ líneas)
├── docker/                      # Dockerfiles (Alpine, Debian, Ubuntu) y Docker Compose (MySQL, TimescaleDB)
├── gradle/
│   └── checkstyle.xml           # Reglas estrictas de Checkstyle ejecutadas en build
├── schema/                      # Changelogs XML de Liquibase (4.0-clean hasta 6.18.0)
│   └── changelog-master.xml     # Punto de entrada de migraciones de esquema SQL
├── setup/                       # Scripts de empaquetado, systemd (traccar.service), InnoSetup y traccar.xml base
├── templates/                   # Plantillas Velocity (.vm) para notificaciones (cortas/completas) y Excel (.xlsx)
├── tools/                       # Scripts Python/Shell de utilidad (pruebas de integración, generación, config-doc)
├── traccar-web/                 # Submódulo del frontend web (vacío si no se inicializa el submódulo)
└── src/
    ├── main/
    │   ├── proto/               # Definiciones Protobuf para protocolos binarios que usan protobuf
    │   └── java/org/traccar/
    │       ├── Main.java                # Entrypoint de la aplicación
    │       ├── MainModule.java          # Módulo Guice principal (proveedores de servicios)
    │       ├── ServerManager.java       # Gestor de conectores TCP/UDP/HTTP de los 269 protocolos
    │       ├── ProcessingHandler.java   # Orquestador del pipeline de posiciones y eventos
    │       ├── BasePipelineFactory.java # Construcción del pipeline Netty por canal
    │       ├── BaseProtocol*.java       # Clases base de protocolos, decoders, encoders y pollers
    │       ├── api/                     # API REST (Jersey), WebSocket, filtros CORS/RateLimit, seguridad y tokens
    │       │   ├── resource/            # 27 controladores REST (@Path)
    │       │   ├── security/            # LoginService, PermissionsService, SecurityRequestFilter, OIDC
    │       │   └── signature/           # CryptoManager (ECDSA/JWK en BD) y TokenManager
    │       ├── broadcast/               # Sincronización horizontal entre instancias (Multicast, Redis)
    │       ├── command/                 # Envío de comandos (GPRS/SMS vía Traccar, Firebase, FindHub)
    │       ├── config/                  # Config, Keys.java (todas las propiedades) y ProtocolConfig
    │       ├── database/                # Managers de dominio (Notification, Commands, Media, Buffering, LDAP, OIDC)
    │       ├── forward/                 # Reenvío de posiciones, eventos y red cruda (JSON, Kafka, MQTT, AMQP, Redis, Wialon)
    │       ├── geocoder/                # 24 proveedores de geocodificación inversa (Nominatim, Google, Mapbox, PlusCodes...)
    │       ├── geofence/                # Geometrías de geocercas (Circle, Polygon, Polyline - WKT)
    │       ├── geolocation/             # Triangulación por antenas celulares/WiFi (Google, OpenCellID, Unwired)
    │       ├── handler/                 # 19 PositionHandlers, 12 EventHandlers y 7 NetworkHandlers
    │       ├── helper/                  # Utilidades (unidades, checksums, bit buffers, hashing, auditoría LogAction)
    │       ├── mail/                    # Envío SMTP (Jakarta Mail) y LogMailManager (debug)
    │       ├── mapmatcher/              # Ajuste de rutas a calles (Snap-to-road)
    │       ├── media/                   # Gestor de streaming de video HLS (VideoStreamManager)
    │       ├── model/                   # 42 modelos de dominio y DTOs (@StorageName("tc_*"))
    │       ├── notification/            # Formateo de plantillas Velocity y gestión de notificaciones
    │       ├── notificators/            # 9 canales de salida (Web, Mail, SMS, Firebase, Telegram, WhatsApp, Pushover...)
    │       ├── protocol/                # 269 implementaciones de protocolos GPS (Decoders, Encoders, FrameDecoders)
    │       ├── reports/                 # Generadores de reportes JSON, Excel (.xlsx), CSV, KML y GPX
    │       ├── schedule/                # Tareas periódicas en segundo plano (reportes agendados, inactividad, salud...)
    │       ├── session/                 # Sesiones activas de dispositivos, ConnectionManager, CacheGraph y estados Motion/Overspeed
    │       ├── sms/                     # Clientes SMS (HTTP genérico y AWS SNS)
    │       ├── speedlimit/              # Consulta de límites de velocidad en vías (Overpass OSM)
    │       ├── storage/                 # Abstracción SQL propia (DatabaseStorage, MemoryStorage, QueryBuilder)
    │       └── web/                     # Servidor Jetty (WebServer), Servlets, filtros de override y servidor MCP
    └── test/java/org/traccar/           # Suite completa de tests unitarios (JUnit 5)
```

---

## 5. Ciclo de Vida y Arranque de la Aplicación

Cuando se ejecuta `org.traccar.Main#main`:

1. **Resolución del archivo de configuración:**
   - Si no se pasan argumentos, usa `./debug.xml` por defecto.
   - En producción se pasa la ruta del XML (ej. `java -jar tracker-server.jar conf/traccar.xml`).
   - En Windows soporta instalación como servicio (`--install`, `--uninstall`, `--service`).
2. **Inicialización del Inyector Google Guice (`Main.run`):**
   - `MainModule`: Registra `Config` (eager singleton), `ObjectMapper`, `Storage` (`DatabaseStorage` o `MemoryStorage`), `Geocoder`, `GeolocationProvider`, `MailManager`, `SmsManager`, `PositionForwarder`, `EventForwarder`, `BroadcastService`, `VelocityEngine`, etc.
   - `DatabaseModule`: Configura `HikariDataSource` y ejecuta automáticamente las migraciones de **Liquibase** (`schema/changelog-master.xml`).
   - `WebModule`: Configura `GuiceFilter` para `/api/socket` (`AsyncSocketServlet`), `/.well-known/*` (`WellKnownServlet`) y `OverrideTextFilter`.
3. **Arranque secuencial de los 4 `LifecycleObject` principales:**
   1. `ScheduleManager.start()` — Inicia el `ScheduledExecutorService` con 9 tareas periódicas (expiraciones, reportes programados, keepalive WebSocket, chequeo de inactividad, etc.).
   2. `ServerManager.start()` — Sincroniza la tabla `tc_protocols` con los 269 protocolos de `ProtocolConfig` y levanta los sockets TCP/UDP Netty habilitados (`5001`–`5269`).
   3. `WebServer.start()` — Levanta Eclipse Jetty en `web.port` (por defecto `8082`), montando `/api/*`, `/api/socket`, `/api/mcp`, `/api/media/*`, `/console/*` y la app estática.
   4. `BroadcastService.start()` — Si está configurado en clúster (`multicast` o `redis`), comienza a escuchar invalidaciones de caché y actualizaciones en tiempo real de otros nodos.
4. **Shutdown Hook:** Al recibir `SIGTERM`/`SIGINT`, detiene ordenadamente los 4 servicios y cierra el `ExecutorService`.

---

## 6. Cómo Compilar, Ejecutar y Probar

### Requisitos Previos
- **JDK 21** instalado y configurado en `JAVA_HOME`.
- No requiere instalar Gradle globalmente (usa `./gradlew` o `.\gradlew.bat`).

### Comandos Principales (Windows PowerShell / Linux)

```powershell
# Compilar y generar JAR + dependencias en ./target/
.\gradlew.bat assemble

# Ejecutar pruebas unitarias + validación de estilo Checkstyle
.\gradlew.bat check

# Ejecutar únicamente los tests unitarios
.\gradlew.bat test

# Ejecutar un test específico (ej. un protocolo concreto)
.\gradlew.bat test --tests "org.traccar.protocol.TeltonikaProtocolDecoderTest"

# Iniciar el servidor localmente usando debug.xml (Base de datos H2 en ./target/database, puerto 8082)
java -jar target/tracker-server.jar debug.xml
```

> **Nota sobre `traccar-web` al ejecutar con `debug.xml`:**
> En `debug.xml`, la propiedad `web.path` apunta a `./traccar-web/simple` (o al build de `traccar-web`). Si la carpeta `traccar-web` está vacía porque el submódulo no se ha clonado, asegúrate de que el directorio configurado en `web.path` exista (o clona `https://github.com/traccar/traccar-web` dentro de `traccar-web`), ya que `WebServer#initWebApp` resuelve la ruta real (`Paths.get(web.path).toRealPath()`) al arrancar.

### Despliegue Rápido con Docker Compose
En `docker/compose/` existen dos configuraciones listas para producción:
- `docker/compose/traccar-mysql.yaml` (Traccar + MySQL)
- `docker/compose/traccar-timescaledb.yaml` (Traccar + PostgreSQL/TimescaleDB optimizado para series temporales GPS)
