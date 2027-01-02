# Manual Completo: Instalar y Configurar un GPS Real o Celular en trackergpsX

> **`trackergpsX` es tu plataforma #1 (Fuente Única de la Verdad).**
> Ya **NO necesitas entrar al Traccar antiguo (`:8082`)**:
> - **Celulares (Traccar Client Android / iPhone):** se conectan **directamente** por HTTPS a `https://trackergpsx.gpssegurity.com/osmand`.
> - **Equipos GPS físicos (Concox VL03, WanWay/Waygo, GL06/Gnxys):** se conectan **directamente** al servidor GT06 embebido en el puerto **`5023/TCP`** de `trackergpsX`.

---

## Parte 0 — Conectar un celular en 3 pasos (Traccar Client)

1. En **`trackergpsX`**, pulsa **`+`** (*Registrar Nueva Moto*) y escribe en **`IMEI / ID único`** exactamente el número de *Identificador del dispositivo* que muestra la app **Traccar Client** (sin espacios, ej. `35259557`).
2. En la app **Traccar Client → Ajustes → URL del servidor**, pega:
   ```text
   https://trackergpsx.gpssegurity.com/osmand
   ```
   *(Sin puerto `5053` ni `5055`: entra directo por HTTPS a `trackergpsX`.)*
3. Vuelve atrás, apaga y vuelve a prender **Seguimiento continuo** y pulsa **Enviar ubicación** (o **Enviar SOS**).

---

## Arquitectura de conexión directa

```text
Celular (Traccar Client) ── HTTPS POST/GET /osmand ──┐
                                                      ▼
GPS físico (VL03 / WanWay / GL06) ── TCP 5023 ──► trackergpsX Backend
                                                      │
                                                      ▼
                                               PostgreSQL + WebSocket
```

---

## Parte 1 — Fuera de la plataforma (en la moto)

### 1.1 Preparar la tarjeta SIM
- Usa una SIM **M2M** o prepago/pospago con **datos activos** (50–100 MB/mes suele ser suficiente) y algo de saldo para SMS.
- **Desactiva el PIN de la SIM** poniéndola primero en un teléfono (*Ajustes → Seguridad → Bloqueo de SIM → Desactivar*).
- Anota antes de instalar:
  - El **número de la SIM**.
  - Los **15 dígitos del IMEI** impresos en la etiqueta del equipo GPS.

### 1.2 APNs habituales en Colombia

| Operador | APN |
|---|---|
| **Claro** | `internet.comcel.com.co` |
| **Movistar** | `internet.movistar.com.co` |
| **Tigo** | `web.colombiamovil.com.co` |
| **WOM** | `internet.wom.co` |

### 1.3 Cableado eléctrico típico en moto (12V)

| Cable | Dónde conectarlo | Nota de seguridad |
|---|---|---|
| **Rojo (+12V)** | Positivo constante de la batería | Agrega **fusible aéreo de 2–5A** cerca del borne positivo. |
| **Negro (GND)** | Negativo de batería o chasis sin pintura | Masa firme para evitar reinicios. |
| **Naranja (ACC)** | Positivo que corta con la llave (switch) | Permite detectar `IGNICIÓN ON/OFF` y separar viajes/paradas. |
| **Amarillo (Relay)** | Bobina del relé 12V (pines 85/86) | Usa pines **30 y 87a (normalmente cerrado)** en bomba de gasolina o CDI. |

> **Recomendación de seguridad:** haz la instalación del relé con un técnico electricista y **prueba el corte únicamente con la moto detenida**.

### 1.4 Ubicación y lectura de LEDs
- Ubica el lado de la **antena GPS mirando hacia el cielo**, lejos de láminas metálicas gruesas, bobinas de alta o exosto.
- Fíjalo firme con amarras plásticas y protégelo del agua si el equipo no es IP67.
- LEDs típicos:
  - **Azul (GPS):** parpadea buscando satélites · fijo = ubicación válida (prueba a cielo abierto).
  - **Verde / Naranja (GSM):** parpadeo lento o fijo = datos GPRS activos.
  - **Rojo (Energía):** encendido = recibe 12V.

### 1.5 Comandos SMS según el modelo de GPS

Envía cada comando por **SMS normal** al número de la SIM del GPS (reemplaza `tu_apn` por el de tu operador) y espera respuesta `OK`:

| Modelo | Protocolo / Puerto | Comandos SMS | Corte / Reactivación |
|---|---|---|---|
| **Concox VL03 (`JM-VL03`)** | `gt06` · `5023/TCP` | `APN,tu_apn#` · `SERVER,0,161.97.138.93,5023,0#` · `GMT,E,0,0#` · `TIMER,10,60#` · `PARAM#` | `RELAY,1#` / `RELAY,0#` |
| **Waygo / WanWay** (`S20`, `EV02`, `GS10`, `GS900`) | `gt06` · `5023/TCP` | `APN,tu_apn#` · `SERVER,0,161.97.138.93,5023,0#` · `GMT,E,0,0#` · `TIMER,10,60#` · `PARAM#` | `RELAY,1#` / `RELAY,0#` *(o `DYD,123456#` / `HFYD,123456#`)* |
| **GPS GL06 / Gnxys** | `gt06` · `5023/TCP` *(alt: `h02` `5013`)* | `APN,tu_apn#` · `SERVER,0,161.97.138.93,5023,0#` · `GMT,E,0,0#` · `TIMER,10,60#` · `PARAM#` | `DYD,123456#` / `HFYD,123456#` |
| **Sinotrack (`ST-901 / ST-902`)** | `h02` · `5013/TCP` | `8030000 tu_apn` · `8040000 161.97.138.93 5013` · `8050000 10` · `8960000 E00` · `RCONF` | Según modelo (`ST-901M`) |
| **Coban (`TK303 / GPS303`)** | `gps103` · `5001/TCP` | `begin123456` · `apn123456 tu_apn` · `adminip123456 161.97.138.93 5001` · `gprs123456` · `check123456` | `stop123456` / `resume123456` |
| **Teltonika (`FMB920 / FMC920`)** | `teltonika` · `5027/TCP` | `  setparam 2001:tu_apn;2004:161.97.138.93;2005:5027;2006:0` · `  getinfo` | `  setdigout 1` / `  setdigout 0` |

> **Hora correcta:** usa siempre **UTC+0** (`GMT,E,0,0#` o `8960000 E00`). MotoTrack convierte automáticamente a `America/Bogota`.

---

## Parte 2 — Dentro de la plataforma

### 2.1 Dar de alta el IMEI en MotoTrack
1. Entra a `https://trackergpsx.gpssegurity.com` como Administrador.
2. Pulsa el botón **`+`** (arriba a la izquierda) para abrir **Registrar Nueva Moto / Dispositivo**.
3. Ingresa:
   - Nombre de la moto y placa.
   - **IMEI / ID único** (los 15 dígitos exactos).
   - **Cliente / Dueño asignado** (con o sin empresa) y el ícono del vehículo.

### 2.2 Dar de alta el mismo IMEI en Traccar
1. Entra a `http://161.97.138.93:8082`.
2. Pulsa **`+`** → ingresa el mismo **Nombre** y en **Identifier** pega los mismos **15 dígitos del IMEI**.
3. *(Opcional si usas WanWay/GL06 con comando `DYD,123456#`)*: en los **Atributos** del dispositivo dentro de Traccar añade `gt06.alternative = true` (y si cambió la clave, `devicePassword = 123456`).

### 2.3 Configurar Dokploy (solo la primera vez)
Abre el puerto TCP de tu protocolo en el firewall del VPS:
```bash
sudo ufw allow 5023/tcp
```
*(Si usas `h02`, abre `5013/tcp`; `gps103`, `5001/tcp`; `teltonika`, `5027/tcp`.)*

En **`mototrack-backend` → Environment**:
```env
TRACCAR_MODE=hybrid
TRACCAR_URL=http://161.97.138.93:8082
TRACCAR_TOKEN=<TU_TRACCAR_TOKEN>
TRACCAR_WEBHOOK_SECRET=<TU_SECRETO_WEBHOOK>
TRACCAR_SYNC_ENABLED=true
TRACCAR_SYNC_INTERVAL_MS=15000
```
*(El token se genera en Traccar → Cuenta → Preferencias → Token).*

En **`traccar-gps` → Environment** (para webhook en tiempo real):
```env
FORWARD_TYPE=json
FORWARD_URL=https://trackergpsx.gpssegurity.com/api/v1/webhooks/traccar
FORWARD_HEADER=X-Webhook-Secret: <TU_SECRETO_WEBHOOK>
FORWARD_RETRY_ENABLE=true
EVENT_FORWARD_TYPE=json
EVENT_FORWARD_URL=https://trackergpsx.gpssegurity.com/api/v1/webhooks/traccar
EVENT_FORWARD_HEADER=X-Webhook-Secret: <TU_SECRETO_WEBHOOK>
```

### 2.4 Sincronizar y verificar
1. Lleva la moto a cielo abierto (el primer fix GPS suele tardar de **2 a 5 minutos**).
2. En **MotoTrack → Administración**, pulsa **Sincronizar Traccar**.
3. Verifica en el mapa:
   - Posición real actualizada.
   - Estado **IGNICIÓN ON / OFF** al girar la llave.
   - Prueba de **Bloquear / Desbloquear motor** con la moto completamente detenida.

### 2.5 Cambiar o corregir el IMEI desde Admin
1. Abre **`Herramientas → Administración`** *(si usas Modo Profesional, entra a la pestaña **Flota / Empresas**)*.
2. En **Asignar / Reasignar Dispositivos y Suscripciones**, pulsa **`Editar`** en la fila del vehículo.
3. Edita **`IMEI / uniqueId`** (solo Admin; el backend rechaza duplicados con `409`).
4. **Si reemplazaste el GPS físico de una moto ya vinculada:** deja vacío **`Traccar Device ID`**, registra/actualiza el mismo IMEI en Traccar (`:8082`) y pulsa **`Sincronizar Traccar`**.

---

## Parte 3 — Solución rápida de fallas

- **No aparece en Traccar ni en MotoTrack:** revisa saldo/datos y PIN de la SIM, puerto `5023/tcp` abierto en UFW/Dokploy y envía `PARAM#` por SMS.
- **Aparece en Traccar pero no en MotoTrack:** confirma que el IMEI sea idéntico en ambos lados, que `TRACCAR_MODE` sea `hybrid` o `live` (no `simulator`) y pulsa **Sincronizar Traccar**.
- **Hora desfasada 5 horas:** envía `GMT,E,0,0#` al GPS para fijarlo en UTC+0.
- **No corta motor:** revisa el relé (pines `30` y `87a`). Si el modelo usa `DYD,123456#`, agrega `gt06.alternative = true` en Traccar.
