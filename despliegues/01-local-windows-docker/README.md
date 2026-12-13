# 01 — Despliegue Local en Windows con Docker Desktop

Esta guía te lleva de la mano desde cero para levantar **Traccar + Base de Datos SQL** en tu computadora con **Windows 10 / Windows 11** usando **Docker Desktop**.

---

## 1. Requisitos Previos en Windows

1. **Instalar Docker Desktop para Windows:**
   - Descárgalo de [https://www.docker.com/products/docker-desktop/](https://www.docker.com/products/docker-desktop/).
   - Durante la instalación, deja marcada la opción **"Use WSL 2 instead of Hyper-V"** (es mucho más rápida).
   - Reinicia tu PC si te lo pide y **abre Docker Desktop**. Espera a que abajo a la izquierda diga **"Engine running"** (ícono en verde).
2. **Verificar en PowerShell:**
   Abre PowerShell y escribe:
   ```powershell
   docker --version
   docker compose version
   ```
   Si ambos responden con un número de versión, ya estás listo.

---

## 2. Entendiendo cómo se conecta la Base de Datos en Local (2 Opciones)

Cuando usas Docker en Windows, hay **dos formas** de manejar la base de datos. Elige la que prefieras (la **Forma 1** es la más fácil y limpia):

### Forma 1 (Recomendada): Base de Datos DENTRO de Docker Compose
- El mismo archivo `docker-compose.local.yml` levanta **dos contenedores**: uno llamado `database` (PostgreSQL) y otro llamado `traccar`.
- Docker crea automáticamente una **red privada virtual** entre ambos.
- **¿Cómo se conectan?** Dentro de esa red virtual, el servidor de base de datos **NO** es `localhost` (porque `localhost` dentro del contenedor de Traccar significa el propio contenedor de Traccar). El host es el **nombre del servicio**: `database`.
- Por eso la URL de conexión es:
  ```text
  jdbc:postgresql://database:5432/traccar
  ```
- Además, exponemos el puerto `5432:5432` hacia tu Windows para que tú puedas abrir **DBeaver**, **pgAdmin** o **TablePlus** en Windows y conectarte a `localhost:5432` para ver las tablas `tc_*`.

### Forma 2 (Alternativa): Ya tienes PostgreSQL o MySQL instalado directamente en Windows
Si no quieres crear una base de datos en Docker porque ya instalaste PostgreSQL o MySQL/XAMPP directamente en tu Windows:
1. Abre pgAdmin / MySQL Workbench en tu Windows y crea una base de datos vacía llamada `traccar` (UTF-8).
2. En el `docker-compose`, **no** pongas `localhost` en `DATABASE_URL`. En Windows/Mac, Docker tiene un nombre mágico para apuntar a tu PC anfitriona: **`host.docker.internal`**.
   - **Si tu Windows tiene PostgreSQL (puerto 5432):**
     ```yaml
     DATABASE_DRIVER: org.postgresql.Driver
     DATABASE_URL: jdbc:postgresql://host.docker.internal:5432/traccar
     DATABASE_USER: postgres
     DATABASE_PASSWORD: tu_password_de_windows
     ```
   - **Si tu Windows tiene MySQL / XAMPP (puerto 3306):**
     ```yaml
     DATABASE_DRIVER: com.mysql.cj.jdbc.Driver
     DATABASE_URL: jdbc:mysql://host.docker.internal:3306/traccar?zeroDateTimeBehavior=round&serverTimezone=UTC&allowPublicKeyRetrieval=true&useSSL=false&allowMultiQueries=true&rewriteBatchedStatements=true&useUnicode=yes&characterEncoding=UTF-8&sessionVariables=sql_mode=''
     DATABASE_USER: root
     DATABASE_PASSWORD: tu_password_de_windows
     ```
   *(Asegúrate de que tu PostgreSQL/MySQL en Windows escuche en todas las interfaces `listen_addresses = '*'` y que el Firewall de Windows no bloquee el puerto desde WSL2).*

---

## 3. Paso a Paso para Levantar Todo (Forma Recomendada con PostgreSQL)

En esta misma carpeta ya tienes preparados dos archivos listos para usar:
- **[`docker-compose.local.yml`](./docker-compose.local.yml)**: Configura PostgreSQL 17 + Traccar + Volúmenes persistentes + Puertos GPS más usados.
- **[`Dockerfile.desde-codigo`](./Dockerfile.desde-codigo)**: Compila este repositorio (`traccar-lab2.1`) + el panel web (`traccar-web`) si haces cambios en el código Java.

### Opción A: Levantar rápido con la Imagen Oficial (tarda ~1 minuto)

Abre PowerShell en la **raíz del repositorio** (`traccar-lab2.1`) y ejecuta:

```powershell
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml up -d
```

Para ver en vivo cómo se descarga y arranca (y cómo Liquibase crea las 52 tablas):
```powershell
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml logs -f traccar
```
*(Presiona `Ctrl + C` para salir de los logs sin apagar el servidor).*

Cuando veas una línea que dice `Started Server@...` o `Jetty ... started`, ¡ya está arriba!

### Opción B: Levantar compilando TU código Java de este repositorio

Si modificaste algo en `src/` de este repositorio y quieres probar tus cambios dentro de Docker:

1. Abre `despliegues/01-local-windows-docker/docker-compose.local.yml`.
2. Comenta la línea `image: traccar/traccar:6.18.1` y descomenta el bloque `build:` que está justo debajo.
3. Ejecuta con `--build` (la primera vez tardará unos 3 a 5 minutos mientras descarga Gradle, JDK 21 y compila React + Java):
   ```powershell
   docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml up -d --build
   ```

---

## 4. Primer Inicio de Sesión y Creación del Administrador

1. Abre tu navegador en: **[http://localhost:8082](http://localhost:8082)**
2. **¡Muy importante en Traccar 6.x!**: Ya no existe el antiguo usuario `admin` / `admin` por seguridad. Cuando la base de datos está recién creada (sin ningún usuario en `tc_users`), la pantalla de login te mostrará el botón **"Registrarse" (Register)**.
3. Haz clic en **Registrarse**, pon tu nombre, tu correo y tu contraseña.
4. **El primer usuario que se registra en una base de datos vacía se convierte automáticamente en el Administrador Principal** del servidor y desactiva el registro abierto si así lo configuras luego.
5. Inicia sesión con ese correo y contraseña.

---

## 5. Cómo Probar que un GPS Conecta en Local

No necesitas un GPS físico para probar en tu Windows:

### Prueba rápida desde el navegador o PowerShell (Protocolo OsmAnd - Puerto 5055)
1. En el panel web (`http://localhost:8082`), haz clic en el botón **`+`** para agregar un dispositivo:
   - **Nombre:** `Camión Prueba`
   - **Identificador (Unique ID):** `123456`
   - Guarda.
2. Abre otra pestaña del navegador (o ejecuta en PowerShell) enviando una coordenada simulada al puerto `5055`:
   ```powershell
   Invoke-WebRequest "http://localhost:5055/?id=123456&lat=4.7110&lon=-74.0721&speed=35&batt=92"
   ```
3. Mira el mapa en `http://localhost:8082`: **¡Verás aparecer `Camión Prueba` en Bogotá moviéndose en tiempo real!**

### Prueba con tu celular (App Traccar Client)
1. Conecta tu celular a la **misma red WiFi** que tu PC Windows.
2. En Windows PowerShell ejecuta `ipconfig` y mira tu **Dirección IPv4** (ejemplo: `192.168.1.25`).
3. Instala la app gratuita **Traccar Client** en Android o iPhone:
   - **Identificador del dispositivo:** `123456`
   - **URL del servidor:** `http://192.168.1.25:5055` *(o `http://192.168.1.25:8082` gracias al proxy integrado)*
   - Activa el interruptor "Estado del servicio". *(Si el Firewall de Windows te pregunta si permites tráfico para Docker Desktop en redes privadas, dile que Sí).*

---

## 6. Comandos Útiles del Día a Día en Windows

```powershell
# Ver estado de los contenedores (deben decir Up y healthy)
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml ps

# Apagar los contenedores (TUS DATOS NO SE BORRAN, quedan en los volúmenes)
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml stop

# Volver a encenderlos
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml start

# Reiniciar solo Traccar después de cambiar una variable de entorno
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml up -d traccar

# ⚠️ BORRAR TODO (contenedores + base de datos desde cero) — Solo si quieres reiniciar limpio
docker compose -f despliegues/01-local-windows-docker/docker-compose.local.yml down -v
```

> **¿Por qué no mapeamos `5000-5500:5000-5500` en Windows?**
> En Windows Docker Desktop, abrir 500 puertos al mismo tiempo crea cientos de procesos proxy entre Windows y WSL2, tardando varios minutos y consumiendo varios GB de RAM. En `docker-compose.local.yml` dejamos abiertos los puertos más comunes (`5001`, `5002`, `5004`, `5011`, `5013`, `5020`, `5023`, `5027`, `5055`, `5093`, `5130`, `5263`). Si necesitas otro protocolo, simplemente añade su línea de puerto en `ports:`.
