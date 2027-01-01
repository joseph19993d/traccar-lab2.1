export type UserRole = 'admin' | 'client';
export type VehicleType = 'moto' | 'car' | 'truck';
export const VEHICLE_ICON_KEYS = [
  'moto_urban',
  'moto_sport',
  'moto_touring',
  'moto_scooter',
  'moto_delivery',
  'moto_cross',
  'moto_cruiser',
  'car_sedan',
  'car_suv',
  'car_pickup',
  'van',
  'truck',
  'atv',
  'ebike',
] as const;
export type VehicleIconKey = (typeof VEHICLE_ICON_KEYS)[number];
export type DeviceStatus = 'online' | 'offline';
export type AlarmType =
  | 'overspeed'
  | 'geofence_exit'
  | 'geofence_enter'
  | 'unauthorized_movement'
  | 'low_battery'
  | 'power_cut'
  | 'sos'
  | 'ignition_on'
  | 'ignition_off'
  | 'movement_start'
  | 'idle_time'
  | 'offline';
export type NotificationSeverity = 'info' | 'warning' | 'critical';
export type DayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export type CommandType = 'engineStop' | 'engineResume' | 'engineStart' | 'custom';
export type CommandSource = 'manual' | 'schedule' | 'alarm' | 'test';
export type CommandStatus = 'sent' | 'queued' | 'pending_stop' | 'failed';
export const BILLING_STATUSES = ['paid', 'pending', 'overdue', 'exempt'] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];
export const BILLING_ACTIONS = ['none', 'warn_only', 'hide_tracking', 'lock_and_hide'] as const;
export type BillingAction = (typeof BILLING_ACTIONS)[number];
export const PAYMENT_METHOD_TYPES = [
  'nequi',
  'daviplata',
  'bank',
  'pse',
  'cash',
  'card',
  'crypto',
  'other',
] as const;
export type PaymentMethodType = (typeof PAYMENT_METHOD_TYPES)[number];
export const WEBHOOK_EVENTS = [
  'billing.reminder',
  'billing.overdue',
  'billing.device_suspended',
  'payment.received',
  'alarm.triggered',
  'device.locked',
  'device.unlocked',
  'compliance.document_expiring',
  'compliance.pico_placa',
  'webhook.test',
] as const;
export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

export const LEGAL_DOC_TYPES = [
  'soat',
  'tecnomecanica',
  'licencia',
  'poliza',
  'impuesto',
  'otro',
] as const;
export type LegalDocType = (typeof LEGAL_DOC_TYPES)[number];

export const PICO_PLACA_CITIES = [
  'bogota',
  'medellin',
  'cali',
  'bucaramanga',
  'cartagena',
  'pereira',
  'barranquilla',
  'custom',
] as const;
export type PicoPlacaCity = (typeof PICO_PLACA_CITIES)[number];

export interface CompanyRow {
  id: number;
  name: string;
  tax_id: string | null;
  max_vehicles: number;
  contact_email: string | null;
  phone: string | null;
  active: number; // 1 | 0
  created_at: string;
  vehicle_count?: number;
  user_count?: number;
}

export interface CompanyDTO {
  id: number;
  name: string;
  taxId: string | null;
  maxVehicles: number;
  contactEmail: string | null;
  phone: string | null;
  active: boolean;
  vehicleCount?: number;
  userCount?: number;
  createdAt: string;
}

export interface User {
  id: number;
  company_id: number | null;
  company_name?: string | null;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string | null;
  timezone: string;
  active: number; // 1 | 0
  avatar_data?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: number;
  companyId: number | null;
  companyName?: string | null;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  timezone: string;
  active: boolean;
  avatarData: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceRow {
  id: number;
  owner_id: number;
  company_id: number | null;
  traccar_device_id: number | null;
  unique_id: string;
  name: string;
  plate: string | null;
  brand: string | null;
  model: string | null;
  vehicle_type: VehicleType;
  icon_key?: VehicleIconKey | null;
  icon_color?: string | null;
  photo_data?: string | null;
  plan_name?: string | null;
  expires_at?: string | null;
  monthly_fee?: number | null;
  billing_status?: BillingStatus | null;
  billing_action?: BillingAction | null;
  billing_note?: string | null;
  last_reminder_at?: string | null;
  status: DeviceStatus;
  engine_locked: number; // 1 | 0
  pending_lock: number; // 1 | 0
  speed_limit_kmh: number;
  geofence_lat: number | null;
  geofence_lng: number | null;
  geofence_radius_m: number | null;
  last_lat: number | null;
  last_lng: number | null;
  last_speed_kmh: number;
  last_course: number;
  last_battery: number;
  last_ignition: number; // 1 | 0
  last_address: string | null;
  last_update: string | null;
  created_at: string;
  owner_name?: string;
  owner_email?: string;
  company_name?: string | null;
}

export interface DeviceDTO {
  id: number;
  ownerId: number;
  ownerName?: string;
  ownerEmail?: string;
  companyId: number | null;
  companyName?: string | null;
  traccarDeviceId: number | null;
  uniqueId: string;
  name: string;
  plate: string | null;
  brand: string | null;
  model: string | null;
  vehicleType: VehicleType;
  iconKey: VehicleIconKey;
  iconColor: string | null;
  photoData: string | null;
  planName: string | null;
  expiresAt: string | null;
  isExpired: boolean;
  monthlyFee: number;
  billingStatus: BillingStatus;
  billingAction: BillingAction;
  billingNote: string | null;
  lastReminderAt: string | null;
  accessRestricted: boolean;
  status: DeviceStatus;
  engineLocked: boolean;
  pendingLock: boolean;
  speedLimitKmh: number;
  geofence: {
    lat: number;
    lng: number;
    radiusMeters: number;
  } | null;
  lastPosition: {
    lat: number;
    lng: number;
    speedKmh: number;
    course: number;
    battery: number;
    ignition: boolean;
    address: string | null;
    recordedAt: string | null;
  } | null;
  createdAt: string;
}

export interface PositionRow {
  id: number;
  device_id: number;
  lat: number;
  lng: number;
  altitude: number;
  speed_kmh: number;
  course: number;
  battery: number;
  ignition: number;
  address: string | null;
  recorded_at: string;
}

export interface PositionDTO {
  id: number;
  deviceId: number;
  lat: number;
  lng: number;
  altitude: number;
  speedKmh: number;
  course: number;
  battery: number;
  ignition: boolean;
  address: string | null;
  recordedAt: string;
}

export interface AlarmRuleRow {
  id: number;
  device_id: number;
  name: string | null;
  type: AlarmType;
  enabled: number;
  threshold_value: number | null;
  notify_web: number;
  notify_push: number;
  created_at: string;
  device_name?: string;
  device_plate?: string | null;
}

export interface AlarmRuleDTO {
  id: number;
  deviceId: number;
  name: string | null;
  type: AlarmType;
  enabled: boolean;
  thresholdValue: number | null;
  notifyWeb: boolean;
  notifyPush: boolean;
  createdAt: string;
  deviceName?: string;
  devicePlate?: string | null;
}

export interface NotificationRow {
  id: number;
  user_id: number;
  device_id: number;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  lat: number | null;
  lng: number | null;
  is_read: number;
  created_at: string;
  device_name?: string;
}

export interface NotificationDTO {
  id: number;
  userId: number;
  deviceId: number;
  deviceName?: string;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  lat: number | null;
  lng: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface LockScheduleRow {
  id: number;
  device_id: number;
  name: string;
  lock_time: string; // HH:mm
  unlock_time: string | null; // HH:mm | null
  days_of_week: string; // JSON string
  timezone: string;
  safe_max_speed_kmh: number;
  enabled: number;
  last_lock_run_date: string | null;
  last_unlock_run_date: string | null;
  created_at: string;
}

export interface LockScheduleDTO {
  id: number;
  deviceId: number;
  name: string;
  lockTime: string;
  unlockTime: string | null;
  daysOfWeek: DayOfWeek[];
  timezone: string;
  safeMaxSpeedKmh: number;
  enabled: boolean;
  lastLockRunDate: string | null;
  lastUnlockRunDate: string | null;
  createdAt: string;
}

export interface CommandLogRow {
  id: number;
  device_id: number;
  user_id: number | null;
  command_type: CommandType;
  source: CommandSource;
  status: CommandStatus;
  detail: string | null;
  created_at: string;
}

export interface CommandLogDTO {
  id: number;
  deviceId: number;
  userId: number | null;
  commandType: CommandType;
  source: CommandSource;
  status: CommandStatus;
  detail: string | null;
  createdAt: string;
}

export interface AuditLogRow {
  id: number;
  user_id: number | null;
  user_name: string | null;
  action: string;
  target_type: string;
  target_id: number | null;
  detail: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface AuditLogDTO {
  id: number;
  userId: number | null;
  userName: string | null;
  action: string;
  targetType: string;
  targetId: number | null;
  detail: string | null;
  ipAddress: string | null;
  createdAt: string;
}

// Helpers de mapeo DB -> DTO JSON (camelCase limpio para Web y Android)
export function toCompanyDTO(row: CompanyRow): CompanyDTO {
  return {
    id: row.id,
    name: row.name,
    taxId: row.tax_id,
    maxVehicles: row.max_vehicles,
    contactEmail: row.contact_email,
    phone: row.phone,
    active: row.active === 1,
    vehicleCount: row.vehicle_count !== undefined ? Number(row.vehicle_count) : undefined,
    userCount: row.user_count !== undefined ? Number(row.user_count) : undefined,
    createdAt: row.created_at,
  };
}

export function toPublicUser(row: User): PublicUser {
  return {
    id: row.id,
    companyId: row.company_id ?? null,
    companyName: row.company_name ?? null,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    timezone: row.timezone,
    active: row.active === 1,
    avatarData: row.avatar_data ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function defaultIconForType(vehicleType: VehicleType): VehicleIconKey {
  if (vehicleType === 'car') return 'car_sedan';
  if (vehicleType === 'truck') return 'truck';
  return 'moto_urban';
}

export function toDeviceDTO(row: DeviceRow): DeviceDTO {
  const expiresAt = row.expires_at ?? null;
  const expiresMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const isExpired = Number.isFinite(expiresMs) && expiresMs < Date.now();
  const iconKey =
    row.icon_key && (VEHICLE_ICON_KEYS as readonly string[]).includes(row.icon_key)
      ? (row.icon_key as VehicleIconKey)
      : defaultIconForType(row.vehicle_type);

  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    ownerEmail: row.owner_email,
    companyId: row.company_id ?? null,
    companyName: row.company_name ?? null,
    traccarDeviceId: row.traccar_device_id,
    uniqueId: row.unique_id,
    name: row.name,
    plate: row.plate,
    brand: row.brand,
    model: row.model,
    vehicleType: row.vehicle_type,
    iconKey,
    iconColor: row.icon_color ?? null,
    photoData: row.photo_data ?? null,
    planName: row.plan_name ?? null,
    expiresAt,
    isExpired,
    monthlyFee: Number(row.monthly_fee ?? 0),
    billingStatus:
      row.billing_status && (BILLING_STATUSES as readonly string[]).includes(row.billing_status)
        ? (row.billing_status as BillingStatus)
        : 'paid',
    billingAction:
      row.billing_action && (BILLING_ACTIONS as readonly string[]).includes(row.billing_action)
        ? (row.billing_action as BillingAction)
        : 'warn_only',
    billingNote: row.billing_note ?? null,
    lastReminderAt: row.last_reminder_at ?? null,
    accessRestricted: false,
    status: row.status,
    engineLocked: row.engine_locked === 1,
    pendingLock: row.pending_lock === 1,
    speedLimitKmh: row.speed_limit_kmh,
    geofence:
      row.geofence_lat !== null && row.geofence_lng !== null && row.geofence_radius_m !== null
        ? {
            lat: row.geofence_lat,
            lng: row.geofence_lng,
            radiusMeters: row.geofence_radius_m,
          }
        : null,
    lastPosition:
      row.last_lat !== null && row.last_lng !== null
        ? {
            lat: row.last_lat,
            lng: row.last_lng,
            speedKmh: row.last_speed_kmh,
            course: row.last_course,
            battery: row.last_battery,
            ignition: row.last_ignition === 1,
            address: row.last_address,
            recordedAt: row.last_update,
          }
        : null,
    createdAt: row.created_at,
  };
}

export function toPositionDTO(row: PositionRow): PositionDTO {
  return {
    id: row.id,
    deviceId: row.device_id,
    lat: row.lat,
    lng: row.lng,
    altitude: row.altitude,
    speedKmh: row.speed_kmh,
    course: row.course,
    battery: row.battery,
    ignition: row.ignition === 1,
    address: row.address,
    recordedAt: row.recorded_at,
  };
}

export function toAlarmRuleDTO(row: AlarmRuleRow): AlarmRuleDTO {
  return {
    id: row.id,
    deviceId: row.device_id,
    name: row.name ?? null,
    type: row.type,
    enabled: row.enabled === 1,
    thresholdValue: row.threshold_value,
    notifyWeb: row.notify_web === 1,
    notifyPush: row.notify_push === 1,
    createdAt: row.created_at,
    deviceName: row.device_name,
    devicePlate: row.device_plate,
  };
}

export function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    userId: row.user_id,
    deviceId: row.device_id,
    deviceName: row.device_name,
    type: row.type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    lat: row.lat,
    lng: row.lng,
    isRead: row.is_read === 1,
    createdAt: row.created_at,
  };
}

export function toLockScheduleDTO(row: LockScheduleRow): LockScheduleDTO {
  let days: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  try {
    const parsed = JSON.parse(row.days_of_week);
    if (Array.isArray(parsed)) days = parsed;
  } catch {
    // Mantener todos los días por defecto si hay JSON corrupto
  }
  return {
    id: row.id,
    deviceId: row.device_id,
    name: row.name,
    lockTime: row.lock_time,
    unlockTime: row.unlock_time,
    daysOfWeek: days,
    timezone: row.timezone,
    safeMaxSpeedKmh: row.safe_max_speed_kmh,
    enabled: row.enabled === 1,
    lastLockRunDate: row.last_lock_run_date,
    lastUnlockRunDate: row.last_unlock_run_date,
    createdAt: row.created_at,
  };
}

export function toCommandLogDTO(row: CommandLogRow): CommandLogDTO {
  return {
    id: row.id,
    deviceId: row.device_id,
    userId: row.user_id,
    commandType: row.command_type,
    source: row.source,
    status: row.status,
    detail: row.detail,
    createdAt: row.created_at,
  };
}

export function toAuditLogDTO(row: AuditLogRow): AuditLogDTO {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    detail: row.detail,
    ipAddress: row.ip_address,
    createdAt: row.created_at,
  };
}

// =========================================================================
// FACTURACIÓN, MEDIOS DE PAGO, GASTOS Y WEBHOOKS (MODO PROFESIONAL / n8n)
// =========================================================================

export interface PaymentMethodRow {
  id: number;
  name: string;
  type: PaymentMethodType;
  account_holder: string | null;
  account_number: string | null;
  instructions: string | null;
  payment_url: string | null;
  enabled: number;
  sort_order: number;
  created_at: string;
}

export interface PaymentMethodDTO {
  id: number;
  name: string;
  type: PaymentMethodType;
  accountHolder: string | null;
  accountNumber: string | null;
  instructions: string | null;
  paymentUrl: string | null;
  enabled: boolean;
  sortOrder: number;
  createdAt: string;
}

export function toPaymentMethodDTO(row: PaymentMethodRow): PaymentMethodDTO {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    accountHolder: row.account_holder ?? null,
    accountNumber: row.account_number ?? null,
    instructions: row.instructions ?? null,
    paymentUrl: row.payment_url ?? null,
    enabled: row.enabled === 1,
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at,
  };
}

export interface BillingPaymentRow {
  id: number;
  device_id: number | null;
  user_id: number | null;
  device_name: string | null;
  client_name: string | null;
  payment_method_id: number | null;
  payment_method_name: string | null;
  amount: number;
  currency: string;
  billing_month: string;
  reference: string | null;
  notes: string | null;
  paid_at: string;
  recorded_by_name: string | null;
  created_at: string;
}

export interface BillingPaymentDTO {
  id: number;
  deviceId: number | null;
  userId: number | null;
  deviceName: string | null;
  clientName: string | null;
  paymentMethodId: number | null;
  paymentMethodName: string | null;
  amount: number;
  currency: string;
  billingMonth: string;
  reference: string | null;
  notes: string | null;
  paidAt: string;
  recordedByName: string | null;
  createdAt: string;
}

export function toBillingPaymentDTO(row: BillingPaymentRow): BillingPaymentDTO {
  return {
    id: row.id,
    deviceId: row.device_id ?? null,
    userId: row.user_id ?? null,
    deviceName: row.device_name ?? null,
    clientName: row.client_name ?? null,
    paymentMethodId: row.payment_method_id ?? null,
    paymentMethodName: row.payment_method_name ?? null,
    amount: Number(row.amount ?? 0),
    currency: row.currency || 'COP',
    billingMonth: row.billing_month,
    reference: row.reference ?? null,
    notes: row.notes ?? null,
    paidAt: row.paid_at,
    recordedByName: row.recorded_by_name ?? null,
    createdAt: row.created_at,
  };
}

export interface BillingExpenseRow {
  id: number;
  category: string;
  description: string;
  amount: number;
  currency: string;
  expense_date: string;
  expense_month: string;
  notes: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface BillingExpenseDTO {
  id: number;
  category: string;
  description: string;
  amount: number;
  currency: string;
  expenseDate: string;
  expenseMonth: string;
  notes: string | null;
  createdByName: string | null;
  createdAt: string;
}

export function toBillingExpenseDTO(row: BillingExpenseRow): BillingExpenseDTO {
  return {
    id: row.id,
    category: row.category,
    description: row.description,
    amount: Number(row.amount ?? 0),
    currency: row.currency || 'COP',
    expenseDate: row.expense_date,
    expenseMonth: row.expense_month,
    notes: row.notes ?? null,
    createdByName: row.created_by_name ?? null,
    createdAt: row.created_at,
  };
}

export interface WebhookSubscriptionRow {
  id: number;
  name: string;
  url: string;
  secret: string | null;
  events_json: string;
  custom_headers_json: string | null;
  enabled: number;
  auto_remind_days_before: number;
  created_at: string;
  updated_at: string;
}

export interface WebhookSubscriptionDTO {
  id: number;
  name: string;
  url: string;
  hasSecret: boolean;
  events: string[];
  customHeaders: Record<string, string>;
  enabled: boolean;
  autoRemindDaysBefore: number;
  createdAt: string;
  updatedAt: string;
}

export function toWebhookSubscriptionDTO(row: WebhookSubscriptionRow): WebhookSubscriptionDTO {
  let events: string[] = [];
  let customHeaders: Record<string, string> = {};
  try {
    const parsed = JSON.parse(row.events_json);
    if (Array.isArray(parsed)) events = parsed.map(String);
  } catch {
    events = [];
  }
  if (row.custom_headers_json) {
    try {
      const parsed = JSON.parse(row.custom_headers_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        customHeaders = parsed as Record<string, string>;
      }
    } catch {
      customHeaders = {};
    }
  }
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    hasSecret: Boolean(row.secret && row.secret.trim().length > 0),
    events,
    customHeaders,
    enabled: row.enabled === 1,
    autoRemindDaysBefore: Number(row.auto_remind_days_before ?? 3),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface WebhookDeliveryRow {
  id: number;
  subscription_id: number;
  event: string;
  url: string;
  status_code: number | null;
  success: number;
  duration_ms: number;
  payload_json: string | null;
  response_snippet: string | null;
  error_message: string | null;
  created_at: string;
}

export interface WebhookDeliveryDTO {
  id: number;
  subscriptionId: number;
  event: string;
  url: string;
  statusCode: number | null;
  success: boolean;
  durationMs: number;
  payloadJson: string | null;
  responseSnippet: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export function toWebhookDeliveryDTO(row: WebhookDeliveryRow): WebhookDeliveryDTO {
  return {
    id: row.id,
    subscriptionId: row.subscription_id,
    event: row.event,
    url: row.url,
    statusCode: row.status_code ?? null,
    success: row.success === 1,
    durationMs: Number(row.duration_ms ?? 0),
    payloadJson: row.payload_json ?? null,
    responseSnippet: row.response_snippet ?? null,
    errorMessage: row.error_message ?? null,
    createdAt: row.created_at,
  };
}

// =========================================================================
// DOCUMENTOS LEGALES (SOAT, TECNOMECÁNICA, LICENCIA, PÓLIZA, IMPUESTO)
// Y ALERTA DE PICO Y PLACA (COLOMBIA / LATAM)
// =========================================================================

export interface VehicleDocumentRow {
  id: number;
  device_id: number;
  doc_type: LegalDocType;
  title: string | null;
  document_number: string | null;
  issuer: string | null;
  issued_at: string | null;
  expires_at: string;
  file_data: string | null;
  file_name: string | null;
  notes: string | null;
  notify_days_json: string;
  last_notified_milestone: number | null;
  created_at: string;
  updated_at: string;
  device_name?: string;
  device_plate?: string | null;
}

export interface VehicleDocumentDTO {
  id: number;
  deviceId: number;
  deviceName?: string;
  devicePlate?: string | null;
  docType: LegalDocType;
  title: string | null;
  documentNumber: string | null;
  issuer: string | null;
  issuedAt: string | null;
  expiresAt: string;
  fileData: string | null;
  fileName: string | null;
  notes: string | null;
  notifyDays: number[];
  lastNotifiedMilestone: number | null;
  daysLeft: number;
  status: 'expired' | 'expiring_soon' | 'ok';
  createdAt: string;
  updatedAt: string;
}

export function computeDaysUntilDate(dateStr: string, refDate = new Date()): number {
  const clean = dateStr.trim().slice(0, 10);
  const expMs = Date.parse(`${clean}T23:59:59-05:00`);
  if (!Number.isFinite(expMs)) return 999;
  const refLocalStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(refDate);
  const refMs = Date.parse(`${refLocalStr}T00:00:00-05:00`);
  return Math.floor((expMs - refMs) / 86_400_000);
}

export function toVehicleDocumentDTO(row: VehicleDocumentRow, refDate = new Date()): VehicleDocumentDTO {
  let notifyDays: number[] = [30, 15, 7, 1];
  try {
    const parsed = JSON.parse(row.notify_days_json);
    if (Array.isArray(parsed)) {
      notifyDays = parsed
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 0)
        .sort((a, b) => b - a);
    }
  } catch {
    notifyDays = [30, 15, 7, 1];
  }
  const daysLeft = computeDaysUntilDate(row.expires_at, refDate);
  const status: VehicleDocumentDTO['status'] =
    daysLeft < 0 ? 'expired' : daysLeft <= 30 ? 'expiring_soon' : 'ok';

  return {
    id: row.id,
    deviceId: row.device_id,
    deviceName: row.device_name,
    devicePlate: row.device_plate ?? null,
    docType: row.doc_type,
    title: row.title ?? null,
    documentNumber: row.document_number ?? null,
    issuer: row.issuer ?? null,
    issuedAt: row.issued_at ?? null,
    expiresAt: row.expires_at.slice(0, 10),
    fileData: row.file_data ?? null,
    fileName: row.file_name ?? null,
    notes: row.notes ?? null,
    notifyDays,
    lastNotifiedMilestone:
      row.last_notified_milestone !== null && row.last_notified_milestone !== undefined
        ? Number(row.last_notified_milestone)
        : null,
    daysLeft,
    status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface PicoPlacaConfigRow {
  id: number;
  device_id: number;
  enabled: number;
  city: PicoPlacaCity;
  exempt: number;
  exempt_reason: string | null;
  custom_days_json: string | null;
  start_time: string;
  end_time: string;
  notify_morning: number;
  notify_on_movement: number;
  last_alert_date: string | null;
  last_movement_alert_date: string | null;
  updated_at: string;
}

export interface PicoPlacaConfigDTO {
  id?: number;
  deviceId: number;
  enabled: boolean;
  city: PicoPlacaCity;
  exempt: boolean;
  exemptReason: string | null;
  customDays: DayOfWeek[];
  startTime: string;
  endTime: string;
  notifyMorning: boolean;
  notifyOnMovement: boolean;
  lastAlertDate: string | null;
  lastMovementAlertDate: string | null;
  updatedAt: string | null;
}

export function toPicoPlacaConfigDTO(row: PicoPlacaConfigRow): PicoPlacaConfigDTO {
  let customDays: DayOfWeek[] = [];
  if (row.custom_days_json) {
    try {
      const parsed = JSON.parse(row.custom_days_json);
      if (Array.isArray(parsed)) customDays = parsed as DayOfWeek[];
    } catch {
      customDays = [];
    }
  }
  return {
    id: row.id,
    deviceId: row.device_id,
    enabled: row.enabled === 1,
    city: row.city,
    exempt: row.exempt === 1,
    exemptReason: row.exempt_reason ?? null,
    customDays,
    startTime: row.start_time || '06:00',
    endTime: row.end_time || '21:00',
    notifyMorning: row.notify_morning === 1,
    notifyOnMovement: row.notify_on_movement === 1,
    lastAlertDate: row.last_alert_date ?? null,
    lastMovementAlertDate: row.last_movement_alert_date ?? null,
    updatedAt: row.updated_at,
  };
}
