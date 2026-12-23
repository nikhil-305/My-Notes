import React, { useMemo, useRef } from 'react';
import { Archive, Bell, Clock, Download, FolderPlus, Keyboard, Layers, Pencil, Pin, Star, Trash2, Upload, X } from 'lucide-react';
import { Folder, Note } from '../types/note';

interface Props {
  notes: Note[];
  folders: Folder[];
  nav: string;
  activeTag: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectNav: (nav: string) => void;
  onSelectTag: (tag: string | null) => void;
  onNewFolder: () => void;
  onEditFolder: (folder: Folder) => void;
  onOpenShortcuts: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

export const Sidebar: React.FC<Props> = ({
  notes,
  folders,
  nav,
  activeTag,
  mobileOpen,
  onCloseMobile,
  onSelectNav,
  onSelectTag,
  onNewFolder,
  onEditFolder,
  onOpenShortcuts,
  onExport,
  onImport,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);

  const { active, tagCounts, archiveCount, trashCount, folderCounts } = useMemo(() => {
    const act: Note[] = [];
    const tCounts: Record<string, number> = {};
    const fCounts: Record<string, number> = {};
    let arch = 0;
    let trash = 0;

    for (const n of notes) {
      if (n.isTrashed) {
        trash++;
      } else if (n.isArchived) {
        arch++;
      } else {
        act.push(n);
        if (n.folderId) fCounts[n.folderId] = (fCounts[n.folderId] || 0) + 1;
        n.tags.forEach((t) => {
          tCounts[t] = (tCounts[t] || 0) + 1;
        });
      }
    }
    return { active: act, tagCounts: tCounts, archiveCount: arch, trashCount: trash, folderCounts: fCounts };
  }, [notes]);

  const items = [
    { id: 'all', label: 'All Notes', icon: Layers, count: active.length },
    { id: 'pinned', label: 'Pinned', icon: Pin, count: active.filter((n) => n.isPinned).length },
    { id: 'favorites', label: 'Favorites', icon: Star, count: active.filter((n) => n.isFavorite).length },
    { id: 'recent', label: 'Recently Edited', icon: Clock, count: active.filter((n) => Date.now() - n.updatedAt <= 86400000 * 2).length },
    { id: 'reminders', label: 'Reminders', icon: Bell, count: active.filter((n) => Boolean(n.reminderAt)).length },
  ];

  const handleNavClick = (target: string) => {
    onSelectNav(target);
    onSelectTag(null);
    onCloseMobile();
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Permanently visible on desktop (lg:sticky lg:translate-x-0), slide-out drawer on mobile */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex flex-col transition-transform duration-200 ease-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <button
            onClick={() => handleNavClick('all')}
            className="flex items-center gap-2.5 text-left focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="3.5" y="3.5" width="11" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                <path d="M9.5 7.5H18C19.38 7.5 20.5 8.62 20.5 10V18C20.5 19.38 19.38 20.5 18 20.5H12C10.62 20.5 9.5 19.38 9.5 18V7.5Z" fill="var(--bg-sidebar)" stroke="#818CF8" strokeWidth="1.8" />
              </svg>
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight leading-none">MY NOTES</div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-[var(--text-muted)] mt-0.5">Local Studio</div>
            </div>
          </button>

          <button
            onClick={onCloseMobile}
            className="lg:hidden p-2 rounded-lg hover:bg-white/10 text-[var(--text-secondary)]"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div className="space-y-0.5">
            {items.map(({ id, label, icon: Icon, count }) => (
              <button
                key={id}
                onClick={() => handleNavClick(id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition ${
                  nav === id && !activeTag
                    ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-400/25'
                    : 'text-[var(--text-secondary)] hover:bg-white/5 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5"><Icon className="w-4 h-4" />{label}</span>
                <span className="text-xs font-mono text-[var(--text-muted)]">{count}</span>
              </button>
            ))}
          </div>

          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Folders</span>
              <button
                onClick={onNewFolder}
                className="p-1 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="New folder"
                title="Create folder"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-0.5">
              {folders.map((f) => (
                <div
                  key={f.id}
                  className={`group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                    nav === `folder:${f.id}`
                      ? 'bg-indigo-500/15 text-indigo-400'
                      : 'text-[var(--text-secondary)] hover:bg-white/5'
                  }`}
                >
                  <button
                    onClick={() => handleNavClick(`folder:${f.id}`)}
                    className="flex-1 flex items-center gap-2 text-left truncate"
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: f.color }} />
                    <span className="truncate">{f.name}</span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">{folderCounts[f.id] || 0}</span>
                    <button
                      onClick={() => onEditFolder(f)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded hover:bg-white/10 transition"
                      aria-label={`Edit folder ${f.name}`}
                      title="Rename or delete folder"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
              {folders.length === 0 && (
                <div className="px-3 text-[11px] text-[var(--text-muted)]">No folders yet</div>
              )}
            </div>
          </div>

          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Tags</span>
              {activeTag && (
                <button onClick={() => onSelectTag(null)} className="text-[10px] text-indigo-400 hover:underline">
                  Clear
                </button>
              )}
            </div>
            <div className="px-2 flex flex-wrap gap-1.5">
              {Object.entries(tagCounts).length > 0 ? (
                Object.entries(tagCounts)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([t, c]) => (
                    <button
                      key={t}
                      onClick={() => {
                        onSelectTag(activeTag === t ? null : t);
                        onCloseMobile();
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                        activeTag === t
                          ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-300'
                          : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-indigo-400/40'
                      }`}
                    >
                      #{t} <span className="opacity-60 font-mono">{c}</span>
                    </button>
                  ))
              ) : (
                <span className="px-1 text-[11px] text-[var(--text-muted)]">No tags yet</span>
              )}
            </div>
          </div>

          <div className="space-y-0.5 pt-2 border-t border-[var(--border-subtle)]">
            <button
              onClick={() => handleNavClick('archive')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium ${
                nav === 'archive' ? 'bg-indigo-500/15 text-indigo-400' : 'text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              <span className="flex items-center gap-2.5"><Archive className="w-4 h-4" />Archive</span>
              <span className="text-xs font-mono text-[var(--text-muted)]">{archiveCount}</span>
            </button>
            <button
              onClick={() => handleNavClick('trash')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium ${
                nav === 'trash' ? 'bg-indigo-500/15 text-indigo-400' : 'text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              <span className="flex items-center gap-2.5"><Trash2 className="w-4 h-4" />Trash</span>
              <span className="text-xs font-mono text-[var(--text-muted)]">{trashCount}</span>
            </button>
          </div>
        </nav>

        <div className="p-3 border-t border-[var(--border-subtle)] space-y-1.5">
          <button
            onClick={() => {
              onOpenShortcuts();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-white/5"
          >
            <span className="flex items-center gap-2"><Keyboard className="w-3.5 h-3.5" />Shortcuts</span>
            <kbd className="px-1.5 py-0.5 text-[10px] rounded border border-[var(--border-subtle)] font-mono">?</kbd>
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={onExport}
              className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs border border-[var(--border-subtle)] hover:border-indigo-400/50 transition"
            >
              <Download className="w-3.5 h-3.5" />Export
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              className="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs border border-[var(--border-subtle)] hover:border-indigo-400/50 transition"
            >
              <Upload className="w-3.5 h-3.5" />Import
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImport(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </aside>
    </>
  );
};
