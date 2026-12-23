import React from 'react';
import { ToastMessage } from '../types/note';

interface Props {
  toasts: ToastMessage[];
}

export const ToastContainer: React.FC<Props> = ({ toasts }) => (
  <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
    {toasts.map((t) => (
      <div
        key={t.id}
        className={`pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border shadow-2xl text-xs ${
          t.type === 'error'
            ? 'border-rose-500/40 bg-[#1D1316] text-rose-100'
            : t.type === 'info'
            ? 'border-indigo-400/35 bg-[#151822] text-gray-100'
            : 'border-emerald-500/40 bg-[#11201A] text-emerald-50'
        }`}
      >
        <span>{t.text}</span>
        {t.actionLabel && t.onAction && (
          <button
            onClick={t.onAction}
            className="shrink-0 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 font-medium text-[11px]"
          >
            {t.actionLabel}
          </button>
        )}
      </div>
    ))}
  </div>
);
