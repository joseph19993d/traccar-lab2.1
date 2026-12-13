# 02 — Despliegue en Producción en un Servidor Linux (Debian / Ubuntu)

Esta guía explica desde cero cómo instalar y dejar en producción **Traccar + Base de Datos + Dominio HTTPS + Firewall** en un servidor VPS limpio con **Debian 12 (Bookworm)** o **Ubuntu 22.04 / 24.04 LTS** (Hetzner, DigitalOcean, AWS EC2, Contabo, Hostinger, Linode, etc.).

Explicamos los **dos métodos reales** que existen en Linux:
- **Método A (Recomendado):** Usando **Docker Compose + PostgreSQL + Nginx con SSL Let's Encrypt**. Es el más limpio, aislado y fácil de respaldar o actualizar.
- **Método B (Clásico / Sin Docker):** Instalación nativa directamente en `/opt/traccar` como servicio de Linux (`systemd`) conectado a PostgreSQL o MariaDB instalado en Debian.

---

## 1. Preparación Inicial del Servidor Debian (Común a Ambos Métodos)

Supongamos que acabas de alquilar un VPS con IP pública `203.0.113.50` y tienes un dominio (ejemplo: `gps.midominio.com`).

### Paso 1.1: Apuntar tu Dominio al Servidor (DNS)
Entra al panel donde compraste tu dominio (Cloudflare, Namecheap, GoDaddy, etc.) y crea un registro **Tipo `A`**:
- **Nombre / Host:** `gps` *(para `gps.midominio.com`)*
- **Valor / IP:** `203.0.113.50` *(la IP pública de tu VPS)*
- **Importante si usas Cloudflare:** Si tus GPS van a configurarse apuntando al dominio `gps.midominio.com` en vez de a la IP numérica, **apaga la nube naranja (déjala en Gris / "DNS Only")**, porque el proxy naranja de Cloudflare solo deja pasar páginas web HTTP/HTTPS y **bloquea los puertos TCP/UDP de los GPS** (`5027`, `5023`, etc.).

### Paso 1.2: Conectarse por SSH y Actualizar Debian
Desde PowerShell en tu Windows:
```bash
ssh root@203.0.113.50
```
Ya dentro del servidor Linux, actualiza paquetes e instala herramientas básicas y el firewall `ufw`:
```bash
apt update && apt upgrade -y
apt install -y curl wget git ufw ca-certificates
```

### Paso 1.3: Configurar el Firewall (`ufw`) — ¡Cuidado con no bloquearte!
```bash
# 1. SIEMPRE permitir SSH primero para no perder acceso al servidor
ufw allow 22/tcp

# 2. Permitir tráfico Web normal (HTTP 80 y HTTPS 443 para el panel web y API)
ufw allow 80/tcp
ufw allow 443/tcp

# 3. Permitir SOLO los puertos de las marcas de GPS que vas a usar (TCP y UDP)
ufw allow 5055/tcp   # App móvil Traccar Client / OsmAnd
ufw allow 5027/tcp   # Teltonika
ufw allow 5027/udp
ufw allow 5023/tcp   # Concox / Jimi GT06
ufw allow 5013/tcp   # Sinotrack H02
ufw allow 5013/udp
ufw allow 5001/tcp   # Coban GPS103
ufw allow 5001/udp

# 4. Activar el firewall
ufw enable
ufw status
```
> **Nota:** Si tu proveedor VPS (como AWS, Oracle Cloud, Google Cloud o Hetzner Cloud Firewall) tiene además un **Firewall en su panel web (Security Group)**, recuerda abrir esos mismos puertos allí también.

---

## 2. MÉTODO A (Recomendado): Despliegue en Debian con Docker Compose + PostgreSQL

### Paso 2.1: Instalar Docker oficial en Debian / Ubuntu
Ejecuta el script oficial de Docker:
```bash
curl -fsSL https://get.docker.com | sh
docker --version
docker compose version
```

### Paso 2.2: Preparar la Carpeta y la Contraseña Segura de Base de Datos
Si quieres usar la imagen oficial rápida:
```bash
mkdir -p /opt/traccar-stack
cd /opt/traccar-stack
```
*(O si vas a compilar tu propio código de este repositorio, clónalo: `git clone <URL_DE_TU_REPO> /opt/traccar-stack && cd /opt/traccar-stack/despliegues/02-produccion-linux-debian`).*

Copia el archivo **[`docker-compose.prod.yml`](./docker-compose.prod.yml)** dentro de `/opt/traccar-stack/compose.yaml` y crea un archivo `.env` al lado con una contraseña fuerte para PostgreSQL:
```bash
cat << 'EOF' > /opt/traccar-stack/.env
DB_PASSWORD=CambiaEstaClavePorUnaMuyFuerte_2026!
EOF
chmod 600 /opt/traccar-stack/.env
```

### Paso 2.3: ¿Cómo se conecta Traccar con PostgreSQL aquí?
Mira el interior de [`docker-compose.prod.yml`](./docker-compose.prod.yml):
1. El contenedor `database` (PostgreSQL 17) **NO tiene sección `ports:` hacia afuera**. Eso significa que **nadie desde Internet puede atacar tu base de datos** en el puerto `5432`.
2. Solo el contenedor `traccar`, que vive dentro de la misma red privada de Docker, puede hablar con `database` usando:
   - `DATABASE_DRIVER=org.postgresql.Driver`
   - `DATABASE_URL=jdbc:postgresql://database:5432/traccar`
   - `DATABASE_USER=traccar`
   - `DATABASE_PASSWORD=${DB_PASSWORD}`
3. Además, el puerto `8082` de Traccar se publica únicamente en `127.0.0.1:8082:8082` (solo visible internamente para Nginx), de modo que todo el tráfico web externo entre cifrado con HTTPS por Nginx en el puerto `443`.

### Paso 2.4: Levantar el Stack
```bash
cd /opt/traccar-stack
docker compose -f docker-compose.prod.yml up -d
docker compose -f docker-compose.prod.yml logs -f traccar
```

---

## 3. MÉTODO B (Alternativo sin Docker): Instalación Nativa en Debian (`/opt/traccar`)

Si prefieres instalar todo directamente sobre el sistema operativo Debian sin contenedores:

### Paso 3.1: Instalar y Crear la Base de Datos en Debian

#### Si eliges PostgreSQL (Recomendado):
```bash
apt install -y postgresql postgresql-contrib
systemctl enable --now postgresql

# Entrar a PostgreSQL y crear usuario + base de datos "traccar"
sudo -u postgres psql << 'EOF'
CREATE USER traccar WITH PASSWORD 'MiClaveFuertePostgres_2026!';
CREATE DATABASE traccar OWNER traccar ENCODING 'UTF8';
EOF
```

#### (O si prefieres MariaDB / MySQL en Debian):
```bash
apt install -y mariadb-server
systemctl enable --now mariadb

mysql << 'EOF'
CREATE DATABASE traccar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'traccar'@'localhost' IDENTIFIED BY 'MiClaveFuerteMariaDB_2026!';
GRANT ALL PRIVILEGES ON traccar.* TO 'traccar'@'localhost';
FLUSH PRIVILEGES;
EOF
```

### Paso 3.2: Instalar Traccar en `/opt/traccar`
```bash
apt install -y unzip
cd /tmp
# Descargar el instalador oficial Linux 64-bit (ejemplo v6.18.1 o latest)
wget https://github.com/traccar/traccar/releases/latest/download/traccar-linux-64-latest.zip -O traccar.zip
# (Si la URL lleva número de versión exacto, ej: traccar-linux-64-6.18.1.zip, úsala desde GitHub Releases)
unzip traccar.zip
./traccar.run
```
Esto crea `/opt/traccar` y registra el servicio `/etc/systemd/system/traccar.service`.
*(Si compilaste tu propio `target/tracker-server.jar` desde este repositorio con `./gradlew assemble`, simplemente reemplaza `/opt/traccar/tracker-server.jar` y `/opt/traccar/lib/*` con los tuyos).*

### Paso 3.3: Conectar `/opt/traccar/conf/traccar.xml` a tu Base de Datos
Abre el archivo `/opt/traccar/conf/traccar.xml`:
```bash
nano /opt/traccar/conf/traccar.xml
```
Reemplaza las líneas de H2 por las de **PostgreSQL** (como ambos están en el mismo Debian sin Docker, aquí **SÍ** se usa `localhost`):
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE properties SYSTEM 'http://java.sun.com/dtd/properties.dtd'>
<properties>

    <entry key='database.driver'>org.postgresql.Driver</entry>
    <entry key='database.url'>jdbc:postgresql://localhost:5432/traccar</entry>
    <entry key='database.user'>traccar</entry>
    <entry key='database.password'>MiClaveFuertePostgres_2026!</entry>

</properties>
```
*(Si elegiste **MariaDB**, usa `<entry key='database.driver'>org.mariadb.jdbc.Driver</entry>` y `<entry key='database.url'>jdbc:mariadb://localhost:3306/traccar</entry>`).*

Arranca el servicio y revisa sus logs:
```bash
systemctl start traccar
systemctl status traccar
tail -f /opt/traccar/logs/tracker-server.log
```

---

## 4. Poner Dominio HTTPS y Soporte WebSocket con Nginx + Certbot

Tanto en el Método A como en el Método B, Traccar está escuchando en el puerto interno `8082`. Para entrar con candado verde seguro en **`https://gps.midominio.com`** y que el **mapa en tiempo real (`/api/socket`) no se desconecte**:

1. **Instalar Nginx y Certbot:**
   ```bash
   apt install -y nginx certbot python3-certbot-nginx
   ```
2. **Copiar la configuración [`nginx-traccar.conf`](./nginx-traccar.conf):**
   Copia el contenido de `nginx-traccar.conf` en `/etc/nginx/sites-available/traccar`, cambiando `gps.midominio.com` por tu dominio real:
   ```bash
   ln -s /etc/nginx/sites-available/traccar /etc/nginx/sites-enabled/traccar
   rm -f /etc/nginx/sites-enabled/default
   nginx -t && systemctl reload nginx
   ```
3. **Generar Certificado SSL Gratis (Let's Encrypt) en 1 comando:**
   ```bash
   certbot --nginx -d gps.midominio.com
   ```
   ¡Listo! Entra a `https://gps.midominio.com` y registra tu primer usuario (será tu cuenta **Administrador**).

---

## 5. Cómo Configurar tus GPS Físicos para que Apunten al Servidor Linux

Por SMS o cable de configuración del fabricante del GPS, configura:
- **IP o Dominio del Servidor:** `203.0.113.50` *(se recomienda usar la IP fija del servidor porque muchos GPS económicos fallan al resolver DNS)* o `gps.midominio.com`.
- **Puerto:** El puerto del protocolo de ese GPS (ej. `5027` para Teltonika, `5023` para GT06, `5013` para Sinotrack). **Nunca les pongas 80, 443 ni 8082** (salvo a la app móvil *Traccar Client*, que sí puede usar `https://gps.midominio.com`).
- **Zona Horaria del GPS:** **Siempre `UTC` (`GMT+0`)** en el aparato GPS. Traccar espera que todos los GPS hablen en UTC y luego convierte la hora a tu país en pantalla.
