import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Building2,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  Moon,
  Navigation,
  Route,
  ShieldCheck,
  Smartphone,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import { api, setStoredSession } from '../api';
import { User } from '../types';
import { InstallAppView } from './InstallAppView';

type LoginPortal = 'client' | 'demo';
type AuthLang = 'es' | 'en';
type ThemeMode = 'dark' | 'light';
type InfoModalKey = 'terms' | 'privacy' | 'recover' | null;

const LANG_KEY = 'mototrack_login_lang';
const LEGAL_KEY = 'mototrack_legal_accepted';
const THEME_KEY = 'mototrack_theme';

const COPY = {
  es: {
    liveBadge: 'EN VIVO',
    heroTitle: 'Rastreo GPS y control total en tiempo real',
    heroSubtitle:
      'Motos, vehículos y flotas multi-empresa en un solo lugar, siempre a la vista.',
    features: [
      { key: 'pos', label: 'Posición en vivo 24/7' },
      { key: 'lock', label: 'Bloqueo y encendido remoto' },
      { key: 'alert', label: 'Alertas inteligentes al instante' },
      { key: 'route', label: 'Historial, paradas y velocidad' },
      { key: 'app', label: 'App instalable y multi-empresa' },
    ],
    brandTitle: 'trackergpsX — Plataforma GPS',
    brandSubLogin: 'Control inteligente de flotas y vehículos',
    brandSubRegister: 'Crea tu cuenta cliente en segundos',
    nameLabel: 'Nombre completo',
    phoneLabel: 'Teléfono (opcional)',
    emailLabel: 'Email',
    passwordLabel: 'Contraseña',
    recoverLink: 'Recuperar contraseña',
    rememberLabel: 'Recordarme en este equipo',
    termsAccept: 'Acepto los ',
    termsLink: 'términos y condiciones',
    and: ' y la ',
    privacyLink: 'política de tratamiento de datos',
    submitLogin: 'Iniciar sesión',
    submitRegister: 'Crear cuenta',
    submitting: 'Ingresando...',
    installBtn: 'Instalar app en teléfono / PC',
    or: 'o',
    googleBtn: 'Iniciar sesión con Google',
    googleSoon:
      'El inicio con Google estará disponible próximamente. Ingresa con tu correo y contraseña.',
    toRegisterPrompt: '¿No tienes cuenta?',
    toRegisterLink: 'Crear cuenta',
    toLoginPrompt: '¿Ya tienes cuenta?',
    toLoginLink: 'Iniciar sesión',
    demoLink: 'Acceso Demo / Pruebas (/demo)',
    legalRequired:
      'Debes aceptar los términos y la política de tratamiento de datos para continuar.',
    close: 'Cerrar',
  },
  en: {
    liveBadge: 'LIVE',
    heroTitle: 'Real-time GPS tracking and total control',
    heroSubtitle:
      'Motorcycles, cars, and multi-company fleets in one place, always in sight.',
    features: [
      { key: 'pos', label: 'Live 24/7 position' },
      { key: 'lock', label: 'Remote engine lock & start' },
      { key: 'alert', label: 'Smart real-time alerts' },
      { key: 'route', label: 'History, stops & speed scale' },
      { key: 'app', label: 'Installable app & multi-company' },
    ],
    brandTitle: 'trackergpsX — GPS Platform',
    brandSubLogin: 'Smart fleet & vehicle control',
    brandSubRegister: 'Create your client account in seconds',
    nameLabel: 'Full name',
    phoneLabel: 'Phone (optional)',
    emailLabel: 'Email',
    passwordLabel: 'Password',
    recoverLink: 'Forgot password?',
    rememberLabel: 'Remember me on this device',
    termsAccept: 'I accept the ',
    termsLink: 'terms and conditions',
    and: ' and ',
    privacyLink: 'data processing policy',
    submitLogin: 'Sign in',
    submitRegister: 'Create account',
    submitting: 'Signing in...',
    installBtn: 'Install app on phone / PC',
    or: 'or',
    googleBtn: 'Sign in with Google',
    googleSoon:
      'Google sign-in will be available soon. Please sign in with your email and password.',
    toRegisterPrompt: "Don't have an account?",
    toRegisterLink: 'Create account',
    toLoginPrompt: 'Already have an account?',
    toLoginLink: 'Sign in',
    demoLink: 'Demo / Testing Access (/demo)',
    legalRequired: 'Please accept the terms and data processing policy to continue.',
    close: 'Close',
  },
} as const;

interface Props {
  onSuccess: (user: User, token: string) => void;
}

function getInitialPortal(): LoginPortal {
  const path = window.location.pathname.replace(/\/+$/, '');
  const mode = new URLSearchParams(window.location.search).get('mode');
  if (path === '/demo' || mode === 'demo') return 'demo';
  return 'client';
}

export const LoginPage: React.FC<Props> = ({ onSuccess }) => {
  const [portal, setPortal] = useState<LoginPortal>(getInitialPortal);
  const [lang, setLang] = useState<AuthLang>(() =>
    localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'es'
  );
  const [loginTheme, setLoginTheme] = useState<ThemeMode>(() =>
    localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  );
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptedLegal, setAcceptedLegal] = useState<boolean>(
    () => localStorage.getItem(LEGAL_KEY) === 'true'
  );
  const [infoModal, setInfoModal] = useState<InfoModalKey>(null);
  const [showInstallView, setShowInstallView] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('install') === '1'
  );
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showDemo, setShowDemo] = useState<boolean>(
    () => import.meta.env.VITE_SHOW_DEMO !== 'false'
  );

  const t = COPY[lang];

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', loginTheme);
    localStorage.setItem(THEME_KEY, loginTheme);
  }, [loginTheme]);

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

  useEffect(() => {
    if (!infoModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInfoModal(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [infoModal]);

  const switchPortal = (next: LoginPortal) => {
    setPortal(next);
    setError('');
    setNotice('');
    window.history.replaceState(null, '', next === 'demo' ? '/demo' : '/');
  };

  const finishAuth = (user: User, token: string, remember: boolean) => {
    setStoredSession(token, user, remember);
    if (window.location.pathname === '/demo' || window.location.search.includes('mode=demo')) {
      window.history.replaceState(null, '', '/');
    }
    onSuccess(user, token);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (portal === 'client' && !acceptedLegal) {
      setError(t.legalRequired);
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({ name, email, password, phone: phone || undefined });
      if (portal === 'client') {
        localStorage.setItem(LEGAL_KEY, 'true');
      }
      finishAuth(res.user, res.accessToken, portal === 'client' ? rememberMe : true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, demoPassword);
      finishAuth(res.user, res.accessToken, true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const renderFeatureIcon = (key: string) => {
    if (key === 'pos') return <MapPin size={17} />;
    if (key === 'lock') return <Lock size={17} />;
    if (key === 'alert') return <Bell size={17} />;
    if (key === 'route') return <Route size={17} />;
    return <Smartphone size={17} />;
  };

  // =========================================================================
  // PORTAL 2: Acceso Demo / Multi-Cuenta (Admin + Clientes con 1 clic)
  // =========================================================================
  if (portal === 'demo') {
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
              <p className="login-subtitle">Portal Demo — Acceso rápido Administrador y Clientes</p>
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

          <button
            type="button"
            className="auth-back-link"
            onClick={() => switchPortal('client')}
          >
            <ArrowLeft size={14} /> Volver al acceso de usuarios reales
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // PORTAL 1: Login 2027 Pantalla Dividida (Telemetría + Radar + Mapa Vivo)
  // =========================================================================
  return (
    <div className="auth-v2-screen">
      {/* Lado izquierdo: Escenario de mapa urbano oscuro animado con ruta brillante */}
      <aside className="auth-v2-hero" aria-label="Presentación trackergpsX">
        {/* Fondo vectorial nítido de calles, cuadrícula y ruta GPS animada */}
        <svg
          className="auth-v2-map-svg"
          viewBox="0 0 800 900"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="mtRouteGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="50%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
            <radialGradient id="mtBeaconGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(56,189,248,0.45)" />
              <stop offset="100%" stopColor="rgba(56,189,248,0)" />
            </radialGradient>
            <filter id="mtGlow">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Cuadrícula y avenidas urbanas */}
          <g stroke="rgba(148,163,184,0.10)" strokeWidth="1.2">
            <path d="M0 120 L800 60 M0 230 L800 185 M0 350 L800 320 M0 470 L800 440 M0 600 L800 570 M0 740 L800 710" />
            <path d="M90 0 L40 900 M210 0 L175 900 M350 0 L330 900 M485 0 L470 900 M620 0 L615 900 M740 0 L755 900" />
          </g>
          <g stroke="rgba(56,189,248,0.12)" strokeWidth="2.4" fill="none">
            <path d="M-20 290 Q 260 220, 440 310 T 830 240" />
            <path d="M120 -20 Q 190 290, 310 510 T 490 920" />
            <path d="M590 -20 Q 520 240, 420 420 T 260 920" />
          </g>

          {/* Ruta secundaria atenuada */}
          <path
            d="M170 430 L215 350 L290 365 L350 280 L445 305 L505 235 L465 180 L345 190 L280 265 L195 275 Z"
            fill="rgba(37,99,235,0.06)"
            stroke="rgba(56,189,248,0.28)"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Ruta principal brillante animada */}
          <path
            className="auth-v2-route-glow"
            d="M170 430 L215 350 L290 365 L350 280 L445 305 L505 235"
            fill="none"
            stroke="url(#mtRouteGrad)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#mtGlow)"
          />

          {/* Punto de inicio verde */}
          <circle cx="170" cy="430" r="7" fill="#10b981" stroke="#ffffff" strokeWidth="2.5" />

          {/* Halo pulsante del vehículo activo */}
          <circle cx="505" cy="235" r="46" fill="url(#mtBeaconGlow)" />
          <circle
            className="auth-v2-pulse-ring"
            cx="505"
            cy="235"
            r="14"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2"
          />
          <circle cx="505" cy="235" r="9" fill="#2563eb" stroke="#ffffff" strokeWidth="2.5" />
        </svg>

        {/* Píldora flotante simulando un vehículo real sobre el mapa */}
        <div className="auth-v2-vehicle-pill" aria-hidden="true">
          <span className="avp-dot" />
          <strong>ABC-12F</strong>
          <b>62 km/h</b>
        </div>

        {/* Degradado para legibilidad perfecta */}
        <div className="auth-v2-hero-shade" aria-hidden="true" />

        <div className="auth-v2-hero-content">
          {/* Marca superior */}
          <div className="auth-v2-brand-lockup">
            <div className="auth-v2-logo-badge">
              <Navigation size={22} />
            </div>
            <div className="auth-v2-brand-name">
              <span>trackergps</span>
              <span className="auth-v2-accent-text">X</span>
            </div>
            <span className="auth-v2-live-chip">
              <i /> {t.liveBadge}
            </span>
          </div>

          {/* Copy principal y 5 características */}
          <div className="auth-v2-hero-bottom">
            <h2 className="auth-v2-hero-title">{t.heroTitle}</h2>
            <p className="auth-v2-hero-sub">{t.heroSubtitle}</p>

            <ul className="auth-v2-features">
              {t.features.map((f) => (
                <li key={f.key}>
                  <span className="auth-v2-feat-icon">{renderFeatureIcon(f.key)}</span>
                  <span>{f.label}</span>
                </li>
              ))}
            </ul>

            <div className="auth-v2-proto-bar">
              <span>GT06</span>
              <span>·</span>
              <span>Concox VL03</span>
              <span>·</span>
              <span>WanWay</span>
              <span>·</span>
              <span>GL06</span>
              <span>·</span>
              <span>WebSocket 24/7</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Lado derecho: Panel futurista con radar sutil + formulario limpio */}
      <main className="auth-v2-main">
        {/* Fondo sutil orbital / radar */}
        <svg
          className="auth-v2-radar-svg"
          viewBox="0 0 600 600"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="480" cy="140" r="190" stroke="currentColor" strokeWidth="1" opacity="0.14" />
          <circle cx="480" cy="140" r="130" stroke="currentColor" strokeWidth="1" strokeDasharray="6 8" opacity="0.18" />
          <circle cx="480" cy="140" r="70" stroke="currentColor" strokeWidth="1.2" opacity="0.22" />
          <path d="M290 140 H670 M480 -50 V330" stroke="currentColor" strokeWidth="0.8" opacity="0.12" />
          <path d="M0 440 L150 440 L210 380 L380 380" stroke="currentColor" strokeWidth="1.2" opacity="0.14" />
          <circle cx="380" cy="380" r="4" fill="currentColor" opacity="0.32" />
          <path d="M40 520 L210 520 L260 470 L560 470" stroke="currentColor" strokeWidth="1" opacity="0.1" />
        </svg>

        {/* Controles superiores derechos: Idioma + Tema Claro/Oscuro */}
        <div className="auth-v2-topbar">
          <label className="auth-v2-lang" aria-label="Idioma">
            <span>{lang === 'es' ? '🇪🇸' : '🇺🇸'}</span>
            <select value={lang} onChange={(e) => setLang(e.target.value as AuthLang)}>
              <option value="es">ES</option>
              <option value="en">EN</option>
            </select>
          </label>
          <button
            type="button"
            className="auth-v2-theme-btn"
            onClick={() => setLoginTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={loginTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            aria-label="Cambiar tema"
          >
            {loginTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>

        <div className="auth-v2-card">
          {showInstallView ? (
            <InstallAppView
              onSkip={() => setShowInstallView(false)}
              skipLabel={lang === 'es' ? 'Entrar sin instalar' : 'Continue without installing'}
            />
          ) : (
            <>
              <div className="auth-v2-heading">
                <h1>{t.brandTitle}</h1>
                <p>{mode === 'login' ? t.brandSubLogin : t.brandSubRegister}</p>
              </div>

              {error && <div className="auth-v2-alert err">{error}</div>}
              {notice && <div className="auth-v2-alert info">{notice}</div>}

              <form onSubmit={handleSubmit} className="auth-v2-form">
                {mode === 'register' && (
                  <div className="auth-v2-row2">
                    <div className="auth-v2-field">
                      <label htmlFor="v2-name">{t.nameLabel}</label>
                      <input
                        id="v2-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Andrés Torres"
                      />
                    </div>
                    <div className="auth-v2-field">
                      <label htmlFor="v2-phone">{t.phoneLabel}</label>
                      <input
                        id="v2-phone"
                        type="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+57 300 000 0000"
                      />
                    </div>
                  </div>
                )}

                <div className="auth-v2-field">
                  <label htmlFor="v2-email">{t.emailLabel}</label>
                  <input
                    id="v2-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="correo@ejemplo.com"
                  />
                </div>

                <div className="auth-v2-field">
                  <div className="auth-v2-label-row">
                    <label htmlFor="v2-password">{t.passwordLabel}</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        className="auth-v2-link-blue"
                        onClick={() => setInfoModal('recover')}
                      >
                        {t.recoverLink}
                      </button>
                    )}
                  </div>
                  <div className="auth-v2-pass-wrap">
                    <input
                      id="v2-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      className="auth-v2-eye"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <div className="auth-v2-checks">
                  <label className="auth-v2-check">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>{t.rememberLabel}</span>
                  </label>
                  <label className="auth-v2-check">
                    <input
                      type="checkbox"
                      checked={acceptedLegal}
                      onChange={(e) => setAcceptedLegal(e.target.checked)}
                    />
                    <span>
                      {t.termsAccept}
                      <button
                        type="button"
                        className="auth-v2-inline-btn"
                        onClick={(e) => {
                          e.preventDefault();
                          setInfoModal('terms');
                        }}
                      >
                        {t.termsLink}
                      </button>
                      {t.and}
                      <button
                        type="button"
                        className="auth-v2-inline-btn"
                        onClick={(e) => {
                          e.preventDefault();
                          setInfoModal('privacy');
                        }}
                      >
                        {t.privacyLink}
                      </button>
                      .
                    </span>
                  </label>
                </div>

                <button type="submit" disabled={loading} className="btn-v2-primary">
                  {loading
                    ? t.submitting
                    : mode === 'login'
                    ? t.submitLogin
                    : t.submitRegister}
                </button>

                <button
                  type="button"
                  className="btn-v2-outline-accent"
                  onClick={() => setShowInstallView(true)}
                >
                  <Smartphone size={17} />
                  <span>{t.installBtn}</span>
                </button>

                <div className="auth-v2-divider">
                  <span>{t.or}</span>
                </div>

                <button
                  type="button"
                  className="btn-v2-google"
                  onClick={() => {
                    setError('');
                    setNotice(t.googleSoon);
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{t.googleBtn}</span>
                </button>
              </form>

              <div className="auth-v2-footer">
                <p>
                  {mode === 'login' ? t.toRegisterPrompt : t.toLoginPrompt}{' '}
                  <button
                    type="button"
                    className="auth-v2-link-blue"
                    onClick={() => {
                      setMode((m) => (m === 'login' ? 'register' : 'login'));
                      setError('');
                      setNotice('');
                    }}
                  >
                    {mode === 'login' ? t.toRegisterLink : t.toLoginLink}
                  </button>
                </p>

                {showDemo && (
                  <button
                    type="button"
                    className="auth-v2-demo-pill"
                    onClick={() => switchPortal('demo')}
                  >
                    {t.demoLink}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Modales informativos: Términos, Política de datos, Recuperar contraseña */}
      {infoModal && (
        <div
          className="modal-backdrop"
          onClick={() => setInfoModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {infoModal === 'terms' && 'Términos y Condiciones'}
                {infoModal === 'privacy' && 'Política de Tratamiento de Datos'}
                {infoModal === 'recover' && 'Recuperar contraseña'}
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setInfoModal(null)}
                aria-label={t.close}
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.88rem', lineHeight: 1.55 }}>
              {infoModal === 'terms' && (
                <>
                  <p>
                    Al usar <strong>trackergpsX</strong> aceptas utilizar el rastreo satelital,
                    las alertas y el bloqueo remoto únicamente sobre vehículos propios o con
                    autorización expresa de su titular o empresa.
                  </p>
                  <p>
                    El bloqueo remoto incluye protección de seguridad vial; el usuario es
                    responsable de mantener su GPS, línea SIM y plan de servicio activos.
                  </p>
                </>
              )}
              {infoModal === 'privacy' && (
                <>
                  <p>
                    De acuerdo con la Ley 1581 de 2012, los datos de contacto y la ubicación GPS de
                    tus vehículos se tratan únicamente para monitoreo en vivo, alertas de seguridad,
                    historial de rutas y soporte técnico.
                  </p>
                  <p>
                    No vendemos ni cedemos tu información de ubicación a terceros. Puedes solicitar
                    actualización o eliminación de tus datos con el administrador.
                  </p>
                </>
              )}
              {infoModal === 'recover' && (
                <>
                  <p>
                    Por seguridad de tu flota y del control de motor, el restablecimiento de
                    contraseña se realiza directamente a través del <strong>administrador de tu
                    empresa</strong> o soporte de <strong>trackergpsX</strong>.
                  </p>
                  <p className="text-muted">
                    Una vez te asignen una contraseña temporal, podrás cambiarla al instante desde{' '}
                    <strong>Mi perfil</strong>.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
