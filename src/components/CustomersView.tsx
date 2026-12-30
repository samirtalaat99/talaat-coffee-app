import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronLeft,
  Copy,
  Edit3,
  Phone,
  Plus,
  ReceiptText,
  Scale,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  Customer,
  DebtEntryType,
  DebtLedgerEntry,
  Invoice,
  PaymentMethod,
} from '../types';
import {
  buildWhatsAppInvoiceText,
  copyTextSafely,
  formatDateAr,
  formatDateTimeAr,
  formatMoney,
  formatQty,
  normalizeArabicSearch,
  roundNum,
} from '../utils/format';
import { BottomSheet } from './BottomSheet';

interface CustomersViewProps {
  customers: Customer[];
  invoices: Invoice[];
  debtLedger: DebtLedgerEntry[];
  onAddCustomer: (data: {
    name: string;
    phone: string;
    area: string;
    notes: string;
    openingDebt: number;
  }) => Customer;
  onUpdateCustomer: (
    customerId: string,
    data: { name: string; phone: string; area: string; notes: string }
  ) => void;
  onDeleteCustomer: (customerId: string) => void;
  onRecordPayment: (
    customerId: string,
    amount: number,
    method: PaymentMethod,
    reason: string
  ) => void;
  onAdjustDebt: (
    customerId: string,
    mode: Exclude<DebtEntryType, 'payment'>,
    amount: number,
    reason: string
  ) => void;
  onDeleteDebtEntry: (entryId: string, revertBalance: boolean) => void;
  onStartSaleForCustomer: (customerId: string) => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'نقدي',
  'فودافون كاش',
  'إنستاباي',
  'تحويل بنكي',
];

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  invoices,
  debtLedger,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onRecordPayment,
  onAdjustDebt,
  onDeleteDebtEntry,
  onStartSaleForCustomer,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'debt' | 'clear'>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [copiedInvId, setCopiedInvId] = useState<string | null>(null);

  // Add/Edit customer modal
  const [custSheetOpen, setCustSheetOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cArea, setCArea] = useState('');
  const [cNotes, setCNotes] = useState('');
  const [cOpeningDebt, setCOpeningDebt] = useState('0');
  const [confirmDeleteCustomer, setConfirmDeleteCustomer] = useState<Customer | null>(null);

  // Payment modal
  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('نقدي');
  const [payNote, setPayNote] = useState('');

  // Manual debt adjustment modal
  const [adjustSheetOpen, setAdjustSheetOpen] = useState(false);
  const [adjustMode, setAdjustMode] =
    useState<Exclude<DebtEntryType, 'payment'>>('adjustment_add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');

  // Delete debt entry modal
  const [deletingDebtEntry, setDeletingDebtEntry] = useState<DebtLedgerEntry | null>(null);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const totalDebt = useMemo(
    () =>
      roundNum(
        customers.reduce((s, c) => s + (c.debtBalance > 0 ? c.debtBalance : 0), 0),
        2
      ),
    [customers]
  );

  const debtorsCount = useMemo(
    () => customers.filter((c) => c.debtBalance > 0).length,
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = normalizeArabicSearch(search);
    return customers
      .filter((c) => {
        if (filter === 'debt' && c.debtBalance <= 0) return false;
        if (filter === 'clear' && c.debtBalance > 0) return false;
        if (!q) return true;
        return (
          normalizeArabicSearch(c.name).includes(q) ||
          normalizeArabicSearch(c.area).includes(q) ||
          normalizeArabicSearch(c.notes).includes(q) ||
          c.phone.includes(q)
        );
      })
      .sort((a, b) => b.debtBalance - a.debtBalance);
  }, [customers, search, filter]);

  const lastOrderByCustomer = useMemo(() => {
    const map = new Map<string, string>();
    for (const inv of invoices) {
      const existing = map.get(inv.customerId);
      if (!existing || inv.createdAt > existing) {
        map.set(inv.customerId, inv.createdAt);
      }
    }
    return map;
  }, [invoices]);

  const customerInvoices = useMemo(() => {
    if (!selectedCustomer) return [];
    return invoices
      .filter((inv) => inv.customerId === selectedCustomer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [invoices, selectedCustomer]);

  const customerDebtHistory = useMemo(() => {
    if (!selectedCustomer) return [];
    return debtLedger
      .filter((d) => d.customerId === selectedCustomer.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [debtLedger, selectedCustomer]);

  const openAddCustomer = () => {
    setEditingCustomer(null);
    setCName('');
    setCPhone('');
    setCArea('');
    setCNotes('');
    setCOpeningDebt('0');
    setCustSheetOpen(true);
  };

  const openEditCustomer = (cust: Customer) => {
    setEditingCustomer(cust);
    setCName(cust.name);
    setCPhone(cust.phone);
    setCArea(cust.area);
    setCNotes(cust.notes);
    setCOpeningDebt('0');
    setCustSheetOpen(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) return;
    if (editingCustomer) {
      onUpdateCustomer(editingCustomer.id, {
        name: cName.trim(),
        phone: cPhone.trim(),
        area: cArea.trim(),
        notes: cNotes.trim(),
      });
    } else {
      const created = onAddCustomer({
        name: cName.trim(),
        phone: cPhone.trim(),
        area: cArea.trim(),
        notes: cNotes.trim(),
        openingDebt: roundNum(Number(cOpeningDebt) || 0, 2),
      });
      setSelectedCustomerId(created.id);
    }
    setCustSheetOpen(false);
  };

  const openPaymentSheet = () => {
    if (!selectedCustomer) return;
    setPayAmount(selectedCustomer.debtBalance > 0 ? String(selectedCustomer.debtBalance) : '');
    setPayMethod('نقدي');
    setPayNote('');
    setPaymentSheetOpen(true);
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    onRecordPayment(
      selectedCustomer.id,
      roundNum(amt, 2),
      payMethod,
      payNote.trim() || `سداد ${payMethod}`
    );
    setPaymentSheetOpen(false);
  };

  const openAdjustSheet = () => {
    setAdjustMode('adjustment_add');
    setAdjustAmount('');
    setAdjustReason('');
    setAdjustSheetOpen(true);
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = Number(adjustAmount);
    if (!Number.isFinite(amt) || amt < 0 || !adjustReason.trim()) return;
    if (adjustMode !== 'adjustment_set' && amt === 0) return;
    onAdjustDebt(selectedCustomer.id, adjustMode, roundNum(amt, 2), adjustReason.trim());
    setAdjustSheetOpen(false);
  };

  const handleCopyInvoice = async (inv: Invoice, cust: Customer) => {
    const ok = await copyTextSafely(buildWhatsAppInvoiceText(inv, cust));
    if (ok) {
      setCopiedInvId(inv.id);
      setTimeout(() => setCopiedInvId((prev) => (prev === inv.id ? null : prev)), 2200);
    }
  };

  const renderDebtBadge = (balance: number) => {
    if (balance > 0) {
      return (
        <span className="inline-flex flex-col items-end rounded-xl border border-[#A6342A]/30 bg-[#A6342A]/10 px-2.5 py-1 text-left">
          <span className="font-mono text-sm font-semibold leading-tight text-[#8B271E] tabular-nums">
            {formatMoney(balance)} ج.م
          </span>
          <span className="text-[11px] font-bold text-[#A6342A]">مديونية</span>
        </span>
      );
    }
    if (balance < 0) {
      return (
        <span className="inline-flex flex-col items-end rounded-xl border border-[#2E6647]/30 bg-[#2E6647]/10 px-2.5 py-1 text-left">
          <span className="font-mono text-sm font-semibold leading-tight text-[#2E6647] tabular-nums">
            {formatMoney(Math.abs(balance))} ج.م
          </span>
          <span className="text-[11px] font-bold text-[#2E6647]">رصيد دائن</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-xl border border-[#2E6647]/25 bg-[#2E6647]/8 px-2.5 py-1.5 text-xs font-bold text-[#2E6647]">
        خالص
      </span>
    );
  };

  const getDebtEntryLabel = (type: DebtEntryType) => {
    switch (type) {
      case 'payment':
        return 'سداد';
      case 'adjustment_add':
        return 'زيادة مديونية';
      case 'adjustment_sub':
        return 'خصم مديونية';
      case 'adjustment_set':
        return 'تعديل رصيد مباشر';
    }
  };

  // Profile Panel Content (used both full-screen on mobile and side-by-side on desktop)
  const renderProfileContent = (cust: Customer) => {
    const totalPurchased = roundNum(
      customerInvoices.reduce((s, inv) => s + inv.netTotal, 0),
      2
    );
    const totalPaidOnInvoices = roundNum(
      customerInvoices.reduce((s, inv) => s + inv.paidAmount, 0),
      2
    );

    return (
      <div className="space-y-4">
        {/* Back button on mobile */}
        <button
          type="button"
          onClick={() => setSelectedCustomerId(null)}
          className="flex min-h-[42px] items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-[#4A2B1D] hover:bg-[#EFE8DF] lg:hidden"
        >
          <ArrowRight className="h-4 w-4" />
          العودة لقائمة العملاء
        </button>

        {/* Customer Header Card */}
        <section className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-[#241710] leading-snug">
                {cust.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B5344]">
                {cust.area && <span>{cust.area}</span>}
                {cust.area && cust.phone && <span aria-hidden="true">·</span>}
                {cust.phone && (
                  <a
                    href={`tel:${cust.phone}`}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-[#4A2B1D] underline-offset-2 hover:underline"
                    dir="ltr"
                  >
                    <Phone className="h-3 w-3" />
                    {cust.phone}
                  </a>
                )}
              </div>
              {cust.notes && (
                <p className="mt-2 text-xs text-[#6B5344]">{cust.notes}</p>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => openEditCustomer(cust)}
                aria-label="تعديل بيانات العميل"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#6B5344] hover:bg-[#F7F3EE] hover:text-[#241710]"
              >
                <Edit3 className="h-4 w-4" />
              </button>
              {cust.id !== 'cust_walkin' && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCustomer(cust)}
                  aria-label="حذف العميل"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#A6342A] hover:bg-[#A6342A]/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStartSaleForCustomer(cust.id)}
            className="mt-3.5 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#4A2B1D]/25 bg-[#FAF6F1] text-sm font-bold text-[#4A2B1D] hover:bg-[#EFE8DF] active:scale-[0.99] transition"
          >
            <ReceiptText className="h-4 w-4" />
            إنشاء فاتورة جديدة لهذا العميل
          </button>
        </section>

        {/* A) Debt Section (المديونية) */}
        <section className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#241710]">المديونية</h3>
              <p className="text-xs text-[#6B5344]">
                إجمالي المشتريات: {formatMoney(totalPurchased)} · المدفوع بالفواتير:{' '}
                {formatMoney(totalPaidOnInvoices)} ج.م
              </p>
            </div>
            <div className="text-left shrink-0">
              <div
                className={`font-mono text-2xl font-semibold tabular-nums leading-none ${
                  cust.debtBalance > 0
                    ? 'text-[#A6342A]'
                    : cust.debtBalance < 0
                    ? 'text-[#2E6647]'
                    : 'text-[#2E6647]'
                }`}
              >
                {formatMoney(Math.abs(cust.debtBalance))}
              </div>
              <div className="mt-1 text-xs font-bold text-[#6B5344]">
                {cust.debtBalance > 0
                  ? 'ج.م عليه'
                  : cust.debtBalance < 0
                  ? 'ج.م له'
                  : 'خالص (لا توجد مديونية)'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={openPaymentSheet}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#2E6647] text-sm font-bold text-[#FFFFFF] hover:bg-[#255239] active:scale-[0.98] transition"
            >
              <Banknote className="h-5 w-5" />
              تسجيل سداد
            </button>
            <button
              type="button"
              onClick={openAdjustSheet}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-sm font-bold text-[#241710] hover:bg-[#EFE8DF] active:scale-[0.98] transition"
            >
              <Scale className="h-4 w-4" />
              تعديل المديونية
            </button>
          </div>

          {/* Debt Ledger (Payments & Manual Adjustments) */}
          {customerDebtHistory.length > 0 && (
            <div className="border-t border-[#EFE8DF] pt-3">
              <h4 className="mb-2 text-xs font-bold text-[#6B5344]">
                سجل السداد والتعديلات ({customerDebtHistory.length})
              </h4>
              <div className="divide-y divide-[#F0E8DE] rounded-xl border border-[#EFE8DF] bg-[#FAF6F1]">
                {customerDebtHistory.map((entry) => {
                  const reduces = entry.delta < 0;
                  return (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-2 p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs font-bold text-[#241710]">
                          <span>{getDebtEntryLabel(entry.type)}</span>
                          {entry.method && (
                            <>
                              <span aria-hidden="true" className="text-[#B7A695]">
                                ·
                              </span>
                              <span className="text-[#6B5344]">{entry.method}</span>
                            </>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-[#4A2B1D]">
                          {entry.reason}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6B5344]">
                          {formatDateTimeAr(entry.createdAt)}
                        </div>
                      </div>

                      <div className="flex items-start gap-1.5 shrink-0">
                        <div className="text-left">
                          <div
                            className={`font-mono text-sm font-semibold tabular-nums ${
                              reduces ? 'text-[#2E6647]' : 'text-[#A6342A]'
                            }`}
                            dir="ltr"
                          >
                            {entry.delta > 0 ? `+${formatMoney(entry.delta)}` : formatMoney(entry.delta)}
                          </div>
                          <div
                            className="font-mono text-[10px] text-[#6B5344] tabular-nums"
                            dir="ltr"
                          >
                            {formatMoney(entry.beforeBalance)} → {formatMoney(entry.afterBalance)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDeletingDebtEntry(entry)}
                          aria-label="حذف الحركة"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A6342A] hover:bg-[#A6342A]/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* B) Goods History (البضاعة المستلمة بالتاريخ) */}
        <section className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-4 space-y-3">
          <div className="flex items-baseline justify-between">
            <h3 className="text-base font-bold text-[#241710]">
              البضاعة المستلمة بالتاريخ
            </h3>
            <span className="text-xs text-[#6B5344] tabular-nums">
              {customerInvoices.length} فاتورة
            </span>
          </div>

          {customerInvoices.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#6B5344]">
              لا توجد فواتير مسجلة لهذا العميل بعد.
            </p>
          ) : (
            <div className="space-y-3">
              {customerInvoices.map((inv) => {
                const isCopied = copiedInvId === inv.id;
                return (
                  <article
                    key={inv.id}
                    className="rounded-xl border border-[#EFE8DF] bg-[#FAF6F1] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-[#4A2B1D] tabular-nums">
                            #{inv.invoiceNumber}
                          </span>
                          <span className="text-xs text-[#6B5344]">
                            {formatDateTimeAr(inv.createdAt)}
                          </span>
                        </div>
                      </div>
                      <div className="font-mono text-base font-semibold text-[#241710] tabular-nums shrink-0">
                        {formatMoney(inv.netTotal)}{' '}
                        <span className="font-sans text-[11px] text-[#6B5344]">ج.م</span>
                      </div>
                    </div>

                    {/* Line items */}
                    <div className="mt-2.5 divide-y divide-[#EFE8DF] rounded-lg bg-[#FFFFFF] border border-[#EFE8DF] px-3">
                      {inv.items.map((it, idx) => (
                        <div
                          key={`${it.itemId}_${idx}`}
                          className="flex items-center justify-between py-1.5 text-xs"
                        >
                          <span className="font-bold text-[#241710]">
                            {it.name}{' '}
                            <span className="font-mono font-semibold text-[#6B5344]">
                              × {formatQty(it.qty)}
                            </span>
                          </span>
                          <span className="font-mono font-semibold text-[#4A2B1D] tabular-nums">
                            {formatMoney(it.lineTotal)} ج.م
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Totals / Paid vs Credit / Commission */}
                    <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 border border-[#EFE8DF]">
                        <div className="text-[11px] text-[#6B5344]">المدفوع</div>
                        <div className="font-mono font-semibold text-[#2E6647] tabular-nums">
                          {formatMoney(inv.paidAmount)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 border border-[#EFE8DF]">
                        <div className="text-[11px] text-[#6B5344]">الآجل</div>
                        <div
                          className={`font-mono font-semibold tabular-nums ${
                            inv.unpaidAmount > 0 ? 'text-[#A6342A]' : 'text-[#2E6647]'
                          }`}
                        >
                          {formatMoney(inv.unpaidAmount)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#FFFFFF] px-2.5 py-1.5 border border-[#EFE8DF]">
                        <div className="text-[11px] text-[#6B5344]">
                          العمولة ({formatQty(inv.commissionPercent)}%)
                        </div>
                        <div className="font-mono font-semibold text-[#874F0F] tabular-nums">
                          {formatMoney(inv.commissionAmount)}
                        </div>
                      </div>
                    </div>

                    {inv.notes && (
                      <div className="mt-2 text-xs text-[#6B5344]">
                        ملاحظة: {inv.notes}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyInvoice(inv, cust)}
                      className={`mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
                        isCopied
                          ? 'bg-[#2E6647] text-[#FFFFFF]'
                          : 'border border-[#D8C8B8] bg-[#FFFFFF] text-[#4A2B1D] hover:bg-[#EFE8DF]'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          تم النسخ لواتساب
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          نسخ الفاتورة لواتساب
                        </>
                      )}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Customer List Column (hidden on mobile when a profile is open) */}
        <div
          className={`space-y-3 lg:col-span-5 ${
            selectedCustomer ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Debt Summary Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-3.5">
              <div className="text-xs font-semibold text-[#6B5344]">إجمالي المديونيات</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="font-mono text-2xl font-semibold text-[#A6342A] tabular-nums">
                  {formatMoney(totalDebt)}
                </span>
                <span className="text-xs text-[#6B5344]">ج.م</span>
              </div>
            </div>
            <div className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-3.5">
              <div className="text-xs font-semibold text-[#6B5344]">عملاء عليهم رصيد</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="font-mono text-2xl font-semibold text-[#241710] tabular-nums">
                  {debtorsCount}
                </span>
                <span className="text-xs text-[#6B5344]">من {customers.length}</span>
              </div>
            </div>
          </div>

          {/* Search & Add Button */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5344]" />
              <input
                type="search"
                placeholder="بحث عن عميل..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FFFFFF] pr-10 pl-3 text-sm text-[#241710] focus:border-[#4A2B1D] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={openAddCustomer}
              className="flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-[#4A2B1D] px-4 text-sm font-bold text-[#FFFFFF] hover:bg-[#351E14] active:scale-[0.98] whitespace-nowrap transition"
            >
              <UserPlus className="h-4 w-4" />
              إضافة
            </button>
          </div>

          {/* Filters */}
          <div className="inline-flex items-center gap-1 rounded-xl bg-[#EFE8DF] p-1">
            {(
              [
                ['all', `الكل (${customers.length})`],
                ['debt', `مديونية (${debtorsCount})`],
                ['clear', `خالص (${customers.length - debtorsCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[38px] rounded-lg px-3 text-xs font-bold whitespace-nowrap transition ${
                  filter === key
                    ? 'bg-[#FFFFFF] text-[#241710] shadow-xs'
                    : 'text-[#6B5344]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* List */}
          {filteredCustomers.length === 0 ? (
            <div className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-8 text-center">
              <p className="text-sm font-semibold text-[#6B5344]">
                لا يوجد عملاء مطابقون للبحث.
              </p>
              <button
                type="button"
                onClick={openAddCustomer}
                className="mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#4A2B1D] px-4 text-xs font-bold text-[#FFFFFF]"
              >
                <Plus className="h-4 w-4" />
                إضافة عميل جديد
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DF] overflow-hidden rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF]">
              {filteredCustomers.map((c) => {
                const lastOrder = lastOrderByCustomer.get(c.id);
                const active = selectedCustomerId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCustomerId(c.id)}
                    className={`flex min-h-[72px] w-full items-center justify-between gap-3 px-4 py-3 text-right transition ${
                      active ? 'bg-[#EFE8DF]/70' : 'hover:bg-[#FAF6F1]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-base font-bold text-[#241710]">
                        {c.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#6B5344]">
                        {c.area && <span>{c.area}</span>}
                        {c.area && lastOrder && <span aria-hidden="true">·</span>}
                        {lastOrder ? (
                          <span>آخر فاتورة: {formatDateAr(lastOrder)}</span>
                        ) : (
                          !c.area && <span>لا توجد فواتير بعد</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {renderDebtBadge(c.debtBalance)}
                      <ChevronLeft className="h-4 w-4 text-[#B7A695]" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Customer Profile Column */}
        <div
          className={`lg:col-span-7 ${
            selectedCustomer ? 'block' : 'hidden lg:block'
          }`}
        >
          {selectedCustomer ? (
            renderProfileContent(selectedCustomer)
          ) : (
            <div className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-12 text-center">
              <p className="text-base font-bold text-[#241710]">
                اختر عميلاً لعرض ملفه
              </p>
              <p className="mt-1 text-sm text-[#6B5344]">
                يمكنك متابعة المديونية، تسجيل السداد، ومراجعة سجل البضاعة المستلمة بالتاريخ.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Customer Sheet */}
      <BottomSheet
        open={custSheetOpen}
        onClose={() => setCustSheetOpen(false)}
        title={editingCustomer ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              form="cust-form"
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
            >
              {editingCustomer ? 'حفظ التعديلات' : 'إضافة العميل'}
            </button>
            <button
              type="button"
              onClick={() => setCustSheetOpen(false)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <form id="cust-form" onSubmit={handleSaveCustomer} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-sm font-bold text-[#241710]">
              اسم العميل *
            </label>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="مثال: قهوة النور"
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-bold text-[#241710]">
                رقم الهاتف
              </label>
              <input
                type="tel"
                value={cPhone}
                onChange={(e) => setCPhone(e.target.value)}
                placeholder="010..."
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-bold text-[#241710]">
                المنطقة / العنوان
              </label>
              <input
                type="text"
                value={cArea}
                onChange={(e) => setCArea(e.target.value)}
                placeholder="مثال: وسط البلد"
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
          </div>

          {!editingCustomer && (
            <div>
              <label className="mb-1 block text-sm font-bold text-[#241710]">
                مديونية سابقة افتتاحية (ج.م)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={cOpeningDebt}
                onChange={(e) => setCOpeningDebt(e.target.value)}
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-base font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-bold text-[#241710]">
              ملاحظات
            </label>
            <textarea
              rows={2}
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="مواعيد التوزيع أو نوع التحميص المفضل..."
              className="w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] p-3 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
        </form>
      </BottomSheet>

      {/* Record Payment Sheet */}
      <BottomSheet
        open={paymentSheetOpen}
        onClose={() => setPaymentSheetOpen(false)}
        title="تسجيل سداد"
        subtitle={
          selectedCustomer
            ? `${selectedCustomer.name} · المديونية الحالية: ${formatMoney(
                selectedCustomer.debtBalance
              )} ج.م`
            : undefined
        }
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              form="payment-form"
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#2E6647] text-sm font-bold text-[#FFFFFF]"
            >
              تأكيد السداد
            </button>
            <button
              type="button"
              onClick={() => setPaymentSheetOpen(false)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        {selectedCustomer && (
          <form id="payment-form" onSubmit={handlePaymentSubmit} className="space-y-4">
            {selectedCustomer.debtBalance > 0 && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayAmount(String(selectedCustomer.debtBalance))}
                  className="min-h-[42px] rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-xs font-bold text-[#241710] hover:bg-[#EFE8DF]"
                >
                  كامل المديونية ({formatMoney(selectedCustomer.debtBalance)})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPayAmount(String(roundNum(selectedCustomer.debtBalance / 2, 2)))
                  }
                  className="min-h-[42px] rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-xs font-bold text-[#241710] hover:bg-[#EFE8DF]"
                >
                  نصف المبلغ ({formatMoney(roundNum(selectedCustomer.debtBalance / 2, 2))})
                </button>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                المبلغ المسدد (ج.م)
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                placeholder="أدخل المبلغ"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-lg font-semibold text-[#241710] focus:border-[#2E6647] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                طريقة السداد
              </label>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`min-h-[44px] rounded-xl border text-sm font-bold transition ${
                      payMethod === m
                        ? 'border-[#4A2B1D] bg-[#4A2B1D] text-[#FFFFFF]'
                        : 'border-[#E2D6C8] bg-[#FAF6F1] text-[#241710]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                ملاحظة (اختياري)
              </label>
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="مثال: دفعة من الحساب مع المندوب"
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Manual Debt Adjustment Sheet */}
      <BottomSheet
        open={adjustSheetOpen}
        onClose={() => setAdjustSheetOpen(false)}
        title="تعديل المديونية يدوياً"
        subtitle={
          selectedCustomer
            ? `${selectedCustomer.name} · الرصيد الحالي: ${formatMoney(
                selectedCustomer.debtBalance
              )} ج.م`
            : undefined
        }
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              form="adjust-debt-form"
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
            >
              حفظ التعديل
            </button>
            <button
              type="button"
              onClick={() => setAdjustSheetOpen(false)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <form id="adjust-debt-form" onSubmit={handleAdjustSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EFE8DF] p-1">
            {(
              [
                ['adjustment_add', 'زيادة (+)'],
                ['adjustment_sub', 'تخفيض (−)'],
                ['adjustment_set', 'تعيين رصيد'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setAdjustMode(mode)}
                className={`min-h-[40px] rounded-lg text-xs font-bold transition ${
                  adjustMode === mode
                    ? 'bg-[#FFFFFF] text-[#241710] shadow-xs'
                    : 'text-[#6B5344]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-bold text-[#241710]">
              {adjustMode === 'adjustment_set' ? 'الرصيد الجديد (ج.م)' : 'المبلغ (ج.م)'}
            </label>
            <input
              type="number"
              step="any"
              min="0"
              required
              value={adjustAmount}
              onChange={(e) => setAdjustAmount(e.target.value)}
              placeholder="0"
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-lg font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-bold text-[#241710]">
              السبب (مطلوب) *
            </label>
            <input
              type="text"
              required
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="مثال: مرتجع عبوات، خصم خاص، تسوية حساب قديم"
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
        </form>
      </BottomSheet>

      {/* Delete Debt Ledger Entry Sheet */}
      <BottomSheet
        open={!!deletingDebtEntry}
        onClose={() => setDeletingDebtEntry(null)}
        title="حذف حركة مديونية"
      >
        {deletingDebtEntry && (
          <div className="space-y-3">
            <p className="text-sm text-[#4A2B1D]">
              هل تريد عكس أثر هذه الحركة (
              <span className="font-mono font-semibold" dir="ltr">
                {deletingDebtEntry.delta > 0 ? '+' : ''}
                {formatMoney(deletingDebtEntry.delta)} ج.م
              </span>
              ) على مديونية العميل أم حذف السجل فقط؟
            </p>
            <button
              type="button"
              onClick={() => {
                onDeleteDebtEntry(deletingDebtEntry.id, true);
                setDeletingDebtEntry(null);
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-[#A6342A] text-sm font-bold text-[#FFFFFF]"
            >
              حذف وعكس المبلغ على المديونية
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteDebtEntry(deletingDebtEntry.id, false);
                setDeletingDebtEntry(null);
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-sm font-bold text-[#241710]"
            >
              حذف السجل فقط
            </button>
            <button
              type="button"
              onClick={() => setDeletingDebtEntry(null)}
              className="flex h-12 w-full items-center justify-center rounded-xl text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Delete Customer Confirm Sheet */}
      <BottomSheet
        open={!!confirmDeleteCustomer}
        onClose={() => setConfirmDeleteCustomer(null)}
        title="حذف العميل"
        subtitle={confirmDeleteCustomer?.name}
      >
        {confirmDeleteCustomer && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[#4A2B1D]">
              سيتم حذف العميل من القائمة. الفواتير التاريخية ستظل محفوظة في سجل المبيعات باسمه.
            </p>
            <button
              type="button"
              onClick={() => {
                onDeleteCustomer(confirmDeleteCustomer.id);
                if (selectedCustomerId === confirmDeleteCustomer.id) {
                  setSelectedCustomerId(null);
                }
                setConfirmDeleteCustomer(null);
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-[#A6342A] text-sm font-bold text-[#FFFFFF]"
            >
              تأكيد حذف العميل
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteCustomer(null)}
              className="flex h-12 w-full items-center justify-center rounded-xl text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
