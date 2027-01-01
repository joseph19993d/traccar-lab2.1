import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Battery,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FlaskConical,
  Gauge,
  History,
  Lock,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  Palette,
  Pause,
  Play,
  Plus,
  Power,
  Route,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Terminal,
  Trash2,
  Unlock,
  UserCircle,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  SWAGGER_URL,
  api,
  buildWsUrl,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
} from './api';
import { AdminPanel } from './components/AdminPanel';
import { AlarmsPanel } from './components/AlarmsPanel';
import { ClientPaymentReminderBanner, ClientPaywallScreen } from './components/ClientBillingGate';
import { CommandsPanel } from './components/CommandsPanel';
import { CompliancePanel } from './components/CompliancePanel';
import { DeviceDetailDrawer } from './components/DeviceDetailDrawer';
import { GpsInstallManualModal } from './components/GpsInstallManualModal';
import { InstallAppView } from './components/InstallAppView';
import { LockSchedulePanel } from './components/LockSchedulePanel';
import { LoginPage } from './components/LoginPage';
import { MapView } from './components/MapView';
import { PaginationBar } from './components/PaginationBar';
import { ProfilePanel } from './components/ProfilePanel';
import { SearchableSelect } from './components/SearchableSelect';
import { SettingsPanel } from './components/SettingsPanel';
import { TestSandboxPanel } from './components/TestSandboxPanel';
import {
  AppSettings,
  MapLayerKey,
  formatDateTime,
  formatSpeed,
  loadSettings,
  playAlertBeep,
  saveSettings,
} from './mapLayers';
import {
  getNotificationPermission,
  requestSystemNotificationPermission,
  showSystemNotification,
} from './pwa';
import {
  SPEED_GRADIENT_CSS,
  analyzeRouteHistory,
  formatDurationHm,
  formatShortTime,
} from './routeAnalytics';
import {
  AppNotification,
  ClientBillingStatus,
  Company,
  Device,
  RoutePoint,
  RouteResponse,
  User,
  VehicleIconKey,
} from './types';
import {
  getUserInitials,
  getVehicleIcon,
  renderVehicleIconSvg,
} from './vehicleIcons';
import { VehicleIconPicker } from './components/VehicleIconPicker';

type DockTab = 'devices' | 'events' | 'history';
type ModalKey =
  | 'alerts'
  | 'events'
  | 'schedules'
  | 'commands'
  | 'compliance'
  | 'admin'
  | 'test'
  | 'settings'
  | 'appearance'
  | 'profile'
  | 'installApp'
  | 'installManual'
  | 'newDevice'
  | 'deviceDetail';
type StatusFilter = 'all' | 'active' | 'moving' | 'stopped' | 'locked' | 'pending' | 'offline';
type ThemeMode = 'dark' | 'light';

interface ToastItem {
  id: number;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

const THEME_KEY = 'mototrack_theme';

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: 'Todos',
  active: 'Activos',
  moving: 'En movimiento',
  stopped: 'Detenidos',
  locked: 'Bloqueados',
  pending: 'En espera',
  offline: 'Desconectados',
};

const MODAL_META: Record<ModalKey, { title: string; size: 'modal-sm' | 'modal-md' | 'modal-lg' }> = {
  alerts: { title: 'Centro de Alertas y Reglas', size: 'modal-lg' },
  events: { title: 'Historial de Eventos', size: 'modal-lg' },
  schedules: { title: 'Bloqueo Automático Programado por Hora', size: 'modal-lg' },
  commands: { title: 'Enviar Comando GPRS y Plantillas', size: 'modal-lg' },
  compliance: { title: 'Documentos Legales y Pico y Placa (Colombia)', size: 'modal-lg' },
  admin: { title: 'Panel Administrador — Empresas y Flota', size: 'modal-lg' },
  test: { title: 'Laboratorio de Pruebas / Simulador', size: 'modal-lg' },
  settings: { title: 'Configuración de Mapas, Alertas y Sistema', size: 'modal-lg' },
  appearance: { title: 'Cambiar Apariencia', size: 'modal-lg' },
  profile: { title: 'Mi Perfil', size: 'modal-md' },
  installApp: { title: 'Instalar MotoTrack', size: 'modal-sm' },
  installManual: { title: 'Manual: Instalar y Configurar GPS Real', size: 'modal-lg' },
  newDevice: { title: 'Registrar Nueva Moto / Dispositivo', size: 'modal-sm' },
  deviceDetail: { title: 'Detalles del Vehículo', size: 'modal-md' },
};

const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth <= 860;

export const App: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>(() =>
    localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const settingsRef = useRef<AppSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [devices, setDevices] = useState<Device[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [wsOnline, setWsOnline] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [busyDeviceId, setBusyDeviceId] = useState<number | null>(null);

  // Estado del espacio de trabajo flotante y modales
  const [dockTab, setDockTab] = useState<DockTab>('devices');
  const [leftDockCollapsed, setLeftDockCollapsed] = useState(() => isMobileViewport());
  const [activeModal, setActiveModal] = useState<ModalKey | null>(null);
  const [openPopover, setOpenPopover] = useState<'tools' | 'account' | 'export' | null>(null);
  const [statusWidgetCollapsed, setStatusWidgetCollapsed] = useState(() => isMobileViewport());

  // Filtros y visibilidad en lista agrupada por empresa
  const [searchQuery, setSearchQuery] = useState('');
  const [eventDockSearch, setEventDockSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('');
  const [ownerFilter, setOwnerFilter] = useState<string>('');
  const [hiddenDeviceIds, setHiddenDeviceIds] = useState<Set<number>>(new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [dockPage, setDockPage] = useState(1);
  const [dockPageSize, setDockPageSize] = useState<number>(settings.listPageSize);
  const [groupItemLimits, setGroupItemLimits] = useState<Record<string, number>>({});
  const [eventsDockPage, setEventsDockPage] = useState(1);
  const [eventsDockPageSize, setEventsDockPageSize] = useState<number>(settings.listPageSize);

  // Historial de rutas en el dock izquierdo (dibuja directo sobre el mapa principal)
  const [historyDeviceId, setHistoryDeviceId] = useState<number>(0);
  const [historyPreset, setHistoryPreset] = useState<
    'all' | 'today' | 'yesterday' | '3d' | '7d' | 'month' | 'custom'
  >('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [historySingleDate, setHistorySingleDate] = useState('');
  const [showCustomRange, setShowCustomRange] = useState(false);
  const [historyStopMinSec, setHistoryStopMinSec] = useState(180);
  const [historyColorBySpeed, setHistoryColorBySpeed] = useState(true);
  const [historyRoute, setHistoryRoute] = useState<RouteResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Estela / ruta en vivo acumulada por dispositivo desde WebSocket
  const [liveTrails, setLiveTrails] = useState<Record<number, RoutePoint[]>>({});
  const [clockStr, setClockStr] = useState('');
  const [clientSandboxAllowed, setClientSandboxAllowed] = useState(true);
  const [adminProMode, setAdminProMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mototrack_admin_pro_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [clientBilling, setClientBilling] = useState<ClientBillingStatus | null>(null);

  // Selector interactivo de geocerca haciendo clic directo en el mapa
  const [geofencePick, setGeofencePick] = useState<{
    deviceId: number;
    deviceName: string;
    lat: number;
    lng: number;
    radiusMeters: number;
  } | null>(null);
  const [savingGeofence, setSavingGeofence] = useState(false);

  // Reproductor animado de historial de rutas (Playback)
  const [playbackPlaying, setPlaybackPlaying] = useState(false);
  const [playbackIdx, setPlaybackIdx] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<1 | 2 | 5 | 10>(2);

  // Icono elegido al registrar un nuevo vehículo
  const [newDevIconKey, setNewDevIconKey] = useState<VehicleIconKey>('moto_urban');
  // Diálogo nativo de permiso de notificaciones del sistema (Celular / PC)
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);

  // Registro rápido de vehículo (modal)
  const [newDevName, setNewDevName] = useState('');
  const [newDevImei, setNewDevImei] = useState('');
  const [newDevPlate, setNewDevPlate] = useState('');
  const [newDevCompanyId, setNewDevCompanyId] = useState('');
  const [newDevOwnerId, setNewDevOwnerId] = useState('');

  const toastSeq = useRef(0);
  const topBarRef = useRef<HTMLDivElement>(null);
  const exportWrapRef = useRef<HTMLDivElement>(null);

  // Aplicar tema Dual 2027 (Oscuro OLED / Claro TrackeraX) y densidad UI
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ui-style', settings.uiStyle);
    document.documentElement.setAttribute('data-layout', settings.layoutPreset);
    document.documentElement.setAttribute('data-accent', settings.accentColor);
    document.documentElement.setAttribute('data-glass', settings.glassPanels ? 'on' : 'off');
  }, [settings.uiStyle, settings.layoutPreset, settings.accentColor, settings.glassPanels]);

  // Reloj en vivo únicamente para los diseños Kiosco y Monitor
  useEffect(() => {
    if (settings.layoutPreset !== 'kiosk' && settings.layoutPreset !== 'monitor') {
      setClockStr('');
      return;
    }
    const updateClock = () => {
      const now = new Date();
      setClockStr(
        now.toLocaleTimeString('es-CO', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: settings.clockFormat === '12h',
        })
      );
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, [settings.layoutPreset, settings.clockFormat]);

  // Inicializar primer punto de estela en vivo al cargar dispositivos
  useEffect(() => {
    if (devices.length === 0) return;
    setLiveTrails((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const d of devices) {
        if (next[d.id] || !d.lastPosition) continue;
        next[d.id] = [
          {
            id: -d.id,
            deviceId: d.id,
            lat: d.lastPosition.lat,
            lng: d.lastPosition.lng,
            altitude: 0,
            speedKmh: d.lastPosition.speedKmh,
            course: d.lastPosition.course,
            battery: d.lastPosition.battery,
            ignition: d.lastPosition.ignition,
            address: d.lastPosition.address,
            recordedAt: d.lastPosition.recordedAt || new Date().toISOString(),
          },
        ];
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [devices]);

  // Leer banderas de entorno del servidor (ej. ALLOW_CLIENT_SANDBOX)
  useEffect(() => {
    api
      .health()
      .then((h) => {
        if (h.features && h.features.clientSandbox === false) {
          setClientSandboxAllowed(false);
        }
      })
      .catch(() => {});
  }, []);

  // Avanzar reproductor de rutas cuando está reproduciendo
  useEffect(() => {
    if (!playbackPlaying || !historyRoute || historyRoute.positions.length < 2) return;
    const total = historyRoute.positions.length;
    const intervalMs = Math.max(80, Math.round(650 / playbackSpeed));
    const timer = window.setInterval(() => {
      setPlaybackIdx((prev) => {
        if (prev >= total - 1) {
          setPlaybackPlaying(false);
          return total - 1;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playbackPlaying, playbackSpeed, historyRoute]);

  // Reiniciar índice de playback al cambiar ruta
  useEffect(() => {
    setPlaybackPlaying(false);
    setPlaybackIdx(0);
  }, [historyRoute?.device.id, historyRoute?.summary.startedAt]);

  // Mantener un dispositivo seleccionado por defecto en el tab de Historial
  useEffect(() => {
    if (!historyDeviceId && (selectedDeviceId || devices[0]?.id)) {
      setHistoryDeviceId(selectedDeviceId || devices[0].id);
    }
  }, [historyDeviceId, selectedDeviceId, devices]);

  // Cerrar popovers con clic fuera y Escape (Escape también cierra modales)
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!openPopover) return;
      const target = e.target as Node;
      if (openPopover === 'export') {
        if (exportWrapRef.current && !exportWrapRef.current.contains(target)) {
          setOpenPopover(null);
        }
        return;
      }
      if (topBarRef.current && !topBarRef.current.contains(target)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (openPopover) {
        setOpenPopover(null);
      } else if (activeModal) {
        setActiveModal(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openPopover, activeModal]);

  const pushToast = useCallback(
    (message: string, severity: 'info' | 'warning' | 'critical' = 'info') => {
      if (!settingsRef.current.showToasts && severity !== 'critical') return;
      const id = ++toastSeq.current;
      setToasts((prev) => [{ id, message, severity }, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshAll = useCallback(
    async (activeRole?: User['role']) => {
      if (!getStoredToken()) return;
      try {
        const role = activeRole ?? user?.role;
        const [devs, notifs, comps, usersList] = await Promise.all([
          api.devices(),
          api.notifications(),
          role === 'admin' ? api.adminCompanies().catch(() => []) : Promise.resolve([]),
          role === 'admin' ? api.adminUsers().catch(() => []) : Promise.resolve([]),
        ]);
        setDevices(devs);
        setNotifications(notifs);
        if (role === 'admin') {
          setCompanies(comps);
          setAdminUsers(usersList);
          setClientBilling(null);
        } else {
          const billing = await api.billingMyStatus().catch(() => null);
          setClientBilling(billing);
        }
      } catch (err) {
        pushToast((err as Error).message, 'critical');
      }
    },
    [pushToast, user?.role]
  );

  // Mostrar recuadro de permiso de notificaciones si aún no ha decidido
  useEffect(() => {
    if (!user || !token) {
      setShowNotifPrompt(false);
      return;
    }
    const perm = getNotificationPermission();
    const dismissed = localStorage.getItem('mototrack_notif_prompt_dismissed') === 'true';
    if (perm === 'default' && !dismissed) {
      const t = window.setTimeout(() => setShowNotifPrompt(true), 1200);
      return () => window.clearTimeout(t);
    }
  }, [user, token]);

  // Validar sesión guardada al cargar
  useEffect(() => {
    if (!token) return;
    api
      .me()
      .then((me) => {
        setUser(me);
        void refreshAll(me.role);
      })
      .catch(() => {
        clearStoredSession();
        setUser(null);
        setToken(null);
      });
  }, [token, refreshAll]);

  // Conexión WebSocket en tiempo real
  useEffect(() => {
    if (!token || !user) return;
    const ws = new WebSocket(buildWsUrl(token));

    ws.onopen = () => setWsOnline(true);
    ws.onclose = () => setWsOnline(false);
    ws.onerror = () => setWsOnline(false);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data) as { event: string; data: unknown };
        if (msg.event === 'position_update') {
          const payload = msg.data as { device: Device; position?: RoutePoint };
          setDevices((prev) => prev.map((d) => (d.id === payload.device.id ? payload.device : d)));

          const pt: RoutePoint | null =
            payload.position && Number.isFinite(payload.position.lat) && Number.isFinite(payload.position.lng)
              ? payload.position
              : payload.device.lastPosition
              ? {
                  id: Date.now(),
                  deviceId: payload.device.id,
                  lat: payload.device.lastPosition.lat,
                  lng: payload.device.lastPosition.lng,
                  altitude: 0,
                  speedKmh: payload.device.lastPosition.speedKmh,
                  course: payload.device.lastPosition.course,
                  battery: payload.device.lastPosition.battery,
                  ignition: payload.device.lastPosition.ignition,
                  address: payload.device.lastPosition.address,
                  recordedAt: payload.device.lastPosition.recordedAt || new Date().toISOString(),
                }
              : null;

          if (pt) {
            setLiveTrails((prev) => {
              const existing = prev[payload.device.id] || [];
              const last = existing[existing.length - 1];
              if (last && last.lat === pt.lat && last.lng === pt.lng) {
                return prev;
              }
              const nextArr = [...existing, pt].slice(-150);
              return { ...prev, [payload.device.id]: nextArr };
            });

            setHistoryRoute((prev) => {
              if (!prev || prev.device.id !== payload.device.id) return prev;
              const last = prev.positions[prev.positions.length - 1];
              if (last && last.lat === pt.lat && last.lng === pt.lng) return prev;
              return {
                ...prev,
                device: payload.device,
                positions: [...prev.positions, pt],
              };
            });
          }
        } else if (msg.event === 'device_update') {
          const updated = msg.data as Device;
          setDevices((prev) => {
            const exists = prev.some((d) => d.id === updated.id);
            return exists ? prev.map((d) => (d.id === updated.id ? updated : d)) : [...prev, updated];
          });
          if (user.role !== 'admin') {
            void api.billingMyStatus().then(setClientBilling).catch(() => {});
          }
        } else if (msg.event === 'notification_new') {
          const n = msg.data as AppNotification;
          setNotifications((prev) => [n, ...prev]);
          if (user.role !== 'admin' && n.type.startsWith('billing_')) {
            void api.billingMyStatus().then(setClientBilling).catch(() => {});
          }
          if (n.severity === 'critical' && settingsRef.current.soundAlerts) {
            playAlertBeep();
          }
          if (getNotificationPermission() === 'granted') {
            void showSystemNotification(n.title, n.message, `mototrack-alert-${n.id}`);
          }
          pushToast(`${n.title}: ${n.message}`, n.severity);
        }
      } catch {
        // Ignorar trama no JSON
      }
    };

    return () => ws.close();
  }, [token, user, pushToast]);

  const openModal = (key: ModalKey) => {
    setOpenPopover(null);
    setActiveModal(key);
  };

  const handleLogout = () => {
    clearStoredSession();
    setUser(null);
    setToken(null);
    setDevices([]);
    setCompanies([]);
    setAdminUsers([]);
    setOwnerFilter('');
    setNotifications([]);
    setClientBilling(null);
    setSelectedDeviceId(null);
    setHistoryRoute(null);
    setLiveTrails({});
    setHistoryDeviceId(0);
    setHiddenDeviceIds(new Set());
    setCollapsedGroups(new Set());
    setActiveModal(null);
    setOpenPopover(null);
    setDockTab('devices');
  };

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const iconMeta = getVehicleIcon(newDevIconKey);
      const created = await api.createDevice({
        name: newDevName.trim(),
        uniqueId: newDevImei.trim(),
        plate: newDevPlate.trim() || undefined,
        vehicleType: iconMeta.vehicleType,
        iconKey: newDevIconKey,
        ownerId:
          user?.role === 'admin' && newDevOwnerId ? Number(newDevOwnerId) : undefined,
        companyId:
          user?.role === 'admin'
            ? newDevCompanyId
              ? Number(newDevCompanyId)
              : null
            : undefined,
        initialLat: 4.6533,
        initialLng: -74.0836,
      });
      setDevices((prev) => [...prev, created]);
      setSelectedDeviceId(created.id);
      setActiveModal('deviceDetail');
      setNewDevName('');
      setNewDevImei('');
      setNewDevPlate('');
      setNewDevCompanyId('');
      setNewDevOwnerId('');
      setNewDevIconKey('moto_urban');
      if (user?.role === 'admin') {
        void refreshAll('admin');
      }
      pushToast(`Dispositivo "${created.name}" registrado`, 'info');
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    }
  };

  const handleQuickLockToggle = async (d: Device) => {
    if (
      !d.engineLocked &&
      settingsRef.current.confirmBeforeLock &&
      !confirm(`¿Seguro que deseas bloquear el motor de "${d.name}"${d.plate ? ` (${d.plate})` : ''}?`)
    ) {
      return;
    }
    setBusyDeviceId(d.id);
    try {
      const res = d.engineLocked
        ? await api.unlockDevice(d.id)
        : await api.lockDevice(d.id, false);
      setDevices((prev) => prev.map((item) => (item.id === res.device.id ? res.device : item)));
      pushToast(
        d.engineLocked ? `Motor desbloqueado: ${d.name}` : res.detail,
        res.status === 'pending_stop' ? 'warning' : 'info'
      );
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    } finally {
      setBusyDeviceId(null);
    }
  };

  const handleQuickIgnition = async (d: Device, action: 'start' | 'stop') => {
    if (
      action === 'stop' &&
      settingsRef.current.confirmBeforeLock &&
      !confirm(`¿Seguro que deseas apagar y bloquear "${d.name}"${d.plate ? ` (${d.plate})` : ''}?`)
    ) {
      return;
    }
    setBusyDeviceId(d.id);
    try {
      const res = await api.ignitionDevice(d.id, action, false);
      setDevices((prev) => prev.map((item) => (item.id === res.device.id ? res.device : item)));
      pushToast(
        res.detail,
        res.status === 'pending_stop' ? 'warning' : action === 'start' ? 'info' : 'warning'
      );
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    } finally {
      setBusyDeviceId(null);
    }
  };

  const toggleDeviceVisibility = (deviceId: number) => {
    setHiddenDeviceIds((prev) => {
      const next = new Set(prev);
      if (next.has(deviceId)) next.delete(deviceId);
      else next.add(deviceId);
      return next;
    });
  };

  const toggleGroupVisibility = (groupDevices: Device[]) => {
    setHiddenDeviceIds((prev) => {
      const next = new Set(prev);
      const allVisible = groupDevices.every((d) => !next.has(d.id));
      for (const d of groupDevices) {
        if (allVisible) next.add(d.id);
        else next.delete(d.id);
      }
      return next;
    });
  };

  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const toLocalDateTimeInput = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const loadHistoryRoute = async (overrideFrom?: string, overrideTo?: string) => {
    const targetId = historyDeviceId || selectedDeviceId || devices[0]?.id;
    if (!targetId) {
      pushToast('Selecciona un vehículo para ver el historial', 'warning');
      return;
    }
    setHistoryLoading(true);
    try {
      const effectiveFrom = overrideFrom !== undefined ? overrideFrom : historyFrom;
      const effectiveTo = overrideTo !== undefined ? overrideTo : historyTo;
      const fromIso = effectiveFrom ? new Date(effectiveFrom).toISOString() : undefined;
      const toIso = effectiveTo ? new Date(effectiveTo).toISOString() : undefined;
      const data = await api.route(targetId, fromIso, toIso);
      setHistoryRoute(data);
      setSelectedDeviceId(targetId);
      setHiddenDeviceIds((prev) => {
        if (!prev.has(targetId)) return prev;
        const next = new Set(prev);
        next.delete(targetId);
        return next;
      });
      if (data.positions.length === 0) {
        pushToast('No hay posiciones registradas en ese rango de fechas', 'warning');
      } else {
        pushToast(
          `Ruta cargada: ${data.summary.distanceKm} km (${data.summary.pointsCount} puntos)`,
          'info'
        );
        if (isMobileViewport()) {
          setLeftDockCollapsed(true);
          setOpenPopover(null);
        }
      }
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    } finally {
      setHistoryLoading(false);
    }
  };

  const applyHistoryPreset = (
    preset: 'all' | 'today' | 'yesterday' | '3d' | '7d' | 'month'
  ) => {
    setHistoryPreset(preset);
    const now = new Date();
    const startOfDay = (d: Date) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
    const endOfDay = (d: Date) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 0);

    let nextFrom = '';
    let nextTo = '';
    if (preset === 'today') {
      nextFrom = toLocalDateTimeInput(startOfDay(now));
      nextTo = toLocalDateTimeInput(endOfDay(now));
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      nextFrom = toLocalDateTimeInput(startOfDay(y));
      nextTo = toLocalDateTimeInput(endOfDay(y));
    } else if (preset === '3d') {
      const d = new Date(now);
      d.setDate(now.getDate() - 2);
      nextFrom = toLocalDateTimeInput(startOfDay(d));
      nextTo = toLocalDateTimeInput(endOfDay(now));
    } else if (preset === '7d') {
      const d = new Date(now);
      d.setDate(now.getDate() - 6);
      nextFrom = toLocalDateTimeInput(startOfDay(d));
      nextTo = toLocalDateTimeInput(endOfDay(now));
    } else if (preset === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      nextFrom = toLocalDateTimeInput(first);
      nextTo = toLocalDateTimeInput(endOfDay(now));
    }

    setHistoryFrom(nextFrom);
    setHistoryTo(nextTo);
    setHistorySingleDate(
      preset === 'today' || preset === 'yesterday' ? nextFrom.slice(0, 10) : ''
    );
    void loadHistoryRoute(nextFrom, nextTo);
  };

  const applyHistorySingleDate = (dateStr: string) => {
    setHistorySingleDate(dateStr);
    if (!dateStr) {
      applyHistoryPreset('all');
      return;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const picked = new Date(y, m - 1, d);
    const today = new Date();
    const yest = new Date();
    yest.setDate(today.getDate() - 1);
    const sameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate();

    setHistoryPreset(sameDay(picked, today) ? 'today' : sameDay(picked, yest) ? 'yesterday' : 'custom');
    const nextFrom = `${dateStr}T00:00`;
    const nextTo = `${dateStr}T23:59`;
    setHistoryFrom(nextFrom);
    setHistoryTo(nextTo);
    void loadHistoryRoute(nextFrom, nextTo);
  };

  const handleExportHistory = async (format: 'gpx' | 'kml' | 'csv' | 'geojson') => {
    setOpenPopover(null);
    const targetId = historyDeviceId || selectedDeviceId || devices[0]?.id;
    const dev = devices.find((d) => d.id === targetId);
    if (!dev) {
      pushToast('Selecciona un vehículo primero', 'warning');
      return;
    }
    try {
      const fromIso = historyFrom ? new Date(historyFrom).toISOString() : undefined;
      const toIso = historyTo ? new Date(historyTo).toISOString() : undefined;
      await api.downloadRoute(dev.id, format, dev.plate || dev.name, fromIso, toIso);
      pushToast(`Ruta descargada en formato ${format.toUpperCase()}`, 'info');
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    }
  };

  const clearHistoryRoute = () => {
    setHistoryRoute(null);
    setPlaybackPlaying(false);
    setPlaybackIdx(0);
  };

  const handleStartGeofencePick = (d: Device) => {
    const baseLat = d.geofence?.lat ?? d.lastPosition?.lat ?? 4.6768;
    const baseLng = d.geofence?.lng ?? d.lastPosition?.lng ?? -74.065;
    const baseRadius = d.geofence?.radiusMeters ?? 1500;
    setSelectedDeviceId(d.id);
    setActiveModal(null);
    setGeofencePick({
      deviceId: d.id,
      deviceName: d.name,
      lat: baseLat,
      lng: baseLng,
      radiusMeters: baseRadius,
    });
    pushToast('Haz clic en el mapa para fijar el centro de la geocerca', 'info');
  };

  const handleSaveGeofencePick = async () => {
    if (!geofencePick) return;
    setSavingGeofence(true);
    try {
      const updated = await api.updateDevice(geofencePick.deviceId, {
        geofence: {
          lat: geofencePick.lat,
          lng: geofencePick.lng,
          radiusMeters: geofencePick.radiusMeters,
        },
      });
      setDevices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setGeofencePick(null);
      pushToast(`Geocerca guardada (${updated.geofence?.radiusMeters} m)`, 'info');
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    } finally {
      setSavingGeofence(false);
    }
  };

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (companyFilter === 'none' && d.companyId !== null) return false;
      if (companyFilter && companyFilter !== 'none' && String(d.companyId ?? '') !== companyFilter) return false;
      if (ownerFilter && String(d.ownerId) !== ownerFilter) return false;
      const spd = d.lastPosition?.speedKmh ?? 0;
      if (statusFilter === 'active' && d.engineLocked) return false;
      if (statusFilter === 'moving' && (d.engineLocked || d.pendingLock || d.status !== 'online' || spd <= 0)) return false;
      if (statusFilter === 'stopped' && (d.engineLocked || d.pendingLock || d.status !== 'online' || spd > 0)) return false;
      if (statusFilter === 'locked' && !d.engineLocked) return false;
      if (statusFilter === 'pending' && (d.engineLocked || !d.pendingLock)) return false;
      if (statusFilter === 'offline' && (d.engineLocked || d.pendingLock || d.status === 'online')) return false;
      if (!q) return true;
      return [d.name, d.plate, d.uniqueId, d.ownerName, d.companyName]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    });
  }, [devices, searchQuery, statusFilter, companyFilter, ownerFilter]);

  useEffect(() => {
    setDockPageSize(settings.listPageSize);
    setEventsDockPageSize(settings.listPageSize);
  }, [settings.listPageSize]);

  useEffect(() => {
    setDockPage(1);
  }, [searchQuery, statusFilter, companyFilter, ownerFilter, dockPageSize]);

  useEffect(() => {
    setEventsDockPage(1);
  }, [eventDockSearch, eventsDockPageSize]);

  const groupedDevices = useMemo(() => {
    const map = new Map<string, Device[]>();
    for (const d of filteredDevices) {
      const key =
        d.companyName ||
        (user?.role === 'admin' && d.ownerName
          ? `Sin empresa · ${d.ownerName}`
          : 'Sin empresa / Personal');
      const list = map.get(key);
      if (list) list.push(d);
      else map.set(key, [d]);
    }
    return Array.from(map.entries());
  }, [filteredDevices, user?.role]);

  const paginatedGroups = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(groupedDevices.length / dockPageSize));
    const safePage = Math.max(1, Math.min(dockPage, totalPages));
    const start = (safePage - 1) * dockPageSize;
    return groupedDevices.slice(start, start + dockPageSize);
  }, [groupedDevices, dockPage, dockPageSize]);

  const companySelectOptions = useMemo(
    () => [
      { value: 'none', label: 'Sin empresa / Particulares', sublabel: 'Clientes independientes' },
      ...companies.map((c) => ({
        value: String(c.id),
        label: c.name,
        sublabel: `${c.vehicleCount ?? 0}/${c.maxVehicles} vehículos${c.taxId ? ` · NIT ${c.taxId}` : ''}`,
        searchText: `${c.taxId ?? ''} ${c.contactEmail ?? ''} ${c.phone ?? ''}`,
      })),
    ],
    [companies]
  );

  const companyAssignOptions = useMemo(
    () =>
      companies.map((c) => ({
        value: String(c.id),
        label: c.name,
        sublabel: `${c.vehicleCount ?? 0}/${c.maxVehicles} vehículos${c.taxId ? ` · NIT ${c.taxId}` : ''}`,
        searchText: `${c.taxId ?? ''} ${c.contactEmail ?? ''}`,
      })),
    [companies]
  );

  const ownerSelectOptions = useMemo(
    () =>
      adminUsers.map((u) => ({
        value: String(u.id),
        label: u.name,
        sublabel: `${u.companyName || 'Sin empresa (Particular)'}${u.email ? ` · ${u.email}` : ''}`,
        searchText: `${u.email ?? ''} ${u.phone ?? ''} ${u.companyName ?? ''}`,
      })),
    [adminUsers]
  );

  const historyDeviceOptions = useMemo(
    () =>
      devices.map((d) => ({
        value: String(d.id),
        label: d.plate ? `${d.name} (${d.plate})` : d.name,
        sublabel: `IMEI ${d.uniqueId}${d.ownerName ? ` · ${d.ownerName}` : ''}`,
        searchText: `${d.plate ?? ''} ${d.uniqueId} ${d.ownerName ?? ''} ${d.companyName ?? ''}`,
      })),
    [devices]
  );

  const visibleMapDevices = useMemo(() => {
    return filteredDevices.filter((d) => !hiddenDeviceIds.has(d.id));
  }, [filteredDevices, hiddenDeviceIds]);

  const fleetCounts = useMemo(() => {
    let moving = 0;
    let stopped = 0;
    let locked = 0;
    let pending = 0;
    let offline = 0;
    for (const d of devices) {
      if (d.engineLocked) {
        locked += 1;
      } else if (d.pendingLock) {
        pending += 1;
      } else if (d.status !== 'online') {
        offline += 1;
      } else if ((d.lastPosition?.speedKmh ?? 0) > 0) {
        moving += 1;
      } else {
        stopped += 1;
      }
    }
    return { total: devices.length, moving, stopped, locked, pending, offline };
  }, [devices]);

  const filteredDockEvents = useMemo(() => {
    const q = eventDockSearch.trim().toLowerCase();
    return q
      ? notifications.filter((n) =>
          [n.title, n.message, n.deviceName, n.type]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))
        )
      : notifications;
  }, [notifications, eventDockSearch]);

  const paginatedDockEvents = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredDockEvents.length / eventsDockPageSize));
    const safePage = Math.max(1, Math.min(eventsDockPage, totalPages));
    const start = (safePage - 1) * eventsDockPageSize;
    return filteredDockEvents.slice(start, start + eventsDockPageSize);
  }, [filteredDockEvents, eventsDockPage, eventsDockPageSize]);

  const historyStats = useMemo(() => {
    if (!historyRoute || historyRoute.positions.length === 0) return null;
    return analyzeRouteHistory(historyRoute.positions, historyStopMinSec);
  }, [historyRoute, historyStopMinSec]);

  if (!user || !token) {
    return (
      <LoginPage
        onSuccess={(u, t) => {
          setUser(u);
          setToken(t);
          setActiveModal(null);
          setDockTab('devices');
        }}
      />
    );
  }

  // Pantalla de pago obligatoria si el admin suspendió el rastreo de todos los vehículos del cliente
  if (user.role !== 'admin' && clientBilling?.fullPaywall) {
    return (
      <>
        <ClientPaywallScreen
          userName={user.name}
          status={clientBilling}
          onRefresh={() => void refreshAll(user.role)}
          onLogout={handleLogout}
          onFeedback={pushToast}
        />
        <div className="toast-stack">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.severity}`}>
              {t.message}
            </div>
          ))}
        </div>
      </>
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const onlineCount = devices.filter((d) => d.status === 'online').length;
  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) || null;
  const isMonitorLayout = settings.layoutPreset === 'monitor';
  const isProLayout = settings.layoutPreset === 'pro';
  const leftOffsetPx = isMonitorLayout
    ? settings.showStatusWidget && !statusWidgetCollapsed
      ? 224
      : 50
    : isProLayout
    ? leftDockCollapsed
      ? 92
      : 446
    : leftDockCollapsed
    ? 44
    : 390;
  const rightOffsetPx = isMonitorLayout
    ? leftDockCollapsed
      ? 80
      : 438
    : settings.showStatusWidget && !statusWidgetCollapsed
    ? 268
    : 80;
  const hasLiveTrailPoints = Object.values(liveTrails).some((pts) => pts.length > 1);

  const getLedClass = (d: Device) => {
    if (d.engineLocked) return 'locked';
    if (d.pendingLock) return 'pending';
    if ((d.lastPosition?.speedKmh ?? 0) > 0) return 'moving';
    return 'idle';
  };

  const handleDockEventClick = (n: AppNotification) => {
    setSelectedDeviceId(n.deviceId);
    setHiddenDeviceIds((prev) => {
      if (!prev.has(n.deviceId)) return prev;
      const next = new Set(prev);
      next.delete(n.deviceId);
      return next;
    });
    if (isMobileViewport()) {
      setLeftDockCollapsed(true);
      setOpenPopover(null);
    }
    if (!n.isRead) {
      void api
        .markNotificationRead(n.id)
        .then(() => {
          setNotifications((prev) =>
            prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
          );
        })
        .catch(() => {});
    }
  };

  const modalTitle =
    activeModal === 'deviceDetail' && selectedDevice
      ? selectedDevice.name + (selectedDevice.plate ? ` (${selectedDevice.plate})` : '')
      : activeModal
      ? MODAL_META[activeModal].title
      : '';

  const canUseSandbox = user.role === 'admin' || clientSandboxAllowed;
  const activePlaybackPoint =
    historyRoute && historyRoute.positions.length > 1
      ? historyRoute.positions[Math.min(playbackIdx, historyRoute.positions.length - 1)]
      : null;

  return (
    <div className="map-workspace">
      {/* 1. Mapa a pantalla completa 100vw × 100vh en todo momento */}
      <div className="map-canvas-full">
        <MapView
          devices={visibleMapDevices}
          selectedDeviceId={selectedDeviceId}
          routePoints={historyRoute?.positions}
          liveTrails={liveTrails}
          geofenceDraft={geofencePick}
          playbackPoint={activePlaybackPoint}
          mapLayer={settings.mapLayer}
          onChangeMapLayer={(next: MapLayerKey) =>
            setSettings((prev) => ({ ...prev, mapLayer: next }))
          }
          showLabels={settings.showLabelsOnMap}
          showGeofences={settings.showGeofences}
          showLiveTrail={settings.showLiveTrail}
          showStatusWidget={settings.showStatusWidget}
          autoFollow={settings.autoFollowSelected}
          speedUnit={settings.speedUnit}
          colorBySpeed={historyColorBySpeed}
          stopMinSeconds={historyStopMinSec}
          leftOffsetPx={leftOffsetPx}
          rightOffsetPx={rightOffsetPx}
          onSelectDevice={(id) => {
            if (!geofencePick) setSelectedDeviceId(id);
          }}
          onMapClick={(lat, lng) => {
            if (!geofencePick) return;
            setGeofencePick((prev) => (prev ? { ...prev, lat, lng } : null));
          }}
          onToggleLabels={() =>
            setSettings((prev) => ({ ...prev, showLabelsOnMap: !prev.showLabelsOnMap }))
          }
          onToggleGeofences={() =>
            setSettings((prev) => ({ ...prev, showGeofences: !prev.showGeofences }))
          }
          onToggleLiveTrail={() =>
            setSettings((prev) => ({ ...prev, showLiveTrail: !prev.showLiveTrail }))
          }
          onToggleStatusWidget={() =>
            setSettings((prev) => ({ ...prev, showStatusWidget: !prev.showStatusWidget }))
          }
        />
      </div>

      {/* Barra interactiva para dibujar geocerca haciendo clic directo en el mapa */}
      {geofencePick && (
        <div
          className={`geofence-picker-bar ${leftDockCollapsed ? 'dock-collapsed' : ''}`}
          role="region"
          aria-label="Editor visual de geocerca"
        >
          <div className="gpb-title">
            <MapPin size={15} color="var(--success)" />
            <strong>Geocerca: {geofencePick.deviceName}</strong>
            <small>
              {geofencePick.lat.toFixed(5)}, {geofencePick.lng.toFixed(5)}
            </small>
          </div>
          <div className="gpb-slider">
            <span>Radio: <b>{geofencePick.radiusMeters} m</b></span>
            <input
              type="range"
              min={100}
              max={15000}
              step={50}
              value={geofencePick.radiusMeters}
              onChange={(e) =>
                setGeofencePick((prev) =>
                  prev ? { ...prev, radiusMeters: Number(e.target.value) } : null
                )
              }
            />
          </div>
          <div className="flex-row" style={{ gap: 6 }}>
            <button
              type="button"
              disabled={savingGeofence}
              className="btn btn-success btn-xs"
              onClick={() => void handleSaveGeofencePick()}
            >
              {savingGeofence ? 'Guardando...' : 'Guardar geocerca'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => setGeofencePick(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Fondo de barra superior completa para el diseño Clásico */}
      {settings.layoutPreset === 'classic' && <div className="classic-topbar-bg" aria-hidden="true" />}

      {/* Riel vertical de accesos rápidos para el diseño Barra Pro */}
      {isProLayout && (
        <nav className="pro-icon-rail" aria-label="Accesos rápidos Pro">
          <button
            type="button"
            className={`pir-btn ${dockTab === 'devices' && !leftDockCollapsed ? 'active' : ''}`}
            onClick={() => {
              setDockTab('devices');
              setLeftDockCollapsed(false);
            }}
            title="Dispositivos"
          >
            <MapPin size={18} />
          </button>
          <button
            type="button"
            className={`pir-btn ${dockTab === 'events' && !leftDockCollapsed ? 'active' : ''}`}
            onClick={() => {
              setDockTab('events');
              setLeftDockCollapsed(false);
            }}
            title="Eventos"
          >
            <Bell size={18} />
          </button>
          <button
            type="button"
            className={`pir-btn ${dockTab === 'history' && !leftDockCollapsed ? 'active' : ''}`}
            onClick={() => {
              setDockTab('history');
              setLeftDockCollapsed(false);
            }}
            title="Historial de rutas"
          >
            <Route size={18} />
          </button>
          <div className="pir-divider" />
          <button type="button" className="pir-btn" onClick={() => openModal('alerts')} title="Alertas">
            <ShieldAlert size={18} />
          </button>
          <button type="button" className="pir-btn" onClick={() => openModal('schedules')} title="Bloqueo por hora">
            <Clock size={18} />
          </button>
          <button type="button" className="pir-btn" onClick={() => openModal('commands')} title="Enviar Comando">
            <Terminal size={18} />
          </button>
          <button type="button" className="pir-btn" onClick={() => openModal('compliance')} title="Documentos y Pico y Placa">
            <FileCheck2 size={18} />
          </button>
          {user.role === 'admin' && (
            <button type="button" className="pir-btn" onClick={() => openModal('admin')} title="Administración">
              <ShieldCheck size={18} />
            </button>
          )}
          {canUseSandbox && (
            <button type="button" className="pir-btn" onClick={() => openModal('test')} title="Pruebas / Simulador">
              <FlaskConical size={18} />
            </button>
          )}
          <div className="pir-spacer" />
          <button type="button" className="pir-btn" onClick={() => openModal('appearance')} title="Cambiar apariencia">
            <Palette size={18} />
          </button>
          <button type="button" className="pir-btn" onClick={() => openModal('settings')} title="Configuración">
            <Settings size={18} />
          </button>
        </nav>
      )}

      {/* Aviso discreto flotante si el cliente tiene pagos pendientes o vencidos (sin bloqueo total) */}
      {user.role !== 'admin' && clientBilling?.hasPendingOrOverdue && (
        <ClientPaymentReminderBanner status={clientBilling} onFeedback={pushToast} />
      )}

      {/* Reloj flotante en vivo para diseños Kiosco y Monitor */}
      {clockStr && (
        <div className="kiosk-clock-pill" aria-label="Hora actual">
          <Clock size={14} />
          <strong>{clockStr}</strong>
        </div>
      )}

      {/* 2. Píldora flotante de marca (arriba izquierda) */}
      <div className={`brand-float-pill ${leftDockCollapsed ? 'compact' : ''}`}>
        <div className="brand-float-left">
          <div className="sidebar-brand-icon brand-icon-sm">
            <Navigation size={16} />
          </div>
          <div className="brand-float-text">
            <strong>MotoTrack GPS</strong>
            <span className="brand-float-status">
              <span className={`ws-dot ${wsOnline ? 'online' : 'offline'}`} />
              {wsOnline ? 'En vivo' : 'Reconectando'}
            </span>
          </div>
        </div>
        <div className="brand-float-right">
          <span className="badge badge-green" title="Dispositivos en línea">
            {onlineCount}/{devices.length}
          </span>
          <button
            type="button"
            className="btn btn-primary btn-xs icon-pill-btn"
            onClick={() => openModal('newDevice')}
            title="Registrar moto"
            aria-label="Registrar moto"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      {/* 3. Dock izquierdo flotante y colapsable (Dispositivos | Eventos | Historial) */}
      {!leftDockCollapsed && (
        <div
          className="mobile-dock-backdrop"
          onClick={() => setLeftDockCollapsed(true)}
          aria-hidden="true"
        />
      )}
      <aside className={`left-dock ${leftDockCollapsed ? 'collapsed' : ''}`} aria-label="Panel lateral de flota">
        <button
          type="button"
          className="dock-collapse-btn"
          onClick={() => setLeftDockCollapsed(true)}
          title="Contraer panel lateral"
          aria-label="Contraer panel lateral"
        >
          {isMonitorLayout ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>

        <div className="dock-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'devices'}
            className={`dock-tab ${dockTab === 'devices' ? 'active' : ''}`}
            onClick={() => setDockTab('devices')}
          >
            Dispositivos
            <span className="dock-tab-count">{devices.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'events'}
            className={`dock-tab ${dockTab === 'events' ? 'active' : ''}`}
            onClick={() => setDockTab('events')}
          >
            Eventos
            {unreadCount > 0 && <span className="dock-tab-badge">{unreadCount}</span>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'history'}
            className={`dock-tab ${dockTab === 'history' ? 'active' : ''}`}
            onClick={() => setDockTab('history')}
          >
            Historial
            {historyRoute && <span className="dock-tab-dot" title="Ruta visible en el mapa" />}
          </button>
          <button
            type="button"
            className="dock-mobile-close"
            onClick={() => setLeftDockCollapsed(true)}
            aria-label="Cerrar panel"
            title="Cerrar panel"
          >
            <X size={16} />
          </button>
        </div>

        <div className="dock-body">
          {/* TAB 1: DISPOSITIVOS AGRUPADOS POR EMPRESA */}
          {dockTab === 'devices' && (
            <div className="dock-devices-pane">
              <div className="dock-filters">
                <div className="search-box">
                  <Search size={14} />
                  <input
                    className="pill-input"
                    placeholder="Buscar moto, placa o IMEI..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {user.role === 'admin' && (
                  <>
                    <SearchableSelect
                      compact
                      options={companySelectOptions}
                      value={companyFilter}
                      onChange={setCompanyFilter}
                      emptyOptionLabel="Todas las empresas"
                      placeholder="Todas las empresas"
                      searchPlaceholder="Buscar empresa o NIT..."
                      pageSize={settings.dropdownPageSize}
                      ariaLabel="Filtrar por empresa"
                    />
                    {adminUsers.length > 0 && (
                      <SearchableSelect
                        compact
                        options={ownerSelectOptions}
                        value={ownerFilter}
                        onChange={setOwnerFilter}
                        emptyOptionLabel="Todos los clientes / dueños"
                        placeholder="Todos los clientes / dueños"
                        searchPlaceholder="Buscar cliente, correo o tel..."
                        pageSize={settings.dropdownPageSize}
                        ariaLabel="Filtrar por cliente o dueño"
                      />
                    )}
                  </>
                )}

                <div className="filter-pills">
                  <button
                    type="button"
                    className={`filter-pill ${statusFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('all')}
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${statusFilter === 'active' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('active')}
                  >
                    Activos
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${statusFilter === 'locked' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('locked')}
                  >
                    Bloqueados
                  </button>
                </div>

                {statusFilter !== 'all' &&
                  statusFilter !== 'active' &&
                  statusFilter !== 'locked' && (
                    <div className="active-filter-chip">
                      <span>Filtro: {STATUS_FILTER_LABELS[statusFilter]}</span>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('all')}
                        aria-label="Quitar filtro"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}
              </div>

              <div className="dock-scroll-list">
                {groupedDevices.length === 0 ? (
                  <div className="dock-empty">
                    <MapPin size={24} />
                    <p>
                      {devices.length === 0
                        ? 'No tienes vehículos aún. Pulsa "+" arriba para registrar una moto.'
                        : 'Ningún vehículo coincide con el filtro.'}
                    </p>
                  </div>
                ) : (
                  <>
                  {paginatedGroups.map(([groupName, groupList]) => {
                    const isCollapsed = collapsedGroups.has(groupName);
                    const visibleCount = groupList.filter((d) => !hiddenDeviceIds.has(d.id)).length;
                    const allVisible = visibleCount === groupList.length && groupList.length > 0;
                    const someVisible = visibleCount > 0 && visibleCount < groupList.length;
                    const itemLimit = groupItemLimits[groupName] ?? settings.listPageSize;
                    const shownItems = groupList.slice(0, itemLimit);
                    const remainingInGroup = Math.max(0, groupList.length - shownItems.length);

                    return (
                      <div key={groupName} className="company-group">
                        <div
                          className="company-group-header"
                          onClick={() => toggleGroupCollapse(groupName)}
                        >
                          <div className="cgh-left">
                            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                            <input
                              type="checkbox"
                              checked={allVisible}
                              ref={(el) => {
                                if (el) el.indeterminate = someVisible;
                              }}
                              onChange={() => toggleGroupVisibility(groupList)}
                              onClick={(e) => e.stopPropagation()}
                              title="Mostrar u ocultar este grupo en el mapa"
                            />
                            <span className="cgh-name" title={groupName}>
                              {groupName}
                            </span>
                          </div>
                          <span className="cgh-count">{groupList.length}</span>
                        </div>

                        {!isCollapsed && (
                          <div className="company-group-rows">
                            {shownItems.map((d) => {
                              const pos = d.lastPosition;
                              const isIgnitionOn = Boolean(pos?.ignition);
                              const isSelected = selectedDeviceId === d.id;
                              const isVisible = !hiddenDeviceIds.has(d.id);
                              const isBusy = busyDeviceId === d.id;

                              return (
                                <div
                                  key={d.id}
                                  className={`vehicle-row-wrap ${isSelected ? 'selected' : ''}`}
                                >
                                  <div
                                    className="vehicle-row"
                                    onClick={() => {
                                      setSelectedDeviceId(d.id);
                                      if (isMobileViewport()) {
                                        setLeftDockCollapsed(true);
                                        setOpenPopover(null);
                                      }
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      className="vehicle-check"
                                      checked={isVisible}
                                      onChange={() => toggleDeviceVisibility(d.id)}
                                      onClick={(e) => e.stopPropagation()}
                                      title="Mostrar u ocultar en el mapa"
                                      aria-label={`Mostrar ${d.name} en el mapa`}
                                    />
                                    <span
                                      className="vehicle-row-icon"
                                      style={{
                                        borderColor:
                                          d.iconColor ||
                                          (d.engineLocked
                                            ? '#ef4444'
                                            : d.pendingLock
                                            ? '#f59e0b'
                                            : (pos?.speedKmh ?? 0) > 0
                                            ? '#10b981'
                                            : '#3b82f6'),
                                      }}
                                      dangerouslySetInnerHTML={{
                                        __html: renderVehicleIconSvg(
                                          d.iconKey,
                                          32,
                                          d.iconColor,
                                          d.vehicleType
                                        ),
                                      }}
                                    />
                                    <div className="vr-main">
                                      <div className="vr-line-1">
                                        <span className={`status-led ${getLedClass(d)}`} />
                                        <strong title={d.name}>{d.name}</strong>
                                        {(d.accessRestricted || d.billingStatus === 'overdue') ? (
                                          <span className="badge badge-red badge-mini">PAGO</span>
                                        ) : d.isExpired ? (
                                          <span className="badge badge-red badge-mini">VENC</span>
                                        ) : null}
                                      </div>
                                      <div className="vr-line-2">
                                        <span>
                                          {d.plate ? (
                                            <>
                                              <b className="vr-plate">{d.plate}</b>
                                              {' · '}
                                            </>
                                          ) : null}
                                          {pos ? `Bat ${pos.battery}%` : d.uniqueId}
                                          {' · '}
                                          <span
                                            style={{
                                              color: isIgnitionOn ? 'var(--success)' : 'var(--muted)',
                                            }}
                                          >
                                            {isIgnitionOn ? 'ON' : 'OFF'}
                                          </span>
                                          {user.role === 'admin' && d.ownerName
                                            ? ` · ${d.ownerName}`
                                            : ''}
                                        </span>
                                      </div>
                                    </div>
                                    <div className="vr-right">
                                      {d.engineLocked ? (
                                        <span className="badge badge-red badge-mini">BLOQ.</span>
                                      ) : d.pendingLock ? (
                                        <span className="badge badge-amber badge-mini">ESP.</span>
                                      ) : (
                                        <strong className="vr-speed">
                                          {formatSpeed(pos?.speedKmh || 0, settings.speedUnit)}
                                        </strong>
                                      )}
                                      <button
                                        type="button"
                                        className="vr-detail-btn"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedDeviceId(d.id);
                                          openModal('deviceDetail');
                                        }}
                                        title="Detalles y edición"
                                        aria-label={`Detalles de ${d.name}`}
                                      >
                                        <SlidersHorizontal size={13} />
                                      </button>
                                    </div>
                                  </div>

                                  {isSelected && settings.showQuickCardActions && (
                                    <div className="vehicle-inline-actions">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        className={`btn btn-xs ${
                                          d.engineLocked ? 'btn-control-unlock' : 'btn-control-lock'
                                        }`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleQuickLockToggle(d);
                                        }}
                                      >
                                        {d.engineLocked ? <Unlock size={12} /> : <Lock size={12} />}
                                        {d.engineLocked ? 'Desbloquear' : 'Bloquear'}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        className={`btn btn-xs ${
                                          isIgnitionOn ? 'btn-control-lock' : 'btn-control-start'
                                        }`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleQuickIgnition(
                                            d,
                                            isIgnitionOn ? 'stop' : 'start'
                                          );
                                        }}
                                      >
                                        {isIgnitionOn ? <Power size={12} /> : <Zap size={12} />}
                                        {isIgnitionOn ? 'Apagar' : 'Encender'}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                            {remainingInGroup > 0 && (
                              <button
                                type="button"
                                className="group-load-more-btn"
                                onClick={() =>
                                  setGroupItemLimits((prev) => ({
                                    ...prev,
                                    [groupName]: itemLimit + settings.listPageSize,
                                  }))
                                }
                              >
                                Mostrar {Math.min(settings.listPageSize, remainingInGroup)} vehículos más ({remainingInGroup} restantes)
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {groupedDevices.length > 5 && (
                    <PaginationBar
                      compact
                      totalItems={groupedDevices.length}
                      page={dockPage}
                      pageSize={dockPageSize}
                      onPageChange={setDockPage}
                      onPageSizeChange={setDockPageSize}
                      itemLabel="grupos"
                    />
                  )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: EVENTOS COMPACTOS EN VIVO */}
          {dockTab === 'events' && (
            <div className="dock-events-pane">
              <div className="dock-filters">
                <div className="search-box">
                  <Search size={14} />
                  <input
                    className="pill-input"
                    placeholder="Filtrar eventos..."
                    value={eventDockSearch}
                    onChange={(e) => setEventDockSearch(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm btn-block"
                  onClick={() => openModal('events')}
                >
                  <Bell size={14} /> Ver tabla completa ({notifications.length})
                </button>
              </div>

              <div className="dock-scroll-list">
                {filteredDockEvents.length === 0 ? (
                  <div className="dock-empty">
                    <Bell size={24} />
                    <p>No hay eventos para mostrar.</p>
                  </div>
                ) : (
                  <>
                  {paginatedDockEvents.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`dock-event-item ${n.isRead ? '' : 'unread'}`}
                      onClick={() => handleDockEventClick(n)}
                    >
                      <div className="dei-top">
                        <span
                          className={`status-dot ${
                            n.severity === 'critical'
                              ? 'dot-red'
                              : n.severity === 'warning'
                              ? 'dot-amber'
                              : 'dot-blue'
                          }`}
                        />
                        <strong>{n.deviceName || `Vehículo #${n.deviceId}`}</strong>
                        <small>{formatDateTime(n.createdAt, settings.dateFormat, settings.clockFormat)}</small>
                      </div>
                      <div className="dei-title">{n.title}</div>
                      <div className="dei-msg">{n.message}</div>
                    </button>
                  ))}
                  {filteredDockEvents.length > 5 && (
                    <PaginationBar
                      compact
                      totalItems={filteredDockEvents.length}
                      page={eventsDockPage}
                      pageSize={eventsDockPageSize}
                      onPageChange={setEventsDockPage}
                      onPageSizeChange={setEventsDockPageSize}
                      itemLabel="eventos"
                    />
                  )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: HISTORIAL DE RUTAS DIRECTO SOBRE EL MAPA */}
          {dockTab === 'history' && (
            <div className="dock-history-pane">
              <div className="dock-history-form">
                <div>
                  <label className="field-label">Dispositivo</label>
                  <SearchableSelect
                    compact
                    options={historyDeviceOptions}
                    value={historyDeviceId ? String(historyDeviceId) : ''}
                    onChange={(val) => setHistoryDeviceId(Number(val))}
                    placeholder="Elegir vehículo..."
                    searchPlaceholder="Buscar moto, placa o IMEI..."
                    pageSize={settings.dropdownPageSize}
                    ariaLabel="Dispositivo para historial"
                  />
                </div>

                <div className="history-quick-row">
                  <button
                    type="button"
                    className={`history-preset-chip ${historyPreset === 'today' ? 'active' : ''}`}
                    onClick={() => applyHistoryPreset('today')}
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    className={`history-preset-chip ${historyPreset === 'yesterday' ? 'active' : ''}`}
                    onClick={() => applyHistoryPreset('yesterday')}
                  >
                    Ayer
                  </button>
                  <input
                    type="date"
                    className="history-date-input"
                    value={historySingleDate}
                    onChange={(e) => applyHistorySingleDate(e.target.value)}
                    aria-label="Elegir un día"
                  />
                </div>

                <div className="history-preset-chips">
                  {(
                    [
                      ['3d', '3 días'],
                      ['7d', '7 días'],
                      ['month', 'Este mes'],
                      ['all', 'Todo'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`history-preset-chip ${historyPreset === key ? 'active' : ''}`}
                      onClick={() => applyHistoryPreset(key)}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`history-preset-chip ${showCustomRange ? 'active' : ''}`}
                    onClick={() => setShowCustomRange((v) => !v)}
                  >
                    Rango
                  </button>
                </div>

                {showCustomRange && (
                  <div className="stack" style={{ gap: 7 }}>
                    <div>
                      <label className="field-label">Desde (opcional)</label>
                      <input
                        type="datetime-local"
                        value={historyFrom}
                        onChange={(e) => {
                          setHistoryPreset('custom');
                          setHistorySingleDate('');
                          setHistoryFrom(e.target.value);
                        }}
                      />
                    </div>
                    <div>
                      <label className="field-label">Hasta (opcional)</label>
                      <input
                        type="datetime-local"
                        value={historyTo}
                        onChange={(e) => {
                          setHistoryPreset('custom');
                          setHistorySingleDate('');
                          setHistoryTo(e.target.value);
                        }}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="field-label">Paradas</label>
                  <select
                    className="pill-select"
                    value={historyStopMinSec}
                    onChange={(e) => setHistoryStopMinSec(Number(e.target.value))}
                  >
                    <option value={10}>&gt; 10 s</option>
                    <option value={60}>&gt; 1 min</option>
                    <option value={180}>&gt; 3 min</option>
                    <option value={300}>&gt; 5 min</option>
                    <option value={600}>&gt; 10 min</option>
                  </select>
                </div>

                <label className="history-check-row">
                  <input
                    type="checkbox"
                    checked={historyColorBySpeed}
                    onChange={(e) => setHistoryColorBySpeed(e.target.checked)}
                  />
                  <span>Colorear por velocidad</span>
                </label>

                {historyColorBySpeed && (
                  <div className="history-gradient-legend">
                    <div className="hgl-bar" style={{ background: SPEED_GRADIENT_CSS }} />
                    <div className="hgl-labels">
                      <span>0</span>
                      <span>
                        {formatSpeed(
                          Math.max(Math.round(historyRoute?.summary.maxSpeedKmh ?? 0), 40),
                          settings.speedUnit
                        )}
                      </span>
                    </div>
                  </div>
                )}

                <div className="history-action-row">
                  <button
                    type="button"
                    disabled={historyLoading || devices.length === 0}
                    className="btn btn-primary btn-pill history-show-btn"
                    onClick={() => void loadHistoryRoute()}
                  >
                    <Route size={15} />
                    {historyLoading ? 'Cargando...' : 'Mostrar historial'}
                  </button>

                  <div className="export-dropdown-wrap" ref={exportWrapRef}>
                    <button
                      type="button"
                      disabled={devices.length === 0}
                      className="btn btn-outline export-icon-btn"
                      onClick={() =>
                        setOpenPopover((prev) => (prev === 'export' ? null : 'export'))
                      }
                      title="Exportar ruta"
                      aria-label="Exportar ruta"
                    >
                      <Download size={16} />
                    </button>
                    {openPopover === 'export' && (
                      <div className="export-dropdown-menu" role="menu">
                        <button type="button" onClick={() => void handleExportHistory('gpx')}>
                          Exportar a GPX
                        </button>
                        <button type="button" onClick={() => void handleExportHistory('kml')}>
                          Exportar a KML
                        </button>
                        <button type="button" onClick={() => void handleExportHistory('csv')}>
                          Exportar a CSV
                        </button>
                        <button type="button" onClick={() => void handleExportHistory('geojson')}>
                          Exportar a GeoJSON
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {hasLiveTrailPoints && (
                <div className="live-trail-info-bar">
                  <span>
                    <i className="status-dot" style={{ background: 'var(--primary)' }} /> Estela en vivo activa
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => {
                      setLiveTrails({});
                      pushToast('Estela en vivo limpiada', 'info');
                    }}
                  >
                    <Trash2 size={12} /> Limpiar estela
                  </button>
                </div>
              )}

              {historyRoute && historyStats && (
                <div className="history-summary-box">
                  <div className="history-stats-grid">
                    <div className="hs-item">
                      <small>Recorrido</small>
                      <strong>{historyRoute.summary.distanceKm.toFixed(1).replace('.', ',')} km</strong>
                    </div>
                    <div className="hs-item">
                      <small>Velocidad máxima</small>
                      <strong>
                        {formatSpeed(historyRoute.summary.maxSpeedKmh, settings.speedUnit)}
                      </strong>
                    </div>
                    <div className="hs-item">
                      <small>En marcha</small>
                      <strong>{formatDurationHm(historyStats.movingSeconds)}</strong>
                    </div>
                    <div className="hs-item">
                      <small>Detenido</small>
                      <strong>{formatDurationHm(historyStats.stoppedSeconds)}</strong>
                    </div>
                    <div className="hs-item">
                      <small>Primer encendido</small>
                      <strong>
                        {formatShortTime(historyStats.firstIgnitionAt, settings.clockFormat)}
                      </strong>
                    </div>
                    <div className="hs-item">
                      <small>Último apagado</small>
                      <strong>
                        {formatShortTime(historyStats.lastIgnitionOffAt, settings.clockFormat)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex-between" style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                    <span>{historyRoute.summary.pointsCount} puntos GPS</span>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={clearHistoryRoute}
                    >
                      <Trash2 size={12} /> Limpiar ruta
                    </button>
                  </div>

                  {historyStats.segments.length > 0 && (
                    <div className="timeline-list">
                      {historyStats.segments.map((seg, idx) =>
                        seg.kind === 'stop' ? (
                          <button
                            key={`stop-${idx}`}
                            type="button"
                            className="timeline-card"
                            onClick={() => {
                              setPlaybackPlaying(false);
                              setPlaybackIdx(seg.startIdx);
                              if (isMobileViewport()) {
                                setLeftDockCollapsed(true);
                                setOpenPopover(null);
                              }
                            }}
                          >
                            <div className="tc-head">
                              <span className="timeline-stop-badge">{seg.stopNumber}</span>
                              <strong>Parada</strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Llegó</span>
                              <strong>{formatShortTime(seg.arrivedAt, settings.clockFormat)}</strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Salió</span>
                              <strong>{formatShortTime(seg.departedAt, settings.clockFormat)}</strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Duración</span>
                              <strong>{formatDurationHm(seg.durationSeconds)}</strong>
                            </div>
                            <div className="timeline-address">
                              <MapPin size={12} />
                              <span>
                                {seg.address || `${seg.lat.toFixed(4)}, ${seg.lng.toFixed(4)}`}
                              </span>
                            </div>
                          </button>
                        ) : (
                          <button
                            key={`trip-${idx}`}
                            type="button"
                            className="timeline-card timeline-trip"
                            onClick={() => {
                              setPlaybackPlaying(false);
                              setPlaybackIdx(seg.startIdx);
                              if (isMobileViewport()) {
                                setLeftDockCollapsed(true);
                                setOpenPopover(null);
                              }
                            }}
                          >
                            <div className="tc-head">
                              <span className="timeline-trip-icon">
                                <Route size={15} />
                              </span>
                              <strong>
                                Viaje · {seg.distanceKm.toFixed(1).replace('.', ',')} km
                              </strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Salida</span>
                              <strong>{formatShortTime(seg.startedAt, settings.clockFormat)}</strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Llegada</span>
                              <strong>{formatShortTime(seg.endedAt, settings.clockFormat)}</strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Duración</span>
                              <strong>{formatDurationHm(seg.durationSeconds)}</strong>
                            </div>
                            <div className="timeline-kv">
                              <span>Vel. máx</span>
                              <strong>{formatSpeed(seg.maxSpeedKmh, settings.speedUnit)}</strong>
                            </div>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {leftDockCollapsed && (
        <button
          type="button"
          className="dock-reopen-btn"
          onClick={() => {
            setOpenPopover(null);
            setLeftDockCollapsed(false);
          }}
          title="Abrir panel de flota"
          aria-label="Abrir panel de flota"
        >
          {isMonitorLayout ? (
            <>
              <ChevronLeft size={16} />
              <span>Flota ({devices.length})</span>
            </>
          ) : (
            <>
              <ChevronRight size={16} />
              <span>Flota ({devices.length})</span>
            </>
          )}
        </button>
      )}

      {/* 4. Barra flotante superior derecha estilo TrackeraX */}
      <div className="top-float-bar" ref={topBarRef}>
        <div className="mobile-brand-mini">
          <div className="sidebar-brand-icon brand-icon-sm">
            <Navigation size={15} />
          </div>
          <button
            type="button"
            className="btn btn-primary btn-xs icon-pill-btn"
            onClick={() => openModal('newDevice')}
            title="Registrar moto"
            aria-label="Registrar moto"
          >
            <Plus size={14} />
          </button>
        </div>

        <div className="float-menu-anchor">
          <button
            type="button"
            className={`float-pill-btn ${openPopover === 'tools' ? 'active' : ''}`}
            onClick={() => setOpenPopover((prev) => (prev === 'tools' ? null : 'tools'))}
            aria-expanded={openPopover === 'tools'}
          >
            <Briefcase size={15} />
            <span className="hide-sm">Herramientas</span>
            <ChevronDown size={13} />
          </button>

          {openPopover === 'tools' && (
            <div className="float-popover tools-popover" role="menu">
              <button type="button" role="menuitem" onClick={() => openModal('alerts')}>
                <ShieldAlert size={15} />
                <span>Alertas</span>
              </button>
              <button type="button" role="menuitem" onClick={() => openModal('events')}>
                <Bell size={15} />
                <span>Eventos (Historial)</span>
                {unreadCount > 0 && <span className="badge badge-red badge-mini">{unreadCount}</span>}
              </button>
              <button type="button" role="menuitem" onClick={() => openModal('schedules')}>
                <Clock size={15} />
                <span>Bloqueo por hora</span>
              </button>
              <button type="button" role="menuitem" onClick={() => openModal('commands')}>
                <Terminal size={15} />
                <span>Enviar Comando</span>
              </button>
              <button type="button" role="menuitem" onClick={() => openModal('compliance')}>
                <FileCheck2 size={15} />
                <span>Documentos y Pico y Placa</span>
              </button>
              <button type="button" role="menuitem" onClick={() => openModal('installManual')}>
                <Wrench size={15} />
                <span>Manual: Instalar GPS Real</span>
                <span className="badge badge-blue badge-mini">GUÍA</span>
              </button>
              {user.role === 'admin' && (
                <button type="button" role="menuitem" onClick={() => openModal('admin')}>
                  <ShieldCheck size={15} />
                  <span>Administración</span>
                </button>
              )}
              {canUseSandbox && (
                <button type="button" role="menuitem" onClick={() => openModal('test')}>
                  <FlaskConical size={15} />
                  <span>Pruebas / Simulador</span>
                </button>
              )}
              <div className="popover-divider" />
              <a href={SWAGGER_URL} target="_blank" rel="noreferrer" onClick={() => setOpenPopover(null)}>
                <BookOpen size={15} />
                <span>Swagger API (/docs)</span>
              </a>
            </div>
          )}
        </div>

        <button
          type="button"
          className="float-icon-btn"
          onClick={() => openModal('settings')}
          title="Configuración"
          aria-label="Configuración"
        >
          <Settings size={17} />
        </button>

        <button
          type="button"
          className="float-icon-btn hide-xs"
          onClick={() => openModal('appearance')}
          title="Cambiar apariencia y diseño"
          aria-label="Cambiar apariencia"
        >
          <Palette size={17} />
        </button>

        <button
          type="button"
          className="float-icon-btn"
          onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          aria-label="Cambiar tema"
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        <button
          type="button"
          className="float-icon-btn notif-btn"
          onClick={() => openModal('events')}
          title="Notificaciones y eventos"
          aria-label="Notificaciones y eventos"
        >
          <Bell size={17} />
          {unreadCount > 0 && (
            <span className="notif-badge-dot">{unreadCount > 99 ? '99+' : unreadCount}</span>
          )}
        </button>

        <div className="float-bar-divider" />

        <div className="float-menu-anchor">
          <button
            type="button"
            className={`float-user-btn ${openPopover === 'account' ? 'active' : ''}`}
            onClick={() => setOpenPopover((prev) => (prev === 'account' ? null : 'account'))}
            aria-expanded={openPopover === 'account'}
          >
            <span className="avatar-circle avatar-sm">
              {user.avatarData ? (
                <img src={user.avatarData} alt={user.name} />
              ) : (
                <span>{getUserInitials(user.name)}</span>
              )}
            </span>
            <span className="float-user-name hide-sm">{user.name}</span>
            <ChevronDown size={13} />
          </button>

          {openPopover === 'account' && (
            <div className="float-popover account-popover" role="menu">
              <div className="account-popover-head">
                <strong>{user.name}</strong>
                <span>{user.email}</span>
                <div className="flex-row" style={{ gap: 5, marginTop: 4 }}>
                  <span className="badge badge-blue">
                    {user.role === 'admin' ? 'Admin' : 'Cliente'}
                  </span>
                  {user.companyName && (
                    <span className="badge badge-company">
                      <Building2 size={10} /> {user.companyName}
                    </span>
                  )}
                </div>
              </div>
              <div className="popover-divider" />
              <button type="button" role="menuitem" onClick={() => openModal('profile')}>
                <UserCircle size={15} />
                <span>Mi perfil</span>
              </button>
              <button type="button" role="menuitem" onClick={() => openModal('newDevice')}>
                <Plus size={15} />
                <span>Registrar moto</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => openModal('installApp')}
              >
                <Smartphone size={15} />
                <span>Instalar app (Celular / PC)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenPopover(null);
                  setDockTab('history');
                  setLeftDockCollapsed(false);
                }}
              >
                <History size={15} />
                <span>Historial de rutas</span>
              </button>
              <div className="popover-divider" />
              <button
                type="button"
                role="menuitem"
                className="popover-danger"
                onClick={handleLogout}
              >
                <LogOut size={15} />
                <span>Cerrar sesión</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 5. Widget flotante colapsable Estados de flota (arriba derecha junto a la barra vertical) */}
      {settings.showStatusWidget && (
        <div className={`fleet-status-widget ${statusWidgetCollapsed ? 'collapsed' : ''}`}>
          <button
            type="button"
            className="fsw-header"
            onClick={() => setStatusWidgetCollapsed((v) => !v)}
            title="Mostrar u ocultar resumen de estados"
          >
            <span>Estados de flota</span>
            <strong>{statusWidgetCollapsed ? '+' : '–'}</strong>
          </button>
          {!statusWidgetCollapsed && (
            <div className="fsw-list">
              {(
                [
                  ['all', 'Total', '#64748b', fleetCounts.total],
                  ['moving', 'En Movimiento', '#10b981', fleetCounts.moving],
                  ['stopped', 'Detenido', '#eab308', fleetCounts.stopped],
                  ['locked', 'Bloqueado', '#ef4444', fleetCounts.locked],
                  ['pending', 'En espera', '#f97316', fleetCounts.pending],
                  ['offline', 'Desconectado', '#94a3b8', fleetCounts.offline],
                ] as Array<[StatusFilter, string, string, number]>
              ).map(([key, label, color, count]) => (
                <button
                  key={key}
                  type="button"
                  className={`fsw-row ${statusFilter === key ? 'active' : ''}`}
                  onClick={() =>
                    setStatusFilter((prev) => (prev === key && key !== 'all' ? 'all' : key))
                  }
                >
                  <span className="fsw-label">
                    <span className="status-dot" style={{ background: color }} />
                    {label}
                  </span>
                  <strong>{count}</strong>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6. Pila inferior unificada: Reproductor de rutas SIEMPRE arriba del cuadro del vehículo */}
      {!geofencePick &&
        ((historyRoute && historyRoute.positions.length > 1 && activePlaybackPoint) ||
          (selectedDevice && settings.showMapHud)) && (
          <div className={`bottom-map-stack ${leftDockCollapsed ? 'dock-collapsed' : ''}`}>
            {historyRoute && historyRoute.positions.length > 1 && activePlaybackPoint && (
              <div className="playback-bar" role="region" aria-label="Reproductor de ruta">
                <button
                  type="button"
                  className="btn btn-primary btn-xs icon-pill-btn"
                  onClick={() => {
                    if (playbackIdx >= historyRoute.positions.length - 1) setPlaybackIdx(0);
                    setPlaybackPlaying((v) => !v);
                  }}
                  title={playbackPlaying ? 'Pausar' : 'Reproducir recorrido'}
                >
                  {playbackPlaying ? <Pause size={13} /> : <Play size={13} />}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() =>
                    setPlaybackSpeed((prev) =>
                      prev === 1 ? 2 : prev === 2 ? 5 : prev === 5 ? 10 : 1
                    )
                  }
                  title="Cambiar velocidad de reproducción"
                >
                  {playbackSpeed}x
                </button>
                <input
                  type="range"
                  min={0}
                  max={historyRoute.positions.length - 1}
                  value={Math.min(playbackIdx, historyRoute.positions.length - 1)}
                  onChange={(e) => {
                    setPlaybackPlaying(false);
                    setPlaybackIdx(Number(e.target.value));
                  }}
                  className="playback-scrubber"
                  aria-label="Posición en el recorrido"
                />
                <span className="playback-meta">
                  <b>{formatSpeed(activePlaybackPoint.speedKmh, settings.speedUnit)}</b>
                  <small>
                    {formatDateTime(
                      activePlaybackPoint.recordedAt,
                      settings.dateFormat,
                      settings.clockFormat
                    )}
                  </small>
                </span>
                <button
                  type="button"
                  className="btn btn-outline btn-xs icon-pill-btn"
                  onClick={clearHistoryRoute}
                  title="Cerrar reproductor y limpiar ruta"
                  aria-label="Cerrar reproductor"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {selectedDevice && settings.showMapHud && (
              <div className="map-hud">
                <div className="hud-vehicle">
                  <span className={`status-led ${getLedClass(selectedDevice)}`} />
                  <div>
                    <div className="flex-row" style={{ gap: 6 }}>
                      <strong>{selectedDevice.name}</strong>
                      {selectedDevice.plate && (
                        <span className="badge badge-blue">{selectedDevice.plate}</span>
                      )}
                      {selectedDevice.companyName && (
                        <span className="badge badge-company">{selectedDevice.companyName}</span>
                      )}
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                      {selectedDevice.lastPosition?.address ||
                        selectedDevice.ownerName ||
                        selectedDevice.uniqueId}
                    </div>
                  </div>
                </div>

                {selectedDevice.lastPosition && (
                  <div className="hud-telemetry">
                    <span className="flex-row" style={{ gap: 4 }}>
                      <Gauge size={14} />{' '}
                      <strong>
                        {formatSpeed(selectedDevice.lastPosition.speedKmh, settings.speedUnit)}
                      </strong>
                    </span>
                    <span className="flex-row" style={{ gap: 4 }}>
                      <Battery size={14} /> <strong>{selectedDevice.lastPosition.battery}%</strong>
                    </span>
                    <span
                      className={`badge ${
                        selectedDevice.lastPosition.ignition ? 'badge-green' : 'badge-amber'
                      }`}
                    >
                      {selectedDevice.lastPosition.ignition ? 'IGNICIÓN ON' : 'IGNICIÓN OFF'}
                    </span>
                  </div>
                )}

                <div className="hud-actions">
                  <button
                    type="button"
                    disabled={busyDeviceId === selectedDevice.id}
                    className={`btn btn-sm ${
                      selectedDevice.engineLocked ? 'btn-control-unlock' : 'btn-control-lock'
                    }`}
                    onClick={() => void handleQuickLockToggle(selectedDevice)}
                  >
                    {selectedDevice.engineLocked ? <Unlock size={14} /> : <Lock size={14} />}
                    {selectedDevice.engineLocked ? 'Desbloquear' : 'Bloquear'}
                  </button>
                  <button
                    type="button"
                    disabled={busyDeviceId === selectedDevice.id}
                    className={`btn btn-sm ${
                      selectedDevice.lastPosition?.ignition
                        ? 'btn-control-lock'
                        : 'btn-control-start'
                    }`}
                    onClick={() =>
                      void handleQuickIgnition(
                        selectedDevice,
                        selectedDevice.lastPosition?.ignition ? 'stop' : 'start'
                      )
                    }
                  >
                    {selectedDevice.lastPosition?.ignition ? (
                      <Power size={14} />
                    ) : (
                      <Zap size={14} />
                    )}
                    {selectedDevice.lastPosition?.ignition ? 'Apagar' : 'Encender'}
                  </button>
                  {selectedDevice.lastPosition && (
                    <>
                      <a
                        href={`https://www.google.com/maps?q=${selectedDevice.lastPosition.lat},${selectedDevice.lastPosition.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-outline btn-sm hud-link-btn"
                        title="Abrir en Google Maps"
                        aria-label="Abrir en Google Maps"
                      >
                        <ExternalLink size={14} />
                      </a>
                      <a
                        href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${selectedDevice.lastPosition.lat},${selectedDevice.lastPosition.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-outline btn-sm hud-link-btn"
                        title="Abrir en Google Street View"
                        aria-label="Abrir en Google Street View"
                      >
                        <MapPin size={14} />
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => openModal('deviceDetail')}
                  >
                    <SlidersHorizontal size={14} /> Detalles
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm hud-close-btn"
                    onClick={() => setSelectedDeviceId(null)}
                    title="Cerrar barra inferior"
                    aria-label="Cerrar barra inferior"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      {/* 7. Sistema de ventanas emergentes (Modal Popups) sobre el mapa difuminado */}
      {activeModal && (
        <div
          className="modal-backdrop"
          onClick={() => setActiveModal(null)}
          role="dialog"
          aria-modal="true"
          aria-label={modalTitle}
        >
          <div
            className={`modal-dialog ${MODAL_META[activeModal].size}${
              activeModal === 'admin' && adminProMode ? ' modal-pro' : ''
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h3>{modalTitle}</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveModal(null)}
                title="Cerrar (Esc)"
                aria-label="Cerrar ventana"
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              {(activeModal === 'alerts' || activeModal === 'events') && (
                <AlarmsPanel
                  initialSubTab={activeModal === 'events' ? 'events' : 'alerts'}
                  devices={devices}
                  notifications={notifications}
                  dateFormat={settings.dateFormat}
                  clockFormat={settings.clockFormat}
                  onLocateDevice={(deviceId) => {
                    setSelectedDeviceId(deviceId);
                    setHiddenDeviceIds((prev) => {
                      if (!prev.has(deviceId)) return prev;
                      const next = new Set(prev);
                      next.delete(deviceId);
                      return next;
                    });
                    setActiveModal(null);
                  }}
                  onRefreshNotifications={() => void refreshAll()}
                  onFeedback={pushToast}
                />
              )}

              {activeModal === 'schedules' && (
                <LockSchedulePanel devices={devices} onFeedback={pushToast} />
              )}

              {activeModal === 'commands' && (
                <CommandsPanel
                  devices={devices}
                  dateFormat={settings.dateFormat}
                  clockFormat={settings.clockFormat}
                  onDeviceUpdated={(updated) =>
                    setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
                  }
                  onFeedback={pushToast}
                />
              )}

              {activeModal === 'compliance' && (
                <CompliancePanel
                  devices={devices}
                  initialDeviceId={selectedDeviceId}
                  defaultPageSize={settings.listPageSize}
                  dropdownPageSize={settings.dropdownPageSize}
                  onRefreshNotifications={() => void refreshAll()}
                  onFeedback={pushToast}
                />
              )}

              {activeModal === 'admin' && user.role === 'admin' && (
                <AdminPanel
                  devices={devices}
                  defaultPageSize={settings.listPageSize}
                  dropdownPageSize={settings.dropdownPageSize}
                  onRefreshAll={() => void refreshAll('admin')}
                  onOpenInstallManual={() => openModal('installManual')}
                  onFeedback={pushToast}
                  onProModeChange={setAdminProMode}
                />
              )}

              {activeModal === 'installManual' && (
                <GpsInstallManualModal
                  isAdmin={user.role === 'admin'}
                  onOpenNewDevice={() => openModal('newDevice')}
                  onSyncTraccar={
                    user.role === 'admin'
                      ? async () => {
                          try {
                            const res = await api.adminSyncTraccar();
                            pushToast(
                              res.skipped
                                ? `Sincronización omitida: ${res.reason || 'sin configurar'}`
                                : `Traccar sincronizado: ${res.linked} vinculados, ${res.positionsIngested} posiciones.`,
                              res.skipped ? 'warning' : 'info'
                            );
                            await refreshAll('admin');
                          } catch (err) {
                            pushToast((err as Error).message, 'critical');
                          }
                        }
                      : undefined
                  }
                  onFeedback={pushToast}
                />
              )}

              {activeModal === 'test' && canUseSandbox && (
                <TestSandboxPanel
                  devices={devices}
                  onRefreshAll={() => void refreshAll()}
                  onFeedback={pushToast}
                />
              )}

              {(activeModal === 'settings' || activeModal === 'appearance') && (
                <SettingsPanel
                  initialSubTab={activeModal === 'appearance' ? 'appearance' : 'main'}
                  user={user}
                  theme={theme}
                  settings={settings}
                  onChangeTheme={setTheme}
                  onChangeSettings={setSettings}
                  onUserUpdated={setUser}
                  onFeedback={pushToast}
                />
              )}

              {activeModal === 'profile' && (
                <ProfilePanel user={user} onUserUpdated={setUser} onFeedback={pushToast} />
              )}

              {activeModal === 'installApp' && (
                <InstallAppView
                  compact
                  onSkip={() => setActiveModal(null)}
                  skipLabel="Cerrar"
                />
              )}

              {activeModal === 'newDevice' && (
                <form onSubmit={handleCreateDevice} className="stack" style={{ gap: 12 }}>
                  <div className="new-dev-manual-hint">
                    <div>
                      <strong>¿Vas a instalar un GPS físico real?</strong>
                      <span>
                        Aquí solo enlazas el IMEI de 15 dígitos; la IP y el puerto se configuran por SMS en el equipo.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => openModal('installManual')}
                    >
                      <Wrench size={12} /> Manual paso a paso
                    </button>
                  </div>
                  <div>
                    <label className="field-label">Nombre del vehículo / moto</label>
                    <input
                      required
                      placeholder="Ej: Yamaha FZ 25"
                      value={newDevName}
                      onChange={(e) => setNewDevName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">IMEI / ID único</label>
                    <input
                      required
                      placeholder="Ej: 861234567890123"
                      value={newDevImei}
                      onChange={(e) => setNewDevImei(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Placa (opcional)</label>
                    <input
                      placeholder="Ej: MOT-45D"
                      value={newDevPlate}
                      onChange={(e) => setNewDevPlate(e.target.value)}
                    />
                  </div>
                  {user.role === 'admin' && (
                    <>
                      <div>
                        <label className="field-label">Cliente / Dueño asignado</label>
                        <SearchableSelect
                          options={ownerSelectOptions}
                          value={newDevOwnerId}
                          onChange={(val) => {
                            setNewDevOwnerId(val);
                            if (val) {
                              const picked = adminUsers.find((u) => String(u.id) === val);
                              setNewDevCompanyId(picked?.companyId ? String(picked.companyId) : '');
                            }
                          }}
                          emptyOptionLabel="Mi cuenta (Administrador)"
                          placeholder="Mi cuenta (Administrador)"
                          searchPlaceholder="Buscar cliente, correo o tel..."
                          pageSize={settings.dropdownPageSize}
                          ariaLabel="Cliente / Dueño asignado"
                        />
                      </div>
                      <div>
                        <label className="field-label">Empresa asignada (opcional)</label>
                        <SearchableSelect
                          options={companyAssignOptions}
                          value={newDevCompanyId}
                          onChange={setNewDevCompanyId}
                          emptyOptionLabel="Sin empresa (Particular)"
                          placeholder="Sin empresa (Particular)"
                          searchPlaceholder="Buscar empresa o NIT..."
                          pageSize={settings.dropdownPageSize}
                          ariaLabel="Empresa asignada"
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="field-label">Tipo de vehículo (motos, adventure, scooter, carros)</label>
                    <VehicleIconPicker
                      value={newDevIconKey}
                      onChange={setNewDevIconKey}
                    />
                  </div>
                  <div className="flex-row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setActiveModal(null)}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="btn btn-primary">
                      <Plus size={15} /> Guardar moto
                    </button>
                  </div>
                </form>
              )}

              {activeModal === 'deviceDetail' && selectedDevice && (
                <DeviceDetailDrawer
                  inModal
                  device={selectedDevice}
                  onClose={() => setActiveModal(null)}
                  onStartGeofencePick={handleStartGeofencePick}
                  onOpenCompliance={() => openModal('compliance')}
                  onUpdated={(updated) =>
                    setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
                  }
                  onDeleted={(id) => {
                    setDevices((prev) => prev.filter((d) => d.id !== id));
                    setSelectedDeviceId(null);
                    setActiveModal(null);
                  }}
                  onFeedback={pushToast}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Recuadro de permiso de notificaciones del sistema (estilo nativo móvil) */}
      {showNotifPrompt && (
        <div className="notif-perm-backdrop" role="dialog" aria-modal="true" aria-label="Permitir notificaciones">
          <div className="notif-perm-card">
            <div className="notif-perm-head">
              <span className="notif-perm-icon" aria-hidden="true">
                <Bell size={22} />
              </span>
              <div className="notif-perm-title">
                ¿Permitir que <strong>MotoTrack</strong> te envíe notificaciones?
              </div>
            </div>
            <p className="notif-perm-sub">
              Recibe alertas en tiempo real de SOS, exceso de velocidad, corte de batería y bloqueo de motor en tu teléfono o computador.
            </p>
            <div className="notif-perm-actions">
              <button
                type="button"
                className="notif-perm-btn allow"
                onClick={async () => {
                  setShowNotifPrompt(false);
                  const perm = await requestSystemNotificationPermission();
                  if (perm === 'granted') {
                    await showSystemNotification(
                      'MotoTrack GPS',
                      'Notificaciones activadas. Recibirás alertas en vivo de tus vehículos.',
                      'mototrack-welcome'
                    );
                    pushToast('Notificaciones del sistema activadas', 'info');
                  } else if (perm === 'denied') {
                    localStorage.setItem('mototrack_notif_prompt_dismissed', 'true');
                    pushToast('Notificaciones bloqueadas en el navegador', 'warning');
                  }
                }}
              >
                Permitir
              </button>
              <button
                type="button"
                className="notif-perm-btn deny"
                onClick={() => {
                  localStorage.setItem('mototrack_notif_prompt_dismissed', 'true');
                  setShowNotifPrompt(false);
                }}
              >
                No permitir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notificaciones emergentes (Toast) */}
      <div className="toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.severity}`}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
};
