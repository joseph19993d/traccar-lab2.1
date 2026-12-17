# 03 — Despliegue en Dokploy (Guía Paso a Paso desde Cero) ⭐

> **📌 ¿Buscas la guía operativa completa con verificación de puertos libres/ocupados, configuración de Base de Datos aparte y adaptación del Docker/Compose para el panel `Environment` de Dokploy?**
> Ve directamente a **[`guia.md`](./guia.md)** y su plantilla **[`docker-compose.db-aparte.yml`](./docker-compose.db-aparte.yml)**.

Esta es la guía base para quienes usan **Dokploy** para administrar su servidor. Está explicada paso a paso para alguien que recién empieza en Dokploy, evitando los **3 errores clásicos** con los que casi todo el mundo tropieza al desplegar un servidor GPS como Traccar.

---

## 1. Lo Primero que Debes Entender de Dokploy + Traccar (¡Léelo en 1 minuto!)

Dokploy instala automáticamente por debajo un guardián web llamado **Traefik** y una red interna privada llamada **`dokploy-network`**.

En una página web normal (React, Node.js, Laravel), solo creas la app, le pones un dominio en Dokploy y listo. **Pero Traccar es especial porque recibe DOS tipos de tráfico completamente distintos:**

```text
1) TRÁFICO WEB (Navegador, API REST, WebSocket, App Traccar Client)
   Usuario ──(HTTPS :443)──► [ Traefik de Dokploy ] ──(HTTP :8082)──► Contenedor Traccar
                             (Se configura en la pestaña "Domains" de Dokploy)

2) TRÁFICO DE APARATOS GPS FÍSICOS (Teltonika :5027, GT06 :5023, Coban :5001, H02 :5013...)
   Aparato GPS ──(TCP o UDP puro directo a la IP)───────────────────► Contenedor Traccar
                 (NO pasa por Traefik Web. Se configura en "Ports" + Firewall del VPS)
```

Si entiendes ese dibujo, **nunca tendrás problemas en Dokploy**:
- **Pestaña `Domains` de Dokploy** = Solo para el puerto **`8082`** (tu panel web con candado HTTPS y WebSockets automáticos).
- **Pestaña `Ports` de Dokploy + Firewall del VPS** = Para los puertos de tus GPS (`5027`, `5023`, `5055`, etc.).

---

## 2. PASO 1: Crear el Proyecto y la Base de Datos en Dokploy

La mejor forma en Dokploy es crear la base de datos usando el módulo nativo **Database** de Dokploy (porque Dokploy te regala backups automáticos, monitoreo de RAM/CPU y botón de reinicio independiente).

1. Entra a tu panel web de Dokploy.
2. Haz clic en **Projects** ➔ **Create Project** y llámalo por ejemplo: `Plataforma GPS`.
3. Entra al proyecto, haz clic en **Create Service** y elige **PostgreSQL** *(recomendado para millones de posiciones GPS; aunque abajo también te dejamos los datos exactos si eliges MySQL/MariaDB)*.
4. Rellena el formulario de PostgreSQL en Dokploy:
   - **Name:** `traccar-db`
   - **Database Name:** `traccar`
   - **Database User:** `traccar`
   - **Password:** *(Genera o escribe una contraseña fuerte sin símbolos raros como `&` o espacios, ej: `TraccarProd2026Segura`)*
   - **Docker Image:** `postgres:17-alpine` (o la que Dokploy sugiera por defecto, ej. `postgres:16` / `17`).
5. Una vez creado el servicio `traccar-db`, entra en él y pulsa el botón **Deploy** (o **Start**) y espera a que el punto se ponga **Verde (Running)**.

### ¿De dónde saco los datos para conectar Traccar a esta Base de Datos?
Dentro del servicio `traccar-db` en Dokploy, mira la sección **Internal Credentials / Connection**:
- Verás un campo llamado **Internal Host** (por ejemplo, algo parecido a `plataforma-gps-traccar-db-abc123`).
- Verás el **Internal Port**: `5432` (en PostgreSQL) o `3306` (en MySQL).
- **¡NUNCA necesitas activar "External Port" para conectar Traccar!** Como Traccar y `traccar-db` viven ambos dentro de Dokploy, comparten la red privada `dokploy-network` y se comunican a máxima velocidad usando ese **Internal Host**, manteniendo tu base de datos 100% invisible y protegida frente a hackers en Internet.

> **Anótate tu `Internal Host`**, lo usaremos en el Paso 3.

---

## 3. PASO 2: Crear el Servicio de Traccar en Dokploy

En Dokploy tienes **dos caminos** para crear Traccar dentro de tu proyecto `Plataforma GPS`. Elige según tu necesidad:

---

### Camino A (Recomendado ⭐): Integrar tu repositorio de GitHub (`traccar-lab2.1`) y correrlo directo desde `Dockerfile`
*(Cada vez que hagas `git push` a tu repositorio, Dokploy compilará y actualizará producción automáticamente sin caída).*

1. **Paso único en tu PC:** Sube a tu GitHub los archivos **[`../../Dockerfile`](../../Dockerfile)** y **[`../../.dockerignore`](../../.dockerignore)** que ya están en la raíz del proyecto:
   ```bash
   git add Dockerfile .dockerignore
   git commit -m "feat: add root production Dockerfile and .dockerignore for Dokploy"
   git push origin master
   ```
2. En tu proyecto de Dokploy, haz clic en **Create Service** ➔ **`Application`**, y llámalo `traccar-server` (o `traccar-gps-2` si es una segunda instancia).
3. En la pestaña **`General`** configúralo exactamente así:
   - **Deploy Settings:** Activa el interruptor **`Autodeploy` (`ON`)** y deja `Clean Cache` apagado.
   - **Provider:** Selecciona la pestaña **`Github`**:
     - **Github Account:** Tu cuenta conectada (ej. `github 1` / `joseph19993d`).
     - **Repository:** `traccar-lab2.1`
     - **Branch:** **`master`** *(verifica que diga `master`, que es la rama real de este repo)*.
     - **Build Path:** `/`
     - **Trigger Type:** `On Push`
     - **Watch Paths:** *(dejar vacío)*
     - **`Enable Submodules`:** **APAGADO (`OFF`)** *(¡Muy importante! Dejarlo apagado evita el error del submódulo relativo `../traccar-web.git`, y nuestro `Dockerfile` raíz descarga y compila el frontend automáticamente)*.
     - Pulsa **Save**.
   - **Build Type:**
     - Marca **`Dockerfile`**.
     - **Docker File:** `Dockerfile` *(el valor por defecto que viene en Dokploy)*.
     - **Docker Context Path:** *(dejar vacío, por defecto es `.`)*.
     - Pulsa **Save**.
   > **⚠️ ADVERTENCIA:** Nunca apuntes **Docker File** a `docker/Dockerfile.alpine` ni `docker/Dockerfile.debian` (esos requieren un `.zip` previo). Déjalo siempre en **`Dockerfile`** (el de la raíz).
4. En la pestaña **`Environment`** (del servicio `Application`):
   - En **`Environment Settings`**, pega las variables **nativas de Traccar** (porque al usar `Dockerfile` sin `docker-compose.yml`, Dokploy las inyecta directo al proceso Java):
     ```env
     CONFIG_USE_ENVIRONMENT_VARIABLES=true
     DATABASE_DRIVER=org.postgresql.Driver
     DATABASE_URL=jdbc:postgresql://<INTERNAL_HOST_DE_DOKPLOY>:5432/traccar
     DATABASE_USER=traccar
     DATABASE_PASSWORD=<TU_PASSWORD>
     WEB_PORT=8082
     WEB_URL=https://gps.tudominio.com
     MEDIA_PATH=/opt/traccar/media
     WEB_MCP_ENABLE=true
     JAVA_OPTS=-Xms256m -Xmx1024m
     ```
   - En **`Build-time Arguments`** (abajo en la misma pantalla): déjalo **vacío** *(solo si algún día tienes tu propio repositorio personalizado del frontend React, puedes pasar ahí `TRACCAR_WEB_REPO=https://github.com/tu-usuario/traccar-web.git` y `TRACCAR_WEB_BRANCH=master`)*.
   - Pulsa **Save**.

---

### Camino B: No modificaste el código Java y quieres usar la Imagen Oficial lista (despliega en 20 segundos)
1. En tu proyecto de Dokploy, haz clic en **Create Service** ➔ **Application**, y llámalo `traccar-server`.
2. En la pestaña **General** ➔ sección **Provider**:
   - Selecciona **Docker**.
   - En **Docker Image**, escribe: `traccar/traccar:latest` (o una versión fija como `traccar/traccar:6.18.1` cuando esté publicada).

*(Nota: Si prefieres desplegar Base de Datos + Traccar juntos en un solo YAML sin usar el módulo Database de Dokploy, al final de esta guía tienes la **Alternativa con Servicio Compose** usando [`docker-compose.dokploy.yml`](./docker-compose.dokploy.yml)).*

---

## 4. PASO 3: Conectar la Base de Datos (Pestaña `Environment` en Dokploy)

Entra a tu aplicación `traccar-server` en Dokploy ➔ pestaña **Environment**.

Pega el siguiente bloque reemplazando `<INTERNAL_HOST_DE_DOKPLOY>` por el **Internal Host** que copiaste en el Paso 1, y `<TU_PASSWORD>` por la clave de tu base de datos:

### Si creaste PostgreSQL en Dokploy (Recomendado):
```env
CONFIG_USE_ENVIRONMENT_VARIABLES=true
DATABASE_DRIVER=org.postgresql.Driver
DATABASE_URL=jdbc:postgresql://<INTERNAL_HOST_DE_DOKPLOY>:5432/traccar
DATABASE_USER=traccar
DATABASE_PASSWORD=<TU_PASSWORD>
MEDIA_PATH=/opt/traccar/media
WEB_URL=https://gps.tudominio.com
WEB_MCP_ENABLE=true
```
*(Ejemplo real de cómo queda `DATABASE_URL`: `jdbc:postgresql://plataforma-gps-traccar-db-x9k2m1:5432/traccar`).*

### Si en cambio creaste MySQL en Dokploy:
```env
CONFIG_USE_ENVIRONMENT_VARIABLES=true
DATABASE_DRIVER=com.mysql.cj.jdbc.Driver
DATABASE_URL=jdbc:mysql://<INTERNAL_HOST_DE_DOKPLOY>:3306/traccar?zeroDateTimeBehavior=round&serverTimezone=UTC&allowPublicKeyRetrieval=true&useSSL=false&allowMultiQueries=true&rewriteBatchedStatements=true&autoReconnect=true&useUnicode=yes&characterEncoding=UTF-8&sessionVariables=sql_mode=''
DATABASE_USER=traccar
DATABASE_PASSWORD=<TU_PASSWORD>
MEDIA_PATH=/opt/traccar/media
WEB_URL=https://gps.tudominio.com
```

Haz clic en **Save** para guardar las variables de entorno.

> **¿Tengo que crear las tablas a mano?**
> **No.** La primera vez que Traccar arranque y se conecte a la base de datos vacía, **Liquibase creará automáticamente las 52 tablas (`tc_users`, `tc_devices`, `tc_positions`, etc.)** en unos segundos.

---

## 5. PASO 4: Configurar Dominio HTTPS, Volúmenes y Puertos GPS en Dokploy

Antes de pulsar *Deploy*, configura estas 3 secciones en tu servicio `traccar-server`:

### 5.1. Configurar el Dominio Web y SSL (Pestaña `Domains`)
1. Asegúrate de que en tu proveedor DNS (Cloudflare/Namecheap/etc.) tu subdominio `gps.tudominio.com` tenga un registro `A` apuntando a la IP pública del VPS donde está Dokploy *(con la nube de Cloudflare en Gris / DNS Only si usarás ese mismo dominio para los GPS)*.
2. En Dokploy ➔ `traccar-server` ➔ pestaña **Domains** ➔ **Add Domain**:
   - **Host:** `gps.tudominio.com`
   - **Path:** `/`
   - **Container Port:** **`8082`** *(¡Importantísimo! Dokploy suele poner `3000` o `80` por defecto; cámbialo sí o sí a **`8082`**)*.
   - **HTTPS:** Activado (`ON`).
   - **Certificate:** `Let's Encrypt`.
3. Guarda.
   > **Ventaja de Traefik en Dokploy:** Traefik soporta **WebSockets (`wss://gps.tudominio.com/api/socket`) automáticamente** sin tener que tocar archivos de Nginx.

### 5.2. Configurar Volúmenes Persistentes (Pestaña `Advanced` ➔ `Volumes / Mounts`)
En Docker, cada vez que haces un nuevo *Deploy*, el contenedor viejo se destruye y nace uno nuevo. La base de datos ya está a salvo en su propio servicio `traccar-db`, pero para no perder los **logs** ni las **fotos/íconos/videos** de los vehículos, agrega 2 volúmenes:

1. Haz clic en **Add Volume / Mount**:
   - **Type:** `Volume` (Docker Volume)
   - **Volume Name:** `traccar-media`
   - **Mount Path (Container):** `/opt/traccar/media`
2. Haz clic en **Add Volume / Mount** otra vez:
   - **Type:** `Volume`
   - **Volume Name:** `traccar-logs`
   - **Mount Path (Container):** `/opt/traccar/logs`

### 5.3. Abrir los Puertos de los GPS Físicos (Pestaña `Advanced` ➔ `Ports`)
Recuerda: los rastreadores GPS físicos necesitan conectarse directo por TCP/UDP.
1. Ve a **Advanced** ➔ **Ports** ➔ **Add Port**.
2. Agrega **únicamente** los puertos de los modelos de GPS que uses (nunca metas 500 puertos):
   - **App Traccar Client / OsmAnd:** Published Port `5055` ➔ Target Port `5055` ➔ Protocol `TCP`. *(Nota: Traccar Client también puede funcionar directo hacia `https://gps.tudominio.com` sin puerto gracias al `/client-proxy` de Traccar)*.
   - **Teltonika:** Published `5027` ➔ Target `5027` (`TCP`) y otro igual en `UDP` si usas UDP.
   - **Concox / Jimi GT06:** Published `5023` ➔ Target `5023` (`TCP`).
   - **Sinotrack H02:** Published `5013` ➔ Target `5013` (`TCP` y `UDP`).
   - **Coban GPS103:** Published `5001` ➔ Target `5001` (`TCP` y `UDP`).
   - **Queclink GL200/GV300:** Published `5004` ➔ Target `5004` (`TCP` y `UDP`).
3. **No olvides el Firewall del VPS:** Entra por SSH a tu servidor de Dokploy (o al panel de Hetzner / AWS / DigitalOcean / Hostinger) y asegúrate de que esos puertos (`5027`, `5023`, `5055`, etc.) estén permitidos en el firewall del servidor (`ufw allow 5027/tcp`, etc.).

---

## 6. PASO 5: ¡Desplegar y Crear tu Cuenta Administrador!

1. Ve a la pestaña **General** de `traccar-server` y pulsa **Deploy**.
2. Abre la pestaña **Logs** (Build Logs y luego Container Logs):
   - Si usaste el Camino A (desde código GitHub), verás cómo Gradle compila Java y Node compila el panel web (~3–5 minutos la primera vez, luego usa caché).
   - Al arrancar el contenedor, verás que Liquibase crea las tablas y finalmente aparece `Started Server@...`.
3. Abre en tu navegador: **`https://gps.tudominio.com`**
4. Haz clic en **Registrarse (Register)** y crea tu usuario: **ese primer usuario registrado queda automáticamente como Administrador General** de tu plataforma Traccar.
5. *(Recomendado en Producción)* Una vez dentro, ve a **Ajustes (Settings) ➔ Servidor (Server) ➔ Permisos** y **desmarca la casilla "Registro" (Registration)** para que ningún desconocido en Internet pueda registrarse solo en tu servidor.

---

## 7. Alternativa en Dokploy: Desplegar Todo con un Servicio `Compose`

Si en lugar de crear `Database` y `Application` por separado prefieres usar un servicio **Compose** en Dokploy:

1. En tu proyecto de Dokploy, haz clic en **Create Service** ➔ **Compose** (tipo `Docker Compose`).
2. Elige **Raw** (pegar YAML directamente) o conéctalo a tu GitHub apuntando a `despliegues/03-dokploy/docker-compose.dokploy.yml`.
3. Copia el contenido de **[`docker-compose.dokploy.yml`](./docker-compose.dokploy.yml)**.
4. En la pestaña **Environment** del Compose en Dokploy define:
   ```env
   DB_PASSWORD=TuPasswordSuperFuerte2026
   PUBLIC_WEB_URL=https://gps.tudominio.com
   ```
5. En la pestaña **Domains** del Compose en Dokploy:
   - Selecciona el servicio **`traccar`**, pon tu dominio `gps.tudominio.com`, **Container Port `8082`** y activa **HTTPS (Let's Encrypt)**.
6. Pulsa **Deploy**.

---

## 8. Solución de Problemas Típicos en Dokploy (Troubleshooting)

| Síntoma en Dokploy | Causa Exacta | Cómo Solucionarlo |
|---|---|---|
| **Error `502 Bad Gateway` al abrir `https://gps.tudominio.com`** | 1) Pusiste puerto `80` o `3000` en *Domains* en vez de `8082`.<br>2) Traccar acaba de arrancar y sigue creando las 52 tablas en Liquibase (tarda ~20 seg la primera vez).<br>3) Falló la conexión a la BD y el contenedor se reinicia. | 1) Verifica en **Domains** que Container Port sea **`8082`**.<br>2) Revisa la pestaña **Logs** del contenedor `traccar-server`. |
| **En los Logs sale `Connection refused` o `UnknownHostException` hacia la BD** | Pusiste `localhost` en `DATABASE_URL`, o copiaste el *External Host* en vez del *Internal Host*, o `traccar-db` está apagado. | En Dokploy nunca es `localhost`. Copia el **Internal Host** exacto del servicio Database en Dokploy y verifica que la BD esté en verde (*Running*). |
| **El build desde GitHub falla con `traccar-other-.zip not found`** | Dejaste el Dockerfile apuntando a `docker/Dockerfile.alpine`. | Cambia **Dockerfile Path** a `despliegues/01-local-windows-docker/Dockerfile.desde-codigo`. |
| **El panel web carga bien por HTTPS, pero mi GPS físico no aparece en línea** | 1) No agregaste el puerto TCP/UDP del GPS en `Advanced -> Ports`.<br>2) El Firewall del proveedor VPS (AWS, Hetzner, UFW) bloquea ese puerto.<br>3) Tienes la nube naranja de Cloudflare encendida y apuntaste el GPS al dominio. | 1) Mapea el puerto en Dokploy.<br>2) Ábrelo en el firewall del VPS.<br>3) Configura el GPS apuntando a la **IP numérica pública del VPS** + puerto (ej. `203.0.113.50:5027`) y con el `Unique ID` (IMEI exacto) registrado en el panel web. |
| **En los Logs sale `Database is in a locked state (DATABASECHANGELOGLOCK)`** | Reiniciaste o mataste el contenedor justo a mitad de la primera migración de Liquibase. | Entra a tu BD en Dokploy y ejecuta esta consulta SQL:<br>`UPDATE DATABASECHANGELOGLOCK SET locked = 0;` y reinicia Traccar. |
