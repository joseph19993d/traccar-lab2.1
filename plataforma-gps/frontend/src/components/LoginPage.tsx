import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Navigation,
  ShieldCheck,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import { api, setStoredSession } from '../api';
import { User } from '../types';

type LoginPortal = 'client' | 'demo';
type AuthLang = 'es' | 'en';
type InfoModalKey = 'terms' | 'privacy' | 'install' | null;

const LANG_KEY = 'mototrack_login_lang';
const LEGAL_KEY = 'mototrack_legal_accepted';

const COPY = {
  es: {
    brandSubtitle: 'Rastreo satelital y control inteligente',
    headingLogin: 'Entra a tu cuenta',
    headingRegister: 'Crea tu cuenta',
    nameLabel: 'Nombre completo *',
    phoneLabel: 'Teléfono (opcional)',
    emailLabel: 'Correo o usuario *',
    passwordLabel: 'Contraseña *',
    rememberTitle: 'Recordarme en este equipo',
    rememberHelp:
      'Mantendrás tu sesión abierta en este dispositivo. No la marques en un equipo ajeno.',
    termsPrefix: 'Leí y acepto los ',
    termsLink: 'términos y condiciones',
    privacyPrefix:
      'Autorizo el tratamiento de mis datos personales, incluida la ubicación de mis vehículos, según la ',
    privacyLink: 'política de tratamiento de datos',
    submitLogin: 'Iniciar sesión',
    submitRegister: 'Crear cuenta',
    submitting: 'Ingresando...',
    or: 'o',
    googleBtn: 'Continuar con Google',
    googleSoon:
      'El inicio con Google estará disponible próximamente. Por ahora ingresa con tu correo y contraseña.',
    installApp: 'Instalar la app en el teléfono',
    toRegisterPrompt: '¿Nuevo en MotoTrack?',
    toRegisterLink: 'Crear cuenta',
    toLoginPrompt: '¿Ya tienes cuenta?',
    toLoginLink: 'Iniciar sesión',
    demoLink: 'Acceso Demo / Pruebas (Admin y Clientes)',
    legalRequired: 'Debes aceptar los términos y la política de tratamiento de datos para continuar.',
    close: 'Cerrar',
  },
  en: {
    brandSubtitle: 'Satellite tracking and smart control',
    headingLogin: 'Sign in to your account',
    headingRegister: 'Create your account',
    nameLabel: 'Full name *',
    phoneLabel: 'Phone (optional)',
    emailLabel: 'Email or username *',
    passwordLabel: 'Password *',
    rememberTitle: 'Remember me on this device',
    rememberHelp:
      'Keep your session signed in on this device. Do not check this on a shared computer.',
    termsPrefix: 'I have read and accept the ',
    termsLink: 'terms and conditions',
    privacyPrefix:
      'I authorize the processing of my personal data, including vehicle locations, according to the ',
    privacyLink: 'privacy & data policy',
    submitLogin: 'Sign in',
    submitRegister: 'Create account',
    submitting: 'Signing in...',
    or: 'or',
    googleBtn: 'Continue with Google',
    googleSoon:
      'Google sign-in will be available soon. Please sign in with your email and password for now.',
    installApp: 'Install app on your phone',
    toRegisterPrompt: 'New to MotoTrack?',
    toRegisterLink: 'Create account',
    toLoginPrompt: 'Already have an account?',
    toLoginLink: 'Sign in',
    demoLink: 'Demo / Testing Access (Admin & Clients)',
    legalRequired: 'Please accept the terms and data processing policy to continue.',
    close: 'Close',
  },
} as const;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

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
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(
    () => localStorage.getItem(LEGAL_KEY) === 'true'
  );
  const [acceptedPrivacy, setAcceptedPrivacy] = useState<boolean>(
    () => localStorage.getItem(LEGAL_KEY) === 'true'
  );
  const [infoModal, setInfoModal] = useState<InfoModalKey>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showDemo, setShowDemo] = useState<boolean>(
    () => import.meta.env.VITE_SHOW_DEMO !== 'false'
  );

  const t = COPY[lang];

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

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
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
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

    if (portal === 'client' && (!acceptedTerms || !acceptedPrivacy)) {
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

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      setDeferredPrompt(null);
      return;
    }
    setInfoModal('install');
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
  // PORTAL 1: Login Comercial Pantalla Dividida (Usuarios Reales)
  // =========================================================================
  return (
    <div className="auth-split-screen">
      {/* Columna izquierda negra con marca MotoTrack */}
      <aside className="auth-split-brand" aria-label="Marca MotoTrack GPS">
        <div className="auth-brand-wordmark">
          <span className="auth-brand-text">
            M
            <span className="auth-brand-pin" aria-hidden="true">
              <svg viewBox="0 0 32 40" width="34" height="42" fill="none">
                <path
                  d="M16 1C7.716 1 1 7.716 1 16c0 10.6 15 23 15 23s15-12.4 15-23C31 7.716 24.284 1 16 1Z"
                  fill="#d9655c"
                />
                <circle cx="16" cy="16" r="5.5" fill="#050507" />
              </svg>
            </span>
            TOTRACK
          </span>
          <span className="auth-brand-sub">{t.brandSubtitle}</span>
        </div>
      </aside>

      {/* Columna derecha carbón con formulario comercial */}
      <main className="auth-split-main">
        <div className="auth-top-lang">
          <label className="auth-lang-pill" aria-label="Idioma">
            <span className="auth-lang-flag" aria-hidden="true">
              {lang === 'es' ? '🇪🇸' : '🇺🇸'}
            </span>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as AuthLang)}
            >
              <option value="es">Español</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>

        <div className="auth-split-box">
          <h1 className="auth-split-title">
            {mode === 'login' ? t.headingLogin : t.headingRegister}
          </h1>

          {error && <div className="auth-inline-alert auth-inline-error">{error}</div>}
          {notice && <div className="auth-inline-alert auth-inline-info">{notice}</div>}

          <form onSubmit={handleSubmit} className="auth-split-form">
            {mode === 'register' && (
              <>
                <div className="outlined-field">
                  <label htmlFor="mt-name">{t.nameLabel}</label>
                  <input
                    id="mt-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Andrés Torres"
                  />
                </div>
                <div className="outlined-field">
                  <label htmlFor="mt-phone">{t.phoneLabel}</label>
                  <input
                    id="mt-phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+57 300 000 0000"
                  />
                </div>
              </>
            )}

            <div className="outlined-field">
              <label htmlFor="mt-email">{t.emailLabel}</label>
              <input
                id="mt-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
              />
            </div>

            <div className="outlined-field">
              <label htmlFor="mt-password">{t.passwordLabel}</label>
              <input
                id="mt-password"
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
                className="outlined-eye-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {/* Checkboxes de sesión y consentimiento legal */}
            <div className="auth-checks-group">
              <label className="auth-check-row">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>
                  <strong className="auth-check-title">{t.rememberTitle}</strong>
                  <small className="auth-check-help">{t.rememberHelp}</small>
                </span>
              </label>

              <label className="auth-check-row">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                />
                <span>
                  {t.termsPrefix}
                  <button
                    type="button"
                    className="auth-link-inline"
                    onClick={(e) => {
                      e.preventDefault();
                      setInfoModal('terms');
                    }}
                  >
                    {t.termsLink}
                  </button>
                  .
                </span>
              </label>

              <label className="auth-check-row">
                <input
                  type="checkbox"
                  checked={acceptedPrivacy}
                  onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                />
                <span>
                  {t.privacyPrefix}
                  <button
                    type="button"
                    className="auth-link-inline"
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

            <button type="submit" disabled={loading} className="btn-auth-coral">
              {loading
                ? t.submitting
                : mode === 'login'
                ? t.submitLogin
                : t.submitRegister}
            </button>

            <div className="auth-divider">
              <span>{t.or}</span>
            </div>

            <button
              type="button"
              className="btn-auth-google"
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

          <div className="auth-footer-links">
            <button
              type="button"
              className="auth-text-action"
              onClick={() => void handleInstallClick()}
            >
              <Smartphone size={14} /> {t.installApp}
            </button>

            <p className="auth-mode-switch">
              {mode === 'login' ? t.toRegisterPrompt : t.toLoginPrompt}{' '}
              <button
                type="button"
                className="auth-link-inline"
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
                className="auth-demo-switch"
                onClick={() => switchPortal('demo')}
              >
                {t.demoLink}
              </button>
            )}
          </div>
        </div>
      </main>

      {/* Modales ligeros de Términos, Política de Datos e Instalación móvil */}
      {infoModal && (
        <div
          className="modal-backdrop"
          onClick={() => setInfoModal(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-sm auth-info-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {infoModal === 'terms' && 'Términos y Condiciones'}
                {infoModal === 'privacy' && 'Política de Tratamiento de Datos'}
                {infoModal === 'install' && 'Instalar MotoTrack en tu teléfono'}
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
            <div className="modal-body auth-info-body">
              {infoModal === 'terms' && (
                <>
                  <p>
                    Al usar <strong>MotoTrack GPS</strong> aceptas utilizar los servicios de rastreo
                    satelital, alertas y bloqueo remoto únicamente sobre vehículos de tu propiedad o
                    con autorización expresa de su propietario o empresa.
                  </p>
                  <p>
                    La función de bloqueo/apagado remoto incluye protección de seguridad vial; sin
                    embargo, el titular es responsable de su ejecución oportuna y de mantener su
                    equipo GPS, línea SIM y plan de servicio activos.
                  </p>
                </>
              )}
              {infoModal === 'privacy' && (
                <>
                  <p>
                    De conformidad con la normativa de protección de datos personales (Ley 1581 de
                    2012), los datos de contacto y las coordenadas GPS de tus vehículos se tratan
                    únicamente para prestarte monitoreo en tiempo real, alertas de seguridad,
                    historial de rutas y soporte técnico.
                  </p>
                  <p>
                    No vendemos ni cedemos tu información de ubicación a terceros. Puedes solicitar
                    actualización o eliminación de tus datos con el administrador de la plataforma.
                  </p>
                </>
              )}
              {infoModal === 'install' && (
                <>
                  <p>
                    <strong>En Android (Chrome):</strong> abre el menú <code>⋮</code> en la esquina
                    superior derecha y pulsa <em>&quot;Agregar a la pantalla principal&quot;</em> o{' '}
                    <em>&quot;Instalar aplicación&quot;</em>.
                  </p>
                  <p>
                    <strong>En iPhone (Safari):</strong> pulsa el botón <strong>Compartir</strong> y
                    elige <em>&quot;Agregar a inicio&quot;</em> para abrir MotoTrack como app.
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
