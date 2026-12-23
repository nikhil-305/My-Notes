import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  db,
  exportDatabaseJson,
  getTotalAttachmentStorageBytes,
  importDatabaseJson,
  normalizeNoteRecord,
  seedDatabaseIfEmpty,
} from '../db/db';
import { CopyMode, Folder, Note, NoteAttachment, QuickFilter, SearchHistoryItem, Template, ToastMessage } from '../types/note';
import { copyTextToClipboard, extractLinks, formatNoteForCopy, stripHtmlToPlainText } from '../utils/clipboard';
import {
  extractHrefLinks,
  MAX_TOTAL_STORAGE_BYTES,
  sanitizeHtml,
  validateAttachmentFile,
} from '../utils/sanitize';

export interface SaveResult {
  ok: boolean;
  note: Note | null;
  error?: string;
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

const NOTIFIED_REMINDERS_KEY = 'mynotes-notified-reminders-v1';

function loadNotifiedReminders(): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_REMINDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveNotifiedReminders(keys: Set<string>): void {
  try {
    // Keep most recent 200 keys
    const arr = Array.from(keys).slice(-200);
    localStorage.setItem(NOTIFIED_REMINDERS_KEY, JSON.stringify(arr));
  } catch {
    // Non-critical
  }
}

function formatDbError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const name = (err as { name?: string }).name || '';
    const message = (err as { message?: string }).message || '';
    if (name === 'QuotaExceededError' || /quota/i.test(message)) {
      return 'Browser storage quota exceeded. Remove large attachments or export a backup to free space.';
    }
    if (message) return message;
  }
  return fallback;
}

export function useNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([]);
  const [dbError, setDbError] = useState<string | null>(null);
  const [nav, setNav] = useState<string>('all');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Per-note serialized write queue guarantees every mutation applies against the latest DB record
  const writeQueuesRef = useRef<Map<string, Promise<SaveResult>>>(new Map());
  const notifiedSetRef = useRef<Set<string>>(loadNotifiedReminders());

  const pushToast = useCallback(
    (text: string, type: ToastMessage['type'] = 'success', actionLabel?: string, onAction?: () => void) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, text, type, actionLabel, onAction }]);
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
    },
    []
  );

  const refresh = useCallback(async () => {
    try {
      const [rawNotes, allFolders, allTemplates, allHistory] = await Promise.all([
        db.notes.toArray(),
        db.folders.orderBy('createdAt').toArray(),
        db.templates.toArray(),
        db.searchHistory.orderBy('usedAt').reverse().limit(5).toArray(),
      ]);
      const normalized = rawNotes.map((n) => normalizeNoteRecord(n));
      normalized.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999) || b.updatedAt - a.updatedAt);
      setNotes(normalized);
      setFolders(allFolders);
      setTemplates(allTemplates);
      setSearchHistory(allHistory);
      setDbError(null);
    } catch (err) {
      const message = formatDbError(err, 'Unable to access local database.');
      setDbError(message);
      pushToast(`Storage error: ${message}`, 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    (async () => {
      try {
        await seedDatabaseIfEmpty();
      } catch (err) {
        const message = formatDbError(err, 'Failed to initialize database.');
        setDbError(message);
        pushToast(`Storage initialization failed: ${message}`, 'error');
      }
      await refresh();
    })();
  }, [refresh, pushToast]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 100);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Reminder engine: check due reminders on startup, focus/visibility, interval, and scheduled timeouts
  const fireReminder = useCallback(
    (note: Note) => {
      if (!note.reminderAt) return;
      const key = `${note.id}:${note.reminderAt}`;
      if (notifiedSetRef.current.has(key)) return;
      notifiedSetRef.current.add(key);
      saveNotifiedReminders(notifiedSetRef.current);

      const title = note.title.trim() || 'Untitled Note';
      const body = (note.plainText || stripHtmlToPlainText(note.content)).slice(0, 140) || 'Scheduled reminder is due.';
      pushToast(`Reminder due: ${title}`, 'info');

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(`MY NOTES — ${title}`, { body, tag: key });
        } catch {
          // Fallback toast already shown
        }
      }
    },
    [pushToast]
  );

  const checkDueReminders = useCallback(() => {
    const now = Date.now();
    for (const note of notes) {
      if (note.isTrashed || note.isArchived || !note.reminderAt) continue;
      const dueAt = Date.parse(note.reminderAt);
      if (!Number.isNaN(dueAt) && dueAt <= now) {
        fireReminder(note);
      }
    }
  }, [notes, fireReminder]);

  useEffect(() => {
    checkDueReminders();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const now = Date.now();
    const oneDayMs = 86400000;

    for (const note of notes) {
      if (note.isTrashed || note.isArchived || !note.reminderAt) continue;
      const dueAt = Date.parse(note.reminderAt);
      const delay = dueAt - now;
      if (!Number.isNaN(dueAt) && delay > 0 && delay <= oneDayMs) {
        timers.push(setTimeout(() => fireReminder(note), delay));
      }
    }

    const interval = setInterval(checkDueReminders, 30000);
    const onActive = () => {
      if (document.visibilityState === 'visible') checkDueReminders();
    };
    window.addEventListener('focus', checkDueReminders);
    document.addEventListener('visibilitychange', onActive);

    return () => {
      timers.forEach(clearTimeout);
      clearInterval(interval);
      window.removeEventListener('focus', checkDueReminders);
      document.removeEventListener('visibilitychange', onActive);
    };
  }, [notes, checkDueReminders, fireReminder]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      pushToast('Browser notifications are not supported on this device.', 'info');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      if (result === 'granted') {
        pushToast('Browser reminder alerts enabled.', 'success');
      } else if (result === 'denied') {
        pushToast('Notifications blocked by browser. In-app reminder alerts will still appear.', 'info');
      }
    } catch {
      pushToast('Could not request notification permission.', 'error');
    }
  }, [pushToast]);

  const recordSearch = useCallback(async (query: string) => {
    const clean = query.trim();
    if (!clean) return;
    try {
      await db.searchHistory.put({ query: clean, usedAt: Date.now() });
      const allHistory = await db.searchHistory.orderBy('usedAt').reverse().limit(5).toArray();
      setSearchHistory(allHistory);
    } catch {
      // Non-critical
    }
  }, []);

  const clearSearchHistory = useCallback(async () => {
    try {
      await db.searchHistory.clear();
      setSearchHistory([]);
    } catch {
      pushToast('Failed to clear search history.', 'error');
    }
  }, [pushToast]);

  // Core serialized functional mutator — always reads latest DB record inside the queue
  const mutateNote = useCallback(
    (id: string, mutator: (latest: Note) => Partial<Note> | null): Promise<SaveResult> => {
      const prevQueue = writeQueuesRef.current.get(id) ?? Promise.resolve<SaveResult>({ ok: true, note: null });

      const nextPromise: Promise<SaveResult> = prevQueue.then(async () => {
        try {
          const rawCurrent = await db.notes.get(id);
          if (!rawCurrent) {
            return { ok: false, note: null, error: 'Note no longer exists.' };
          }
          const current = normalizeNoteRecord(rawCurrent);
          const patch = mutator(current);
          if (!patch) {
            return { ok: true, note: current };
          }

          // Validate folder reference if folderId is being updated
          if (patch.folderId !== undefined && patch.folderId !== null) {
            const folderExists = await db.folders.get(patch.folderId);
            if (!folderExists) {
              return { ok: false, note: null, error: 'Selected folder no longer exists.' };
            }
          }

          const nextContent = patch.content !== undefined ? sanitizeHtml(patch.content) : current.content;
          const updated: Note = {
            ...current,
            ...patch,
            content: nextContent,
            plainText: patch.content !== undefined ? stripHtmlToPlainText(nextContent) : current.plainText,
            updatedAt: Date.now(),
          };
          await db.notes.put(updated);
          setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
          return { ok: true, note: updated };
        } catch (err) {
          return { ok: false, note: null, error: formatDbError(err, 'IndexedDB write failed.') };
        }
      });

      writeQueuesRef.current.set(id, nextPromise);
      nextPromise.finally(() => {
        if (writeQueuesRef.current.get(id) === nextPromise) {
          writeQueuesRef.current.delete(id);
        }
      });
      return nextPromise;
    },
    []
  );

  const updateNote = useCallback(
    (id: string, patch: Partial<Note>): Promise<SaveResult> => mutateNote(id, () => patch),
    [mutateNote]
  );

  // Atomic checklist mutators (never suffer stale React state loss on rapid clicks)
  const toggleChecklistItem = useCallback(
    (noteId: string, itemId: string, completed: boolean): Promise<SaveResult> =>
      mutateNote(noteId, (latest) => ({
        checklist: latest.checklist.map((c) => (c.id === itemId ? { ...c, completed } : c)),
      })),
    [mutateNote]
  );

  const addChecklistItem = useCallback(
    (noteId: string, text: string): Promise<SaveResult> => {
      const clean = text.trim().slice(0, 500);
      if (!clean) return Promise.resolve({ ok: true, note: null });
      return mutateNote(noteId, (latest) => ({
        checklist: [...latest.checklist, { id: crypto.randomUUID(), text: clean, completed: false }],
      }));
    },
    [mutateNote]
  );

  const removeChecklistItem = useCallback(
    (noteId: string, itemId: string): Promise<SaveResult> =>
      mutateNote(noteId, (latest) => ({
        checklist: latest.checklist.filter((c) => c.id !== itemId),
      })),
    [mutateNote]
  );

  // Blob-backed attachment upload with MIME/extension/size/duplicate/quota validation
  const uploadAttachments = useCallback(
    async (
      noteId: string,
      files: File[],
      onProgress?: (current: number, total: number, fileName: string) => void
    ): Promise<{ added: number; errors: string[] }> => {
      const errors: string[] = [];
      let added = 0;

      let currentStorage = 0;
      try {
        currentStorage = await getTotalAttachmentStorageBytes();
      } catch (err) {
        return { added: 0, errors: [formatDbError(err, 'Unable to check storage usage.')] };
      }

      const rawNote = await db.notes.get(noteId);
      if (!rawNote) return { added: 0, errors: ['Note not found.'] };
      const existingAttachments = normalizeNoteRecord(rawNote).attachments;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        onProgress?.(i + 1, files.length, file.name);

        const validationError = validateAttachmentFile(file);
        if (validationError) {
          errors.push(validationError);
          continue;
        }

        const isDuplicate = existingAttachments.some(
          (a) => a.name === file.name && a.size === file.size && a.type === (file.type || 'application/octet-stream')
        );
        if (isDuplicate) {
          errors.push(`"${file.name}" is already attached to this note.`);
          continue;
        }

        if (currentStorage + file.size > MAX_TOTAL_STORAGE_BYTES) {
          errors.push(`"${file.name}" would exceed the 25 MB total attachment storage limit.`);
          continue;
        }

        try {
          const attId = crypto.randomUUID();
          const mime = file.type || 'application/octet-stream';
          const blob = file.slice(0, file.size, mime);

          await db.attachmentBlobs.put({
            id: attId,
            noteId,
            name: file.name,
            type: mime,
            size: file.size,
            blob,
            createdAt: Date.now(),
          });

          const meta: NoteAttachment = {
            id: attId,
            name: file.name,
            type: mime,
            size: file.size,
            blobStored: true,
          };

          const saveRes = await mutateNote(noteId, (latest) => ({
            attachments: [...latest.attachments, meta],
          }));

          if (!saveRes.ok) {
            await db.attachmentBlobs.delete(attId).catch(() => {});
            errors.push(saveRes.error || `Failed to attach "${file.name}".`);
            continue;
          }

          existingAttachments.push(meta);
          currentStorage += file.size;
          added++;
        } catch (err) {
          errors.push(`${file.name}: ${formatDbError(err, 'Failed to store attachment.')}`);
        }
      }

      return { added, errors };
    },
    [mutateNote]
  );

  const removeAttachment = useCallback(
    async (noteId: string, attachmentId: string): Promise<SaveResult> => {
      const res = await mutateNote(noteId, (latest) => ({
        attachments: latest.attachments.filter((a) => a.id !== attachmentId),
      }));
      if (res.ok) {
        await db.attachmentBlobs.delete(attachmentId).catch(() => {});
      }
      return res;
    },
    [mutateNote]
  );

  const createNote = useCallback(
    async (partial: Partial<Note> = {}): Promise<Note | null> => {
      try {
        const now = Date.now();
        const safeContent = sanitizeHtml(partial.content ?? '');
        let folderId = partial.folderId !== undefined ? partial.folderId : nav.startsWith('folder:') ? nav.slice(7) : null;
        if (folderId) {
          const folderExists = await db.folders.get(folderId);
          if (!folderExists) folderId = null;
        }
        const minOrder = notes.reduce((min, n) => Math.min(min, n.order ?? 0), 0);
        const note: Note = {
          id: crypto.randomUUID(),
          title: partial.title ?? '',
          content: safeContent,
          plainText: stripHtmlToPlainText(safeContent),
          checklist: partial.checklist ?? [],
          folderId,
          tags: partial.tags ?? [],
          color: partial.color ?? 'charcoal',
          isPinned: Boolean(partial.isPinned),
          isFavorite: Boolean(partial.isFavorite),
          isArchived: false,
          isTrashed: false,
          reminderAt: partial.reminderAt ?? null,
          attachments: partial.attachments ?? [],
          order: minOrder - 1,
          createdAt: now,
          updatedAt: now,
        };
        await db.notes.put(note);
        setNotes((prev) => [note, ...prev]);
        return note;
      } catch (err) {
        pushToast(`Could not create note: ${formatDbError(err, 'Failed to create note.')}`, 'error');
        return null;
      }
    },
    [nav, notes, pushToast]
  );

  const deleteNotePermanently = useCallback(
    async (id: string) => {
      try {
        await db.transaction('rw', db.notes, db.attachmentBlobs, async () => {
          await db.attachmentBlobs.where('noteId').equals(id).delete();
          await db.notes.delete(id);
        });
        setNotes((prev) => prev.filter((n) => n.id !== id));
        pushToast('Note permanently deleted.', 'info');
      } catch (err) {
        pushToast(`Could not delete note: ${formatDbError(err, 'Delete failed.')}`, 'error');
      }
    },
    [pushToast]
  );

  const emptyTrash = useCallback(async () => {
    try {
      await db.transaction('rw', db.notes, db.attachmentBlobs, async () => {
        const trashedKeys = await db.notes.filter((n) => n.isTrashed).primaryKeys();
        for (const nid of trashedKeys) {
          await db.attachmentBlobs.where('noteId').equals(nid).delete();
        }
        await db.notes.bulkDelete(trashedKeys);
      });
      setNotes((prev) => prev.filter((n) => !n.isTrashed));
      pushToast('Trash emptied.', 'info');
    } catch (err) {
      pushToast(`Could not empty trash: ${formatDbError(err, 'Failed to empty trash.')}`, 'error');
    }
  }, [pushToast]);

  const saveFolder = useCallback(
    async (folder: { id?: string; name: string; color: string; createdAt?: number }): Promise<ActionResult> => {
      const cleanName = folder.name.trim();
      if (!cleanName) return { ok: false, error: 'Folder name cannot be empty.' };
      if (cleanName.length > 80) return { ok: false, error: 'Folder name must be 80 characters or fewer.' };

      try {
        const existing = await db.folders.toArray();
        const duplicate = existing.find(
          (f) => f.id !== folder.id && f.name.toLowerCase() === cleanName.toLowerCase()
        );
        if (duplicate) {
          return { ok: false, error: `A folder named "${cleanName}" already exists.` };
        }

        const record: Folder = {
          id: folder.id || crypto.randomUUID(),
          name: cleanName,
          color: folder.color,
          createdAt: folder.createdAt || Date.now(),
        };
        await db.folders.put(record);
        await refresh();
        pushToast(folder.id ? 'Folder updated.' : 'Folder created.', 'success');
        return { ok: true };
      } catch (err) {
        const error = formatDbError(err, 'Could not save folder.');
        pushToast(error, 'error');
        return { ok: false, error };
      }
    },
    [refresh, pushToast]
  );

  const deleteFolder = useCallback(
    async (id: string): Promise<ActionResult> => {
      try {
        await db.transaction('rw', db.notes, db.folders, async () => {
          const inFolder = await db.notes.where('folderId').equals(id).toArray();
          if (inFolder.length > 0) {
            await db.notes.bulkPut(inFolder.map((n) => ({ ...n, folderId: null })));
          }
          await db.folders.delete(id);
        });
        if (nav === `folder:${id}`) setNav('all');
        await refresh();
        pushToast('Folder deleted. Notes moved to All Notes.', 'info');
        return { ok: true };
      } catch (err) {
        const error = formatDbError(err, 'Could not delete folder.');
        pushToast(error, 'error');
        return { ok: false, error };
      }
    },
    [nav, refresh, pushToast]
  );

  const saveTemplate = useCallback(
    async (tpl: Template) => {
      try {
        await db.templates.put({ ...tpl, content: sanitizeHtml(tpl.content) });
        const allTemplates = await db.templates.toArray();
        setTemplates(allTemplates);
        pushToast(`Saved "${tpl.name}" template.`, 'success');
      } catch (err) {
        pushToast(`Could not save template: ${formatDbError(err, 'Write error.')}`, 'error');
      }
    },
    [pushToast]
  );

  const copyNote = useCallback(
    async (note: Note, mode: CopyMode = 'full'): Promise<boolean> => {
      const text = formatNoteForCopy(note, mode);
      if (!text) {
        const labels: Record<CopyMode, string> = {
          title: 'This note has no title to copy.',
          body: 'This note has no content to copy.',
          checklist: 'This note has no checklist items to copy.',
          links: 'No links found in this note.',
          full: 'This note is empty.',
        };
        pushToast(labels[mode], 'info');
        return false;
      }

      const ok = await copyTextToClipboard(text);
      if (!ok) {
        pushToast('Copy failed. Please check clipboard permissions in your browser and try again.', 'error');
        return false;
      }

      const chars = text.length;
      const lines = text.split('\n').length;
      pushToast(`Copied to clipboard! (${chars} characters / ${lines} ${lines === 1 ? 'line' : 'lines'})`, 'success');
      return true;
    },
    [pushToast]
  );

  const exportBackup = useCallback(async () => {
    try {
      const json = await exportDatabaseJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `my-notes-backup-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      pushToast('Backup exported.', 'success');
    } catch (err) {
      pushToast(`Could not export backup: ${formatDbError(err, 'Export failed.')}`, 'error');
    }
  }, [pushToast]);

  const importBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const stats = await importDatabaseJson(text);
        await refresh();
        pushToast(`Import complete: ${stats.added} added, ${stats.updated} updated, ${stats.skipped} unchanged.`, 'success');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid backup JSON file.';
        pushToast(`Import rejected: ${message}`, 'error');
      }
    },
    [refresh, pushToast]
  );

  const folderNameMap = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    notes.forEach((n) => {
      if (!n.isTrashed && !n.isArchived) n.tags.forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [notes]);

  // Pre-computed full-text search index across all 8 fields (scales cleanly to thousands of notes)
  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const note of notes) {
      const plain = note.plainText || stripHtmlToPlainText(note.content || '');
      const hrefs = extractHrefLinks(note.content || '').join(' ');
      const checklistText = (note.checklist || []).map((c) => c.text).join(' ');
      const tagsText = (note.tags || []).join(' ');
      const folderName = note.folderId ? folderNameMap.get(note.folderId) || '' : '';
      const attachmentNames = (note.attachments || []).map((a) => a.name).join(' ');

      map.set(
        note.id,
        [note.title || '', plain, hrefs, checklistText, tagsText, folderName, attachmentNames]
          .join(' ')
          .toLowerCase()
      );
    }
    return map;
  }, [notes, folderNameMap]);

  const filteredNotes = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const twoDays = 86400000 * 2;
    const now = Date.now();

    return notes.filter((note) => {
      if (nav === 'trash') {
        if (!note.isTrashed) return false;
      } else if (nav === 'archive') {
        if (!note.isArchived || note.isTrashed) return false;
      } else {
        if (note.isTrashed || note.isArchived) return false;
        if (nav === 'pinned' && !note.isPinned) return false;
        if (nav === 'favorites' && !note.isFavorite) return false;
        if (nav === 'reminders' && !note.reminderAt) return false;
        if (nav === 'recent' && now - note.updatedAt > twoDays) return false;
        if (nav.startsWith('folder:') && note.folderId !== nav.slice(7)) return false;
      }

      if (activeTag && !note.tags.includes(activeTag)) return false;

      if (quickFilter === 'pinned' && !note.isPinned) return false;
      if (quickFilter === 'checklists' && note.checklist.length === 0) return false;
      if (quickFilter === 'links' && extractLinks([note.title, note.plainText].join(' '), note.content).length === 0) {
        return false;
      }
      if (quickFilter === 'attachments' && note.attachments.length === 0) return false;
      if (quickFilter === 'reminders' && !note.reminderAt) return false;
      if (quickFilter === 'recent' && now - note.updatedAt > twoDays) return false;

      if (tokens.length > 0) {
        const hay = searchIndex.get(note.id) || '';
        return tokens.every((tok) => hay.includes(tok));
      }
      return true;
    });
  }, [notes, searchIndex, nav, activeTag, quickFilter, debouncedSearch]);

  return {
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
    debouncedSearch,
    recordSearch,
    clearSearchHistory,
    createNote,
    updateNote,
    mutateNote,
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
  };
}
