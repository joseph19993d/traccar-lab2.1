import React, { useState } from 'react';
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Cpu,
  Crown,
  Filter,
  RefreshCw,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';

type GuideTab = 'imei' | 'companies' | 'billing' | 'scale' | 'prod';

interface Props {
  proMode: boolean;
  onClose: () => void;
  onToggleProMode?: () => void;
  onOpenInstallManual?: () => void;
  onSyncTraccar?: () => void;
}

export const AdminGuidePanel: React.FC<Props> = ({
  proMode,
  onClose,
  onToggleProMode,
  onOpenInstallManual,
  onSyncTraccar,
}) => {
  const [tab, setTab] = useState<GuideTab>('imei');

  return (
    <section
      className="card admin-guide-card mb-12"
      role="region"
      aria-label="Guía completa del Administrador"
    >
      <div className="flex-between mb-12">
        <div className="flex-row" style={{ gap: 9 }}>
          <BookOpen size={19} color="var(--primary)" />
          <div>
            <h3 style={{ fontSize: '0.98rem', marginBottom: 1 }}>
              Guía del Administrador — Todo lo que puedes hacer aquí
            </h3>
            <span className="text-muted" style={{ fontSize: '0.77rem' }}>
              Referencia rápida sobre IMEI, Traccar, empresas, clientes sin empresa, cobranza/n8n, filtros y producción.
            </span>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-xs"
          onClick={onClose}
          aria-label="Cerrar guía del administrador"
        >
          <X size={13} /> Cerrar guía
        </button>
      </div>

      <div className="manual-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'imei'}
          className={`manual-tab ${tab === 'imei' ? 'active' : ''}`}
          onClick={() => setTab('imei')}
        >
          <Cpu size={14} /> IMEI y GPS Real
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'companies'}
          className={`manual-tab ${tab === 'companies' ? 'active' : ''}`}
          onClick={() => setTab('companies')}
        >
          <Building2 size={14} /> Empresas y Clientes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'billing'}
          className={`manual-tab ${tab === 'billing' ? 'active' : ''}`}
          onClick={() => setTab('billing')}
        >
          <Crown size={14} /> Cobranza y n8n (Pro)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'scale'}
          className={`manual-tab ${tab === 'scale' ? 'active' : ''}`}
          onClick={() => setTab('scale')}
        >
          <Filter size={14} /> Filtros, 3,000+ y Legal
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'prod'}
          className={`manual-tab ${tab === 'prod' ? 'active' : ''}`}
          onClick={() => setTab('prod')}
        >
          <ShieldCheck size={14} /> Checklist Producción
        </button>
      </div>

      {/* TAB 1: IMEI Y GPS REAL */}
      {tab === 'imei' && (
        <div className="stack mt-12" style={{ gap: 10 }}>
          <div className="manual-two-col">
            <div className="manual-step-card">
              <h4>Cómo editar o corregir un IMEI</h4>
              <ol className="admin-guide-list">
                <li>
                  Ve a la tabla <strong>Asignar / Reasignar Dispositivos y Suscripciones</strong>{' '}
                  {proMode ? '(pestaña Flota / Empresas)' : '(abajo en esta misma pantalla)'}.
                </li>
                <li>
                  En la fila del vehículo pulsa <strong>Editar</strong> (columna <em>Suscripción</em>).
                </li>
                <li>
                  Cambia el campo <strong>IMEI / uniqueId</strong> (15 dígitos exactos) y guarda.
                </li>
              </ol>
              <small className="text-muted" style={{ display: 'block', marginTop: 6 }}>
                Solo el rol <strong>admin</strong> puede modificar IMEIs; el backend rechaza duplicados con HTTP <code>409</code>.
              </small>
            </div>

            <div className="manual-step-card">
              <h4>Si reemplazaste el GPS físico de una moto</h4>
              <ol className="admin-guide-list">
                <li>
                  Borra el valor de <strong>Traccar Device ID</strong> al guardar el nuevo IMEI (para desvincular el equipo viejo).
                </li>
                <li>
                  Registra o actualiza ese mismo IMEI en <strong>Traccar</strong> (<code>:8082</code> → <em>Identifier</em>).
                </li>
                <li>
                  Pulsa <strong>Sincronizar Traccar</strong> para auto-vincular el nuevo equipo.
                </li>
              </ol>
              <div className="flex-row mt-8" style={{ gap: 6 }}>
                {onOpenInstallManual && (
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={onOpenInstallManual}
                  >
                    <Wrench size={12} /> Abrir Manual GPS + Generador SMS
                  </button>
                )}
                {onSyncTraccar && (
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={onSyncTraccar}
                  >
                    <RefreshCw size={12} /> Sincronizar Traccar
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EMPRESAS Y CLIENTES */}
      {tab === 'companies' && (
        <div className="manual-two-col mt-12">
          <div className="manual-step-card">
            <h4>Empresas vs. clientes sin empresa</h4>
            <ul className="admin-guide-list">
              <li>
                <strong>Empresas:</strong> agrupan flotas con un cupo máximo (<code>maxVehicles</code>), NIT, correo, teléfono y barra de uso. Puedes editarlas o pausarlas en <strong>Editar</strong>.
              </li>
              <li>
                <strong>Sin empresa / Particulares:</strong> puedes asignar vehículos directamente a cualquier cliente independiente sin crearle una empresa. En el mapa aparecerán agrupados como <code>Sin empresa · Nombre</code>.
              </li>
              <li>
                Al cambiar el <strong>Cliente dueño</strong> de una moto en la tabla de dispositivos, su empresa se alinea automáticamente con la del nuevo dueño (o <em>Sin empresa</em>).
              </li>
            </ul>
          </div>

          <div className="manual-step-card">
            <h4>Usuarios, roles y cambio de contraseña</h4>
            <ul className="admin-guide-list">
              <li>
                Crea cuentas desde <strong>Crear Nuevo Cliente / Administrador</strong> eligiendo rol (<code>client</code> o <code>admin</code>) y empresa opcional.
              </li>
              <li>
                Para editar datos, estado activo o empresa pulsa <strong>Editar</strong> en la fila del usuario.
              </li>
              <li>
                Para restablecer la clave pulsa <strong>Clave</strong>: incluye botón de <strong>Generar</strong>, ver/ocultar y <strong>Copiar</strong>. Si lo dejas vacío, conserva la contraseña actual.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 3: COBRANZA Y n8n (PRO) */}
      {tab === 'billing' && (
        <div className="stack mt-12" style={{ gap: 10 }}>
          <div className="manual-two-col">
            <div className="manual-step-card">
              <div className="flex-between mb-8">
                <h4>Modo Profesional (ERP y Cobranza)</h4>
                {onToggleProMode && (
                  <button
                    type="button"
                    className={`btn btn-xs ${proMode ? 'btn-outline' : 'btn-primary'}`}
                    onClick={onToggleProMode}
                  >
                    <Crown size={12} /> {proMode ? 'Modo Pro activo' : 'Activar Modo Pro'}
                  </button>
                )}
              </div>
              <ul className="admin-guide-list">
                <li><strong>Resumen y Finanzas:</strong> recaudo mensual, gastos operativos, utilidad neta, MRR proyectado y gráfico comparativo de 6 meses.</li>
                <li><strong>Cobranza por Dispositivo:</strong> tarifa mensual, fecha de vencimiento y 4 políticas por mora: <code>none</code> (sin restricción), <code>warn_only</code> (solo avisar), <code>hide_tracking</code> (oculta mapa y muestra solo pagar) y <code>lock_and_hide</code> (bloquea motor + oculta mapa).</li>
                <li><strong>Medios de Pago:</strong> administra Nequi, Daviplata, banco, links PSE/Wompi y efectivo que verá el cliente al pagar.</li>
              </ul>
            </div>

            <div className="manual-step-card">
              <h4>Webhooks bidireccionales con n8n</h4>
              <ul className="admin-guide-list">
                <li>
                  <strong>Salientes (trackergpsX → n8n):</strong> envía eventos de cobranza, mora, pagos, alarmas, bloqueos, documentos por vencer y Pico y Placa firmados con <code>X-MotoTrack-Signature</code> (HMAC-SHA256).
                </li>
                <li>
                  <strong>Entrantes (n8n → trackergpsX):</strong> confirma pagos automáticamente con <code>POST /api/v1/webhooks/n8n/payment</code> usando el header <code>X-Webhook-Secret: &lt;N8N_WEBHOOK_SECRET&gt;</code>.
                </li>
                <li>
                  Puedes editar URL/eventos, enviar prueba y filtrar el historial de entregas desde la pestaña <strong>Webhooks &amp; n8n</strong>.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FILTROS, 3,000+ USUARIOS Y LEGAL */}
      {tab === 'scale' && (
        <div className="manual-two-col mt-12">
          <div className="manual-step-card">
            <h4>Filtros y paginación para flotas grandes (3,000+ usuarios)</h4>
            <ul className="admin-guide-list">
              <li>
                Todos los desplegables de <strong>Empresa, Cliente / Dueño y Vehículo</strong> tienen buscador instantáneo (ignora tildes y mayúsculas) y cargan resultados por tandas con el botón <strong>Mostrar más</strong>.
              </li>
              <li>
                Las listas del dock izquierdo, grupos colapsables y todas las tablas Admin/Pro/Documentos están paginadas de <strong>10 en 10 por defecto</strong>, con selector rápido (<code>5 | 10 | 15 | 20 | 25 | 50 | 100 / pág</code>).
              </li>
              <li>
                Cambia los valores globales en <strong>Configuración → Principal → Paginación y Filtros</strong>.
              </li>
            </ul>
          </div>

          <div className="manual-step-card">
            <h4>Documentos Legales y Pico y Placa (Colombia)</h4>
            <ul className="admin-guide-list">
              <li>
                Desde <strong>Herramientas → Documentos y Pico y Placa</strong> registras <strong>SOAT, Tecnomecánica, Licencia, Póliza e Impuesto</strong> con foto adjunta opcional.
              </li>
              <li>
                El sistema avisa automáticamente a los <strong>30, 15, 7 y 1 día</strong> antes del vencimiento (y al vencer) sin duplicar alertas.
              </li>
              <li>
                <strong>Pico y Placa:</strong> consulta festivos de Colombia, analiza el dígito según ciudad (Bogotá, Medellín, Cali, etc. o personalizado) y dispara alerta si el vehículo se mueve en horario restringido.
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 5: CHECKLIST PRODUCCIÓN */}
      {tab === 'prod' && (
        <div className="manual-step-card mt-12">
          <h4>Checklist recomendado antes de vender suscripciones reales</h4>
          <ul className="manual-checklist">
            <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Cambia la contraseña del administrador por defecto y desactiva/elimina cuentas demo.</li>
            <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Configura claves largas aleatorias en <code>JWT_SECRET</code> y <code>JWT_REFRESH_SECRET</code> en Dokploy.</li>
            <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Pon <code>SHOW_DEMO_ACCOUNTS=false</code>, <code>ALLOW_CLIENT_SANDBOX=false</code> y restringe <code>CORS_ORIGIN</code> a tu dominio HTTPS.</li>
            <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Cambia <code>TRACCAR_MODE=hybrid</code> (o <code>live</code>), añade <code>&lt;TU_TRACCAR_TOKEN&gt;</code> y <code>&lt;TU_SECRETO_WEBHOOK&gt;</code> en Dokploy.</li>
            <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Abre el puerto TCP de tu protocolo en el firewall del VPS (ej. <code>sudo ufw allow 5023/tcp</code> para GT06).</li>
            <li><CheckCircle2 size={13} color="var(--success)" style={{ verticalAlign: 'middle' }} /> Verifica respaldos automáticos de PostgreSQL y revisa periódicamente la tabla de <strong>Auditoría</strong>.</li>
          </ul>
        </div>
      )}
    </section>
  );
};
