import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Minus,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  Customer,
  InventoryItem,
  Invoice,
  PouchItemId,
  SaleLineItem,
} from '../types';
import {
  buildWhatsAppInvoiceText,
  copyTextSafely,
  formatDateTimeAr,
  formatMoney,
  formatQty,
  normalizeArabicSearch,
  roundNum,
} from '../utils/format';
import { BottomSheet } from './BottomSheet';

interface SalesViewProps {
  inventory: InventoryItem[];
  customers: Customer[];
  invoices: Invoice[];
  onCreateInvoice: (payload: {
    customerId: string;
    items: SaleLineItem[];
    subtotal: number;
    commissionPercent: number;
    commissionAmount: number;
    commissionDeducted: boolean;
    netTotal: number;
    paidAmount: number;
    unpaidAmount: number;
    stockOverridden: boolean;
    notes: string;
  }) => Invoice;
  onQuickAddCustomer: (data: {
    name: string;
    phone: string;
    area: string;
    notes: string;
    openingDebt: number;
  }) => Customer;
  onDeleteInvoice: (invoiceId: string, revertEffects: boolean) => void;
  preselectedCustomerId?: string | null;
  onClearPreselectedCustomer?: () => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  inventory,
  customers,
  invoices,
  onCreateInvoice,
  onQuickAddCustomer,
  onDeleteInvoice,
  preselectedCustomerId,
  onClearPreselectedCustomer,
}) => {
  const pouches = useMemo(
    () => inventory.filter((i) => i.category === 'pouch'),
    [inventory]
  );

  const [customerId, setCustomerId] = useState<string>(
    () => preselectedCustomerId || customers[0]?.id || ''
  );
  const [qtys, setQtys] = useState<Record<PouchItemId, number>>({
    pouch_100: 0,
    pouch_200: 0,
    pouch_400: 0,
  });
  const [priceOverrides, setPriceOverrides] = useState<Partial<Record<PouchItemId, string>>>({});
  const [commissionEnabled, setCommissionEnabled] = useState<boolean>(true);
  const [commissionPercentStr, setCommissionPercentStr] = useState<string>('5');
  const [commissionDeducted, setCommissionDeducted] = useState<boolean>(true);
  const [paidMode, setPaidMode] = useState<'full' | 'none' | 'custom'>('custom');
  const [paidAmountStr, setPaidAmountStr] = useState<string>('');
  const [allowOverride, setAllowOverride] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  // Sheets
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustArea, setNewCustArea] = useState('');

  const [lastSavedInvoice, setLastSavedInvoice] = useState<Invoice | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Sync preselected customer when jumped from Customers profile
  React.useEffect(() => {
    if (preselectedCustomerId && customers.some((c) => c.id === preselectedCustomerId)) {
      setCustomerId(preselectedCustomerId);
      onClearPreselectedCustomer?.();
    }
  }, [preselectedCustomerId, customers, onClearPreselectedCustomer]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) || customers[0],
    [customers, customerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = normalizeArabicSearch(customerSearch);
    if (!q) return customers;
    return customers.filter(
      (c) =>
        normalizeArabicSearch(c.name).includes(q) ||
        normalizeArabicSearch(c.area).includes(q) ||
        c.phone.includes(q)
    );
  }, [customers, customerSearch]);

  const getUnitPrice = (item: InventoryItem): number => {
    const override = priceOverrides[item.id as PouchItemId];
    if (override !== undefined && override.trim() !== '') {
      const parsed = Number(override);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
    return item.unitPrice ?? 0;
  };

  const lineItems: SaleLineItem[] = useMemo(() => {
    const list: SaleLineItem[] = [];
    for (const p of pouches) {
      const id = p.id as PouchItemId;
      const qty = Math.max(0, Math.floor(qtys[id] || 0));
      if (qty > 0) {
        const unitPrice = roundNum(getUnitPrice(p), 2);
        list.push({
          itemId: id,
          name: p.name,
          qty,
          unitPrice,
          lineTotal: roundNum(qty * unitPrice, 2),
        });
      }
    }
    return list;
  }, [pouches, qtys, priceOverrides]);

  const subtotal = roundNum(
    lineItems.reduce((sum, li) => sum + li.lineTotal, 0),
    2
  );

  const commissionPercent = commissionEnabled
    ? Math.max(0, Math.min(100, Number(commissionPercentStr) || 0))
    : 0;
  const commissionAmount = roundNum((subtotal * commissionPercent) / 100, 2);
  const netTotal = roundNum(
    commissionDeducted ? Math.max(0, subtotal - commissionAmount) : subtotal,
    2
  );

  const effectivePaid = useMemo(() => {
    if (paidMode === 'full') return netTotal;
    if (paidMode === 'none') return 0;
    const raw = Number(paidAmountStr);
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return roundNum(raw, 2);
  }, [paidMode, paidAmountStr, netTotal]);

  const unpaidAmount = roundNum(Math.max(0, netTotal - effectivePaid), 2);

  // Stock checks
  const shortages = useMemo(() => {
    return lineItems
      .map((li) => {
        const inv = pouches.find((p) => p.id === li.itemId);
        const available = inv?.quantity ?? 0;
        if (li.qty > available) {
          return {
            name: li.name,
            requested: li.qty,
            available,
            missing: roundNum(li.qty - available, 2),
          };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [lineItems, pouches]);

  const lowAfterSaleWarnings = useMemo(() => {
    return lineItems
      .map((li) => {
        const inv = pouches.find((p) => p.id === li.itemId);
        if (!inv) return null;
        const remaining = inv.quantity - li.qty;
        if (remaining >= 0 && remaining <= inv.minThreshold) {
          return { name: li.name, remaining };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [lineItems, pouches]);

  const hasShortage = shortages.length > 0;
  const totalSelectedPouches = lineItems.reduce((s, li) => s + li.qty, 0);

  const updateQty = (id: PouchItemId, next: number) => {
    setFormError(null);
    const clean = Math.max(0, Math.floor(next));
    setQtys((prev) => ({ ...prev, [id]: clean }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedCustomer) {
      setFormError('يرجى اختيار عميل أولاً.');
      return;
    }
    if (lineItems.length === 0) {
      setFormError('يرجى اختيار عبوة واحدة على الأقل لإصدار الفاتورة.');
      return;
    }
    if (hasShortage && !allowOverride) {
      setFormError('الكمية المطلوبة أكبر من المتاح في المخزون. فعّل خيار التجاوز للمتابعة أو عدّل الكمية.');
      return;
    }
    if (paidMode === 'custom' && paidAmountStr.trim() !== '' && Number(paidAmountStr) < 0) {
      setFormError('المبلغ المدفوع لا يمكن أن يكون سالباً.');
      return;
    }

    const invoice = onCreateInvoice({
      customerId: selectedCustomer.id,
      items: lineItems,
      subtotal,
      commissionPercent,
      commissionAmount,
      commissionDeducted,
      netTotal,
      paidAmount: Math.min(effectivePaid, netTotal),
      unpaidAmount,
      stockOverridden: hasShortage && allowOverride,
      notes: notes.trim(),
    });

    setLastSavedInvoice(invoice);
    setQtys({ pouch_100: 0, pouch_200: 0, pouch_400: 0 });
    setPriceOverrides({});
    setPaidAmountStr('');
    setPaidMode('custom');
    setAllowOverride(false);
    setNotes('');
  };

  const handleCopyWhatsApp = async (invoice: Invoice) => {
    const cust = customers.find((c) => c.id === invoice.customerId);
    const text = buildWhatsAppInvoiceText(invoice, cust);
    const ok = await copyTextSafely(text);
    if (ok) {
      setCopiedId(invoice.id);
      setTimeout(() => setCopiedId((prev) => (prev === invoice.id ? null : prev)), 2500);
    } else {
      // Fallback: open preview modal so user can manually select & copy
      setLastSavedInvoice(invoice);
    }
  };

  const handleQuickCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const created = onQuickAddCustomer({
      name: newCustName.trim(),
      phone: newCustPhone.trim(),
      area: newCustArea.trim(),
      notes: '',
      openingDebt: 0,
    });
    setCustomerId(created.id);
    setNewCustName('');
    setNewCustPhone('');
    setNewCustArea('');
    setNewCustomerOpen(false);
    setCustomerPickerOpen(false);
  };

  const recentInvoices = useMemo(() => invoices.slice(0, 12), [invoices]);

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start"
      >
        {/* Main builder column */}
        <div className="space-y-4 lg:col-span-7">
          {/* Customer selection card */}
          <section className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-4">
            <div className="mb-2 flex items-center justify-between">
              <label className="text-sm font-bold text-[#241710]">العميل</label>
              <button
                type="button"
                onClick={() => setNewCustomerOpen(true)}
                className="flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-[#4A2B1D] hover:bg-[#F7F3EE]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                عميل جديد
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setCustomerSearch('');
                setCustomerPickerOpen(true);
              }}
              className="flex min-h-[54px] w-full items-center justify-between gap-3 rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 py-2.5 text-right hover:bg-[#EFE8DF] active:scale-[0.99] transition"
            >
              <div className="min-w-0">
                <div className="truncate text-base font-bold text-[#241710]">
                  {selectedCustomer?.name ?? 'اختر عميلاً'}
                </div>
                {selectedCustomer && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#6B5344]">
                    {selectedCustomer.area && <span>{selectedCustomer.area}</span>}
                    {selectedCustomer.area && <span aria-hidden="true">·</span>}
                    <span className="tabular-nums">
                      المديونية الحالية:{' '}
                      <strong
                        className={
                          selectedCustomer.debtBalance > 0
                            ? 'text-[#A6342A]'
                            : 'text-[#2E6647]'
                        }
                      >
                        {formatMoney(selectedCustomer.debtBalance)} ج.م
                      </strong>
                    </span>
                  </div>
                )}
              </div>
              <ChevronDown className="h-5 w-5 shrink-0 text-[#6B5344]" />
            </button>
          </section>

          {/* Pouch Selection Cards */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-bold text-[#241710]">اختيار العبوات</h2>
              <span className="text-xs text-[#6B5344] tabular-nums">
                الإجمالي المختار: {totalSelectedPouches} عبوة
              </span>
            </div>

            <div className="space-y-2.5">
              {pouches.map((p) => {
                const id = p.id as PouchItemId;
                const qty = qtys[id] || 0;
                const price = getUnitPrice(p);
                const overStock = qty > p.quantity;
                const lineTotal = roundNum(qty * price, 2);

                return (
                  <div
                    key={id}
                    className={`rounded-2xl border bg-[#FFFFFF] p-4 transition-colors ${
                      overStock
                        ? 'border-[#A6342A]/55'
                        : qty > 0
                        ? 'border-[#4A2B1D]/45'
                        : 'border-[#E2D6C8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-base font-bold text-[#241710]">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#6B5344]">
                          <span className="tabular-nums">
                            المتاح:{' '}
                            <strong
                              className={
                                p.quantity <= p.minThreshold
                                  ? 'text-[#965913]'
                                  : 'text-[#241710]'
                              }
                            >
                              {formatQty(p.quantity)}
                            </strong>{' '}
                            عبوة
                          </span>
                          <span aria-hidden="true">·</span>
                          <label className="inline-flex items-center gap-1">
                            <span>السعر:</span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={priceOverrides[id] ?? String(p.unitPrice ?? 0)}
                              onChange={(e) =>
                                setPriceOverrides((prev) => ({
                                  ...prev,
                                  [id]: e.target.value,
                                }))
                              }
                              aria-label={`سعر ${p.name}`}
                              className="w-16 rounded-md border border-[#E2D6C8] bg-[#FAF6F1] px-1.5 py-0.5 text-center font-mono text-xs font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                            />
                            <span>ج.م</span>
                          </label>
                        </div>
                      </div>

                      {qty > 0 && (
                        <div className="shrink-0 text-left">
                          <div className="font-mono text-base font-semibold text-[#4A2B1D] tabular-nums">
                            {formatMoney(lineTotal)}
                          </div>
                          <div className="text-[11px] text-[#6B5344]">ج.م</div>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateQty(id, qty - 1)}
                        aria-label={`إنقاص ${p.name}`}
                        className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-[#4A2B1D] hover:bg-[#EFE8DF] active:scale-[0.97] transition"
                      >
                        <Minus className="h-5 w-5" />
                      </button>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        value={qty === 0 ? '' : String(qty)}
                        placeholder="0"
                        onChange={(e) => updateQty(id, Number(e.target.value) || 0)}
                        aria-label={`كمية ${p.name}`}
                        className="h-12 min-w-0 flex-1 rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-center font-mono text-xl font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                      />

                      <button
                        type="button"
                        onClick={() => updateQty(id, qty + 1)}
                        aria-label={`زيادة ${p.name}`}
                        className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl bg-[#4A2B1D] text-[#FFFFFF] hover:bg-[#351E14] active:scale-[0.97] transition"
                      >
                        <Plus className="h-5 w-5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => updateQty(id, qty + 5)}
                        className="flex h-12 shrink-0 items-center justify-center rounded-xl border border-[#4A2B1D]/25 bg-[#FFFFFF] px-3 font-mono text-sm font-semibold text-[#4A2B1D] hover:bg-[#EFE8DF]/70 active:scale-[0.97] transition"
                      >
                        +5
                      </button>
                    </div>

                    {overStock && (
                      <div className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#A6342A]">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          الكمية تزيد عن المخزون المتاح بـ {formatQty(qty - p.quantity)} عبوة
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Summary & Settlement Column */}
        <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-[68px]">
          <section className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-4 space-y-4">
            <h2 className="text-base font-bold text-[#241710]">الحساب والتحصيل</h2>

            {/* Distributor Commission */}
            <div className="rounded-xl bg-[#FAF6F1] border border-[#EFE8DF] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#241710]">
                  <input
                    type="checkbox"
                    checked={commissionEnabled}
                    onChange={(e) => setCommissionEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#4A2B1D]"
                  />
                  عمولة الموزع (%)
                </label>

                {commissionEnabled && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={commissionPercentStr}
                      onChange={(e) => setCommissionPercentStr(e.target.value)}
                      className="h-10 w-18 rounded-lg border border-[#D8C8B8] bg-[#FFFFFF] text-center font-mono text-sm font-semibold text-[#241710] focus:border-[#4A2B1D] focus:outline-none"
                    />
                    <span className="text-sm font-bold text-[#6B5344]">%</span>
                  </div>
                )}
              </div>

              {commissionEnabled && (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[0, 5, 7, 10].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setCommissionPercentStr(String(pct))}
                        className={`min-h-[34px] rounded-lg px-2.5 font-mono text-xs font-semibold transition ${
                          Number(commissionPercentStr) === pct
                            ? 'bg-[#4A2B1D] text-[#FFFFFF]'
                            : 'bg-[#FFFFFF] border border-[#E2D6C8] text-[#6B5344]'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6B5344]">
                    <input
                      type="checkbox"
                      checked={commissionDeducted}
                      onChange={(e) => setCommissionDeducted(e.target.checked)}
                      className="h-4 w-4 accent-[#4A2B1D]"
                    />
                    <span>خصم العمولة مباشرة من صافي الفاتورة</span>
                  </label>
                </>
              )}
            </div>

            {/* Totals Breakdown */}
            <div className="space-y-2 border-b border-[#EFE8DF] pb-3 text-sm">
              <div className="flex items-center justify-between text-[#6B5344]">
                <span>إجمالي البضاعة</span>
                <span className="font-mono font-semibold text-[#241710] tabular-nums">
                  {formatMoney(subtotal)} ج.م
                </span>
              </div>

              {commissionEnabled && commissionPercent > 0 && (
                <div className="flex items-center justify-between text-[#6B5344]">
                  <span>
                    عمولة الموزع ({formatQty(commissionPercent)}%){' '}
                    {commissionDeducted ? '' : '(منفصلة)'}
                  </span>
                  <span className="font-mono font-semibold text-[#874F0F] tabular-nums">
                    {commissionDeducted ? '−' : ''}
                    {formatMoney(commissionAmount)} ج.م
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-1.5 text-base font-bold text-[#241710]">
                <span>الصافي المطلوب</span>
                <span className="font-mono text-xl font-semibold text-[#4A2B1D] tabular-nums">
                  {formatMoney(netTotal)} <span className="font-sans text-xs">ج.م</span>
                </span>
              </div>
            </div>

            {/* Paid Amount Input & Presets */}
            <div className="space-y-2.5">
              <label className="block text-sm font-bold text-[#241710]">
                المبلغ المدفوع الآن (ج.م)
              </label>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPaidMode('full');
                    setPaidAmountStr(String(netTotal));
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border transition ${
                    paidMode === 'full'
                      ? 'border-[#2E6647] bg-[#2E6647] text-[#FFFFFF]'
                      : 'border-[#E2D6C8] bg-[#FAF6F1] text-[#241710]'
                  }`}
                >
                  دفع كامل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaidMode('custom');
                    setPaidAmountStr(String(roundNum(netTotal / 2, 2)));
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border transition ${
                    paidMode === 'custom' &&
                    paidAmountStr !== '' &&
                    Number(paidAmountStr) === roundNum(netTotal / 2, 2) &&
                    netTotal > 0
                      ? 'border-[#4A2B1D] bg-[#4A2B1D] text-[#FFFFFF]'
                      : 'border-[#E2D6C8] bg-[#FAF6F1] text-[#241710]'
                  }`}
                >
                  نصف المبلغ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaidMode('none');
                    setPaidAmountStr('0');
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border transition ${
                    paidMode === 'none'
                      ? 'border-[#B87324] bg-[#B87324] text-[#FFFFFF]'
                      : 'border-[#E2D6C8] bg-[#FAF6F1] text-[#241710]'
                  }`}
                >
                  آجل بالكامل
                </button>
              </div>

              <input
                type="number"
                step="any"
                min="0"
                placeholder="0"
                value={paidMode === 'full' ? String(netTotal) : paidMode === 'none' ? '0' : paidAmountStr}
                onChange={(e) => {
                  setPaidMode('custom');
                  setPaidAmountStr(e.target.value);
                }}
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-lg font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />

              {/* Remaining Unpaid Balance */}
              <div
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-bold ${
                  unpaidAmount > 0
                    ? 'bg-[#B87324]/12 text-[#7A460C]'
                    : 'bg-[#2E6647]/10 text-[#2E6647]'
                }`}
              >
                <span>
                  {unpaidAmount > 0
                    ? 'المتبقي (يُضاف للمديونية)'
                    : 'الفاتورة مدفوعة بالكامل'}
                </span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {formatMoney(unpaidAmount)} ج.م
                </span>
              </div>
            </div>

            {/* Notes */}
            <div>
              <input
                type="text"
                placeholder="ملاحظة على الفاتورة (اختياري)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-3.5 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            {/* Low-stock post-sale heads-up */}
            {lowAfterSaleWarnings.length > 0 && !hasShortage && (
              <div className="rounded-xl border border-[#B87324]/40 bg-[#B87324]/10 p-3 text-xs font-semibold text-[#7A460C]">
                تنبيه: بعد حفظ الفاتورة سينخفض مخزون{' '}
                {lowAfterSaleWarnings
                  .map((w) => `${w.name} (${formatQty(w.remaining)})`)
                  .join('، ')}{' '}
                للحد الأدنى أو أقل.
              </div>
            )}

            {/* Hard shortage warning + Override */}
            {hasShortage && (
              <div className="rounded-xl border border-[#A6342A]/45 bg-[#A6342A]/10 p-3 text-sm text-[#8B271E]">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    نقص في المخزون لبعض الأصناف:
                    <ul className="mt-1 space-y-0.5 text-xs font-semibold">
                      {shortages.map((s) => (
                        <li key={s.name}>
                          {s.name}: متاح {formatQty(s.available)} والمطلوب{' '}
                          {formatQty(s.requested)} (عجز {formatQty(s.missing)})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <label className="mt-2.5 flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-bold text-[#241710]">
                  <input
                    type="checkbox"
                    checked={allowOverride}
                    onChange={(e) => setAllowOverride(e.target.checked)}
                    className="h-4 w-4 accent-[#A6342A]"
                  />
                  السماح بالصرف رغم نقص المخزون (تجاوز)
                </label>
              </div>
            )}

            {formError && (
              <div className="rounded-xl bg-[#A6342A]/12 px-3 py-2 text-xs font-bold text-[#8B271E]">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={lineItems.length === 0 || (hasShortage && !allowOverride)}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#4A2B1D] text-base font-bold text-[#FFFFFF] hover:bg-[#351E14] disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98] transition"
            >
              <ReceiptText className="h-5 w-5" />
              حفظ الفاتورة وخصم المخزون
            </button>
          </section>
        </div>
      </form>

      {/* Recent Invoices List */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-bold text-[#241710]">آخر الفواتير</h2>
          <span className="text-xs text-[#6B5344] tabular-nums">
            إجمالي الفواتير: {invoices.length}
          </span>
        </div>

        {recentInvoices.length === 0 ? (
          <div className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-8 text-center text-sm font-semibold text-[#6B5344]">
            لا توجد فواتير مسجلة بعد.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {recentInvoices.map((inv) => {
              const isCopied = copiedId === inv.id;
              return (
                <article
                  key={inv.id}
                  className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-mono text-sm font-semibold text-[#4A2B1D] tabular-nums">
                          #{inv.invoiceNumber}
                        </span>
                        <span aria-hidden="true" className="text-[#CBB8A4]">
                          ·
                        </span>
                        <span className="truncate text-sm font-bold text-[#241710]">
                          {inv.customerName}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-[#6B5344]">
                        {formatDateTimeAr(inv.createdAt)}
                      </div>
                    </div>

                    <div className="shrink-0 text-left">
                      <div className="font-mono text-base font-semibold text-[#241710] tabular-nums">
                        {formatMoney(inv.netTotal)}{' '}
                        <span className="font-sans text-[11px] text-[#6B5344]">ج.م</span>
                      </div>
                      <div
                        className={`text-[11px] font-bold ${
                          inv.unpaidAmount > 0 ? 'text-[#874F0F]' : 'text-[#2E6647]'
                        }`}
                      >
                        {inv.unpaidAmount > 0
                          ? `آجل: ${formatMoney(inv.unpaidAmount)}`
                          : 'خالص'}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[#4A2B1D]">
                    {inv.items.map((it, idx) => (
                      <span key={`${it.itemId}_${idx}`}>
                        {it.name} × <strong className="font-mono tabular-nums">{it.qty}</strong>
                        {idx < inv.items.length - 1 ? ' ·' : ''}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex items-center gap-2 border-t border-[#F0E8DE] pt-2.5">
                    <button
                      type="button"
                      onClick={() => handleCopyWhatsApp(inv)}
                      className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                        isCopied
                          ? 'bg-[#2E6647] text-[#FFFFFF]'
                          : 'bg-[#FAF6F1] border border-[#D8C8B8] text-[#241710] hover:bg-[#EFE8DF]'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-4 w-4" />
                          تم النسخ لواتساب
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" />
                          نسخ الفاتورة لواتساب
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingInvoice(inv)}
                      aria-label={`حذف فاتورة ${inv.invoiceNumber}`}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl text-[#A6342A] hover:bg-[#A6342A]/10 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer Picker Bottom Sheet */}
      <BottomSheet
        open={customerPickerOpen}
        onClose={() => setCustomerPickerOpen(false)}
        title="اختر العميل"
        footer={
          <button
            type="button"
            onClick={() => setNewCustomerOpen(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
          >
            <UserPlus className="h-4 w-4" />
            إضافة عميل جديد
          </button>
        }
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5344]" />
            <input
              type="search"
              placeholder="بحث بالاسم أو المنطقة أو الهاتف..."
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] pr-10 pl-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div className="divide-y divide-[#EFE8DF] rounded-xl border border-[#E2D6C8]">
            {filteredCustomers.map((c) => {
              const active = c.id === customerId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCustomerId(c.id);
                    setCustomerPickerOpen(false);
                  }}
                  className={`flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-2.5 text-right transition ${
                    active ? 'bg-[#EFE8DF]/75' : 'hover:bg-[#FAF6F1]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[#241710]">
                      {c.name}
                    </div>
                    <div className="text-xs text-[#6B5344]">
                      {[c.area, c.phone].filter(Boolean).join(' · ') || 'بدون تفاصيل'}
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    <div
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        c.debtBalance > 0 ? 'text-[#A6342A]' : 'text-[#2E6647]'
                      }`}
                    >
                      {formatMoney(c.debtBalance)} ج.م
                    </div>
                    <div className="text-[11px] text-[#6B5344]">
                      {c.debtBalance > 0 ? 'مديونية' : 'خالص'}
                    </div>
                  </div>
                </button>
              );
            })}
            {filteredCustomers.length === 0 && (
              <div className="px-4 py-6 text-center text-sm text-[#6B5344]">
                لا توجد نتائج مطابقة.
              </div>
            )}
          </div>
        </div>
      </BottomSheet>

      {/* Quick Add Customer Sheet */}
      <BottomSheet
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title="إضافة عميل جديد"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              form="quick-add-cust-form"
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
            >
              إضافة واختيار العميل
            </button>
            <button
              type="button"
              onClick={() => setNewCustomerOpen(false)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <form id="quick-add-cust-form" onSubmit={handleQuickCreateCustomer} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-sm font-bold text-[#241710]">اسم العميل *</label>
            <input
              type="text"
              required
              placeholder="مثال: مقهى الأصيل"
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-bold text-[#241710]">رقم الهاتف</label>
            <input
              type="tel"
              placeholder="010..."
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm font-mono text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-bold text-[#241710]">المنطقة / العنوان</label>
            <input
              type="text"
              placeholder="مثال: مدينة نصر"
              value={newCustArea}
              onChange={(e) => setNewCustArea(e.target.value)}
              className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>
        </form>
      </BottomSheet>

      {/* Saved Invoice / WhatsApp Copy Sheet */}
      <BottomSheet
        open={!!lastSavedInvoice}
        onClose={() => setLastSavedInvoice(null)}
        title={
          lastSavedInvoice
            ? `تم حفظ الفاتورة #${lastSavedInvoice.invoiceNumber}`
            : ''
        }
        subtitle={
          lastSavedInvoice
            ? `${lastSavedInvoice.customerName} · تم خصم المخزون وتحديث الحساب`
            : undefined
        }
        footer={
          lastSavedInvoice && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleCopyWhatsApp(lastSavedInvoice)}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#2E6647] text-sm font-bold text-[#FFFFFF] hover:bg-[#255239] active:scale-[0.98] transition"
              >
                {copiedId === lastSavedInvoice.id ? (
                  <>
                    <Check className="h-5 w-5" />
                    تم نسخ الفاتورة!
                  </>
                ) : (
                  <>
                    <Copy className="h-5 w-5" />
                    نسخ الفاتورة لواتساب
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLastSavedInvoice(null)}
                className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
              >
                تم
              </button>
            </div>
          )
        }
      >
        {lastSavedInvoice && (
          <pre className="whitespace-pre-wrap rounded-xl border border-[#E2D6C8] bg-[#FAF6F1] p-4 font-sans text-sm leading-relaxed text-[#241710] select-all">
            {buildWhatsAppInvoiceText(
              lastSavedInvoice,
              customers.find((c) => c.id === lastSavedInvoice.customerId)
            )}
          </pre>
        )}
      </BottomSheet>

      {/* Delete / Revert Invoice Sheet */}
      <BottomSheet
        open={!!deletingInvoice}
        onClose={() => setDeletingInvoice(null)}
        title={
          deletingInvoice
            ? `حذف فاتورة #${deletingInvoice.invoiceNumber}`
            : ''
        }
        subtitle={deletingInvoice ? deletingInvoice.customerName : undefined}
      >
        {deletingInvoice && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[#4A2B1D]">
              هل تريد إرجاع الكميات المخصومة إلى المخزون وخصم المتبقي الآجل (
              {formatMoney(deletingInvoice.unpaidAmount)} ج.م) من مديونية العميل؟
            </p>
            <button
              type="button"
              onClick={() => {
                onDeleteInvoice(deletingInvoice.id, true);
                setDeletingInvoice(null);
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-[#A6342A] text-sm font-bold text-[#FFFFFF]"
            >
              حذف الفاتورة وإرجاع المخزون والمديونية
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteInvoice(deletingInvoice.id, false);
                setDeletingInvoice(null);
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-sm font-bold text-[#241710]"
            >
              حذف الفاتورة من السجل فقط
            </button>
            <button
              type="button"
              onClick={() => setDeletingInvoice(null)}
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
