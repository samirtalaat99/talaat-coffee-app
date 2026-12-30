import { Customer, Invoice, AuditActionType } from '../types';

export function uid(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function roundNum(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatMoney(value: number): string {
  const rounded = roundNum(value, 2);
  const hasFraction = Math.abs(rounded % 1) > 0.001;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function formatQty(value: number): string {
  const rounded = roundNum(value, 3);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(rounded);
}

export function formatDateTimeAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export function formatDateAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-EG', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function normalizeArabicSearch(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

export function getAuditActionLabel(action: AuditActionType): string {
  switch (action) {
    case 'adjust_quick':
      return 'ضبط سريع';
    case 'override':
      return 'تعديل مباشر';
    case 'delivery':
      return 'توريد جديد';
    case 'pack_out':
      return 'سحب للتعبئة';
    case 'pack_in':
      return 'إضافة تعبئة';
    case 'sale':
      return 'خصم بيع';
    case 'sale_revert':
      return 'مرتجع / إلغاء بيع';
    case 'threshold':
      return 'تعديل حد أدنى';
    case 'entry_edit':
      return 'تصحيح سجل';
  }
}

export function buildWhatsAppInvoiceText(invoice: Invoice, customer?: Customer): string {
  const lines: string[] = [
    '*محمصة بن طلعت*',
    `فاتورة رقم: #${invoice.invoiceNumber}`,
    `التاريخ: ${formatDateTimeAr(invoice.createdAt)}`,
    `العميل: ${invoice.customerName}`,
    '------------------',
  ];

  for (const item of invoice.items) {
    lines.push(
      `• ${item.name} × ${formatQty(item.qty)} = ${formatMoney(item.lineTotal)} ج.م`
    );
  }

  lines.push('------------------');
  lines.push(`إجمالي البضاعة: ${formatMoney(invoice.subtotal)} ج.م`);

  if (invoice.commissionPercent > 0 && invoice.commissionAmount > 0) {
    const modeNote = invoice.commissionDeducted ? '(مخصومة)' : '(منفصلة)';
    lines.push(
      `عمولة الموزع (${formatQty(invoice.commissionPercent)}%) ${modeNote}: ${formatMoney(invoice.commissionAmount)} ج.م`
    );
  }

  lines.push(`الصافي المطلوب: ${formatMoney(invoice.netTotal)} ج.م`);
  lines.push(`المدفوع الآن: ${formatMoney(invoice.paidAmount)} ج.م`);
  lines.push(`المتبقي (آجل): ${formatMoney(invoice.unpaidAmount)} ج.م`);

  if (customer && customer.id !== 'cust_walkin') {
    lines.push('------------------');
    lines.push(`إجمالي المديونية الحالية: ${formatMoney(customer.debtBalance)} ج.م`);
  }

  if (invoice.notes.trim()) {
    lines.push(`ملاحظة: ${invoice.notes.trim()}`);
  }

  lines.push('');
  lines.push('شكراً لتعاملكم مع بن طلعت.');
  return lines.join('\n');
}

export async function copyTextSafely(text: string): Promise<boolean> {
  // Primary Clipboard API
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }

  // Fallback textarea copy (works in restricted iframes / older mobile WebViews)
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function triggerJsonDownload(filename: string, content: string): boolean {
  try {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
