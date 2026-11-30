import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useLang } from '@/lib/LanguageContext';
import PhoneInput from '@/components/PhoneInput';
import AttachmentsField from '@/components/AttachmentsField';
import DueMonthsPicker from '@/components/DueMonthsPicker';
import { useContractArchive, ContractArchiveSection } from '@/components/ContractArchive';
import { hasContract, renewalDraft, listContractArchive } from '@/utils/contractArchive';
import { exitPaymentName, splitWithCarryOver } from '@/utils/contractPeriods';
import { rentPosition } from '@/utils/rentPosition';
import { getAlertState } from '@/utils/alertAccrual';
import { alertCredit } from '@/utils/unitAlert';
import { monthLabel, showDueMonths } from '@/utils/dueMonths';
import { formatPhone } from '@/utils/phone';
import { useAuth } from '@/lib/AuthContext';
import { Building2, Calendar, Phone, Receipt, Filter, Edit2 } from 'lucide-react';
import { differenceInDays, parseISO, isValid } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

const emptyUnit = {
  unit_number: '', tenant_name: '', nationality: '', annual_rent: '',
  insurance: '', contract_start: '', contract_end: '', payment_plan: '',
  owner_phone: '', status: 'occupied', floor: '', notes: '', contract_image_url: '',
};

export default function ReUnitDetails() {
  const { unitNumber } = useParams();
  const [unit, setUnit] = useState(null);
  const [payments, setPayments] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [archives, setArchives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState(emptyUnit);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // Payment edit
  const [editPaymentOpen, setEditPaymentOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState(null);
  const [paymentForm, setPaymentForm] = useState({});
  const [savingPayment, setSavingPayment] = useState(false);
  const navigate = useNavigate();
  const { t, lang } = useLang();
  const isAr = lang === 'ar';
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canEdit = isAdmin || user?.role === 'data_entry';
  const { chooseAction, archiveForRenewal, chooserDialog, archiveVersion } = useContractArchive('real_estate');
  const [editMode, setEditMode] = useState('correct');

  const statusConfig = {
    occupied: { label: t('occupied'), color: '#2A9D8F', bg: 'rgba(42,157,143,0.1)' },
    vacant: { label: t('vacant'), color: '#C9A84C', bg: 'rgba(201,168,76,0.1)' },
    maintenance: { label: t('maintenance'), color: '#E63946', bg: 'rgba(230,57,70,0.1)' },
  };
  const paymentStatusConfig = {
    paid: { label: t('paid'), color: '#2A9D8F', bg: 'rgba(42,157,143,0.1)' },
    pending: { label: t('pending'), color: '#C9A84C', bg: 'rgba(201,168,76,0.1)' },
    late: { label: t('late'), color: '#E63946', bg: 'rgba(230,57,70,0.1)' },
  };
  const methodLabels = {
    cash: t('cash'), bank_transfer: t('bank_transfer'), cheque: t('cheque'), other: t('other')
  };

  useEffect(() => {
  const decodedUnit = decodeURIComponent(unitNumber);
  base44.entities.PaymentAlert.filter({ unit_number: decodedUnit })
    .then(rows => setAlerts((rows || []).filter(a => (a.property_type || 'qarya') === 'real_estate' && a.status !== 'paid')))
    .catch(() => setAlerts([]));
  Promise.all([
    base44.entities.ReUnit.filter({ unit_number: decodedUnit }),
    base44.entities.RePayment.list('-payment_date', 500),
  ]).then(([units, allPays]) => {
    setUnit(units[0] || null);
    setPayments(allPays.filter(p => p.unit_number === decodedUnit));
    setLoading(false);
  });
}, [unitNumber]);

  useEffect(() => {
    let live = true;
    listContractArchive('real_estate', decodeURIComponent(unitNumber))
      .then(rows => { if (live) setArchives(rows); })
      .catch(() => { if (live) setArchives([]); });
    return () => { live = false; };
  }, [unitNumber, archiveVersion]);

  const openUnitForm = (mode, values) => {
    const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v != null));
    setSaveError('');
    setEditMode(mode);
    setForm({ ...emptyUnit, ...filled });
    setEditOpen(true);
  };

  const openEdit = () => {
    if (!hasContract(unit)) return openUnitForm('correct', unit);
    chooseAction(unit, {
      renew: () => openUnitForm('renew', renewalDraft(unit)),
      replace: () => navigate(`/re-units?replace=${encodeURIComponent(unit.unit_number)}`),
      vacate: () => navigate(`/re-units?vacate=${encodeURIComponent(unit.unit_number)}`),
      expire: () => navigate(`/re-units?expire=${encodeURIComponent(unit.unit_number)}`),
      correct: () => openUnitForm('correct', unit),
    });
  };

  const handleSave = async () => {
    if (editMode === 'renew') {
      if (!form.contract_start || !form.contract_end) {
        setSaveError(isAr ? 'أدخل تاريخ بداية العقد الجديد ونهايته.' : 'Enter the new contract start and end dates.');
        return;
      }
      setSaving(true);
      setSaveError('');
      try {
        await archiveForRenewal(unit);
      } catch (e) {
        setSaving(false);
        setSaveError((isAr ? 'تعذّر حفظ العقد الحالي في الأرشيف، ولم يُحفظ التجديد. ' : 'Could not archive the current contract, so the renewal was not saved. ') + (e?.message || ''));
        return;
      }
    }
    return saveUnit();
  };

  const saveUnit = async () => {
    setSaving(true);
    setSaveError('');
    const { id, created_at, ...rest } = form;
    const data = {
      ...rest,
      annual_rent: parseFloat(form.annual_rent) || 0,
      contract_start: form.contract_start || null,
      contract_end: form.contract_end || null,
    };
    try {
      await base44.entities.ReUnit.update(unit.id, data);
      setUnit(prev => ({ ...prev, ...data }));
      setEditOpen(false);
    } catch (e) {
      setSaveError((isAr ? 'تعذّر حفظ التعديلات. ' : 'Could not save the changes. ') + (e?.message || ''));
    } finally {
      setSaving(false);
    }
  };

  const openEditPayment = (p) => {
    setEditingPayment(p);
    setPaymentForm({ ...p });
    setEditPaymentOpen(true);
  };

  const handleSavePayment = async () => {
    setSavingPayment(true);
    const data = { ...paymentForm, amount: parseFloat(paymentForm.amount) || 0 };
    await base44.entities.RePayment.update(editingPayment.id, data);
    setPayments(prev => prev.map(p => p.id === editingPayment.id ? { ...p, ...data } : p));
    setSavingPayment(false);
    setEditPaymentOpen(false);
  };

  const current = splitWithCarryOver(archives, payments, p => p.payment_date, p => p.created_at,
    exitPaymentName, unit?.tenant_name).current;

  const totalPaid = current.filter(p => p.status === 'paid').reduce((s, p) => s + (p.amount || 0), 0);
  const unitAlert = [...alerts].sort((a, b) => String(b.alert_date || '').localeCompare(String(a.alert_date || '')))[0] || null;
  const todayKey = new Date().toISOString().split('T')[0];
  const position = unit?.tenant_name
    ? rentPosition({ unit, payments: current, exitDate: new Date().toISOString().split('T')[0] })
    : { ok: false };
  const alertState = unitAlert ? getAlertState(unitAlert) : null;
  const unpaid = unitAlert
    ? (unitAlert.alert_date && unitAlert.alert_date <= todayKey && alertState.remaining > 0
      ? { text: '', amount: Math.round(alertState.remaining * 100) / 100 }
      : null)
    : (position.ok && position.gaps.length > 0
      ? {
        text: position.gaps.length <= 3
          ? position.gaps.map(m => monthLabel(m, isAr)).join(isAr ? '، ' : ', ')
          : (isAr ? `${position.gaps.length} ${position.gaps.length <= 10 ? 'أشهر' : 'شهراً'}` : `${position.gaps.length} months`),
        amount: position.gapsTotal,
      }
      : null);
  const credit = unpaid ? 0 : unitAlert
    ? alertCredit(unitAlert, alertState.paid, todayKey)
    : (position.ok ? position.aheadTotal : 0);

  const availableYears = [...new Set(current.map(p => p.payment_date?.substring(0, 4)).filter(Boolean))].sort((a, b) => b - a);

  const filteredPayments = current.filter(p => {
    if (dateFrom && p.payment_date < dateFrom) return false;
    if (dateTo && p.payment_date > dateTo) return false;
    if (yearFilter !== 'all' && !p.payment_date?.startsWith(yearFilter)) return false;
    return true;
  });

  const filteredTotal = filteredPayments.filter(p => p.status === 'paid').reduce((s, p) => s + (p.amount || 0), 0);

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-8 h-8 border-4 rounded-full animate-spin" style={{ borderColor: 'rgba(201,168,76,0.3)', borderTopColor: '#C9A84C' }} />
    </div>
  );

  if (!unit) return (
    <div className="text-center py-20 text-muted-foreground">{t('unitNotFound')}</div>
  );

  const sc = statusConfig[unit.status] || statusConfig.vacant;

  return (
    <div className="space-y-5 animate-fade-in-up">
      {/* Header */}
      <div className="bg-white card-bevel rounded-xl p-5">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#1B2B4B' }}>
              <Building2 size={24} color="#C9A84C" />
            </div>
            <div>
              <h1 className="text-2xl font-bold" style={{ color: '#1B2B4B' }}>{t('unitLabel')} {unit.unit_number}</h1>
              <p className="text-muted-foreground text-sm mt-0.5">{unit.tenant_name || t('noTenant')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-full text-sm font-semibold" style={{ backgroundColor: sc.bg, color: sc.color }}>
              {sc.label}
            </span>
            {canEdit && (
              <button onClick={openEdit} className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-muted transition-colors text-muted-foreground hover:text-navy border border-border">
                <Edit2 size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-5 border-t border-border">
          <div>
            <p className="text-xs text-muted-foreground">{t('annualRentLabel')}</p>
            <p className="font-bold text-lg" style={{ color: '#1B2B4B' }}>{unit.annual_rent ? `${unit.annual_rent.toLocaleString()} AED` : '-'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t('nationality')}</p>
            <p className="font-medium text-sm mt-1">{unit.nationality || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground flex items-center gap-1"><Calendar size={11} /> {t('contractStartLabel')}</p>
            <p className="font-medium text-sm mt-1">{unit.contract_start || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground flex items-center gap-1"><Calendar size={11} /> {t('contractEndLabel')}</p>
            <p className="font-medium text-sm mt-1">{unit.contract_end || '-'}</p>
          </div>
          {unit.owner_phone && (
            <div>
              <p className="text-xs text-muted-foreground flex items-center gap-1"><Phone size={11} /> {t('ownerPhoneLabel')}</p>
              <p className="font-medium text-sm mt-1"><bdi dir="ltr">{formatPhone(unit.owner_phone)}</bdi></p>
            </div>
          )}
          {unit.payment_plan && (
            <div>
              <p className="text-xs text-muted-foreground">{t('paymentPlanLabel')}</p>
              <p className="font-medium text-sm mt-1">{unit.payment_plan}</p>
            </div>
          )}
          {unit.notes && (
            <div className="col-span-2">
              <p className="text-xs text-muted-foreground">{t('notesLabel')}</p>
              <p className="font-medium text-sm mt-1">{unit.notes}</p>
            </div>
          )}
        </div>
      </div>

      <ContractArchiveSection rows={archives} propertyType="real_estate" />

      {/* Payments Summary */}
      <div className={`grid grid-cols-2 gap-4 ${position.ok ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        <div className="bg-white card-bevel rounded-xl p-4">
          <p className="text-xs text-muted-foreground">{archives.length ? (isAr ? 'المحصّل في العقد الحالي' : 'Collected on the current contract') : t('totalCollectedLabel')}</p>
          <p className="text-xl font-bold mt-1" style={{ color: '#2A9D8F' }}>{totalPaid.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">AED</span></p>
        </div>
        <div className="bg-white card-bevel rounded-xl p-4">
          <p className="text-xs text-muted-foreground">{t('paymentCountLabel')}</p>
          <p className="text-xl font-bold mt-1" style={{ color: '#1B2B4B' }}>{current.length}</p>
        </div>
        <div className="bg-white card-bevel rounded-xl p-4">
          <p className="text-xs text-muted-foreground">{t('lastPayment')}</p>
          <p className="text-sm font-bold mt-1" style={{ color: '#1B2B4B' }}>{current[0]?.payment_date || '-'}</p>
        </div>
        {position.ok && (
          <div className="bg-white card-bevel rounded-xl p-4">
            <p className="text-xs text-muted-foreground">{isAr ? 'مسدَّد حتى' : 'Paid up to'}</p>
            <p className="text-sm font-bold mt-1" style={{ color: '#1B2B4B' }}>{monthLabel(position.paidTo, isAr)}</p>
            {unpaid && (
              <p className="text-[11px] font-semibold mt-1" style={{ color: '#E63946' }}>
                {isAr ? 'متأخر عن السداد' : 'Overdue'}{unpaid.text ? `: ${unpaid.text}` : ''}
                {` · ${unpaid.amount.toLocaleString()} ${isAr ? 'د.إ' : 'AED'}`}
              </p>
            )}
            {credit > 0 && (
              <p className="text-[11px] font-semibold mt-1" style={{ color: '#2A9D8F' }}>
                {isAr ? 'رصيد مدفوع مقدماً' : 'Prepaid balance'}{` · ${credit.toLocaleString()} ${isAr ? 'د.إ' : 'AED'}`}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Payments Table - Desktop */}
      <div className="bg-white card-bevel rounded-xl overflow-hidden hidden md:block">
        <div className="px-5 py-4 border-b border-border space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <Receipt size={16} style={{ color: '#C9A84C' }} />
              <h2 className="font-bold text-sm" style={{ color: '#1B2B4B' }}>
                {t('paymentRecord')} ({filteredPayments.length})
              </h2>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={yearFilter}
                onChange={e => setYearFilter(e.target.value)}
                className="text-xs bg-muted/50 rounded-lg px-2 py-1.5 border border-border outline-none cursor-pointer"
              >
                <option value="all">{isAr ? 'كل السنوات' : 'All Years'}</option>
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <div className="flex items-center gap-1.5 bg-muted/50 rounded-lg px-3 py-1.5 border border-border">
                <Filter size={13} className="text-muted-foreground" />
                <span className="text-xs text-muted-foreground">{t('fromLabel')}</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={e => setDateFrom(e.target.value)}
                  className="text-xs bg-transparent outline-none text-foreground cursor-pointer"
                />
              </div>
              <div className="flex items-center gap-1.5 bg-muted/50 rounded-lg px-3 py-1.5 border border-border">
                <span className="text-xs text-muted-foreground">{t('toLabel')}</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={e => setDateTo(e.target.value)}
                  className="text-xs bg-transparent outline-none text-foreground cursor-pointer"
                />
              </div>
              {(dateFrom || dateTo || yearFilter !== 'all') && (
                <button
                  onClick={() => { setDateFrom(''); setDateTo(''); setYearFilter('all'); }}
                  className="text-xs text-muted-foreground hover:text-destructive transition-colors px-2 py-1 rounded border border-border hover:border-destructive/30"
                >
                  {t('clear')}
                </button>
              )}
            </div>
          </div>
          {(dateFrom || dateTo || yearFilter !== 'all') && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-2">
              <span>{t('periodTotal')}:</span>
              <span className="font-bold text-sm" style={{ color: '#2A9D8F' }}>{filteredTotal.toLocaleString()} AED</span>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead style={{ backgroundColor: '#F8F9FA' }}>
              <tr>
                {[t('tenantName'), t('date'), t('amount'), t('dueMonth'), t('paymentMethod'), t('status'), t('notes'), ''].map(h => (
                  <th key={h} className="text-start py-3 px-4 text-muted-foreground font-medium text-xs whitespace-nowrap border-b border-border">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredPayments.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">
                  {current.length === 0 ? (archives.length ? (isAr ? 'لا توجد دفعات للعقد الحالي. دفعات العقود السابقة في أرشيف العقود.' : 'No payments on the current contract. Earlier contracts keep their payments in the contract archive.') : t('noPaymentsUnit')) : t('noMatchingResults')}
                </td></tr>
              ) : filteredPayments.map((p, i) => {
                const ps = paymentStatusConfig[p.status] || paymentStatusConfig.paid;
                return (
                  <tr key={p.id} className={`border-b border-border/50 hover:bg-surface transition-colors ${i % 2 === 1 ? 'bg-[#F8F9FA]' : ''}`}>
                    <td className="py-3 px-4 text-xs font-medium" style={{ color: '#1B2B4B' }}>{p.tenant_name || '-'}</td>
                    <td className="py-3 px-4 text-muted-foreground text-xs">{p.payment_date}</td>
                    <td className="py-3 px-4 font-bold" style={{ color: '#2A9D8F' }}>
                      {(p.amount || 0).toLocaleString()} <span className="text-xs font-normal text-muted-foreground">AED</span>
                    </td>
                    <td className="py-3 px-4 text-muted-foreground text-xs">{showDueMonths(p.due_months, isAr) || '-'}</td>
                    <td className="py-3 px-4 text-xs text-muted-foreground">{methodLabels[p.payment_method] || '-'}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold" style={{ backgroundColor: ps.bg, color: ps.color }}>{ps.label}</span>
                    </td>
                    <td className="py-3 px-4 text-xs text-muted-foreground max-w-40">
                      <span className="truncate block">{p.notes || '-'}</span>
                    </td>
                    <td className="py-3 px-4">
                      {isAdmin && (
                        <button onClick={() => openEditPayment(p)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-navy">
                          <Edit2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payments Cards - Mobile */}
      <div className="md:hidden space-y-3">
        <div className="bg-white card-bevel rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Receipt size={16} style={{ color: '#C9A84C' }} />
            <h2 className="font-bold text-sm" style={{ color: '#1B2B4B' }}>
              {t('paymentRecord')} ({filteredPayments.length})
            </h2>
          </div>
          {/* Mobile Filters */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">{isAr ? 'السنة' : 'Year'}</label>
              <select
                value={yearFilter}
                onChange={e => setYearFilter(e.target.value)}
                className="text-xs bg-muted/50 rounded-lg px-2 py-2 border border-border outline-none cursor-pointer w-full"
              >
                <option value="all">{isAr ? 'كل السنوات' : 'All Years'}</option>
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">{t('fromLabel')}</label>
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="text-xs bg-muted/50 rounded-lg px-2 py-2 border border-border outline-none w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">{t('toLabel')}</label>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="text-xs bg-muted/50 rounded-lg px-2 py-2 border border-border outline-none w-full"
              />
            </div>
            {(dateFrom || dateTo || yearFilter !== 'all') && (
              <div className="flex flex-col gap-1 justify-end">
                <button
                  onClick={() => { setDateFrom(''); setDateTo(''); setYearFilter('all'); }}
                  className="text-xs text-muted-foreground hover:text-destructive transition-colors px-2 py-2 rounded-lg border border-border hover:border-destructive/30 w-full"
                >
                  {t('clear')}
                </button>
              </div>
            )}
          </div>
          {(dateFrom || dateTo || yearFilter !== 'all') && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-2">
              <span>{t('periodTotal')}:</span>
              <span className="font-bold text-sm" style={{ color: '#2A9D8F' }}>{filteredTotal.toLocaleString()} AED</span>
            </div>
          )}
        </div>
        
        {filteredPayments.length === 0 ? (
          <div className="bg-white card-bevel rounded-xl p-10 text-center text-muted-foreground">
            {current.length === 0 ? (archives.length ? (isAr ? 'لا توجد دفعات للعقد الحالي. دفعات العقود السابقة في أرشيف العقود.' : 'No payments on the current contract. Earlier contracts keep their payments in the contract archive.') : t('noPaymentsUnit')) : t('noMatchingResults')}
          </div>
        ) : (
          filteredPayments.map((p, i) => {
            const ps = paymentStatusConfig[p.status] || paymentStatusConfig.paid;
            return (
              <div key={p.id} className="bg-white card-bevel rounded-xl p-4">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    {p.tenant_name && (
                      <p className="text-xs font-bold mb-0.5" style={{ color: '#1B2B4B' }}>{p.tenant_name}</p>
                    )}
                    <p className="text-xs text-muted-foreground">{t('date')}</p>
                    <p className="text-sm font-medium">{p.payment_date}</p>
                  </div>
                  <div className="text-end">
                    <p className="text-lg font-bold" style={{ color: '#2A9D8F' }}>
                      {(p.amount || 0).toLocaleString()} <span className="text-xs font-normal">AED</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold" style={{ backgroundColor: ps.bg, color: ps.color }}>{ps.label}</span>
                    <span className="text-xs text-muted-foreground">{methodLabels[p.payment_method] || '-'}</span>
                  </div>
                  {isAdmin && (
                    <button onClick={() => openEditPayment(p)} className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-navy">
                      <Edit2 size={14} />
                    </button>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  <span>{t('dueMonth')}:</span> {showDueMonths(p.due_months, isAr) || '-'}
                </div>
                {p.notes && (
                  <p className="text-xs text-muted-foreground mt-2 truncate">{p.notes}</p>
                )}
              </div>
            );
          })
        )}
      </div>
      {/* Edit Payment Dialog */}
      <Dialog open={editPaymentOpen} onOpenChange={setEditPaymentOpen}>
        <DialogContent className="max-w-md font-cairo max-h-[90vh] overflow-y-auto" dir={isAr ? 'rtl' : 'ltr'}>
          <DialogHeader>
            <DialogTitle>{isAr ? 'تعديل الدفعة' : 'Edit Payment'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'اسم المستأجر' : 'Tenant Name'}</Label>
              <Input value={paymentForm.tenant_name || ''} onChange={e => setPaymentForm(p => ({ ...p, tenant_name: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'المبلغ (AED)' : 'Amount (AED)'}</Label>
              <Input type="number" value={paymentForm.amount || ''} onChange={e => setPaymentForm(p => ({ ...p, amount: e.target.value }))} />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-sm">{isAr ? 'الأشهر المستحقة' : 'Due Months'}</Label>
              <DueMonthsPicker value={paymentForm.due_months || ''} onChange={v => setPaymentForm(p => ({ ...p, due_months: v }))}
                table="re_payments" unitNumber={editingPayment?.unit_number} excludeId={editingPayment?.id} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'تاريخ الدفع' : 'Payment Date'}</Label>
              <Input type="date" value={paymentForm.payment_date || ''} onChange={e => setPaymentForm(p => ({ ...p, payment_date: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'طريقة الدفع' : 'Payment Method'}</Label>
              <Select value={paymentForm.payment_method || 'bank_transfer'} onValueChange={v => setPaymentForm(p => ({ ...p, payment_method: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">{t('cash')}</SelectItem>
                  <SelectItem value="bank_transfer">{t('bank_transfer')}</SelectItem>
                  <SelectItem value="cheque">{t('cheque')}</SelectItem>
                  <SelectItem value="other">{t('other')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'الحالة' : 'Status'}</Label>
              <Select value={paymentForm.status || 'paid'} onValueChange={v => setPaymentForm(p => ({ ...p, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="paid">{t('paid')}</SelectItem>
                  <SelectItem value="pending">{t('pending')}</SelectItem>
                  <SelectItem value="late">{t('late')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'رقم الإيصال' : 'Receipt No.'}</Label>
              <Input value={paymentForm.receipt_number || ''} onChange={e => setPaymentForm(p => ({ ...p, receipt_number: e.target.value }))} />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-sm">{isAr ? 'ملاحظات' : 'Notes'}</Label>
              <Input value={paymentForm.notes || ''} onChange={e => setPaymentForm(p => ({ ...p, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditPaymentOpen(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={handleSavePayment} disabled={savingPayment} style={{ backgroundColor: '#1B2B4B' }}>
              {savingPayment ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ التعديلات' : 'Save Changes')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {chooserDialog}

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className=" max-h-[90vh] overflow-y-auto font-cairo" dir={isAr ? 'rtl' : 'ltr'}>
          <DialogHeader>
            <DialogTitle>
              {editMode === 'renew'
                ? (isAr ? `تجديد عقد الوحدة ${unit?.unit_number}` : `Renew unit ${unit?.unit_number}`)
                : (isAr ? `تعديل الوحدة ${unit?.unit_number}` : `Edit unit ${unit?.unit_number}`)}
            </DialogTitle>
          </DialogHeader>
          {editMode === 'renew' && (
            <p className="text-xs leading-relaxed rounded-xl px-3 py-2.5"
              style={{ backgroundColor: 'rgba(42,157,143,0.07)', border: '1px solid rgba(42,157,143,0.25)', color: '#1F7A70' }}>
              {isAr ? 'أدخل تاريخي العقد الجديد وقيمته وصورته. يُحفظ العقد الحالي في أرشيف الوحدة تلقائياً عند الحفظ.' : 'Enter the new contract dates, rent and image. The current contract is archived automatically on save.'}
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
            {[
              { label: isAr ? 'اسم المستأجر' : 'Tenant Name', key: 'tenant_name', type: 'text' },
              { label: isAr ? 'الجنسية' : 'Nationality', key: 'nationality', type: 'text' },
              { label: isAr ? 'الإيجار السنوي (AED)' : 'Annual Rent (AED)', key: 'annual_rent', type: 'number' },
              { label: isAr ? 'التأمين' : 'Insurance', key: 'insurance', type: 'text' },
              { label: isAr ? 'رقم المالك' : 'Owner Phone', key: 'owner_phone', type: 'tel' },
              { label: isAr ? 'بداية العقد' : 'Contract Start', key: 'contract_start', type: 'date' },
              { label: isAr ? 'نهاية العقد' : 'Contract End', key: 'contract_end', type: 'date' },
              { label: isAr ? 'خطة الدفع' : 'Payment Plan', key: 'payment_plan', type: 'text' },
              { label: isAr ? 'الطابق' : 'Floor', key: 'floor', type: 'text' },
            ].map(f => (
              <div key={f.key} className="space-y-1.5">
                <Label className="text-sm">{f.label}</Label>
                {f.type === 'tel' ? (
                  <PhoneInput value={form[f.key] || ''} onChange={v => setForm(p => ({ ...p, [f.key]: v }))} />
                ) : (
                  <Input type={f.type} value={form[f.key] || ''} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} className="text-sm" />
                )}
              </div>
            ))}
            <div className="space-y-1.5">
              <Label className="text-sm">{isAr ? 'الحالة' : 'Status'}</Label>
              <Select value={form.status} onValueChange={v => setForm(p => ({ ...p, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="occupied">{isAr ? 'مأجرة' : 'Occupied'}</SelectItem>
                  <SelectItem value="vacant">{isAr ? 'شاغرة' : 'Vacant'}</SelectItem>
                  <SelectItem value="maintenance">{isAr ? 'صيانة' : 'Maintenance'}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-sm">{isAr ? 'ملاحظات' : 'Notes'}</Label>
              <Input value={form.notes || ''} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-sm">{isAr ? 'صورة العقد' : 'Contract Image'}</Label>
              <AttachmentsField value={form.contract_image_url || ''} onChange={v => setForm(p => ({ ...p, contract_image_url: v }))} kind="proof" />
            </div>
          </div>
          {saveError && (
            <p className="text-xs font-medium px-3 py-2 rounded-lg" style={{ backgroundColor: 'rgba(230,57,70,0.08)', color: '#E63946' }}>
              {saveError}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setEditOpen(false)}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
            <Button onClick={handleSave} disabled={saving} style={{ backgroundColor: '#1B2B4B' }}>
              {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ التعديلات' : 'Save Changes')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}