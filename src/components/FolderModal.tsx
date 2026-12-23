import React, { useEffect, useState } from 'react';
import { AlertCircle, Trash2, X } from 'lucide-react';
import { ActionResult } from '../hooks/useNotes';
import { Folder } from '../types/note';

const FOLDER_COLORS = ['#818CF8', '#34D399', '#60A5FA', '#F472B6', '#FBBF24', '#A78BFA'];

interface Props {
  open: boolean;
  folder: Folder | null;
  onClose: () => void;
  onSave: (data: { id?: string; name: string; color: string; createdAt?: number }) => Promise<ActionResult>;
  onDelete: (id: string) => Promise<ActionResult>;
}

export const FolderModal: React.FC<Props> = ({ open, folder, onClose, onSave, onDelete }) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState(FOLDER_COLORS[0]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(folder ? folder.name : '');
      setColor(folder ? folder.color : FOLDER_COLORS[0]);
      setConfirmDelete(false);
      setSaving(false);
      setError(null);
    }
  }, [open, folder]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    const res = await onSave({ id: folder?.id, name: name.trim(), color, createdAt: folder?.createdAt });
    setSaving(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error || 'Failed to save folder.');
    }
  };

  const handleDelete = async () => {
    if (!folder || saving) return;
    setSaving(true);
    setError(null);
    const res = await onDelete(folder.id);
    setSaving(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error || 'Failed to delete folder.');
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">{folder ? 'Edit Folder' : 'Create Folder'}</h3>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-40"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label htmlFor="folder-name-input" className="block text-xs text-[var(--text-secondary)] mb-1">
              Folder Name
            </label>
            <input
              id="folder-name-input"
              autoFocus
              maxLength={80}
              disabled={saving}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Work, Projects, Personal"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-indigo-400"
            />
          </div>

          <div>
            <span className="block text-xs text-[var(--text-secondary)] mb-1.5">Color</span>
            <div className="flex items-center gap-2">
              {FOLDER_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={saving}
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 transition ${color === c ? 'border-white scale-110' : 'border-transparent'}`}
                  style={{ background: c }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {folder ? (
            confirmDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="px-3 py-2 rounded-lg bg-rose-500 text-white text-xs font-medium disabled:opacity-40"
              >
                {saving ? 'Deleting...' : 'Confirm Delete'}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="w-3.5 h-3.5" />Delete Folder
              </button>
            )
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white text-xs font-medium"
            >
              {saving ? 'Saving...' : folder ? 'Save Changes' : 'Create Folder'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
