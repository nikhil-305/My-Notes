import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, FileText, FolderPlus, Plus } from 'lucide-react';
import { FolderCard } from './components/FolderCard';
import { FolderModal } from './components/FolderModal';
import { Header } from './components/Header';
import { NoteCard } from './components/NoteCard';
import { NoteEditor } from './components/NoteEditor';
import { ShortcutHelp } from './components/ShortcutHelp';
import { Sidebar } from './components/Sidebar';
import { ToastContainer } from './components/ToastContainer';
import { useNotes } from './hooks/useNotes';
import { CardDensity, Folder, QuickFilter, ViewMode } from './types/note';

const QUICK_FILTERS: [QuickFilter, string][] = [
  ['all', 'All'],
  ['pinned', 'Pinned'],
  ['checklists', 'Checklists'],
  ['links', 'Links'],
  ['attachments', 'Has Attachments'],
  ['reminders', 'Reminders'],
  ['recent', 'Recently Edited'],
];

export default function App() {
  const {
    notes,
    filteredNotes,
    folders,
    templates,
    allTags,
    searchHistory,
    dbError,
    notificationPermission,
    requestNotificationPermission,
    nav,
    setNav,
    quickFilter,
    setQuickFilter,
    activeTag,
    setActiveTag,
    searchInput,
    setSearchInput,
    recordSearch,
    clearSearchHistory,
    createNote,
    updateNote,
    toggleChecklistItem,
    addChecklistItem,
    removeChecklistItem,
    uploadAttachments,
    removeAttachment,
    deleteNotePermanently,
    emptyTrash,
    saveFolder,
    deleteFolder,
    saveTemplate,
    copyNote,
    exportBackup,
    importBackup,
    toasts,
    pushToast,
  } = useNotes();

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [density, setDensity] = useState<CardDensity>('comfortable');
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem('mynotes-theme') !== 'light';
    } catch {
      return true;
    }
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [folderModalState, setFolderModalState] = useState<{ open: boolean; folder: Folder | null }>({
    open: false,
    folder: null,
  });
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('mynotes-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors for theme preference
    }
  }, [isDark]);

  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const tagName = document.activeElement?.tagName || '';
      const isEditable =
        ['INPUT', 'TEXTAREA'].includes(tagName) || (document.activeElement as HTMLElement | null)?.isContentEditable;

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        const created = await createNote({});
        if (created) setEditingId(created.id);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        const target = notes.find((n) => n.id === (editingId || selectedId || filteredNotes[0]?.id));
        if (target) void copyNote(target, 'body');
      } else if (e.key === '?' && !isEditable) {
        setShortcutsOpen(true);
      } else if (e.key === 'Escape') {
        if (confirmEmptyTrash) setConfirmEmptyTrash(false);
        else if (folderModalState.open) setFolderModalState({ open: false, folder: null });
        else if (shortcutsOpen) setShortcutsOpen(false);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    createNote,
    copyNote,
    editingId,
    selectedId,
    notes,
    filteredNotes,
    confirmEmptyTrash,
    folderModalState.open,
    shortcutsOpen,
    mobileMenuOpen,
  ]);

  const editingNote = useMemo(() => notes.find((n) => n.id === editingId) || null, [notes, editingId]);
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const activeNotes = useMemo(() => notes.filter((n) => !n.isTrashed && !n.isArchived), [notes]);

  const splitPinned = nav === 'all' && !activeTag;
  const pinned = useMemo(() => (splitPinned ? filteredNotes.filter((n) => n.isPinned) : []), [splitPinned, filteredNotes]);
  const others = useMemo(() => (splitPinned ? filteredNotes.filter((n) => !n.isPinned) : filteredNotes), [splitPinned, filteredNotes]);

  const gridCls =
    viewMode === 'list'
      ? 'flex flex-col gap-2.5 max-w-4xl mx-auto w-full'
      : density === 'compact'
        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4';

  const headingTitle = activeTag
    ? `#${activeTag}`
    : nav.startsWith('folder:')
      ? folderMap.get(nav.slice(7))?.name || 'Folder'
      : ({
          all: 'All Notes',
          pinned: 'Pinned Notes',
          favorites: 'Favorites',
          recent: 'Recently Edited',
          reminders: 'Reminders',
          archive: 'Archive',
          trash: 'Trash',
        }[nav] || 'All Notes');

  return (
    <div className="flex min-h-screen">
      <Sidebar
        notes={notes}
        folders={folders}
        nav={nav}
        activeTag={activeTag}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectNav={setNav}
        onSelectTag={setActiveTag}
        onNewFolder={() => setFolderModalState({ open: true, folder: null })}
        onEditFolder={(folder) => setFolderModalState({ open: true, folder })}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onExport={exportBackup}
        onImport={importBackup}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchInput={searchInput}
          onSearchChange={setSearchInput}
          onSearchCommit={recordSearch}
          onClearHistory={clearSearchHistory}
          searchHistory={searchHistory}
          searchInputRef={searchRef}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          density={density}
          onDensityToggle={() => setDensity((d) => (d === 'comfortable' ? 'compact' : 'comfortable'))}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onNewNote={async () => {
            const n = await createNote({});
            if (n) setEditingId(n.id);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 lg:px-8 py-6 max-w-6xl w-full mx-auto space-y-6 pb-24">
          {dbError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>Local storage warning: {dbError}</span>
            </div>
          )}

          <section className="ascii-surface rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/70 px-6 py-5 flex flex-wrap items-end justify-between gap-4">
            <div className="relative z-10">
              <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-[var(--text-muted)]">
                Personal Workspace · Saved Locally
              </div>
              <h1 className="text-3xl font-semibold tracking-tight mt-1">{headingTitle}</h1>
            </div>
            <div className="relative z-10 flex items-center gap-2">
              {nav === 'trash' && filteredNotes.length > 0 && (
                <button
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="px-3.5 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 hover:bg-rose-500/25 text-xs font-medium transition"
                >
                  Empty Trash
                </button>
              )}
              <span className="text-xs font-mono text-[var(--text-muted)] px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)]/80">
                {filteredNotes.length} {filteredNotes.length === 1 ? 'note' : 'notes'}
              </span>
            </div>
          </section>

          <section className="flex flex-wrap items-center justify-center gap-2 pb-1">
            {QUICK_FILTERS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setQuickFilter(key)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                  quickFilter === key
                    ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-400'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-indigo-400/35'
                }`}
              >
                {label}
              </button>
            ))}
          </section>

          {nav === 'all' && !activeTag && !searchInput && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Folders</h2>
                <button
                  onClick={() => setFolderModalState({ open: true, folder: null })}
                  className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
                >
                  <FolderPlus className="w-3.5 h-3.5" />New Folder
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-4">
                {folders.map((f) => (
                  <FolderCard
                    key={f.id}
                    folder={f}
                    notes={activeNotes.filter((n) => n.folderId === f.id)}
                    onOpen={(id) => setNav(`folder:${id}`)}
                    onEdit={(folder) => setFolderModalState({ open: true, folder })}
                  />
                ))}
              </div>
            </section>
          )}

          {pinned.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Pinned Notes</h2>
              <div className={gridCls}>
                {pinned.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    folder={note.folderId ? folderMap.get(note.folderId) : undefined}
                    viewMode={viewMode}
                    density={density}
                    selected={selectedId === note.id}
                    onOpen={() => {
                      setSelectedId(note.id);
                      setEditingId(note.id);
                    }}
                    onCopy={(mode) => void copyNote(note, mode)}
                    onToggleChecklistItem={(itemId, completed) => void toggleChecklistItem(note.id, itemId, completed)}
                    onTogglePin={() => void updateNote(note.id, { isPinned: !note.isPinned })}
                    onToggleFav={() => void updateNote(note.id, { isFavorite: !note.isFavorite })}
                    onToggleArchive={() => void updateNote(note.id, { isArchived: !note.isArchived, isPinned: false })}
                    onTrash={() => void updateNote(note.id, { isTrashed: true, isPinned: false })}
                    onRestore={() => void updateNote(note.id, { isTrashed: false })}
                    onPermanentDelete={() => void deleteNotePermanently(note.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {others.length > 0 && (
            <section className="space-y-3">
              {pinned.length > 0 && (
                <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">Other Notes</h2>
              )}
              <div className={gridCls}>
                {others.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    folder={note.folderId ? folderMap.get(note.folderId) : undefined}
                    viewMode={viewMode}
                    density={density}
                    selected={selectedId === note.id}
                    onOpen={() => {
                      setSelectedId(note.id);
                      setEditingId(note.id);
                    }}
                    onCopy={(mode) => void copyNote(note, mode)}
                    onToggleChecklistItem={(itemId, completed) => void toggleChecklistItem(note.id, itemId, completed)}
                    onTogglePin={() => void updateNote(note.id, { isPinned: !note.isPinned })}
                    onToggleFav={() => void updateNote(note.id, { isFavorite: !note.isFavorite })}
                    onToggleArchive={() => void updateNote(note.id, { isArchived: !note.isArchived, isPinned: false })}
                    onTrash={() => void updateNote(note.id, { isTrashed: true, isPinned: false })}
                    onRestore={() => void updateNote(note.id, { isTrashed: false })}
                    onPermanentDelete={() => void deleteNotePermanently(note.id)}
                  />
                ))}
              </div>
            </section>
          )}

          {filteredNotes.length === 0 && (
            <section className="ascii-surface rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)]/50 py-14 px-6 text-center">
              <div className="relative z-10 max-w-sm mx-auto space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center mx-auto text-indigo-400">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold">
                  {nav === 'trash' ? 'Trash is empty' : nav === 'archive' ? 'No archived notes' : 'No notes found'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {searchInput || quickFilter !== 'all' || activeTag
                    ? 'Try adjusting your search query or clearing active filters.'
                    : 'Create a new note to start capturing ideas locally.'}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  {nav !== 'trash' && nav !== 'archive' && (
                    <button
                      onClick={async () => {
                        const n = await createNote({});
                        if (n) setEditingId(n.id);
                      }}
                      className="px-4 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />Create Note
                    </button>
                  )}
                  {(searchInput || quickFilter !== 'all' || activeTag || nav !== 'all') && (
                    <button
                      onClick={() => {
                        setNav('all');
                        setQuickFilter('all');
                        setActiveTag(null);
                        setSearchInput('');
                      }}
                      className="px-4 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-medium hover:bg-white/5"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      <button
        onClick={async () => {
          const n = await createNote({});
          if (n) setEditingId(n.id);
        }}
        className="lg:hidden fixed bottom-5 right-5 z-30 w-14 h-14 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white shadow-2xl flex items-center justify-center active:scale-95 transition"
        aria-label="Create new note"
      >
        <Plus className="w-6 h-6" />
      </button>

      <NoteEditor
        note={editingNote}
        folders={folders}
        templates={templates}
        allTags={allTags}
        notificationPermission={notificationPermission}
        onRequestNotificationPermission={requestNotificationPermission}
        onClose={() => setEditingId(null)}
        onSave={updateNote}
        onToggleChecklistItem={toggleChecklistItem}
        onAddChecklistItem={addChecklistItem}
        onRemoveChecklistItem={removeChecklistItem}
        onUploadAttachments={uploadAttachments}
        onRemoveAttachment={removeAttachment}
        onCopy={copyNote}
        onSaveTemplate={saveTemplate}
        onNotify={pushToast}
      />

      <FolderModal
        open={folderModalState.open}
        folder={folderModalState.folder}
        onClose={() => setFolderModalState({ open: false, folder: null })}
        onSave={saveFolder}
        onDelete={deleteFolder}
      />

      {confirmEmptyTrash && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmEmptyTrash(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold">Empty Trash?</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              All notes in Trash and their attachments will be permanently deleted. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmEmptyTrash(false)}
                className="px-3.5 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setConfirmEmptyTrash(false);
                  void emptyTrash();
                }}
                className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-medium"
              >
                Empty Trash
              </button>
            </div>
          </div>
        </div>
      )}

      <ShortcutHelp open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <ToastContainer toasts={toasts} />
    </div>
  );
}
