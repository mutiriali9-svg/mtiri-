import { BellRing } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PAYMENT_PLANS } from '@/utils/alertAccrual';
import { suggestedAmount } from '@/utils/unitAlert';

export default function UnitAlertFields({ value, onChange, annualRent, isAr, linked, locked }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const changePlan = (plan) => set({ plan, amount: linked ? value.amount : (suggestedAmount(annualRent, plan) || value.amount) });

  return (
    <div className="sm:col-span-2 rounded-xl p-3 space-y-3" style={{ backgroundColor: 'rgba(201,168,76,0.06)', border: '1px solid rgba(201,168,76,0.25)' }}>
      <div className="flex items-center gap-2">
        <BellRing size={15} style={{ color: '#C9A84C' }} />
        <p className="text-sm font-bold" style={{ color: '#1B2B4B' }}>{isAr ? 'طريقة الدفع والتنبيه' : 'Payment plan and alert'}</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">{isAr ? 'طريقة الدفع' : 'Payment plan'}</Label>
          <Select value={value.plan} onValueChange={changePlan} disabled={locked}>
            <SelectTrigger className="text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PAYMENT_PLANS.map(p => <SelectItem key={p.value} value={p.value}>{isAr ? p.label.ar : p.label.en}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{isAr ? 'مبلغ الدفعة' : 'Installment amount'}</Label>
          <Input type="number" inputMode="decimal" min="0" value={value.amount} disabled={locked}
            onChange={e => set({ amount: e.target.value })}
            placeholder={suggestedAmount(annualRent, value.plan) || '0'} className="text-sm" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{isAr ? 'تاريخ أول دفعة' : 'First due date'}</Label>
          <Input type="date" value={value.date} disabled={locked}
            onChange={e => set({ date: e.target.value })} className="text-sm" />
        </div>
      </div>
      <p className="text-[11px]" style={{ color: '#64748B' }}>
        {locked
          ? (isAr ? 'تعديل التنبيه للمالك وحده.' : 'Only the owner can change the alert.')
          : linked
            ? (isAr ? 'مرتبط بتنبيه الوحدة في التنبيهات الذكية، وأي تعديل هنا يُحفظ فيه.' : 'Linked to the unit alert in Smart Alerts; changes here are saved to it.')
            : (isAr ? 'يُنشأ تنبيه الدفع في التنبيهات الذكية تلقائياً عند الحفظ.' : 'A payment alert is created in Smart Alerts when you save.')}
      </p>
    </div>
  );
}
