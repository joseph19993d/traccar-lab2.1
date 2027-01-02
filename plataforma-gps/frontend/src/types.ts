import { VehicleIconKey } from './vehicleIcons';

export type { VehicleIconKey };
export type UserRole = 'admin' | 'client';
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
export type DayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export interface Company {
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
  companyId: number | null;
  companyName?: string | null;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  timezone: string;
  active: boolean;
  avatarData?: string | null;
  deviceCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Geofence {
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface DevicePosition {
  lat: number;
  lng: number;
  speedKmh: number;
  course: number;
  battery: number;
  ignition: boolean;
  address: string | null;
  recordedAt: string | null;
}

export interface Device {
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
  vehicleType: 'moto' | 'car' | 'truck';
  iconKey?: VehicleIconKey;
  iconColor?: string | null;
  photoData?: string | null;
  planName?: string | null;
  expiresAt?: string | null;
  isExpired?: boolean;
  monthlyFee?: number;
  billingStatus?: BillingStatus;
  billingAction?: BillingAction;
  billingNote?: string | null;
  lastReminderAt?: string | null;
  accessRestricted?: boolean;
  status: 'online' | 'offline';
  engineLocked: boolean;
  pendingLock: boolean;
  speedLimitKmh: number;
  geofence: Geofence | null;
  lastPosition: DevicePosition | null;
  createdAt: string;
}

export interface RoutePoint {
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

export interface RouteSummary {
  pointsCount: number;
  distanceKm: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  durationMinutes: number;
  startedAt: string | null;
  endedAt: string | null;
}

export interface RouteResponse {
  device: Device;
  summary: RouteSummary;
  positions: RoutePoint[];
}

export interface LockSchedule {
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

export interface AlarmRule {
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

export interface AppNotification {
  id: number;
  userId: number;
  deviceId: number;
  deviceName?: string;
  type: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  lat: number | null;
  lng: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface CommandLog {
  id: number;
  deviceId: number;
  userId: number | null;
  commandType: 'engineStop' | 'engineResume' | 'engineStart' | 'custom';
  source: 'manual' | 'schedule' | 'alarm' | 'test';
  status: 'sent' | 'queued' | 'pending_stop' | 'failed';
  detail: string | null;
  createdAt: string;
}

export interface AdminDashboard {
  totalCompanies: number;
  totalClients: number;
  activeClients: number;
  totalDevices: number;
  onlineDevices: number;
  lockedDevices: number;
  pendingLockDevices: number;
  expiredDevices?: number;
  unreadNotifications: number;
  activeSchedules: number;
  totalPositions: number;
}

export interface AuditLog {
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

export interface HealthInfo {
  status: string;
  databaseEngine?: string;
  traccar?: {
    mode: string;
    url: string;
    reachable: boolean;
    version?: string;
    error?: string;
  };
  traccarSync?: {
    running: boolean;
    webhookProtected: boolean;
  };
  directReceivers?: {
    osmandPath: string;
    osmandApiPath: string;
    gt06Enabled: boolean;
    gt06Listening: boolean;
    gt06Port: number;
    gt06ConnectedDevices: number;
  };
  features?: {
    showDemoAccounts: boolean;
    clientSandbox: boolean;
  };
}

// =========================================================================
// FACTURACIÓN, MEDIOS DE PAGO, GASTOS Y WEBHOOKS (MODO PROFESIONAL / n8n)
// =========================================================================
export type BillingStatus = 'paid' | 'pending' | 'overdue' | 'exempt';
export type BillingAction = 'none' | 'warn_only' | 'hide_tracking' | 'lock_and_hide';
export type PaymentMethodType =
  | 'nequi'
  | 'daviplata'
  | 'bank'
  | 'pse'
  | 'cash'
  | 'card'
  | 'crypto'
  | 'other';

export interface PaymentMethod {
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

export interface BillingPayment {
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

export interface BillingExpense {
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

export interface BillingSummary {
  month: string;
  currency: string;
  revenue: number;
  paymentsCount: number;
  expenses: number;
  expensesCount: number;
  netProfit: number;
  projectedMrr: number;
  paidCount: number;
  pendingCount: number;
  overdueCount: number;
  exemptCount: number;
  restrictedCount: number;
  revenueByMethod: Array<{ name: string; total: number; count: number }>;
  expensesByCategory: Array<{ category: string; total: number; count: number }>;
  recentMonths: Array<{ month: string; revenue: number; expenses: number }>;
}

export interface BillingDeviceItem extends Device {
  ownerPhone: string | null;
  daysLeft: number | null;
  isRestrictedForClient: boolean;
}

export interface ClientBillingStatus {
  currency: string;
  fullPaywall: boolean;
  hasPendingOrOverdue: boolean;
  totalDue: number;
  devices: Array<{
    id: number;
    name: string;
    plate: string | null;
    planName: string | null;
    monthlyFee: number;
    billingStatus: BillingStatus;
    billingAction: BillingAction;
    billingNote: string | null;
    expiresAt: string | null;
    daysLeft: number | null;
    isExpired: boolean;
    restricted: boolean;
    engineLocked: boolean;
  }>;
  paymentMethods: PaymentMethod[];
}

export interface WebhookSubscription {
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

export interface WebhookDelivery {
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

// =========================================================================
// DOCUMENTOS LEGALES (SOAT, TECNOMECÁNICA, LICENCIA, PÓLIZA, IMPUESTO)
// Y ALERTA DE PICO Y PLACA (COLOMBIA / LATAM)
// =========================================================================
export type LegalDocType =
  | 'soat'
  | 'tecnomecanica'
  | 'licencia'
  | 'poliza'
  | 'impuesto'
  | 'otro';

export type PicoPlacaCity =
  | 'bogota'
  | 'medellin'
  | 'cali'
  | 'bucaramanga'
  | 'cartagena'
  | 'pereira'
  | 'barranquilla'
  | 'custom';

export interface VehicleDocument {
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

export interface PicoPlacaConfig {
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

export interface PicoPlacaEvaluation {
  status:
    | 'restricted_now'
    | 'restricted_today'
    | 'free'
    | 'holiday'
    | 'exempt'
    | 'disabled'
    | 'missing_plate';
  restrictedToday: boolean;
  restrictedNow: boolean;
  city: PicoPlacaCity;
  cityLabel: string;
  plate: string;
  digitChecked: number | null;
  digitRuleLabel: string | null;
  isHoliday: boolean;
  holidaySource: string;
  hoursLabel: string;
  reason: string;
  dateStr: string;
  timeStr: string;
  disclaimer: string;
}

export interface PicoPlacaCityCatalog {
  key: PicoPlacaCity;
  label: string;
  defaultHours: string;
  startTime: string;
  endTime: string;
  motosApply: boolean;
  note: string;
}

export interface PicoPlacaDeviceItem {
  deviceId: number;
  deviceName: string;
  plate: string | null;
  vehicleType: 'moto' | 'car' | 'truck';
  iconKey: VehicleIconKey;
  iconColor: string | null;
  config: PicoPlacaConfig;
  today: PicoPlacaEvaluation;
  tomorrow: PicoPlacaEvaluation;
}

export interface PicoPlacaOverview {
  holidaySource: string;
  holidaysCount: number;
  cities: PicoPlacaCityCatalog[];
  items: PicoPlacaDeviceItem[];
}
