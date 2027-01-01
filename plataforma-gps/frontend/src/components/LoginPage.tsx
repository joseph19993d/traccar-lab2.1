import React, { useState } from 'react';
import { Building2, Lock, Navigation, ShieldCheck, UserPlus } from 'lucide-react';
import { api, setStoredSession } from '../api';
import { User } from '../types';

interface Props {
  onSuccess: (user: User, token: string) => void;
}

export const LoginPage: React.FC<Props> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({ name, email, password, phone: phone || undefined });
      setStoredSession(res.accessToken, res.user);
      onSuccess(res.user, res.accessToken);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, demoPassword);
      setStoredSession(res.accessToken, res.user);
      onSuccess(res.user, res.accessToken);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-icon">
            <Navigation size={26} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 800, letterSpacing: '-0.02em' }}>MotoTrack GPS</h1>
            <p className="text-muted">Control Multi-Empresa de flotas, bloqueo y encendido remoto</p>
          </div>
        </div>

        <div className="login-tabs">
          <button
            type="button"
            className={`login-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            className={`login-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Crear cuenta cliente
          </button>
        </div>

        {error && <div className="alert-box alert-error">{error}</div>}

        <form onSubmit={handleSubmit} className="stack">
          {mode === 'register' && (
            <>
              <div>
                <label className="field-label">Nombre completo</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: Andrés Torres"
                />
              </div>
              <div>
                <label className="field-label">Teléfono (opcional)</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+57 300 000 0000"
                />
              </div>
            </>
          )}
          <div>
            <label className="field-label">Correo electrónico</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
            />
          </div>
          <div>
            <label className="field-label">Contraseña</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <button type="submit" disabled={loading} className="btn btn-primary btn-block mt-8">
            {mode === 'login' ? <Lock size={16} /> : <UserPlus size={16} />}
            {loading ? 'Ingresando...' : mode === 'login' ? 'Entrar a la plataforma' : 'Registrarme'}
          </button>
        </form>

        <div className="demo-box">
          <p className="text-muted mb-8" style={{ textAlign: 'center' }}>
            Acceso rápido de demostración (Multi-Empresa):
          </p>
          <div className="demo-grid">
            <button
              type="button"
              disabled={loading}
              className="demo-btn"
              onClick={() => void quickLogin('admin@mototrack.gps', 'Admin1234!')}
            >
              <span className="flex-row">
                <ShieldCheck size={17} color="#60a5fa" />
                <span>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Administrador Global</strong>
                  <small style={{ color: '#94a3b8' }}>Administra empresas, cupos, dueños y toda la flota</small>
                </span>
              </span>
              <span className="badge badge-blue">ADMIN</span>
            </button>

            <button
              type="button"
              disabled={loading}
              className="demo-btn"
              onClick={() => void quickLogin('carlos@cliente.gps', 'Cliente1234!')}
            >
              <span className="flex-row">
                <Building2 size={17} color="#34d399" />
                <span>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Carlos Méndez (2 motos propias)</strong>
                  <small style={{ color: '#94a3b8' }}>Domicilios Rápidos S.A.S.</small>
                </span>
              </span>
              <span className="badge badge-green">DUEÑO</span>
            </button>

            <button
              type="button"
              disabled={loading}
              className="demo-btn"
              onClick={() => void quickLogin('laura@cliente.gps', 'Cliente1234!')}
            >
              <span className="flex-row">
                <Building2 size={17} color="#c084fc" />
                <span>
                  <strong style={{ display: 'block', fontSize: '0.86rem' }}>Laura Gómez (1 moto propia)</strong>
                  <small style={{ color: '#94a3b8' }}>MotoExpress Medellín</small>
                </span>
              </span>
              <span className="badge badge-company">DUEÑA</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
