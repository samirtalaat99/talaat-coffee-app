export type InventoryItemId =
  | 'green_ethiopian'
  | 'green_ugandan'
  | 'roasted_bulk'
  | 'pouch_100'
  | 'pouch_200'
  | 'pouch_400';

export type PouchItemId = 'pouch_100' | 'pouch_200' | 'pouch_400';

export type InventoryCategory = 'green' | 'roasted_bulk' | 'pouch';

export interface InventoryItem {
  id: InventoryItemId;
  name: string;
  shortName: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  minThreshold: number;
  step: number;
  quickSteps: number[];
  weightGrams?: number;
  unitPrice?: number;
  updatedAt: string;
}

export type AuditActionType =
  | 'adjust_quick'
  | 'override'
  | 'delivery'
  | 'pack_out'
  | 'pack_in'
  | 'sale'
  | 'sale_revert'
  | 'threshold'
  | 'entry_edit';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  itemId: InventoryItemId;
  itemName: string;
  action: AuditActionType;
  delta: number;
  beforeQty: number;
  afterQty: number;
  unit: string;
  note: string;
  refInvoiceId?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  area: string;
  notes: string;
  debtBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaleLineItem {
  itemId: PouchItemId;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: number;
  customerId: string;
  customerName: string;
  createdAt: string;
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
}

export type DebtEntryType = 'payment' | 'adjustment_add' | 'adjustment_sub' | 'adjustment_set';

export type PaymentMethod = 'نقدي' | 'تحويل بنكي' | 'فودافون كاش' | 'إنستاباي';

export interface DebtLedgerEntry {
  id: string;
  customerId: string;
  type: DebtEntryType;
  amount: number;
  delta: number;
  beforeBalance: number;
  afterBalance: number;
  method?: PaymentMethod;
  reason: string;
  createdAt: string;
}

export interface AppState {
  schemaVersion: number;
  nextInvoiceNumber: number;
  inventory: InventoryItem[];
  auditLog: AuditLogEntry[];
  customers: Customer[];
  invoices: Invoice[];
  debtLedger: DebtLedgerEntry[];
  lastModifiedAt: string;
}

export type StorageBackend = 'indexeddb' | 'localstorage' | 'memory';

export interface StorageAlert {
  id: string;
  severity: 'warning' | 'error';
  message: string;
  timestamp: string;
}

export type AppTab = 'inventory' | 'sales' | 'customers';
