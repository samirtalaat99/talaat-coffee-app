import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Edit3,
  History,
  Minus,
  PackagePlus,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  AuditLogEntry,
  InventoryItem,
  InventoryItemId,
  PouchItemId,
} from '../types';
import {
  formatDateTimeAr,
  formatMoney,
  formatQty,
  getAuditActionLabel,
  roundNum,
} from '../utils/format';
import { BottomSheet } from './BottomSheet';

interface InventoryViewProps {
  inventory: InventoryItem[];
  auditLog: AuditLogEntry[];
  onQuickAdjust: (itemId: InventoryItemId, delta: number, note?: string) => void;
  onOverrideItem: (
    itemId: InventoryItemId,
    newQty: number,
    newMinThreshold: number,
    newUnitPrice: number | undefined,
    reason: string
  ) => void;
  onAddDelivery: (itemId: InventoryItemId, addedQty: number, note: string) => void;
  onPackPouches: (
    pouchId: PouchItemId,
    count: number,
    allowBulkNegative: boolean,
    note: string
  ) => void;
  onUpdateAuditNote: (logId: string, newNote: string) => void;
  onDeleteAuditEntry: (logId: string, revertStock: boolean) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  inventory,
  auditLog,
  onQuickAdjust,
  onOverrideItem,
  onAddDelivery,
  onPackPouches,
  onUpdateAuditNote,
  onDeleteAuditEntry,
}) => {
  const [subView, setSubView] = useState<'items' | 'log'>('items');
  const [activeSteps, setActiveSteps] = useState<Partial<Record<InventoryItemId, number>>>({});
  const [logFilterItem, setLogFilterItem] = useState<InventoryItemId | 'all'>('all');

  // Override / Edit modal state
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [overrideQty, setOverrideQty] = useState('');
  const [overrideMin, setOverrideMin] = useState('');
  const [overridePrice, setOverridePrice] = useState('');
  const [overrideReason, setOverrideReason] = useState('');

  // Delivery / Packing modal state
  const [opSheetOpen, setOpSheetOpen] = useState(false);
  const [opMode, setOpMode] = useState<'delivery' | 'pack'>('delivery');
  const [deliveryItemId, setDeliveryItemId] = useState<InventoryItemId>('green_ethiopian');
  const [deliveryQty, setDeliveryQty] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');

  const [packPouchId, setPackPouchId] = useState<PouchItemId>('pouch_100');
  const [packCount, setPackCount] = useState('10');
  const [packNote, setPackNote] = useState('');
  const [packAllowNegative, setPackAllowNegative] = useState(false);

  // Audit entry edit/delete modal
  const [editingLog, setEditingLog] = useState<AuditLogEntry | null>(null);
  const [editLogNote, setEditLogNote] = useState('');
  const [deletingLog, setDeletingLog] = useState<AuditLogEntry | null>(null);

  const greenItems = useMemo(
    () => inventory.filter((i) => i.category === 'green'),
    [inventory]
  );
  const bulkItem = useMemo(
    () => inventory.find((i) => i.id === 'roasted_bulk'),
    [inventory]
  );
  const pouchItems = useMemo(
    () => inventory.filter((i) => i.category === 'pouch'),
    [inventory]
  );

  const totalGreenKg = roundNum(
    greenItems.reduce((acc, i) => acc + i.quantity, 0),
    2
  );
  const totalPouches = roundNum(
    pouchItems.reduce((acc, i) => acc + i.quantity, 0),
    0
  );
  const lowStockCount = useMemo(
    () => inventory.filter((i) => i.quantity <= i.minThreshold).length,
    [inventory]
  );

  const filteredLogs = useMemo(() => {
    if (logFilterItem === 'all') return auditLog;
    return auditLog.filter((l) => l.itemId === logFilterItem);
  }, [auditLog, logFilterItem]);

  const getStep = (item: InventoryItem): number =>
    activeSteps[item.id] ?? item.step;

  const openEditSheet = (item: InventoryItem) => {
    setEditingItem(item);
    setOverrideQty(String(item.quantity));
    setOverrideMin(String(item.minThreshold));
    setOverridePrice(item.unitPrice !== undefined ? String(item.unitPrice) : '');
    setOverrideReason('');
  };

  const handleSaveOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const qtyNum = Number(overrideQty);
    const minNum = Number(overrideMin);
    if (!Number.isFinite(qtyNum) || !Number.isFinite(minNum) || minNum < 0) return;
    const priceNum =
      editingItem.category === 'pouch' && overridePrice.trim() !== ''
        ? Number(overridePrice)
        : editingItem.unitPrice;
    if (priceNum !== undefined && (!Number.isFinite(priceNum) || priceNum < 0)) return;

    onOverrideItem(
      editingItem.id,
      roundNum(qtyNum, 3),
      roundNum(minNum, 3),
      priceNum !== undefined ? roundNum(priceNum, 2) : undefined,
      overrideReason.trim() || 'تعديل يدوي مباشر'
    );
    setEditingItem(null);
  };

  const openOpSheet = (mode: 'delivery' | 'pack', targetItemId?: InventoryItemId) => {
    setOpMode(mode);
    if (mode === 'delivery' && targetItemId) {
      setDeliveryItemId(targetItemId);
    }
    if (mode === 'pack' && targetItemId && targetItemId.startsWith('pouch_')) {
      setPackPouchId(targetItemId as PouchItemId);
    }
    setDeliveryQty('');
    setDeliveryNote('');
    setPackCount('10');
    setPackNote('');
    setPackAllowNegative(false);
    setOpSheetOpen(true);
  };

  const selectedPackPouch = pouchItems.find((p) => p.id === packPouchId);
  const packCountNum = Math.max(0, Number(packCount) || 0);
  const requiredBulkKg = selectedPackPouch?.weightGrams
    ? roundNum((selectedPackPouch.weightGrams * packCountNum) / 1000, 3)
    : 0;
  const bulkShortage = bulkItem ? requiredBulkKg > bulkItem.quantity : false;

  const handleOpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (opMode === 'delivery') {
      const qty = Number(deliveryQty);
      if (!Number.isFinite(qty) || qty <= 0) return;
      onAddDelivery(deliveryItemId, roundNum(qty, 3), deliveryNote.trim() || 'توريد جديد');
      setOpSheetOpen(false);
    } else {
      const count = Math.floor(Number(packCount));
      if (!Number.isFinite(count) || count <= 0) return;
      if (bulkShortage && !packAllowNegative) return;
      onPackPouches(
        packPouchId,
        count,
        packAllowNegative,
        packNote.trim() || `تعبئة ${count} ${selectedPackPouch?.name ?? ''}`
      );
      setOpSheetOpen(false);
    }
  };

  const renderItemCard = (item: InventoryItem) => {
    const isLow = item.quantity <= item.minThreshold;
    const isNegative = item.quantity < 0;
    const step = getStep(item);

    return (
      <article
        key={item.id}
        className={`rounded-2xl bg-[#FFFFFF] p-4 border transition-colors ${
          isNegative
            ? 'border-[#A6342A]/50'
            : isLow
            ? 'border-[#B87324]/55'
            : 'border-[#E2D6C8]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#241710] leading-snug">
              {item.name}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B5344]">
              <span className="tabular-nums">
                الحد الأدنى: {formatQty(item.minThreshold)} {item.unit}
              </span>
              {item.unitPrice !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    السعر: {formatMoney(item.unitPrice)} ج.م
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="text-left shrink-0">
            <div
              className={`font-mono text-2xl font-semibold leading-none tabular-nums ${
                isNegative
                  ? 'text-[#A6342A]'
                  : isLow
                  ? 'text-[#965913]'
                  : 'text-[#241710]'
              }`}
            >
              {formatQty(item.quantity)}
            </div>
            <div className="mt-1 text-xs font-semibold text-[#6B5344]">
              {item.unit}
            </div>
          </div>
        </div>

        {(isLow || isNegative) && (
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold ${
              isNegative
                ? 'bg-[#A6342A]/10 text-[#8B271E]'
                : 'bg-[#B87324]/12 text-[#874F0F]'
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {isNegative
                ? 'رصيد سالب — يرجى الجرد أو إضافة توريد'
                : 'مخزون منخفض — أقل من أو يساوي الحد الأدنى'}
            </span>
          </div>
        )}

        {/* Step selector + large one-handed +/- controls */}
        <div className="mt-3.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickAdjust(item.id, -step)}
            aria-label={`إنقاص ${item.name} بمقدار ${step}`}
            className="flex h-12 min-w-[56px] flex-1 items-center justify-center gap-1 rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-[#4A2B1D] font-bold text-base hover:bg-[#EFE8DF] active:scale-[0.97] transition"
          >
            <Minus className="h-5 w-5" />
            <span className="font-mono text-sm tabular-nums">{formatQty(step)}</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickAdjust(item.id, step)}
            aria-label={`زيادة ${item.name} بمقدار ${step}`}
            className="flex h-12 min-w-[56px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#4A2B1D] text-[#FFFFFF] font-bold text-base hover:bg-[#351E14] active:scale-[0.97] transition"
          >
            <Plus className="h-5 w-5" />
            <span className="font-mono text-sm tabular-nums">{formatQty(step)}</span>
          </button>
        </div>

        {/* Quick step size selector + direct edit */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#F0E8DE] pt-2.5">
          <div className="flex items-center gap-1">
            {item.quickSteps.map((s) => {
              const active = step === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() =>
                    setActiveSteps((prev) => ({ ...prev, [item.id]: s }))
                  }
                  className={`min-h-[36px] min-w-[40px] rounded-lg px-2 text-xs font-semibold tabular-nums transition ${
                    active
                      ? 'bg-[#EFE8DF] text-[#241710] border border-[#CBB8A4]'
                      : 'text-[#6B5344] hover:bg-[#F7F3EE]'
                  }`}
                >
                  ±{formatQty(s)}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                openOpSheet(item.category === 'pouch' ? 'pack' : 'delivery', item.id)
              }
              className="flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-[#4A2B1D] hover:bg-[#F7F3EE] whitespace-nowrap transition"
            >
              {item.category === 'pouch' ? (
                <>
                  <PackagePlus className="h-3.5 w-3.5" />
                  تعبئة
                </>
              ) : (
                <>
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  توريد
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => openEditSheet(item)}
              className="flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-[#6B5344] hover:bg-[#F7F3EE] hover:text-[#241710] whitespace-nowrap transition"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              تعديل
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Overview Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2D6C8] p-3">
          <div className="text-xs font-semibold text-[#6B5344]">البن الأخضر</div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono text-xl sm:text-2xl font-semibold text-[#241710] tabular-nums">
              {formatQty(totalGreenKg)}
            </span>
            <span className="text-xs text-[#6B5344]">كجم</span>
          </div>
        </div>
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2D6C8] p-3">
          <div className="text-xs font-semibold text-[#6B5344]">محمص سائب</div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono text-xl sm:text-2xl font-semibold text-[#241710] tabular-nums">
              {formatQty(bulkItem?.quantity ?? 0)}
            </span>
            <span className="text-xs text-[#6B5344]">كجم</span>
          </div>
        </div>
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E2D6C8] p-3">
          <div className="text-xs font-semibold text-[#6B5344]">العبوات</div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="font-mono text-xl sm:text-2xl font-semibold text-[#241710] tabular-nums">
              {formatQty(totalPouches)}
            </span>
            <span className="text-xs text-[#6B5344]">عبوة</span>
          </div>
        </div>
      </div>

      {/* Low Stock Quick Summary Notice */}
      {lowStockCount > 0 && subView === 'items' && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#B87324]/40 bg-[#B87324]/10 px-4 py-2.5 text-sm font-semibold text-[#7A460C]">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            يوجد <span className="font-mono tabular-nums">{lowStockCount}</span>{' '}
            {lowStockCount === 1 ? 'صنف وصل' : 'أصناف وصلت'} إلى الحد الأدنى أو أقل.
          </span>
        </div>
      )}

      {/* Toolbar: Segmented switch + Primary Operation Button */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 rounded-xl bg-[#EFE8DF] p-1">
          <button
            type="button"
            onClick={() => setSubView('items')}
            className={`min-h-[42px] rounded-lg px-4 text-sm font-bold whitespace-nowrap transition ${
              subView === 'items'
                ? 'bg-[#FFFFFF] text-[#241710] shadow-xs'
                : 'text-[#6B5344] hover:text-[#241710]'
            }`}
          >
            الأصناف
          </button>
          <button
            type="button"
            onClick={() => setSubView('log')}
            className={`flex min-h-[42px] items-center gap-1.5 rounded-lg px-4 text-sm font-bold whitespace-nowrap transition ${
              subView === 'log'
                ? 'bg-[#FFFFFF] text-[#241710] shadow-xs'
                : 'text-[#6B5344] hover:text-[#241710]'
            }`}
          >
            <History className="h-4 w-4" />
            سجل الحركات
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openOpSheet('delivery')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#4A2B1D]/25 bg-[#FFFFFF] px-3.5 text-sm font-bold text-[#4A2B1D] hover:bg-[#EFE8DF]/60 active:scale-[0.98] whitespace-nowrap transition"
          >
            <ArrowDownToLine className="h-4 w-4" />
            توريد
          </button>
          <button
            type="button"
            onClick={() => openOpSheet('pack')}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#4A2B1D] px-3.5 text-sm font-bold text-[#FFFFFF] hover:bg-[#351E14] active:scale-[0.98] whitespace-nowrap transition"
          >
            <PackagePlus className="h-4 w-4" />
            تعبئة عبوات
          </button>
        </div>
      </div>

      {subView === 'items' ? (
        <div className="space-y-6">
          {/* Green Coffee Section */}
          <section>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="text-base font-bold text-[#241710]">
                البن الأخضر (بالكيلو)
              </h2>
              <span className="text-xs text-[#6B5344]">حبشي · يوغندي</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {greenItems.map(renderItemCard)}
            </div>
          </section>

          {/* Roasted & Pouches Section */}
          <section>
            <div className="mb-2.5 flex items-baseline justify-between">
              <h2 className="text-base font-bold text-[#241710]">
                البن المحمص والعبوات الجاهزة
              </h2>
              <span className="text-xs text-[#6B5344]">سائب · 100 / 200 / 400 جم</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {bulkItem && renderItemCard(bulkItem)}
              {pouchItems.map(renderItemCard)}
            </div>
          </section>
        </div>
      ) : (
        /* Audit Log View */
        <section className="space-y-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setLogFilterItem('all')}
              className={`min-h-[40px] shrink-0 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap transition ${
                logFilterItem === 'all'
                  ? 'bg-[#4A2B1D] text-[#FFFFFF]'
                  : 'bg-[#FFFFFF] border border-[#E2D6C8] text-[#6B5344]'
              }`}
            >
              الكل ({auditLog.length})
            </button>
            {inventory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLogFilterItem(item.id)}
                className={`min-h-[40px] shrink-0 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap transition ${
                  logFilterItem === item.id
                    ? 'bg-[#4A2B1D] text-[#FFFFFF]'
                    : 'bg-[#FFFFFF] border border-[#E2D6C8] text-[#6B5344]'
                }`}
              >
                {item.shortName}
              </button>
            ))}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF] px-5 py-10 text-center">
              <p className="text-sm font-semibold text-[#6B5344]">
                لا توجد حركات مسجلة لهذا الصنف حتى الآن.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DF] overflow-hidden rounded-2xl border border-[#E2D6C8] bg-[#FFFFFF]">
              {filteredLogs.map((entry) => {
                const isPositive = entry.delta > 0;
                const isZero = entry.delta === 0;
                return (
                  <div key={entry.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-bold text-[#241710]">
                            {entry.itemName}
                          </span>
                          <span aria-hidden="true" className="text-[#B7A695]">
                            ·
                          </span>
                          <span className="text-xs font-semibold text-[#6B5344]">
                            {getAuditActionLabel(entry.action)}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-[#6B5344]">
                          {formatDateTimeAr(entry.timestamp)}
                        </div>
                        {entry.note && (
                          <div className="mt-1.5 text-sm text-[#4A2B1D]">
                            {entry.note}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 text-left">
                        <div
                          className={`font-mono text-base font-semibold tabular-nums ${
                            isZero
                              ? 'text-[#6B5344]'
                              : isPositive
                              ? 'text-[#2E6647]'
                              : 'text-[#A6342A]'
                          }`}
                          dir="ltr"
                        >
                          {isPositive ? `+${formatQty(entry.delta)}` : formatQty(entry.delta)}{' '}
                          <span className="font-sans text-xs">{entry.unit}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#6B5344] tabular-nums" dir="ltr">
                          {formatQty(entry.beforeQty)} → {formatQty(entry.afterQty)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLog(entry);
                          setEditLogNote(entry.note);
                        }}
                        className="flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#6B5344] hover:bg-[#F7F3EE] hover:text-[#241710]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        تعديل الملاحظة
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingLog(entry)}
                        className="flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#A6342A] hover:bg-[#A6342A]/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف / عكس
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Direct Override & Threshold Edit Sheet */}
      <BottomSheet
        open={!!editingItem}
        onClose={() => setEditingItem(null)}
        title={editingItem ? `تعديل ${editingItem.name}` : ''}
        subtitle={
          editingItem
            ? `الرصيد الحالي: ${formatQty(editingItem.quantity)} ${editingItem.unit}`
            : undefined
        }
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              form="override-item-form"
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF] hover:bg-[#351E14] active:scale-[0.98] transition"
            >
              حفظ التعديل
            </button>
            <button
              type="button"
              onClick={() => setEditingItem(null)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] bg-[#FFFFFF] px-5 text-sm font-bold text-[#6B5344] hover:bg-[#F7F3EE]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        {editingItem && (
          <form id="override-item-form" onSubmit={handleSaveOverride} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                الكمية الفعلية الجديدة ({editingItem.unit})
              </label>
              <input
                type="number"
                step="any"
                required
                value={overrideQty}
                onChange={(e) => setOverrideQty(e.target.value)}
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-lg font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  الحد الأدنى للتنبيه ({editingItem.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={overrideMin}
                  onChange={(e) => setOverrideMin(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-base font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>

              {editingItem.category === 'pouch' && (
                <div>
                  <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                    سعر البيع الافتراضي (ج.م)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={overridePrice}
                    onChange={(e) => setOverridePrice(e.target.value)}
                    className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-base font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                سبب التعديل (يُسجل في السجل)
              </label>
              <input
                type="text"
                placeholder="مثال: جرد فعلي، تعديل رصيد، فرق وزن"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Add Delivery / Pack Pouches Sheet */}
      <BottomSheet
        open={opSheetOpen}
        onClose={() => setOpSheetOpen(false)}
        title={opMode === 'delivery' ? 'إضافة توريد جديد' : 'تعبئة عبوات من السائب'}
        subtitle={
          opMode === 'delivery'
            ? 'زيادة رصيد أي صنف وتسجيل حركة التوريد'
            : `المتاح من المحمص السائب: ${formatQty(bulkItem?.quantity ?? 0)} كجم`
        }
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              form="inv-op-form"
              disabled={opMode === 'pack' && bulkShortage && !packAllowNegative}
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF] hover:bg-[#351E14] disabled:opacity-45 disabled:pointer-events-none active:scale-[0.98] transition"
            >
              {opMode === 'delivery' ? 'تأكيد إضافة التوريد' : 'تأكيد التعبئة'}
            </button>
            <button
              type="button"
              onClick={() => setOpSheetOpen(false)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-[#EFE8DF] p-1">
          <button
            type="button"
            onClick={() => setOpMode('delivery')}
            className={`min-h-[42px] rounded-lg text-sm font-bold transition ${
              opMode === 'delivery'
                ? 'bg-[#FFFFFF] text-[#241710] shadow-xs'
                : 'text-[#6B5344]'
            }`}
          >
            توريد جديد
          </button>
          <button
            type="button"
            onClick={() => setOpMode('pack')}
            className={`min-h-[42px] rounded-lg text-sm font-bold transition ${
              opMode === 'pack'
                ? 'bg-[#FFFFFF] text-[#241710] shadow-xs'
                : 'text-[#6B5344]'
            }`}
          >
            تعبئة عبوات
          </button>
        </div>

        <form id="inv-op-form" onSubmit={handleOpSubmit} className="space-y-4">
          {opMode === 'delivery' ? (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  الصنف
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {inventory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDeliveryItemId(item.id)}
                      className={`min-h-[46px] rounded-xl border px-3 text-right text-sm font-bold transition ${
                        deliveryItemId === item.id
                          ? 'border-[#4A2B1D] bg-[#4A2B1D] text-[#FFFFFF]'
                          : 'border-[#E2D6C8] bg-[#FAF6F1] text-[#241710] hover:bg-[#EFE8DF]'
                      }`}
                    >
                      {item.shortName}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  الكمية المضافة (
                  {inventory.find((i) => i.id === deliveryItemId)?.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.001"
                  required
                  placeholder="أدخل الكمية"
                  value={deliveryQty}
                  onChange={(e) => setDeliveryQty(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-lg font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  المورد أو الملاحظة (اختياري)
                </label>
                <input
                  type="text"
                  placeholder="مثال: توريد شحنة جديدة من المستورد"
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  حجم العبوة
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {pouchItems.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPackPouchId(p.id as PouchItemId)}
                      className={`min-h-[48px] rounded-xl border px-2 text-center text-sm font-bold transition ${
                        packPouchId === p.id
                          ? 'border-[#4A2B1D] bg-[#4A2B1D] text-[#FFFFFF]'
                          : 'border-[#E2D6C8] bg-[#FAF6F1] text-[#241710]'
                      }`}
                    >
                      {p.shortName}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  عدد العبوات المراد تعبئتها
                </label>
                <input
                  type="number"
                  step="1"
                  min="1"
                  required
                  value={packCount}
                  onChange={(e) => setPackCount(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 font-mono text-lg font-semibold text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                />
                <div className="mt-2 flex items-center justify-between text-xs text-[#6B5344]">
                  <span>سيُخصم من البن المحمص السائب:</span>
                  <span className="font-mono font-semibold text-[#241710] tabular-nums">
                    {formatQty(requiredBulkKg)} كجم
                  </span>
                </div>
              </div>

              {bulkShortage && (
                <div className="rounded-xl border border-[#B87324]/50 bg-[#B87324]/10 p-3 text-sm text-[#7A460C]">
                  <div className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      الرصيد السائب ({formatQty(bulkItem?.quantity ?? 0)} كجم) أقل من المطلوب (
                      {formatQty(requiredBulkKg)} كجم).
                    </span>
                  </div>
                  <label className="mt-2.5 flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-bold">
                    <input
                      type="checkbox"
                      checked={packAllowNegative}
                      onChange={(e) => setPackAllowNegative(e.target.checked)}
                      className="h-4 w-4 accent-[#4A2B1D]"
                    />
                    تجاوز التحذير ومتابعة التعبئة
                  </label>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-bold text-[#241710]">
                  ملاحظة التعبئة (اختياري)
                </label>
                <input
                  type="text"
                  placeholder="مثال: خلطة وسط / تحميص غامق"
                  value={packNote}
                  onChange={(e) => setPackNote(e.target.value)}
                  className="h-12 w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] px-4 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>
            </>
          )}
        </form>
      </BottomSheet>

      {/* Edit Audit Log Note Sheet */}
      <BottomSheet
        open={!!editingLog}
        onClose={() => setEditingLog(null)}
        title="تعديل ملاحظة السجل"
        subtitle={editingLog ? `${editingLog.itemName} · ${formatDateTimeAr(editingLog.timestamp)}` : undefined}
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!editingLog) return;
                onUpdateAuditNote(editingLog.id, editLogNote.trim());
                setEditingLog(null);
              }}
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
            >
              حفظ الملاحظة
            </button>
            <button
              type="button"
              onClick={() => setEditingLog(null)}
              className="flex h-12 items-center justify-center rounded-xl border border-[#E2D6C8] px-5 text-sm font-bold text-[#6B5344]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <div>
          <label className="mb-1.5 block text-sm font-bold text-[#241710]">
            الملاحظة / السبب
          </label>
          <textarea
            rows={3}
            value={editLogNote}
            onChange={(e) => setEditLogNote(e.target.value)}
            className="w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] p-3 text-sm text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
          />
        </div>
      </BottomSheet>

      {/* Delete / Revert Audit Entry Sheet */}
      <BottomSheet
        open={!!deletingLog}
        onClose={() => setDeletingLog(null)}
        title="حذف حركة من السجل"
        subtitle={
          deletingLog
            ? `${deletingLog.itemName} (${deletingLog.delta > 0 ? '+' : ''}${formatQty(
                deletingLog.delta
              )} ${deletingLog.unit})`
            : undefined
        }
      >
        {deletingLog && (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed text-[#4A2B1D]">
              يمكنك عكس أثر هذه الحركة على رصيد المخزون تلقائياً، أو حذف السجل من القائمة فقط مع إبقاء الرصيد الحالي كما هو.
            </p>
            {deletingLog.delta !== 0 && (
              <button
                type="button"
                onClick={() => {
                  onDeleteAuditEntry(deletingLog.id, true);
                  setDeletingLog(null);
                }}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#A6342A] text-sm font-bold text-[#FFFFFF] hover:bg-[#8E2B22] active:scale-[0.98] transition"
              >
                حذف وعكس الكمية في المخزون
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onDeleteAuditEntry(deletingLog.id, false);
                setDeletingLog(null);
              }}
              className="flex h-12 w-full items-center justify-center rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-sm font-bold text-[#241710] hover:bg-[#EFE8DF]"
            >
              حذف السجل فقط (بدون تعديل الرصيد)
            </button>
            <button
              type="button"
              onClick={() => setDeletingLog(null)}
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
