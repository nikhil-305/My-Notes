import React, { useEffect, useRef, useState } from 'react';
import { Archive, Bell, ChevronDown, Copy, Heading, Paperclip, Pin, Star, Trash2 } from 'lucide-react';
import { CardDensity, CopyMode, Folder, Note, ViewMode } from '../types/note';

interface Props {
  note: Note;
  folder?: Folder;
  viewMode: ViewMode;
  density: CardDensity;
  selected: boolean;
  onOpen: () => void;
  onCopy: (mode: CopyMode) => void;
  onToggleChecklistItem: (itemId: string, completed: boolean) => void;
  onTogglePin: () => void;
  onToggleFav: () => void;
  onToggleArchive: () => void;
  onTrash: () => void;
  onRestore: () => void;
  onPermanentDelete: () => void;
}

export const NoteCard: React.FC<Props> = React.memo(
  ({
    note,
    folder,
    viewMode,
    density,
    selected,
    onOpen,
    onCopy,
    onToggleChecklistItem,
    onTogglePin,
    onToggleFav,
    onToggleArchive,
    onTrash,
    onRestore,
    onPermanentDelete,
  }) => {
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!menuOpen) return;
      const onDocClick = (e: MouseEvent) => {
        if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
          setMenuOpen(false);
        }
      };
      document.addEventListener('mousedown', onDocClick);
      return () => document.removeEventListener('mousedown', onDocClick);
    }, [menuOpen]);

    const tintClass = `note-tint-${note.color || 'charcoal'}`;
    const isList = viewMode === 'list';
    const isCompact = density === 'compact';
    const previewChecks = note.checklist.slice(0, isCompact ? 2 : 3);
    const remainingChecks = Math.max(0, note.checklist.length - previewChecks.length);
    const reminderTime = note.reminderAt ? Date.parse(note.reminderAt) : NaN;
    const isOverdue = !Number.isNaN(reminderTime) && reminderTime <= Date.now();

    return (
      <article
        onClick={onOpen}
        className={`rounded-xl border border-[var(--border-subtle)] ${tintClass} hover:border-indigo-400/45 transition cursor-pointer relative ${
          selected ? 'ring-1 ring-indigo-400' : ''
        } ${isCompact ? 'p-3.5' : 'p-4'} flex ${
          isList ? 'flex-col sm:flex-row sm:items-center justify-between gap-3 w-full' : 'flex-col justify-between gap-3'
        }`}
      >
        <div className="space-y-2 flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold text-sm tracking-tight break-words flex-1">
              {note.title || <span className="opacity-45 italic">Untitled Note</span>}
            </h3>

            {/* Separate One-Click Copy Title & Copy Content Buttons + Dropdown */}
            <div ref={menuRef} className="relative inline-flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onCopy('title')}
                className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-[11px] font-medium text-[var(--text-secondary)] hover:text-indigo-400 hover:border-indigo-400/40 flex items-center gap-1 transition"
                title="Copy title only"
              >
                <Heading className="w-3 h-3" />
                <span>Title</span>
              </button>
              <button
                type="button"
                onClick={() => onCopy('body')}
                className="px-2 py-1 rounded-lg border border-indigo-400/35 bg-indigo-500/10 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/20 flex items-center gap-1 transition"
                title="Copy content only"
              >
                <Copy className="w-3 h-3" />
                <span>Content</span>
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="p-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/70 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
                aria-label="More copy options"
                title="More copy options"
              >
                <ChevronDown className="w-3 h-3" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-8 z-30 w-48 rounded-xl border border-[var(--border-subtle)] bg-[#14171D] text-gray-100 shadow-2xl p-1 text-xs">
                  {(
                    [
                      ['full', 'Copy full note (Title + Content)'],
                      ['body', 'Copy content only'],
                      ['title', 'Copy title only'],
                      ['checklist', 'Copy checklist items'],
                      ['links', 'Copy links only'],
                    ] as [CopyMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onCopy(mode);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {note.plainText && (
            <p className={`text-xs text-[var(--text-secondary)] leading-relaxed break-words ${isList ? 'line-clamp-1' : isCompact ? 'line-clamp-2' : 'line-clamp-4'}`}>
              {note.plainText}
            </p>
          )}

          {!isList && previewChecks.length > 0 && (
            <div className="space-y-1 pt-0.5" onClick={(e) => e.stopPropagation()}>
              {previewChecks.map((item) => (
                <label key={item.id} className="flex items-start gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={(e) => onToggleChecklistItem(item.id, e.target.checked)}
                    className="mt-0.5 accent-indigo-500 cursor-pointer"
                  />
                  <span className={item.completed ? 'line-through opacity-55' : 'text-[var(--text-secondary)]'}>
                    {item.text}
                  </span>
                </label>
              ))}
              {remainingChecks > 0 && (
                <div className="text-[10px] font-mono text-[var(--text-muted)] pl-5">+{remainingChecks} more</div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {folder && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-white/5 border border-[var(--border-subtle)]">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: folder.color }} />
                {folder.name}
              </span>
            )}
            {note.tags.map((t) => (
              <span key={t} className="px-2 py-0.5 rounded-md text-[10px] font-mono text-indigo-400 bg-indigo-500/10">
                #{t}
              </span>
            ))}
            {note.attachments.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                <Paperclip className="w-3 h-3" />
                {note.attachments.length}
              </span>
            )}
            {note.reminderAt && !Number.isNaN(reminderTime) && (
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium ${
                  isOverdue
                    ? 'bg-rose-500/15 text-rose-400 border border-rose-500/35'
                    : 'text-amber-400'
                }`}
              >
                <Bell className="w-3 h-3" />
                {isOverdue ? 'Overdue · ' : ''}
                {new Date(reminderTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
            )}
          </div>
        </div>

        <div
          className={`flex items-center justify-between gap-2 pt-2 text-[var(--text-muted)] ${
            isList ? 'sm:pt-0 sm:border-t-0 shrink-0' : 'border-t border-[var(--border-subtle)]/70'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[10px] font-mono">{new Date(note.updatedAt).toLocaleDateString()}</span>
          <div className="flex items-center gap-0.5">
            {note.isTrashed ? (
              <>
                <button
                  type="button"
                  onClick={onRestore}
                  className="px-2 py-1 text-[11px] text-emerald-400 hover:bg-emerald-500/15 rounded transition"
                >
                  Restore
                </button>
                <button
                  type="button"
                  onClick={onPermanentDelete}
                  className="px-2 py-1 text-[11px] text-rose-400 hover:bg-rose-500/15 rounded transition"
                >
                  Delete Forever
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onTogglePin}
                  className={`p-1.5 rounded transition ${note.isPinned ? 'text-indigo-400 bg-indigo-500/15' : 'hover:text-indigo-400 hover:bg-white/10'}`}
                  aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
                  title={note.isPinned ? 'Unpin' : 'Pin'}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleFav}
                  className={`p-1.5 rounded transition ${note.isFavorite ? 'text-amber-400 bg-amber-500/15' : 'hover:text-amber-400 hover:bg-white/10'}`}
                  aria-label={note.isFavorite ? 'Remove favorite' : 'Favorite note'}
                  title={note.isFavorite ? 'Remove favorite' : 'Favorite'}
                >
                  <Star className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleArchive}
                  className="p-1.5 rounded hover:text-[var(--text-primary)] hover:bg-white/10 transition"
                  aria-label={note.isArchived ? 'Unarchive note' : 'Archive note'}
                  title={note.isArchived ? 'Unarchive' : 'Archive'}
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onTrash}
                  className="p-1.5 rounded hover:text-rose-400 hover:bg-rose-500/10 transition"
                  aria-label="Move to Trash"
                  title="Move to Trash"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  }
);
