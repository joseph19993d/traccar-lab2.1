import React, { useEffect, useState } from 'react';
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
  const [showDemo, setShowDemo] = useState<boolean>(
    () => import.meta.env.VITE_SHOW_DEMO !== 'false'
  );

  useEffect(() => {
    if (import.meta.env.VITE_SHOW_DEMO === 'false') return;
    api
      .health()
      .then((h) => {
        if (h.features && h.features.showDemoAccounts === false) {
          setShowDemo(false);
        }
      })
      .catch(() => {});
  }, []);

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
            <Navigation size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em', color: '#f8fafc' }}>
              MotoTrack GPS
            </h1>
            <p className="login-subtitle">Control Multi-Empresa de flotas, bloqueo y encendido remoto</p>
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

        <form onSubmit={handleSubmit} className="stack" style={{ gap: 9 }}>
          {mode === 'register' && (
            <div className="login-row-2">
              <div>
                <label className="field-label">Nombre completo</label>
                <input
                  type="text"
                  autoComplete="name"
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
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+57 300 000 0000"
                />
              </div>
            </div>
          )}
          <div>
            <label className="field-label">Correo electrónico</label>
            <input
              type="email"
              autoComplete="email"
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
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
            />
          </div>

          <button type="submit" disabled={loading} className="btn btn-primary btn-block" style={{ marginTop: 6 }}>
            {mode === 'login' ? <Lock size={15} /> : <UserPlus size={15} />}
            {loading ? 'Ingresando...' : mode === 'login' ? 'Entrar a la plataforma' : 'Registrarme'}
          </button>
        </form>

        {showDemo && (
          <div className="demo-box">
            <p className="login-subtitle" style={{ textAlign: 'center', marginBottom: 8 }}>
              Acceso rápido de demostración (1 clic):
            </p>
            <div className="demo-grid">
              <button
                type="button"
                disabled={loading}
                className="demo-btn"
                onClick={() => void quickLogin('admin@mototrack.gps', 'Admin1234!')}
              >
                <span className="flex-row" style={{ flexWrap: 'nowrap' }}>
                  <ShieldCheck size={17} color="#60a5fa" />
                  <span>
                    <strong style={{ display: 'block', fontSize: '0.84rem' }}>Administrador Global</strong>
                    <small>admin@mototrack.gps · Toda la flota y empresas</small>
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
                <span className="flex-row" style={{ flexWrap: 'nowrap' }}>
                  <Building2 size={17} color="#34d399" />
                  <span>
                    <strong style={{ display: 'block', fontSize: '0.84rem' }}>Carlos Méndez (2 motos)</strong>
                    <small>carlos@cliente.gps · Domicilios Rápidos S.A.S.</small>
                  </span>
                </span>
                <span className="badge badge-green">CLIENTE</span>
              </button>

              <button
                type="button"
                disabled={loading}
                className="demo-btn"
                onClick={() => void quickLogin('laura@cliente.gps', 'Cliente1234!')}
              >
                <span className="flex-row" style={{ flexWrap: 'nowrap' }}>
                  <Building2 size={17} color="#c084fc" />
                  <span>
                    <strong style={{ display: 'block', fontSize: '0.84rem' }}>Laura Gómez (1 moto)</strong>
                    <small>laura@cliente.gps · MotoExpress Medellín</small>
                  </span>
                </span>
                <span className="badge badge-company">CLIENTE</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
