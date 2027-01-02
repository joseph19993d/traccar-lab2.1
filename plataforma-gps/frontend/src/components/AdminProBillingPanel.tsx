import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import {
  BillingAction,
  BillingDeviceItem,
  BillingExpense,
  BillingPayment,
  BillingStatus,
  BillingSummary,
  PaymentMethod,
  PaymentMethodType,
  WebhookDelivery,
  WebhookSubscription,
} from '../types';
import { renderVehicleIconSvg } from '../vehicleIcons';
import { PaginationBar } from './PaginationBar';
import { SearchableSelect } from './SearchableSelect';

type ProTab = 'overview' | 'billing' | 'methods' | 'finance' | 'webhooks' | 'fleet';

interface Props {
  children: React.ReactNode;
  defaultPageSize?: number;
  dropdownPageSize?: number;
  onRefreshAll: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
}

const BILLING_STATUS_META: Record<BillingStatus, { label: string; cls: string }> = {
  paid: { label: 'AL DÍA', cls: 'badge-green' },
  pending: { label: 'PENDIENTE', cls: 'badge-amber' },
  overdue: { label: 'EN MORA', cls: 'badge-red' },
  exempt: { label: 'EXENTO', cls: 'badge-blue' },
};

const BILLING_ACTION_LABELS: Record<BillingAction, string> = {
  none: 'Sin restricción',
  warn_only: 'Solo avisar',
  hide_tracking: 'Ocultar rastreo (solo pagar)',
  lock_and_hide: 'Bloquear motor + Ocultar',
};

const PAYMENT_TYPE_LABELS: Record<PaymentMethodType, string> = {
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  bank: 'Transferencia Bancaria',
  pse: 'Link PSE / Wompi',
  cash: 'Efectivo',
  card: 'Tarjeta',
  crypto: 'Crypto / USDT',
  other: 'Otro',
};

const EXPENSE_CATEGORIES = [
  'SIM M2M',
  'Servidor VPS',
  'Equipos GPS',
  'Instaladores',
  'Publicidad',
  'Soporte / Personal',
  'Impuestos',
  'Otros',
];

const ALL_WEBHOOK_EVENTS: Array<{ key: string; label: string }> = [
  { key: 'billing.reminder', label: 'Recordatorio de pago (WhatsApp / n8n)' },
  { key: 'billing.overdue', label: 'Pago vencido / en mora' },
  { key: 'billing.device_suspended', label: 'Vehículo suspendido / ocultado' },
  { key: 'payment.received', label: 'Pago confirmado' },
  { key: 'alarm.triggered', label: 'Alarma crítica (SOS, corte, etc.)' },
  { key: 'device.locked', label: 'Motor bloqueado' },
  { key: 'device.unlocked', label: 'Motor desbloqueado' },
  { key: 'compliance.document_expiring', label: 'Documento próximo a vencer / vencido (SOAT, Tecno)' },
  { key: 'compliance.pico_placa', label: 'Alerta de Pico y Placa (diaria o movimiento)' },
];

const fmtMoney = (n: number, currency = 'COP') =>
  `$${Math.round(n || 0).toLocaleString('es-CO')} ${currency}`;

const currentMonth = () => new Date().toISOString().slice(0, 7);

export const AdminProBillingPanel: React.FC<Props> = ({
  children,
  defaultPageSize = 10,
  dropdownPageSize = 10,
  onRefreshAll,
  onFeedback,
}) => {
  const [tab, setTab] = useState<ProTab>('overview');
  const [month, setMonth] = useState(currentMonth);
  const [loading, setLoading] = useState(false);

  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [billingDevices, setBillingDevices] = useState<BillingDeviceItem[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [payments, setPayments] = useState<BillingPayment[]>([]);
  const [expenses, setExpenses] = useState<BillingExpense[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookSubscription[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);

  // Filtros cobranza
  const [devFilter, setDevFilter] = useState<'all' | BillingStatus>('all');
  const [billingSearch, setBillingSearch] = useState('');
  const [billingCompanyFilter, setBillingCompanyFilter] = useState('');
  const [billingActionFilter, setBillingActionFilter] = useState<'all' | BillingAction>('all');
  const [billingOnlyRestricted, setBillingOnlyRestricted] = useState(false);

  // Filtros Ingresos / Gastos / Webhooks
  const [paySearch, setPaySearch] = useState('');
  const [payMethodFilter, setPayMethodFilter] = useState('');
  const [expSearch, setExpSearch] = useState('');
  const [expCatFilter, setExpCatFilter] = useState('');
  const [dlEventFilter, setDlEventFilter] = useState('');
  const [dlStatusFilter, setDlStatusFilter] = useState<'all' | 'ok' | 'fail'>('all');

  // Paginación independiente por tabla Pro
  const [billingPage, setBillingPage] = useState(1);
  const [billingPageSize, setBillingPageSize] = useState(defaultPageSize);
  const [payPage, setPayPage] = useState(1);
  const [payPageSize, setPayPageSize] = useState(defaultPageSize);
  const [expPage, setExpPage] = useState(1);
  const [expPageSize, setExpPageSize] = useState(defaultPageSize);
  const [dlPage, setDlPage] = useState(1);
  const [dlPageSize, setDlPageSize] = useState(defaultPageSize);

  useEffect(() => {
    setBillingPageSize(defaultPageSize);
    setPayPageSize(defaultPageSize);
    setExpPageSize(defaultPageSize);
    setDlPageSize(defaultPageSize);
  }, [defaultPageSize]);

  const [editingDev, setEditingDev] = useState<BillingDeviceItem | null>(null);
  const [editFee, setEditFee] = useState('45000');
  const [editPlan, setEditPlan] = useState('Plan Pro Mensual');
  const [editExpires, setEditExpires] = useState('');
  const [editStatus, setEditStatus] = useState<BillingStatus>('paid');
  const [editAction, setEditAction] = useState<BillingAction>('warn_only');
  const [editNote, setEditNote] = useState('');

  // Registro rápido de pago
  const [payDeviceId, setPayDeviceId] = useState('');
  const [payMethodId, setPayMethodId] = useState('');
  const [payAmount, setPayAmount] = useState('45000');
  const [payRef, setPayRef] = useState('');
  const [payExtendDays, setPayExtendDays] = useState('30');
  const [payUnlock, setPayUnlock] = useState(true);
  const [payNotes, setPayNotes] = useState('');

  // Formulario gasto
  const [editingExpId, setEditingExpId] = useState<number | null>(null);
  const [expCategory, setExpCategory] = useState('SIM M2M');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expNotes, setExpNotes] = useState('');

  // Formulario medio de pago
  const [editingPmId, setEditingPmId] = useState<number | null>(null);
  const [pmName, setPmName] = useState('');
  const [pmType, setPmType] = useState<PaymentMethodType>('nequi');
  const [pmHolder, setPmHolder] = useState('');
  const [pmNumber, setPmNumber] = useState('');
  const [pmUrl, setPmUrl] = useState('');
  const [pmInstructions, setPmInstructions] = useState('');

  // Formulario webhook n8n
  const [editingWhId, setEditingWhId] = useState<number | null>(null);
  const [whName, setWhName] = useState('n8n WhatsApp Cobranza');
  const [whUrl, setWhUrl] = useState('');
  const [whSecret, setWhSecret] = useState('');
  const [whDaysBefore, setWhDaysBefore] = useState('3');
  const [whEvents, setWhEvents] = useState<string[]>([
    'billing.reminder',
    'billing.overdue',
    'payment.received',
  ]);
  const [testingWhId, setTestingWhId] = useState<number | null>(null);
  const [runningCheck, setRunningCheck] = useState(false);

  const loadProData = async (targetMonth = month) => {
    setLoading(true);
    try {
      const [s, d, m, p, e, w, dl] = await Promise.all([
        api.billingSummary(targetMonth),
        api.billingDevices(),
        api.billingPaymentMethods(),
        api.billingPayments(targetMonth),
        api.billingExpenses(targetMonth),
        api.billingWebhooks(),
        api.billingWebhookDeliveries(40),
      ]);
      setSummary(s);
      setBillingDevices(d);
      setMethods(m);
      setPayments(p);
      setExpenses(e);
      setWebhooks(w);
      setDeliveries(dl);
      if (!payMethodId && m[0]?.id) {
        setPayMethodId(String(m[0].id));
      }
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProData(month);
  }, [month]);

  const billingCompanies = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of billingDevices) {
      if (d.companyId && d.companyName) map.set(String(d.companyId), d.companyName);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [billingDevices]);

  const filteredBillingDevices = useMemo(() => {
    const q = billingSearch.trim().toLowerCase();
    return billingDevices.filter((d) => {
      if (devFilter !== 'all' && (d.billingStatus || 'paid') !== devFilter) return false;
      if (billingOnlyRestricted && !d.isRestrictedForClient) return false;
      if (billingActionFilter !== 'all' && (d.billingAction || 'warn_only') !== billingActionFilter) return false;
      if (billingCompanyFilter === 'none' && d.companyId !== null) return false;
      if (billingCompanyFilter && billingCompanyFilter !== 'none' && String(d.companyId ?? '') !== billingCompanyFilter) {
        return false;
      }
      if (!q) return true;
      return [d.name, d.plate, d.uniqueId, d.ownerName, d.ownerPhone, d.ownerEmail, d.companyName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [billingDevices, devFilter, billingSearch, billingCompanyFilter, billingActionFilter, billingOnlyRestricted]);

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (payMethodFilter && (p.paymentMethodName || '') !== payMethodFilter) return false;
      if (!q) return true;
      return [p.deviceName, p.clientName, p.paymentMethodName, p.reference, p.notes]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [payments, paySearch, payMethodFilter]);

  const filteredPaymentsTotal = useMemo(
    () => filteredPayments.reduce((sum, p) => sum + (p.amount || 0), 0),
    [filteredPayments]
  );

  const filteredExpenses = useMemo(() => {
    const q = expSearch.trim().toLowerCase();
    return expenses.filter((e) => {
      if (expCatFilter && e.category !== expCatFilter) return false;
      if (!q) return true;
      return [e.description, e.category, e.notes]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [expenses, expSearch, expCatFilter]);

  const filteredExpensesTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0),
    [filteredExpenses]
  );

  const deliveryEventOptions = useMemo(() => {
    const set = new Set<string>();
    for (const dl of deliveries) {
      if (dl.event) set.add(dl.event);
    }
    return Array.from(set).sort();
  }, [deliveries]);

  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((dl) => {
      if (dlEventFilter && dl.event !== dlEventFilter) return false;
      if (dlStatusFilter === 'ok' && !dl.success) return false;
      if (dlStatusFilter === 'fail' && dl.success) return false;
      return true;
    });
  }, [deliveries, dlEventFilter, dlStatusFilter]);

  useEffect(() => {
    setBillingPage(1);
  }, [devFilter, billingSearch, billingCompanyFilter, billingActionFilter, billingOnlyRestricted, billingPageSize]);

  useEffect(() => {
    setPayPage(1);
  }, [paySearch, payMethodFilter, month, payPageSize]);

  useEffect(() => {
    setExpPage(1);
  }, [expSearch, expCatFilter, month, expPageSize]);

  useEffect(() => {
    setDlPage(1);
  }, [dlEventFilter, dlStatusFilter, dlPageSize]);

  const paginatedBillingDevices = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredBillingDevices.length / billingPageSize));
    const safePage = Math.max(1, Math.min(billingPage, totalPages));
    return filteredBillingDevices.slice((safePage - 1) * billingPageSize, safePage * billingPageSize);
  }, [filteredBillingDevices, billingPage, billingPageSize]);

  const paginatedPayments = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredPayments.length / payPageSize));
    const safePage = Math.max(1, Math.min(payPage, totalPages));
    return filteredPayments.slice((safePage - 1) * payPageSize, safePage * payPageSize);
  }, [filteredPayments, payPage, payPageSize]);

  const paginatedExpenses = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredExpenses.length / expPageSize));
    const safePage = Math.max(1, Math.min(expPage, totalPages));
    return filteredExpenses.slice((safePage - 1) * expPageSize, safePage * expPageSize);
  }, [filteredExpenses, expPage, expPageSize]);

  const paginatedDeliveries = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredDeliveries.length / dlPageSize));
    const safePage = Math.max(1, Math.min(dlPage, totalPages));
    return filteredDeliveries.slice((safePage - 1) * dlPageSize, safePage * dlPageSize);
  }, [filteredDeliveries, dlPage, dlPageSize]);

  const billingCompanyFilterOptions = useMemo(
    () => [
      { value: 'none', label: 'Sin empresa', sublabel: 'Clientes independientes' },
      ...billingCompanies.map(([id, name]) => ({
        value: id,
        label: name,
      })),
    ],
    [billingCompanies]
  );

  const payDeviceOptions = useMemo(
    () =>
      billingDevices.map((d) => ({
        value: String(d.id),
        label: `${d.name}${d.plate ? ` (${d.plate})` : ''}`,
        sublabel: `${d.ownerName || 'Sin dueño'} · ${fmtMoney(d.monthlyFee ?? 0, summary?.currency || 'COP')}`,
        searchText: `${d.plate ?? ''} ${d.uniqueId} ${d.ownerName ?? ''} ${d.ownerEmail ?? ''} ${d.companyName ?? ''}`,
      })),
    [billingDevices, summary?.currency]
  );

  const openEditDevice = (d: BillingDeviceItem) => {
    setEditingDev(d);
    setEditFee(String(d.monthlyFee ?? 45000));
    setEditPlan(d.planName || 'Plan Pro Mensual');
    setEditExpires(d.expiresAt ? d.expiresAt.slice(0, 10) : '');
    setEditStatus(d.billingStatus || 'paid');
    setEditAction(d.billingAction || 'warn_only');
    setEditNote(d.billingNote || '');
  };

  const handleSaveDeviceBilling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDev) return;
    try {
      const res = await api.billingUpdateDevice(editingDev.id, {
        planName: editPlan.trim() || null,
        expiresAt: editExpires ? `${editExpires}T23:59:59.000Z` : null,
        monthlyFee: Math.max(0, Number(editFee) || 0),
        billingStatus: editStatus,
        billingAction: editAction,
        billingNote: editNote.trim() || null,
        applyActionNow: true,
      });
      setEditingDev(null);
      await loadProData(month);
      onRefreshAll();
      onFeedback(
        `Cobranza actualizada para ${res.name}${res.engineAction === 'locked' ? ' (motor bloqueado)' : ''}`,
        res.engineAction === 'locked' ? 'warning' : 'info'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleRemind = async (d: BillingDeviceItem) => {
    try {
      const res = await api.billingRemindDevice(d.id);
      await loadProData(month);
      onFeedback(
        `Aviso enviado a ${d.ownerName || d.name} (${res.webhooksTriggered} webhook(s) disparados)`,
        'info'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const startChargeDevice = (d: BillingDeviceItem) => {
    const fee = d.monthlyFee ?? 0;
    setPayDeviceId(String(d.id));
    setPayAmount(String(fee > 0 ? fee : 45000));
    setPayRef('');
    setPayNotes('');
    setTab('finance');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(payAmount);
    if (!amount || amount <= 0) {
      onFeedback('Ingresa un monto válido mayor a 0', 'warning');
      return;
    }
    try {
      const pm = methods.find((m) => String(m.id) === payMethodId);
      await api.billingRecordPayment({
        deviceId: payDeviceId ? Number(payDeviceId) : null,
        paymentMethodId: pm?.id ?? null,
        paymentMethodName: pm?.name ?? null,
        amount,
        billingMonth: month,
        reference: payRef.trim() || null,
        notes: payNotes.trim() || null,
        extendDays: Number(payExtendDays) || 0,
        unlockEngine: payUnlock,
      });
      setPayRef('');
      setPayNotes('');
      await loadProData(month);
      onRefreshAll();
      onFeedback(`Pago de ${fmtMoney(amount, summary?.currency)} registrado correctamente`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(expAmount);
    if (!amount || amount <= 0 || !expDesc.trim()) {
      onFeedback('Completa descripción y monto del gasto', 'warning');
      return;
    }
    try {
      if (editingExpId) {
        await api.billingUpdateExpense(editingExpId, {
          category: expCategory,
          description: expDesc.trim(),
          amount,
          expenseDate: expDate,
          notes: expNotes.trim() || null,
        });
        setEditingExpId(null);
        onFeedback('Gasto operativo actualizado', 'info');
      } else {
        await api.billingCreateExpense({
          category: expCategory,
          description: expDesc.trim(),
          amount,
          expenseDate: expDate,
          notes: expNotes.trim() || null,
        });
        onFeedback('Gasto operativo registrado', 'info');
      }
      setExpDesc('');
      setExpAmount('');
      setExpNotes('');
      await loadProData(month);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleCreateMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingPmId) {
        await api.billingUpdatePaymentMethod(editingPmId, {
          name: pmName.trim(),
          type: pmType,
          accountHolder: pmHolder.trim() || null,
          accountNumber: pmNumber.trim() || null,
          paymentUrl: pmUrl.trim() || null,
          instructions: pmInstructions.trim() || null,
        });
        setEditingPmId(null);
        onFeedback('Medio de pago actualizado', 'info');
      } else {
        await api.billingCreatePaymentMethod({
          name: pmName.trim(),
          type: pmType,
          accountHolder: pmHolder.trim() || null,
          accountNumber: pmNumber.trim() || null,
          paymentUrl: pmUrl.trim() || null,
          instructions: pmInstructions.trim() || null,
          enabled: true,
        });
        onFeedback('Medio de pago agregado', 'info');
      }
      setPmName('');
      setPmHolder('');
      setPmNumber('');
      setPmUrl('');
      setPmInstructions('');
      await loadProData(month);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleToggleMethod = async (m: PaymentMethod) => {
    try {
      await api.billingUpdatePaymentMethod(m.id, { enabled: !m.enabled });
      await loadProData(month);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (whEvents.length === 0) {
      onFeedback('Selecciona al menos un evento para enviar', 'warning');
      return;
    }
    try {
      if (editingWhId) {
        const payload: Partial<WebhookSubscription> & { secret?: string | null } = {
          name: whName.trim(),
          url: whUrl.trim(),
          events: whEvents,
          autoRemindDaysBefore: Number(whDaysBefore) || 3,
        };
        if (whSecret.trim()) payload.secret = whSecret.trim();
        await api.billingUpdateWebhook(editingWhId, payload);
        setEditingWhId(null);
        onFeedback('Webhook n8n actualizado', 'info');
      } else {
        await api.billingCreateWebhook({
          name: whName.trim(),
          url: whUrl.trim(),
          secret: whSecret.trim() || null,
          events: whEvents,
          autoRemindDaysBefore: Number(whDaysBefore) || 3,
          enabled: true,
        });
        onFeedback('Webhook n8n guardado correctamente', 'info');
      }
      setWhName('n8n WhatsApp Cobranza');
      setWhUrl('');
      setWhSecret('');
      await loadProData(month);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleTestWebhook = async (id: number) => {
    setTestingWhId(id);
    try {
      const dl = await api.billingTestWebhook(id);
      await loadProData(month);
      onFeedback(
        dl.success
          ? `Webhook OK (HTTP ${dl.statusCode} · ${dl.durationMs} ms)`
          : `Error al probar webhook: ${dl.errorMessage || dl.statusCode}`,
        dl.success ? 'info' : 'critical'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setTestingWhId(null);
    }
  };

  const handleRunCheck = async () => {
    setRunningCheck(true);
    try {
      const res = await api.billingRunCheck();
      await loadProData(month);
      onRefreshAll();
      onFeedback(
        `Corte revisado: ${res.remindersSent} recordatorio(s), ${res.markedOverdue} en mora, ${res.lockedDevices} bloqueado(s).`,
        'info'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setRunningCheck(false);
    }
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => onFeedback(`${label} copiado`, 'info'))
      .catch(() => onFeedback('No se pudo copiar automáticamente', 'warning'));
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://trackergpsx.gpssegurity.com';
  const currency = summary?.currency || 'COP';
  const maxChartVal = Math.max(
    1,
    ...(summary?.recentMonths.flatMap((m) => [m.revenue, m.expenses]) ?? [1])
  );

  const n8nSamplePayload = JSON.stringify(
    {
      id: 'uuid-entrega',
      event: 'billing.reminder',
      timestamp: '2027-01-01T15:00:00.000Z',
      source: 'mototrack-gps',
      data: {
        deviceId: 1,
        deviceName: 'Yamaha MT-03',
        plate: 'ABC-12F',
        clientName: 'Carlos Méndez',
        clientPhone: '+57 310 555 1234',
        amount: 45000,
        currency: 'COP',
        daysLeft: 3,
        paymentMethods: [{ name: 'Nequi', accountNumber: '300 000 0000' }],
      },
    },
    null,
    2
  );

  const n8nInboundSample = JSON.stringify(
    {
      plate: 'ABC-12F',
      amount: 45000,
      paymentMethodName: 'Nequi',
      reference: 'M-123456',
      extendDays: 30,
      unlockEngine: true,
    },
    null,
    2
  );

  return (
    <div className="pro-erp-shell">
      {/* Navegación interna del Modo Profesional */}
      <div className="pro-tabs" role="tablist">
        {(
          [
            ['overview', 'Resumen & Finanzas', TrendingUp],
            ['billing', `Cobranza (${billingDevices.length})`, ShieldAlert],
            ['methods', `Medios de Pago (${methods.length})`, CreditCard],
            ['finance', 'Ingresos y Gastos', DollarSign],
            ['webhooks', `Webhooks & n8n (${webhooks.length})`, Webhook],
            ['fleet', 'Flota, Empresas y Auditoría', Building2],
          ] as Array<[ProTab, string, typeof TrendingUp]>
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`pro-tab ${tab === key ? 'active' : ''}`}
            onClick={() => setTab(key)}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}

        <div className="pro-tabs-right">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="pro-month-input"
            aria-label="Mes contable"
          />
          <button
            type="button"
            className="btn btn-outline btn-xs"
            onClick={() => void loadProData(month)}
            disabled={loading}
            title="Recargar datos"
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {/* TAB 1: RESUMEN & FINANZAS */}
      {tab === 'overview' && summary && (
        <div className="stack" style={{ gap: 14 }}>
          <div className="finance-kpis">
            <div className="kpi-card">
              <small>Recaudo mensual ({summary.month})</small>
              <strong style={{ color: 'var(--success)' }}>
                {fmtMoney(summary.revenue, currency)}
              </strong>
              <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                {summary.paymentsCount} pago(s) registrado(s)
              </span>
            </div>
            <div className="kpi-card">
              <small>Gastos operativos ({summary.month})</small>
              <strong style={{ color: 'var(--danger)' }}>
                {fmtMoney(summary.expenses, currency)}
              </strong>
              <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                {summary.expensesCount} gasto(s) cargado(s)
              </span>
            </div>
            <div className="kpi-card">
              <small>Utilidad neta del mes</small>
              <strong
                style={{
                  color: summary.netProfit >= 0 ? 'var(--success)' : 'var(--danger)',
                }}
              >
                {fmtMoney(summary.netProfit, currency)}
              </strong>
              <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                Ingresos − Gastos
              </span>
            </div>
            <div className="kpi-card">
              <small>MRR proyectado</small>
              <strong style={{ color: 'var(--primary)' }}>
                {fmtMoney(summary.projectedMrr, currency)}
              </strong>
              <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                {summary.paidCount} al día · {summary.pendingCount} pend.
              </span>
            </div>
            <div className="kpi-card">
              <small>En mora / Suspendidos</small>
              <strong style={{ color: summary.overdueCount > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {summary.overdueCount} / {summary.restrictedCount}
              </strong>
              <button
                type="button"
                className="btn btn-outline btn-xs mt-8"
                disabled={runningCheck}
                onClick={() => void handleRunCheck()}
              >
                <Zap size={12} /> {runningCheck ? 'Revisando...' : 'Ejecutar corte ahora'}
              </button>
            </div>
          </div>

          <div className="finance-split-grid">
            {/* Gráfico 6 meses Ingresos vs Gastos */}
            <div className="card">
              <div className="flex-between mb-12">
                <h4>Comparativo 6 Meses: Recaudo vs Gastos</h4>
                <div className="flex-row" style={{ gap: 10, fontSize: '0.75rem' }}>
                  <span className="flex-row" style={{ gap: 4 }}>
                    <i className="chart-dot rev" /> Recaudo
                  </span>
                  <span className="flex-row" style={{ gap: 4 }}>
                    <i className="chart-dot exp" /> Gastos
                  </span>
                </div>
              </div>
              <div className="finance-chart">
                {summary.recentMonths.map((item) => {
                  const revH = Math.round((item.revenue / maxChartVal) * 100);
                  const expH = Math.round((item.expenses / maxChartVal) * 100);
                  return (
                    <div key={item.month} className="fc-col">
                      <div className="fc-bars">
                        <div
                          className="fc-bar rev"
                          style={{ height: `${Math.max(item.revenue > 0 ? 6 : 2, revH)}%` }}
                          title={`Recaudo ${item.month}: ${fmtMoney(item.revenue, currency)}`}
                        />
                        <div
                          className="fc-bar exp"
                          style={{ height: `${Math.max(item.expenses > 0 ? 6 : 2, expH)}%` }}
                          title={`Gastos ${item.month}: ${fmtMoney(item.expenses, currency)}`}
                        />
                      </div>
                      <small>{item.month.slice(2)}</small>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desglose por medio de pago y categoría de gasto */}
            <div className="card stack" style={{ gap: 12 }}>
              <div>
                <h4 className="mb-8">Recaudo por Medio de Pago</h4>
                {summary.revenueByMethod.length === 0 ? (
                  <p className="text-muted">Sin pagos registrados en {summary.month}.</p>
                ) : (
                  summary.revenueByMethod.map((r) => (
                    <div key={r.name} className="flex-between" style={{ padding: '4px 0', fontSize: '0.84rem' }}>
                      <span>{r.name} ({r.count})</span>
                      <strong style={{ color: 'var(--success)' }}>{fmtMoney(r.total, currency)}</strong>
                    </div>
                  ))
                )}
              </div>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <h4 className="mb-8">Gastos por Categoría</h4>
                {summary.expensesByCategory.length === 0 ? (
                  <p className="text-muted">Sin gastos registrados en {summary.month}.</p>
                ) : (
                  summary.expensesByCategory.map((e) => (
                    <div key={e.category} className="flex-between" style={{ padding: '4px 0', fontSize: '0.84rem' }}>
                      <span>{e.category} ({e.count})</span>
                      <strong style={{ color: 'var(--danger)' }}>{fmtMoney(e.total, currency)}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COBRANZA POR DISPOSITIVO */}
      {tab === 'billing' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="flex-between">
            <div className="filter-pills" style={{ display: 'flex', flexWrap: 'wrap' }}>
              {(
                [
                  ['all', `Todos (${billingDevices.length})`],
                  ['overdue', 'En mora'],
                  ['pending', 'Pendientes'],
                  ['paid', 'Al día'],
                  ['exempt', 'Exentos'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`filter-pill ${devFilter === k ? 'active' : ''}`}
                  onClick={() => setDevFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={runningCheck}
              onClick={() => void handleRunCheck()}
            >
              <Zap size={14} /> {runningCheck ? 'Ejecutando...' : 'Evaluar cortes y avisos'}
            </button>
          </div>

          <div className="admin-filter-bar">
            <div className="admin-filter-search">
              <Search size={14} />
              <input
                placeholder="Buscar moto, placa, cliente o teléfono..."
                value={billingSearch}
                onChange={(e) => setBillingSearch(e.target.value)}
              />
            </div>
            <div className="admin-filter-ss">
              <SearchableSelect
                compact
                options={billingCompanyFilterOptions}
                value={billingCompanyFilter}
                onChange={setBillingCompanyFilter}
                emptyOptionLabel="Todas las empresas"
                placeholder="Todas las empresas"
                searchPlaceholder="Buscar empresa..."
                pageSize={dropdownPageSize}
                ariaLabel="Filtrar cobranza por empresa"
              />
            </div>
            <select
              className="admin-filter-select"
              value={billingActionFilter}
              onChange={(e) => setBillingActionFilter(e.target.value as 'all' | BillingAction)}
              aria-label="Filtrar por acción de mora"
            >
              <option value="all">Todas las políticas</option>
              <option value="warn_only">Solo avisar</option>
              <option value="hide_tracking">Ocultar rastreo</option>
              <option value="lock_and_hide">Bloquear + Ocultar</option>
              <option value="none">Sin restricción</option>
            </select>
            <label className="admin-filter-check">
              <input
                type="checkbox"
                checked={billingOnlyRestricted}
                onChange={(e) => setBillingOnlyRestricted(e.target.checked)}
              />
              <span>Solo suspendidos</span>
            </label>
            <span className="admin-filter-count">
              {filteredBillingDevices.length} / {billingDevices.length}
            </span>
            {(billingSearch ||
              billingCompanyFilter ||
              billingActionFilter !== 'all' ||
              billingOnlyRestricted ||
              devFilter !== 'all') && (
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => {
                  setDevFilter('all');
                  setBillingSearch('');
                  setBillingCompanyFilter('');
                  setBillingActionFilter('all');
                  setBillingOnlyRestricted(false);
                }}
              >
                <X size={12} /> Limpiar
              </button>
            )}
          </div>

          {editingDev && (
            <form onSubmit={handleSaveDeviceBilling} className="card stack" style={{ borderColor: 'var(--primary)' }}>
              <div className="flex-between">
                <h4>Configurar cobranza: {editingDev.name} {editingDev.plate ? `(${editingDev.plate})` : ''}</h4>
                <button type="button" className="btn btn-outline btn-xs" onClick={() => setEditingDev(null)}>
                  Cancelar
                </button>
              </div>
              <div className="form-grid">
                <div>
                  <label className="field-label">Plan</label>
                  <input value={editPlan} onChange={(e) => setEditPlan(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Tarifa mensual ({currency})</label>
                  <input type="number" min={0} value={editFee} onChange={(e) => setEditFee(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Fecha vencimiento</label>
                  <input type="date" value={editExpires} onChange={(e) => setEditExpires(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Estado de pago</label>
                  <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as BillingStatus)}>
                    <option value="paid">Al día</option>
                    <option value="pending">Pendiente por pagar</option>
                    <option value="overdue">En mora / Vencido</option>
                    <option value="exempt">Exento / Cortesía</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Si no paga, hacer:</label>
                  <select value={editAction} onChange={(e) => setEditAction(e.target.value as BillingAction)}>
                    <option value="warn_only">Solo avisar (no bloquear)</option>
                    <option value="hide_tracking">Ocultar mapa / Solo pantalla de pago</option>
                    <option value="lock_and_hide">Bloquear motor + Ocultar mapa</option>
                    <option value="none">Sin restricción</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="field-label">Nota / mensaje para el cliente</label>
                <input
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Ej: Falta pago del mes de enero. Envía comprobante por Nequi."
                />
              </div>
              <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary btn-sm">
                  <CheckCircle2 size={14} /> Guardar configuración
                </button>
              </div>
            </form>
          )}

          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vehículo</th>
                  <th>Cliente / Teléfono</th>
                  <th>Tarifa</th>
                  <th>Vence</th>
                  <th>Estado</th>
                  <th>Acción por mora</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filteredBillingDevices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-muted" style={{ textAlign: 'center', padding: 16 }}>
                      Ningún vehículo coincide con los filtros de cobranza.
                    </td>
                  </tr>
                ) : (
                  paginatedBillingDevices.map((d) => {
                  const st = BILLING_STATUS_META[d.billingStatus || 'paid'];
                  return (
                    <tr key={d.id}>
                      <td>
                        <div className="flex-row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                          <span
                            className="vehicle-row-icon"
                            style={{ borderColor: d.iconColor || 'var(--primary)' }}
                            dangerouslySetInnerHTML={{
                              __html: renderVehicleIconSvg(d.iconKey, 30, d.iconColor, d.vehicleType),
                            }}
                          />
                          <div>
                            <strong>{d.name}</strong>
                            <div className="text-muted" style={{ fontSize: '0.73rem' }}>
                              {d.plate || d.uniqueId}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div>{d.ownerName || '-'}</div>
                        <small className="text-muted">{d.ownerPhone || d.ownerEmail || '-'}</small>
                      </td>
                      <td><strong>{fmtMoney(d.monthlyFee || 0, currency)}</strong></td>
                      <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                        {d.expiresAt ? (
                          <>
                            {new Date(d.expiresAt).toLocaleDateString('es-CO')}
                            {d.daysLeft !== null && (
                              <div className="text-muted" style={{ fontSize: '0.71rem' }}>
                                {d.daysLeft < 0 ? `Hace ${Math.abs(d.daysLeft)}d` : `En ${d.daysLeft}d`}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-muted">Sin fecha</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                        {d.isRestrictedForClient && (
                          <div style={{ marginTop: 3 }}>
                            <span className="badge badge-red badge-mini">SUSPENDIDO</span>
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: '0.78rem' }}>
                        {BILLING_ACTION_LABELS[d.billingAction || 'warn_only']}
                        {d.billingNote && (
                          <div className="text-muted" style={{ fontSize: '0.7rem', maxWidth: 180 }}>
                            {d.billingNote}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="flex-row" style={{ gap: 5 }}>
                          <button
                            type="button"
                            className="btn btn-success btn-xs"
                            onClick={() => startChargeDevice(d)}
                            title="Registrar pago"
                          >
                            <DollarSign size={12} /> Cobrar
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-xs"
                            onClick={() => void handleRemind(d)}
                            title="Enviar aviso de pago y webhook n8n"
                          >
                            <Bell size={12} /> Avisar
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-xs"
                            onClick={() => openEditDevice(d)}
                          >
                            Configurar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                  })
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            totalItems={filteredBillingDevices.length}
            page={billingPage}
            pageSize={billingPageSize}
            onPageChange={setBillingPage}
            onPageSizeChange={setBillingPageSize}
            itemLabel="dispositivos"
          />
        </div>
      )}

      {/* TAB 3: MEDIOS DE PAGO */}
      {tab === 'methods' && (
        <div className="stack" style={{ gap: 14 }}>
          <div className="company-grid">
            {methods.map((m) => (
              <div key={m.id} className="payment-method-card">
                <div className="flex-between">
                  <div>
                    <strong>{m.name}</strong>
                    <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                      {PAYMENT_TYPE_LABELS[m.type]}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`badge ${m.enabled ? 'badge-green' : 'badge-red'}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => void handleToggleMethod(m)}
                  >
                    {m.enabled ? 'ACTIVO' : 'OCULTO'}
                  </button>
                </div>
                {m.accountNumber && (
                  <div className="pm-account">
                    <span>{m.accountNumber}</span>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => copyText(m.accountNumber!, 'Número de cuenta')}
                    >
                      <Copy size={11} />
                    </button>
                  </div>
                )}
                {m.accountHolder && (
                  <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                    Titular: <b>{m.accountHolder}</b>
                  </div>
                )}
                {m.instructions && (
                  <p className="text-muted" style={{ fontSize: '0.78rem' }}>{m.instructions}</p>
                )}
                <div className="flex-between">
                  {m.paymentUrl ? (
                    <a href={m.paymentUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-xs">
                      <ExternalLink size={11} /> Abrir link
                    </a>
                  ) : (
                    <span />
                  )}
                  <div className="flex-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => {
                        setEditingPmId(m.id);
                        setPmName(m.name);
                        setPmType(m.type);
                        setPmHolder(m.accountHolder || '');
                        setPmNumber(m.accountNumber || '');
                        setPmUrl(m.paymentUrl || '');
                        setPmInstructions(m.instructions || '');
                      }}
                    >
                      <Pencil size={11} /> Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => {
                        if (!confirm(`¿Eliminar medio de pago "${m.name}"?`)) return;
                        void api.billingDeletePaymentMethod(m.id).then(() => loadProData(month));
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateMethod} className="card stack">
            <div className="flex-between">
              <h4>{editingPmId ? 'Editar Medio de Pago' : 'Agregar Nuevo Medio de Pago'}</h4>
              {editingPmId && (
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => {
                    setEditingPmId(null);
                    setPmName('');
                    setPmHolder('');
                    setPmNumber('');
                    setPmUrl('');
                    setPmInstructions('');
                  }}
                >
                  <X size={12} /> Cancelar
                </button>
              )}
            </div>
            <div className="form-grid">
              <div>
                <label className="field-label">Nombre visible</label>
                <input required value={pmName} onChange={(e) => setPmName(e.target.value)} placeholder="Ej: Daviplata" />
              </div>
              <div>
                <label className="field-label">Tipo</label>
                <select value={pmType} onChange={(e) => setPmType(e.target.value as PaymentMethodType)}>
                  {Object.entries(PAYMENT_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Titular</label>
                <input value={pmHolder} onChange={(e) => setPmHolder(e.target.value)} placeholder="Nombre / Empresa" />
              </div>
              <div>
                <label className="field-label">Número de cuenta / Celular</label>
                <input value={pmNumber} onChange={(e) => setPmNumber(e.target.value)} placeholder="300 123 4567" />
              </div>
              <div>
                <label className="field-label">Link de pago (opcional PSE / Wompi)</label>
                <input value={pmUrl} onChange={(e) => setPmUrl(e.target.value)} placeholder="https://checkout.wompi.co/..." />
              </div>
              <div>
                <label className="field-label">Instrucciones</label>
                <input value={pmInstructions} onChange={(e) => setPmInstructions(e.target.value)} placeholder="Envía comprobante con tu placa" />
              </div>
            </div>
            <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary btn-sm">
                {editingPmId ? <Save size={14} /> : <Plus size={14} />}
                {editingPmId ? ' Guardar cambios' : ' Guardar medio de pago'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: INGRESOS Y GASTOS */}
      {tab === 'finance' && (
        <div className="stack" style={{ gap: 14 }}>
          {summary && (
            <div className="card flex-between">
              <div className="flex-row" style={{ gap: 18 }}>
                <span>
                  <TrendingUp size={15} color="var(--success)" /> Recaudo {month}:{' '}
                  <strong style={{ color: 'var(--success)' }}>{fmtMoney(summary.revenue, currency)}</strong>
                </span>
                <span>
                  <TrendingDown size={15} color="var(--danger)" /> Gastos {month}:{' '}
                  <strong style={{ color: 'var(--danger)' }}>{fmtMoney(summary.expenses, currency)}</strong>
                </span>
              </div>
              <span className={`badge ${summary.netProfit >= 0 ? 'badge-green' : 'badge-red'}`}>
                Utilidad neta: {fmtMoney(summary.netProfit, currency)}
              </span>
            </div>
          )}

          <div className="finance-split-grid">
            {/* Columna Ingresos / Recaudo */}
            <div className="card stack">
              <h3>Recaudo Mensual (Pagos Recibidos)</h3>
              <form onSubmit={handleRecordPayment} className="stack" style={{ gap: 8 }}>
                <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div>
                    <label className="field-label">Dispositivo</label>
                    <SearchableSelect
                      options={payDeviceOptions}
                      value={payDeviceId}
                      onChange={setPayDeviceId}
                      emptyOptionLabel="Ingreso general (sin vehículo)"
                      placeholder="Ingreso general (sin vehículo)"
                      searchPlaceholder="Buscar vehículo, placa o cliente..."
                      pageSize={dropdownPageSize}
                      ariaLabel="Dispositivo para registrar pago"
                    />
                  </div>
                  <div>
                    <label className="field-label">Medio de pago</label>
                    <select value={payMethodId} onChange={(e) => setPayMethodId(e.target.value)}>
                      {methods.map((m) => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Monto ({currency})</label>
                    <input type="number" required min={1} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Extender días</label>
                    <input type="number" min={0} value={payExtendDays} onChange={(e) => setPayExtendDays(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Referencia / Comprobante</label>
                    <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="NEQ-8451" />
                  </div>
                  <div>
                    <label className="field-label">Notas</label>
                    <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="Pago mensualidad" />
                  </div>
                </div>
                <label className="history-check-row" style={{ fontSize: '0.8rem' }}>
                  <input type="checkbox" checked={payUnlock} onChange={(e) => setPayUnlock(e.target.checked)} />
                  <span>Desbloquear motor automáticamente si estaba cortado</span>
                </label>
                <button type="submit" className="btn btn-success btn-sm">
                  <Plus size={14} /> Registrar pago
                </button>
              </form>

              <div className="admin-filter-bar" style={{ marginBottom: 4 }}>
                <div className="admin-filter-search">
                  <Search size={14} />
                  <input
                    placeholder="Buscar pago, placa, cliente o ref..."
                    value={paySearch}
                    onChange={(e) => setPaySearch(e.target.value)}
                  />
                </div>
                <select
                  className="admin-filter-select"
                  value={payMethodFilter}
                  onChange={(e) => setPayMethodFilter(e.target.value)}
                  aria-label="Filtrar pagos por medio"
                >
                  <option value="">Todos los medios</option>
                  {methods.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <span className="admin-filter-count" style={{ color: 'var(--success)' }}>
                  {fmtMoney(filteredPaymentsTotal, currency)}
                </span>
                {(paySearch || payMethodFilter) && (
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => {
                      setPaySearch('');
                      setPayMethodFilter('');
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Vehículo / Cliente</th>
                      <th>Medio</th>
                      <th>Monto</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPayments.length === 0 ? (
                      <tr><td colSpan={5} className="text-muted">Sin pagos que coincidan en {month}.</td></tr>
                    ) : (
                      paginatedPayments.map((p) => (
                        <tr key={p.id}>
                          <td style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>
                            {new Date(p.paidAt).toLocaleDateString('es-CO')}
                          </td>
                          <td style={{ fontSize: '0.8rem' }}>
                            <strong>{p.deviceName || 'Ingreso general'}</strong>
                            <div className="text-muted" style={{ fontSize: '0.71rem' }}>
                              {p.clientName || ''} {p.reference ? `· Ref: ${p.reference}` : ''}
                            </div>
                          </td>
                          <td style={{ fontSize: '0.78rem' }}>{p.paymentMethodName || '-'}</td>
                          <td><strong style={{ color: 'var(--success)' }}>{fmtMoney(p.amount, p.currency)}</strong></td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => void api.billingDeletePayment(p.id).then(() => loadProData(month))}
                            >
                              <Trash2 size={12} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                compact
                totalItems={filteredPayments.length}
                page={payPage}
                pageSize={payPageSize}
                onPageChange={setPayPage}
                onPageSizeChange={setPayPageSize}
                itemLabel="pagos"
              />
            </div>

            {/* Columna Gastos Operativos */}
            <div className="card stack">
              <h3>Gastos Operativos</h3>
              <form onSubmit={handleAddExpense} className="stack" style={{ gap: 8 }}>
                <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div>
                    <label className="field-label">Categoría</label>
                    <select value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                      {EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Fecha</label>
                    <input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} />
                  </div>
                  <div>
                    <label className="field-label">Descripción</label>
                    <input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Ej: Renovación VPS Contabo" />
                  </div>
                  <div>
                    <label className="field-label">Monto ({currency})</label>
                    <input type="number" required min={1} value={expAmount} onChange={(e) => setExpAmount(e.target.value)} />
                  </div>
                </div>
                <input value={expNotes} onChange={(e) => setExpNotes(e.target.value)} placeholder="Notas adicionales (opcional)" />
                <div className="flex-row" style={{ gap: 8 }}>
                  <button type="submit" className="btn btn-danger btn-sm" style={{ flex: 1 }}>
                    {editingExpId ? <Save size={14} /> : <Plus size={14} />}
                    {editingExpId ? ' Guardar gasto' : ' Registrar gasto'}
                  </button>
                  {editingExpId && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        setEditingExpId(null);
                        setExpDesc('');
                        setExpAmount('');
                        setExpNotes('');
                      }}
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>

              <div className="admin-filter-bar" style={{ marginBottom: 4 }}>
                <div className="admin-filter-search">
                  <Search size={14} />
                  <input
                    placeholder="Buscar concepto o nota..."
                    value={expSearch}
                    onChange={(e) => setExpSearch(e.target.value)}
                  />
                </div>
                <select
                  className="admin-filter-select"
                  value={expCatFilter}
                  onChange={(e) => setExpCatFilter(e.target.value)}
                  aria-label="Filtrar gastos por categoría"
                >
                  <option value="">Todas las categorías</option>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <span className="admin-filter-count" style={{ color: 'var(--danger)' }}>
                  {fmtMoney(filteredExpensesTotal, currency)}
                </span>
                {(expSearch || expCatFilter) && (
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => {
                      setExpSearch('');
                      setExpCatFilter('');
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Concepto</th>
                      <th>Categoría</th>
                      <th>Monto</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.length === 0 ? (
                      <tr><td colSpan={5} className="text-muted">Sin gastos que coincidan en {month}.</td></tr>
                    ) : (
                      paginatedExpenses.map((e) => (
                        <tr key={e.id}>
                          <td style={{ fontSize: '0.76rem', whiteSpace: 'nowrap' }}>{e.expenseDate}</td>
                          <td style={{ fontSize: '0.8rem' }}>{e.description}</td>
                          <td><span className="badge badge-amber">{e.category}</span></td>
                          <td><strong style={{ color: 'var(--danger)' }}>{fmtMoney(e.amount, e.currency)}</strong></td>
                          <td>
                            <div className="flex-row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                              <button
                                type="button"
                                className="btn btn-outline btn-xs"
                                onClick={() => {
                                  setEditingExpId(e.id);
                                  setExpCategory(e.category);
                                  setExpDesc(e.description);
                                  setExpAmount(String(e.amount));
                                  setExpDate(e.expenseDate);
                                  setExpNotes(e.notes || '');
                                }}
                                title="Editar gasto"
                              >
                                <Pencil size={11} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-xs"
                                onClick={() => void api.billingDeleteExpense(e.id).then(() => loadProData(month))}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                compact
                totalItems={filteredExpenses.length}
                page={expPage}
                pageSize={expPageSize}
                onPageChange={setExpPage}
                onPageSizeChange={setExpPageSize}
                itemLabel="gastos"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: WEBHOOKS & n8n */}
      {tab === 'webhooks' && (
        <div className="stack" style={{ gap: 14 }}>
          <form onSubmit={handleCreateWebhook} className="card stack">
            <div className="flex-between">
              <h4>
                {editingWhId
                  ? 'Editar Webhook Saliente n8n'
                  : 'Programar Webhook Saliente para n8n / WhatsApp API'}
              </h4>
              {editingWhId && (
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => {
                    setEditingWhId(null);
                    setWhName('n8n WhatsApp Cobranza');
                    setWhUrl('');
                    setWhSecret('');
                    setWhDaysBefore('3');
                  }}
                >
                  <X size={12} /> Cancelar
                </button>
              )}
            </div>
            <div className="form-grid">
              <div>
                <label className="field-label">Nombre</label>
                <input required value={whName} onChange={(e) => setWhName(e.target.value)} />
              </div>
              <div>
                <label className="field-label">URL de destino (Webhook node de n8n)</label>
                <input
                  required
                  type="url"
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                  placeholder="https://tu-n8n.com/webhook/mototrack"
                />
              </div>
              <div>
                <label className="field-label">Secreto HMAC-SHA256 (opcional)</label>
                <input
                  value={whSecret}
                  onChange={(e) => setWhSecret(e.target.value)}
                  placeholder="Firma header X-MotoTrack-Signature"
                />
              </div>
              <div>
                <label className="field-label">Avisar días antes del corte</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={whDaysBefore}
                  onChange={(e) => setWhDaysBefore(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="field-label">Eventos que disparan este webhook</label>
              <div className="device-check-grid">
                {ALL_WEBHOOK_EVENTS.map((ev) => {
                  const checked = whEvents.includes(ev.key);
                  return (
                    <label key={ev.key} className={`device-check-pill ${checked ? 'active' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setWhEvents((prev) =>
                            prev.includes(ev.key) ? prev.filter((k) => k !== ev.key) : [...prev, ev.key]
                          )
                        }
                      />
                      <span>{ev.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary btn-sm">
                {editingWhId ? <Save size={14} /> : <Plus size={14} />}
                {editingWhId ? ' Guardar cambios' : ' Guardar webhook'}
              </button>
            </div>
          </form>

          {/* Lista de webhooks configurados */}
          <div className="stack" style={{ gap: 8 }}>
            {webhooks.map((w) => (
              <div key={w.id} className="webhook-card">
                <div className="flex-between">
                  <div>
                    <strong>{w.name}</strong>
                    <div className="text-muted" style={{ fontSize: '0.78rem', wordBreak: 'break-all' }}>
                      {w.url}
                    </div>
                  </div>
                  <div className="flex-row" style={{ gap: 6 }}>
                    <span className={`badge ${w.enabled ? 'badge-green' : 'badge-red'}`}>
                      {w.enabled ? 'ACTIVO' : 'PAUSADO'}
                    </span>
                    {w.hasSecret && <span className="badge badge-blue">HMAC</span>}
                    <button
                      type="button"
                      className="btn btn-primary btn-xs"
                      disabled={testingWhId === w.id}
                      onClick={() => void handleTestWebhook(w.id)}
                    >
                      <Send size={12} /> {testingWhId === w.id ? 'Enviando...' : 'Probar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => {
                        setEditingWhId(w.id);
                        setWhName(w.name);
                        setWhUrl(w.url);
                        setWhSecret('');
                        setWhEvents(w.events);
                        setWhDaysBefore(String(w.autoRemindDaysBefore));
                      }}
                    >
                      <Pencil size={12} /> Editar
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() =>
                        void api.billingUpdateWebhook(w.id, { enabled: !w.enabled }).then(() => loadProData(month))
                      }
                    >
                      {w.enabled ? 'Pausar' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => void api.billingDeleteWebhook(w.id).then(() => loadProData(month))}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                <div className="flex-row" style={{ gap: 5, marginTop: 6 }}>
                  {w.events.map((ev) => (
                    <span key={ev} className="badge badge-company">{ev}</span>
                  ))}
                  <small className="text-muted">· Auto-aviso {w.autoRemindDaysBefore}d antes</small>
                </div>
              </div>
            ))}
          </div>

          {/* Documentación rápida n8n integrada */}
          <div className="card stack">
            <h4>Guía Rápida para Conectar con n8n</h4>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Cada evento se envía por <code>POST</code> con encabezados{' '}
              <code>X-MotoTrack-Event</code>, <code>X-MotoTrack-Delivery-Id</code>,{' '}
              <code>X-MotoTrack-Timestamp</code> y <code>X-MotoTrack-Signature</code>{' '}
              (<code>sha256=&lt;hmac&gt;</code> si configuraste secreto).
            </p>
            <div className="finance-split-grid">
              <div>
                <div className="flex-between mb-8">
                  <strong style={{ fontSize: '0.8rem' }}>Ejemplo Payload Saliente (trackergpsX → n8n)</strong>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => copyText(n8nSamplePayload, 'JSON saliente')}
                  >
                    <Copy size={11} /> Copiar
                  </button>
                </div>
                <pre className="webhook-code-box">{n8nSamplePayload}</pre>
              </div>
              <div>
                <div className="flex-between mb-8">
                  <strong style={{ fontSize: '0.8rem' }}>
                    Pago Entrante (n8n → <code>POST {originUrl}/api/v1/webhooks/n8n/payment</code>)
                  </strong>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => copyText(n8nInboundSample, 'JSON entrante')}
                  >
                    <Copy size={11} /> Copiar
                  </button>
                </div>
                <pre className="webhook-code-box">{n8nInboundSample}</pre>
                <p className="text-muted mt-8" style={{ fontSize: '0.75rem' }}>
                  Header requerido: <code>X-Webhook-Secret: &lt;N8N_WEBHOOK_SECRET&gt;</code>. Consulta el flujo completo en <code>.md/07-GUIA-FACTURACION-Y-N8N.md</code>.
                </p>
              </div>
            </div>
          </div>

          {/* Log de entregas */}
          <div className="card table-wrap">
            <h4 className="mb-8">
              Historial de Entregas Webhook ({filteredDeliveries.length}/{deliveries.length})
            </h4>
            <div className="admin-filter-bar">
              <select
                className="admin-filter-select"
                value={dlEventFilter}
                onChange={(e) => setDlEventFilter(e.target.value)}
                aria-label="Filtrar entregas por evento"
              >
                <option value="">Todos los eventos</option>
                {deliveryEventOptions.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
              <select
                className="admin-filter-select"
                value={dlStatusFilter}
                onChange={(e) => setDlStatusFilter(e.target.value as 'all' | 'ok' | 'fail')}
                aria-label="Filtrar entregas por resultado"
              >
                <option value="all">Todos los resultados</option>
                <option value="ok">Exitosos (2xx)</option>
                <option value="fail">Con error</option>
              </select>
              <span className="admin-filter-count">
                {filteredDeliveries.length} / {deliveries.length}
              </span>
              {(dlEventFilter || dlStatusFilter !== 'all') && (
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => {
                    setDlEventFilter('');
                    setDlStatusFilter('all');
                  }}
                >
                  <X size={12} /> Limpiar
                </button>
              )}
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Evento</th>
                  <th>HTTP</th>
                  <th>Latencia</th>
                  <th>Detalle / Error</th>
                </tr>
              </thead>
              <tbody>
                {filteredDeliveries.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted">
                      {deliveries.length === 0
                        ? 'Aún no se han enviado webhooks.'
                        : 'Ninguna entrega coincide con el filtro.'}
                    </td>
                  </tr>
                ) : (
                  paginatedDeliveries.map((dl) => (
                    <tr key={dl.id}>
                      <td style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                        {new Date(dl.createdAt).toLocaleString('es-CO')}
                      </td>
                      <td><span className="badge badge-blue">{dl.event}</span></td>
                      <td>
                        <span className={`badge ${dl.success ? 'badge-green' : 'badge-red'}`}>
                          {dl.statusCode ?? 'ERR'}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.78rem' }}>{dl.durationMs} ms</td>
                      <td style={{ fontSize: '0.76rem' }}>
                        {dl.errorMessage || dl.responseSnippet || 'OK'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <PaginationBar
              totalItems={filteredDeliveries.length}
              page={dlPage}
              pageSize={dlPageSize}
              onPageChange={setDlPage}
              onPageSizeChange={setDlPageSize}
              itemLabel="entregas"
            />
          </div>
        </div>
      )}

      {/* TAB 6: FLOTA, EMPRESAS Y AUDITORÍA (Panel Admin clásico embebido) */}
      {tab === 'fleet' && <div>{children}</div>}
    </div>
  );
};
