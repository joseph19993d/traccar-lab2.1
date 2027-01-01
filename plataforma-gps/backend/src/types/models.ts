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
