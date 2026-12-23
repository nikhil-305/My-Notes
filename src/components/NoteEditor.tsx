import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Bell,
  Copy,
  Download,
  File,
  Heading,
  List,
  ListOrdered,
  Paperclip,
  Pin,
  Redo2,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { db } from '../db/db';
import { SaveResult } from '../hooks/useNotes';
import { CopyMode, Folder, Note, SaveStatus, Template } from '../types/note';
import { formatNoteForCopy, stripHtmlToPlainText } from '../utils/clipboard';
import { plainTextToSafeHtml, sanitizeHtml } from '../utils/sanitize';

const NOTE_COLORS = [
  { id: 'charcoal', label: 'Charcoal', swatch: '#2A2F3A' },
  { id: 'emerald', label: 'Deep Emerald', swatch: '#1F513F' },
  { id: 'midnight', label: 'Midnight Blue', swatch: '#223A66' },
  { id: 'slate', label: 'Slate', swatch: '#3B4559' },
  { id: 'maroon', label: 'Maroon', swatch: '#5E2738' },
  { id: 'amber', label: 'Amber', swatch: '#61481F' },
  { id: 'violet', label: 'Violet', swatch: '#45306B' },
];

interface Props {
  note: Note | null;
  folders: Folder[];
  templates: Template[];
  allTags: string[];
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotificationPermission: () => Promise<void>;
  onClose: () => void;
  onSave: (id: string, patch: Partial<Note>) => Promise<SaveResult>;
  onToggleChecklistItem: (noteId: string, itemId: string, completed: boolean) => Promise<SaveResult>;
  onAddChecklistItem: (noteId: string, text: string) => Promise<SaveResult>;
  onRemoveChecklistItem: (noteId: string, itemId: string) => Promise<SaveResult>;
  onUploadAttachments: (
    noteId: string,
    files: File[],
    onProgress?: (current: number, total: number, fileName: string) => void
  ) => Promise<{ added: number; errors: string[] }>;
  onRemoveAttachment: (noteId: string, attachmentId: string) => Promise<SaveResult>;
  onCopy: (note: Note, mode: CopyMode) => Promise<boolean>;
  onSaveTemplate: (tpl: Template) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'error') => void;
}

export const NoteEditor: React.FC<Props> = ({
  note,
  folders,
  templates,
  allTags,
  notificationPermission,
  onRequestNotificationPermission,
  onClose,
  onSave,
  onToggleChecklistItem,
  onAddChecklistItem,
  onRemoveChecklistItem,
  onUploadAttachments,
  onRemoveAttachment,
  onCopy,
  onSaveTemplate,
  onNotify,
}) => {
  const [title, setTitle] = useState('');
  const [plainTextMode, setPlainTextMode] = useState(false);
  const [rawText, setRawText] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveTimestamp, setSaveTimestamp] = useState<string>('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [newCheck, setNewCheck] = useState('');
  const [newTag, setNewTag] = useState('');
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});

  const richRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<{ id: string; title: string; content: string } | null>(null);
  const saveSeqRef = useRef(0);
  const prevNoteIdRef = useRef<string | null>(null);

  // Execute a DB save and only clear pending state if persistence actually succeeded
  const commitSave = useCallback(
    async (id: string, patch: Partial<Note>, clearPendingMatch = false): Promise<SaveResult> => {
      const seq = ++saveSeqRef.current;
      setSaveStatus('saving');
      setSaveError(null);
      const result = await onSave(id, patch);

      if (result.ok && clearPendingMatch && pendingPatchRef.current?.id === id) {
        // Clear pending patch only if no newer edit arrived while saving
        if (
          pendingPatchRef.current.title === patch.title &&
          pendingPatchRef.current.content === patch.content
        ) {
          pendingPatchRef.current = null;
        }
      }

      if (seq === saveSeqRef.current) {
        if (result.ok && result.note) {
          setSaveStatus('saved');
          setSaveTimestamp(new Date(result.note.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        } else {
          setSaveStatus('error');
          setSaveError(result.error || 'Failed to save changes.');
        }
      }
      return result;
    },
    [onSave]
  );

  // Flush pending debounced edits; returns { ok: true } if nothing pending or save succeeded
  const flushPendingSave = useCallback(async (): Promise<SaveResult> => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (!pending) return { ok: true, note: null };
    return commitSave(pending.id, { title: pending.title, content: pending.content }, true);
  }, [commitSave]);

  // Flush pending edits from previous note BEFORE loading a newly selected note
  useEffect(() => {
    const prevId = prevNoteIdRef.current;
    const nextId = note?.id ?? null;

    if (prevId && prevId !== nextId && pendingPatchRef.current?.id === prevId) {
      void flushPendingSave();
    }

    prevNoteIdRef.current = nextId;
    if (!note) return;

    setTitle(note.title);
    const safeHtml = sanitizeHtml(note.content || '');
    setRawText(stripHtmlToPlainText(safeHtml));
    if (richRef.current) {
      richRef.current.innerHTML = safeHtml;
    }
    setPlainTextMode(false);
    setSaveStatus('saved');
    setSaveError(null);
    setSaveTimestamp(new Date(note.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  }, [note?.id]);

  // Hydrate Blob object URLs for attachment previews/downloads and clean them up cleanly
  useEffect(() => {
    if (!note || note.attachments.length === 0) {
      setAttachmentUrls({});
      return;
    }
    let cancelled = false;
    const createdUrls: string[] = [];

    (async () => {
      const nextMap: Record<string, string> = {};
      for (const att of note.attachments) {
        if (att.dataUrl) {
          nextMap[att.id] = att.dataUrl;
        } else {
          try {
            const rec = await db.attachmentBlobs.get(att.id);
            if (rec?.blob) {
              const url = URL.createObjectURL(rec.blob);
              createdUrls.push(url);
              nextMap[att.id] = url;
            }
          } catch {
            // Skip unreadable blob
          }
        }
      }
      if (!cancelled) {
        setAttachmentUrls(nextMap);
      } else {
        createdUrls.forEach((u) => URL.revokeObjectURL(u));
      }
    })();

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [note?.id, note?.attachments]);

  // Protect against data loss on browser navigation, tab backgrounding, or refresh
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingPatchRef.current || saveStatus === 'saving' || saveStatus === 'error') {
        void flushPendingSave();
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const onVisibilityOrHide = () => {
      if (pendingPatchRef.current) {
        void flushPendingSave();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') onVisibilityOrHide();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onVisibilityOrHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onVisibilityOrHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flushPendingSave, saveStatus]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  if (!note) return null;

  const scheduleContentSave = (nextTitle: string, nextContent: string) => {
    setSaveStatus('saving');
    setSaveError(null);
    pendingPatchRef.current = { id: note.id, title: nextTitle, content: nextContent };
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void flushPendingSave();
    }, 300);
  };

  // Block closing if pending save fails so user never loses edits
  const handleClose = async () => {
    const flushed = await flushPendingSave();
    if (!flushed.ok) {
      onNotify('Changes could not be saved. Please retry before closing.', 'error');
      return;
    }
    onClose();
  };

  const handleToggleMode = () => {
    if (!plainTextMode) {
      const currentHtml = richRef.current?.innerHTML || note.content || '';
      setRawText(stripHtmlToPlainText(currentHtml));
      setPlainTextMode(true);
    } else {
      const safeHtml = plainTextToSafeHtml(rawText);
      setPlainTextMode(false);
      requestAnimationFrame(() => {
        if (richRef.current) richRef.current.innerHTML = safeHtml;
      });
      scheduleContentSave(title, safeHtml);
    }
  };

  const execRichCommand = (cmd: string, value?: string) => {
    richRef.current?.focus();
    document.execCommand(cmd, false, value);
    scheduleContentSave(title, richRef.current?.innerHTML || '');
  };

  const handleApplyTemplate = async (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    // Flush pending edits first so template does not silently race with older unsaved changes
    const flushed = await flushPendingSave();
    if (!flushed.ok) {
      onNotify('Save current changes before applying a template.', 'error');
      return;
    }
    const safeContent = sanitizeHtml(tpl.content);
    const res = await commitSave(note.id, {
      title: tpl.title,
      content: safeContent,
      checklist: tpl.checklist.map((c) => ({ ...c, id: crypto.randomUUID() })),
      tags: tpl.tags,
      color: tpl.color,
    });
    if (res.ok) {
      setTitle(tpl.title);
      setRawText(stripHtmlToPlainText(safeContent));
      if (richRef.current) richRef.current.innerHTML = safeContent;
    }
  };

  const handleArchiveOrTrash = async (patch: Partial<Note>) => {
    const flushed = await flushPendingSave();
    if (!flushed.ok) {
      onNotify('Could not save pending changes before moving note. Please retry.', 'error');
      return;
    }
    const res = await commitSave(note.id, patch);
    if (!res.ok) {
      onNotify(res.error || 'Action failed. Note kept open.', 'error');
      return;
    }
    onClose();
  };

  const handleCopy = async (mode: CopyMode) => {
    const flushed = await flushPendingSave();
    const latest = flushed.note || note;
    await onCopy(latest, mode);
  };

  const handleAttachmentFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadProgress(`Uploading 1 / ${files.length}...`);
    const result = await onUploadAttachments(note.id, files, (cur, total, name) => {
      setUploadProgress(`Uploading ${cur}/${total}: ${name}`);
    });
    setUploadProgress(null);
    if (result.added > 0) {
      onNotify(`Attached ${result.added} file${result.added === 1 ? '' : 's'}.`, 'success');
    }
    if (result.errors.length > 0) {
      onNotify(result.errors[0], 'error');
    }
  };

  const downloadSingle = async (ext: 'md' | 'txt') => {
    const flushed = await flushPendingSave();
    const latest = flushed.note || note;
    const body =
      ext === 'md'
        ? `# ${latest.title || 'Untitled'}\n\n${formatNoteForCopy(latest, 'body')}`.trim()
        : formatNoteForCopy(latest, 'full');
    const blob = new Blob([body], { type: ext === 'md' ? 'text/markdown' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(latest.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'note'}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tintClass = `note-tint-${note.color || 'charcoal'}`;
  const reminderTime = note.reminderAt ? Date.parse(note.reminderAt) : NaN;
  const isOverdue = !Number.isNaN(reminderTime) && reminderTime <= Date.now();

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5" onClick={() => void handleClose()}>
      <div
        className={`w-full max-w-4xl max-h-[92vh] rounded-2xl border border-[var(--border-subtle)] ${tintClass} shadow-2xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleClose()}
              className="p-2 rounded-lg hover:bg-white/10"
              aria-label="Save and close editor"
              title="Save & close (Esc)"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            {saveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                Saving...
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Saved{saveTimestamp ? ` · ${saveTimestamp}` : ''}
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-400" title={saveError || ''}>
                <AlertCircle className="w-3.5 h-3.5" />
                Save Failed
                <button
                  type="button"
                  onClick={() => {
                    if (pendingPatchRef.current) {
                      void flushPendingSave();
                    } else {
                      void commitSave(note.id, {
                        title,
                        content: plainTextMode ? plainTextToSafeHtml(rawText) : richRef.current?.innerHTML || '',
                      });
                    }
                  }}
                  className="underline ml-1 hover:text-rose-300"
                >
                  Retry
                </button>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value=""
              onChange={(e) => void handleApplyTemplate(e.target.value)}
              className="h-8 px-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border-subtle)] text-xs"
            >
              <option value="">Apply template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={async () => {
                const flushed = await flushPendingSave();
                if (!flushed.ok) return;
                onSaveTemplate({
                  id: crypto.randomUUID(),
                  name: title.trim() || 'Custom Template',
                  title,
                  content: plainTextMode ? plainTextToSafeHtml(rawText) : richRef.current?.innerHTML || '',
                  checklist: note.checklist.map((c) => ({ text: c.text, completed: false })),
                  tags: note.tags,
                  color: note.color,
                });
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] text-xs hover:bg-white/5"
            >
              Save Template
            </button>

            <button
              type="button"
              onClick={handleToggleMode}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] text-xs font-mono hover:bg-white/5"
              title="Switch between Rich Text and Plain Text editing"
            >
              {plainTextMode ? 'Plain Text' : 'Rich Text'}
            </button>

            <button
              type="button"
              onClick={() => void handleCopy('title')}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-indigo-400 flex items-center gap-1.5"
              title="Copy title only"
            >
              <Heading className="w-3.5 h-3.5" />Title
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('body')}
              className="h-8 px-3 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 text-xs font-medium flex items-center gap-1.5"
              title="Copy content only"
            >
              <Copy className="w-3.5 h-3.5" />Content
            </button>

            <button
              type="button"
              onClick={() => void commitSave(note.id, { isPinned: !note.isPinned })}
              className={`h-8 w-8 rounded-lg border border-[var(--border-subtle)] flex items-center justify-center ${note.isPinned ? 'text-indigo-400 border-indigo-400/50' : ''}`}
              aria-label="Pin note"
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void commitSave(note.id, { isFavorite: !note.isFavorite })}
              className={`h-8 w-8 rounded-lg border border-[var(--border-subtle)] flex items-center justify-center ${note.isFavorite ? 'text-amber-400 border-amber-400/50' : ''}`}
              aria-label="Favorite note"
            >
              <Star className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void downloadSingle('md')}
              className="h-8 px-2 rounded-lg border border-[var(--border-subtle)] text-xs font-mono hover:bg-white/5"
              title="Download as Markdown"
            >
              .md
            </button>
            <button
              type="button"
              onClick={() => void downloadSingle('txt')}
              className="h-8 px-2 rounded-lg border border-[var(--border-subtle)] text-xs font-mono hover:bg-white/5"
              title="Download as Plain Text"
            >
              .txt
            </button>
          </div>
        </div>

        {/* Rich Text Formatting Toolbar */}
        {!plainTextMode && (
          <div className="px-4 sm:px-5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/50 flex flex-wrap items-center gap-1 text-xs">
            <button type="button" onClick={() => execRichCommand('bold')} className="px-2 py-1 rounded hover:bg-white/10 font-bold" title="Bold">B</button>
            <button type="button" onClick={() => execRichCommand('italic')} className="px-2 py-1 rounded hover:bg-white/10 italic" title="Italic">I</button>
            <button type="button" onClick={() => execRichCommand('underline')} className="px-2 py-1 rounded hover:bg-white/10 underline" title="Underline">U</button>
            <span className="w-px h-4 bg-[var(--border-subtle)] mx-1" />
            <button type="button" onClick={() => execRichCommand('formatBlock', 'H1')} className="px-2 py-1 rounded hover:bg-white/10 font-mono" title="Heading 1">H1</button>
            <button type="button" onClick={() => execRichCommand('formatBlock', 'H2')} className="px-2 py-1 rounded hover:bg-white/10 font-mono" title="Heading 2">H2</button>
            <span className="w-px h-4 bg-[var(--border-subtle)] mx-1" />
            <button type="button" onClick={() => execRichCommand('insertUnorderedList')} className="p-1.5 rounded hover:bg-white/10" title="Bullet list"><List className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => execRichCommand('insertOrderedList')} className="p-1.5 rounded hover:bg-white/10" title="Numbered list"><ListOrdered className="w-3.5 h-3.5" /></button>
            <span className="w-px h-4 bg-[var(--border-subtle)] mx-1" />
            <button type="button" onClick={() => execRichCommand('undo')} className="p-1.5 rounded hover:bg-white/10" title="Undo"><Undo2 className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => execRichCommand('redo')} className="p-1.5 rounded hover:bg-white/10" title="Redo"><Redo2 className="w-3.5 h-3.5" /></button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-5">
          <input
            value={title}
            onChange={(e) => {
              const nextTitle = e.target.value;
              setTitle(nextTitle);
              const nextContent = plainTextMode ? plainTextToSafeHtml(rawText) : richRef.current?.innerHTML || '';
              scheduleContentSave(nextTitle, nextContent);
            }}
            placeholder="Untitled Note"
            className="w-full bg-transparent text-2xl font-semibold tracking-tight focus:outline-none placeholder:text-[var(--text-muted)]"
          />

          {plainTextMode ? (
            <textarea
              value={rawText}
              onChange={(e) => {
                const nextRaw = e.target.value;
                setRawText(nextRaw);
                scheduleContentSave(title, plainTextToSafeHtml(nextRaw));
              }}
              rows={9}
              placeholder="Write plain text..."
              className="w-full rounded-xl bg-[var(--bg-app)]/60 border border-[var(--border-subtle)] p-4 font-mono text-sm leading-relaxed focus:outline-none focus:border-indigo-400/60"
            />
          ) : (
            <div
              ref={richRef}
              contentEditable
              suppressContentEditableWarning
              data-placeholder="Start writing..."
              onInput={() => scheduleContentSave(title, richRef.current?.innerHTML || '')}
              className="rich-editor min-h-[160px] text-sm sm:text-[15px] leading-relaxed focus:outline-none"
            />
          )}

          {/* Atomic Checklist */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Checklist</span>
              {note.checklist.length > 0 && (
                <button type="button" onClick={() => void handleCopy('checklist')} className="text-xs text-indigo-400 hover:underline flex items-center gap-1">
                  <Copy className="w-3 h-3" />Copy checklist
                </button>
              )}
            </div>
            {note.checklist.map((item) => (
              <div key={item.id} className="flex items-center gap-2 group">
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={(e) => void onToggleChecklistItem(note.id, item.id, e.target.checked)}
                  className="accent-indigo-500 cursor-pointer"
                />
                <span className={`flex-1 text-sm ${item.completed ? 'line-through opacity-50' : ''}`}>{item.text}</span>
                <button
                  type="button"
                  onClick={() => void onRemoveChecklistItem(note.id, item.id)}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/15 text-rose-400 transition"
                  aria-label="Remove checklist item"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <input
              value={newCheck}
              onChange={(e) => setNewCheck(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newCheck.trim()) {
                  e.preventDefault();
                  void onAddChecklistItem(note.id, newCheck);
                  setNewCheck('');
                }
              }}
              placeholder="Add checklist item + Enter..."
              className="w-full bg-transparent text-sm focus:outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>

          {/* Blob-Backed Attachments */}
          <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">Attachments</span>
                {uploadProgress && <span className="text-[11px] font-mono text-indigo-400">{uploadProgress}</span>}
              </div>
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-white/5">
                <Paperclip className="w-3.5 h-3.5" />Attach File (max 5 MB)
                <input
                  type="file"
                  multiple
                  accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.md,.json,.csv"
                  className="hidden"
                  onChange={(e) => {
                    void handleAttachmentFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {note.attachments.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {note.attachments.map((att) => {
                  const href = attachmentUrls[att.id] || att.dataUrl || '';
                  return (
                    <div key={att.id} className="flex items-center justify-between gap-2 p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)]/60">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {att.type.startsWith('image/') && href ? (
                          <img src={href} alt={att.name} className="w-10 h-10 rounded-lg object-cover shrink-0 border border-[var(--border-subtle)]" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-indigo-500/15 flex items-center justify-center shrink-0 text-indigo-400">
                            <File className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{att.name}</div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)]">{(att.size / 1024).toFixed(1)} KB</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {href && (
                          <a href={href} download={att.name} className="p-1.5 rounded hover:bg-white/10 text-[var(--text-secondary)]" aria-label={`Download ${att.name}`}>
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void onRemoveAttachment(note.id, att.id)}
                          className="p-1.5 rounded hover:bg-rose-500/15 text-rose-400"
                          aria-label={`Remove ${att.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-[var(--text-muted)]">No attachments yet.</div>
            )}
          </div>
        </div>

        {/* Bottom Metadata Bar: Folder, Reminder + Limitation Note, Tags, Colors, Archive/Trash */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-app)]/60 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={note.folderId || ''}
                onChange={(e) => void commitSave(note.id, { folderId: e.target.value || null })}
                className="h-8 px-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)]"
              >
                <option value="">No Folder</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>

              <div className="inline-flex items-center gap-1.5">
                <Bell className={`w-3.5 h-3.5 ${isOverdue ? 'text-rose-400' : 'text-[var(--text-muted)]'}`} />
                <input
                  type="datetime-local"
                  value={note.reminderAt || ''}
                  onChange={(e) => void commitSave(note.id, { reminderAt: e.target.value || null })}
                  className={`h-8 px-2 rounded-lg bg-[var(--bg-card)] border text-xs ${
                    isOverdue ? 'border-rose-500/50 text-rose-300' : 'border-[var(--border-subtle)]'
                  }`}
                  aria-label="Reminder date and time"
                />
                {note.reminderAt && (
                  <button
                    type="button"
                    onClick={() => void commitSave(note.id, { reminderAt: null })}
                    className="p-1 rounded hover:bg-white/10 text-[var(--text-muted)]"
                    title="Clear reminder"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                {notificationPermission === 'default' && (
                  <button
                    type="button"
                    onClick={() => void onRequestNotificationPermission()}
                    className="px-2 py-1 rounded-lg border border-indigo-400/40 text-indigo-300 hover:bg-indigo-500/15 text-[11px]"
                  >
                    Enable Alerts
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  list="existing-tags-list"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTag.trim()) {
                      e.preventDefault();
                      const clean = newTag.trim().replace(/^#/, '');
                      if (clean) {
                        void commitSave(note.id, { tags: Array.from(new Set([...note.tags, clean])) });
                      }
                      setNewTag('');
                    }
                  }}
                  placeholder="Add tag + Enter"
                  className="h-8 w-28 px-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-indigo-400"
                />
                <datalist id="existing-tags-list">
                  {allTags.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                {note.tags.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 font-mono text-[11px]">
                    #{t}
                    <button
                      type="button"
                      onClick={() => void commitSave(note.id, { tags: note.tags.filter((x) => x !== t) })}
                      aria-label={`Remove tag ${t}`}
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                {NOTE_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void commitSave(note.id, { color: c.id })}
                    className={`w-4 h-4 rounded-full border-2 transition ${note.color === c.id ? 'border-indigo-400 scale-110' : 'border-white/20'}`}
                    style={{ background: c.swatch }}
                    title={c.label}
                    aria-label={`Color ${c.label}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleArchiveOrTrash({ isArchived: !note.isArchived, isPinned: false })}
                className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] flex items-center justify-center hover:bg-white/10"
                title={note.isArchived ? 'Unarchive' : 'Archive'}
              >
                <Archive className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleArchiveOrTrash({ isTrashed: true, isPinned: false })}
                className="h-8 w-8 rounded-lg border border-rose-500/30 text-rose-400 flex items-center justify-center hover:bg-rose-500/15"
                title="Move to Trash"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {note.reminderAt && (
            <div className="text-[11px] text-[var(--text-muted)]">
              {isOverdue && <span className="text-rose-400 font-medium mr-1.5">Reminder overdue.</span>}
              Reminders trigger while this app is open in your browser; delivery is not guaranteed when the browser is closed.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
