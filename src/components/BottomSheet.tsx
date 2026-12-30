import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="absolute inset-0 bg-[#241710]/45 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[90dvh] w-full flex-col rounded-t-3xl bg-[#FFFFFF] shadow-2xl sm:max-w-lg sm:rounded-3xl animate-sheet-up">
        {/* Grab handle on mobile */}
        <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <div className="h-1.5 w-10 rounded-full bg-[#D7C8B8]" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EFE8DF] px-5 pb-3.5 pt-3 sm:pt-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#241710] truncate">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-sm text-[#6B5344]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#6B5344] hover:bg-[#F7F3EE] hover:text-[#241710] active:scale-95 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>

        {/* Fixed footer */}
        {footer && (
          <div className="border-t border-[#EFE8DF] bg-[#FFFFFF] px-5 py-3.5 pb-safe rounded-b-3xl">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
