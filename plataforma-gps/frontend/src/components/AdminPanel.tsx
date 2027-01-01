import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  Calendar,
  ClipboardList,
  Copy,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../api';
import { AdminDashboard, AuditLog, Company, Device, User } from '../types';
import { renderVehicleIconSvg } from '../vehicleIcons';
import { AdminGuidePanel } from './AdminGuidePanel';
import { AdminProBillingPanel } from './AdminProBillingPanel';
import { PaginationBar } from './PaginationBar';
import { SearchableSelect } from './SearchableSelect';

const PRO_MODE_KEY = 'mototrack_admin_pro_mode';

interface Props {
  devices: Device[];
  defaultPageSize?: number;
  dropdownPageSize?: number;
  onRefreshAll: () => void;
  onOpenInstallManual?: () => void;
  onFeedback: (msg: string, severity?: 'info' | 'warning' | 'critical') => void;
  onProModeChange?: (pro: boolean) => void;
}

export const AdminPanel: React.FC<Props> = ({
  devices,
  defaultPageSize = 10,
  dropdownPageSize = 10,
  onRefreshAll,
  onOpenInstallManual,
  onFeedback,
  onProModeChange,
}) => {
  const [proMode, setProMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(PRO_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [showAdminGuide, setShowAdminGuide] = useState(false);
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Formulario nueva empresa
  const [compName, setCompName] = useState('');
  const [compTaxId, setCompTaxId] = useState('');
  const [compMaxVehicles, setCompMaxVehicles] = useState('10');
  const [compEmail, setCompEmail] = useState('');
  const [compPhone, setCompPhone] = useState('');

  // Formulario nuevo usuario
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<'client' | 'admin'>('client');
  const [newCompanyId, setNewCompanyId] = useState<string>('');
  const [syncingTraccar, setSyncingTraccar] = useState(false);

  // Filtros — Empresas
  const [compSearch, setCompSearch] = useState('');
  const [compQuotaFilter, setCompQuotaFilter] = useState<'all' | 'available' | 'full'>('all');

  // Filtros — Clientes y Usuarios
  const [userSearch, setUserSearch] = useState('');
  const [userCompanyFilter, setUserCompanyFilter] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'client' | 'admin'>('all');
  const [userActiveFilter, setUserActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Filtros — Dispositivos y Suscripciones
  const [devSearch, setDevSearch] = useState('');
  const [devCompanyFilter, setDevCompanyFilter] = useState('');
  const [devOwnerFilter, setDevOwnerFilter] = useState('');
  const [devLockFilter, setDevLockFilter] = useState<'all' | 'active' | 'locked'>('all');
  const [devSubFilter, setDevSubFilter] = useState<'all' | 'ok' | 'expiring' | 'expired' | 'unlimited'>('all');

  // Filtros — Auditoría
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  // Paginación independiente por sección
  const [compPage, setCompPage] = useState(1);
  const [compPageSize, setCompPageSize] = useState(defaultPageSize);
  const [userPage, setUserPage] = useState(1);
  const [userPageSize, setUserPageSize] = useState(defaultPageSize);
  const [devPage, setDevPage] = useState(1);
  const [devPageSize, setDevPageSize] = useState(defaultPageSize);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(defaultPageSize);

  useEffect(() => {
    setCompPageSize(defaultPageSize);
    setUserPageSize(defaultPageSize);
    setDevPageSize(defaultPageSize);
    setAuditPageSize(defaultPageSize);
  }, [defaultPageSize]);

  // Edición completa — Empresa
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [ecName, setEcName] = useState('');
  const [ecTaxId, setEcTaxId] = useState('');
  const [ecMaxVehicles, setEcMaxVehicles] = useState('10');
  const [ecEmail, setEcEmail] = useState('');
  const [ecPhone, setEcPhone] = useState('');
  const [ecActive, setEcActive] = useState(true);

  // Edición completa — Usuario / Cliente (incl. cambio de contraseña)
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [euName, setEuName] = useState('');
  const [euEmail, setEuEmail] = useState('');
  const [euPhone, setEuPhone] = useState('');
  const [euRole, setEuRole] = useState<'client' | 'admin'>('client');
  const [euCompanyId, setEuCompanyId] = useState('');
  const [euTimezone, setEuTimezone] = useState('America/Bogota');
  const [euActive, setEuActive] = useState(true);
  const [euPassword, setEuPassword] = useState('');
  const [euShowPassword, setEuShowPassword] = useState(false);

  // Edición completa — Dispositivo / Vehículo
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [edName, setEdName] = useState('');
  const [edUniqueId, setEdUniqueId] = useState('');
  const [edPlate, setEdPlate] = useState('');
  const [edBrand, setEdBrand] = useState('');
  const [edModel, setEdModel] = useState('');
  const [edSpeedLimit, setEdSpeedLimit] = useState('80');
  const [edTraccarId, setEdTraccarId] = useState('');
  const [edPlanName, setEdPlanName] = useState('');
  const [edExpiresAt, setEdExpiresAt] = useState('');

  const filteredCompanies = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    return companies.filter((c) => {
      const isFull = (c.vehicleCount ?? 0) >= c.maxVehicles;
      if (compQuotaFilter === 'full' && !isFull) return false;
      if (compQuotaFilter === 'available' && isFull) return false;
      if (!q) return true;
      return [c.name, c.taxId, c.contactEmail, c.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [companies, compSearch, compQuotaFilter]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (userActiveFilter === 'active' && !u.active) return false;
      if (userActiveFilter === 'inactive' && u.active) return false;
      if (userCompanyFilter === 'none' && u.companyId !== null) return false;
      if (userCompanyFilter && userCompanyFilter !== 'none' && String(u.companyId ?? '') !== userCompanyFilter) return false;
      if (!q) return true;
      return [u.name, u.email, u.phone, u.companyName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [users, userSearch, userCompanyFilter, userRoleFilter, userActiveFilter]);

  const filteredDevices = useMemo(() => {
    const q = devSearch.trim().toLowerCase();
    return devices.filter((d) => {
      if (devLockFilter === 'locked' && !d.engineLocked) return false;
      if (devLockFilter === 'active' && d.engineLocked) return false;
      if (devCompanyFilter === 'none' && d.companyId !== null) return false;
      if (devCompanyFilter && devCompanyFilter !== 'none' && String(d.companyId ?? '') !== devCompanyFilter) return false;
      if (devOwnerFilter && String(d.ownerId) !== devOwnerFilter) return false;
      if (devSubFilter !== 'all') {
        const daysLeft = d.expiresAt
          ? Math.ceil((Date.parse(d.expiresAt) - Date.now()) / 86_400_000)
          : null;
        if (devSubFilter === 'expired' && !d.isExpired) return false;
        if (devSubFilter === 'unlimited' && d.expiresAt) return false;
        if (devSubFilter === 'expiring' && (daysLeft === null || daysLeft < 0 || daysLeft > 7)) return false;
        if (devSubFilter === 'ok' && (d.isExpired || (daysLeft !== null && daysLeft <= 7) || !d.expiresAt)) return false;
      }
      if (!q) return true;
      return [d.name, d.plate, d.uniqueId, d.ownerName, d.companyName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [devices, devSearch, devCompanyFilter, devOwnerFilter, devLockFilter, devSubFilter]);

  const auditActionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const log of auditLogs) {
      if (log.action) set.add(log.action);
    }
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditActionFilter && log.action !== auditActionFilter) return false;
      if (!q) return true;
      return [log.userName, log.action, log.detail, log.ipAddress]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [auditLogs, auditSearch, auditActionFilter]);

  useEffect(() => {
    setCompPage(1);
  }, [compSearch, compQuotaFilter, compPageSize]);

  useEffect(() => {
    setUserPage(1);
  }, [userSearch, userCompanyFilter, userRoleFilter, userActiveFilter, userPageSize]);

  useEffect(() => {
    setDevPage(1);
  }, [devSearch, devCompanyFilter, devOwnerFilter, devLockFilter, devSubFilter, devPageSize]);

  useEffect(() => {
    setAuditPage(1);
  }, [auditSearch, auditActionFilter, auditPageSize]);

  const paginatedCompanies = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredCompanies.length / compPageSize));
    const safePage = Math.max(1, Math.min(compPage, totalPages));
    return filteredCompanies.slice((safePage - 1) * compPageSize, safePage * compPageSize);
  }, [filteredCompanies, compPage, compPageSize]);

  const paginatedUsers = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredUsers.length / userPageSize));
    const safePage = Math.max(1, Math.min(userPage, totalPages));
    return filteredUsers.slice((safePage - 1) * userPageSize, safePage * userPageSize);
  }, [filteredUsers, userPage, userPageSize]);

  const paginatedDevices = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredDevices.length / devPageSize));
    const safePage = Math.max(1, Math.min(devPage, totalPages));
    return filteredDevices.slice((safePage - 1) * devPageSize, safePage * devPageSize);
  }, [filteredDevices, devPage, devPageSize]);

  const paginatedAuditLogs = useMemo(() => {
    const totalPages = Math.max(1, Math.ceil(filteredAuditLogs.length / auditPageSize));
    const safePage = Math.max(1, Math.min(auditPage, totalPages));
    return filteredAuditLogs.slice((safePage - 1) * auditPageSize, safePage * auditPageSize);
  }, [filteredAuditLogs, auditPage, auditPageSize]);

  const companyOptions = useMemo(
    () =>
      companies.map((c) => ({
        value: String(c.id),
        label: c.name,
        sublabel: `${c.vehicleCount ?? 0}/${c.maxVehicles} cupos${c.taxId ? ` · NIT ${c.taxId}` : ''}`,
        searchText: `${c.taxId ?? ''} ${c.contactEmail ?? ''} ${c.phone ?? ''}`,
      })),
    [companies]
  );

  const companyFilterOptions = useMemo(
    () => [
      { value: 'none', label: 'Sin empresa', sublabel: 'Clientes / vehículos particulares' },
      ...companyOptions,
    ],
    [companyOptions]
  );

  const userOptions = useMemo(
    () =>
      users.map((u) => ({
        value: String(u.id),
        label: u.name,
        sublabel: `${u.companyName || 'Sin empresa'}${u.email ? ` · ${u.email}` : ''}`,
        searchText: `${u.email ?? ''} ${u.phone ?? ''} ${u.companyName ?? ''}`,
      })),
    [users]
  );

  const loadData = async () => {
    try {
      const [d, c, u, logs] = await Promise.all([
        api.adminDashboard(),
        api.adminCompanies(),
        api.adminUsers(),
        api.adminAuditLogs(30).catch(() => []),
      ]);
      setDashboard(d);
      setCompanies(c);
      setUsers(u);
      setAuditLogs(logs);
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleEditSubscription = async (d: Device) => {
    const planName = prompt('Nombre del plan (ej: Plan Pro Mensual):', d.planName || 'Plan Pro Mensual');
    if (planName === null) return;
    const currentDate = d.expiresAt ? d.expiresAt.slice(0, 10) : '';
    const rawDate = prompt(
      'Fecha de vencimiento (YYYY-MM-DD, vacío = sin vencimiento):',
      currentDate
    );
    if (rawDate === null) return;
    const trimmed = rawDate.trim();
    const expiresAt = trimmed ? `${trimmed}T23:59:59.000Z` : null;
    try {
      await api.adminUpdateSubscription(d.id, {
        planName: planName.trim() || null,
        expiresAt,
      });
      await loadData();
      onRefreshAll();
      onFeedback(`Suscripción actualizada para ${d.name}`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  useEffect(() => {
    void loadData();
  }, [devices.length]);

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxVehicles = Math.max(1, Number(compMaxVehicles) || 1);
    try {
      await api.adminCreateCompany({
        name: compName.trim(),
        taxId: compTaxId.trim() || undefined,
        maxVehicles,
        contactEmail: compEmail.trim() || undefined,
        phone: compPhone.trim() || undefined,
      });
      setCompName('');
      setCompTaxId('');
      setCompMaxVehicles('10');
      setCompEmail('');
      setCompPhone('');
      await loadData();
      onRefreshAll();
      onFeedback('Empresa creada correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const openEditCompany = (c: Company) => {
    setEditingCompany(c);
    setEcName(c.name);
    setEcTaxId(c.taxId || '');
    setEcMaxVehicles(String(c.maxVehicles));
    setEcEmail(c.contactEmail || '');
    setEcPhone(c.phone || '');
    setEcActive(c.active);
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompany) return;
    const maxVehicles = Math.max(1, Number(ecMaxVehicles) || 1);
    try {
      await api.adminUpdateCompany(editingCompany.id, {
        name: ecName.trim(),
        taxId: ecTaxId.trim() || null,
        maxVehicles,
        contactEmail: ecEmail.trim() || null,
        phone: ecPhone.trim() || null,
        active: ecActive,
      });
      setEditingCompany(null);
      await loadData();
      onRefreshAll();
      onFeedback(`Empresa "${ecName.trim()}" actualizada`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const openEditUser = (u: User, focusPassword = false) => {
    setEditingUser(u);
    setEuName(u.name);
    setEuEmail(u.email);
    setEuPhone(u.phone || '');
    setEuRole(u.role);
    setEuCompanyId(u.companyId ? String(u.companyId) : '');
    setEuTimezone(u.timezone || 'America/Bogota');
    setEuActive(u.active);
    setEuPassword('');
    setEuShowPassword(focusPassword);
  };

  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
    let out = '';
    for (let i = 0; i < 10; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    setEuPassword(out);
    setEuShowPassword(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (euPassword.trim() && euPassword.trim().length < 6) {
      onFeedback('La nueva contraseña debe tener al menos 6 caracteres', 'warning');
      return;
    }
    try {
      const payload: Partial<User> & { password?: string } = {
        name: euName.trim(),
        email: euEmail.trim(),
        phone: euPhone.trim() || null,
        role: euRole,
        companyId: euCompanyId ? Number(euCompanyId) : null,
        timezone: euTimezone.trim() || 'America/Bogota',
        active: euActive,
      };
      if (euPassword.trim()) {
        payload.password = euPassword.trim();
      }
      await api.adminUpdateUser(editingUser.id, payload);
      const pwChanged = Boolean(euPassword.trim());
      setEditingUser(null);
      setEuPassword('');
      await loadData();
      onRefreshAll();
      onFeedback(
        pwChanged
          ? `Usuario "${euName.trim()}" y contraseña actualizados`
          : `Usuario "${euName.trim()}" actualizado`,
        'info'
      );
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const openEditDevice = (d: Device) => {
    setEditingDevice(d);
    setEdName(d.name);
    setEdUniqueId(d.uniqueId);
    setEdPlate(d.plate || '');
    setEdBrand(d.brand || '');
    setEdModel(d.model || '');
    setEdSpeedLimit(String(d.speedLimitKmh));
    setEdTraccarId(d.traccarDeviceId ? String(d.traccarDeviceId) : '');
    setEdPlanName(d.planName || '');
    setEdExpiresAt(d.expiresAt ? d.expiresAt.slice(0, 10) : '');
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice) return;
    try {
      await api.updateDevice(editingDevice.id, {
        name: edName.trim(),
        uniqueId: edUniqueId.trim(),
        plate: edPlate.trim() || null,
        brand: edBrand.trim() || null,
        model: edModel.trim() || null,
        speedLimitKmh: Number(edSpeedLimit) || 80,
        traccarDeviceId: edTraccarId.trim() ? Number(edTraccarId) : null,
        planName: edPlanName.trim() || null,
        expiresAt: edExpiresAt ? `${edExpiresAt}T23:59:59.000Z` : null,
      });
      setEditingDevice(null);
      await loadData();
      onRefreshAll();
      onFeedback(`Dispositivo "${edName.trim()}" actualizado`, 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleDeleteCompany = async (c: Company) => {
    if (!confirm(`¿Eliminar la empresa "${c.name}"? Los usuarios y motos quedarán desvinculados.`)) {
      return;
    }
    try {
      await api.adminDeleteCompany(c.id);
      await loadData();
      onRefreshAll();
      onFeedback('Empresa eliminada', 'warning');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.adminCreateUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        phone: newPhone.trim() || undefined,
        companyId: newCompanyId ? Number(newCompanyId) : null,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewPhone('');
      setNewCompanyId('');
      await loadData();
      onFeedback('Usuario creado correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleToggleActive = async (u: User) => {
    try {
      await api.adminUpdateUser(u.id, { active: !u.active });
      await loadData();
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleDeleteUser = async (u: User) => {
    if (!confirm(`¿Eliminar al usuario "${u.name}" y sus motos vinculadas?`)) return;
    try {
      await api.adminDeleteUser(u.id);
      await loadData();
      onRefreshAll();
      onFeedback('Usuario eliminado', 'warning');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleAssign = async (deviceId: number, ownerId: number, companyId?: number | null) => {
    try {
      await api.adminAssignDevice(deviceId, ownerId, companyId);
      onRefreshAll();
      await loadData();
      onFeedback('Asignación actualizada correctamente', 'info');
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    }
  };

  const handleSyncTraccar = async () => {
    setSyncingTraccar(true);
    try {
      const res = await api.adminSyncTraccar();
      if (res.skipped) {
        onFeedback(`Sincronización omitida: ${res.reason || 'modo simulador'}`, 'warning');
      } else {
        onFeedback(
          `Traccar sincronizado: ${res.traccarDevices} equipos revisados, ${res.linked} vinculados por IMEI y ${res.positionsIngested} posiciones nuevas.`,
          'info'
        );
        onRefreshAll();
        await loadData();
      }
    } catch (err) {
      onFeedback((err as Error).message, 'critical');
    } finally {
      setSyncingTraccar(false);
    }
  };

  const toggleProMode = () => {
    setProMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(PRO_MODE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      onProModeChange?.(next);
      return next;
    });
  };

  const standardAdminContent = (
    <>
      {dashboard && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <small>Empresas activas</small>
            <strong style={{ color: '#c084fc' }}>{dashboard.totalCompanies}</strong>
          </div>
          <div className="kpi-card">
            <small>Clientes registrados</small>
            <strong>{dashboard.totalClients}</strong>
          </div>
          <div className="kpi-card">
            <small>Total de motos / GPS</small>
            <strong>{dashboard.totalDevices}</strong>
          </div>
          <div className="kpi-card">
            <small>En línea</small>
            <strong style={{ color: 'var(--success)' }}>{dashboard.onlineDevices}</strong>
          </div>
          <div className="kpi-card">
            <small>Motor bloqueado</small>
            <strong style={{ color: 'var(--danger)' }}>{dashboard.lockedDevices}</strong>
          </div>
          <div className="kpi-card">
            <small>Alarmas sin leer</small>
            <strong style={{ color: 'var(--warning)' }}>{dashboard.unreadNotifications}</strong>
          </div>
          <div className="kpi-card">
            <small>Suscrip. vencidas</small>
            <strong style={{ color: (dashboard.expiredDevices || 0) > 0 ? 'var(--danger)' : 'var(--success)' }}>
              {dashboard.expiredDevices || 0}
            </strong>
          </div>
        </div>
      )}

      {/* Empresas y cupos de flota */}
      <div className="card mb-12">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <Building2 size={18} color="#c084fc" />
            <h3>Empresas y Cupos de Vehículos ({filteredCompanies.length}/{companies.length})</h3>
          </div>
          <span className="text-muted">Cada empresa controla el máximo de vehículos permitidos</span>
        </div>

        <div className="admin-filter-bar">
          <div className="admin-filter-search">
            <Search size={14} />
            <input
              placeholder="Buscar empresa, NIT, correo o teléfono..."
              value={compSearch}
              onChange={(e) => setCompSearch(e.target.value)}
            />
          </div>
          <select
            className="admin-filter-select"
            value={compQuotaFilter}
            onChange={(e) => setCompQuotaFilter(e.target.value as 'all' | 'available' | 'full')}
            aria-label="Filtrar empresas por cupo"
          >
            <option value="all">Todos los cupos</option>
            <option value="available">Con cupo disponible</option>
            <option value="full">Cupo lleno</option>
          </select>
          <span className="admin-filter-count">
            {filteredCompanies.length} / {companies.length}
          </span>
          {(compSearch || compQuotaFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => {
                setCompSearch('');
                setCompQuotaFilter('all');
              }}
            >
              <X size={12} /> Limpiar
            </button>
          )}
        </div>

        <div className="company-grid mb-12">
          {filteredCompanies.length === 0 ? (
            <p className="text-muted">
              {companies.length === 0
                ? 'Aún no hay empresas registradas.'
                : 'Ninguna empresa coincide con el filtro.'}
            </p>
          ) : (
            paginatedCompanies.map((c) => {
              const used = c.vehicleCount ?? 0;
              const pct = Math.min(100, Math.round((used / Math.max(1, c.maxVehicles)) * 100));
              const isFull = used >= c.maxVehicles;
              return (
                <div key={c.id} className="company-card">
                  <div className="flex-between">
                    <div>
                      <strong>{c.name}</strong>
                      <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                        {c.taxId ? `NIT/ID: ${c.taxId}` : 'Sin NIT registrado'}
                      </div>
                    </div>
                    <span className={`badge ${isFull ? 'badge-red' : 'badge-company'}`}>
                      {used} / {c.maxVehicles} cupos
                    </span>
                  </div>

                  <div>
                    <div className="flex-between mb-8" style={{ fontSize: '0.78rem' }}>
                      <span className="text-muted">Uso de flota</span>
                      <strong>{pct}%</strong>
                    </div>
                    <div className="quota-bar-bg">
                      <div
                        className={`quota-bar-fill ${isFull ? 'full' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex-between" style={{ fontSize: '0.8rem' }}>
                    <span className="text-muted">
                      {c.userCount ?? 0} dueño{(c.userCount ?? 0) === 1 ? '' : 's'} / usuario{(c.userCount ?? 0) === 1 ? '' : 's'}
                    </span>
                    <div className="flex-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => openEditCompany(c)}
                        title="Editar empresa y cupos"
                      >
                        <Pencil size={12} /> Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => void handleDeleteCompany(c)}
                        title="Eliminar empresa"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <PaginationBar
          totalItems={filteredCompanies.length}
          page={compPage}
          pageSize={compPageSize}
          onPageChange={setCompPage}
          onPageSizeChange={setCompPageSize}
          itemLabel="empresas"
        />

        {editingCompany && (
          <form
            onSubmit={handleSaveCompany}
            className="card stack mb-12"
            style={{ borderColor: 'var(--primary)', marginTop: 8 }}
          >
            <div className="flex-between">
              <h4>Editar Empresa: {editingCompany.name}</h4>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setEditingCompany(null)}
              >
                <X size={12} /> Cancelar
              </button>
            </div>
            <div className="form-grid">
              <div>
                <label className="field-label">Nombre</label>
                <input required value={ecName} onChange={(e) => setEcName(e.target.value)} />
              </div>
              <div>
                <label className="field-label">NIT / ID</label>
                <input value={ecTaxId} onChange={(e) => setEcTaxId(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Cupo máx. vehículos</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={10000}
                  value={ecMaxVehicles}
                  onChange={(e) => setEcMaxVehicles(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Correo contacto</label>
                <input type="email" value={ecEmail} onChange={(e) => setEcEmail(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Teléfono</label>
                <input value={ecPhone} onChange={(e) => setEcPhone(e.target.value)} />
              </div>
            </div>
            <div className="flex-between">
              <label className="admin-filter-check">
                <input
                  type="checkbox"
                  checked={ecActive}
                  onChange={(e) => setEcActive(e.target.checked)}
                />
                <span>Empresa activa</span>
              </label>
              <button type="submit" className="btn btn-primary btn-sm">
                <Save size={14} /> Guardar empresa
              </button>
            </div>
          </form>
        )}

        <form onSubmit={handleCreateCompany} className="form-grid" style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div>
            <label className="field-label">Nombre de la empresa</label>
            <input
              required
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              placeholder="Ej: Express Bogotá S.A.S."
            />
          </div>
          <div>
            <label className="field-label">NIT / Identificación</label>
            <input
              value={compTaxId}
              onChange={(e) => setCompTaxId(e.target.value)}
              placeholder="Ej: 901234567-8"
            />
          </div>
          <div>
            <label className="field-label">Cupo máx. vehículos</label>
            <input
              required
              type="number"
              min={1}
              max={10000}
              value={compMaxVehicles}
              onChange={(e) => setCompMaxVehicles(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Correo contacto</label>
            <input
              type="email"
              value={compEmail}
              onChange={(e) => setCompEmail(e.target.value)}
              placeholder="flota@empresa.com"
            />
          </div>
          <div>
            <label className="field-label">Teléfono</label>
            <input
              value={compPhone}
              onChange={(e) => setCompPhone(e.target.value)}
              placeholder="+57 300 000 0000"
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-block">
              <Plus size={15} /> Crear empresa
            </button>
          </div>
        </form>
      </div>

      {/* Crear nuevo usuario / dueño */}
      <div className="card mb-12">
        <h3 className="mb-12">Crear Nuevo Cliente / Administrador</h3>
        <form onSubmit={handleCreateUser} className="form-grid">
          <div>
            <label className="field-label">Nombre</label>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej: Juan Pérez"
            />
          </div>
          <div>
            <label className="field-label">Correo</label>
            <input
              required
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="juan@cliente.gps"
            />
          </div>
          <div>
            <label className="field-label">Contraseña</label>
            <input
              required
              type="password"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Teléfono</label>
            <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
          </div>
          <div>
            <label className="field-label">Rol</label>
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as 'client' | 'admin')}>
              <option value="client">Cliente (dueño de vehículos)</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          <div>
            <label className="field-label">Empresa asignada</label>
            <SearchableSelect
              options={companyOptions}
              value={newCompanyId}
              onChange={setNewCompanyId}
              emptyOptionLabel="Sin empresa asignada"
              placeholder="Sin empresa asignada"
              searchPlaceholder="Buscar empresa o NIT..."
              pageSize={dropdownPageSize}
              ariaLabel="Empresa asignada nuevo usuario"
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-block">
              <UserPlus size={15} /> Crear usuario
            </button>
          </div>
        </form>
      </div>

      {/* Tabla de clientes y usuarios */}
      <div className="card mb-12">
        <h3 className="mb-12">Clientes y Usuarios ({filteredUsers.length}/{users.length})</h3>
        {editingUser && (
          <form
            onSubmit={handleSaveUser}
            className="card stack mb-12"
            style={{ borderColor: 'var(--primary)' }}
          >
            <div className="flex-between">
              <h4>
                Editar Usuario: {editingUser.name} ({editingUser.email})
              </h4>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setEditingUser(null)}
              >
                <X size={12} /> Cancelar
              </button>
            </div>
            <div className="form-grid">
              <div>
                <label className="field-label">Nombre completo</label>
                <input required value={euName} onChange={(e) => setEuName(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Correo</label>
                <input
                  required
                  type="email"
                  value={euEmail}
                  onChange={(e) => setEuEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Teléfono</label>
                <input value={euPhone} onChange={(e) => setEuPhone(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Rol</label>
                <select
                  value={euRole}
                  onChange={(e) => setEuRole(e.target.value as 'client' | 'admin')}
                >
                  <option value="client">Cliente</option>
                  <option value="admin">Administrador</option>
                </select>
              </div>
              <div>
                <label className="field-label">Empresa</label>
                <SearchableSelect
                  options={companyOptions}
                  value={euCompanyId}
                  onChange={setEuCompanyId}
                  emptyOptionLabel="Sin empresa"
                  placeholder="Sin empresa"
                  searchPlaceholder="Buscar empresa o NIT..."
                  pageSize={dropdownPageSize}
                  ariaLabel="Empresa editar usuario"
                />
              </div>
              <div>
                <label className="field-label">Zona horaria</label>
                <input value={euTimezone} onChange={(e) => setEuTimezone(e.target.value)} />
              </div>
            </div>

            <div className="card" style={{ padding: 12, background: 'var(--surface-2)' }}>
              <label className="field-label">
                Nueva contraseña (opcional — déjalo vacío para mantener la actual)
              </label>
              <div className="flex-row" style={{ gap: 8 }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 190 }}>
                  <input
                    type={euShowPassword ? 'text' : 'password'}
                    minLength={6}
                    value={euPassword}
                    onChange={(e) => setEuPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres..."
                    style={{ paddingRight: 38 }}
                  />
                  <button
                    type="button"
                    onClick={() => setEuShowPassword((v) => !v)}
                    aria-label="Mostrar u ocultar contraseña"
                    style={{
                      position: 'absolute',
                      right: 8,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {euShowPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={generatePassword}
                >
                  <KeyRound size={14} /> Generar
                </button>
                {euPassword && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(euPassword);
                      onFeedback('Contraseña copiada', 'info');
                    }}
                  >
                    <Copy size={14} /> Copiar
                  </button>
                )}
              </div>
            </div>

            <div className="flex-between">
              <label className="admin-filter-check">
                <input
                  type="checkbox"
                  checked={euActive}
                  onChange={(e) => setEuActive(e.target.checked)}
                />
                <span>Usuario activo</span>
              </label>
              <button type="submit" className="btn btn-primary btn-sm">
                <Save size={14} /> Guardar usuario
              </button>
            </div>
          </form>
        )}
        <div className="admin-filter-bar">
          <div className="admin-filter-search">
            <Search size={14} />
            <input
              placeholder="Buscar nombre, correo o teléfono..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
          </div>
          <div className="admin-filter-ss">
            <SearchableSelect
              compact
              options={companyFilterOptions}
              value={userCompanyFilter}
              onChange={setUserCompanyFilter}
              emptyOptionLabel="Todas las empresas"
              placeholder="Todas las empresas"
              searchPlaceholder="Buscar empresa..."
              pageSize={dropdownPageSize}
              ariaLabel="Filtrar usuarios por empresa"
            />
          </div>
          <select
            className="admin-filter-select"
            value={userRoleFilter}
            onChange={(e) => setUserRoleFilter(e.target.value as 'all' | 'client' | 'admin')}
            aria-label="Filtrar usuarios por rol"
          >
            <option value="all">Todos los roles</option>
            <option value="client">Cliente</option>
            <option value="admin">Administrador</option>
          </select>
          <select
            className="admin-filter-select"
            value={userActiveFilter}
            onChange={(e) => setUserActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
            aria-label="Filtrar usuarios por estado"
          >
            <option value="all">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>
          <span className="admin-filter-count">
            {filteredUsers.length} / {users.length}
          </span>
          {(userSearch || userCompanyFilter || userRoleFilter !== 'all' || userActiveFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => {
                setUserSearch('');
                setUserCompanyFilter('');
                setUserRoleFilter('all');
                setUserActiveFilter('all');
              }}
            >
              <X size={12} /> Limpiar
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Empresa</th>
                <th>Rol</th>
                <th>Vehículos</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-muted" style={{ textAlign: 'center', padding: 16 }}>
                    Ningún usuario coincide con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong></td>
                  <td>{u.email}</td>
                  <td>
                    {u.companyName ? (
                      <span className="badge badge-company">{u.companyName}</span>
                    ) : (
                      <span className="text-muted">Sin empresa</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge ${u.role === 'admin' ? 'badge-blue' : 'badge-green'}`}>
                      {u.role}
                    </span>
                  </td>
                  <td>{u.deviceCount ?? 0}</td>
                  <td>
                    <button
                      type="button"
                      className={`badge ${u.active ? 'badge-green' : 'badge-red'}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => void handleToggleActive(u)}
                    >
                      {u.active ? 'ACTIVO' : 'INACTIVO'}
                    </button>
                  </td>
                  <td>
                    <div className="flex-row" style={{ gap: 5, flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => openEditUser(u, false)}
                        title="Editar usuario"
                      >
                        <Pencil size={13} /> Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => openEditUser(u, true)}
                        title="Cambiar contraseña"
                      >
                        <KeyRound size={13} /> Clave
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => void handleDeleteUser(u)}
                        title="Eliminar usuario"
                      >
                        <Trash2 size={13} />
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
          totalItems={filteredUsers.length}
          page={userPage}
          pageSize={userPageSize}
          onPageChange={setUserPage}
          onPageSizeChange={setUserPageSize}
          itemLabel="usuarios"
        />
      </div>

      {/* Asignación de empresa, dueño y suscripción por vehículo */}
      <div className="card mb-12">
        <h3 className="mb-12">
          Asignar / Reasignar Dispositivos y Suscripciones ({filteredDevices.length}/{devices.length})
        </h3>
        {editingDevice && (
          <form
            onSubmit={handleSaveDevice}
            className="card stack mb-12"
            style={{ borderColor: 'var(--primary)' }}
          >
            <div className="flex-between">
              <h4>Editar Dispositivo: {editingDevice.name}</h4>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setEditingDevice(null)}
              >
                <X size={12} /> Cancelar
              </button>
            </div>
            <div className="form-grid">
              <div>
                <label className="field-label">Nombre</label>
                <input required value={edName} onChange={(e) => setEdName(e.target.value)} />
              </div>
              <div>
                <label className="field-label">IMEI / uniqueId</label>
                <input
                  required
                  minLength={4}
                  value={edUniqueId}
                  onChange={(e) => setEdUniqueId(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Placa</label>
                <input value={edPlate} onChange={(e) => setEdPlate(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Marca</label>
                <input value={edBrand} onChange={(e) => setEdBrand(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Modelo</label>
                <input value={edModel} onChange={(e) => setEdModel(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Límite vel. (km/h)</label>
                <input
                  type="number"
                  min={10}
                  max={250}
                  value={edSpeedLimit}
                  onChange={(e) => setEdSpeedLimit(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Traccar Device ID</label>
                <input
                  type="number"
                  value={edTraccarId}
                  onChange={(e) => setEdTraccarId(e.target.value)}
                  placeholder="Opcional"
                />
              </div>
              <div>
                <label className="field-label">Plan</label>
                <input value={edPlanName} onChange={(e) => setEdPlanName(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Vence</label>
                <input
                  type="date"
                  value={edExpiresAt}
                  onChange={(e) => setEdExpiresAt(e.target.value)}
                />
              </div>
            </div>
            <div className="alert-box alert-warn" style={{ marginBottom: 0, fontSize: '0.78rem' }}>
              <strong>Tip IMEI / Traccar:</strong> Solo el Admin puede editar el IMEI (se valida que no esté duplicado).
              Si cambias el GPS físico de una moto ya vinculada, deja vacío <code>Traccar Device ID</code>, registra
              el nuevo IMEI en Traccar (<code>:8082</code>) y pulsa <strong>Sincronizar Traccar</strong>.
            </div>
            <div className="flex-row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary btn-sm">
                <Save size={14} /> Guardar dispositivo
              </button>
            </div>
          </form>
        )}
        <div className="admin-filter-bar">
          <div className="admin-filter-search">
            <Search size={14} />
            <input
              placeholder="Buscar vehículo, placa, IMEI o dueño..."
              value={devSearch}
              onChange={(e) => setDevSearch(e.target.value)}
            />
          </div>
          <div className="admin-filter-ss">
            <SearchableSelect
              compact
              options={companyFilterOptions}
              value={devCompanyFilter}
              onChange={setDevCompanyFilter}
              emptyOptionLabel="Todas las empresas"
              placeholder="Todas las empresas"
              searchPlaceholder="Buscar empresa..."
              pageSize={dropdownPageSize}
              ariaLabel="Filtrar dispositivos por empresa"
            />
          </div>
          <div className="admin-filter-ss">
            <SearchableSelect
              compact
              options={userOptions}
              value={devOwnerFilter}
              onChange={setDevOwnerFilter}
              emptyOptionLabel="Todos los dueños"
              placeholder="Todos los dueños"
              searchPlaceholder="Buscar dueño o correo..."
              pageSize={dropdownPageSize}
              ariaLabel="Filtrar dispositivos por dueño"
            />
          </div>
          <select
            className="admin-filter-select"
            value={devLockFilter}
            onChange={(e) => setDevLockFilter(e.target.value as 'all' | 'active' | 'locked')}
            aria-label="Filtrar dispositivos por bloqueo"
          >
            <option value="all">Motor: todos</option>
            <option value="active">Activos</option>
            <option value="locked">Bloqueados</option>
          </select>
          <select
            className="admin-filter-select"
            value={devSubFilter}
            onChange={(e) =>
              setDevSubFilter(
                e.target.value as 'all' | 'ok' | 'expiring' | 'expired' | 'unlimited'
              )
            }
            aria-label="Filtrar dispositivos por suscripción"
          >
            <option value="all">Suscripción: todas</option>
            <option value="ok">Vigentes (&gt; 7d)</option>
            <option value="expiring">Por vencer (≤ 7d)</option>
            <option value="expired">Vencidos</option>
            <option value="unlimited">Sin límite</option>
          </select>
          <span className="admin-filter-count">
            {filteredDevices.length} / {devices.length}
          </span>
          {(devSearch ||
            devCompanyFilter ||
            devOwnerFilter ||
            devLockFilter !== 'all' ||
            devSubFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => {
                setDevSearch('');
                setDevCompanyFilter('');
                setDevOwnerFilter('');
                setDevLockFilter('all');
                setDevSubFilter('all');
              }}
            >
              <X size={12} /> Limpiar
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Vehículo</th>
                <th>Placa / IMEI</th>
                <th>Estado</th>
                <th>Suscripción</th>
                <th>Empresa</th>
                <th>Cliente dueño</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-muted" style={{ textAlign: 'center', padding: 16 }}>
                    Ningún dispositivo coincide con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                paginatedDevices.map((d) => {
                const daysLeft = d.expiresAt
                  ? Math.ceil((Date.parse(d.expiresAt) - Date.now()) / 86_400_000)
                  : null;
                return (
                  <tr key={d.id}>
                    <td>
                      <div className="flex-row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                        <span
                          className="vehicle-row-icon"
                          style={{ borderColor: d.iconColor || 'var(--primary)' }}
                          dangerouslySetInnerHTML={{
                            __html: renderVehicleIconSvg(d.iconKey, 32, d.iconColor, d.vehicleType),
                          }}
                        />
                        <strong>{d.name}</strong>
                      </div>
                    </td>
                    <td>
                      {d.plate || '-'}
                      <div className="text-muted">{d.uniqueId}</div>
                    </td>
                    <td>
                      <span className={`badge ${d.engineLocked ? 'badge-red' : 'badge-green'}`}>
                        {d.engineLocked ? 'BLOQUEADA' : 'ACTIVA'}
                      </span>
                    </td>
                    <td style={{ minWidth: 165 }}>
                      <div className="stack" style={{ gap: 4 }}>
                        {d.isExpired ? (
                          <span className="badge badge-red">VENCIDO</span>
                        ) : daysLeft !== null && daysLeft <= 7 ? (
                          <span className="badge badge-amber">Vence en {daysLeft}d</span>
                        ) : d.expiresAt ? (
                          <span className="badge badge-green">
                            {new Date(d.expiresAt).toLocaleDateString('es-CO')}
                          </span>
                        ) : (
                          <span className="text-muted" style={{ fontSize: '0.75rem' }}>Sin límite</span>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => openEditDevice(d)}
                        >
                          <Pencil size={11} /> Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => void handleEditSubscription(d)}
                        >
                          <Calendar size={11} /> Plan / Vence
                        </button>
                      </div>
                    </td>
                    <td style={{ minWidth: 205 }}>
                      <SearchableSelect
                        compact
                        options={companyOptions}
                        value={d.companyId ? String(d.companyId) : ''}
                        onChange={(val) =>
                          void handleAssign(
                            d.id,
                            d.ownerId,
                            val ? Number(val) : null
                          )
                        }
                        emptyOptionLabel="Sin empresa"
                        placeholder="Sin empresa"
                        searchPlaceholder="Buscar empresa..."
                        pageSize={dropdownPageSize}
                        ariaLabel={`Empresa de ${d.name}`}
                      />
                    </td>
                    <td style={{ minWidth: 215 }}>
                      <SearchableSelect
                        compact
                        options={userOptions}
                        value={String(d.ownerId)}
                        onChange={(val) => {
                          if (!val) return;
                          const nextOwnerId = Number(val);
                          const nextOwner = users.find((u) => u.id === nextOwnerId);
                          void handleAssign(
                            d.id,
                            nextOwnerId,
                            nextOwner?.companyId ?? null
                          );
                        }}
                        placeholder="Elegir cliente..."
                        searchPlaceholder="Buscar cliente o correo..."
                        pageSize={dropdownPageSize}
                        ariaLabel={`Dueño de ${d.name}`}
                      />
                    </td>
                  </tr>
                );
                })
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          totalItems={filteredDevices.length}
          page={devPage}
          pageSize={devPageSize}
          onPageChange={setDevPage}
          onPageSizeChange={setDevPageSize}
          itemLabel="dispositivos"
        />
      </div>

      {/* Auditoría de acciones sensibles */}
      <div className="card">
        <div className="flex-between mb-12">
          <div className="flex-row">
            <ClipboardList size={18} color="var(--primary)" />
            <h3>Auditoría de Acciones Sensibles ({filteredAuditLogs.length}/{auditLogs.length})</h3>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-xs"
            onClick={() => void loadData()}
          >
            <RefreshCw size={12} /> Actualizar
          </button>
        </div>
        <div className="admin-filter-bar">
          <div className="admin-filter-search">
            <Search size={14} />
            <input
              placeholder="Buscar usuario, acción, detalle o IP..."
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
            />
          </div>
          <select
            className="admin-filter-select"
            value={auditActionFilter}
            onChange={(e) => setAuditActionFilter(e.target.value)}
            aria-label="Filtrar auditoría por acción"
          >
            <option value="">Todas las acciones</option>
            {auditActionOptions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
          <span className="admin-filter-count">
            {filteredAuditLogs.length} / {auditLogs.length}
          </span>
          {(auditSearch || auditActionFilter) && (
            <button
              type="button"
              className="btn btn-outline btn-xs"
              onClick={() => {
                setAuditSearch('');
                setAuditActionFilter('');
              }}
            >
              <X size={12} /> Limpiar
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Usuario</th>
                <th>Acción</th>
                <th>Detalle</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted" style={{ textAlign: 'center', padding: 16 }}>
                    {auditLogs.length === 0
                      ? 'Aún no hay eventos de auditoría registrados.'
                      : 'Ningún evento coincide con el filtro.'}
                  </td>
                </tr>
              ) : (
                paginatedAuditLogs.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                      {new Date(log.createdAt).toLocaleString('es-CO')}
                    </td>
                    <td>{log.userName || '-'}</td>
                    <td><span className="badge badge-blue">{log.action}</span></td>
                    <td style={{ fontSize: '0.8rem' }}>{log.detail || '-'}</td>
                    <td style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{log.ipAddress || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          totalItems={filteredAuditLogs.length}
          page={auditPage}
          pageSize={auditPageSize}
          onPageChange={setAuditPage}
          onPageSizeChange={setAuditPageSize}
          itemLabel="eventos"
        />
      </div>
    </>
  );

  return (
    <div className="page-scroll">
      <div className="flex-between mb-12">
        <div className="flex-row">
          <ShieldCheck size={22} color="#10b981" />
          <h2>{proMode ? 'Panel Administrativo — Modo Profesional' : 'Panel de Administración Global'}</h2>
        </div>
        <div className="flex-row" style={{ gap: 8 }}>
          <button
            type="button"
            className={`pro-mode-toggle ${proMode ? 'active' : ''}`}
            onClick={toggleProMode}
            title="Activa cobranza, medios de pago, recaudo mensual, gastos y webhooks n8n"
          >
            <Crown size={15} />
            <span>{proMode ? 'Modo Profesional: ACTIVO' : 'Activar Modo Profesional'}</span>
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showAdminGuide ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setShowAdminGuide((v) => !v)}
            title="Ver guía completa sobre IMEI, empresas, cobranza, n8n, filtros y producción"
          >
            <BookOpen size={14} /> {showAdminGuide ? 'Ocultar guía' : 'Guía del Admin'}
          </button>
          {onOpenInstallManual && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={onOpenInstallManual}
              title="Guía paso a paso para conectar un GPS real en la moto y en Traccar"
            >
              <Wrench size={14} /> Manual GPS Real
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={syncingTraccar}
            onClick={() => void handleSyncTraccar()}
          >
            <RefreshCw size={14} /> {syncingTraccar ? 'Sincronizando...' : 'Sincronizar Traccar'}
          </button>
        </div>
      </div>

      {showAdminGuide && (
        <AdminGuidePanel
          proMode={proMode}
          onClose={() => setShowAdminGuide(false)}
          onToggleProMode={toggleProMode}
          onOpenInstallManual={onOpenInstallManual}
          onSyncTraccar={() => void handleSyncTraccar()}
        />
      )}

      {proMode ? (
        <AdminProBillingPanel
          defaultPageSize={defaultPageSize}
          dropdownPageSize={dropdownPageSize}
          onRefreshAll={onRefreshAll}
          onFeedback={onFeedback}
        >
          {standardAdminContent}
        </AdminProBillingPanel>
      ) : (
        standardAdminContent
      )}
    </div>
  );
};
