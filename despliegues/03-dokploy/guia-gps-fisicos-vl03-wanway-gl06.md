# Guía: Conectar Equipos Físicos (Concox VL03, Waygo/WanWay y GL06/Gnxys) a MotoTrack GPS

Los 3 equipos son **100% compatibles** con tu servidor **Traccar (`161.97.138.93`)** usando el protocolo **`gt06`** (puerto **`5023/TCP`**), y ahora MotoTrack GPS (`https://trackergpsx.gpssegurity.com`) recibe sus posiciones y alarmas en vivo mediante **Webhook + Sincronización automática por IMEI**.

---

## 1. Arquitectura en vivo
```text
GPS físico (VL03 / WanWay / GL06)
   │  apuntado por SMS a: 161.97.138.93 : 5023 (TCP)
   ▼
Traccar Server (161.97.138.93:8082)  ← protocolo GT06 + comandos Relay,1# / Relay,0#
   │  FORWARD_URL (webhook JSON)  +  API REST (/api/devices, /api/positions)
   ▼
MotoTrack GPS (https://trackergpsx.gpssegurity.com)
   └─ Auto-vincula traccarDeviceId por IMEI, actualiza mapa WS y dispara alarmas
```

---

## 2. Configurar los equipos GPS físicos por SMS

Antes de enviar el SMS, confirma en tu VPS que el puerto **`5023/TCP`** esté publicado en `traccar-gps` y permitido en el firewall UFW (`sudo ufw allow 5023/tcp`).

| Equipo | Protocolo | Comandos SMS típicos (ajusta el APN de tu operador SIM) |
|---|---|---|
| **Concox VL03 (`JM-VL03`)** | `gt06` (`5023/TCP`) | `APN,tu_apn#` · `SERVER,0,161.97.138.93,5023,0#` · `GMT,E,0,0#` · `TIMER,10,60#` |
| **Waygo / WanWay** (`S20`, `EV02`, `GS10`, `GS900`) | `gt06` (`5023/TCP`) | `APN,tu_apn#` · `SERVER,0,161.97.138.93,5023,0#` · `GMT,E,0,0#` · `TIMER,10,60#` |
| **GPS GL06 / Gnxys** | `gt06` (`5023/TCP`) *(alt: `h02` `5013`)* | `APN,tu_apn#` · `SERVER,0,161.97.138.93,5023,0#` · `GMT,E,0,0#` |

- **Corte / habilitación de motor:** Traccar envía `Relay,1#` (bloquear) y `Relay,0#` (desbloquear). Si un modelo WanWay/GL06 exige formato `DYD,123456#` / `HFYD,123456#`, agrega el atributo `gt06.alternative = true` (y opcionalmente `devicePassword = 123456`) en ese equipo dentro de Traccar (`:8082`).
- **Alta en ambos lados:** registra el mismo **IMEI (`uniqueId`)** en Traccar (`http://161.97.138.93:8082`) y en MotoTrack (`https://trackergpsx.gpssegurity.com`). MotoTrack auto-vincula el `traccarDeviceId` la primera vez que recibe una posición o al pulsar **Sincronizar Traccar**.

---

## 3. Activar la conexión real en Dokploy (cuando conectes tu primer GPS)

### A) En `mototrack-backend` → pestaña `Environment`
Cambia `TRACCAR_MODE` de `simulator` a `hybrid` (o `live`) y agrega tu token de Traccar + un secreto para el webhook:
```env
TRACCAR_MODE=hybrid
TRACCAR_URL=http://161.97.138.93:8082
TRACCAR_TOKEN=PEGA_AQUI_EL_TOKEN_DE_TRACCAR
TRACCAR_WEBHOOK_SECRET=CLAVE_LARGA_PARA_WEBHOOK
TRACCAR_SYNC_ENABLED=true
TRACCAR_SYNC_INTERVAL_MS=15000
```
*(El token de Traccar se genera en `http://161.97.138.93:8082` → Cuenta → Preferencias → Token).*

### B) En `traccar-gps` → pestaña `Environment` (Webhook instantáneo en vivo, Traccar v6.18.1)
```env
FORWARD_TYPE=json
FORWARD_URL=https://trackergpsx.gpssegurity.com/api/v1/webhooks/traccar
FORWARD_HEADER=X-Webhook-Secret: TU_SECRETO_WEBHOOK
FORWARD_RETRY_ENABLE=true
EVENT_FORWARD_TYPE=json
EVENT_FORWARD_URL=https://trackergpsx.gpssegurity.com/api/v1/webhooks/traccar
EVENT_FORWARD_HEADER=X-Webhook-Secret: TU_SECRETO_WEBHOOK
```
*(Asegúrate de mapear esas 7 variables dentro de `services.traccar.environment` en el Compose de `traccar-gps`. También puedes probar el webhook sin hardware enviando un `POST` JSON a `/api/v1/webhooks/traccar` con header `X-Webhook-Secret` desde Swagger `/docs`.)*

---

## 4. Botón manual en el panel web
En **MotoTrack → Administración**, usa el botón **Sincronizar Traccar** para forzar en 1 clic la lectura de equipos y últimas posiciones desde Traccar (auto-vinculando los IMEIs nuevos al instante).
