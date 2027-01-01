import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Battery,
  Bell,
  BookOpen,
  Building2,
  Clock,
  FlaskConical,
  Gauge,
  Lock,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  Plus,
  Power,
  Route,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
  Unlock,
  UserCircle,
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
import { CommandsPanel } from './components/CommandsPanel';
import { DeviceDetailDrawer } from './components/DeviceDetailDrawer';
import { LockSchedulePanel } from './components/LockSchedulePanel';
import { LoginPage } from './components/LoginPage';
import { MapView } from './components/MapView';
import { ProfilePanel } from './components/ProfilePanel';
import { RoutesPanel } from './components/RoutesPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { TestSandboxPanel } from './components/TestSandboxPanel';
import {
  AppSettings,
  MapLayerKey,
  formatSpeed,
  loadSettings,
  playAlertBeep,
  saveSettings,
} from './mapLayers';
import { AppNotification, Company, Device, User } from './types';

type TabKey =
  | 'map'
  | 'routes'
  | 'schedules'
  | 'alarms'
  | 'commands'
  | 'admin'
  | 'test'
  | 'settings'
  | 'profile';
type StatusFilter = 'all' | 'active' | 'moving' | 'stopped' | 'locked' | 'pending' | 'offline';
type ThemeMode = 'dark' | 'light';

interface ToastItem {
  id: number;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

const THEME_KEY = 'mototrack_theme';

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
  const [tab, setTab] = useState<TabKey>('map');
  const [devices, setDevices] = useState<Device[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wsOnline, setWsOnline] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [busyDeviceId, setBusyDeviceId] = useState<number | null>(null);

  // Filtros en lista lateral de vehículos
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [companyFilter, setCompanyFilter] = useState<string>('');
  const [statusWidgetCollapsed, setStatusWidgetCollapsed] = useState(false);

  // Registro rápido de vehículo
  const [showNewDevice, setShowNewDevice] = useState(false);
  const [newDevName, setNewDevName] = useState('');
  const [newDevImei, setNewDevImei] = useState('');
  const [newDevPlate, setNewDevPlate] = useState('');
  const [newDevCompanyId, setNewDevCompanyId] = useState('');
  const toastSeq = useRef(0);

  // Aplicar tema Dual 2027 (Oscuro OLED / Claro Familiar) y densidad UI
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ui-style', settings.uiStyle);
  }, [settings.uiStyle]);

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
        const [devs, notifs, comps] = await Promise.all([
          api.devices(),
          api.notifications(),
          role === 'admin' ? api.adminCompanies().catch(() => []) : Promise.resolve([]),
        ]);
        setDevices(devs);
        setNotifications(notifs);
        if (role === 'admin') {
          setCompanies(comps);
        }
      } catch (err) {
        pushToast((err as Error).message, 'critical');
      }
    },
    [pushToast, user?.role]
  );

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
          const payload = msg.data as { device: Device };
          setDevices((prev) => prev.map((d) => (d.id === payload.device.id ? payload.device : d)));
        } else if (msg.event === 'device_update') {
          const updated = msg.data as Device;
          setDevices((prev) => {
            const exists = prev.some((d) => d.id === updated.id);
            return exists ? prev.map((d) => (d.id === updated.id ? updated : d)) : [...prev, updated];
          });
        } else if (msg.event === 'notification_new') {
          const n = msg.data as AppNotification;
          setNotifications((prev) => [n, ...prev]);
          if (n.severity === 'critical' && settingsRef.current.soundAlerts) {
            playAlertBeep();
          }
          pushToast(`${n.title}: ${n.message}`, n.severity);
        }
      } catch {
        // Ignorar trama no JSON
      }
    };

    return () => ws.close();
  }, [token, user, pushToast]);

  const handleLogout = () => {
    clearStoredSession();
    setUser(null);
    setToken(null);
    setDevices([]);
    setCompanies([]);
    setNotifications([]);
    setSelectedDeviceId(null);
    setDrawerOpen(false);
    setTab('map');
  };

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createDevice({
        name: newDevName.trim(),
        uniqueId: newDevImei.trim(),
        plate: newDevPlate.trim() || undefined,
        companyId:
          user?.role === 'admin' && newDevCompanyId ? Number(newDevCompanyId) : undefined,
        initialLat: 4.6533,
        initialLng: -74.0836,
      });
      setDevices((prev) => [...prev, created]);
      setSelectedDeviceId(created.id);
      setDrawerOpen(true);
      setShowNewDevice(false);
      setNewDevName('');
      setNewDevImei('');
      setNewDevPlate('');
      setNewDevCompanyId('');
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

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (companyFilter && String(d.companyId ?? '') !== companyFilter) return false;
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
  }, [devices, searchQuery, statusFilter, companyFilter]);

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

  if (!user || !token) {
    return (
      <LoginPage
        onSuccess={(u, t) => {
          setUser(u);
          setToken(t);
          setTab('map');
        }}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const onlineCount = devices.filter((d) => d.status === 'online').length;
  const lockedCount = devices.filter((d) => d.engineLocked).length;
  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) || null;

  const getLedClass = (d: Device) => {
    if (d.engineLocked) return 'locked';
    if (d.pendingLock) return 'pending';
    if ((d.lastPosition?.speedKmh ?? 0) > 0) return 'moving';
    return 'idle';
  };

  return (
    <div className="app-shell">
      {/* Barra lateral */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-brand-icon">
            <Navigation size={18} />
          </div>
          <div>
            <strong style={{ fontSize: '0.98rem' }}>MotoTrack GPS</strong>
            <div className="flex-row" style={{ gap: 5, fontSize: '0.73rem', color: 'var(--muted)' }}>
              <span className={`ws-dot ${wsOnline ? 'online' : 'offline'}`} />
              {wsOnline ? 'En vivo (WS)' : 'Reconectando...'}
            </div>
          </div>
        </div>

        <nav className="nav-list">
          <button
            type="button"
            className={`nav-item ${tab === 'map' ? 'active' : ''}`}
            onClick={() => setTab('map')}
          >
            <span className="nav-item-left"><MapPin size={17} /> Mapa en vivo</span>
            <span className="badge badge-blue">{devices.length}</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'routes' ? 'active' : ''}`}
            onClick={() => setTab('routes')}
          >
            <span className="nav-item-left"><Route size={17} /> Rutas y descargas</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'schedules' ? 'active' : ''}`}
            onClick={() => setTab('schedules')}
          >
            <span className="nav-item-left"><Clock size={17} /> Bloqueo por hora</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'alarms' ? 'active' : ''}`}
            onClick={() => setTab('alarms')}
          >
            <span className="nav-item-left"><Bell size={17} /> Alertas y eventos</span>
            {unreadCount > 0 && <span className="badge badge-red">{unreadCount}</span>}
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'commands' ? 'active' : ''}`}
            onClick={() => setTab('commands')}
          >
            <span className="nav-item-left"><Terminal size={17} /> Enviar Comando</span>
          </button>
          {user.role === 'admin' && (
            <button
              type="button"
              className={`nav-item ${tab === 'admin' ? 'active' : ''}`}
              onClick={() => setTab('admin')}
            >
              <span className="nav-item-left"><ShieldCheck size={17} /> Administración</span>
            </button>
          )}
          <button
            type="button"
            className={`nav-item ${tab === 'test' ? 'active' : ''}`}
            onClick={() => setTab('test')}
          >
            <span className="nav-item-left"><FlaskConical size={17} /> Pruebas / Simulador</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'settings' ? 'active' : ''}`}
            onClick={() => setTab('settings')}
          >
            <span className="nav-item-left"><Settings size={17} /> Configuración</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => setTab('profile')}
          >
            <span className="nav-item-left"><UserCircle size={17} /> Mi perfil</span>
          </button>
          <a href={SWAGGER_URL} target="_blank" rel="noreferrer" className="nav-item">
            <span className="nav-item-left"><BookOpen size={17} /> Swagger API (/docs)</span>
          </a>
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <strong style={{ fontSize: '0.86rem' }}>{user.name}</strong>
            <span className="text-muted" style={{ fontSize: '0.74rem' }}>
              {user.role === 'admin' ? 'Administrador Global' : 'Cuenta Cliente'}
            </span>
            {user.companyName && (
              <span className="badge badge-company" style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                <Building2 size={11} /> {user.companyName}
              </span>
            )}
          </div>
          <button type="button" className="btn btn-outline btn-sm btn-block" onClick={handleLogout}>
            <LogOut size={15} /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido Principal */}
      <div className="main-content">
        <header className="topbar">
          <div className="topbar-meta">
            <strong style={{ fontSize: '1rem' }}>
              {tab === 'map' && 'Monitoreo GPS en Tiempo Real'}
              {tab === 'routes' && 'Historial de Rutas y Exportación'}
              {tab === 'schedules' && 'Bloqueo Automático Programado por Hora'}
              {tab === 'alarms' && 'Centro de Alertas y Eventos'}
              {tab === 'commands' && 'Enviar Comando GPRS y Plantillas'}
              {tab === 'admin' && 'Panel Administrador — Empresas y Flota'}
              {tab === 'test' && 'Sandbox de Pruebas API y Simulador'}
              {tab === 'settings' && 'Configuración de Mapas, Alertas y Sistema'}
              {tab === 'profile' && 'Configuración de Mi Perfil'}
            </strong>
            <span className="badge badge-company">
              <Building2 size={12} />
              {user.role === 'admin'
                ? 'Vista Global Multi-Empresa'
                : user.companyName || 'Flota Personal'}
            </span>
            <span className="badge badge-green">En línea: {onlineCount}</span>
            <span className="badge badge-red">Bloqueadas: {lockedCount}</span>
          </div>

          <div className="flex-row">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title="Cambiar entre tema Oscuro 2027 y Claro Clásico"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              {theme === 'dark' ? 'Claro' : 'Oscuro'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowNewDevice((v) => !v)}
            >
              <Plus size={15} /> Registrar moto
            </button>
          </div>
        </header>

        {/* Modal rápido crear dispositivo */}
        {showNewDevice && (
          <div
            style={{
              padding: '12px 20px',
              background: 'var(--surface-2)',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <form onSubmit={handleCreateDevice} className="flex-row">
              <input
                required
                placeholder="Nombre (ej: Yamaha FZ 25)"
                value={newDevName}
                onChange={(e) => setNewDevName(e.target.value)}
                style={{ maxWidth: 220 }}
              />
              <input
                required
                placeholder="IMEI / ID único (ej: 86123456789)"
                value={newDevImei}
                onChange={(e) => setNewDevImei(e.target.value)}
                style={{ maxWidth: 210 }}
              />
              <input
                placeholder="Placa (ej: MOT-45D)"
                value={newDevPlate}
                onChange={(e) => setNewDevPlate(e.target.value)}
                style={{ maxWidth: 135 }}
              />
              {user.role === 'admin' && companies.length > 0 && (
                <select
                  value={newDevCompanyId}
                  onChange={(e) => setNewDevCompanyId(e.target.value)}
                  style={{ maxWidth: 220 }}
                >
                  <option value="">Empresa opcional</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.vehicleCount ?? 0}/{c.maxVehicles})
                    </option>
                  ))}
                </select>
              )}
              <button type="submit" className="btn btn-success btn-sm">
                Guardar moto
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowNewDevice(false)}
              >
                Cancelar
              </button>
            </form>
          </div>
        )}

        {tab === 'map' && (
          <div className="map-layout">
            {/* Lista lateral con filtros y acciones rápidas */}
            <div className="device-rail">
              <div className="flex-between">
                <strong style={{ fontSize: '0.88rem' }}>
                  {user.role === 'admin' ? 'Toda la flota' : 'Mis vehículos'} ({filteredDevices.length}
                  {filteredDevices.length !== devices.length ? ` / ${devices.length}` : ''})
                </strong>
              </div>

              <div className="rail-filters">
                <div className="search-box">
                  <Search size={14} />
                  <input
                    placeholder="Buscar moto, placa, IMEI o dueño..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                {user.role === 'admin' && companies.length > 0 && (
                  <select
                    value={companyFilter}
                    onChange={(e) => setCompanyFilter(e.target.value)}
                    aria-label="Filtrar por empresa"
                  >
                    <option value="">Todas las empresas</option>
                    {companies.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name} ({c.vehicleCount ?? 0}/{c.maxVehicles})
                      </option>
                    ))}
                  </select>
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
              </div>

              {filteredDevices.length === 0 ? (
                <p className="text-muted">
                  {devices.length === 0
                    ? 'No tienes motos registradas aún. Pulsa "Registrar moto".'
                    : 'Ningún vehículo coincide con los filtros.'}
                </p>
              ) : (
                filteredDevices.map((d) => {
                  const pos = d.lastPosition;
                  const isIgnitionOn = Boolean(pos?.ignition);
                  const isBusy = busyDeviceId === d.id;
                  return (
                    <div
                      key={d.id}
                      className={`device-card ${selectedDeviceId === d.id ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedDeviceId(d.id);
                      }}
                    >
                      <div className="flex-between">
                        <div className="flex-row" style={{ gap: 7, flexWrap: 'nowrap' }}>
                          <span className={`status-led ${getLedClass(d)}`} />
                          <strong>{d.name}</strong>
                        </div>
                        {d.engineLocked ? (
                          <span className="badge badge-red">BLOQUEADA</span>
                        ) : d.pendingLock ? (
                          <span className="badge badge-amber">ESPERANDO</span>
                        ) : (
                          <span className="badge badge-green">
                            {formatSpeed(pos?.speedKmh || 0, settings.speedUnit)}
                          </span>
                        )}
                      </div>

                      <div className="flex-row" style={{ gap: 6 }}>
                        <span className="text-muted" style={{ fontSize: '0.79rem' }}>
                          {d.plate ? `Placa: ${d.plate}` : d.uniqueId}
                          {user.role === 'admin' && d.ownerName ? ` · ${d.ownerName}` : ''}
                        </span>
                        {d.companyName && (
                          <span className="badge badge-company" style={{ fontSize: '0.68rem' }}>
                            {d.companyName}
                          </span>
                        )}
                      </div>

                      {pos && (
                        <div className="flex-between" style={{ fontSize: '0.76rem' }}>
                          <span className="text-muted">
                            Bat: <strong>{pos.battery}%</strong> ·{' '}
                            <strong style={{ color: isIgnitionOn ? 'var(--success)' : 'var(--muted)' }}>
                              {isIgnitionOn ? 'Encendida' : 'Apagada'}
                            </strong>
                          </span>
                          <button
                            type="button"
                            className="btn btn-outline btn-xs"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDeviceId(d.id);
                              setDrawerOpen(true);
                            }}
                          >
                            Detalles
                          </button>
                        </div>
                      )}

                      {settings.showQuickCardActions && (
                        <div className="device-quick-actions">
                          <button
                            type="button"
                            disabled={isBusy}
                            className={`btn btn-xs ${d.engineLocked ? 'btn-control-unlock' : 'btn-control-lock'}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickLockToggle(d);
                            }}
                          >
                            {d.engineLocked ? <Unlock size={13} /> : <Lock size={13} />}
                            {d.engineLocked ? 'Desbloquear' : 'Bloquear'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            className={`btn btn-xs ${isIgnitionOn ? 'btn-control-lock' : 'btn-control-start'}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickIgnition(d, isIgnitionOn ? 'stop' : 'start');
                            }}
                          >
                            {isIgnitionOn ? <Power size={13} /> : <Zap size={13} />}
                            {isIgnitionOn ? 'Apagar moto' : 'Encender moto'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Escenario del mapa + HUD flotante inferior 2027 */}
            <div className="map-stage">
              <MapView
                devices={filteredDevices}
                selectedDeviceId={selectedDeviceId}
                mapLayer={settings.mapLayer}
                onChangeMapLayer={(next: MapLayerKey) =>
                  setSettings((prev) => ({ ...prev, mapLayer: next }))
                }
                showLabels={settings.showLabelsOnMap}
                showGeofences={settings.showGeofences}
                autoFollow={settings.autoFollowSelected}
                speedUnit={settings.speedUnit}
                onSelectDevice={(id) => {
                  setSelectedDeviceId(id);
                  setDrawerOpen(true);
                }}
              />

              {/* Widget flotante de estados de flota estilo TrackeraX */}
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
                          onClick={() => setStatusFilter(key)}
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
                      <div className="text-muted" style={{ fontSize: '0.76rem' }}>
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
                      {selectedDevice.engineLocked ? 'Desbloquear Motor' : 'Bloquear Motor'}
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
                      {selectedDevice.lastPosition?.ignition ? 'Apagar Moto' : 'Encender Moto'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setDrawerOpen((v) => !v)}
                    >
                      <SlidersHorizontal size={14} /> Editar / Detalles
                    </button>
                  </div>
                </div>
              )}
            </div>

            {drawerOpen && selectedDevice && (
              <DeviceDetailDrawer
                device={selectedDevice}
                onClose={() => setDrawerOpen(false)}
                onUpdated={(updated) =>
                  setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
                }
                onDeleted={(id) => {
                  setDevices((prev) => prev.filter((d) => d.id !== id));
                  setSelectedDeviceId(null);
                  setDrawerOpen(false);
                }}
                onFeedback={pushToast}
              />
            )}
          </div>
        )}

        {tab === 'routes' && (
          <RoutesPanel
            devices={devices}
            mapLayer={settings.mapLayer}
            onChangeMapLayer={(next: MapLayerKey) =>
              setSettings((prev) => ({ ...prev, mapLayer: next }))
            }
            speedUnit={settings.speedUnit}
            onFeedback={pushToast}
          />
        )}
        {tab === 'schedules' && <LockSchedulePanel devices={devices} onFeedback={pushToast} />}
        {tab === 'alarms' && (
          <AlarmsPanel
            devices={devices}
            notifications={notifications}
            dateFormat={settings.dateFormat}
            clockFormat={settings.clockFormat}
            onLocateDevice={(deviceId) => {
              setSelectedDeviceId(deviceId);
              setDrawerOpen(true);
              setTab('map');
            }}
            onRefreshNotifications={() => void refreshAll()}
            onFeedback={pushToast}
          />
        )}
        {tab === 'commands' && (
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
        {tab === 'admin' && user.role === 'admin' && (
          <AdminPanel
            devices={devices}
            onRefreshAll={() => void refreshAll('admin')}
            onFeedback={pushToast}
          />
        )}
        {tab === 'test' && (
          <TestSandboxPanel
            devices={devices}
            onRefreshAll={() => void refreshAll()}
            onFeedback={pushToast}
          />
        )}
        {tab === 'settings' && (
          <SettingsPanel
            user={user}
            theme={theme}
            settings={settings}
            onChangeTheme={setTheme}
            onChangeSettings={setSettings}
            onUserUpdated={setUser}
            onFeedback={pushToast}
          />
        )}
        {tab === 'profile' && (
          <ProfilePanel user={user} onUserUpdated={setUser} onFeedback={pushToast} />
        )}
      </div>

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
