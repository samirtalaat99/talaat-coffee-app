import { AppState, InventoryItem, Invoice, Customer } from '../types';
import { createSeedState, SCHEMA_VERSION } from '../data/seed';

const IDB_NAME = 'bin_talaat_roastery_db';
const IDB_VERSION = 1;
const IDB_STORE = 'app_state';
const IDB_KEY = 'state_v1';
const LS_KEY = 'bin_talaat_state_v1';

let memoryState: AppState | null = null;
let activeBackend: 'indexeddb' | 'localstorage' | 'memory' = 'indexeddb';

export interface LoadResult {
  state: AppState;
  backend: 'indexeddb' | 'localstorage' | 'memory';
  errorMessage?: string;
}

export interface SaveResult {
  ok: boolean;
  backend: 'indexeddb' | 'localstorage' | 'memory';
  errorMessage?: string;
}

function getFriendlyStorageError(err: unknown, fallbackLabel: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('permission') || lower.includes('security') || lower.includes('denied')) {
    return `تم رفض صلاحية التخزين (${fallbackLabel}). تم التبديل إلى حفظ بديل مؤقت — يُنصح بتصدير نسخة احتياطية JSON.`;
  }
  if (lower.includes('quota') || lower.includes('exceeded')) {
    return `مساحة التخزين ممتلئة (${fallbackLabel}). تم حفظ البيانات في ذاكرة بديلة — يرجى تصدير نسخة احتياطية وحذف السجلات القديمة.`;
  }
  return `تعذر الوصول إلى ${fallbackLabel}، تم تفعيل الحفظ البديل تلقائياً.`;
}

function validateStateShape(data: unknown): data is AppState {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<AppState>;
  return (
    Array.isArray(candidate.inventory) &&
    Array.isArray(candidate.customers) &&
    Array.isArray(candidate.invoices) &&
    Array.isArray(candidate.auditLog) &&
    Array.isArray(candidate.debtLedger) &&
    typeof candidate.nextInvoiceNumber === 'number'
  );
}

export function normalizeImportedState(raw: unknown): AppState {
  if (!raw || typeof raw !== 'object') {
    throw new Error('ملف النسخة الاحتياطية غير صالح (ليس بصيغة JSON صحيحة للبيانات).');
  }

  // Support either direct AppState or wrapped { app: 'bin_talaat', data: AppState }
  const obj = raw as Record<string, unknown>;
  const candidate = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;

  if (!Array.isArray(candidate.inventory) || !Array.isArray(candidate.customers)) {
    throw new Error('ملف النسخة الاحتياطية يفتقد قوائم المخزون أو العملاء.');
  }

  const seed = createSeedState();
  const invMap = new Map<string, InventoryItem>();
  for (const item of candidate.inventory as InventoryItem[]) {
    if (item && typeof item.id === 'string' && typeof item.quantity === 'number' && !Number.isNaN(item.quantity)) {
      invMap.set(item.id, {
        ...item,
        minThreshold: typeof item.minThreshold === 'number' ? item.minThreshold : 10,
        step: typeof item.step === 'number' && item.step > 0 ? item.step : 1,
        quickSteps: Array.isArray(item.quickSteps) && item.quickSteps.length > 0 ? item.quickSteps : [1, 5],
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
      });
    }
  }

  // Ensure all required 6 items exist even if imported from older version
  const mergedInventory = seed.inventory.map((seedItem) => {
    const imported = invMap.get(seedItem.id);
    if (!imported) return seedItem;
    return {
      ...seedItem,
      quantity: Math.round(imported.quantity * 1000) / 1000,
      minThreshold: Math.max(0, imported.minThreshold),
      unitPrice:
        seedItem.category === 'pouch'
          ? typeof imported.unitPrice === 'number' && imported.unitPrice >= 0
            ? imported.unitPrice
            : seedItem.unitPrice
          : undefined,
      updatedAt: imported.updatedAt,
    };
  });

  const customers: Customer[] = (candidate.customers as Customer[])
    .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string')
    .map((c) => ({
      id: c.id,
      name: c.name.trim(),
      phone: typeof c.phone === 'string' ? c.phone : '',
      area: typeof c.area === 'string' ? c.area : '',
      notes: typeof c.notes === 'string' ? c.notes : '',
      debtBalance: typeof c.debtBalance === 'number' && Number.isFinite(c.debtBalance) ? c.debtBalance : 0,
      createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
      updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : new Date().toISOString(),
    }));

  const invoices: Invoice[] = Array.isArray(candidate.invoices)
    ? (candidate.invoices as Invoice[]).filter(
        (inv) => inv && typeof inv.id === 'string' && Array.isArray(inv.items)
      )
    : [];

  const maxInvNum = invoices.reduce((m, inv) => Math.max(m, inv.invoiceNumber || 0), 1000);
  const nextInvoiceNumber =
    typeof candidate.nextInvoiceNumber === 'number' && candidate.nextInvoiceNumber > maxInvNum
      ? Math.floor(candidate.nextInvoiceNumber)
      : maxInvNum + 1;

  return {
    schemaVersion: SCHEMA_VERSION,
    nextInvoiceNumber,
    inventory: mergedInventory,
    auditLog: Array.isArray(candidate.auditLog) ? (candidate.auditLog as AppState['auditLog']) : [],
    customers,
    invoices,
    debtLedger: Array.isArray(candidate.debtLedger) ? (candidate.debtLedger as AppState['debtLedger']) : [],
    lastModifiedAt: new Date().toISOString(),
  };
}

function openIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('IndexedDB غير مدعوم'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(IDB_NAME, IDB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    request.onerror = () => reject(request.error || new Error('Permission denied'));
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
    request.onupgradeneeded = () => {
      try {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      } catch (err) {
        reject(err);
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

async function idbGet(): Promise<unknown | undefined> {
  const db = await openIndexedDB();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve(req.result);
      };
      req.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        reject(req.error || new Error('IDB read failed'));
      };
    } catch (err) {
      try {
        db.close();
      } catch {
        // ignore
      }
      reject(err);
    }
  });
}

async function idbSet(value: AppState): Promise<void> {
  const db = await openIndexedDB();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(value, IDB_KEY);
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve();
      };
      req.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        reject(req.error || new Error('IDB write failed'));
      };
      tx.onerror = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
        reject(tx.error || new Error('IDB transaction failed'));
      };
    } catch (err) {
      try {
        db.close();
      } catch {
        // ignore
      }
      reject(err);
    }
  });
}

function lsGet(): unknown | undefined {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return undefined;
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return undefined;
    return JSON.parse(raw);
  } catch (err) {
    throw err;
  }
}

function lsSet(value: AppState): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    throw new Error('localStorage غير متاح');
  }
  window.localStorage.setItem(LS_KEY, JSON.stringify(value));
}

export async function loadAppState(): Promise<LoadResult> {
  let idbError: unknown = null;

  // 1. Try IndexedDB
  try {
    const idbData = await idbGet();
    activeBackend = 'indexeddb';
    if (validateStateShape(idbData)) {
      memoryState = idbData;
      return { state: idbData, backend: 'indexeddb' };
    }
    // Check if localStorage has existing data to migrate
    try {
      const lsData = lsGet();
      if (validateStateShape(lsData)) {
        memoryState = lsData;
        await idbSet(lsData);
        return { state: lsData, backend: 'indexeddb' };
      }
    } catch {
      // ignore LS migration error
    }
    const seed = createSeedState();
    memoryState = seed;
    await idbSet(seed);
    return { state: seed, backend: 'indexeddb' };
  } catch (err) {
    idbError = err;
  }

  // 2. Fallback to localStorage
  try {
    const lsData = lsGet();
    activeBackend = 'localstorage';
    const seed = validateStateShape(lsData) ? lsData : createSeedState();
    memoryState = seed;
    lsSet(seed);
    return {
      state: seed,
      backend: 'localstorage',
      errorMessage: getFriendlyStorageError(idbError, 'التخزين الرئيسي IndexedDB'),
    };
  } catch (lsErr) {
    // 3. Fallback to in-memory
    activeBackend = 'memory';
    const seed = memoryState ?? createSeedState();
    memoryState = seed;
    return {
      state: seed,
      backend: 'memory',
      errorMessage:
        'تعذر الوصول للتخزين الدائم على المتصفح (IndexedDB و localStorage). البيانات محفوظة مؤقتاً في الذاكرة فقط — يرجى استخدام «تصدير نسخة احتياطية JSON» لحفظ عملك قبل إغلاق الصفحة.',
    };
  }
}

export async function saveAppState(state: AppState): Promise<SaveResult> {
  memoryState = state;

  // Try IndexedDB first if it's currently active or default
  if (activeBackend === 'indexeddb') {
    try {
      await idbSet(state);
      // Mirror quietly to localStorage as extra safety when small enough
      try {
        lsSet(state);
      } catch {
        // non-fatal mirror failure
      }
      return { ok: true, backend: 'indexeddb' };
    } catch (err) {
      // Fall through to localStorage
      try {
        lsSet(state);
        activeBackend = 'localstorage';
        return {
          ok: true,
          backend: 'localstorage',
          errorMessage: getFriendlyStorageError(err, 'IndexedDB'),
        };
      } catch (lsErr) {
        activeBackend = 'memory';
        return {
          ok: false,
          backend: 'memory',
          errorMessage: getFriendlyStorageError(lsErr, 'التخزين المحلي'),
        };
      }
    }
  }

  if (activeBackend === 'localstorage') {
    try {
      lsSet(state);
      return { ok: true, backend: 'localstorage' };
    } catch (err) {
      activeBackend = 'memory';
      return {
        ok: false,
        backend: 'memory',
        errorMessage: getFriendlyStorageError(err, 'localStorage'),
      };
    }
  }

  return {
    ok: false,
    backend: 'memory',
    errorMessage:
      'التخزين المحلي غير متاح حالياً. التعديلات محفوظة في الذاكرة فقط — صدّر نسخة JSON للاحتفاظ بها.',
  };
}

export function buildBackupPayload(state: AppState): string {
  return JSON.stringify(
    {
      app: 'bin_talaat',
      appTitle: 'بن طلعت — إدارة المخزون والمبيعات',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: state,
    },
    null,
    2
  );
}

export function getBackendArabicLabel(backend: 'indexeddb' | 'localstorage' | 'memory'): string {
  switch (backend) {
    case 'indexeddb':
      return 'IndexedDB (دائم)';
    case 'localstorage':
      return 'localStorage (احتياطي)';
    case 'memory':
      return 'ذاكرة مؤقتة فقط';
  }
}
