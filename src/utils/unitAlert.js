import { base44 } from '@/api/base44Client';
import { PAYMENT_PLANS } from '@/utils/alertAccrual';

export const emptyPlan = { plan: 'monthly', amount: '', date: '' };

export const planLabel = (value, isAr = true) => {
  const p = PAYMENT_PLANS.find(x => x.value === value);
  return p ? (isAr ? p.label.ar : p.label.en) : '';
};

export const suggestedAmount = (annualRent, plan) => {
  const annual = Number(annualRent) || 0;
  if (!annual) return '';
  const p = PAYMENT_PLANS.find(x => x.value === plan) || PAYMENT_PLANS[0];
  const perYear = p.days ? 5 : 12 / p.months;
  return String(Math.round((annual / perYear) * 100) / 100);
};

export const activeAlertOf = (alerts, unitNumber) => (alerts || [])
  .filter(a => String(a.unit_number) === String(unitNumber) && a.status !== 'paid')
  .sort((a, b) => String(b.alert_date || '').localeCompare(String(a.alert_date || '')))[0] || null;

export const planFromAlert = (alert, unit) => alert
  ? { plan: alert.payment_plan || 'monthly', amount: String(alert.original_amount ?? ''), date: alert.alert_date || '' }
  : { ...emptyPlan, date: unit?.contract_start || '' };

export async function syncUnitAlert({ unit, plan, alerts, propertyType, canEditExisting }) {
  if (!unit?.tenant_name || unit.status === 'vacant') return null;
  const amount = Number(plan?.amount) || 0;
  if (!plan?.plan || amount <= 0) return null;
  const today = new Date().toISOString().split('T')[0];
  const date = plan.date || unit.contract_start || today;
  const existing = activeAlertOf(alerts, unit.unit_number);

  if (existing) {
    if (!canEditExisting) return null;
    const patch = {};
    if (existing.tenant_name !== unit.tenant_name) patch.tenant_name = unit.tenant_name;
    if ((existing.payment_plan || 'monthly') !== plan.plan) patch.payment_plan = plan.plan;
    const oldAmount = Number(existing.original_amount) || 0;
    if (oldAmount !== amount) {
      patch.original_amount = amount;
      const remaining = Number(existing.remaining_balance ?? oldAmount);
      patch.remaining_balance = Math.max(0, remaining + (amount - oldAmount));
    }
    if (existing.alert_date !== date) {
      patch.alert_date = date;
      patch.status = date <= today ? 'overdue' : 'active';
    }
    if (!Object.keys(patch).length) return existing;
    await base44.entities.PaymentAlert.update(existing.id, patch);
    return { ...existing, ...patch };
  }

  return base44.entities.PaymentAlert.create({
    unit_number: unit.unit_number,
    tenant_name: unit.tenant_name,
    property_type: propertyType,
    alert_date: date,
    original_amount: amount,
    remaining_balance: amount,
    payment_plan: plan.plan,
    description: '',
    status: date <= today ? 'overdue' : 'active',
  });
}

const shiftDue = (date, plan, k) => {
  const p = PAYMENT_PLANS.find(x => x.value === plan) || PAYMENT_PLANS[0];
  const d = new Date(`${date}T00:00:00Z`);
  if (p.days) d.setUTCDate(d.getUTCDate() - p.days * k);
  else d.setUTCMonth(d.getUTCMonth() - p.months * k);
  return d.toISOString().slice(0, 10);
};

export function alertCredit(alert, paidInCycle, today = new Date().toISOString().split('T')[0]) {
  if (!alert?.alert_date || alert.alert_date <= today) return 0;
  const amount = Number(alert.original_amount) || 0;
  let ahead = 0;
  while (ahead < 60 && shiftDue(alert.alert_date, alert.payment_plan, ahead + 1) > today) ahead += 1;
  return Math.round((ahead * amount + Math.max(0, Number(paidInCycle) || 0)) * 100) / 100;
}
