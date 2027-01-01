import React, { useRef, useState } from 'react';
import { Camera, Save, Trash2, UserCircle } from 'lucide-react';
import { api } from '../api';
import { User } from '../types';
import { compressImageToDataUrl, getUserInitials } from '../vehicleIcons';

interface Props {
  user: User;
  onUserUpdated: (user: User) => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const ProfilePanel: React.FC<Props> = ({ user, onUserUpdated, onFeedback }) => {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || '');
  const [timezone, setTimezone] = useState(user.timezone || 'America/Bogota');
  const [avatarData, setAvatarData] = useState<string | null>(user.avatarData ?? null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 160);
      setAvatarData(compressed);
      onFeedback('Foto lista (comprimida para cargar rápido). Pulsa "Guardar perfil".', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.updateMe({
        name: name.trim(),
        phone: phone.trim() || null,
        timezone,
        avatarData,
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
          <UserCircle size={24} color="var(--primary)" />
          <div>
            <h2>Mi Perfil</h2>
            <span className="text-muted">
              {user.email} · Rol: <strong>{user.role.toUpperCase()}</strong>
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="stack">
          <div className="avatar-upload-row">
            <div className="avatar-circle avatar-lg">
              {avatarData ? (
                <img src={avatarData} alt={user.name} />
              ) : (
                <span>{getUserInitials(name || user.name)}</span>
              )}
            </div>
            <div className="stack" style={{ gap: 6 }}>
              <strong style={{ fontSize: '0.88rem' }}>Foto de perfil (opcional)</strong>
              <span className="text-muted" style={{ fontSize: '0.76rem' }}>
                Se comprime automáticamente a 160×160 WebP (~15 KB) para no pesar.
              </span>
              <div className="flex-row">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleAvatarFile(e)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => fileRef.current?.click()}
                >
                  <Camera size={13} /> Subir foto
                </button>
                {avatarData && (
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => setAvatarData(null)}
                  >
                    <Trash2 size={13} /> Quitar
                  </button>
                )}
              </div>
            </div>
          </div>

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
