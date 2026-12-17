# Guía Completa de Despliegue de Traccar (Desde Cero)

Bienvenido a la guía de despliegue de **Traccar (`traccar-lab2.1` — v6.18.1)**.
Toda esta carpeta está escrita **paso a paso y sin asumir conocimientos avanzados**, para que cualquier persona —aunque sea su primera vez desplegando un sistema GPS con bases de datos, contenedores Docker, Linux o Dokploy— entienda **qué está haciendo y por qué**.

---

## 1. Conceptos Básicos: ¿Qué necesita Traccar para funcionar?

Antes de tocar cualquier comando, imagina que Traccar tiene **3 piezas fundamentales**:

```text
                        ┌──────────────────────────────┐
   Navegador / App  ───►│ 1. Puerto Web (8082)         │
   (HTTP + WebSocket)   │    Panel Web, API y Socket   │
                        │                              │      ┌─────────────────────────┐
                        │      SERVIDOR TRACCAR        │─────►│ 3. Base de Datos SQL    │
                        │        (Java 21)             │      │   (PostgreSQL o MySQL)  │
   Rastreadores GPS ───►│ 2. Puertos GPS (5001 - 5269) │      │   Guarda usuarios, GPS  │
   (TCP y UDP crudo)    │    1 puerto por fabricante   │      │   y millones de puntos  │
                        └──────────────────────────────┘      └─────────────────────────┘
```

1. **El Puerto Web (`8082`):** Es por donde entras tú desde el navegador para ver el mapa, por donde se conecta la API REST (`/api/*`) y el tiempo real (`/api/socket`). Habla protocolo **HTTP / HTTPS**.
2. **Los Puertos de los GPS (`5001` al `5269`):** Los aparatos GPS físicos (Teltonika, Coban, Concox GT06, Sinotrack, Queclink, etc.) **no entran por el puerto 8082** ni entienden páginas web. Cada marca tiene su propio puerto (por ejemplo: Teltonika usa el `5027`, GT06 usa el `5023`, la app móvil *Traccar Client* usa el `5055`) y envían datos puros por **TCP o UDP**.
   > **Regla de oro:** Nunca abras los 500 puertos (`5000-5500`) de golpe en Docker si no los necesitas; consume muchísima memoria RAM y puede congelar Docker. Abre únicamente los 2, 5 o 10 puertos de las marcas de GPS que realmente vas a usar.
3. **La Base de Datos:** Por defecto, Traccar trae una base de datos de juguete llamada **H2** (guarda todo en un archivo). **H2 solo sirve para pruebas rápidas**: en producción (e idealmente desde tus pruebas en Docker) siempre debes conectarlo a **PostgreSQL** (muy recomendado) o **MySQL / MariaDB**.
   - **Lo bueno:** Tú solo creas la base de datos vacía y le pasas las credenciales a Traccar; al arrancar por primera vez, Traccar (usando *Liquibase*) **crea automáticamente las 52 tablas (`tc_*`)** por ti.

---

## 2. ¿Cómo se configura Traccar? (XML vs Variables de Entorno)

Traccar acepta su configuración de **dos maneras**:

1. **Con el archivo `traccar.xml`** (forma clásica cuando instalas directo en Linux sin Docker):
   ```xml
   <entry key='database.driver'>org.postgresql.Driver</entry>
   <entry key='database.url'>jdbc:postgresql://localhost:5432/traccar</entry>
   <entry key='database.user'>traccar</entry>
   <entry key='database.password'>MiClaveSegura123</entry>
   ```
2. **Con Variables de Entorno** (forma moderna ideal para **Docker** y **Dokploy**):
   Si activas la variable maestra `CONFIG_USE_ENVIRONMENT_VARIABLES=true`, puedes pasar cualquier configuración de Traccar convirtiendo los puntos (`.`) en guiones bajos (`_`) y las mayúsculas intermedias en `_MAYUSCULA`:
   - `database.driver` ➔ `DATABASE_DRIVER`
   - `database.url` ➔ `DATABASE_URL`
   - `database.user` ➔ `DATABASE_USER`
   - `database.password` ➔ `DATABASE_PASSWORD`
   - `web.mcp.enable` ➔ `WEB_MCP_ENABLE`
   - `protocols.enable` ➔ `PROTOCOLS_ENABLE`

   > **¡OJO!** Las variables **NO** llevan el prefijo `TRACCAR_` adelante. Se llaman directamente `DATABASE_URL`, `DATABASE_USER`, etc. (tal como está programado en `src/main/java/org/traccar/config/Config.java`).

---

## 3. ¿Imagen Oficial vs Compilar tu Propio Código?

En todas las guías verás que tienes dos opciones según tu caso:

- **Caso A — Usar la imagen oficial (`traccar/traccar:6.18.1` o `latest`):** Si todavía **no** has modificado el código Java de este repositorio y quieres levantar Traccar rápido con su panel web oficial listo.
- **Caso B — Desplegar TU código modificado de este repositorio (`traccar-lab2.1`):**
  > **Dato crucial de este repo:** Los archivos `docker/Dockerfile.alpine` y `docker/Dockerfile.debian` que vienen en la carpeta `docker/` del repositorio oficial **no compilan el código**: esperan un archivo `.zip` pre-armado por GitHub Actions y fallarán si intentas usarlos directo en tu PC o en Dokploy.
  > Por eso, agregamos directamente en la **raíz del repositorio** los archivos **[`../Dockerfile`](../Dockerfile)** y **[`../.dockerignore`](../.dockerignore)** listos para producción (multi-stage con caché Gradle, compilación automática de `traccar-web`, JRE reducido con `jlink`, `HEALTHCHECK` y control de memoria `JAVA_OPTS`). En Dokploy funciona dejando simplemente **`Build Path: /`** y **`Docker File: Dockerfile`** con **`Enable Submodules: Apagado`**.

---

## 4. Índice de Guías por Escenario

Sigue la carpeta que corresponda a lo que vas a hacer:

| Subcarpeta | ¿Cuándo usarla? | Archivos Incluidos |
|---|---|---|
| **[`01-local-windows-docker/`](./01-local-windows-docker/README.md)** | Quieres levantar Traccar + Base de Datos en **tu PC con Windows** usando Docker Desktop para desarrollar y probar. | • [`README.md`](./01-local-windows-docker/README.md) (Guía paso a paso)<br>• [`.env.example`](./01-local-windows-docker/.env.example)<br>• [`docker-compose.local.yml`](./01-local-windows-docker/docker-compose.local.yml)<br>• [`Dockerfile.desde-codigo`](./01-local-windows-docker/Dockerfile.desde-codigo) |
| **[`02-produccion-linux-debian/`](./02-produccion-linux-debian/README.md)** | Tienes un **VPS o servidor dedicado con Debian / Ubuntu** y quieres desplegarlo por SSH (con Docker Compose + Nginx SSL, o instalación nativa en `/opt/traccar`). | • [`README.md`](./02-produccion-linux-debian/README.md) (Guía paso a paso)<br>• [`.env.example`](./02-produccion-linux-debian/.env.example)<br>• [`docker-compose.prod.yml`](./02-produccion-linux-debian/docker-compose.prod.yml)<br>• [`nginx-traccar.conf`](./02-produccion-linux-debian/nginx-traccar.conf) |
| **[`03-dokploy/`](./03-dokploy/guia.md)** ⭐ *(Muy Importante)* | Tienes un servidor con **Dokploy** instalado y quieres desplegar Traccar + Base de Datos aparte, segundas instancias independientes, variables `Environment`, HTTPS y puertos GPS. | • **[`asistente-web/index.html`](./03-dokploy/asistente-web/index.html)** *(Página Web Interactiva)*<br>• [`guia-vps-y-segunda-instancia.md`](./03-dokploy/guia-vps-y-segunda-instancia.md)<br>• **[`guia.md`](./03-dokploy/guia.md)** *(Guía maestra Dokploy)*<br>• **[`.env.example`](./03-dokploy/.env.example)** *(BD Aparte / Principal)*<br>• [`docker-compose.db-aparte.yml`](./03-dokploy/docker-compose.db-aparte.yml)<br>• [`.env.compose-integrado.example`](./03-dokploy/.env.compose-integrado.example)<br>• [`docker-compose.dokploy.yml`](./03-dokploy/docker-compose.dokploy.yml)<br>• [`README.md`](./03-dokploy/README.md) |
| **[`04-diferencias-local-vs-dokploy/`](./04-diferencias-local-vs-dokploy/README.md)** | Quieres entender exactamente **qué cambia entre tu PC Windows y Dokploy** (redes, base de datos, SSL, Traefik, puertos GPS y errores típicos al migrar). | • [`README.md`](./04-diferencias-local-vs-dokploy/README.md) |
| **[`05-carpeta-docker-del-repo/`](./05-carpeta-docker-del-repo/README.md)** | Quieres entender y saber cómo usar la carpeta original **`./docker/`** que ya trae el repositorio (`Dockerfile.alpine`, `Dockerfile.debian`, `Dockerfile.ubuntu`, `traccar-mysql.yaml` y `traccar-timescaledb.yaml`). | • [`README.md`](./05-carpeta-docker-del-repo/README.md) |
