import React, { useState } from 'react';
import {
  Bell,
  Check,
  Globe,
  Layers,
  Moon,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Sun,
  Volume2,
} from 'lucide-react';
import { api } from '../api';
import {
  AppSettings,
  DEFAULT_SETTINGS,
  MAP_LAYER_LIST,
  playAlertBeep,
} from '../mapLayers';
import { User } from '../types';

interface Props {
  user: User;
  theme: 'dark' | 'light';
  settings: AppSettings;
  onChangeTheme: (theme: 'dark' | 'light') => void;
  onChangeSettings: (next: AppSettings) => void;
  onUserUpdated: (user: User) => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

const TIMEZONES = [
  'America/Bogota',
  'America/Mexico_City',
  'America/Lima',
  'America/Guayaquil',
  'America/Caracas',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/New_York',
  'Europe/Madrid',
  'UTC',
];

export const SettingsPanel: React.FC<Props> = ({
  user,
  theme,
  settings,
  onChangeTheme,
  onChangeSettings,
  onUserUpdated,
  onFeedback,
}) => {
  const [timezone, setTimezone] = useState(user.timezone || 'America/Bogota');
  const [savingTz, setSavingTz] = useState(false);

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onChangeSettings({ ...settings, [key]: value });
  };

  const handleSaveTimezone = async () => {
    setSavingTz(true);
    try {
      const updated = await api.updateMe({ timezone });
      onUserUpdated(updated);
      onFeedback(`Zona horaria guardada: ${timezone}`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setSavingTz(false);
    }
  };

  const handleReset = () => {
    onChangeSettings({ ...DEFAULT_SETTINGS });
    onFeedback('Preferencias restauradas (mapa Calles OSM por defecto)', 'info');
  };

  return (
    <div className="page-scroll">
      <div className="flex-between mb-12">
        <div className="flex-row">
          <Settings size={22} color="#3b82f6" />
          <div>
            <h2>Configuración de la Plataforma</h2>
            <span className="text-muted">
              Personaliza el tipo de mapa, unidades, alertas y seguridad de motor
            </span>
          </div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={handleReset}>
          <RotateCcw size={14} /> Restaurar por defecto
        </button>
      </div>

      {/* 1. Selector completo de mapas */}
      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Layers size={18} color="#3b82f6" />
            <h3>Tipo de Mapa por Defecto</h3>
          </div>
          <span className="badge badge-blue">
            Activo: {MAP_LAYER_LIST.find((m) => m.key === settings.mapLayer)?.label}
          </span>
        </div>

        <div className="map-choice-grid">
          {MAP_LAYER_LIST.map((layer) => {
            const active = settings.mapLayer === layer.key;
            return (
              <button
                key={layer.key}
                type="button"
                className={`map-choice-card ${active ? 'active' : ''}`}
                onClick={() => {
                  update('mapLayer', layer.key);
                  onFeedback(`Mapa cambiado a ${layer.label}`, 'info');
                }}
              >
                <div className="flex-between" style={{ width: '100%' }}>
                  <strong>{layer.label}</strong>
                  {active && <Check size={15} color="var(--primary)" />}
                </div>
                <span className="text-muted" style={{ fontSize: '0.78rem', textAlign: 'left' }}>
                  {layer.description}
                </span>
                <div className="flex-row" style={{ gap: 6, marginTop: 4 }}>
                  <span className="badge badge-company">{layer.provider}</span>
                  {layer.isDefault && <span className="badge badge-green">Por defecto</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="settings-grid">
        {/* 2. Apariencia y Unidades */}
        <div className="card">
          <div className="flex-row mb-12">
            {theme === 'dark' ? <Moon size={18} color="#38bdf8" /> : <Sun size={18} color="#f59e0b" />}
            <h3>Apariencia y Unidades</h3>
          </div>

          <div className="stack" style={{ gap: 12 }}>
            <div>
              <label className="field-label">Tema visual</label>
              <div className="flex-row">
                <button
                  type="button"
                  className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => onChangeTheme('light')}
                >
                  <Sun size={14} /> Claro Clásico
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => onChangeTheme('dark')}
                >
                  <Moon size={14} /> Oscuro OLED 2027
                </button>
              </div>
            </div>

            <div>
              <label className="field-label">Unidad de velocidad</label>
              <select
                value={settings.speedUnit}
                onChange={(e) => update('speedUnit', e.target.value as 'kmh' | 'mph')}
              >
                <option value="kmh">Kilómetros por hora (km/h)</option>
                <option value="mph">Millas por hora (mph)</option>
              </select>
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <label className="field-label flex-row" style={{ gap: 6 }}>
                <Globe size={13} /> Zona horaria de tu cuenta (guardada en servidor)
              </label>
              <div className="flex-row">
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  style={{ flex: 1 }}
                >
                  {TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={savingTz}
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleSaveTimezone()}
                >
                  <Save size={14} /> Guardar
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 3. Visualización del Mapa */}
        <div className="card">
          <div className="flex-row mb-12">
            <Layers size={18} color="#10b981" />
            <h3>Visualización en el Mapa</h3>
          </div>

          <div className="stack" style={{ gap: 10 }}>
            <label className="toggle-row">
              <span>
                <strong>Mostrar placas en marcadores</strong>
                <small className="text-muted">Muestra la placa o nombre debajo de cada moto.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.showLabelsOnMap}
                onChange={(e) => update('showLabelsOnMap', e.target.checked)}
              />
            </label>

            <label className="toggle-row">
              <span>
                <strong>Mostrar geocercas</strong>
                <small className="text-muted">Dibuja el perímetro circular de seguridad en el mapa.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.showGeofences}
                onChange={(e) => update('showGeofences', e.target.checked)}
              />
            </label>

            <label className="toggle-row">
              <span>
                <strong>Auto-seguir vehículo seleccionado</strong>
                <small className="text-muted">Centra la cámara automáticamente al cambiar de moto.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.autoFollowSelected}
                onChange={(e) => update('autoFollowSelected', e.target.checked)}
              />
            </label>
          </div>
        </div>

        {/* 4. Alertas y Seguridad de Motor */}
        <div className="card">
          <div className="flex-row mb-12">
            <Shield size={18} color="#ef4444" />
            <h3>Alertas y Seguridad</h3>
          </div>

          <div className="stack" style={{ gap: 10 }}>
            <label className="toggle-row">
              <span>
                <strong>Notificaciones emergentes (Toast)</strong>
                <small className="text-muted">Muestra avisos en pantalla al llegar eventos en vivo.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.showToasts}
                onChange={(e) => update('showToasts', e.target.checked)}
              />
            </label>

            <label className="toggle-row">
              <span>
                <strong>Sonido en alertas críticas</strong>
                <small className="text-muted">Reproduce un tono breve para SOS, corte o robo.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.soundAlerts}
                onChange={(e) => update('soundAlerts', e.target.checked)}
              />
            </label>

            <div className="flex-row">
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => {
                  playAlertBeep();
                  onFeedback('Tono de prueba reproducido', 'info');
                }}
              >
                <Volume2 size={13} /> Probar sonido
              </button>
              <span className="text-muted" style={{ fontSize: '0.76rem' }}>
                <Bell size={12} style={{ verticalAlign: 'middle' }} /> Usado en alarmas críticas
              </span>
            </div>

            <label className="toggle-row">
              <span>
                <strong>Confirmar antes de bloquear / apagar motor</strong>
                <small className="text-muted">Pide confirmación para evitar cortes accidentales.</small>
              </span>
              <input
                type="checkbox"
                checked={settings.confirmBeforeLock}
                onChange={(e) => update('confirmBeforeLock', e.target.checked)}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
