import React, {useEffect, useState} from 'react';
import {AlertTriangle, CheckCircle2, X} from 'lucide-react';
import {ConfirmActionState} from '../types/journal';

interface ConfirmActionModalProps {
  state: ConfirmActionState | null;
  onClose: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  state,
  onClose,
}) => {
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!state?.isOpen) {
      setSubmitting(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state?.isOpen, onClose, submitting]);

  if (!state || !state.isOpen) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await state.onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-stone-950/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-[var(--site-surface)] border border-[var(--site-border)] rounded-xl shadow-xl overflow-hidden text-[var(--site-ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[var(--site-divider)]">
          <div className="flex items-center gap-3">
            {state.isDestructive ? (
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-[var(--site-primary-text)] shrink-0" />
            )}
            <h3
              id="confirm-modal-title"
              className="font-editorial text-lg font-semibold text-[var(--site-ink)]"
            >
              {state.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 text-[var(--site-ink-muted)] hover:text-[var(--site-ink)] rounded-md transition-colors"
            aria-label="關閉確認視窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-3 text-sm text-[var(--site-ink-secondary)] leading-relaxed">
          <p>{state.description}</p>
          {state.details && state.details.length > 0 && (
            <ul className="bg-[var(--site-surface-alt)] border border-[var(--site-border)] rounded-lg px-4 py-3 space-y-1.5 text-xs text-[var(--site-ink)]">
              {state.details.map((item, idx) => (
                <li key={idx} className="truncate">
                  • {item}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="px-6 py-4 bg-[var(--site-surface-alt)] border-t border-[var(--site-border)] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-[var(--site-ink-secondary)] bg-[var(--site-surface)] border border-[var(--site-border)] rounded-lg hover:bg-[var(--site-surface-hover)] transition-colors whitespace-nowrap shrink-0"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              state.isDestructive
                ? 'bg-red-700 text-white hover:bg-red-800 disabled:bg-red-400'
                : 'bg-[var(--site-primary)] text-[var(--site-primary-contrast)] hover:bg-[var(--site-primary-hover)] disabled:opacity-50'
            }`}
          >
            {submitting ? '處理中...' : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
