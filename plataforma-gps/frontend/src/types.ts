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
  features?: {
    showDemoAccounts: boolean;
    clientSandbox: boolean;
  };
}
