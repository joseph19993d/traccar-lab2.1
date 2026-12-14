# Guía Definitiva de Despliegue de Traccar en Dokploy (`guia.md`)

Esta guía está escrita **desde cero, paso a paso y sin saltarse ningún detalle**, pensada para desplegar **Traccar** en un servidor con **Dokploy** cuando ya puedes tener otras aplicaciones corriendo en ese mismo servidor.

Aquí aprenderás exactamente:
1. **Cómo verificar qué puertos están libres u ocupados** en el servidor de Dokploy y **qué hacer cuando un puerto ya está ocupado o bloqueado**.
2. **Cómo crear y configurar la Base de Datos aparte** (PostgreSQL o MySQL, dentro de Dokploy o en otro servidor externo).
3. **Cómo decirle a Traccar cuál es su Base de Datos y cuál es su URL de servidor**.
4. **Cómo funciona el manejo de Variables de Entorno (`Environment`) por interfaz en Dokploy** y **cómo deben estar configurados el `Dockerfile` y el `docker-compose.yml`** para que realmente lean esas variables sin fallar.
5. **Cómo probar de punta a punta** que el panel HTTPS, la base de datos y los puertos GPS quedaron funcionando.

---

## FASE 1: Verificar Puertos Disponibles, Abiertos y Qué Hacer si Están Ocupados

En un VPS donde corre Dokploy suelen convivir varios proyectos (APIs, bases de datos, paneles, otro Traccar, etc.). Antes de desplegar, **siempre debemos revisar qué puertos están libres**.

### 1.1. ¿Qué puertos usa Traccar normalmente?
- **Puerto Web / API / WebSocket:** `8082` (interno del contenedor).
- **Puerto de Base de Datos:** `5432` (PostgreSQL) o `3306` (MySQL).
- **Puertos de Rastreadores GPS (TCP y/o UDP):** Del `5001` al `5269` según la marca del GPS. Ejemplos más usados:
  - `5055` ➔ OsmAnd / App móvil *Traccar Client*
  - `5027` ➔ Teltonika (FMB920, FMC130, etc.)
  - `5023` ➔ Concox / Jimi IoT (GT06N, VL01, VL03)
  - `5013` ➔ Sinotrack (ST-901 / H02)
  - `5004` ➔ Queclink (GL200, GL300, GV300)
  - `5001` ➔ Coban (GPS103 / TK103A)
  - `5130` ➔ JT808 / `5263` ➔ JT1078 (Video)

---

### 1.2. Cómo verificar en el servidor de Dokploy si un puerto está LIBRE u OCUPADO

Conéctate por **SSH** al servidor Linux donde tienes instalado Dokploy (o abre la pestaña **Terminal / Server Terminal** dentro del panel de Dokploy) y ejecuta estos comandos:

#### A) Ver todos los puertos que están ocupados actualmente en Linux:
```bash
sudo ss -tulnp
```
*(Significado: `-t` TCP, `-u` UDP, `-l` escuchando, `-n` números de puerto, `-p` qué programa lo ocupa).*

#### B) Consultar un puerto específico (ejemplo: ¿está libre el `5027` o el `8082`?):
```bash
sudo ss -tulnp | grep ':5027 '
sudo ss -tulnp | grep ':8082 '
```
- **Si NO devuelve nada (sale en blanco):** ¡Excelente! **El puerto está LIBRE y disponible.**
- **Si devuelve una línea (ej. `LISTEN ... 0.0.0.0:5027 ... users:(("docker-proxy",pid=1234))`):** **El puerto YA ESTÁ OCUPADO** por otro programa o contenedor.

#### C) Saber exactamente QUÉ contenedor de Docker/Dokploy te está ocupando ese puerto:
```bash
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Ports}}" | grep 5027
```
Eso te dirá el nombre exacto del servicio en Dokploy que está usando ese puerto.

---

### 1.3. ¿Qué hacer si un puerto NO está disponible (ya está ocupado)?

Tienes **solución para los 3 casos** sin tener que apagar tus otros proyectos:

#### Caso 1: El puerto `8082` (Web de Traccar) ya está ocupado en el VPS
- **¡Buena noticia en Dokploy!** En Dokploy **NO necesitas publicar el puerto `8082` hacia el servidor VPS**.
- ¿Por qué? Porque cada contenedor tiene su propia IP privada dentro de `dokploy-network`. Puedes tener 5 contenedores distintos usando el puerto `8082` *por dentro*, y **no chocan entre sí** siempre y cuando **NO** agregues `8082` en la sección `Ports`, sino que lo conectes únicamente en la pestaña **`Domains`** (`gps.tudominio.com` ➔ `Container Port: 8082`). Traefik hablará directo con el contenedor por su red interna.
- *¿Y si por alguna razón sí quieres cambiar el puerto interno `8082` de Traccar a otro (ej. `8095`)?*
  Solo agregas en **Environment** de Dokploy:
  ```env
  WEB_PORT=8095
  ```
  Y en la pestaña **Domains** pones `Container Port: 8095`.

#### Caso 2: El puerto `5432` (Postgres) o `3306` (MySQL) ya está ocupado en el VPS
- **Tampoco hay ningún problema.** Cuando creas una Base de Datos en Dokploy, por defecto su **External Port** está vacío (apagado), y solo escucha dentro de `dokploy-network`. Puedes tener 10 bases de datos PostgreSQL en Dokploy al mismo tiempo y todas usan el puerto `5432` internamente en su propio `Internal Host` sin chocar jamás.
- Si además quieres conectarte desde tu PC con DBeaver/pgAdmin, en el campo **External Port** de esa BD en Dokploy simplemente escribes un puerto libre como `5433` o `15432`.

#### Caso 3: Un puerto de GPS (ej. `5027` de Teltonika o `5055` de OsmAnd) ya está ocupado en el VPS
Aquí el GPS físico desde la calle sí necesita entrar por un puerto público del VPS. Si `5027` ya está ocupado (por ejemplo, porque tienes otro Traccar de pruebas en el mismo servidor), tienes **dos formas** de resolverlo:

- **Forma A (La más fácil y recomendada — Redirección de Puerto Externo en Docker):**
  1. Buscas un puerto libre en el VPS, por ejemplo el **`6027`** (`sudo ss -tulnp | grep ':6027 '` ➔ vacío).
  2. En Dokploy mapeas:
     - **Published Port (Externo del VPS):** `6027`
     - **Target Port (Interno del contenedor Traccar):** `5027`
     *(En YAML sería `"6027:5027"` o con nuestro `docker-compose.db-aparte.yml` solo pones la variable `PORT_TELTONIKA=6027` en la interfaz Environment de Dokploy).*
  3. En tus aparatos GPS físicos Teltonika configuras la IP del VPS y el puerto **`6027`**.
  4. **¿Qué ocurre?** El GPS manda los datos al `6027` del VPS, Docker se los pasa automáticamente al `5027` interno de Traccar, y Traccar los decodifica perfecto sin tocar código ni base de datos.

- **Forma B (Cambiar el puerto interno del protocolo dentro de Traccar):**
  - Si aún **no** has arrancado Traccar por primera vez con esa BD, puedes definir en **Environment**:
    ```env
    TELTONIKA_PORT=6027
    ```
    *(Al arrancar por primera vez, Traccar guarda ese puerto en la tabla `tc_protocols`).*
  - Si Traccar **ya había arrancado antes**, recuerda que Traccar 6.18 guarda los puertos de los 269 protocolos en la tabla SQL `tc_protocols`: puedes cambiarlo en vivo desde el panel web de Admin / API (`PUT /api/protocols/{id}`) o en la tabla `tc_protocols`, y publicar `6027:6027` en Dokploy.

---

### 1.4. Cómo verificar si los puertos están ABIERTOS hacia Internet (Los 3 Candados)

Que un puerto esté escuchando en Docker **no basta** si un firewall externo lo tapa. Para que un GPS de la calle llegue a Dokploy, el puerto debe cruzar **3 candados**:

1. **Candado 1 — Firewall del Proveedor Cloud (Panel Web de AWS / Hetzner / Hostinger / DigitalOcean / Oracle):**
   Entra al panel donde compraste el VPS ➔ sección *Firewall / Security Groups* y abre `TCP` y `UDP` para tus puertos GPS (ej. `5027`, `5023`, `5055`) + `80` y `443` TCP.
2. **Candado 2 — Firewall interno de Linux (`ufw`):**
   En la terminal SSH del VPS verifica con `sudo ufw status`. Si está `active`, abre tus puertos:
   ```bash
   sudo ufw allow 5055/tcp
   sudo ufw allow 5027/tcp
   sudo ufw allow 5027/udp
   sudo ufw allow 5023/tcp
   ```
3. **Candado 3 — Mapeo de Puertos en el Servicio de Dokploy (`Ports`):**
   Que el puerto esté agregado en tu servicio de Traccar en Dokploy y el contenedor esté en estado `Running` (verde).

#### Prueba real desde tu PC Windows (PowerShell) para confirmar que el puerto ya está abierto al mundo:
Una vez desplegado Traccar, abre **PowerShell en tu PC Windows** (fuera del VPS) y ejecuta:
```powershell
Test-NetConnection -ComputerName IP_PUBLICA_DE_TU_VPS -Port 5027
```
Si dice **`TcpTestSucceeded : True`**, ¡el puerto está 100% abierto, disponible y escuchando desde Internet!

---

## FASE 2: Configurar la Base de Datos Aparte

Nunca metas la base de datos dentro del mismo contenedor de Traccar. Configurar la BD **aparte** te permite actualizar o reiniciar Traccar cien veces sin arriesgar ni un solo dato histórico y programar backups independientes.

### Opción 2A (Recomendada): Crear la Base de Datos Aparte dentro del propio Dokploy
1. En Dokploy, entra a tu Proyecto (o incluso puedes tener un proyecto separado llamado `Bases de Datos`, porque todos comparten la red interna `dokploy-network`).
2. Haz clic en **Create Service** ➔ elige **PostgreSQL** *(recomendado)* o **MySQL / MariaDB**.
3. Completa los datos:
   - **Name:** `db-traccar`
   - **Database Name:** `traccar`
   - **Database User:** `traccar_user` *(en MySQL)* / en PostgreSQL pones `traccar_user`
   - **Password:** Escribe una clave segura usando solo letras, números y guiones (evita caracteres especiales como `#`, `&`, `?`, `@` o espacios para que no rompan ninguna URL de conexión), por ejemplo: `ClaveSeguraTraccar2026`.
   - **Docker Image:** `postgres:17-alpine` (si elegiste PostgreSQL) o `mysql:lts` (si elegiste MySQL).
4. Entra al servicio `db-traccar` recién creado y haz clic en **Deploy / Start**. Espera a que aparezca en **Verde (`Running`)**.
5. **Copia las credenciales internas:**
   En la pantalla principal de `db-traccar` dentro de Dokploy, busca el recuadro **Internal Credentials**:
   - **Internal Host:** Verás un nombre único generado por Dokploy, algo como `mi-proyecto-db-traccar-k8p2x9`. **Cópialo exacto.**
   - **Internal Port:** `5432` (PostgreSQL) o `3306` (MySQL).
   - *(Deja **External Port** vacío para que nadie desde Internet pueda atacar tu base de datos).*

### Opción 2B: Tu Base de Datos está en OTRO Servidor Externo (Otro VPS, AWS RDS, Supabase, Neon, etc.)
Si tu BD ni siquiera vive en el servidor de Dokploy, sino en otro servidor aparte:
1. Crea allí una base de datos vacía llamada `traccar` con codificación `UTF8` (`utf8mb4` en MySQL).
2. En el firewall de ese servidor de base de datos, **autoriza únicamente la IP pública de tu VPS de Dokploy** al puerto `5432` (o `3306`).
3. Anota la **IP o Dominio externo** de esa BD (ej. `db.miempresa.com` o `198.51.100.20`), el puerto, el usuario y la contraseña.

---

## FASE 3: Cómo Funciona el Manejo de `Environment` en Dokploy y Cómo Preparar los Archivos Docker

Aquí hay un detalle técnico **importantísimo** de Dokploy que debes conocer para que las variables de entorno siempre funcionen a la primera.

### 3.1. ¿Cómo le decimos a Traccar cuál es su Base de Datos y cuál es el Servidor?

Cuando Traccar arranca, ejecuta `java -jar tracker-server.jar conf/traccar.xml`.
El archivo `conf/traccar.xml` que viene dentro de la imagen apunta por defecto a una base de datos de prueba en archivo (`H2`).

**¿Cómo le ordenamos a Traccar ignorar H2 y conectarse a nuestra Base de Datos aparte usando la interfaz de Dokploy?**
En el código fuente de este repo ([`Config.java`](../../src/main/java/org/traccar/config/Config.java)), Traccar revisa primero si existe esta variable maestra:

```env
CONFIG_USE_ENVIRONMENT_VARIABLES=true
```

Cuando esa variable está en `true`, **toda variable que pongas en la pestaña `Environment` de Dokploy sobrescribe automáticamente al archivo `traccar.xml`**, sin necesidad de entrar al contenedor ni editar archivos XML.

Las variables exactas que le dicen al programa **cuál es la BD** y **cuál es la dirección pública del servidor** son:

1. **`DATABASE_DRIVER`**: Le dice a Java qué motor SQL usar:
   - PostgreSQL / TimescaleDB: `org.postgresql.Driver`
   - MySQL: `com.mysql.cj.jdbc.Driver`
   - MariaDB: `org.mariadb.jdbc.Driver`
2. **`DATABASE_URL`**: Es la dirección completa (JDBC) donde vive la BD aparte:
   - Formato PostgreSQL: `jdbc:postgresql://HOST_DE_LA_BD:5432/NOMBRE_BD`
   - Formato MySQL: `jdbc:mysql://HOST_DE_LA_BD:3306/NOMBRE_BD?zeroDateTimeBehavior=round&serverTimezone=UTC&allowPublicKeyRetrieval=true&useSSL=false&allowMultiQueries=true&rewriteBatchedStatements=true&autoReconnect=true&useUnicode=yes&characterEncoding=UTF-8&sessionVariables=sql_mode=''`
   *(Si tu BD está en un servidor externo en la nube que exige conexión cifrada SSL, en PostgreSQL agregas `?sslmode=require` al final, o en MySQL cambias `useSSL=false` por `useSSL=true`).*
3. **`DATABASE_USER`** y **`DATABASE_PASSWORD`**: Usuario y contraseña de esa BD.
4. **`WEB_URL`**: Le dice a Traccar cuál es su propia URL pública (ej. `https://gps.tudominio.com`). Traccar la usa para armar los enlaces en correos de recuperación de contraseña, notificaciones, enlaces compartidos y OpenID/MCP.

> **⚠️ OJO con los nombres de las variables:** En Traccar **NO** se escribe `TRACCAR_DATABASE_URL`, sino directamente **`DATABASE_URL`** (los puntos `.` de las propiedades de Traccar se cambian por `_` en mayúsculas: `database.url` ➔ `DATABASE_URL`, `web.url` ➔ `WEB_URL`, `web.port` ➔ `WEB_PORT`).

---

### 3.2. ¡CUIDADO! Diferencia en cómo Dokploy inyecta la pestaña `Environment` según el tipo de servicio

Dokploy tiene su propio panel **Environment** en la interfaz web (e incluso variables compartidas por proyecto `${{project.NOMBRE_VAR}}`), **PERO actúa diferente según elijas `Application` o `Compose`**:

#### Si despliegas en Dokploy como **`Application`** (Con `Dockerfile` o Imagen Docker):
- Todo lo que escribes en la pestaña **Environment** de la interfaz de Dokploy **se inyecta directamente dentro del contenedor** al arrancar.
- **¿Qué ajustamos en nuestro [`Dockerfile.desde-codigo`](../01-local-windows-docker/Dockerfile.desde-codigo) para Dokploy?**
  Ya dejamos preconfigurada adentro la línea:
  ```dockerfile
  ENV CONFIG_USE_ENVIRONMENT_VARIABLES=true
  ```
  Así el contenedor ya viene preparado de fábrica para obedecer a la interfaz **Environment** de Dokploy, y **no** tiene ninguna contraseña ni URL quemada en el código: todo lo controlas 100% desde el panel de Dokploy.

#### Si despliegas en Dokploy como **`Compose`** (`docker-compose.yml`):
- **¡Trampa clásica de Dokploy!** En un servicio tipo `Compose`, lo que escribes en la pestaña **Environment** de Dokploy **NO entra automáticamente al contenedor**: Dokploy solo crea un archivo oculto `.env` junto al `docker-compose.yml` en el servidor.
- Si tu `docker-compose.yml` no tiene `env_file: [.env]` o `VARIABLE: ${VARIABLE}`, ¡el contenedor arranca sin leer tus variables de la interfaz de Dokploy!
- **Solución ya lista:** Preparamos especialmente el archivo **[`docker-compose.db-aparte.yml`](./docker-compose.db-aparte.yml)** en esta misma carpeta. Ese archivo incluye **`env_file: - .env`** y mapea `${DATABASE_URL}`, `${DATABASE_USER}`, `${DATABASE_PASSWORD}`, `${WEB_URL}` e incluso variables para cambiar puertos ocupados (`${PORT_TELTONIKA:-5027}:5027`) directamente desde la interfaz **Environment** de Dokploy sin tener que tocar el archivo YAML.

---

## FASE 4: Despliegue Paso a Paso en la Interfaz de Dokploy

Ya tienes los puertos verificados y tu Base de Datos aparte encendida (`Running`). Ahora sigue estos pasos exactos en Dokploy:

### Paso 1: Crear el Servicio de Traccar

Tienes dos opciones (ambas funcionan excelente con tu BD aparte; **`Application`** suele ser la más cómoda en Dokploy):

- **Opción 1 — Como `Application` compilando este repositorio de GitHub (`traccar-lab2.1`):**
  1. Clic en **Create Service** ➔ **Application** ➔ Nombre: `traccar-app`.
  2. En **General ➔ Provider**: Selecciona **GitHub**, elige tu repo `traccar-lab2.1` y tu rama.
  3. En **Build Type**: Elige **`Dockerfile`**.
  4. En **Dockerfile Path**: Escribe exactamente:
     ```text
     despliegues/01-local-windows-docker/Dockerfile.desde-codigo
     ```
  5. En **Docker Context Path**: Escribe `.` (un punto).
  *(Nota: Si no quieres compilar desde GitHub sino usar la imagen oficial directa, en Provider elige **Docker** y escribe `traccar/traccar:latest`).*

- **Opción 2 — Como `Compose` usando el archivo preparado para BD aparte:**
  1. Clic en **Create Service** ➔ **Compose** ➔ Nombre: `traccar-compose`.
  2. Conecta tu repo GitHub y pon en **Compose Path**: `despliegues/03-dokploy/docker-compose.db-aparte.yml` (o elige **Raw** y pega el contenido de [`docker-compose.db-aparte.yml`](./docker-compose.db-aparte.yml)).

---

### Paso 2: Configurar las Variables en la Pestaña `Environment` de Dokploy

1. Entra a tu servicio de Traccar en Dokploy y haz clic en la pestaña **Environment**.
2. Pega tus variables reemplazando los valores de ejemplo por los de tu BD aparte:

#### Plantilla Lista para PostgreSQL Aparte:
```env
CONFIG_USE_ENVIRONMENT_VARIABLES=true
DATABASE_DRIVER=org.postgresql.Driver
DATABASE_URL=jdbc:postgresql://PEGA_AQUI_TU_INTERNAL_HOST_O_IP:5432/traccar
DATABASE_USER=traccar_user
DATABASE_PASSWORD=ClaveSeguraTraccar2026
WEB_PORT=8082
WEB_URL=https://gps.tudominio.com
MEDIA_PATH=/opt/traccar/media
WEB_MCP_ENABLE=true
```

#### (O Plantilla Lista para MySQL Aparte):
```env
CONFIG_USE_ENVIRONMENT_VARIABLES=true
DATABASE_DRIVER=com.mysql.cj.jdbc.Driver
DATABASE_URL=jdbc:mysql://PEGA_AQUI_TU_INTERNAL_HOST_O_IP:3306/traccar?zeroDateTimeBehavior=round&serverTimezone=UTC&allowPublicKeyRetrieval=true&useSSL=false&allowMultiQueries=true&rewriteBatchedStatements=true&autoReconnect=true&useUnicode=yes&characterEncoding=UTF-8&sessionVariables=sql_mode=''
DATABASE_USER=traccar_user
DATABASE_PASSWORD=ClaveSeguraTraccar2026
WEB_PORT=8082
WEB_URL=https://gps.tudominio.com
MEDIA_PATH=/opt/traccar/media
WEB_MCP_ENABLE=true
```

*(Opcional si usas `docker-compose.db-aparte.yml` y en la Fase 1 descubriste que algún puerto GPS estaba ocupado en el VPS, por ejemplo el `5027` ocupado y el `6027` libre: simplemente añade aquí mismo una línea extra `PORT_TELTONIKA=6027` y listo).*

3. Haz clic en **Save** (Guardar).
   > **Tip de Dokploy:** Si guardas la contraseña en las variables compartidas del Proyecto en Dokploy (ej. `DB_PASS`), aquí en la pestaña *Environment* puedes referenciarla como `DATABASE_PASSWORD=${{project.DB_PASS}}`.

---

### Paso 3: Configurar el Dominio HTTPS (Pestaña `Domains`)

1. Ve a la pestaña **Domains** ➔ **Add Domain**:
   - *(Si estás en modo Compose, selecciona el servicio `traccar`)*.
   - **Host:** `gps.tudominio.com` *(ya debe apuntar por DNS Tipo `A` a la IP de tu servidor Dokploy)*.
   - **Path:** `/`
   - **Container Port:** **`8082`** *(o el número que hayas puesto en `WEB_PORT`)*.
   - **HTTPS:** Activado (`ON`).
   - **Certificate Provider:** `Let's Encrypt`.
2. Guarda.

---

### Paso 4: Montar Carpetas Persistentes y Puertos GPS (Si usaste `Application`)

*(Si usaste `docker-compose.db-aparte.yml`, los volúmenes y puertos ya vienen declarados en el YAML; si usaste `Application`, agrégales aquí en la interfaz de Dokploy)*:

1. **Volúmenes (`Advanced` ➔ `Volumes / Mounts`):**
   - Agrega un **Volume** llamado `traccar-logs` montado en Container Path: `/opt/traccar/logs`
   - Agrega un **Volume** llamado `traccar-media` montado en Container Path: `/opt/traccar/media`
2. **Puertos GPS (`Advanced` ➔ `Ports`):**
   - Agrega únicamente los puertos que verificaste libres en la Fase 1:
     - Ejemplo OsmAnd: `Published: 5055` ➔ `Target: 5055` (`TCP`)
     - Ejemplo Teltonika: `Published: 5027` ➔ `Target: 5027` (`TCP`) y otro para `UDP` *(o `Published: 6027` ➔ `Target: 5027` si el 5027 estaba ocupado)*.
     - Ejemplo GT06: `Published: 5023` ➔ `Target: 5023` (`TCP`).

---

### Paso 5: Desplegar y Confirmar en los Logs que Conectó a la BD Aparte

1. Ve a **General** y haz clic en **Deploy**.
2. Abre la pestaña **Logs** del contenedor:
   - **Señal de éxito #1 (Conectó a tu BD aparte):** Verás líneas de `liquibase` ejecutando `changelog-master.xml` sin errores de conexión (creando las 52 tablas `tc_*` en tu PostgreSQL/MySQL aparte).
   - **Señal de éxito #2 (Puertos GPS arriba):** Verás que `ServerManager` inicia sin mensajes `Port XXXX disabled due to conflict`. *(Nota: si dentro del contenedor ves un warning de conflicto en algún puerto que no usas, es inofensivo, pero ningún puerto publicado hacia afuera en Dokploy debe fallar al hacer bind en Docker).*
   - **Señal de éxito #3 (Servidor Web listo):** Verás `Started Server@...` en el puerto `8082`.
3. Abre **`https://gps.tudominio.com/api/health`** en tu navegador:
   - Si responde la palabra **`OK`**, significa que Traefik HTTPS + Jetty + Conexión a tu Base de Datos SQL están **100% saludables**.
4. Entra a **`https://gps.tudominio.com`**, pulsa **Registrarse** para crear tu primer usuario (**será el Administrador**) y luego desactiva el registro público en *Ajustes ➔ Servidor ➔ Permisos*.

---

## FASE 5: Tabla Rápida de Diagnóstico si Algo Falla

| Lo que ves | Por qué pasa | Solución exacta |
|---|---|---|
| **Docker falla al arrancar diciendo `Bind for 0.0.0.0:5027 failed: port is already allocated`** | Otro contenedor o programa en tu VPS ya está usando el puerto `5027`. | Aplica el **Caso 3 de la Fase 1**: cambia el *Published Port* (izquierda) a un puerto libre (ej. `6027` ➔ `5027`), abre el `6027` en el firewall y apunta tus GPS al `6027`. |
| **Traccar arranca, pero al reiniciar pierdo mis usuarios y veo que creó un archivo `./data/database.mv.db`** | Traccar **no** recibió `CONFIG_USE_ENVIRONMENT_VARIABLES=true` y cayó de vuelta en la BD interna H2 en vez de tu BD aparte. | Si usas **Compose** en Dokploy, asegúrate de usar [`docker-compose.db-aparte.yml`](./docker-compose.db-aparte.yml) que trae `env_file: [.env]` y `${DATABASE_URL}` para leer la pestaña *Environment* de Dokploy. |
| **Logs muestran `UnknownHostException: mi-proyecto-db-traccar-xxx`** | Traccar y la BD no están en la misma red `dokploy-network`, o escribiste mal el *Internal Host*. | En `Application` ya están en `dokploy-network` por defecto. En `Compose` verifica que al final del YAML esté declarada `dokploy-network` con `external: true` y asignada a `traccar`. |
| **Logs muestran `FATAL: password authentication failed` o `database "traccar" does not exist`** | Usuario, clave o nombre de base de datos en `DATABASE_URL` no coincide con el que creaste en el servicio DB de Dokploy. | Revisa en tu servicio DB de Dokploy cuál es el *Database Name* exacto (va después de `:5432/` en `DATABASE_URL`), *User* y *Password*, corrige en **Environment** de Traccar y pulsa **Redeploy / Restart**. |
| **`502 Bad Gateway` en el dominio HTTPS** | En la pestaña **Domains** quedó `Container Port: 3000` u `80`, o Traccar sigue iniciando Liquibase. | Cambia **Container Port** en *Domains* a **`8082`** (o al valor de `WEB_PORT`) y espera 20 segundos. |
