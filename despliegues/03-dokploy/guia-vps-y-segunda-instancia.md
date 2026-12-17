# Guía del Servidor VPS (Dokploy) y Cómo Montar una Segunda Plataforma GPS Independiente

> **🖥️ Asistente Web Interactivo incluido:**
> Abre en tu navegador el archivo **[`./asistente-web/index.html`](./asistente-web/index.html)** (solo hazle doble clic en tu explorador de archivos). Allí puedes escoger el número de instancia (#2, #3...), marcas de GPS, IP o Dominio HTTPS, pegar tu `Internal Host` de la BD y te irá **guiando paso a paso y generando automáticamente tu `docker-compose.yml`, tus variables `Environment`, comandos SSH y la ficha de puertos para tus GPS** sin errores ni cruces de puertos.

Este documento resume:
1. **Cómo quedó montada tu Plataforma GPS #1** en el VPS Contabo (`161.97.138.93`) con Dokploy.
2. **Cómo agregarle dominio con HTTPS** cuando lo tengas listo.
3. **Cómo montar manualmente una segunda (o tercera) Plataforma GPS independiente** en el mismo VPS, con **bases de datos separadas**, **el programa por aparte**, usando el **mismo repositorio**, y **sin que se crucen los puertos ni los datos**.

---

## Parte 1: Cómo Quedó Tu Plataforma GPS #1

### 1.1 Accesos actuales
- **Panel Web Traccar #1:** `http://161.97.138.93:8082`
  - Al entrar por primera vez, haz clic en **Registrarse** para crear tu cuenta administradora.
- **Panel de Dokploy:** `http://161.97.138.93:3000`
  - Proyecto: **`Plataforma GPS`**
  - Servicio Compose: **`traccar-gps`**

### 1.2 Qué está corriendo en el servidor
- **Contenedor Traccar:** `traccar-gps-crrner-traccar-1`
  - Compilado desde tu repositorio `https://github.com/joseph19993d/traccar-lab2.1.git` (rama `master`, Java 21 + Gradle + `traccar-web`).
  - *Nota técnica del VPS:* al compilar desde GitHub directamente con BuildKit, el submódulo relativo `traccar-web` fallaba porque apunta a `joseph19993d/traccar-web.git` (que no existe). En Dokploy se resolvió usando `dockerfile_inline` que clona tu repo sin submódulos y descarga `traccar/traccar-web` oficial, manteniendo exactamente las 4 etapas de [`Dockerfile.desde-codigo`](../01-local-windows-docker/Dockerfile.desde-codigo).
- **Contenedor Base de Datos:** `traccar-gps-crrner-database-1`
  - **PostgreSQL 17 (`postgres:17-alpine`)** aislado en red interna. Su contraseña generada automáticamente está guardada en la pestaña **Environment** de `traccar-gps` en Dokploy.
- **Puertos GPS abiertos actualmente (Instancia #1):**
  - Web temporal por IP: `8082`
  - GPS TCP/UDP: `5001`, `5002`, `5004`, `5011`, `5013`, `5020`, `5023`, `5027`, `5055`, `5093`, `5130`, `5263`.

### 1.3 Cómo pasar la Plataforma #1 de IP a Dominio con HTTPS
1. En tu proveedor de DNS (Cloudflare, Namecheap, GoDaddy, etc.), crea un registro **A**:
   - **Host/Nombre:** `gps` (o el subdominio que quieras, ej. `gps1.tudominio.com`)
   - **Valor / IPv4:** `161.97.138.93`
   - *(Si usas Cloudflare, deja la nube en **gris / DNS only** si quieres que también funcione para apuntar GPS al dominio).*
2. Entra a Dokploy → **Plataforma GPS** → **`traccar-gps`** → pestaña **Domains** → **Add Domain**:
   - **Service Name:** `traccar`
   - **Host:** `gps1.tudominio.com`
   - **Container Port:** `8082`
   - **HTTPS:** Activado (`Let's Encrypt`)
3. En la pestaña **Environment**, cambia:
   ```env
   PUBLIC_WEB_URL=https://gps1.tudominio.com
   ```
4. *(Opcional recomendado)* En el Compose, borra la línea `- "8082:8082"` para que nadie entre sin HTTPS, guarda y pulsa **Deploy**.

> **Recordatorio de seguridad:** Cambia las contraseñas de `root` (SSH) y de Dokploy que compartiste en la foto en cuanto puedas.

---

## Parte 2: Cómo Montar una Segunda Plataforma GPS Independiente (BD Aparte + Programa Aparte)

Tu VPS tiene **6 vCPUs, 11 GB de RAM (~6–7 GB libres) y 161 GB de disco libres**, así que soporta sin problema 2 o 3 plataformas GPS completas e independientes.

### 2.1 La arquitectura más limpia y simple en Dokploy
En lugar de meter todo en un solo archivo, en Dokploy lo separas en **2 servicios independientes** dentro de un nuevo proyecto (por ejemplo, **`Plataforma GPS 2`** o el nombre de tu cliente):

```text
Proyecto: "Plataforma GPS 2" (en Dokploy)
├── 1. Servicio Database (PostgreSQL) ──► "traccar-db-2"
│      • Base de datos 100% aparte (backups, reinicios y datos independientes)
│      • Invisible desde Internet (solo habla por dokploy-network)
│
└── 2. Servicio Compose (Traccar) ──────► "traccar-gps-2"
       • Se conecta a "traccar-db-2" usando su Internal Host
       • Usa el mismo repositorio (traccar-lab2.1) o la imagen oficial
       • Escucha en puertos externos distintos (rango 6000) para no chocar con la #1
```

---

### 2.2 Regla de Oro de los Puertos (Cómo NO entrelazar dos Traccar)

En Docker, los puertos se escriben como **`PUERTO_EXTERNO_VPS : PUERTO_INTERNO_TRACCAR`**.

- **Por dentro (derecha):** Traccar **SIEMPRE** usa sus mismos puertos de fábrica (`8082` para web, `5027` para Teltonika, `5023` para GT06, `5055` para Traccar Client, etc.). **No tienes que modificar el código de Traccar.**
- **Por fuera (izquierda):** Dos contenedores **no pueden** ocupar el mismo puerto en la IP `161.97.138.93`. Como la Plataforma #1 ya usa el rango **`5000`**, en la Plataforma #2 simplemente sumamos **`+1000`** (rango **`6000`**).

| Protocolo / Uso | Plataforma #1 (Actual) | Plataforma #2 (Nueva) | Qué pones en el aparato GPS del Cliente #2 |
|---|---|---|---|
| **Panel Web (por IP)** | `8082:8082` | `8083:8082` | Navegador: `http://161.97.138.93:8083` *(si usas dominios HTTPS, ambos entran por `:443`)* |
| **Coban / GPS103** | `5001:5001` (TCP/UDP) | `6001:5001` (TCP/UDP) | IP `161.97.138.93`, Puerto **`6001`** |
| **TK103** | `5002:5002` (TCP/UDP) | `6002:5002` (TCP/UDP) | IP `161.97.138.93`, Puerto **`6002`** |
| **Queclink GL200** | `5004:5004` (TCP/UDP) | `6004:5004` (TCP/UDP) | IP `161.97.138.93`, Puerto **`6004`** |
| **Suntech** | `5011:5011` | `6011:5011` | IP `161.97.138.93`, Puerto **`6011`** |
| **H02** | `5013:5013` (TCP/UDP) | `6013:5013` (TCP/UDP) | IP `161.97.138.93`, Puerto **`6013`** |
| **Meitrack** | `5020:5020` | `6020:5020` | IP `161.97.138.93`, Puerto **`6020`** |
| **Concox GT06** | `5023:5023` | `6023:5023` | IP `161.97.138.93`, Puerto **`6023`** |
| **Teltonika** | `5027:5027` (TCP/UDP) | `6027:5027` (TCP/UDP) | IP `161.97.138.93`, Puerto **`6027`** |
| **Traccar Client / OsmAnd** | `5055:5055` | `6055:5055` | App: `http://161.97.138.93:6055` |
| **Watch** | `5093:5093` | `6093:5093` | IP `161.97.138.93`, Puerto **`6093`** |
| **JT808** | `5130:5130` | `6130:5130` | IP `161.97.138.93`, Puerto **`6130`** |
| **JT1078** | `5263:5263` | `6263:5263` | IP `161.97.138.93`, Puerto **`6263`** |

> **Si algún día montas una Plataforma #3:** repites exactamente lo mismo usando el rango **`7000`** (`7027:5027`, `7023:5023`, `7055:5055`, etc.) y web `8084:8082`.

---

## Parte 3: Paso a Paso Manual en Dokploy (Sin Complicaciones)

### Paso 1: Crear el Proyecto y la Base de Datos aparte
1. Entra a Dokploy (`http://161.97.138.93:3000`).
2. Haz clic en **Projects** → **Create Project** y llámalo por ejemplo: **`Plataforma GPS 2`**.
3. Entra al proyecto → **Create Service** → **Database** → **PostgreSQL**:
   - **Name:** `traccar-db-2`
   - **Database Name:** `traccar2`
   - **Database User:** `traccar2`
   - **Database Password:** escribe una contraseña segura solo con letras y números (ej. `GpsDos2026ClaveSegura`, evita símbolos como `&` o `#`).
   - **Docker Image:** `postgres:17-alpine`
4. Entra a `traccar-db-2` y pulsa **Deploy / Start** hasta que el punto esté **Verde (Running)**.
5. En la sección **Internal Credentials**, copia el campo **Internal Host** (se verá parecido a `plataforma-gps-2-traccar-db-2-abc123`).
   - *No actives "External Port": la base de datos se queda privada dentro de `dokploy-network`.*

---

### Paso 2: Crear el Programa (Traccar) aparte como Servicio Compose
1. Dentro del mismo proyecto **`Plataforma GPS 2`**, haz clic en **Create Service** → **Compose**.
   - **Name:** `traccar-gps-2`
   - **Compose Type:** `Docker Compose`
2. En la pestaña **General** → **Provider**, elige **Raw** (es lo más simple y evita el error del submódulo de GitHub).
3. Pega este YAML en **Compose File**:

> **Elige solo UNA opción en la sección `traccar:`:**
> - **Opción A (Compilar desde tu mismo repositorio `traccar-lab2.1`):** deja el bloque `build:` tal como está abajo.
> - **Opción B (Arranque en 20 segundos sin compilar):** borra todo el bloque `build:` y deja solo `image: traccar/traccar:latest`.

```yaml
services:
  traccar:
    # === OPCIÓN A: Compilar desde tu repo traccar-lab2.1 ===
    build:
      context: .
      dockerfile_inline: |
        FROM eclipse-temurin:21-jdk AS build-backend
        RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
        WORKDIR /workspace
        RUN git clone --depth 1 --branch master https://github.com/joseph19993d/traccar-lab2.1.git .
        RUN chmod +x gradlew && ./gradlew assemble --no-daemon

        FROM node:22-alpine AS build-frontend
        RUN apk add --no-cache git
        WORKDIR /web
        RUN git clone --depth 1 https://github.com/traccar/traccar-web.git .
        RUN npm ci && npm run build

        FROM eclipse-temurin:21-jdk AS build-jre
        RUN jlink \
            --add-modules java.se,jdk.charsets,jdk.crypto.ec,jdk.net,jdk.unsupported \
            --strip-debug --no-header-files --no-man-pages --compress=zip-6 \
            --output /jre

        FROM debian:bookworm-slim
        RUN apt-get update && apt-get install -y --no-install-recommends \
            ca-certificates wget tzdata && rm -rf /var/lib/apt/lists/*
        WORKDIR /opt/traccar
        COPY --from=build-jre /jre /opt/traccar/jre
        COPY --from=build-backend /workspace/target/tracker-server.jar /opt/traccar/tracker-server.jar
        COPY --from=build-backend /workspace/target/lib /opt/traccar/lib
        COPY --from=build-backend /workspace/schema /opt/traccar/schema
        COPY --from=build-backend /workspace/templates /opt/traccar/templates
        COPY --from=build-backend /workspace/setup/traccar.xml /opt/traccar/conf/traccar.xml
        COPY --from=build-frontend /web/build /opt/traccar/web
        COPY --from=build-frontend /web/src/resources/l10n /opt/traccar/templates/translations
        RUN mkdir -p /opt/traccar/data /opt/traccar/logs /opt/traccar/media
        ENV CONFIG_USE_ENVIRONMENT_VARIABLES=true
        EXPOSE 8082
        ENTRYPOINT ["/opt/traccar/jre/bin/java", "-XX:+ExitOnOutOfMemoryError"]
        CMD ["-jar", "tracker-server.jar", "conf/traccar.xml"]

    # === OPCIÓN B (alternativa rápida): borra "build:" arriba y descomenta esta línea ===
    # image: traccar/traccar:latest

    restart: always
    environment:
      CONFIG_USE_ENVIRONMENT_VARIABLES: "true"
      DATABASE_DRIVER: org.postgresql.Driver
      DATABASE_URL: jdbc:postgresql://${DB_HOST}:5432/${DB_NAME:-traccar2}
      DATABASE_USER: ${DB_USER:-traccar2}
      DATABASE_PASSWORD: ${DB_PASSWORD}
      MEDIA_PATH: "/opt/traccar/media"
      WEB_URL: ${PUBLIC_WEB_URL:-http://161.97.138.93:8083}
      WEB_MCP_ENABLE: ${WEB_MCP_ENABLE:-true}
    ports:
      # Web por IP (quítalo cuando le pongas dominio HTTPS en la pestaña Domains)
      - "${PORT_WEB:-8083}:8082"
      # Puertos GPS desplazados al rango 6000 (NO chocan con la Plataforma #1)
      - "${PORT_GPS103:-6001}:5001"
      - "${PORT_GPS103:-6001}:5001/udp"
      - "${PORT_TK103:-6002}:5002"
      - "${PORT_TK103:-6002}:5002/udp"
      - "${PORT_GL200:-6004}:5004"
      - "${PORT_GL200:-6004}:5004/udp"
      - "${PORT_SUNTECH:-6011}:5011"
      - "${PORT_H02:-6013}:5013"
      - "${PORT_H02:-6013}:5013/udp"
      - "${PORT_MEITRACK:-6020}:5020"
      - "${PORT_GT06:-6023}:5023"
      - "${PORT_TELTONIKA:-6027}:5027"
      - "${PORT_TELTONIKA:-6027}:5027/udp"
      - "${PORT_OSMAND:-6055}:5055"
      - "${PORT_WATCH:-6093}:5093"
      - "${PORT_JT808:-6130}:5130"
      - "${PORT_JT1078:-6263}:5263"
    volumes:
      - traccar2_logs:/opt/traccar/logs
      - traccar2_media:/opt/traccar/media
    networks:
      - dokploy-network
    healthcheck:
      test: ["CMD", "wget", "-q", "--spider", "http://localhost:8082/api/health"]
      interval: 1m
      timeout: 5s
      start_period: 1m
      retries: 3

networks:
  dokploy-network:
    external: true

volumes:
  traccar2_logs:
  traccar2_media:
```

4. Haz clic en **Save**.

---

### Paso 3: Configurar las Variables de Entorno
Ve a la pestaña **Environment** de `traccar-gps-2` y pega esto (reemplazando `DB_HOST` y `DB_PASSWORD` por los datos del Paso 1):

```env
DB_HOST=<PEGA_AQUI_EL_INTERNAL_HOST_DE_TRACCAR_DB_2>
DB_NAME=traccar2
DB_USER=traccar2
DB_PASSWORD=<PEGA_AQUI_LA_CONTRASEÑA_DE_TRACCAR_DB_2>
PUBLIC_WEB_URL=http://161.97.138.93:8083
WEB_MCP_ENABLE=true

# Opcional: solo cambia un puerto aquí si necesitas otro número externo
PORT_WEB=8083
PORT_TELTONIKA=6027
PORT_GT06=6023
PORT_OSMAND=6055
```

Haz clic en **Save**.

---

### Paso 4: Desplegar y Probar
1. En la pestaña **General** de `traccar-gps-2`, pulsa **Deploy**.
   - Si usaste la **Opción A** (compilar desde tu repo), tardará ~5–6 minutos la primera vez.
   - Si usaste la **Opción B** (imagen oficial), tardará ~20 segundos.
2. Cuando termine y el contenedor pase a **Healthy**, abre:
   - `http://161.97.138.93:8083`
3. *(Opcional)* Si tienes un segundo dominio (ej. `gps2.tudominio.com`), agrégalo en **Domains** apuntando al servicio `traccar` y puerto interno **`8082`** (no `8083`, porque Traefik habla con el puerto interno del contenedor) y actualiza `PUBLIC_WEB_URL=https://gps2.tudominio.com`.

---

## Resumen Rápido: Qué Nunca Debe Repetirse Entre Instancias

| Elemento | Plataforma #1 | Plataforma #2 | ¿Por qué? |
|---|---|---|---|
| **Base de datos** | `traccar` (en su contenedor) | `traccar-db-2` (servicio Database aparte) | Para que usuarios, vehículos e historial no se mezclen jamás |
| **Puertos externos VPS** | `8082` y `5001–5263` | `8083` y `6001–6263` | Docker da error `address already in use` si dos contenedores usan el mismo puerto externo |
| **Nombres de volúmenes** | `traccar_dokploy_logs` / `media` | `traccar2_logs` / `traccar2_media` | Evita que fotos, audios o logs de un cliente se guarden en la carpeta del otro |
| **Dominio en Traefik** | `gps1.tudominio.com` → `:8082` | `gps2.tudominio.com` → `:8082` | Traefik distingue por nombre de dominio, aunque por dentro ambos sean `:8082` |

> **Tip sobre actualizaciones:** En la Parte 4 tienes explicado exactamente cómo está enlazado tu repositorio hoy y cómo activar **CI/CD automático** para que cada `git push` actualice tu servidor solo.

---

## Parte 4: Cómo Editar Código, Dónde Está el Enlace al Repositorio y CI/CD Automático

### 4.1 ¿Dónde está el enlace a tu repositorio hoy? (Estado actual)

Actualmente, el servicio **`traccar-gps`** en Dokploy está configurado con **Provider: `Raw`** (no está conectado todavía por webhook a GitHub).

El enlace a tu repositorio **sí existe**, pero está escrito dentro del propio YAML en **Dokploy → Plataforma GPS → `traccar-gps` → General → Compose File**, en esta línea del `dockerfile_inline`:

```dockerfile
RUN git clone --depth 1 --branch master https://github.com/joseph19993d/traccar-lab2.1.git .
```

**¿Qué pasa hoy si editas código en tu PC y haces `git push`?**
1. **Todavía NO se despliega solo** (no hay webhook/CI/CD activo aún).
2. Además, si solo pulsas **Deploy** normal en Dokploy, Docker puede reutilizar la **caché** de esa línea `RUN git clone...` y **no bajar tu último commit**.
3. **Cómo actualizar manualmente hoy (mientras activas el CI/CD):**
   - Haz `git push origin master` desde tu PC.
   - Entra a Dokploy → **Plataforma GPS** → **`traccar-gps`** → pulsa **Rebuild** (o **Deploy** con la opción de **limpiar caché / Clean Cache**). Así Docker vuelve a ejecutar el `git clone` y compila tus cambios nuevos.

---

### 4.2 ¿Por qué no quedó con `Provider: GitHub` directo desde el inicio?

En la raíz de tu repositorio, el archivo [`.gitmodules`](../../.gitmodules) tiene esta configuración heredada del Traccar oficial:

```ini
[submodule "traccar-web"]
	path = traccar-web
	url = ../traccar-web.git
```

Esa ruta relativa `../traccar-web.git` hace que Docker/Dokploy intente clonar `https://github.com/joseph19993d/traccar-web.git`, que no existe en tu cuenta, y el build falla. Por eso se usó `Provider: Raw` con `dockerfile_inline` para que arrancara sin modificar tu repositorio.

---

### 4.3 Cómo activar CI/CD Automático en Dokploy (Recomendado ⭐)

Para que **cada vez que hagas `git push origin master` Dokploy compile y despliegue automáticamente** sin tener que entrar al panel ni preocuparte por la caché de Docker, haz estos 4 pasos **una sola vez**:

#### Paso 1: Corregir `.gitmodules` y el Compose en tu repositorio
1. En tu PC, edita el archivo [`.gitmodules`](../../.gitmodules) y cambia la URL relativa por la URL completa oficial (o la de tu propio fork si algún día personalizas el frontend):
   ```ini
   [submodule "traccar-web"]
   	path = traccar-web
   	url = https://github.com/traccar/traccar-web.git
   	branch = master
   	ignore = all
   ```
2. En [`docker-compose.dokploy.yml`](./docker-compose.dokploy.yml) (para la Plataforma #1) o [`docker-compose.db-aparte.yml`](./docker-compose.db-aparte.yml) (para la Plataforma #2):
   - Comenta `# image: traccar/traccar:latest`
   - Descomenta el bloque `build:`:
     ```yaml
     build:
       context: ../..
       dockerfile: despliegues/01-local-windows-docker/Dockerfile.desde-codigo
     ```
   - *(Si aún entras por IP en la Plataforma #1, añade `- "8082:8082"` en `ports:` hasta que configures tu dominio HTTPS).*
3. Sube esos cambios a GitHub:
   ```bash
   git add .gitmodules despliegues/03-dokploy/
   git commit -m "chore: fix submodule url and enable dockerfile build for Dokploy CI/CD"
   git push origin master
   ```

#### Paso 2: Conectar tu cuenta de GitHub en Dokploy (solo una vez por VPS)
1. En Dokploy (`http://161.97.138.93:3000`), ve al menú lateral → **Settings** → **Git**.
2. Haz clic en **GitHub** → **Create GitHub App** y sigue los 2 clics que te lleva a GitHub para autorizar tu cuenta `joseph19993d` y darle acceso al repositorio `traccar-lab2.1`.

#### Paso 3: Cambiar el Provider de `traccar-gps` a `GitHub`
1. Entra a **Plataforma GPS** → **`traccar-gps`** → pestaña **General** → sección **Provider**.
2. Cambia de `Raw` a **`GitHub`** y selecciona:
   - **GitHub Account:** tu cuenta recién conectada
   - **Repository:** `traccar-lab2.1`
   - **Branch:** `master`
   - **Compose Path:** `./despliegues/03-dokploy/docker-compose.dokploy.yml`
3. Haz clic en **Save**.

#### Paso 4: Activar `Auto Deploy` (el CI/CD automático)
1. En el mismo servicio `traccar-gps`, busca la opción **Auto Deploy** (en **General** o en la pestaña **Deployments**) y actívala.
2. Dokploy registra automáticamente el webhook en GitHub.
3. Haz un primer **Deploy** manual para verificar que todo compila y arranca bien.

**¡Listo!** Desde ese momento:
- Editas código en tu PC → `git push origin master` → GitHub avisa a Dokploy → Dokploy descarga el commit nuevo (aquí ya no hay problema de caché en `git clone` porque Dokploy clona el repo antes de pasarle los archivos a Docker) → compila → reinicia Traccar con tus cambios nuevos sin perder la base de datos ni los logs.

---

### 4.4 Alternativa Pro: CI/CD con GitHub Actions + `ghcr.io` (Sin cargar el VPS)

Cuando tengas 2 o 3 plataformas GPS corriendo y no quieras que el VPS gaste CPU/RAM compilando Java + Node cada vez que subes cambios:
1. Un archivo `.github/workflows/deploy.yml` en GitHub compila la imagen Docker **en los servidores gratis de GitHub** usando [`Dockerfile.desde-codigo`](../01-local-windows-docker/Dockerfile.desde-codigo) y la publica en `ghcr.io/joseph19993d/traccar-lab2.1:latest`.
2. En Dokploy, el Compose usa simplemente `image: ghcr.io/joseph19993d/traccar-lab2.1:latest` (sin bloque `build:`).
3. Al final del workflow, GitHub Actions llama al **Webhook URL** de Dokploy (que ves en **Deployments → Webhook URL**) y el VPS actualiza en **15 segundos** sin compilar nada.

---

### 4.5 Flujo diario para editar código y ver los cambios

| Qué quieres modificar | Dónde se edita | ¿Se refleja al desplegar con `Dockerfile.desde-codigo`? |
|---|---|---|
| **Backend Java** (protocolos GPS, API REST, lógica, notificaciones, plantillas) | `src/main/java/org/traccar/...`, `templates/`, `schema/` | **Sí, directo.** Gradle compila tu carpeta `src/` y empaqueta tu `tracker-server.jar`. |
| **Configuración / Puertos / Variables** | Pestaña **Environment** de Dokploy (o el YAML del Compose) | **Sí.** Solo guardas y pulsas **Deploy** / **Reload**. |
| **Frontend Web (interfaz React / mapas / colores / logo)** | Por defecto el Dockerfile clona el `traccar-web` oficial de `github.com/traccar/traccar-web` | **Solo si apuntas a tu propio frontend:** haz un fork de `traccar-web` (o guarda tu frontend en la carpeta `traccar-web/` del repo) y cambia la línea `git clone https://github.com/traccar/traccar-web.git` en [`Dockerfile.desde-codigo`](../01-local-windows-docker/Dockerfile.desde-codigo) por tu fork o por `COPY traccar-web .`. |

**Checklist rápido cada vez que hagas cambios en el código:**
1. Edita tus archivos en tu PC.
2. Verifica que compile/pase pruebas antes de subir: `./gradlew test` (o `./gradlew assemble`).
3. Sube a GitHub:
   ```bash
   git add .
   git commit -m "feat: descripcion de tu cambio"
   git push origin master
   ```
4. Revisa la pestaña **Deployments** en Dokploy hasta ver **`Docker Compose Deployed: ✅`** y confirma que `http://161.97.138.93:8082/api/health` (o tu dominio HTTPS) responda `OK`.

---

## Parte 5: Integrar Directamente con GitHub + `Dockerfile` (Modo `Application` en Dokploy) ⭐

Si en lugar de usar un servicio `Compose` prefieres usar un servicio **`Application`** en Dokploy conectado a tu cuenta de GitHub y corriendo directo desde un **`Dockerfile`** (con `Autodeploy` activado en cada `git push`):

> **🖥️ Tip:** En **[`./asistente-web/index.html`](./asistente-web/index.html)** tienes la pestaña **"🐙 GitHub + Dockerfile (Modo Application)"** que te genera todos estos campos y tablas listos para copiar según sea para tu Instancia #1, #2 o #3.

### 5.1 Archivos ya agregados en la raíz del repositorio para Producción
Se agregaron dos archivos en la raíz del proyecto para que Dokploy funcione con su configuración por defecto sin errores:
- **[`../../Dockerfile`](../../Dockerfile)**: Compila Java 21 con caché de dependencias Gradle, detecta si `traccar-web` está vacío para clonar y compilar el frontend oficial (soportando `TRACCAR_WEB_REPO` por `Build-time Arguments`), genera un JRE ligero con `jlink`, configura `HEALTHCHECK` nativo para Zero-Downtime y permite controlar la RAM con `JAVA_OPTS`.
- **[`../../.dockerignore`](../../.dockerignore)**: Excluye `.git`, `target/`, `despliegues/`, `.md/` y `.drawio/` del build para que compilar en Dokploy sea rápido y editar documentación no invalide la caché de Java.

Súbelos una sola vez a tu GitHub:
```bash
git add Dockerfile .dockerignore despliegues/
git commit -m "feat: add production root Dockerfile and interactive Dokploy guide"
git push origin master
```

### 5.2 Qué poner en cada pestaña de Dokploy (`Create Service` → `Application`)

1. **Pestaña `General`:**
   - **Deploy Settings:** `Autodeploy` = **ON** (activado) | `Clean Cache` = **OFF**.
   - **Provider (`Github`):**
     - **Github Account:** tu cuenta conectada en Dokploy (ej. `github 1`).
     - **Repository:** `traccar-lab2.1`
     - **Branch:** **`master`** *(¡ojo: en este repositorio la rama principal se llama `master`, no `main`!)*.
     - **Build Path:** `/`
     - **Trigger Type:** `On Push`
     - **Watch Paths:** *(dejar vacío)*
     - **`Enable Submodules`:** **OFF (apagado)** *(indispensable dejarlo apagado para que GitHub no intente resolver la URL relativa de `.gitmodules`)*.
     - Pulsa **Save**.
   - **Build Type:**
     - Selecciona **`Dockerfile`**.
     - **Docker File:** `Dockerfile`
     - **Docker Context Path:** *(dejar vacío / default `.`)*.
     - Pulsa **Save**.

2. **Pestaña `Environment`:**
   - En **`Environment Settings`** pega las variables nativas de Traccar (al no haber `docker-compose.yml` intermedio, Java lee directamente estos nombres):
     ```env
     CONFIG_USE_ENVIRONMENT_VARIABLES=true
     DATABASE_DRIVER=org.postgresql.Driver
     DATABASE_URL=jdbc:postgresql://<INTERNAL_HOST_DE_LA_BD>:5432/traccar2
     DATABASE_USER=traccar2
     DATABASE_PASSWORD=<CONTRASEÑA_DE_LA_BD>
     WEB_PORT=8082
     WEB_URL=http://161.97.138.93:8083
     MEDIA_PATH=/opt/traccar/media
     WEB_MCP_ENABLE=true
     JAVA_OPTS=-Xms256m -Xmx1024m
     ```
   - En **`Build-time Arguments`**: déjalo vacío *(o usa `TRACCAR_WEB_REPO=https://github.com/tu-usuario/traccar-web.git` si personalizas el frontend)*.
   - Pulsa **Save**.

3. **Pestaña `Domains` *(si ya tienes dominio HTTPS)*:**
   - **Host:** `gps2.tudominio.com` | **Path:** `/` | **Container Port:** **`8082`** | **HTTPS:** `ON (Let's Encrypt)`.

4. **Pestaña `Advanced` *(Volúmenes y Puertos GPS — obligatorio en modo `Application`)*:**
   - **Volumes / Mounts (`Add Volume`):**
     - Volumen 1: Type `Volume`, Volume Name `traccar2_logs`, Mount Path `/opt/traccar/logs`
     - Volumen 2: Type `Volume`, Volume Name `traccar2_media`, Mount Path `/opt/traccar/media`
   - **Ports (`Add Port`):**
     - Si aún entras por IP sin dominio: `Published: 8083` → `Target: 8082` (`TCP`).
     - Puertos GPS desplazados (ej. Instancia #2 rango `6000`):
       - Teltonika: `Published: 6027` → `Target: 5027` (`TCP` y `UDP`)
       - GT06: `Published: 6023` → `Target: 5023` (`TCP`)
       - OsmAnd / Traccar Client: `Published: 6055` → `Target: 5055` (`TCP`)
       - *(Y los demás protocolos que use ese cliente).*

5. Vuelve a **`General`** y pulsa **`Deploy`**.

### 5.3 Cómo tener las piezas separadas en modo `Application` (`GitHub + Dockerfile`)

Con `Application` + `Dockerfile`, **Traccar ya queda 100% desacoplado**: el contenedor compilado desde GitHub contiene únicamente el motor Java (y opcionalmente los archivos estáticos web), mientras que el resto vive en servicios independientes que puedes reiniciar, respaldar o escalar por separado:

| Pieza que separas | Cómo se crea por aparte | Cómo se entera Traccar (`Environment` / `Build Args`) |
|---|---|---|
| **1. Base de Datos en el mismo Dokploy** | `Create Service → Database → PostgreSQL` (ej. `traccar-db-2`). Tiene sus propios backups y botón de Start/Stop. | Copias su **`Internal Host`** (se ven por `dokploy-network`) y lo pones en `DATABASE_URL=jdbc:postgresql://<INTERNAL_HOST>:5432/traccar2`. |
| **2. Base de Datos en OTRO Servidor / Cloud** *(RDS, Supabase, Neon, otro VPS)* | Creas la BD en ese otro servidor y abres su firewall solo para la IP de Dokploy (`161.97.138.93`). | Pones su IP/Dominio externo + SSL en `DATABASE_URL=jdbc:postgresql://IP_EXTERNA:5432/traccar2?sslmode=require`. |
| **3. Mismo motor Postgres, pero BD separada** *(para ahorrar RAM)* | Abres la terminal de tu Postgres actual en Dokploy y ejecutas `CREATE USER traccar2...; CREATE DATABASE traccar2 OWNER traccar2;`. | Usas el mismo `Internal Host` pero con `DATABASE_URL=.../traccar2` y `DATABASE_USER=traccar2`. Datos 100% aislados sin otro contenedor. |
| **4. Frontend Web (`traccar-web`) en otro repositorio o dominio** | • **Repo propio integrado:** Tu fork en GitHub.<br>• **Servicio 100% aparte:** Otro `Application` en Dokploy o Vercel/Cloudflare Pages en `https://panel.midominio.com`. | • **Repo propio:** En `Build-time Arguments` pones `TRACCAR_WEB_REPO=https://github.com/tu-user/traccar-web.git`.<br>• **Dominio aparte:** En `Environment Settings` del backend agregas `WEB_ORIGIN=https://panel.midominio.com` y `WEB_SAME_SITE_COOKIE=none`. |
| **5. Redis u otra API Backend tuya** | `Create Service → Redis` en Dokploy, o tu propio microservicio Node/Python/Laravel en otro contenedor. | Activas el reenvío en vivo en `Environment Settings`: `FORWARD_ENABLE=true`, `FORWARD_TYPE=redis` (o `json`) y `FORWARD_URL=redis://...` (o `https://...`). |
| **6. Archivos Multimedia y Logs** | Volúmenes Docker independientes en `Advanced → Volumes`. | `traccar2_logs` → `/opt/traccar/logs` y `traccar2_media` → `/opt/traccar/media` (sobreviven a cualquier `Rebuild` o `git push`). |

