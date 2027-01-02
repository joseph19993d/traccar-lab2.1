# 07 — Guía de Facturación, Cobranza y Webhooks para n8n

Documentación completa del **Modo Profesional** de administración en **MotoTrack GPS** (`Admin → Activar Modo Profesional`): cobranza por dispositivo, políticas de suspensión/bloqueo, medios de pago, recaudo mensual vs gastos operativos y conexión bidireccional con **n8n** (WhatsApp, Correo, Telegram, Wompi, etc.).

---

## 1. Variables de Entorno Recomendadas (Backend en Dokploy)

| Variable | Por defecto | Descripción |
|---|---|---|
| `BILLING_CURRENCY` | `COP` | Moneda mostrada en cobros, pagos, gastos y reportes (`COP`, `USD`, `MXN`, etc.). |
| `N8N_WEBHOOK_SECRET` | *(vacío)* | Secreto obligatorio para aceptar confirmaciones de pago entrantes en `POST /api/v1/webhooks/n8n/payment`. Si está vacío, usa `TRACCAR_WEBHOOK_SECRET` o responde `503`. |

---

## 2. Políticas por Dispositivo cuando NO ha Pagado (`billingAction`)

Desde **Cobranza → Configurar** en cada vehículo puedes elegir qué ocurre cuando vence o pasa a estado `EN MORA`:

| Valor | Qué ve el cliente | Qué pasa con el motor / API |
|---|---|---|
| `none` | Acceso normal sin avisos | Sin restricción |
| `warn_only` | Ve el mapa + un banner flotante rojo/ámbar con lo que debe y los medios de pago | Avisos in-app + webhook `billing.reminder` / `billing.overdue` |
| `hide_tracking` | **No ve ubicación, historial ni geocerca**. Si todas sus motos están suspendidas, solo ve la **pantalla de pago** con los medios activos | Backend oculta `lastPosition`/`geofence` en `GET /devices` y devuelve `402 PAYMENT_REQUIRED` en ubicación, rutas y comandos |
| `lock_and_hide` | Igual que `hide_tracking` (solo pantalla de pago) | Además envía `engineStop` (o `pending_lock` si la moto va a `> 20 km/h` por seguridad vial) |

> **El Administrador** siempre sigue viendo la ubicación real de todos los vehículos sin restricciones.

---

## 3. Endpoints REST Principales

### Para Cliente / App Móvil
- `GET /api/v1/billing/my-status` → Devuelve `fullPaywall`, `hasPendingOrOverdue`, `totalDue`, dispositivos con deuda y **solo los medios de pago activos**.

### Exclusivos de Administrador (`Bearer JWT` con rol `admin`)
- `GET /api/v1/billing/admin/summary?month=YYYY-MM` → Recaudo, gastos, utilidad neta, MRR proyectado, desglose por medio/categoría y comparativo de 6 meses.
- `GET /api/v1/billing/admin/devices` → Lista completa de cobranza por vehículo con teléfono del cliente.
- `PUT /api/v1/billing/admin/devices/:id` → Cambia tarifa, vencimiento, estado (`paid | pending | overdue | exempt`), acción (`none | warn_only | hide_tracking | lock_and_hide`) y nota personalizada.
- `POST /api/v1/billing/admin/devices/:id/remind` → Envía recordatorio in-app + dispara `billing.reminder` hacia n8n.
- `POST /api/v1/billing/admin/run-check` → Ejecuta manualmente el evaluador de vencimientos y recordatorios (automático cada 15 min).
- `GET / POST / PUT / DELETE /api/v1/billing/admin/payment-methods` → CRUD de medios de pago (Nequi, Daviplata, Bancolombia, PSE, Efectivo, Crypto, etc.).
- `GET / POST / DELETE /api/v1/billing/admin/payments` → Recaudo mensual (al registrar un pago extiende `expiresAt`, marca `paid`, desbloquea motor opcionalmente y dispara `payment.received`).
- `GET / POST / PUT / DELETE /api/v1/billing/admin/expenses` → Gastos operativos (SIM M2M, VPS, Equipos GPS, Instaladores, Publicidad, etc.).
- `GET / POST / PUT / DELETE /api/v1/billing/admin/webhooks` → Suscripciones webhook salientes hacia n8n.
- `POST /api/v1/billing/admin/webhooks/:id/test` → Envía un evento `webhook.test` real y devuelve el código HTTP y la latencia.
- `GET /api/v1/billing/admin/webhooks/deliveries` → Historial de entregas webhook.

---

## 4. Webhooks Salientes (MotoTrack → n8n)

### Encabezados HTTP incluidos en cada `POST`
```http
Content-Type: application/json
User-Agent: MotoTrack-GPS-Webhooks/1.0
X-MotoTrack-Event: billing.reminder
X-MotoTrack-Delivery-Id: 550e8400-e29b-41d4-a716-446655440000
X-MotoTrack-Timestamp: 2027-01-01T15:00:00.000Z
X-MotoTrack-Signature: sha256=<hmac_sha256_hex_del_body_crudo>
```

### Eventos disponibles
- `billing.reminder` — Recordatorio automático antes de vencer (`autoRemindDaysBefore`) o manual.
- `billing.overdue` — Vehículo pasó a mora / vencido.
- `billing.device_suspended` — Vehículo suspendido/ocultado al cliente (`hide_tracking` o `lock_and_hide`).
- `payment.received` — Pago confirmado (manual desde Admin o automático desde n8n).
- `alarm.triggered` — Alarma crítica (SOS, corte de energía, etc.).
- `device.locked` / `device.unlocked` — Motor bloqueado o desbloqueado.
- `compliance.document_expiring` — Documento legal próximo a vencer (30, 15, 7, 1 días) o vencido (SOAT, Tecnomecánica, Licencia, Póliza, Impuesto).
- `compliance.pico_placa` — Aviso diario de Pico y Placa o alerta crítica cuando el vehículo se mueve en horario restringido.
- `webhook.test` — Prueba desde el botón **Probar** en el panel Admin.

### Ejemplo de validación de firma HMAC en un nodo *Code* de n8n (opcional)
```javascript
const crypto = require('crypto');
const secret = 'TU_SECRETO_HMAC';
const rawBody = JSON.stringify($json);
const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
return [{ json: { valid: $headers['x-mototrack-signature'] === expected, payload: $json } }];
```

### Ejemplo de mensaje WhatsApp en n8n usando `billing.reminder`
```text
Hola {{ $json.data.clientName }}, tu mensualidad GPS del vehículo {{ $json.data.deviceName }} ({{ $json.data.plate }}) por ${{ $json.data.amount }} {{ $json.data.currency }} vence en {{ $json.data.daysLeft }} día(s).
Medios de pago: {{ $json.data.paymentMethods.map(m => m.name + ': ' + m.accountNumber).join(' | ') }}
```

---

## 5. Webhook Entrante (n8n → MotoTrack para Reactivar Pagos)

Cuando un bot de WhatsApp, Wompi, MercadoPago o tu banco confirme una transferencia en n8n, llama a:

```http
POST https://trackergpsx.gpssegurity.com/api/v1/webhooks/n8n/payment
Content-Type: application/json
X-Webhook-Secret: <TU_N8N_WEBHOOK_SECRET>

{
  "plate": "ABC-12F",
  "amount": 45000,
  "paymentMethodName": "Nequi",
  "reference": "M-123456",
  "extendDays": 30,
  "unlockEngine": true
}
```

Puedes identificar el vehículo por cualquiera de estos 3 campos: `deviceId`, `uniqueId` (IMEI) o `plate`.
El backend registra el ingreso en el mes contable, extiende el vencimiento, quita la restricción/paywall, desbloquea el motor si estaba cortado y notifica al cliente en vivo.

---

## 6. Arquitectura de Flujo Recomendada en n8n

```text
[MotoTrack Webhook] ──POST──▶ [n8n Webhook Node]
                                     │
                                     ▼
                         [Switch: $json.event]
                    ┌────────────────┼────────────────┐
                    ▼                ▼                ▼
          billing.reminder    billing.overdue   payment.received
          (WhatsApp 3d antes) (Aviso mora +     (Recibo de pago
                               link de pago)     al cliente)
```
