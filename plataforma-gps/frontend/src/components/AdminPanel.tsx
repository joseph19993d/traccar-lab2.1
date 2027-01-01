import React, { useEffect, useState } from 'react';
import { Building2, Calendar, ClipboardList, Crown, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { api } from '../api';
import { AdminDashboard, AuditLog, Company, Device, User } from '../types';
import { renderVehicleIconSvg } from '../vehicleIcons';
import { AdminProBillingPanel } from './AdminProBillingPanel';

const PRO_MODE_KEY = 'mototrack_admin_pro_mode';

interface Props {
  devices: Device[];
  onRefreshAll: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
  onProModeChange?: (pro: boolean) => void;
}

export const AdminPanel: React.FC<Props> = ({
  devices,
  onRefreshAll,
  onFeedback,
  onProModeChange,
}) => {
  const [proMode, setProMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRO_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Formulario nueva empresa
  const [compName, setCompName] = useState('');
  const [compTaxId, setCompTaxId] = useState('');
  const [compMaxVehicles, setCompMaxVehicles] = useState('10');
  const [compEmail, setCompEmail] = useState('');
  const [compPhone, setCompPhone] = useState('');

  // Formulario nuevo usuario
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'client' | 'admin'>('client');
  const [newCompanyId, setNewCompanyId] = useState<string>('');
  const [syncingTraccar, setSyncingTraccar] = useState(false);

  const loadData = async () => {
    try {
      const [d, c, u, logs] = await Promise.all([
        api.adminDashboard(),
        api.adminCompanies(),
        api.adminUsers(),
        api.adminAuditLogs(30).catch(() => []),
      ]);
      setDashboard(d);
      setCompanies(c);
      setUsers(u);
      setAuditLogs(logs);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleEditSubscription = async (d: Device) => {
    const planName = prompt('Nombre del plan (ej: Plan Pro Mensual):', d.planName || 'Plan Pro Mensual');
    if (planName === null) return;
    const currentDate = d.expiresAt ? d.expiresAt.slice(0, 10) : '';
    const rawDate = prompt(
      'Fecha de vencimiento (YYYY-MM-DD, vacío = sin vencimiento):',
      currentDate
    );
    if (rawDate === null) return;
    const trimmed = rawDate.trim();
    const expiresAt = trimmed ? `${trimmed}T23:59:59.000Z` : null;
    try {
      await api.adminUpdateSubscription(d.id, {
        planName: planName.trim() || null,
        expiresAt,
      });
      await loadData();
      onRefreshAll();
      onFeedback(`Suscripción actualizada para ${d.name}`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  useEffect(() => {
    void loadData();
  }, [devices.length]);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxVehicles = Math.max(1, Number(compMaxVehicles) || 1);
    try {
      await api.adminCreateCompany({
        name: compName.trim(),
        taxId: compTaxId.trim() || undefined,
        maxVehicles,
        contactEmail: compEmail.trim() || undefined,
        phone: compPhone.trim() || undefined,
      });
      setCompName('');
      setCompTaxId('');
      setCompMaxVehicles('10');
      setCompEmail('');
      setCompPhone('');
      await loadData();
      onRefreshAll();
      onFeedback('Empresa creada correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleEditCompanyQuota = async (c: Company) => {
    const raw = prompt(
      `Nuevo cupo máximo de vehículos para "${c.name}" (actual: ${c.maxVehicles}, usados: ${c.vehicleCount ?? 0}):`,
      String(c.maxVehicles)
    );
    if (raw === null) return;
    const nextQuota = Number(raw.trim());
    if (!Number.isInteger(nextQuota) || nextQuota < 1) {
      onFeedback('Ingresa un número entero mayor o igual a 1', 'warning');
      return;
    }
    try {
      await api.adminUpdateCompany(c.id, { maxVehicles: nextQuota });
      await loadData();
      onRefreshAll();
      onFeedback(`Cupo de "${c.name}" actualizado a ${nextQuota} vehículos`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleDeleteCompany = async (c: Company) => {
    if (!confirm(`¿Eliminar la empresa "${c.name}"? Los usuarios y motos quedarán desvinculados.`)) {
      return;
    }
    try {
      await api.adminDeleteCompany(c.id);
      await loadData();
      onRefreshAll();
      onFeedback('Empresa eliminada', 'warning');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.adminCreateUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        phone: newPhone.trim() || undefined,
        companyId: newCompanyId ? Number(newCompanyId) : null,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewPhone('');
      setNewCompanyId('');
      await loadData();
      onFeedback('Usuario creado correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      await api.adminUpdateUser(u.id, { active: !u.active });
      await loadData();
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleDeleteUser = async (u: User) => {
    if (!confirm(`¿Eliminar al usuario "${u.name}" y sus motos vinculadas?`)) return;
    try {
      await api.adminDeleteUser(u.id);
      await loadData();
      onRefreshAll();
      onFeedback('Usuario eliminado', 'warning');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleAssign = async (deviceId: number, ownerId: number, companyId?: number | null) => {
    try {
      await api.adminAssignDevice(deviceId, ownerId, companyId);
      onRefreshAll();
      await loadData();
      onFeedback('Asignación actualizada correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleSyncTraccar = async () => {
    setSyncingTraccar(true);
    try {
      const res = await api.adminSyncTraccar();
      if (res.skipped) {
        onFeedback(`Sincronización omitida: ${res.reason || 'modo simulador'}`, 'warning');
      } else {
        onFeedback(
          `Traccar sincronizado: ${res.traccarDevices} equipos revisados, ${res.linked} vinculados por IMEI y ${res.positionsIngested} posiciones nuevas.`,
          'info'
        );
        onRefreshAll();
        await loadData();
      }
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setSyncingTraccar(false);
    }
  };

  const toggleProMode = () => {
    setProMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PRO_MODE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      onProModeChange?.(next);
      return next;
    });
  };

  const standardAdminContent = (
    <>
      {dashboard && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <small>Empresas activas</small>
            <strong style={{ color: '#c084fc' }}>{dashboard.totalCompanies}</strong>
          </div>
          <div className="kpi-card">
            <small>Clientes registrados</small>
            <strong>{dashboard.totalClients}</strong>
          </div>
          <div className="kpi-card">
            <small>Total de motos / GPS</small>
            <strong>{dashboard.totalDevices}</strong>
          </div>
          <div className="kpi-card">
            <small>En línea</small>
            <strong style={{ color: 'var(--success)' }}>{dashboard.onlineDevices}</strong>
          </div>
          <div className="kpi-card">
            <small>Motor bloqueado</small>
            <strong style={{ color: 'var(--danger)' }}>{dashboard.lockedDevices}</strong>
          </div>
          <div className="kpi-card">
            <small>Alarmas sin leer</small>
            <strong style={{ color: 'var(--warning)' }}>{dashboard.unreadNotifications}</strong>
          </div>
          <div className="kpi-card">
            <small>Suscrip. vencidas</small>
            <strong style={{ color: (dashboard.expiredDevices || 0) > 0 ? 'var(--danger)' : 'var(--success)' }}>
              {dashboard.expiredDevices || 0}
            </strong>
          </div>
        </div>
      )}

      {/* Empresas y cupos de flota */}
      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Building2 size={18} color="#c084fc" />
            <h3>Empresas y Cupos de Vehículos ({companies.length})</h3>
          </div>
          <span className="text-muted">Cada empresa controla el máximo de vehículos permitidos</span>
        </div>

        <div className="company-grid mb-12">
          {companies.length === 0 ? (
            <p className="text-muted">Aún no hay empresas registradas.</p>
          ) : (
            companies.map((c) => {
              const used = c.vehicleCount ?? 0;
              const pct = Math.min(100, Math.round((used / Math.max(1, c.maxVehicles)) * 100));
              const isFull = used >= c.maxVehicles;
              return (
                <div key={c.id} className="company-card">
                  <div className="flex-between">
                    <div>
                      <strong>{c.name}</strong>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {c.taxId ? `NIT/ID: ${c.taxId}` : 'Sin NIT registrado'}
                      </div>
                    </div>
                    <span className={`badge ${isFull ? 'badge-red' : 'badge-company'}`}>
                      {used} / {c.maxVehicles} cupos
                    </span>
                  </div>

                  <div>
                    <div className="flex-between mb-8" style={{ fontSize: '0.78rem' }}>
                      <span className="text-muted">Uso de flota</span>
                      <strong>{pct}%</strong>
                    </div>
                    <div className="quota-bar-bg">
                      <div
                        className={`quota-bar-fill ${isFull ? 'full' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex-between" style={{ fontSize: '0.8rem' }}>
                    <span className="text-muted">
                      {c.userCount ?? 0} dueño{(c.userCount ?? 0) === 1 ? '' : 's'} / usuario{(c.userCount ?? 0) === 1 ? '' : 's'}
                    </span>
                    <div className="flex-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => void handleEditCompanyQuota(c)}
                        title="Editar cupo de vehículos"
                      >
                        <Pencil size={12} /> Cupo
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => void handleDeleteCompany(c)}
                        title="Eliminar empresa"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleCreateCompany} className="form-grid" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div>
            <label className="field-label">Nombre de la empresa</label>
            <input
              required
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              placeholder="Ej: Express Bogotá S.A.S."
            />
          </div>
          <div>
            <label className="field-label">NIT / Identificación</label>
            <input
              value={compTaxId}
              onChange={(e) => setCompTaxId(e.target.value)}
              placeholder="Ej: 901234567-8"
            />
          </div>
          <div>
            <label className="field-label">Cupo máx. vehículos</label>
            <input
              required
              type="number"
              min={1}
              max={10000}
              value={compMaxVehicles}
              onChange={(e) => setCompMaxVehicles(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Correo contacto</label>
            <input
              type="email"
              value={compEmail}
              onChange={(e) => setCompEmail(e.target.value)}
              placeholder="flota@empresa.com"
            />
          </div>
          <div>
            <label className="field-label">Teléfono</label>
            <input
              value={compPhone}
              onChange={(e) => setCompPhone(e.target.value)}
              placeholder="+57 300 000 0000"
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-block">
              <Plus size={15} /> Crear empresa
            </button>
          </div>
        </form>
      </div>

      {/* Crear nuevo usuario / dueño */}
      <div className="card mb-12">
        <h3 className="mb-12">Crear Nuevo Cliente / Administrador</h3>
        <form onSubmit={handleCreateUser} className="form-grid">
          <div>
            <label className="field-label">Nombre</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej: Juan Pérez"
            />
          </div>
          <div>
            <label className="field-label">Correo</label>
            <input
              required
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="juan@cliente.gps"
            />
          </div>
          <div>
            <label className="field-label">Contraseña</label>
            <input
              required
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Teléfono</label>
            <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Rol</label>
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'client' | 'admin')}>
              <option value="client">Cliente (dueño de vehículos)</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          <div>
            <label className="field-label">Empresa asignada</label>
            <select value={newCompanyId} onChange={(e) => setNewCompanyId(e.target.value)}>
              <option value="">Sin empresa asignada</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.vehicleCount ?? 0}/{c.maxVehicles})
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-block">
              <UserPlus size={15} /> Crear usuario
            </button>
          </div>
        </form>
      </div>

      {/* Tabla de clientes y usuarios */}
      <div className="card mb-12">
        <h3 className="mb-12">Clientes y Usuarios ({users.length})</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Empresa</th>
                <th>Rol</th>
                <th>Vehículos</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong></td>
                  <td>{u.email}</td>
                  <td>
                    {u.companyName ? (
                      <span className="badge badge-company">{u.companyName}</span>
                    ) : (
                      <span className="text-muted">Sin empresa</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${u.role === 'admin' ? 'badge-blue' : 'badge-green'}`}>
                      {u.role}
                    </span>
                  </td>
                  <td>{u.deviceCount ?? 0}</td>
                  <td>
                    <button
                      type="button"
                      className={`badge ${u.active ? 'badge-green' : 'badge-red'}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => void handleToggleActive(u)}
                    >
                      {u.active ? 'ACTIVO' : 'INACTIVO'}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void handleDeleteUser(u)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Asignación de empresa, dueño y suscripción por vehículo */}
      <div className="card mb-12">
        <h3 className="mb-12">Asignar / Reasignar Dispositivos y Suscripciones</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Vehículo</th>
                <th>Placa / IMEI</th>
                <th>Estado</th>
                <th>Suscripción</th>
                <th>Empresa</th>
                <th>Cliente dueño</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => {
                const daysLeft = d.expiresAt
                  ? Math.ceil((Date.parse(d.expiresAt) - Date.now()) / 86_400_000)
                  : null;
                return (
                  <tr key={d.id}>
                    <td>
                      <div className="flex-row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                        <span
                          className="vehicle-row-icon"
                          style={{ borderColor: d.iconColor || 'var(--primary)' }}
                          dangerouslySetInnerHTML={{
                            __html: renderVehicleIconSvg(d.iconKey, 32, d.iconColor, d.vehicleType),
                          }}
                        />
                        <strong>{d.name}</strong>
                      </div>
                    </td>
                    <td>
                      {d.plate || '-'}
                      <div className="text-muted">{d.uniqueId}</div>
                    </td>
                    <td>
                      <span className={`badge ${d.engineLocked ? 'badge-red' : 'badge-green'}`}>
                        {d.engineLocked ? 'BLOQUEADA' : 'ACTIVA'}
                      </span>
                    </td>
                    <td style={{ minWidth: 165 }}>
                      <div className="stack" style={{ gap: 4 }}>
                        {d.isExpired ? (
                          <span className="badge badge-red">VENCIDO</span>
                        ) : daysLeft !== null && daysLeft <= 7 ? (
                          <span className="badge badge-amber">Vence en {daysLeft}d</span>
                        ) : d.expiresAt ? (
                          <span className="badge badge-green">
                            {new Date(d.expiresAt).toLocaleDateString('es-CO')}
                          </span>
                        ) : (
                          <span className="text-muted" style={{ fontSize: '0.75rem' }}>Sin límite</span>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => void handleEditSubscription(d)}
                        >
                          <Calendar size={11} /> Plan / Vence
                        </button>
                      </div>
                    </td>
                    <td style={{ minWidth: 190 }}>
                      <select
                        value={d.companyId ?? ''}
                        onChange={(e) =>
                          void handleAssign(
                            d.id,
                            d.ownerId,
                            e.target.value ? Number(e.target.value) : null
                          )
                        }
                      >
                        <option value="">Sin empresa</option>
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.vehicleCount ?? 0}/{c.maxVehicles})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ minWidth: 195 }}>
                      <select
                        value={d.ownerId}
                        onChange={(e) =>
                          void handleAssign(d.id, Number(e.target.value), d.companyId)
                        }
                      >
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.role})
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Auditoría de acciones sensibles */}
      <div className="card">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <ClipboardList size={18} color="var(--primary)" />
            <h3>Auditoría de Acciones Sensibles ({auditLogs.length})</h3>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-xs"
            onClick={() => void loadData()}
          >
            <RefreshCw size={12} /> Actualizar
          </button>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Usuario</th>
                <th>Acción</th>
                <th>Detalle</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted" style={{ textAlign: 'center', padding: 16 }}>
                    Aún no hay eventos de auditoría registrados.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                      {new Date(log.createdAt).toLocaleString('es-CO')}
                    </td>
                    <td>{log.userName || '-'}</td>
                    <td><span className="badge badge-blue">{log.action}</span></td>
                    <td style={{ fontSize: '0.8rem' }}>{log.detail || '-'}</td>
                    <td style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{log.ipAddress || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );

  return (
    <div className="page-scroll">
      <div className="flex-between mb-12">
        <div className="flex-row">
          <ShieldCheck size={22} color="#10b981" />
          <h2>{proMode ? 'Panel Administrativo — Modo Profesional' : 'Panel de Administración Global'}</h2>
        </div>
        <div className="flex-row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`pro-mode-toggle ${proMode ? 'active' : ''}`}
            onClick={toggleProMode}
            title="Activa cobranza, medios de pago, recaudo mensual, gastos y webhooks n8n"
          >
            <Crown size={15} />
            <span>{proMode ? 'Modo Profesional: ACTIVO' : 'Activar Modo Profesional'}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={syncingTraccar}
            onClick={() => void handleSyncTraccar()}
          >
            <RefreshCw size={14} /> {syncingTraccar ? 'Sincronizando...' : 'Sincronizar Traccar'}
          </button>
        </div>
      </div>

      {proMode ? (
        <AdminProBillingPanel onRefreshAll={onRefreshAll} onFeedback={onFeedback}>
          {standardAdminContent}
        </AdminProBillingPanel>
      ) : (
        standardAdminContent
      )}
    </div>
  );
};
