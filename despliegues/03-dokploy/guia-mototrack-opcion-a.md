# Guía Paso a Paso: MotoTrack GPS en Dokploy (Opción A — 3 Servicios Separados)

Esta guía despliega **MotoTrack GPS** en tu servidor Dokploy (`http://161.97.138.93:3000`) usando **3 servicios independientes** dentro del mismo proyecto:

1. **Database → PostgreSQL** (`mototrack-db`): base de datos separada y persistente con backups independientes.
2. **Application → Backend** (`mototrack-backend`): API REST + WebSocket + Swagger, con auto-deploy solo cuando cambie `plataforma-gps/backend/**`.
3. **Application → Frontend** (`mototrack-frontend`): SPA React + Nginx proxy con DNS dinámico (`127.0.0.11`), con auto-deploy solo cuando cambie `plataforma-gps/frontend/**`.

> **Por qué no da `502 Bad Gateway` al actualizar:** `plataforma-gps/frontend/nginx.conf.template` usa `resolver 127.0.0.11 valid=10s ipv6=off;` y `proxy_pass $upstream_backend;`, de modo que Nginx re-resuelve automáticamente la IP interna del backend después de cada auto-deploy.

---

## Servicio 1: Database → PostgreSQL (`mototrack-db`)

1. En Dokploy, entra a tu **Proyecto** → **Create Service** → **Database** → **PostgreSQL**.
2. Completa:
   - **Name:** `mototrack-db`
   - **Database Name:** `mototrack`
   - **Database User:** `mototrack_user`
   - **Database Password:** genera una contraseña fuerte aleatoria.
   - **External Port:** déjalo **vacío** (solo acceso interno por seguridad).
3. Pulsa **Create** y luego **Deploy**.
4. Cuando esté en verde, abre la pestaña **General** y copia la **Internal Connection URL**. Tendrá una forma parecida a:
   ```text
   postgresql://mototrack_user:TU_PASSWORD@mototrack-db-xxxxx:5432/mototrack
   ```
5. *(Recomendado)* Entra a la pestaña **Backups** y programa un respaldo diario automático.

---

## Servicio 2: Application → Backend (`mototrack-backend`)

1. En el mismo proyecto → **Create Service** → **Application**.
2. **Name:** `mototrack-backend`.
3. En la pestaña **General → Provider**:
   - **Provider:** `GitHub`
   - **Repository:** `traccar-lab2.1`
   - **Branch:** `master`
   - **Build Path:** `/plataforma-gps/backend`
   - **Enable Submodules:** `OFF`
   - **Autodeploy:** `ON`
   - **Watch Paths:** `plataforma-gps/backend/**`
4. En **Build Type**:
   - **Build Type:** `Dockerfile`
   - **Docker File:** `Dockerfile`
   - **Docker Context Path:** *(vacío o `.`)*
5. En la pestaña **Environment**, pega estas variables (reemplazando la URL de BD, los secretos JWT y tu dominio):
   ```env
   PORT=4000
   NODE_ENV=production
   DATABASE_URL=postgresql://mototrack_user:TU_PASSWORD@mototrack-db-xxxxx:5432/mototrack
   DATABASE_SSL=false
   JWT_SECRET=REEMPLAZA_CON_UNA_CLAVE_LARGA_ALEATORIA_1
   JWT_REFRESH_SECRET=REEMPLAZA_CON_UNA_CLAVE_LARGA_ALEATORIA_2
   CORS_ORIGIN=https://gps.tudominio.com
   PUBLIC_URL=https://gps.tudominio.com
   TRACCAR_MODE=simulator
   TRACCAR_URL=http://161.97.138.93:8082
   TRACCAR_TOKEN=
   TRACCAR_EMAIL=
   TRACCAR_PASSWORD=
   SIMULATOR_AUTO_START=false
   ```
   > Cuando quieras conectar dispositivos reales de Traccar, cambia `TRACCAR_MODE=hybrid` (o `live`) y agrega `TRACCAR_TOKEN` o `TRACCAR_EMAIL` / `TRACCAR_PASSWORD`.
6. **Domains:** no hace falta crear dominio público para el backend; todo el tráfico (`/api/`, `/docs`, `/ws`) entrará a través del frontend Nginx.
7. Pulsa **Save** y luego **Deploy**.
8. En la pestaña **General** (o **Overview**), copia el **App Name / Hostname interno** del backend (por ejemplo: `mototrack-backend-abc123`).

---

## Servicio 3: Application → Frontend (`mototrack-frontend`)

1. En el mismo proyecto → **Create Service** → **Application**.
2. **Name:** `mototrack-frontend`.
3. En la pestaña **General → Provider**:
   - **Provider:** `GitHub`
   - **Repository:** `traccar-lab2.1`
   - **Branch:** `master`
   - **Build Path:** `/plataforma-gps/frontend`
   - **Enable Submodules:** `OFF`
   - **Autodeploy:** `ON`
   - **Watch Paths:** `plataforma-gps/frontend/**`
4. En **Build Type**:
   - **Build Type:** `Dockerfile`
   - **Docker File:** `Dockerfile`
   - **Docker Context Path:** *(vacío o `.`)*
5. En la pestaña **Environment**, apunta al hostname interno del servicio Backend:
   ```env
   BACKEND_UPSTREAM=http://mototrack-backend-abc123:4000
   ```
   *(Sin barra `/` al final.)*
6. En la pestaña **Domains → Add Domain**:
   - **Host:** `gps.tudominio.com` (tu dominio o subdominio con registro `A` apuntando a `161.97.138.93`)
   - **Path:** `/`
   - **Container Port:** `80`
   - **HTTPS:** `ON` (Let's Encrypt)
7. Pulsa **Save** y luego **Deploy**.

---

## Verificación post-despliegue

1. **Salud y motor de BD:** abre `https://gps.tudominio.com/api/v1/health` y confirma que devuelve:
   - `"status": "ok"`
   - `"databaseEngine": "postgres"`
2. **Swagger API:** abre `https://gps.tudominio.com/docs` y verifica que las peticiones apunten a tu dominio HTTPS (no a `localhost:4000`).
3. **WebSocket y Login:** inicia sesión en `https://gps.tudominio.com` y confirma el indicador verde `En vivo (WS)` en la barra lateral.
4. **Seguridad inicial:**
   - Entra a **Mi perfil** y cambia inmediatamente la contraseña de `admin@mototrack.gps` (`Admin1234!`).
   - Elimina o desactiva los usuarios demo (`carlos@cliente.gps`, `laura@cliente.gps`) desde **Administración** cuando pases a clientes reales.

---

## Evitar recompilar tu Traccar Java existente

Si ya tienes la aplicación Java de **Traccar** en Dokploy conectada al mismo repositorio `traccar-lab2.1` con **Autodeploy: ON**, configura sus **Watch Paths** para que no se reconstruya cada vez que hagas push en `plataforma-gps/`:

```text
src/**
schema/**
templates/**
setup/**
build.gradle
Dockerfile
```
