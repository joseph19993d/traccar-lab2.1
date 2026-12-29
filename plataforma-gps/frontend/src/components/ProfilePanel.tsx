import React, { useState } from 'react';
import { Save, UserCircle } from 'lucide-react';
import { api } from '../api';
import { User } from '../types';

interface Props {
  user: User;
  onUserUpdated: (user: User) => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const ProfilePanel: React.FC<Props> = ({ user, onUserUpdated, onFeedback }) => {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [timezone, setTimezone] = useState(user.timezone || 'America/Bogota');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.updateMe({
        name: name.trim(),
        phone: phone.trim() || null,
        timezone,
        currentPassword: currentPassword || undefined,
        newPassword: newPassword || undefined,
      });
      onUserUpdated(updated);
      setCurrentPassword('');
      setNewPassword('');
      onFeedback('Perfil actualizado correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-scroll">
      <div className="card" style={{ maxWidth: 640 }}>
        <div className="flex-row mb-12">
          <UserCircle size={24} color="#3b82f6" />
          <div>
            <h2>Mi Perfil</h2>
            <span className="text-muted">{user.email} · Rol: <strong>{user.role.toUpperCase()}</strong></span>
          </div>
        </div>

        <form onSubmit={handleSave} className="stack">
          <div>
            <label className="field-label">Nombre completo</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Teléfono de contacto</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+57 300 000 0000" />
          </div>
          <div>
            <label className="field-label">Zona horaria</label>
            <input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 4 }}>
            <h4 className="mb-8">Cambiar contraseña (opcional)</h4>
            <div className="form-grid">
              <div>
                <label className="field-label">Contraseña actual</label>
                <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Nueva contraseña</label>
                <input type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </div>
            </div>
          </div>

          <div>
            <button type="submit" disabled={busy} className="btn btn-primary">
              <Save size={15} /> Guardar perfil
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
