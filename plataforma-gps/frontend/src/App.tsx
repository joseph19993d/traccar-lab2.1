import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Clock,
  FlaskConical,
  LogOut,
  MapPin,
  Navigation,
  Plus,
  Route,
  ShieldCheck,
  UserCircle,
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
import { DeviceDetailDrawer } from './components/DeviceDetailDrawer';
import { LockSchedulePanel } from './components/LockSchedulePanel';
import { LoginPage } from './components/LoginPage';
import { MapView } from './components/MapView';
import { ProfilePanel } from './components/ProfilePanel';
import { RoutesPanel } from './components/RoutesPanel';
import { TestSandboxPanel } from './components/TestSandboxPanel';
import { AppNotification, Device, User } from './types';

type TabKey = 'map' | 'routes' | 'schedules' | 'alarms' | 'admin' | 'test' | 'profile';

interface ToastItem {
  id: number;
  message: string;
  severity: 'info' | 'warning' | 'critical';
}

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [tab, setTab] = useState<TabKey>('map');
  const [devices, setDevices] = useState<Device[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [wsOnline, setWsOnline] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [showNewDevice, setShowNewDevice] = useState(false);
  const [newDevName, setNewDevName] = useState('');
  const [newDevImei, setNewDevImei] = useState('');
  const [newDevPlate, setNewDevPlate] = useState('');
  const toastSeq = useRef(0);

  const pushToast = useCallback((message: string, severity: 'info' | 'warning' | 'critical' = 'info') => {
    const id = ++toastSeq.current;
    setToasts((prev) => [{ id, message, severity }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const [devs, notifs] = await Promise.all([api.devices(), api.notifications()]);
      setDevices(devs);
      setNotifications(notifs);
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    }
  }, [pushToast]);

  // Validar sesión guardada al cargar
  useEffect(() => {
    if (!token) return;
    api
      .me()
      .then((me) => {
        setUser(me);
        void refreshAll();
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
    setNotifications([]);
    setTab('map');
  };

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createDevice({
        name: newDevName.trim(),
        uniqueId: newDevImei.trim(),
        plate: newDevPlate.trim() || undefined,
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
      pushToast(`Dispositivo "${created.name}" registrado`, 'info');
    } catch (err) {
      pushToast((err as Error).message, 'critical');
    }
  };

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
  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) || null;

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
          <button type="button" className={`nav-item ${tab === 'map' ? 'active' : ''}`} onClick={() => setTab('map')}>
            <span className="nav-item-left"><MapPin size={17} /> Mapa en vivo</span>
            <span className="badge badge-blue">{devices.length}</span>
          </button>
          <button type="button" className={`nav-item ${tab === 'routes' ? 'active' : ''}`} onClick={() => setTab('routes')}>
            <span className="nav-item-left"><Route size={17} /> Rutas y descargas</span>
          </button>
          <button type="button" className={`nav-item ${tab === 'schedules' ? 'active' : ''}`} onClick={() => setTab('schedules')}>
            <span className="nav-item-left"><Clock size={17} /> Bloqueo por hora</span>
          </button>
          <button type="button" className={`nav-item ${tab === 'alarms' ? 'active' : ''}`} onClick={() => setTab('alarms')}>
            <span className="nav-item-left"><Bell size={17} /> Alarmas y alertas</span>
            {unreadCount > 0 && <span className="badge badge-red">{unreadCount}</span>}
          </button>
          {user.role === 'admin' && (
            <button type="button" className={`nav-item ${tab === 'admin' ? 'active' : ''}`} onClick={() => setTab('admin')}>
              <span className="nav-item-left"><ShieldCheck size={17} /> Administración</span>
            </button>
          )}
          <button type="button" className={`nav-item ${tab === 'test' ? 'active' : ''}`} onClick={() => setTab('test')}>
            <span className="nav-item-left"><FlaskConical size={17} /> Pruebas / Simulador</span>
          </button>
          <button type="button" className={`nav-item ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>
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
          </div>
          <button type="button" className="btn btn-outline btn-sm btn-block" onClick={handleLogout}>
            <LogOut size={15} /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido Principal */}
      <div className="main-content">
        <header className="topbar">
          <div>
            <strong style={{ fontSize: '1rem' }}>
              {tab === 'map' && 'Monitoreo GPS en Tiempo Real'}
              {tab === 'routes' && 'Historial de Rutas y Exportación'}
              {tab === 'schedules' && 'Bloqueo Automático Programado por Hora'}
              {tab === 'alarms' && 'Alarmas y Centro de Notificaciones'}
              {tab === 'admin' && 'Panel Administrador — Clientes y Flota'}
              {tab === 'test' && 'Sandbox de Pruebas API y Simulador'}
              {tab === 'profile' && 'Configuración de Mi Perfil'}
            </strong>
          </div>
          <div className="flex-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNewDevice((v) => !v)}>
              <Plus size={15} /> Registrar moto
            </button>
          </div>
        </header>

        {/* Modal rápido crear dispositivo */}
        {showNewDevice && (
          <div style={{ padding: '12px 20px', background: '#1e293b', borderBottom: '1px solid var(--border)' }}>
            <form onSubmit={handleCreateDevice} className="flex-row">
              <input required placeholder="Nombre (ej: Yamaha FZ 25)" value={newDevName} onChange={(e) => setNewDevName(e.target.value)} style={{ maxWidth: 230 }} />
              <input required placeholder="IMEI / ID único (ej: 86123456789)" value={newDevImei} onChange={(e) => setNewDevImei(e.target.value)} style={{ maxWidth: 220 }} />
              <input placeholder="Placa (ej: MOT-45D)" value={newDevPlate} onChange={(e) => setNewDevPlate(e.target.value)} style={{ maxWidth: 140 }} />
              <button type="submit" className="btn btn-success btn-sm">Guardar moto</button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowNewDevice(false)}>Cancelar</button>
            </form>
          </div>
        )}

        {tab === 'map' && (
          <div className="map-layout">
            <div className="device-rail">
              <div className="flex-between">
                <strong style={{ fontSize: '0.88rem' }}>
                  {user.role === 'admin' ? 'Toda la flota' : 'Mis dispositivos'} ({devices.length})
                </strong>
              </div>
              {devices.length === 0 ? (
                <p className="text-muted">No tienes motos registradas aún. Pulsa "Registrar moto".</p>
              ) : (
                devices.map((d) => (
                  <div
                    key={d.id}
                    className={`device-card ${selectedDeviceId === d.id ? 'selected' : ''}`}
                    onClick={() => {
                      setSelectedDeviceId(d.id);
                      setDrawerOpen(true);
                    }}
                  >
                    <div className="flex-between mb-8">
                      <strong>{d.name}</strong>
                      {d.engineLocked ? (
                        <span className="badge badge-red">BLOQUEADA</span>
                      ) : d.pendingLock ? (
                        <span className="badge badge-amber">ESPERANDO</span>
                      ) : (
                        <span className="badge badge-green">{d.lastPosition?.speedKmh || 0} km/h</span>
                      )}
                    </div>
                    <div className="text-muted">
                      {d.plate ? `Placa: ${d.plate}` : d.uniqueId}
                      {user.role === 'admin' && d.ownerName ? ` · ${d.ownerName}` : ''}
                    </div>
                    {d.lastPosition && (
                      <div className="text-muted mt-8" style={{ fontSize: '0.76rem' }}>
                        {d.lastPosition.address || `${d.lastPosition.lat.toFixed(4)}, ${d.lastPosition.lng.toFixed(4)}`}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <MapView
              devices={devices}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={(id) => {
                setSelectedDeviceId(id);
                setDrawerOpen(true);
              }}
            />

            {drawerOpen && selectedDevice && (
              <DeviceDetailDrawer
                device={selectedDevice}
                onClose={() => setDrawerOpen(false)}
                onUpdated={(updated) => setDevices((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))}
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

        {tab === 'routes' && <RoutesPanel devices={devices} onFeedback={pushToast} />}
        {tab === 'schedules' && <LockSchedulePanel devices={devices} onFeedback={pushToast} />}
        {tab === 'alarms' && (
          <AlarmsPanel
            devices={devices}
            notifications={notifications}
            onRefreshNotifications={() => void refreshAll()}
            onFeedback={pushToast}
          />
        )}
        {tab === 'admin' && user.role === 'admin' && (
          <AdminPanel devices={devices} onRefreshAll={() => void refreshAll()} onFeedback={pushToast} />
        )}
        {tab === 'test' && (
          <TestSandboxPanel devices={devices} onRefreshAll={() => void refreshAll()} onFeedback={pushToast} />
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
