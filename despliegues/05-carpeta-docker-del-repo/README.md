# 05 — Guía Completa de la Carpeta `docker/` Original del Repositorio

En la raíz de este proyecto ya viene incluida una carpeta oficial llamada **`docker/`** (ubicada exactamente en la ruta `./docker/` del repositorio).

Esta guía te explica **qué es cada archivo que hay dentro de `./docker/`**, **para qué sirve cada uno**, **cómo usarlos paso a paso** y **qué precauciones debes tener** según estés en Linux, Windows o Dokploy.

---

## 1. ¿Qué hay exactamente dentro de la carpeta `./docker/`?

Si abres la carpeta [`../../docker/`](../../docker/), encontrarás exactamente **5 archivos** divididos en dos grupos:

```text
traccar-lab2.1/
└── docker/
    ├── Dockerfile.alpine                 # Receta para crear imagen Docker sobre Alpine Linux (muy ligera)
    ├── Dockerfile.debian                 # Receta para crear imagen Docker sobre Debian Slim
    ├── Dockerfile.ubuntu                 # Receta para crear imagen Docker sobre Ubuntu
    └── compose/
        ├── traccar-mysql.yaml            # Stack oficial listo: Traccar + MySQL + Autoheal
        └── traccar-timescaledb.yaml      # Stack oficial listo: Traccar + TimescaleDB (PostgreSQL) + Autoheal
```

> **Diferencia clave entre las dos partes de `./docker/`:**
> - La subcarpeta **`docker/compose/`** es para **ejecutar y desplegar** Traccar inmediatamente (descargando la imagen oficial ya compilada `traccar/traccar:latest` + una base de datos).
> - Los tres archivos **`docker/Dockerfile.*`** son las recetas que usa el equipo de Traccar (en GitHub Actions) para **empaquetar la imagen oficial** a partir de un archivo `.zip` compilado previamente.

---

## 2. Cómo Funcionan y Cómo Usar los Archivos de `docker/compose/`

Dentro de `docker/compose/` tienes dos opciones listas de producción creadas por los autores de Traccar:

### 2.1. Archivo 1: `docker/compose/traccar-mysql.yaml` (Traccar + MySQL)
Ruta en el repo: `docker/compose/traccar-mysql.yaml`

**¿Qué levanta este archivo por dentro?** Levanta **3 contenedores**:
1. **`database` (`mysql:lts`):**
   - Crea automáticamente una base de datos llamada `traccar`, con usuario `traccar` y contraseña `traccar` (y genera una clave aleatoria para `root`).
   - Guarda los datos de MySQL en la carpeta `/opt/traccar/data` del servidor anfitrión.
2. **`traccar` (`traccar/traccar:latest`):**
   - Activa `CONFIG_USE_ENVIRONMENT_VARIABLES: "true"`.
   - Se conecta al contenedor `database` usando `DATABASE_DRIVER: com.mysql.cj.jdbc.Driver` y una `DATABASE_URL` optimizada para MySQL (`rewriteBatchedStatements=true`, `serverTimezone=UTC`, `utf8`, etc.).
   - Publica el puerto web **`8082:8082`** y **todo el rango de puertos GPS `5000-5500:5000-5500`**.
   - Guarda los logs en `/opt/traccar/logs`.
   - Incluye un **`healthcheck`** que cada 2 minutos consulta `http://localhost:8082/api/health` para comprobar que Traccar no se haya colgado.
3. **`autoheal` (`willfarrell/autoheal:latest`):**
   - Es un contenedor "vigilante". Escucha a Docker (`/var/run/docker.sock`) y, si el `healthcheck` de Traccar falla 3 veces seguidas (por ejemplo, si se quedó sin memoria o se bloqueó), **reinicia el contenedor de Traccar automáticamente**.

---

### 2.2. Archivo 2: `docker/compose/traccar-timescaledb.yaml` (Traccar + TimescaleDB / PostgreSQL)
Ruta en el repo: `docker/compose/traccar-timescaledb.yaml`

**¿Qué tiene de especial respecto al de MySQL?**
- En vez de MySQL o un PostgreSQL común, usa **`timescale/timescaledb:latest-pg18`** (PostgreSQL 18 con el motor **TimescaleDB**).
- **¿Cuándo conviene este?** TimescaleDB está especializado en **series de tiempo** (millones de coordenadas GPS ordenadas por fecha/hora). Para flotas medianas o grandes con muchos vehículos guardando historial durante meses, es **mucho más rápido** que MySQL.
- Se conecta con:
  - `DATABASE_DRIVER: org.postgresql.Driver`
  - `DATABASE_URL: jdbc:postgresql://database:5432/traccar`
  - `DATABASE_USER: traccar` y `DATABASE_PASSWORD: traccar`.

---

### 2.3. Paso a Paso: Cómo Ejecutar `docker/compose/traccar-mysql.yaml` o `traccar-timescaledb.yaml`

#### A) En un Servidor Linux / Debian (Para lo que fueron diseñados originalmente)
Estos dos archivos están pensados nativamente para Linux porque usan rutas de Linux (`/opt/traccar/data` y `/opt/traccar/logs`). Para usarlos:

1. Entra a la raíz del repositorio en tu servidor Linux y crea las carpetas donde se guardarán los datos:
   ```bash
   sudo mkdir -p /opt/traccar/data /opt/traccar/logs
   ```
2. **¡MUY IMPORTANTE ANTES DE ARRANCAR EN PRODUCCIÓN! Cambia la contraseña `traccar`:**
   Abre el archivo (por ejemplo `docker/compose/traccar-timescaledb.yaml`) y cambia la contraseña por defecto (`traccar`) en **ambos** lugares para que coincidan:
   - En `database` ➔ `POSTGRES_PASSWORD: TuClaveSegura_2026` (o `MYSQL_PASSWORD` si usas el de MySQL).
   - En `traccar` ➔ `DATABASE_PASSWORD: TuClaveSegura_2026`.
3. **(Recomendado) Acota el rango de puertos `5000-5500`:**
   La línea `- "5000-5500:5000-5500"` le pide a Docker abrir **501 puertos TCP de golpe**. En servidores VPS con poca RAM (1 GB o 2 GB), Docker crea 501 procesos `docker-proxy` y puede tardar varios minutos en levantar o agotar la RAM. Si solo usas ciertos GPS (ej. `5023`, `5027`, `5055`), reemplaza `"5000-5500:5000-5500"` únicamente por esos puertos.
4. Levántalo con Docker Compose:
   ```bash
   # Si elegiste TimescaleDB (PostgreSQL):
   docker compose -f docker/compose/traccar-timescaledb.yaml up -d

   # O si elegiste MySQL:
   docker compose -f docker/compose/traccar-mysql.yaml up -d
   ```
5. Mira los logs hasta que termine de crear las tablas:
   ```bash
   docker compose -f docker/compose/traccar-timescaledb.yaml logs -f traccar
   ```
6. Entra a `http://IP_DE_TU_SERVIDOR:8082` y registra tu primer usuario Administrador.

#### B) ¿Puedo ejecutar esos YAML de `docker/compose/` en Windows o en Dokploy?
Sí, **pero debes cambiar 3 detalles** antes de usarlos en Windows o Dokploy:
1. **Cambiar `"5000-5500:5000-5500"`** por solo los puertos GPS que uses (en Windows Docker Desktop abrir 501 puertos congela WSL2 varios minutos).
2. **Cambiar las rutas fijas `/opt/traccar/data` y `/opt/traccar/logs`** por volúmenes nombrados de Docker (ej. `traccar_data:/var/lib/postgresql/data`), especialmente en Windows donde `/opt/traccar` no existe en `C:\`.
3. **En Dokploy:** Quitar el contenedor `autoheal` (no hace falta montar `/var/run/docker.sock` por seguridad, Docker y Dokploy ya gestionan reinicios) y agregar la red `dokploy-network` al servicio `traccar` para que Traefik pueda conectarle el dominio HTTPS al puerto `8082`.
   *(Justamente por eso te dejamos las versiones ya adaptadas listas para copiar en [`01-local-windows-docker/`](../01-local-windows-docker/docker-compose.local.yml) y [`03-dokploy/`](../03-dokploy/docker-compose.dokploy.yml)).*

---

## 3. Cómo Funcionan y Cómo Usar los 3 `Dockerfile` de `./docker/`

En `./docker/` verás tres archivos casi idénticos de 15 líneas:
- `docker/Dockerfile.alpine`
- `docker/Dockerfile.debian`
- `docker/Dockerfile.ubuntu`

### 3.1. ¿Cuál es la diferencia entre los tres?

| Archivo | Sistema Base | ¿Cuándo se usa cada uno? |
|---|---|---|
| **`docker/Dockerfile.alpine`** | `alpine` + `eclipse-temurin:25-alpine` | **Es la imagen `:latest` oficial por defecto.** Pesa muy poco (~80 MB) porque usa Alpine Linux (`musl`). Ideal para el 99% de los casos. |
| **`docker/Dockerfile.debian`** | `debian:stable-slim` + `eclipse-temurin:25` | Usa librería C estándar (`glibc`) sobre Debian. Muy útil si instalas herramientas extra de diagnóstico dentro del contenedor o conectores corporativos que requieren `glibc`. |
| **`docker/Dockerfile.ubuntu`** | `ubuntu:latest` + `eclipse-temurin:25` | Igual que Debian pero sobre Ubuntu para entornos empresariales que estandarizan todos sus contenedores en Ubuntu. |

### 3.2. ¿Qué hacen sus 15 líneas por dentro? (Explicado fácil)

Si miras dentro de `docker/Dockerfile.alpine`:
```dockerfile
FROM alpine AS package
ARG VERSION
COPY traccar-other-$VERSION.zip /tmp/traccar.zip
RUN unzip -qo /tmp/traccar.zip -d /traccar
...
```
1. **Etapa 1 (`package`):** Espera recibir un argumento `VERSION` (ej. `6.18.1`) y busca **dentro de la carpeta `docker/`** un archivo llamado **`traccar-other-6.18.1.zip`** para descomprimirlo en `/traccar`.
2. **Etapa 2 (`jdk`):** Toma Java (Eclipse Temurin) y usa la herramienta `jlink` para recortar Java y fabricar un mini-Java (`jre`) súper liviano que solo trae los 5 módulos que Traccar necesita.
3. **Etapa 3 (Imagen final):** Copia Traccar descomprimido a `/opt/traccar`, copia el mini-Java a `/opt/traccar/jre` y configura el arranque automático:
   `/opt/traccar/jre/bin/java -XX:+ExitOnOutOfMemoryError -jar tracker-server.jar conf/traccar.xml`.

> **¿Por qué falla si haces `docker build -f docker/Dockerfile.alpine .` sin preparar nada antes?**
> Porque en el repositorio recién clonado **no existe el archivo `traccar-other-$VERSION.zip`** dentro de `docker/`. Ese `.zip` lo fabrica GitHub Actions en [`.github/workflows/release.yml`](../../.github/workflows/release.yml) juntando el backend compilado + el frontend `traccar-web` compilado.

---

### 3.3. Paso a Paso: Cómo Construir una Imagen Usando `docker/Dockerfile.alpine` (o `.debian` / `.ubuntu`)

Tienes **dos formas** de usar estos Dockerfiles oficiales si quieres construir la imagen con ellos:

#### Forma 1: Usando un `.zip` oficial de Traccar Releases (Rápido)
Si quieres armar tu propia imagen `debian` o `alpine` a partir de un release oficial:

1. Descarga el paquete `traccar-other-<VERSION>.zip` desde los Releases oficiales de Traccar y guárdalo **dentro de la carpeta `docker/`**:
   ```bash
   # Ejemplo descargando la versión 6.12.0 o la versión actual disponible en GitHub Releases:
   curl -L https://github.com/traccar/traccar/releases/download/v6.6/traccar-other-6.6.zip -o docker/traccar-other-6.6.zip
   ```
2. Ejecuta `docker build` pasándole `--build-arg VERSION=6.6` y usando **`docker` como carpeta de contexto**:
   ```bash
   # Para construir con Alpine:
   docker build --build-arg VERSION=6.6 -f docker/Dockerfile.alpine -t mi-traccar:alpine docker

   # O para construir con Debian:
   docker build --build-arg VERSION=6.6 -f docker/Dockerfile.debian -t mi-traccar:debian docker
   ```
3. Borra el `.zip` temporal cuando termine:
   ```bash
   rm docker/traccar-other-6.6.zip
   ```

#### Forma 2: Armar `traccar-other-custom.zip` con TU propio código modificado y usar `docker/Dockerfile.debian`
Si modificaste código Java en este repositorio y quieres usar específicamente `docker/Dockerfile.debian` o `docker/Dockerfile.alpine` (imitando exactamente lo que hace `.github/workflows/release.yml`):

1. **Compila tu backend Java:**
   ```bash
   ./gradlew assemble
   ```
2. **Arma la carpeta `out/` y comprímela como `docker/traccar-other-custom.zip`:**
   *(En Linux / WSL2 / Git Bash)*:
   ```bash
   mkdir -p out/{conf,lib,schema,templates,data,logs,web}
   cp target/tracker-server.jar out/
   cp target/lib/* out/lib/
   cp schema/* out/schema/
   cp -r templates/* out/templates/
   cp setup/traccar.xml out/conf/
   # (Si tienes el build del frontend traccar-web, cópialo a out/web/)

   (cd out && zip -q -r ../docker/traccar-other-custom.zip .)
   rm -rf out
   ```
3. **Construye la imagen con cualquiera de los 3 Dockerfiles de `docker/`:**
   ```bash
   docker build --build-arg VERSION=custom -f docker/Dockerfile.debian -t mi-traccar:custom docker
   ```

> **Consejo práctico:** Si estás en **Dokploy** o en **Windows** y no quieres tener que armar ese `.zip` a mano cada vez que cambias una línea de código, usa directamente [`../01-local-windows-docker/Dockerfile.desde-codigo`](../01-local-windows-docker/Dockerfile.desde-codigo), que automatiza todos esos pasos (Gradle + Frontend + `jlink` + Debian) dentro de un solo `Dockerfile` sin pasos manuales.
