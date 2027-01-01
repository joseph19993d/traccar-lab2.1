import {
  AdminDashboard,
  AlarmRule,
  AlarmType,
  AppNotification,
  AuditLog,
  BillingAction,
  BillingDeviceItem,
  BillingExpense,
  BillingPayment,
  BillingStatus,
  BillingSummary,
  ClientBillingStatus,
  CommandLog,
  Company,
  DayOfWeek,
  Device,
  Geofence,
  HealthInfo,
  LegalDocType,
  LockSchedule,
  PaymentMethod,
  PaymentMethodType,
  PicoPlacaCity,
  PicoPlacaConfig,
  PicoPlacaEvaluation,
  PicoPlacaOverview,
  RouteResponse,
  User,
  VehicleDocument,
  VehicleIconKey,
  WebhookDelivery,
  WebhookSubscription,
} from './types';

export const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';
export const SWAGGER_URL = import.meta.env.VITE_SWAGGER_URL || '/docs';

export function buildWsUrl(token: string): string {
  if (import.meta.env.VITE_WS_URL) {
    return `${import.meta.env.VITE_WS_URL}?token=${encodeURIComponent(token)}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}

const TOKEN_KEY = 'mototrack_access_token';
const USER_KEY = 'mototrack_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredSession(token: string, user: User, remember = true): void {
  clearStoredSession();
  const target = remember ? localStorage : sessionStorage;
  target.setItem(TOKEN_KEY, token);
  target.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

export function getStoredUser(): User | null {
  const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Error HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  // Salud y banderas de entorno
  health: () => request<HealthInfo>('/health'),

  // Auth
  login: (email: string, password: string) =>
    request<{ accessToken: string; refreshToken: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: { name: string; email: string; password: string; phone?: string }) =>
    request<{ accessToken: string; refreshToken: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request<User>('/auth/me'),
  updateMe: (payload: {
    name?: string;
    phone?: string | null;
    timezone?: string;
    avatarData?: string | null;
    currentPassword?: string;
    newPassword?: string;
  }) =>
    request<User>('/auth/me', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Admin
  adminDashboard: () => request<AdminDashboard>('/admin/dashboard'),
  adminCompanies: () => request<Company[]>('/admin/companies'),
  adminCreateCompany: (payload: {
    name: string;
    taxId?: string;
    maxVehicles: number;
    contactEmail?: string;
    phone?: string;
  }) =>
    request<Company>('/admin/companies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateCompany: (id: number, payload: Partial<Company>) =>
    request<Company>(`/admin/companies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminDeleteCompany: (id: number) =>
    request<void>(`/admin/companies/${id}`, { method: 'DELETE' }),
  adminUsers: () => request<User[]>('/admin/users'),
  adminCreateUser: (payload: {
    companyId?: number | null;
    name: string;
    email: string;
    password: string;
    role: 'admin' | 'client';
    phone?: string;
  }) =>
    request<User>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminUpdateUser: (id: number, payload: Partial<User> & { password?: string }) =>
    request<User>(`/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminDeleteUser: (id: number) =>
    request<void>(`/admin/users/${id}`, { method: 'DELETE' }),
  adminAssignDevice: (deviceId: number, ownerId: number, companyId?: number | null) =>
    request<Device>(`/admin/devices/${deviceId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ ownerId, companyId }),
    }),
  adminUpdateSubscription: (
    deviceId: number,
    payload: { planName?: string | null; expiresAt?: string | null }
  ) =>
    request<Device>(`/admin/devices/${deviceId}/subscription`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminAuditLogs: (limit = 40) => request<AuditLog[]>(`/admin/audit-logs?limit=${limit}`),
  adminSyncTraccar: () =>
    request<{
      skipped: boolean;
      reason?: string;
      traccarDevices: number;
      linked: number;
      positionsIngested: number;
    }>('/admin/traccar/sync', { method: 'POST' }),

  // Devices
  devices: (companyId?: number) =>
    request<Device[]>(companyId ? `/devices?companyId=${companyId}` : '/devices'),
  createDevice: (payload: {
    ownerId?: number;
    companyId?: number | null;
    uniqueId: string;
    name: string;
    plate?: string;
    brand?: string;
    model?: string;
    vehicleType?: 'moto' | 'car' | 'truck';
    iconKey?: VehicleIconKey;
    iconColor?: string | null;
    photoData?: string | null;
    speedLimitKmh?: number;
    initialLat?: number;
    initialLng?: number;
    traccarDeviceId?: number | null;
  }) =>
    request<Device>('/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateDevice: (
    id: number,
    payload: {
      uniqueId?: string;
      name?: string;
      plate?: string | null;
      brand?: string | null;
      model?: string | null;
      vehicleType?: 'moto' | 'car' | 'truck';
      iconKey?: VehicleIconKey;
      iconColor?: string | null;
      photoData?: string | null;
      planName?: string | null;
      expiresAt?: string | null;
      speedLimitKmh?: number;
      traccarDeviceId?: number | null;
      geofence?: Geofence | null;
    }
  ) =>
    request<Device>(`/devices/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteDevice: (id: number) => request<void>(`/devices/${id}`, { method: 'DELETE' }),
  lockDevice: (id: number, forceImmediate = false) =>
    request<{ status: string; detail: string; device: Device }>(`/devices/${id}/lock`, {
      method: 'POST',
      body: JSON.stringify({ forceImmediate }),
    }),
  unlockDevice: (id: number) =>
    request<{ status: string; detail: string; device: Device }>(`/devices/${id}/unlock`, {
      method: 'POST',
    }),
  ignitionDevice: (id: number, action: 'start' | 'stop', forceImmediate = false) =>
    request<{ status: string; action: 'start' | 'stop'; detail: string; device: Device }>(
      `/devices/${id}/ignition`,
      {
        method: 'POST',
        body: JSON.stringify({ action, forceImmediate }),
      }
    ),
  commands: (deviceId: number) => request<CommandLog[]>(`/devices/${deviceId}/commands`),
  sendCommand: (
    deviceId: number,
    type: 'engineStop' | 'engineResume' | 'engineStart' | 'custom',
    data?: string
  ) =>
    request<CommandLog>(`/devices/${deviceId}/commands`, {
      method: 'POST',
      body: JSON.stringify(data ? { type, data } : { type }),
    }),

  // Routes
  route: (deviceId: number, from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<RouteResponse>(`/devices/${deviceId}/route${suffix}`);
  },
  downloadRoute: async (
    deviceId: number,
    format: 'gpx' | 'kml' | 'csv' | 'geojson',
    plateOrName: string,
    from?: string,
    to?: string
  ) => {
    const qs = new URLSearchParams({ format });
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/devices/${deviceId}/route/export?${qs.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Error al exportar ruta');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ruta-${plateOrName.replace(/[^a-zA-Z0-9_-]/g, '_')}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Lock Schedules
  schedules: (deviceId: number) => request<LockSchedule[]>(`/devices/${deviceId}/lock-schedules`),
  createSchedule: (
    deviceId: number,
    payload: {
      name: string;
      lockTime: string;
      unlockTime?: string | null;
      daysOfWeek: DayOfWeek[];
      timezone?: string;
      safeMaxSpeedKmh?: number;
      enabled?: boolean;
    }
  ) =>
    request<LockSchedule>(`/devices/${deviceId}/lock-schedules`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateSchedule: (deviceId: number, scheduleId: number, payload: Partial<LockSchedule>) =>
    request<LockSchedule>(`/devices/${deviceId}/lock-schedules/${scheduleId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSchedule: (deviceId: number, scheduleId: number) =>
    request<void>(`/devices/${deviceId}/lock-schedules/${scheduleId}`, { method: 'DELETE' }),

  // Alarms & Notifications
  allAlarms: () => request<AlarmRule[]>('/alarms'),
  createAlarmsBulk: (payload: {
    deviceIds: number[];
    name: string;
    type: AlarmType;
    thresholdValue?: number | null;
    enabled?: boolean;
    notifyWeb?: boolean;
    notifyPush?: boolean;
  }) =>
    request<AlarmRule[]>('/alarms/bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  alarms: (deviceId: number) => request<AlarmRule[]>(`/devices/${deviceId}/alarms`),
  createAlarm: (
    deviceId: number,
    payload: {
      name?: string | null;
      type: AlarmType;
      thresholdValue?: number | null;
      enabled?: boolean;
      notifyWeb?: boolean;
      notifyPush?: boolean;
    }
  ) =>
    request<AlarmRule>(`/devices/${deviceId}/alarms`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAlarm: (deviceId: number, alarmId: number, payload: Partial<AlarmRule>) =>
    request<AlarmRule>(`/devices/${deviceId}/alarms/${alarmId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteAlarm: (deviceId: number, alarmId: number) =>
    request<void>(`/devices/${deviceId}/alarms/${alarmId}`, { method: 'DELETE' }),
  notifications: (unreadOnly = false) =>
    request<AppNotification[]>(`/notifications${unreadOnly ? '?unread=true' : ''}`),
  markNotificationRead: (id: number) =>
    request<AppNotification>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<{ ok: boolean }>('/notifications/read-all', { method: 'POST' }),
  deleteNotification: (id: number) =>
    request<void>(`/notifications/${id}`, { method: 'DELETE' }),

  // Testing sandbox
  simulatePosition: (payload: {
    deviceId: number;
    lat: number;
    lng: number;
    speedKmh: number;
    battery?: number;
    ignition?: boolean;
  }) =>
    request<{ device: Device; alarmsTriggered: AppNotification[] }>('/test/simulate-position', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  triggerAlarm: (deviceId: number, type: AlarmType, message?: string) =>
    request<{ notification: AppNotification }>('/test/trigger-alarm', {
      method: 'POST',
      body: JSON.stringify({ deviceId, type, message }),
    }),
  runScheduler: (simulatedIsoDate?: string) =>
    request<{ evaluatedAt: string; actionsCount: number; actions: Array<{ action: string; deviceName: string; detail: string }> }>(
      '/test/run-scheduler',
      {
        method: 'POST',
        body: JSON.stringify(simulatedIsoDate ? { simulatedIsoDate } : {}),
      }
    ),
  simulatorStatus: () => request<{ running: boolean; intervalMs: number }>('/test/simulator'),
  toggleSimulator: (enabled: boolean) =>
    request<{ running: boolean }>('/test/simulator', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  // Billing, Finanzas & Webhooks n8n (Modo Profesional)
  billingMyStatus: () => request<ClientBillingStatus>('/billing/my-status'),
  billingSummary: (month: string) =>
    request<BillingSummary>(`/billing/admin/summary?month=${encodeURIComponent(month)}`),
  billingDevices: () => request<BillingDeviceItem[]>('/billing/admin/devices'),
  billingUpdateDevice: (
    id: number,
    payload: {
      planName?: string | null;
      expiresAt?: string | null;
      monthlyFee?: number;
      billingStatus?: BillingStatus;
      billingAction?: BillingAction;
      billingNote?: string | null;
      applyActionNow?: boolean;
    }
  ) =>
    request<BillingDeviceItem & { engineAction?: string }>(`/billing/admin/devices/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  billingRemindDevice: (id: number, message?: string) =>
    request<{ ok: boolean; lastReminderAt: string; webhooksTriggered: number }>(
      `/billing/admin/devices/${id}/remind`,
      {
        method: 'POST',
        body: JSON.stringify(message ? { message } : {}),
      }
    ),
  billingPaymentMethods: () => request<PaymentMethod[]>('/billing/admin/payment-methods'),
  billingCreatePaymentMethod: (payload: {
    name: string;
    type: PaymentMethodType;
    accountHolder?: string | null;
    accountNumber?: string | null;
    instructions?: string | null;
    paymentUrl?: string | null;
    enabled?: boolean;
    sortOrder?: number;
  }) =>
    request<PaymentMethod>('/billing/admin/payment-methods', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  billingUpdatePaymentMethod: (id: number, payload: Partial<PaymentMethod>) =>
    request<PaymentMethod>(`/billing/admin/payment-methods/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  billingDeletePaymentMethod: (id: number) =>
    request<void>(`/billing/admin/payment-methods/${id}`, { method: 'DELETE' }),
  billingPayments: (month?: string) =>
    request<BillingPayment[]>(
      month ? `/billing/admin/payments?month=${encodeURIComponent(month)}` : '/billing/admin/payments'
    ),
  billingRecordPayment: (payload: {
    deviceId?: number | null;
    paymentMethodId?: number | null;
    paymentMethodName?: string | null;
    amount: number;
    billingMonth?: string;
    reference?: string | null;
    notes?: string | null;
    extendDays?: number;
    unlockEngine?: boolean;
  }) =>
    request<{ payment: BillingPayment; device: Device | null }>('/billing/admin/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  billingDeletePayment: (id: number) =>
    request<void>(`/billing/admin/payments/${id}`, { method: 'DELETE' }),
  billingExpenses: (month?: string) =>
    request<BillingExpense[]>(
      month ? `/billing/admin/expenses?month=${encodeURIComponent(month)}` : '/billing/admin/expenses'
    ),
  billingCreateExpense: (payload: {
    category: string;
    description: string;
    amount: number;
    expenseDate?: string;
    notes?: string | null;
  }) =>
    request<BillingExpense>('/billing/admin/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  billingUpdateExpense: (
    id: number,
    payload: {
      category?: string;
      description?: string;
      amount?: number;
      expenseDate?: string;
      notes?: string | null;
    }
  ) =>
    request<BillingExpense>(`/billing/admin/expenses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  billingDeleteExpense: (id: number) =>
    request<void>(`/billing/admin/expenses/${id}`, { method: 'DELETE' }),
  billingRunCheck: () =>
    request<{
      checkedDevices: number;
      remindersSent: number;
      markedOverdue: number;
      lockedDevices: number;
    }>('/billing/admin/run-check', { method: 'POST' }),
  billingWebhooks: () => request<WebhookSubscription[]>('/billing/admin/webhooks'),
  billingCreateWebhook: (payload: {
    name: string;
    url: string;
    secret?: string | null;
    events: string[];
    customHeaders?: Record<string, string>;
    enabled?: boolean;
    autoRemindDaysBefore?: number;
  }) =>
    request<WebhookSubscription>('/billing/admin/webhooks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  billingUpdateWebhook: (
    id: number,
    payload: Partial<WebhookSubscription> & { secret?: string | null }
  ) =>
    request<WebhookSubscription>(`/billing/admin/webhooks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  billingDeleteWebhook: (id: number) =>
    request<void>(`/billing/admin/webhooks/${id}`, { method: 'DELETE' }),
  billingTestWebhook: (id: number) =>
    request<WebhookDelivery>(`/billing/admin/webhooks/${id}/test`, { method: 'POST' }),
  billingWebhookDeliveries: (limit = 40) =>
    request<WebhookDelivery[]>(`/billing/admin/webhooks/deliveries?limit=${limit}`),

  // Documentos Legales (SOAT, Tecnomecánica, Licencia, Póliza, Impuesto) & Pico y Placa
  complianceDocuments: (deviceId?: number) =>
    request<VehicleDocument[]>(
      deviceId ? `/compliance/documents?deviceId=${deviceId}` : '/compliance/documents'
    ),
  complianceCreateDocument: (payload: {
    deviceId: number;
    docType: LegalDocType;
    title?: string | null;
    documentNumber?: string | null;
    issuer?: string | null;
    issuedAt?: string | null;
    expiresAt: string;
    fileData?: string | null;
    fileName?: string | null;
    notes?: string | null;
    notifyDays?: number[];
  }) =>
    request<VehicleDocument>('/compliance/documents', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  complianceUpdateDocument: (
    id: number,
    payload: Partial<{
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
    }>
  ) =>
    request<VehicleDocument>(`/compliance/documents/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  complianceDeleteDocument: (id: number) =>
    request<void>(`/compliance/documents/${id}`, { method: 'DELETE' }),
  compliancePicoPlaca: () => request<PicoPlacaOverview>('/compliance/pico-placa'),
  complianceSavePicoPlaca: (
    deviceId: number,
    payload: Partial<{
      enabled: boolean;
      city: PicoPlacaCity;
      exempt: boolean;
      exemptReason: string | null;
      customDays: DayOfWeek[];
      startTime: string;
      endTime: string;
      notifyMorning: boolean;
      notifyOnMovement: boolean;
    }>
  ) =>
    request<{ config: PicoPlacaConfig; today: PicoPlacaEvaluation }>(
      `/compliance/pico-placa/${deviceId}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),
  complianceRunCheck: () =>
    request<{
      checkedDocuments: number;
      documentsNotified: number;
      checkedPicoPlaca: number;
      picoPlacaNotified: number;
    }>('/compliance/check', { method: 'POST' }),
};
