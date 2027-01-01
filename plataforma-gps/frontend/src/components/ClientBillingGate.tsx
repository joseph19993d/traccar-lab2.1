import React, { useState } from 'react';
import {
  AlertTriangle,
  Copy,
  CreditCard,
  ExternalLink,
  LogOut,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ClientBillingStatus } from '../types';

const fmtMoney = (n: number, currency = 'COP') =>
  `$${Math.round(n || 0).toLocaleString('es-CO')} ${currency}`;

interface PaywallProps {
  userName: string;
  status: ClientBillingStatus;
  onRefresh: () => void;
  onLogout: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const ClientPaywallScreen: React.FC<PaywallProps> = ({
  userName,
  status,
  onRefresh,
  onLogout,
  onFeedback,
}) => {
  const copyValue = (value: string, label: string) => {
    void navigator.clipboard
      ?.writeText(value)
      .then(() => onFeedback(`${label} copiado`, 'info'))
      .catch(() => onFeedback('Copia manualmente el número mostrado', 'warning'));
  };

  return (
    <div className="billing-paywall">
      <div className="billing-paywall-card">
        <div className="bp-icon">
          <ShieldAlert size={34} />
        </div>
        <h1>Servicio suspendido por pago pendiente</h1>
        <p className="text-muted">
          Hola <strong>{userName}</strong>, el rastreo y control remoto de tus vehículos se encuentra
          temporalmente pausado hasta confirmar el pago de tu mensualidad.
        </p>

        {status.totalDue > 0 && (
          <div className="bp-total">
            <span>Total pendiente</span>
            <strong>{fmtMoney(status.totalDue, status.currency)}</strong>
          </div>
        )}

        <div className="bp-section">
          <h3>Vehículos con pago pendiente</h3>
          <div className="stack" style={{ gap: 8 }}>
            {status.devices.map((d) => (
              <div key={d.id} className="bp-device-row">
                <div>
                  <strong>
                    {d.name} {d.plate ? `(${d.plate})` : ''}
                  </strong>
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    {d.billingNote || (d.expiresAt ? `Venció: ${new Date(d.expiresAt).toLocaleDateString('es-CO')}` : 'Suscripción pendiente')}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong>{fmtMoney(d.monthlyFee, status.currency)}</strong>
                  <div>
                    <span className={`badge ${d.engineLocked ? 'badge-red' : 'badge-amber'} badge-mini`}>
                      {d.engineLocked ? 'MOTOR BLOQUEADO' : 'RASTREO PAUSADO'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bp-section">
          <h3>Medios de pago disponibles</h3>
          {status.paymentMethods.length === 0 ? (
            <p className="text-muted">Contacta al administrador para recibir los datos de pago.</p>
          ) : (
            <div className="bp-methods-grid">
              {status.paymentMethods.map((m) => (
                <div key={m.id} className="bp-method-card">
                  <strong>{m.name}</strong>
                  {m.accountNumber && (
                    <div className="pm-account">
                      <span>{m.accountNumber}</span>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => copyValue(m.accountNumber!, m.name)}
                      >
                        <Copy size={11} /> Copiar
                      </button>
                    </div>
                  )}
                  {m.accountHolder && (
                    <small className="text-muted">Titular: {m.accountHolder}</small>
                  )}
                  {m.instructions && (
                    <small className="text-muted">{m.instructions}</small>
                  )}
                  {m.paymentUrl && (
                    <a
                      href={m.paymentUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-primary btn-xs mt-8"
                    >
                      <ExternalLink size={12} /> Pagar en línea
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex-row" style={{ width: '100%', justifyContent: 'space-between', marginTop: 6 }}>
          <button type="button" className="btn btn-outline" onClick={onLogout}>
            <LogOut size={15} /> Cerrar sesión
          </button>
          <button type="button" className="btn btn-primary" onClick={onRefresh}>
            <RefreshCw size={15} /> Ya pagué — actualizar estado
          </button>
        </div>
      </div>
    </div>
  );
};

interface BannerProps {
  status: ClientBillingStatus;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

export const ClientPaymentReminderBanner: React.FC<BannerProps> = ({ status, onFeedback }) => {
  const [open, setOpen] = useState(false);

  const dueDevices = status.devices.filter(
    (d) =>
      d.billingStatus === 'overdue' ||
      d.billingStatus === 'pending' ||
      (d.isExpired && d.billingStatus !== 'exempt')
  );
  if (dueDevices.length === 0) return null;

  const isOverdue = dueDevices.some((d) => d.billingStatus === 'overdue' || d.isExpired);

  return (
    <>
      <button
        type="button"
        className={`billing-banner-pill ${isOverdue ? 'overdue' : ''}`}
        onClick={() => setOpen(true)}
      >
        <AlertTriangle size={14} />
        <span>
          {isOverdue ? 'Pago vencido' : 'Pago pendiente'}
          {status.totalDue > 0 ? `: ${fmtMoney(status.totalDue, status.currency)}` : ''}
        </span>
        <b>Ver medios</b>
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal-dialog modal-md" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                <CreditCard size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Estado de Pago y Medios Disponibles
              </h3>
              <button type="button" className="modal-close-btn" onClick={() => setOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body stack" style={{ gap: 14 }}>
              <div className="stack" style={{ gap: 8 }}>
                {dueDevices.map((d) => (
                  <div key={d.id} className="bp-device-row">
                    <div>
                      <strong>
                        {d.name} {d.plate ? `(${d.plate})` : ''}
                      </strong>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {d.billingNote ||
                          (d.expiresAt
                            ? `Vence: ${new Date(d.expiresAt).toLocaleDateString('es-CO')}`
                            : 'Pendiente')}
                      </div>
                    </div>
                    <strong style={{ color: isOverdue ? 'var(--danger)' : 'var(--warning)' }}>
                      {fmtMoney(d.monthlyFee, status.currency)}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="bp-methods-grid">
                {status.paymentMethods.map((m) => (
                  <div key={m.id} className="bp-method-card">
                    <strong>{m.name}</strong>
                    {m.accountNumber && (
                      <div className="pm-account">
                        <span>{m.accountNumber}</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => {
                            void navigator.clipboard?.writeText(m.accountNumber!);
                            onFeedback(`${m.name} copiado`, 'info');
                          }}
                        >
                          <Copy size={11} />
                        </button>
                      </div>
                    )}
                    {m.instructions && <small className="text-muted">{m.instructions}</small>}
                    {m.paymentUrl && (
                      <a href={m.paymentUrl} target="_blank" rel="noreferrer" className="btn btn-primary btn-xs mt-8">
                        <ExternalLink size={12} /> Pagar ahora
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
