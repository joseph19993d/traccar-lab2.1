import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Monitor, Smartphone } from 'lucide-react';
import { PwaState, getPwaState, subscribePwaState, triggerNativeInstall } from '../pwa';

interface Props {
  onSkip: () => void;
  skipLabel?: string;
  compact?: boolean;
}

export const InstallAppView: React.FC<Props> = ({
  onSkip,
  skipLabel = 'Entrar sin instalar',
  compact = false,
}) => {
  const [pwa, setPwa] = useState<PwaState>(() => getPwaState());
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const installUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?install=1` : 'https://trackergpsx.gpssegurity.com/?install=1';

  useEffect(() => subscribePwaState(setPwa), []);

  useEffect(() => {
    QRCode.toDataURL(installUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#050507', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [installUrl]);

  const handlePrimaryMobile = async () => {
    setFeedback('');
    if (pwa.isStandalone) {
      setFeedback('trackergpsX ya está instalada en este dispositivo.');
      return;
    }
    if (pwa.isIos) {
      setShowIosGuide((v) => !v);
      return;
    }
    if (pwa.canNativeInstall) {
      const outcome = await triggerNativeInstall();
      if (outcome === 'accepted') {
        setFeedback('¡Listo! trackergpsX se está instalando en tu teléfono.');
      } else {
        setFeedback('Instalación cancelada. Puedes intentarlo de nuevo cuando quieras.');
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(installUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      setFeedback(
        pwa.isAndroid
          ? 'En Chrome Android abre el menú ⋮ → "Instalar aplicación" o "Agregar a la pantalla principal".'
          : 'Enlace copiado. Escanea el código QR con la cámara de tu teléfono para instalarla como app.'
      );
    } catch {
      setFeedback(
        pwa.isAndroid
          ? 'En Chrome Android abre el menú ⋮ → "Instalar aplicación".'
          : 'Escanea el código QR con la cámara de tu teléfono para instalar trackergpsX.'
      );
    }
  };

  const handleDesktopInstall = async () => {
    setFeedback('');
    if (pwa.isStandalone) {
      setFeedback('trackergpsX ya está instalada en este equipo.');
      return;
    }
    if (pwa.canNativeInstall) {
      const outcome = await triggerNativeInstall();
      if (outcome === 'accepted') {
        setFeedback('¡Excelente! trackergpsX se está instalando en este computador.');
      }
      return;
    }
    setFeedback(
      'En Chrome o Edge, haz clic en el ícono de instalar (⊕) al final de la barra de direcciones o en Menú → Guardar y compartir → Instalar trackergpsX.'
    );
  };

  return (
    <div className={`install-app-view ${compact ? 'compact' : ''}`}>
      <h1 className="install-title">trackergpsX en tu teléfono</h1>
      <p className="install-subtitle">Apunta la cámara del teléfono a este código:</p>

      <div className="install-qr-frame">
        {qrDataUrl ? (
          <img src={qrDataUrl} alt="Código QR para instalar trackergpsX" />
        ) : (
          <div className="install-qr-placeholder">Generando QR...</div>
        )}
      </div>

      <button type="button" className="btn-install-white" onClick={() => void handlePrimaryMobile()}>
        {copied ? <Check size={17} /> : <Smartphone size={17} />}
        {pwa.isStandalone
          ? 'App instalada ✓'
          : pwa.isIos
          ? 'Instalar en iPhone (Safari)'
          : pwa.isAndroid && pwa.canNativeInstall
          ? 'Instalar app en este teléfono'
          : copied
          ? 'Enlace copiado para el teléfono'
          : 'Instalar app en Android / iPhone'}
      </button>

      <p className="install-helper">
        Escanea el QR con la cámara de tu celular para instalarla como app real (sin tienda). En
        iPhone usa Safari → Compartir → Agregar a inicio.
      </p>

      {showIosGuide && (
        <div className="install-feedback-box">
          <strong>En iPhone / iPad (Safari):</strong>
          <br />
          1. Toca el ícono <strong>Compartir</strong> (cuadro con flecha hacia arriba).
          <br />
          2. Selecciona <strong>&quot;Agregar a inicio&quot;</strong> y luego <strong>Agregar</strong>.
        </div>
      )}

      {!pwa.isMobile && (
        <button
          type="button"
          className="btn-install-outline"
          onClick={() => void handleDesktopInstall()}
        >
          <Monitor size={16} />
          <span>Instalar en este computador</span>
        </button>
      )}

      {feedback && (
        <div className="install-feedback-box">
          {feedback}
          {!pwa.isMobile && !pwa.isStandalone && (
            <button
              type="button"
              className="install-copy-inline"
              onClick={() => {
                void navigator.clipboard.writeText(installUrl).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
              }}
            >
              <Copy size={12} /> {copied ? 'Copiado' : 'Copiar enlace'}
            </button>
          )}
        </div>
      )}

      <button type="button" className="install-skip-btn" onClick={onSkip}>
        {skipLabel}
      </button>
    </div>
  );
};
