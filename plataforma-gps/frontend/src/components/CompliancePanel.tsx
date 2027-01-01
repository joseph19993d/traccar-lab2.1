import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  FileCheck2,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import {
  DayOfWeek,
  Device,
  LegalDocType,
  PicoPlacaCity,
  PicoPlacaDeviceItem,
  PicoPlacaOverview,
  VehicleDocument,
} from '../types';
import { compressImageToDataUrl, renderVehicleIconSvg } from '../vehicleIcons';
import { PaginationBar } from './PaginationBar';
import { SearchableSelect } from './SearchableSelect';

export const DOC_TYPE_LABELS: Record<LegalDocType, string> = {
  soat: 'SOAT',
  tecnomecanica: 'Revisión Tecnomecánica',
  licencia: 'Licencia de Conducción',
  poliza: 'Póliza Todo Riesgo / Seguro',
  impuesto: 'Impuesto Vehicular',
  otro: 'Otro Documento',
};

const ALL_DAYS: Array<{ key: DayOfWeek; label: string }> = [
  { key: 'MON', label: 'Lun' },
  { key: 'TUE', label: 'Mar' },
  { key: 'WED', label: 'Mié' },
  { key: 'THU', label: 'Jue' },
  { key: 'FRI', label: 'Vie' },
  { key: 'SAT', label: 'Sáb' },
  { key: 'SUN', label: 'Dom' },
];

const MILESTONE_OPTIONS = [30, 15, 7, 1];

interface Props {
  devices: Device[];
  initialDeviceId?: number | null;
  defaultPageSize?: number;
  dropdownPageSize?: number;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
  onRefreshNotifications?: () => void;
}

export const CompliancePanel: React.FC<Props> = ({
  devices,
  initialDeviceId,
  defaultPageSize = 10,
  dropdownPageSize = 10,
  onFeedback,
  onRefreshNotifications,
}) => {
  const [subTab, setSubTab] = useState<'docs' | 'picoPlaca'>('docs');
  const [docs, setDocs] = useState<VehicleDocument[]>([]);
  const [ppOverview, setPpOverview] = useState<PicoPlacaOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(false);

  // Filtros documentos
  const [docSearch, setDocSearch] = useState('');
  const [docDeviceFilter, setDocDeviceFilter] = useState<string>(
    initialDeviceId ? String(initialDeviceId) : ''
  );
  const [docTypeFilter, setDocTypeFilter] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState<'all' | 'expired' | 'expiring_soon' | 'ok'>('all');
  const [ppSearch, setPpSearch] = useState('');
  const [docPage, setDocPage] = useState(1);
  const [docPageSize, setDocPageSize] = useState(defaultPageSize);
  const [ppPage, setPpPage] = useState(1);
  const [ppPageSize, setPpPageSize] = useState(defaultPageSize);

  useEffect(() => {
    setDocPageSize(defaultPageSize);
    setPpPageSize(defaultPageSize);
  }, [defaultPageSize]);

  // Formulario Crear / Editar documento
  const [showDocForm, setShowDocForm] = useState(false);
  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [formDeviceId, setFormDeviceId] = useState<string>(
    initialDeviceId ? String(initialDeviceId) : devices[0]?.id ? String(devices[0].id) : ''
  );
  const [formDocType, setFormDocType] = useState<LegalDocType>('soat');
  const [formTitle, setFormTitle] = useState('');
  const [formNumber, setFormNumber] = useState('');
  const [formIssuer, setFormIssuer] = useState('');
  const [formIssuedAt, setFormIssuedAt] = useState('');
  const [formExpiresAt, setFormExpiresAt] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formNotifyDays, setFormNotifyDays] = useState<number[]>([30, 15, 7, 1]);
  const [formFileData, setFormFileData] = useState<string | null>(null);
  const [formFileName, setFormFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lightbox para ver foto adjunta
  const [lightboxDoc, setLightboxDoc] = useState<VehicleDocument | null>(null);

  // Editor de Pico y Placa por dispositivo
  const [editingPp, setEditingPp] = useState<PicoPlacaDeviceItem | null>(null);
  const [ppEnabled, setPpEnabled] = useState(false);
  const [ppCity, setPpCity] = useState<PicoPlacaCity>('bogota');
  const [ppExempt, setPpExempt] = useState(false);
  const [ppExemptReason, setPpExemptReason] = useState('');
  const [ppCustomDays, setPpCustomDays] = useState<DayOfWeek[]>([]);
  const [ppStart, setPpStart] = useState('06:00');
  const [ppEnd, setPpEnd] = useState('21:00');
  const [ppNotifyMorning, setPpNotifyMorning] = useState(true);
  const [ppNotifyMovement, setPpNotifyMovement] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [docsRes, ppRes] = await Promise.all([
        api.complianceDocuments(),
        api.compliancePicoPlaca(),
      ]);
      setDocs(docsRes);
      setPpOverview(ppRes);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [devices.length]);

  useEffect(() => {
    if (initialDeviceId) {
      setDocDeviceFilter(String(initialDeviceId));
      setFormDeviceId(String(initialDeviceId));
    }
  }, [initialDeviceId]);

  const docStats = useMemo(() => {
    let expired = 0;
    let soon = 0;
    let ok = 0;
    for (const d of docs) {
      if (d.status === 'expired') expired += 1;
      else if (d.status === 'expiring_soon') soon += 1;
      else ok += 1;
    }
    return { expired, soon, ok, total: docs.length };
  }, [docs]);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return docs.filter((d) => {
      if (docDeviceFilter && String(d.deviceId) !== docDeviceFilter) return false;
      if (docTypeFilter && d.docType !== docTypeFilter) return false;
      if (docStatusFilter !== 'all' && d.status !== docStatusFilter) return false;
      if (!q) return true;
      return [
        DOC_TYPE_LABELS[d.docType],
        d.title,
        d.documentNumber,
        d.issuer,
        d.deviceName,
        d.devicePlate,
        d.notes,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [docs, docSearch, docDeviceFilter, docTypeFilter, docStatusFilter]);

  useEffect(() => {
    setDocPage(1);
  }, [docSearch, docDeviceFilter, docTypeFilter, docStatusFilter, docPageSize]);

  useEffect(() => {
    setPpPage(1);
  }, [ppSearch, ppPageSize]);

  const deviceOptions = useMemo(
    () =>
      devices.map((d) => ({
        value: String(d.id),
        label: d.plate ? `${d.name} (${d.plate})` : d.name,
        sublabel: `IMEI ${d.uniqueId}${d.ownerName ? ` · ${d.ownerName}` : ''}`,
        searchText: `${d.plate ?? ''} ${d.uniqueId} ${d.ownerName ?? ''} ${d.companyName ?? ''}`,
      })),
    [devices]
  );

  const paginatedDocs = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredDocs.length / docPageSize));
    const safePage = Math.max(1, Math.min(docPage, totalPages));
    return filteredDocs.slice((safePage - 1) * docPageSize, safePage * docPageSize);
  }, [filteredDocs, docPage, docPageSize]);

  const filteredPpItems = useMemo(() => {
    const list = ppOverview?.items || [];
    const q = ppSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((item) =>
      [item.deviceName, item.plate, item.today.cityLabel, item.today.reason]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [ppOverview?.items, ppSearch]);

  const paginatedPpItems = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredPpItems.length / ppPageSize));
    const safePage = Math.max(1, Math.min(ppPage, totalPages));
    return filteredPpItems.slice((safePage - 1) * ppPageSize, safePage * ppPageSize);
  }, [filteredPpItems, ppPage, ppPageSize]);

  const resetDocForm = () => {
    setEditingDocId(null);
    setFormDocType('soat');
    setFormTitle('');
    setFormNumber('');
    setFormIssuer('');
    setFormIssuedAt('');
    setFormExpiresAt('');
    setFormNotes('');
    setFormNotifyDays([30, 15, 7, 1]);
    setFormFileData(null);
    setFormFileName(null);
    setShowDocForm(false);
  };

  const openEditDoc = (doc: VehicleDocument) => {
    setEditingDocId(doc.id);
    setFormDeviceId(String(doc.deviceId));
    setFormDocType(doc.docType);
    setFormTitle(doc.title || '');
    setFormNumber(doc.documentNumber || '');
    setFormIssuer(doc.issuer || '');
    setFormIssuedAt(doc.issuedAt || '');
    setFormExpiresAt(doc.expiresAt);
    setFormNotes(doc.notes || '');
    setFormNotifyDays(doc.notifyDays.length ? doc.notifyDays : [30, 15, 7, 1]);
    setFormFileData(doc.fileData);
    setFormFileName(doc.fileName);
    setShowDocForm(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let dataUrl = await compressImageToDataUrl(file, 720);
      if (dataUrl.length > 260_000) {
        dataUrl = await compressImageToDataUrl(file, 480);
      }
      setFormFileData(dataUrl);
      setFormFileName(file.name);
      onFeedback(`Foto adjunta lista (${Math.round(dataUrl.length / 1024)} KB)`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'warning');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formExpiresAt) {
      onFeedback('Selecciona la fecha de vencimiento', 'warning');
      return;
    }
    try {
      if (editingDocId) {
        await api.complianceUpdateDocument(editingDocId, {
          docType: formDocType,
          title: formTitle.trim() || null,
          documentNumber: formNumber.trim() || null,
          issuer: formIssuer.trim() || null,
          issuedAt: formIssuedAt || null,
          expiresAt: formExpiresAt,
          fileData: formFileData,
          fileName: formFileName,
          notes: formNotes.trim() || null,
          notifyDays: formNotifyDays.length ? formNotifyDays : [30, 15, 7, 1],
        });
        onFeedback('Documento actualizado', 'info');
      } else {
        if (!formDeviceId) {
          onFeedback('Selecciona un vehículo', 'warning');
          return;
        }
        await api.complianceCreateDocument({
          deviceId: Number(formDeviceId),
          docType: formDocType,
          title: formTitle.trim() || null,
          documentNumber: formNumber.trim() || null,
          issuer: formIssuer.trim() || null,
          issuedAt: formIssuedAt || null,
          expiresAt: formExpiresAt,
          fileData: formFileData,
          fileName: formFileName,
          notes: formNotes.trim() || null,
          notifyDays: formNotifyDays.length ? formNotifyDays : [30, 15, 7, 1],
        });
        onFeedback('Documento legal registrado con alertas automáticas', 'info');
      }
      resetDocForm();
      await loadAll();
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleRunCheck = async () => {
    setChecking(true);
    try {
      const res = await api.complianceRunCheck();
      await loadAll();
      onRefreshNotifications?.();
      onFeedback(
        `Revisión completada: ${res.documentsNotified} alerta(s) de documentos, ${res.picoPlacaNotified} aviso(s) de Pico y Placa.`,
        'info'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setChecking(false);
    }
  };

  const openEditPp = (item: PicoPlacaDeviceItem) => {
    setEditingPp(item);
    setPpEnabled(item.config.enabled);
    setPpCity(item.config.city);
    setPpExempt(item.config.exempt);
    setPpExemptReason(item.config.exemptReason || '');
    setPpCustomDays(item.config.customDays || []);
    setPpStart(item.config.startTime || '06:00');
    setPpEnd(item.config.endTime || '21:00');
    setPpNotifyMorning(item.config.notifyMorning);
    setPpNotifyMovement(item.config.notifyOnMovement);
  };

  const handleSavePp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPp) return;
    try {
      await api.complianceSavePicoPlaca(editingPp.deviceId, {
        enabled: ppEnabled,
        city: ppCity,
        exempt: ppExempt,
        exemptReason: ppExemptReason.trim() || null,
        customDays: ppCustomDays,
        startTime: ppStart,
        endTime: ppEnd,
        notifyMorning: ppNotifyMorning,
        notifyOnMovement: ppNotifyMovement,
      });
      setEditingPp(null);
      await loadAll();
      onFeedback(`Pico y Placa actualizado para ${editingPp.deviceName}`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const statusMeta = (status: PicoPlacaDeviceItem['today']['status']) => {
    switch (status) {
      case 'restricted_now':
        return { label: 'CON PICO Y PLACA AHORA', cls: 'badge-red' };
      case 'restricted_today':
        return { label: 'PICO Y PLACA HOY', cls: 'badge-amber' };
      case 'holiday':
        return { label: 'FESTIVO · LIBRE', cls: 'badge-blue' };
      case 'exempt':
        return { label: 'EXENTO', cls: 'badge-blue' };
      case 'missing_plate':
        return { label: 'FALTA PLACA', cls: 'badge-amber' };
      case 'disabled':
        return { label: 'DESACTIVADO', cls: 'badge-company' };
      default:
        return { label: 'CIRCULA LIBRE', cls: 'badge-green' };
    }
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      {/* Barra superior: sub-pestañas + botón de evaluación */}
      <div className="flex-between">
        <div className="subtab-bar">
          <button
            type="button"
            className={`subtab-btn ${subTab === 'docs' ? 'active' : ''}`}
            onClick={() => setSubTab('docs')}
          >
            <FileCheck2 size={15} /> Documentos Legales ({docs.length})
          </button>
          <button
            type="button"
            className={`subtab-btn ${subTab === 'picoPlaca' ? 'active' : ''}`}
            onClick={() => setSubTab('picoPlaca')}
          >
            <Car size={15} /> Pico y Placa (Colombia)
          </button>
        </div>

        <div className="flex-row" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn btn-outline btn-xs"
            disabled={checking}
            onClick={() => void handleRunCheck()}
          >
            <Zap size={13} /> {checking ? 'Revisando...' : 'Verificar alertas ahora'}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-xs"
            disabled={loading}
            onClick={() => void loadAll()}
            title="Recargar"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* SUBTAB 1: DOCUMENTOS LEGALES */}
      {subTab === 'docs' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            <div className="kpi-card">
              <small>Vencidos</small>
              <strong style={{ color: docStats.expired > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {docStats.expired}
              </strong>
            </div>
            <div className="kpi-card">
              <small>Por vencer (≤ 30d)</small>
              <strong style={{ color: docStats.soon > 0 ? 'var(--warning)' : 'var(--success)' }}>
                {docStats.soon}
              </strong>
            </div>
            <div className="kpi-card">
              <small>Vigentes (&gt; 30d)</small>
              <strong style={{ color: 'var(--success)' }}>{docStats.ok}</strong>
            </div>
            <div className="kpi-card">
              <small>Total registrados</small>
              <strong>{docStats.total}</strong>
            </div>
          </div>

          <div className="flex-between">
            <span className="text-muted" style={{ fontSize: '0.82rem' }}>
              Alertas automáticas a los <strong>30, 15, 7 y 1 día</strong> antes del vencimiento (y al vencer).
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (showDocForm) resetDocForm();
                else setShowDocForm(true);
              }}
            >
              {showDocForm ? <X size={14} /> : <Plus size={14} />}
              {showDocForm ? ' Cerrar formulario' : ' Agregar documento'}
            </button>
          </div>

          {showDocForm && (
            <form onSubmit={handleSaveDoc} className="card stack" style={{ borderColor: 'var(--primary)' }}>
              <h4>{editingDocId ? 'Editar Documento Legal' : 'Registrar Nuevo Documento Legal'}</h4>
              <div className="form-grid">
                <div>
                  <label className="field-label">Vehículo</label>
                  <SearchableSelect
                    disabled={Boolean(editingDocId)}
                    options={deviceOptions}
                    value={formDeviceId}
                    onChange={setFormDeviceId}
                    placeholder="Elegir vehículo..."
                    searchPlaceholder="Buscar vehículo, placa o IMEI..."
                    pageSize={dropdownPageSize}
                    ariaLabel="Vehículo para documento legal"
                  />
                </div>
                <div>
                  <label className="field-label">Tipo de documento</label>
                  <select
                    value={formDocType}
                    onChange={(e) => setFormDocType(e.target.value as LegalDocType)}
                  >
                    {Object.entries(DOC_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Nombre personalizado (opcional)</label>
                  <input
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ej: SOAT 2027 / Licencia C2"
                  />
                </div>
                <div>
                  <label className="field-label">N.º Póliza / Documento</label>
                  <input
                    value={formNumber}
                    onChange={(e) => setFormNumber(e.target.value)}
                    placeholder="Ej: 901823741"
                  />
                </div>
                <div>
                  <label className="field-label">Entidad / Aseguradora / CDA</label>
                  <input
                    value={formIssuer}
                    onChange={(e) => setFormIssuer(e.target.value)}
                    placeholder="Ej: Seguros Bolívar / Sura"
                  />
                </div>
                <div>
                  <label className="field-label">Fecha expedición (opcional)</label>
                  <input
                    type="date"
                    value={formIssuedAt}
                    onChange={(e) => setFormIssuedAt(e.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label">Fecha vencimiento *</label>
                  <input
                    type="date"
                    required
                    value={formExpiresAt}
                    onChange={(e) => setFormExpiresAt(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Días de aviso previo</label>
                <div className="days-picker">
                  {MILESTONE_OPTIONS.map((day) => {
                    const active = formNotifyDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        className={`day-chip ${active ? 'active' : ''}`}
                        onClick={() =>
                          setFormNotifyDays((prev) =>
                            prev.includes(day) ? prev.filter((x) => x !== day) : [...prev, day]
                          )
                        }
                      >
                        {day} {day === 1 ? 'día' : 'días'} antes
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex-row" style={{ gap: 10 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleFileChange(e)}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} /> {formFileData ? 'Cambiar foto' : 'Adjuntar foto (opcional)'}
                </button>
                {formFileData && (
                  <>
                    <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                      <ImageIcon size={13} style={{ verticalAlign: 'middle' }} /> {formFileName || 'Foto adjunta'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => {
                        setFormFileData(null);
                        setFormFileName(null);
                      }}
                    >
                      <Trash2 size={12} /> Quitar
                    </button>
                  </>
                )}
              </div>

              <input
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Notas adicionales (ej: renovar en CDA Calle 80)..."
              />

              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={resetDocForm}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Save size={14} /> {editingDocId ? 'Guardar cambios' : 'Guardar documento'}
                </button>
              </div>
            </form>
          )}

          {/* Barra de filtros */}
          <div className="admin-filter-bar">
            <div className="admin-filter-search">
              <Search size={14} />
              <input
                placeholder="Buscar documento, placa, aseguradora o número..."
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
              />
            </div>
            <div className="admin-filter-ss">
              <SearchableSelect
                compact
                options={deviceOptions}
                value={docDeviceFilter}
                onChange={setDocDeviceFilter}
                emptyOptionLabel="Todos los vehículos"
                placeholder="Todos los vehículos"
                searchPlaceholder="Buscar vehículo o placa..."
                pageSize={dropdownPageSize}
                ariaLabel="Filtrar documentos por vehículo"
              />
            </div>
            <select
              className="admin-filter-select"
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value)}
            >
              <option value="">Todos los tipos</option>
              {Object.entries(DOC_TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <select
              className="admin-filter-select"
              value={docStatusFilter}
              onChange={(e) =>
                setDocStatusFilter(e.target.value as 'all' | 'expired' | 'expiring_soon' | 'ok')
              }
            >
              <option value="all">Todos los estados</option>
              <option value="expired">Vencidos</option>
              <option value="expiring_soon">Por vencer (≤ 30d)</option>
              <option value="ok">Vigentes</option>
            </select>
            <span className="admin-filter-count">
              {filteredDocs.length} / {docs.length}
            </span>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 28 }}>
              <FileCheck2 size={28} color="var(--muted)" style={{ margin: '0 auto 8px' }} />
              <p className="text-muted">
                {docs.length === 0
                  ? 'Aún no has registrado documentos legales (SOAT, Tecnomecánica, Licencia, etc.).'
                  : 'Ningún documento coincide con el filtro.'}
              </p>
            </div>
          ) : (
            <>
            <div className="company-grid">
              {paginatedDocs.map((doc) => {
                const badgeCls =
                  doc.status === 'expired'
                    ? 'badge-red'
                    : doc.status === 'expiring_soon'
                    ? 'badge-amber'
                    : 'badge-green';
                const badgeText =
                  doc.daysLeft < 0
                    ? `VENCIDO hace ${Math.abs(doc.daysLeft)}d`
                    : doc.daysLeft === 0
                    ? 'VENCE HOY'
                    : `Vence en ${doc.daysLeft}d`;
                return (
                  <div key={doc.id} className="compliance-doc-card">
                    <div className="flex-between">
                      <div>
                        <strong>{doc.title || DOC_TYPE_LABELS[doc.docType]}</strong>
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                          {doc.deviceName} {doc.devicePlate ? `(${doc.devicePlate})` : ''}
                        </div>
                      </div>
                      <span className={`badge ${badgeCls}`}>{badgeText}</span>
                    </div>

                    <div className="flex-row" style={{ gap: 10, fontSize: '0.8rem' }}>
                      <span className="flex-row" style={{ gap: 4 }}>
                        <Calendar size={13} color="var(--muted)" />
                        <b>{doc.expiresAt}</b>
                      </span>
                      {doc.documentNumber && (
                        <span className="text-muted">N.º {doc.documentNumber}</span>
                      )}
                    </div>

                    {doc.issuer && (
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        Entidad: <b>{doc.issuer}</b>
                      </div>
                    )}

                    <div className="flex-row" style={{ gap: 4 }}>
                      {doc.notifyDays.map((m) => (
                        <span key={m} className="badge badge-blue badge-mini">
                          -{m}d
                        </span>
                      ))}
                      {doc.lastNotifiedMilestone !== null && (
                        <span className="text-muted" style={{ fontSize: '0.7rem' }}>
                          · Últ. aviso: {doc.lastNotifiedMilestone}d
                        </span>
                      )}
                    </div>

                    {doc.fileData && (
                      <button
                        type="button"
                        className="doc-photo-thumb"
                        onClick={() => setLightboxDoc(doc)}
                      >
                        <img src={doc.fileData} alt={doc.title || DOC_TYPE_LABELS[doc.docType]} />
                        <span>Ver foto adjunta</span>
                      </button>
                    )}

                    {doc.notes && (
                      <p className="text-muted" style={{ fontSize: '0.75rem' }}>{doc.notes}</p>
                    )}

                    <div className="flex-row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => openEditDoc(doc)}
                      >
                        <Pencil size={12} /> Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => {
                          if (!confirm(`¿Eliminar "${doc.title || DOC_TYPE_LABELS[doc.docType]}"?`)) return;
                          void api.complianceDeleteDocument(doc.id).then(() => loadAll());
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <PaginationBar
              totalItems={filteredDocs.length}
              page={docPage}
              pageSize={docPageSize}
              onPageChange={setDocPage}
              onPageSizeChange={setDocPageSize}
              itemLabel="documentos"
            />
            </>
          )}
        </div>
      )}

      {/* SUBTAB 2: PICO Y PLACA (COLOMBIA) */}
      {subTab === 'picoPlaca' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="alert-box alert-warn" style={{ marginBottom: 0 }}>
            <div className="flex-row" style={{ gap: 8 }}>
              <AlertTriangle size={16} />
              <div>
                <strong>Consulta automática de festivos de Colombia:</strong>{' '}
                {ppOverview?.holidaySource === 'api-colombia'
                  ? `Conectado a API-Colombia (${ppOverview.holidaysCount} festivos cargados).`
                  : ppOverview?.holidaySource === 'nager-date'
                  ? `Conectado a Nager.Date (${ppOverview.holidaysCount} festivos cargados).`
                  : 'Usando festivos nacionales base.'}{' '}
                Las reglas municipales cambian por decreto (p. ej. rotaciones semestrales); verifica
                siempre la resolución vigente de tu Alcaldía o usa el modo <b>Personalizado</b>.
              </div>
            </div>
          </div>

          {editingPp && (
            <form onSubmit={handleSavePp} className="card stack" style={{ borderColor: 'var(--primary)' }}>
              <div className="flex-between">
                <h4>
                  Configurar Pico y Placa: {editingPp.deviceName}{' '}
                  {editingPp.plate ? `(${editingPp.plate})` : ''}
                </h4>
                <button type="button" className="btn btn-outline btn-xs" onClick={() => setEditingPp(null)}>
                  <X size={12} /> Cancelar
                </button>
              </div>

              <label className="admin-filter-check" style={{ width: 'fit-content' }}>
                <input
                  type="checkbox"
                  checked={ppEnabled}
                  onChange={(e) => setPpEnabled(e.target.checked)}
                />
                <span>Activar alerta de Pico y Placa para este vehículo</span>
              </label>

              <div className="form-grid">
                <div>
                  <label className="field-label">Ciudad / Municipio</label>
                  <select
                    value={ppCity}
                    onChange={(e) => {
                      const nextCity = e.target.value as PicoPlacaCity;
                      setPpCity(nextCity);
                      const meta = ppOverview?.cities.find((c) => c.key === nextCity);
                      if (meta) {
                        setPpStart(meta.startTime);
                        setPpEnd(meta.endTime);
                      }
                    }}
                  >
                    {(ppOverview?.cities || []).map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Hora inicio</label>
                  <input type="time" value={ppStart} onChange={(e) => setPpStart(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Hora fin</label>
                  <input type="time" value={ppEnd} onChange={(e) => setPpEnd(e.target.value)} />
                </div>
              </div>

              {ppOverview?.cities.find((c) => c.key === ppCity)?.note && (
                <p className="text-muted" style={{ fontSize: '0.78rem' }}>
                  {ppOverview.cities.find((c) => c.key === ppCity)?.note}
                </p>
              )}

              {ppCity === 'custom' && (
                <div>
                  <label className="field-label">Días de restricción personalizados</label>
                  <div className="days-picker">
                    {ALL_DAYS.map((d) => {
                      const active = ppCustomDays.includes(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          className={`day-chip ${active ? 'active' : ''}`}
                          onClick={() =>
                            setPpCustomDays((prev) =>
                              prev.includes(d.key) ? prev.filter((x) => x !== d.key) : [...prev, d.key]
                            )
                          }
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex-row" style={{ gap: 12 }}>
                <label className="admin-filter-check">
                  <input
                    type="checkbox"
                    checked={ppNotifyMorning}
                    onChange={(e) => setPpNotifyMorning(e.target.checked)}
                  />
                  <span>Aviso diario si tiene restricción hoy</span>
                </label>
                <label className="admin-filter-check">
                  <input
                    type="checkbox"
                    checked={ppNotifyMovement}
                    onChange={(e) => setPpNotifyMovement(e.target.checked)}
                  />
                  <span>Alerta crítica si se mueve en horario restringido</span>
                </label>
                <label className="admin-filter-check">
                  <input
                    type="checkbox"
                    checked={ppExempt}
                    onChange={(e) => setPpExempt(e.target.checked)}
                  />
                  <span>Vehículo exento (eléctrico / híbrido / permiso)</span>
                </label>
              </div>

              {ppExempt && (
                <input
                  value={ppExemptReason}
                  onChange={(e) => setPpExemptReason(e.target.value)}
                  placeholder="Motivo de exención (ej: Moto eléctrica / Pico y placa solidario)"
                />
              )}

              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Save size={14} /> Guardar configuración
                </button>
              </div>
            </form>
          )}

          <div className="admin-filter-bar">
            <div className="admin-filter-search">
              <Search size={14} />
              <input
                placeholder="Buscar vehículo, placa o ciudad..."
                value={ppSearch}
                onChange={(e) => setPpSearch(e.target.value)}
              />
            </div>
            <span className="admin-filter-count">
              {filteredPpItems.length} / {ppOverview?.items.length || 0}
            </span>
            {ppSearch && (
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setPpSearch('')}
              >
                <X size={12} /> Limpiar
              </button>
            )}
          </div>

          <div className="company-grid">
            {paginatedPpItems.map((item) => {
              const todayMeta = statusMeta(item.today.status);
              const tmrMeta = statusMeta(item.tomorrow.status);
              return (
                <div key={item.deviceId} className="pp-status-card">
                  <div className="flex-between">
                    <div className="flex-row" style={{ gap: 9, flexWrap: 'nowrap' }}>
                      <span
                        className="vehicle-row-icon"
                        style={{ borderColor: item.iconColor || 'var(--primary)' }}
                        dangerouslySetInnerHTML={{
                          __html: renderVehicleIconSvg(
                            item.iconKey,
                            32,
                            item.iconColor,
                            item.vehicleType
                          ),
                        }}
                      />
                      <div>
                        <strong>{item.deviceName}</strong>
                        <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                          Placa: <b>{item.plate || 'Sin placa'}</b> · {item.today.cityLabel}
                        </div>
                      </div>
                    </div>
                    <span className={`badge ${todayMeta.cls}`}>{todayMeta.label}</span>
                  </div>

                  <p style={{ fontSize: '0.8rem', lineHeight: 1.4 }}>{item.today.reason}</p>

                  <div className="flex-between" style={{ fontSize: '0.76rem' }}>
                    <span className="text-muted">
                      {item.today.digitRuleLabel ? `${item.today.digitRuleLabel} · ` : ''}
                      Horario: {item.today.hoursLabel}
                    </span>
                    <span className={`badge ${tmrMeta.cls} badge-mini`}>
                      Mañana: {item.tomorrow.restrictedToday ? 'SÍ' : 'LIBRE'}
                    </span>
                  </div>

                  <div className="flex-between" style={{ marginTop: 4 }}>
                    <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                      {item.config.enabled ? (
                        <>
                          <CheckCircle2 size={12} color="var(--success)" style={{ verticalAlign: 'middle' }} />{' '}
                          Activo
                          {item.config.notifyOnMovement ? ' · Alerta en movimiento' : ''}
                        </>
                      ) : (
                        'Sin alertas activas'
                      )}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => openEditPp(item)}
                    >
                      <Pencil size={12} /> Configurar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <PaginationBar
            totalItems={filteredPpItems.length}
            page={ppPage}
            pageSize={ppPageSize}
            onPageChange={setPpPage}
            onPageSizeChange={setPpPageSize}
            itemLabel="vehículos"
          />
        </div>
      )}

      {/* Lightbox para previsualizar foto adjunta */}
      {lightboxDoc && lightboxDoc.fileData && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 1400 }}
          onClick={() => setLightboxDoc(null)}
        >
          <div className="doc-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="flex-between mb-8">
              <strong>{lightboxDoc.title || DOC_TYPE_LABELS[lightboxDoc.docType]}</strong>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setLightboxDoc(null)}
              >
                <X size={18} />
              </button>
            </div>
            <img src={lightboxDoc.fileData} alt="Documento adjunto" />
          </div>
        </div>
      )}
    </div>
  );
};
