import React, { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { api } from '../api';
import { AdminDashboard, Device, User } from '../types';

interface Props {
  devices: Device[];
  onRefreshAll: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const AdminPanel: React.FC<Props> = ({ devices, onRefreshAll, onFeedback }) => {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'client' | 'admin'>('client');

  const loadData = async () => {
    try {
      const [d, u] = await Promise.all([api.adminDashboard(), api.adminUsers()]);
      setDashboard(d);
      setUsers(u);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  useEffect(() => {
    void loadData();
  }, [devices.length]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.adminCreateUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        phone: newPhone.trim() || undefined,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewPhone('');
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

  const handleAssign = async (deviceId: number, ownerId: number) => {
    try {
      await api.adminAssignDevice(deviceId, ownerId);
      onRefreshAll();
      await loadData();
      onFeedback('Moto reasignada correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  return (
    <div className="page-scroll">
      <div className="flex-row mb-12">
        <ShieldCheck size={22} color="#10b981" />
        <h2>Panel de Administración Global</h2>
      </div>

      {dashboard && (
        <div className="kpi-grid">
          <div className="kpi-card"><small>Clientes registrados</small><strong>{dashboard.totalClients}</strong></div>
          <div className="kpi-card"><small>Total de motos / GPS</small><strong>{dashboard.totalDevices}</strong></div>
          <div className="kpi-card"><small>En línea</small><strong style={{ color: '#10b981' }}>{dashboard.onlineDevices}</strong></div>
          <div className="kpi-card"><small>Motor bloqueado</small><strong style={{ color: '#ef4444' }}>{dashboard.lockedDevices}</strong></div>
          <div className="kpi-card"><small>Horarios activos</small><strong>{dashboard.activeSchedules}</strong></div>
          <div className="kpi-card"><small>Alarmas sin leer</small><strong style={{ color: '#f59e0b' }}>{dashboard.unreadNotifications}</strong></div>
        </div>
      )}

      <div className="card mb-12">
        <h3 className="mb-12">Crear Nuevo Cliente / Administrador</h3>
        <form onSubmit={handleCreateUser} className="form-grid">
          <div>
            <label className="field-label">Nombre</label>
            <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ej: Juan Pérez" />
          </div>
          <div>
            <label className="field-label">Correo</label>
            <input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="juan@cliente.gps" />
          </div>
          <div>
            <label className="field-label">Contraseña</label>
            <input required type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Teléfono</label>
            <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Rol</label>
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'client' | 'admin')}>
              <option value="client">Cliente</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-block">
              <UserPlus size={15} /> Crear usuario
            </button>
          </div>
        </form>
      </div>

      <div className="card mb-12">
        <h3 className="mb-12">Clientes y Usuarios ({users.length})</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Rol</th>
                <th>Motos</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong></td>
                  <td>{u.email}</td>
                  <td><span className={`badge ${u.role === 'admin' ? 'badge-blue' : 'badge-green'}`}>{u.role}</span></td>
                  <td>{u.deviceCount ?? 0}</td>
                  <td>
                    <button type="button" className={`badge ${u.active ? 'badge-green' : 'badge-red'}`} style={{ cursor: 'pointer' }} onClick={() => void handleToggleActive(u)}>
                      {u.active ? 'ACTIVO' : 'INACTIVO'}
                    </button>
                  </td>
                  <td>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleDeleteUser(u)}>
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <h3 className="mb-12">Asignar / Reasignar Dispositivos a Clientes</h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Moto</th>
                <th>Placa / IMEI</th>
                <th>Estado</th>
                <th>Cliente dueño</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id}>
                  <td><strong>{d.name}</strong></td>
                  <td>{d.plate || '-'} <div className="text-muted">{d.uniqueId}</div></td>
                  <td>
                    <span className={`badge ${d.engineLocked ? 'badge-red' : 'badge-green'}`}>
                      {d.engineLocked ? 'BLOQUEADA' : 'ACTIVA'}
                    </span>
                  </td>
                  <td style={{ minWidth: 210 }}>
                    <select value={d.ownerId} onChange={(e) => void handleAssign(d.id, Number(e.target.value))}>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
