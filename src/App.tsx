import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  MoreVertical,
  Package,
  ReceiptText,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AppState,
  AppTab,
  AuditLogEntry,
  Customer,
  DebtEntryType,
  DebtLedgerEntry,
  InventoryItemId,
  Invoice,
  PaymentMethod,
  PouchItemId,
  SaleLineItem,
  StorageBackend,
} from './types';
import { createSeedState } from './data/seed';
import { loadAppState, saveAppState } from './storage/resilientStorage';
import { roundNum, uid } from './utils/format';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { BrandMark } from './components/BrandMark';
import { InventoryView } from './components/InventoryView';
import { SalesView } from './components/SalesView';
import { CustomersView } from './components/CustomersView';
import { TopMenuSheet } from './components/TopMenuSheet';

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => createSeedState());
  const [hydrated, setHydrated] = useState(false);
  const [backend, setBackend] = useState<StorageBackend>('indexeddb');
  const [storageBanner, setStorageBanner] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('inventory');
  const [menuOpen, setMenuOpen] = useState(false);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  // Load initial state from resilient storage (IndexedDB -> localStorage -> memory)
  useEffect(() => {
    let active = true;
    loadAppState()
      .then((res) => {
        if (!active) return;
        setAppState(res.state);
        setBackend(res.backend);
        if (res.errorMessage) {
          setStorageBanner(res.errorMessage);
        }
        setHydrated(true);
      })
      .catch(() => {
        // Double-safety guard so unhandled rejection can never occur
        if (!active) return;
        setBackend('memory');
        setStorageBanner(
          'تعذر تحميل البيانات من التخزين المحلي. تم تشغيل التطبيق على الذاكرة المؤقتة — صدّر نسخة JSON لحفظ عملك.'
        );
        setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist every update sequentially and safely
  const commitState = useCallback((updater: (prev: AppState) => AppState) => {
    setAppState((prev) => {
      const next = {
        ...updater(prev),
        lastModifiedAt: new Date().toISOString(),
      };
      saveChainRef.current = saveChainRef.current
        .then(async () => {
          const result = await saveAppState(next);
          setBackend(result.backend);
          if (result.errorMessage) {
            setStorageBanner(result.errorMessage);
          }
        })
        .catch(() => {
          setBackend('memory');
          setStorageBanner(
            'تعذر الحفظ في التخزين الدائم. التعديلات محفوظة مؤقتاً في الذاكرة فقط.'
          );
        });
      return next;
    });
  }, []);

  // --- Inventory Handlers ---
  const handleQuickAdjust = useCallback(
    (itemId: InventoryItemId, delta: number, note?: string) => {
      commitState((prev) => {
        const now = new Date().toISOString();
        let entry: AuditLogEntry | null = null;
        const inventory = prev.inventory.map((item) => {
          if (item.id !== itemId) return item;
          const beforeQty = item.quantity;
          const afterQty = roundNum(beforeQty + delta, 3);
          entry = {
            id: uid('log'),
            timestamp: now,
            itemId,
            itemName: item.name,
            action: 'adjust_quick',
            delta: roundNum(delta, 3),
            beforeQty,
            afterQty,
            unit: item.unit,
            note: note ?? (delta > 0 ? 'زيادة سريعة' : 'خصم سريع'),
          };
          return { ...item, quantity: afterQty, updatedAt: now };
        });
        return {
          ...prev,
          inventory,
          auditLog: entry ? [entry, ...prev.auditLog] : prev.auditLog,
        };
      });
    },
    [commitState]
  );

  const handleOverrideItem = useCallback(
    (
      itemId: InventoryItemId,
      newQty: number,
      newMinThreshold: number,
      newUnitPrice: number | undefined,
      reason: string
    ) => {
      commitState((prev) => {
        const now = new Date().toISOString();
        const newLogs: AuditLogEntry[] = [];
        const inventory = prev.inventory.map((item) => {
          if (item.id !== itemId) return item;
          const beforeQty = item.quantity;
          const delta = roundNum(newQty - beforeQty, 3);
          if (delta !== 0 || reason) {
            newLogs.push({
              id: uid('log'),
              timestamp: now,
              itemId,
              itemName: item.name,
              action: delta !== 0 ? 'override' : 'threshold',
              delta,
              beforeQty,
              afterQty: newQty,
              unit: item.unit,
              note:
                delta === 0 && newMinThreshold !== item.minThreshold
                  ? `تعديل الحد الأدنى إلى ${newMinThreshold} ${item.unit}`
                  : reason,
            });
          }
          return {
            ...item,
            quantity: newQty,
            minThreshold: newMinThreshold,
            unitPrice: item.category === 'pouch' ? newUnitPrice ?? item.unitPrice : undefined,
            updatedAt: now,
          };
        });
        return {
          ...prev,
          inventory,
          auditLog: [...newLogs, ...prev.auditLog],
        };
      });
      showToast('تم حفظ تعديل الصنف.');
    },
    [commitState, showToast]
  );

  const handleAddDelivery = useCallback(
    (itemId: InventoryItemId, addedQty: number, note: string) => {
      commitState((prev) => {
        const now = new Date().toISOString();
        let entry: AuditLogEntry | null = null;
        const inventory = prev.inventory.map((item) => {
          if (item.id !== itemId) return item;
          const beforeQty = item.quantity;
          const afterQty = roundNum(beforeQty + addedQty, 3);
          entry = {
            id: uid('log'),
            timestamp: now,
            itemId,
            itemName: item.name,
            action: 'delivery',
            delta: addedQty,
            beforeQty,
            afterQty,
            unit: item.unit,
            note,
          };
          return { ...item, quantity: afterQty, updatedAt: now };
        });
        return {
          ...prev,
          inventory,
          auditLog: entry ? [entry, ...prev.auditLog] : prev.auditLog,
        };
      });
      showToast('تمت إضافة التوريد للمخزون.');
    },
    [commitState, showToast]
  );

  const handlePackPouches = useCallback(
    (pouchId: PouchItemId, count: number, _allowNegative: boolean, note: string) => {
      commitState((prev) => {
        const now = new Date().toISOString();
        const pouchItem = prev.inventory.find((i) => i.id === pouchId);
        if (!pouchItem || !pouchItem.weightGrams) return prev;
        const kgUsed = roundNum((pouchItem.weightGrams * count) / 1000, 3);
        const newLogs: AuditLogEntry[] = [];

        const inventory = prev.inventory.map((item) => {
          if (item.id === 'roasted_bulk') {
            const beforeQty = item.quantity;
            const afterQty = roundNum(beforeQty - kgUsed, 3);
            newLogs.push({
              id: uid('log'),
              timestamp: now,
              itemId: item.id,
              itemName: item.name,
              action: 'pack_out',
              delta: -kgUsed,
              beforeQty,
              afterQty,
              unit: item.unit,
              note: `${note} (${count} × ${pouchItem.shortName})`,
            });
            return { ...item, quantity: afterQty, updatedAt: now };
          }
          if (item.id === pouchId) {
            const beforeQty = item.quantity;
            const afterQty = roundNum(beforeQty + count, 3);
            newLogs.push({
              id: uid('log'),
              timestamp: now,
              itemId: item.id,
              itemName: item.name,
              action: 'pack_in',
              delta: count,
              beforeQty,
              afterQty,
              unit: item.unit,
              note,
            });
            return { ...item, quantity: afterQty, updatedAt: now };
          }
          return item;
        });

        return {
          ...prev,
          inventory,
          auditLog: [...newLogs, ...prev.auditLog],
        };
      });
      showToast('تمت التعبئة وتحديث المخزون السائب.');
    },
    [commitState, showToast]
  );

  const handleUpdateAuditNote = useCallback(
    (logId: string, newNote: string) => {
      commitState((prev) => ({
        ...prev,
        auditLog: prev.auditLog.map((l) => (l.id === logId ? { ...l, note: newNote } : l)),
      }));
      showToast('تم تحديث الملاحظة.');
    },
    [commitState, showToast]
  );

  const handleDeleteAuditEntry = useCallback(
    (logId: string, revertStock: boolean) => {
      commitState((prev) => {
        const target = prev.auditLog.find((l) => l.id === logId);
        if (!target) return prev;
        const inventory = revertStock
          ? prev.inventory.map((item) => {
              if (item.id !== target.itemId) return item;
              return {
                ...item,
                quantity: roundNum(item.quantity - target.delta, 3),
                updatedAt: new Date().toISOString(),
              };
            })
          : prev.inventory;
        return {
          ...prev,
          inventory,
          auditLog: prev.auditLog.filter((l) => l.id !== logId),
        };
      });
      showToast(revertStock ? 'تم حذف الحركة وعكس الكمية.' : 'تم حذف السجل.');
    },
    [commitState, showToast]
  );

  // --- Customer Handlers ---
  const handleAddCustomer = useCallback(
    (data: {
      name: string;
      phone: string;
      area: string;
      notes: string;
      openingDebt: number;
    }): Customer => {
      const now = new Date().toISOString();
      const newCust: Customer = {
        id: uid('cust'),
        name: data.name,
        phone: data.phone,
        area: data.area,
        notes: data.notes,
        debtBalance: roundNum(data.openingDebt, 2),
        createdAt: now,
        updatedAt: now,
      };
      const openingEntry: DebtLedgerEntry | null =
        newCust.debtBalance > 0
          ? {
              id: uid('debt'),
              customerId: newCust.id,
              type: 'adjustment_add',
              amount: newCust.debtBalance,
              delta: newCust.debtBalance,
              beforeBalance: 0,
              afterBalance: newCust.debtBalance,
              reason: 'رصيد افتتاحي سابق',
              createdAt: now,
            }
          : null;

      commitState((prev) => ({
        ...prev,
        customers: [newCust, ...prev.customers],
        debtLedger: openingEntry ? [openingEntry, ...prev.debtLedger] : prev.debtLedger,
      }));
      showToast(`تمت إضافة العميل «${newCust.name}».`);
      return newCust;
    },
    [commitState, showToast]
  );

  const handleUpdateCustomer = useCallback(
    (
      customerId: string,
      data: { name: string; phone: string; area: string; notes: string }
    ) => {
      commitState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId
            ? { ...c, ...data, updatedAt: new Date().toISOString() }
            : c
        ),
      }));
      showToast('تم حفظ بيانات العميل.');
    },
    [commitState, showToast]
  );

  const handleDeleteCustomer = useCallback(
    (customerId: string) => {
      commitState((prev) => ({
        ...prev,
        customers: prev.customers.filter((c) => c.id !== customerId),
      }));
      showToast('تم حذف العميل.');
    },
    [commitState, showToast]
  );

  const handleRecordPayment = useCallback(
    (customerId: string, amount: number, method: PaymentMethod, reason: string) => {
      commitState((prev) => {
        const now = new Date().toISOString();
        let entry: DebtLedgerEntry | null = null;
        const customers = prev.customers.map((c) => {
          if (c.id !== customerId) return c;
          const beforeBalance = c.debtBalance;
          const afterBalance = roundNum(beforeBalance - amount, 2);
          entry = {
            id: uid('debt'),
            customerId,
            type: 'payment',
            amount,
            delta: -amount,
            beforeBalance,
            afterBalance,
            method,
            reason,
            createdAt: now,
          };
          return { ...c, debtBalance: afterBalance, updatedAt: now };
        });
        return {
          ...prev,
          customers,
          debtLedger: entry ? [entry, ...prev.debtLedger] : prev.debtLedger,
        };
      });
      showToast('تم تسجيل السداد وتحديث المديونية.');
    },
    [commitState, showToast]
  );

  const handleAdjustDebt = useCallback(
    (
      customerId: string,
      mode: Exclude<DebtEntryType, 'payment'>,
      amount: number,
      reason: string
    ) => {
      commitState((prev) => {
        const now = new Date().toISOString();
        let entry: DebtLedgerEntry | null = null;
        const customers = prev.customers.map((c) => {
          if (c.id !== customerId) return c;
          const beforeBalance = c.debtBalance;
          const afterBalance =
            mode === 'adjustment_add'
              ? roundNum(beforeBalance + amount, 2)
              : mode === 'adjustment_sub'
              ? roundNum(beforeBalance - amount, 2)
              : roundNum(amount, 2);
          const delta = roundNum(afterBalance - beforeBalance, 2);
          entry = {
            id: uid('debt'),
            customerId,
            type: mode,
            amount,
            delta,
            beforeBalance,
            afterBalance,
            reason,
            createdAt: now,
          };
          return { ...c, debtBalance: afterBalance, updatedAt: now };
        });
        return {
          ...prev,
          customers,
          debtLedger: entry ? [entry, ...prev.debtLedger] : prev.debtLedger,
        };
      });
      showToast('تم تعديل المديونية وتسجيل السبب.');
    },
    [commitState, showToast]
  );

  const handleDeleteDebtEntry = useCallback(
    (entryId: string, revertBalance: boolean) => {
      commitState((prev) => {
        const target = prev.debtLedger.find((d) => d.id === entryId);
        if (!target) return prev;
        const customers = revertBalance
          ? prev.customers.map((c) =>
              c.id === target.customerId
                ? {
                    ...c,
                    debtBalance: roundNum(c.debtBalance - target.delta, 2),
                    updatedAt: new Date().toISOString(),
                  }
                : c
            )
          : prev.customers;
        return {
          ...prev,
          customers,
          debtLedger: prev.debtLedger.filter((d) => d.id !== entryId),
        };
      });
      showToast(revertBalance ? 'تم حذف الحركة وعكس المديونية.' : 'تم حذف السجل.');
    },
    [commitState, showToast]
  );

  // --- Sales / Invoice Handlers ---
  const handleCreateInvoice = useCallback(
    (payload: {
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
    }): Invoice => {
      const now = new Date().toISOString();
      const customer = appState.customers.find((c) => c.id === payload.customerId);
      const createdInvoice: Invoice = {
        id: uid('inv'),
        invoiceNumber: appState.nextInvoiceNumber,
        customerName: customer?.name ?? 'عميل',
        createdAt: now,
        ...payload,
      };

      commitState((prev) => {
        const actualInvNum = prev.nextInvoiceNumber;
        const inv: Invoice = {
          ...createdInvoice,
          invoiceNumber: actualInvNum,
          customerName:
            prev.customers.find((c) => c.id === payload.customerId)?.name ??
            createdInvoice.customerName,
        };
        const newLogs: AuditLogEntry[] = [];
        const inventory = prev.inventory.map((item) => {
          const sold = payload.items.find((li) => li.itemId === item.id);
          if (!sold) return item;
          const beforeQty = item.quantity;
          const afterQty = roundNum(beforeQty - sold.qty, 3);
          newLogs.push({
            id: uid('log'),
            timestamp: now,
            itemId: item.id,
            itemName: item.name,
            action: 'sale',
            delta: -sold.qty,
            beforeQty,
            afterQty,
            unit: item.unit,
            note: `فاتورة #${actualInvNum} — ${inv.customerName}${
              payload.stockOverridden ? ' (مع تجاوز نقص المخزون)' : ''
            }`,
            refInvoiceId: inv.id,
          });
          return { ...item, quantity: afterQty, updatedAt: now };
        });

        const customers = prev.customers.map((c) => {
          if (c.id !== payload.customerId) return c;
          if (payload.unpaidAmount <= 0) return { ...c, updatedAt: now };
          return {
            ...c,
            debtBalance: roundNum(c.debtBalance + payload.unpaidAmount, 2),
            updatedAt: now,
          };
        });

        return {
          ...prev,
          nextInvoiceNumber: actualInvNum + 1,
          inventory,
          auditLog: [...newLogs, ...prev.auditLog],
          customers,
          invoices: [inv, ...prev.invoices],
        };
      });

      showToast('تم حفظ الفاتورة وخصم المخزون.');
      return createdInvoice;
    },
    [appState.customers, appState.nextInvoiceNumber, commitState, showToast]
  );

  const handleDeleteInvoice = useCallback(
    (invoiceId: string, revertEffects: boolean) => {
      commitState((prev) => {
        const target = prev.invoices.find((inv) => inv.id === invoiceId);
        if (!target) return prev;
        const now = new Date().toISOString();
        const revertLogs: AuditLogEntry[] = [];

        const inventory = revertEffects
          ? prev.inventory.map((item) => {
              const line = target.items.find((li) => li.itemId === item.id);
              if (!line) return item;
              const beforeQty = item.quantity;
              const afterQty = roundNum(beforeQty + line.qty, 3);
              revertLogs.push({
                id: uid('log'),
                timestamp: now,
                itemId: item.id,
                itemName: item.name,
                action: 'sale_revert',
                delta: line.qty,
                beforeQty,
                afterQty,
                unit: item.unit,
                note: `إلغاء فاتورة #${target.invoiceNumber} — ${target.customerName}`,
              });
              return { ...item, quantity: afterQty, updatedAt: now };
            })
          : prev.inventory;

        const customers =
          revertEffects && target.unpaidAmount > 0
            ? prev.customers.map((c) =>
                c.id === target.customerId
                  ? {
                      ...c,
                      debtBalance: roundNum(c.debtBalance - target.unpaidAmount, 2),
                      updatedAt: now,
                    }
                  : c
              )
            : prev.customers;

        return {
          ...prev,
          inventory,
          auditLog: [...revertLogs, ...prev.auditLog],
          customers,
          invoices: prev.invoices.filter((inv) => inv.id !== invoiceId),
        };
      });
      showToast(
        revertEffects ? 'تم حذف الفاتورة وإرجاع المخزون والمديونية.' : 'تم حذف الفاتورة.'
      );
    },
    [commitState, showToast]
  );

  const handleImportState = useCallback(
    (nextState: AppState) => {
      commitState(() => nextState);
      showToast('تم استيراد النسخة الاحتياطية بنجاح.');
    },
    [commitState, showToast]
  );

  const handleResetDefaults = useCallback(() => {
    commitState(() => createSeedState());
    showToast('تمت إعادة ضبط البيانات الافتراضية.');
  }, [commitState, showToast]);

  const handleStartSaleForCustomer = useCallback((customerId: string) => {
    setPreselectedCustomerId(customerId);
    setActiveTab('sales');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const lowStockCount = appState.inventory.filter(
    (i) => i.quantity <= i.minThreshold
  ).length;

  return (
    <div className="min-h-dvh bg-[#F7F3EE] text-[#241710] flex flex-col">
      {/* Compact Sticky Header (52px — keeps total sticky UI <= 15% of mobile viewport) */}
      <header className="sticky top-0 z-30 h-[52px] border-b border-[#E2D6C8] bg-[#FFFFFF]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark className="h-7 w-7 shrink-0" />
            <h1 className="truncate text-base sm:text-lg font-extrabold tracking-tight text-[#241710] whitespace-nowrap">
              بن طلعت
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="قائمة النسخ الاحتياطي والإعدادات"
            className="flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-xl px-2.5 text-sm font-bold text-[#4A2B1D] hover:bg-[#F7F3EE] active:scale-95 transition whitespace-nowrap shrink-0"
          >
            <span className="hidden sm:inline">نسخ احتياطي</span>
            <MoreVertical className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-4 pb-24">
        {/* Offline Banner */}
        {!isOnline && (
          <div
            role="status"
            className="mb-3 flex items-center gap-2.5 rounded-2xl border border-[#B87324]/45 bg-[#B87324]/12 px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#7A460C]"
          >
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>وضع عدم الاتصال بالإنترنت — جميع بياناتك تعمل ومحفوظة محلياً على جهازك.</span>
          </div>
        )}

        {/* Storage Error / Fallback Banner */}
        {storageBanner && (
          <div
            role="alert"
            className="mb-3 flex items-start justify-between gap-3 rounded-2xl border border-[#A6342A]/45 bg-[#A6342A]/10 px-4 py-3 text-xs sm:text-sm font-semibold text-[#8B271E]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="leading-relaxed">{storageBanner}</p>
                <button
                  type="button"
                  onClick={() => setMenuOpen(true)}
                  className="text-xs font-extrabold underline underline-offset-2 hover:text-[#241710]"
                >
                  فتح النسخ الاحتياطي وتصدير JSON الآن
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStorageBanner(null)}
              aria-label="إخفاء التنبيه"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-[#A6342A]/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!hydrated ? (
          <div className="py-16 text-center text-sm font-semibold text-[#6B5344]">
            جاري تحميل بيانات بن طلعت...
          </div>
        ) : (
          <>
            {activeTab === 'inventory' && (
              <InventoryView
                inventory={appState.inventory}
                auditLog={appState.auditLog}
                onQuickAdjust={handleQuickAdjust}
                onOverrideItem={handleOverrideItem}
                onAddDelivery={handleAddDelivery}
                onPackPouches={handlePackPouches}
                onUpdateAuditNote={handleUpdateAuditNote}
                onDeleteAuditEntry={handleDeleteAuditEntry}
              />
            )}

            {activeTab === 'sales' && (
              <SalesView
                inventory={appState.inventory}
                customers={appState.customers}
                invoices={appState.invoices}
                onCreateInvoice={handleCreateInvoice}
                onQuickAddCustomer={handleAddCustomer}
                onDeleteInvoice={handleDeleteInvoice}
                preselectedCustomerId={preselectedCustomerId}
                onClearPreselectedCustomer={() => setPreselectedCustomerId(null)}
              />
            )}

            {activeTab === 'customers' && (
              <CustomersView
                customers={appState.customers}
                invoices={appState.invoices}
                debtLedger={appState.debtLedger}
                onAddCustomer={handleAddCustomer}
                onUpdateCustomer={handleUpdateCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onRecordPayment={handleRecordPayment}
                onAdjustDebt={handleAdjustDebt}
                onDeleteDebtEntry={handleDeleteDebtEntry}
                onStartSaleForCustomer={handleStartSaleForCustomer}
              />
            )}
          </>
        )}
      </main>

      {/* Subtle Action Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-[76px] left-1/2 z-40 -translate-x-1/2 rounded-xl bg-[#241710] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#FFFFFF] shadow-lg whitespace-nowrap animate-fade-in"
        >
          {toastMessage}
        </div>
      )}

      {/* Fixed Bottom Navigation Bar (3 Large One-Handed Tabs, 64px height) */}
      <nav
        aria-label="التنقل الرئيسي"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2D6C8] bg-[#FFFFFF]/95 backdrop-blur-md pb-safe"
      >
        <div className="mx-auto grid h-[60px] max-w-5xl grid-cols-3 items-stretch">
          {(
            [
              {
                id: 'inventory',
                label: 'المخزون',
                icon: Package,
                badge: lowStockCount > 0 ? lowStockCount : undefined,
              },
              { id: 'sales', label: 'المبيعات', icon: ReceiptText },
              { id: 'customers', label: 'العملاء', icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                  active
                    ? 'text-[#4A2B1D]'
                    : 'text-[#6B5344] hover:text-[#241710]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[3px] w-12 rounded-b-full bg-[#4A2B1D]"
                  />
                )}
                <div className="relative flex items-center justify-center">
                  <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                  {'badge' in tab && tab.badge !== undefined && (
                    <span className="absolute -top-1.5 -left-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B87324] px-1 font-mono text-[10px] font-semibold text-[#FFFFFF] tabular-nums">
                      {tab.badge}
                    </span>
                  )}
                </div>
                <span className={`text-xs whitespace-nowrap ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Top Menu Sheet: JSON Export/Import Backup & PWA Install */}
      <TopMenuSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        appState={appState}
        backend={backend}
        onImportState={handleImportState}
        onResetDefaults={handleResetDefaults}
      />
    </div>
  );
}
