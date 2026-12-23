import React from 'react';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  ['Focus Instant Search', 'Ctrl / Cmd + K'],
  ['Quick Create Note', 'Ctrl / Cmd + N'],
  ['Copy Selected / Active Note', 'Ctrl / Cmd + Shift + C'],
  ['Close Editor / Modal', 'Esc'],
  ['Open Shortcuts Help', '?'],
];

export const ShortcutHelp: React.FC<Props> = ({ open, onClose }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Keyboard Shortcuts</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-2 text-xs">
          {SHORTCUTS.map(([label, keys]) => (
            <div key={label} className="flex items-center justify-between py-1.5 border-b border-[var(--border-subtle)] last:border-0">
              <span>{label}</span>
              <kbd className="px-2 py-0.5 rounded bg-white/5 border border-[var(--border-subtle)] font-mono">{keys}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
