# 04 — Diferencias Clave entre Local (Windows con Docker) y Dokploy (Producción)

Cuando estás aprendiendo, es muy común preguntarse: *"Si ya me funcionó en mi Windows con Docker, ¿por qué en Dokploy no puedo poner simplemente los mismos datos?"*.

Esta guía te explica de forma sencilla y visual **qué cambia exactamente entre tu computadora Windows y un servidor con Dokploy**, poniendo especial atención a **la conexión a la Base de Datos**, **los puertos de los GPS** y **el acceso web con HTTPS**.

---

## 1. Comparación Visual de Cómo Viajan los Datos

### En Local (Tu PC Windows con Docker Desktop)
Todo ocurre dentro de tu propia casa/oficina. No hay proxy intermedio ni certificados HTTPS:

```text
Tu Navegador en Windows
   │
   ▼  http://localhost:8082 (Sin cifrar HTTP + ws://)
┌──────────────────────────────────────────────────────────┐
│ Docker Desktop (Máquina Virtual WSL2 en tu Windows)      │
│                                                          │
│  ┌────────────────────┐        ┌──────────────────────┐  │
│  │ Contenedor Traccar │───────►│ Contenedor Postgres  │  │
│  │ (Puerto 8082,      │ Host:  │ (Puerto 5432 abierto │  │
│  │  5055, 5027...)    │database│  a tu Windows local) │  │
│  └────────────────────┘        └──────────────────────┘  │
└──────────────────────────────────────────────────────────┘
   ▲
   │ Solo entran pruebas locales o celulares en tu MISMO WiFi
   │ (Un GPS real en la calle con chip SIM NO puede llegar a tu PC)
```

---

### En Producción con Dokploy (VPS en la Nube)
Tu servidor está expuesto a todo Internet con una **IP Pública Fija**, protegido por **Traefik** (que maneja HTTPS) y una red interna llamada **`dokploy-network`**:

```text
Usuarios en cualquier lugar                   Rastreadores GPS reales en la calle (SIM 4G)
   │                                             │
   ▼ https://gps.tudominio.com (:443 + wss://)   │ TCP/UDP directo a IP_PUBLICA:5027 / 5023...
┌─────────────────────────────────┐              │ (NO pasan por Traefik ni usan HTTPS)
│ Traefik (Proxy de Dokploy)      │              │
│ Descifra SSL Let's Encrypt      │              │
└────────────────┬────────────────┘              │
                 │ Red: dokploy-network (:8082)  │ Puertos publicados en Host + Firewall VPS
                 ▼                               ▼
              ┌─────────────────────────────────────┐        ┌──────────────────────────┐
              │ Contenedor Traccar                  │───────►│ Servicio DB de Dokploy   │
              │ (8082 NO es público, solo interno;  │ Host:  │ (Puerto 5432 CERRADO     │
              │  5027, 5023, 5055 SÍ son públicos)  │Internal│  a Internet por seguridad)│
              └─────────────────────────────────────┘  Host  └──────────────────────────┘
```

---

## 2. Tabla Comparativa Directa (Punto por Punto)

| Aspecto | En Local (Windows + Docker Desktop) | En Dokploy (VPS Linux en Producción) |
|---|---|---|
| **URL del Panel Web** | `http://localhost:8082` | `https://gps.tudominio.com` (sin `:8082` en la URL) |
| **Puerto `8082` de Traccar** | Se publica en `ports: ["8082:8082"]` para abrirlo en tu navegador. | **No** se abre al exterior. En la pestaña **Domains** de Dokploy le dices a Traefik que envíe el tráfico HTTPS (`443`) al puerto interno `8082`. |
| **Certificado SSL (Candado)** | No tiene (`http://`). | Automático y gratis con **Let's Encrypt** desde Dokploy (`https://`). |
| **WebSockets (`/api/socket`)** | Conexión sin cifrar: `ws://localhost:8082/api/socket`. | Conexión segura cifrada: `wss://gps.tudominio.com/api/socket` (Traefik hace el upgrade automáticamente). |
| **Host de la Base de Datos (`DATABASE_URL`)** | • `database` (si la BD está en el mismo `docker-compose.local.yml`)<br>• `host.docker.internal` (si instalaste Postgres/MySQL directo en Windows) | • `<INTERNAL_HOST>` generado por Dokploy (ej. `proyecto-traccar-db-x9k2m1`) si creaste la BD en el menú *Databases* de Dokploy.<br>• `database` si usaste un servicio *Compose* todo-en-uno. |
| **Acceso externo a la BD (DBeaver / pgAdmin)** | Dejamos abierto `"5432:5432"` a `localhost` porque solo tú estás en tu PC. | **Cerrado por defecto** (muy seguro). Si necesitas entrar desde DBeaver en tu casa, usas un túnel SSH al VPS o activas temporalmente *External Port* en Dokploy con contraseña muy fuerte. |
| **¿Pueden conectar GPS físicos reales con chip SIM celular?** | **NO** (tu router de casa/ISP bloquea conexiones entrantes desde Internet / CGNAT, salvo que uses túneles TCP especiales). | **SÍ, 24/7.** El VPS tiene IP pública fija en Internet; cualquier GPS del mundo llega apuntando a `IP_DEL_VPS:PUERTO`. |
| **Firewall** | Firewall de Windows Defender (en tu red WiFi privada). | **Doble Firewall:** 1) `ufw` dentro de Linux + 2) Security Group / Firewall del proveedor cloud (AWS, Hetzner, DigitalOcean, etc.) + mapeo en `Ports` de Dokploy. |
| **Dónde viven los archivos (Volúmenes)** | Dentro del disco virtual de Docker Desktop en WSL2 (`traccar_pg_data`). | En el disco SSD del servidor Linux (`/var/lib/docker/volumes/...`), gestionados en la pestaña **Volumes / Mounts** de Dokploy. |
| **Cómo se actualiza tu código** | Ejecutas `docker compose up -d --build` manualmente en PowerShell. | Haces `git push` a GitHub y Dokploy descarga, compila y redespliega solo (Webhook CI/CD). |
| **Registro de nuevos usuarios** | Se deja abierto para crear usuarios de prueba rápido. | Creas el primer usuario (que queda como **Admin**) y enseguida **desactivas el Registro público** en *Ajustes ➔ Servidor*. |

---

## 3. Explicación a Fondo: La Diferencia al Conectar la Base de Datos

Este es el punto donde el 90% de las personas nuevas se confunden. Recuerda esta regla simple:

> **Regla de Oro en Docker:** Dentro de un contenedor Docker, la palabra **`localhost` NUNCA apunta a tu PC ni a otros contenedores**; apunta al propio contenedor de Traccar (donde no hay ninguna base de datos instalada).

Por eso la URL `DATABASE_URL` cambia según dónde esté la base de datos:

1. **En Local Windows — BD dentro del mismo `docker-compose.local.yml`:**
   ```text
   jdbc:postgresql://database:5432/traccar
   ```
   *(Porque el servicio de Postgres en el YAML se llama `database`).*

2. **En Local Windows — BD instalada como programa normal en tu Windows (fuera de Docker):**
   ```text
   jdbc:postgresql://host.docker.internal:5432/traccar
   ```
   *(`host.docker.internal` es un puente especial de Docker Desktop en Windows para salir hacia tu Windows).*

3. **En Dokploy — BD creada como servicio independiente en el panel `Databases` de Dokploy:**
   ```text
   jdbc:postgresql://plataforma-gps-traccar-db-abc123:5432/traccar
   ```
   *(Usas el **Internal Host** que te muestra Dokploy. Ambos contenedores se ven porque Dokploy los conecta automáticamente a la red `dokploy-network`).*

4. **En Linux Debian Nativo (SIN Docker):**
   ```text
   jdbc:postgresql://localhost:5432/traccar
   ```
   *(Único caso donde SÍ es `localhost`, porque tanto Java como PostgreSQL corren sueltos directamente sobre el mismo sistema operativo Linux).*

---

## 4. Checklist Rápido: Pasar de Local Windows a Dokploy sin Fallar

Cuando termines de programar o probar en tu Windows y vayas a subir a Dokploy, revisa estos **6 puntos**:

1. **Sube tus cambios a GitHub** (incluyendo `despliegues/01-local-windows-docker/Dockerfile.desde-codigo` si vas a compilar tu propio código).
2. **Crea primero la Base de Datos en Dokploy**, iníciala y copia su **Internal Host** y su contraseña fuerte.
3. **Configura las Variables de Entorno en Dokploy** (`CONFIG_USE_ENVIRONMENT_VARIABLES=true`, `DATABASE_DRIVER`, `DATABASE_URL` con el Internal Host, `DATABASE_USER`, `DATABASE_PASSWORD` y `WEB_URL=https://tu-dominio.com`).
4. **Configura el Dominio en Dokploy** apuntando al **Container Port `8082`** con HTTPS Let's Encrypt activado.
5. **Monta los Volúmenes** `/opt/traccar/media` y `/opt/traccar/logs` en Dokploy para que ningún redespliegue borre imágenes ni registros.
6. **Publica solo los puertos TCP/UDP de tus GPS** en `Advanced -> Ports` de Dokploy y ábrelos en el firewall del VPS.
