import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  HardDrive,
  RotateCcw,
  Share,
  Smartphone,
  Upload,
} from 'lucide-react';
import { AppState, StorageBackend } from '../types';
import {
  buildBackupPayload,
  getBackendArabicLabel,
  normalizeImportedState,
} from '../storage/resilientStorage';
import { copyTextSafely, formatDateTimeAr, triggerJsonDownload } from '../utils/format';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BottomSheet } from './BottomSheet';

interface TopMenuSheetProps {
  open: boolean;
  onClose: () => void;
  appState: AppState;
  backend: StorageBackend;
  onImportState: (nextState: AppState) => void;
  onResetDefaults: () => void;
}

export const TopMenuSheet: React.FC<TopMenuSheetProps> = ({
  open,
  onClose,
  appState,
  backend,
  onImportState,
  onResetDefaults,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'none' | 'paste' | 'confirm'>('none');
  const [pasteJson, setPasteJson] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<AppState | null>(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleClose = () => {
    setImportError(null);
    setImportMode('none');
    setPendingImport(null);
    setConfirmReset(false);
    setShowIOSGuide(false);
    onClose();
  };

  const handleExportDownload = () => {
    const json = buildBackupPayload(appState);
    const dateSlug = new Date().toISOString().slice(0, 10);
    const ok = triggerJsonDownload(`bin-talaat-backup-${dateSlug}.json`, json);
    if (ok) {
      setExportFeedback('تم تنزيل ملف النسخة الاحتياطية JSON.');
    } else {
      setExportFeedback('تعذر التنزيل المباشر — يمكنك استخدام زر «نسخ JSON».');
    }
    setTimeout(() => setExportFeedback(null), 3500);
  };

  const handleExportCopy = async () => {
    const json = buildBackupPayload(appState);
    const ok = await copyTextSafely(json);
    setExportFeedback(
      ok
        ? 'تم نسخ بيانات النسخة الاحتياطية JSON إلى الحافظة.'
        : 'تعذر النسخ التلقائي — يرجى استخدام تنزيل الملف.'
    );
    setTimeout(() => setExportFeedback(null), 3500);
  };

  const parseAndStageJson = (rawText: string) => {
    setImportError(null);
    try {
      const parsed = JSON.parse(rawText);
      const normalized = normalizeImportedState(parsed);
      setPendingImport(normalized);
      setImportMode('confirm');
    } catch (err) {
      const msg =
        err instanceof SyntaxError
          ? 'صيغة JSON غير صحيحة. تأكد من اختيار ملف نسخة احتياطية سليم.'
          : err instanceof Error
          ? err.message
          : 'تعذر قراءة ملف النسخة الاحتياطية.';
      setImportError(msg);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      parseAndStageJson(text);
    };
    reader.onerror = () => {
      setImportError('تعذر قراءة الملف المختار. يرجى المحاولة مرة أخرى.');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    onImportState(pendingImport);
    setPendingImport(null);
    setImportMode('none');
    setPasteJson('');
    handleClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title="النسخ الاحتياطي وإعدادات التطبيق"
      subtitle="بن طلعت — إدارة المخزون والمبيعات"
    >
      <div className="space-y-4">
        {/* Storage status summary */}
        <div className="rounded-2xl border border-[#E2D6C8] bg-[#FAF6F1] p-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#241710]">
            <HardDrive className="h-4 w-4 text-[#4A2B1D]" />
            <span>حالة التخزين المحلي</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B5344]">
            <span className="font-semibold text-[#4A2B1D]">
              {getBackendArabicLabel(backend)}
            </span>
            <span aria-hidden="true">·</span>
            <span>آخر حفظ: {formatDateTimeAr(appState.lastModifiedAt)}</span>
          </div>
          <div className="mt-1 text-xs text-[#6B5344] tabular-nums">
            {appState.customers.length} عميل · {appState.invoices.length} فاتورة ·{' '}
            {appState.auditLog.length} حركة مخزون
          </div>
        </div>

        {/* PWA Install Section */}
        {!isInstalled && (isInstallable || isIOS) && (
          <div className="rounded-2xl border border-[#4A2B1D]/20 bg-[#EFE8DF]/55 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#241710]">
              <Smartphone className="h-4 w-4 text-[#4A2B1D]" />
              <span>تثبيت التطبيق على الهاتف</span>
            </div>
            {isInstallable ? (
              <button
                type="button"
                onClick={async () => {
                  await install();
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF] hover:bg-[#351E14]"
              >
                <Download className="h-4 w-4" />
                تثبيت «بن طلعت» للعمل بدون إنترنت
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
                >
                  <Share className="h-4 w-4" />
                  طريقة التثبيت على iPhone / iPad
                </button>
                {showIOSGuide && (
                  <p className="rounded-xl bg-[#FFFFFF] border border-[#E2D6C8] p-3 text-xs leading-relaxed text-[#4A2B1D]">
                    1. اضغط على زر <strong>مشاركة (Share)</strong> في شريط Safari.
                    <br />
                    2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* JSON Export */}
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-[#241710]">
            تصدير نسخة احتياطية (JSON)
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleExportDownload}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF] hover:bg-[#351E14] active:scale-[0.98] transition"
            >
              <Download className="h-4 w-4" />
              تنزيل ملف JSON
            </button>
            <button
              type="button"
              onClick={handleExportCopy}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-sm font-bold text-[#241710] hover:bg-[#EFE8DF]"
            >
              <Copy className="h-4 w-4" />
              نسخ النص الاحتياطي
            </button>
          </div>
          {exportFeedback && (
            <div className="flex items-center gap-1.5 rounded-xl bg-[#2E6647]/10 px-3 py-2 text-xs font-bold text-[#2E6647]">
              <Check className="h-4 w-4 shrink-0" />
              <span>{exportFeedback}</span>
            </div>
          )}
        </section>

        {/* JSON Import */}
        <section className="space-y-2 border-t border-[#EFE8DF] pt-4">
          <h3 className="text-sm font-bold text-[#241710]">
            استيراد نسخة احتياطية (JSON)
          </h3>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          {importMode === 'none' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  fileInputRef.current?.click();
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#4A2B1D]/30 bg-[#FFFFFF] text-sm font-bold text-[#4A2B1D] hover:bg-[#FAF6F1]"
              >
                <Upload className="h-4 w-4" />
                اختيار ملف JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportError(null);
                  setImportMode('paste');
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] text-sm font-bold text-[#241710] hover:bg-[#EFE8DF]"
              >
                لصق نص JSON
              </button>
            </div>
          )}

          {importMode === 'paste' && (
            <div className="space-y-2">
              <textarea
                rows={4}
                value={pasteJson}
                onChange={(e) => setPasteJson(e.target.value)}
                placeholder='{"app": "bin_talaat", ...}'
                dir="ltr"
                className="w-full rounded-xl border border-[#D8C8B8] bg-[#FAF6F1] p-3 font-mono text-xs text-[#241710] focus:border-[#4A2B1D] focus:bg-[#FFFFFF] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => parseAndStageJson(pasteJson)}
                  className="flex h-11 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
                >
                  فحص ومراجعة البيانات
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('none');
                    setImportError(null);
                  }}
                  className="flex h-11 items-center justify-center rounded-xl border border-[#E2D6C8] px-4 text-sm font-bold text-[#6B5344]"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}

          {importMode === 'confirm' && pendingImport && (
            <div className="rounded-xl border border-[#B87324]/45 bg-[#B87324]/10 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-sm font-bold text-[#7A460C]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  سيتم استبدال البيانات الحالية بالنسخة الاحتياطية:
                </span>
              </div>
              <p className="text-xs font-semibold text-[#4A2B1D] tabular-nums">
                {pendingImport.inventory.length} أصناف مخزون ·{' '}
                {pendingImport.customers.length} عميل ·{' '}
                {pendingImport.invoices.length} فاتورة ·{' '}
                {pendingImport.auditLog.length} حركة سجل
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="flex h-11 flex-1 items-center justify-center rounded-xl bg-[#4A2B1D] text-sm font-bold text-[#FFFFFF]"
                >
                  تأكيد الاستيراد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingImport(null);
                    setImportMode('none');
                  }}
                  className="flex h-11 items-center justify-center rounded-xl border border-[#D8C8B8] bg-[#FFFFFF] px-4 text-sm font-bold text-[#6B5344]"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}

          {importError && (
            <div className="flex items-start gap-2 rounded-xl bg-[#A6342A]/12 px-3 py-2 text-xs font-bold text-[#8B271E]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}
        </section>

        {/* Safe Reset Option */}
        <section className="border-t border-[#EFE8DF] pt-4">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold text-[#A6342A] hover:bg-[#A6342A]/10 transition"
            >
              <RotateCcw className="h-4 w-4" />
              إعادة ضبط البيانات التجريبية الافتراضية
            </button>
          ) : (
            <div className="rounded-xl border border-[#A6342A]/35 bg-[#A6342A]/8 p-3 space-y-2.5">
              <p className="text-xs font-bold text-[#8B271E]">
                هل أنت متأكد من مسح التعديلات الحالية وإرجاع البيانات الافتراضية؟ يُنصح بتصدير نسخة JSON أولاً.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetDefaults();
                    setConfirmReset(false);
                    handleClose();
                  }}
                  className="flex h-10 flex-1 items-center justify-center rounded-xl bg-[#A6342A] text-xs font-bold text-[#FFFFFF]"
                >
                  نعم، إعادة الضبط
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex h-10 items-center justify-center rounded-xl border border-[#D8C8B8] bg-[#FFFFFF] px-4 text-xs font-bold text-[#6B5344]"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </BottomSheet>
  );
};
