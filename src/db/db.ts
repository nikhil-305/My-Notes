import Dexie, { Table } from 'dexie';
import { AttachmentBlobRecord, Folder, Note, NoteAttachment, SearchHistoryItem, Template } from '../types/note';
import { stripHtmlSafely, validateAndSanitizeBackup } from '../utils/sanitize';

class MyNotesDatabase extends Dexie {
  notes!: Table<Note, string>;
  folders!: Table<Folder, string>;
  templates!: Table<Template, string>;
  searchHistory!: Table<SearchHistoryItem, string>;
  attachmentBlobs!: Table<AttachmentBlobRecord, string>;

  constructor() {
    super('MyNotesStudioDexieDB');

    this.version(1).stores({
      notes: 'id, folderId, isPinned, isFavorite, isArchived, isTrashed, updatedAt, createdAt, *tags',
      folders: 'id, name, createdAt',
      templates: 'id, name',
      searchHistory: 'query, usedAt',
    });

    // Version 2: Separate attachmentBlobs table + transactional normalization for older notes
    this.version(2)
      .stores({
        notes: 'id, folderId, isPinned, isFavorite, isArchived, isTrashed, updatedAt, createdAt, *tags',
        folders: 'id, name, createdAt',
        templates: 'id, name',
        searchHistory: 'query, usedAt',
        attachmentBlobs: 'id, noteId, createdAt',
      })
      .upgrade(async (tx) => {
        const now = Date.now();
        await tx
          .table<Note, string>('notes')
          .toCollection()
          .modify((note) => {
            if (typeof note.title !== 'string') note.title = '';
            if (typeof note.content !== 'string') note.content = '';
            if (typeof note.plainText !== 'string' || (!note.plainText && note.content)) {
              note.plainText = stripHtmlSafely(note.content);
            }
            if (!Array.isArray(note.checklist)) note.checklist = [];
            if (!Array.isArray(note.tags)) note.tags = [];
            if (!Array.isArray(note.attachments)) note.attachments = [];
            if (typeof note.color !== 'string') note.color = 'charcoal';
            if (note.folderId === undefined) note.folderId = null;
            if (note.reminderAt === undefined) note.reminderAt = null;
            note.isPinned = Boolean(note.isPinned);
            note.isFavorite = Boolean(note.isFavorite);
            note.isArchived = Boolean(note.isArchived);
            note.isTrashed = Boolean(note.isTrashed);
            if (!note.createdAt) note.createdAt = now;
            if (!note.updatedAt) note.updatedAt = note.createdAt;
          });
      });
  }
}

export const db = new MyNotesDatabase();

export const DEFAULT_TEMPLATES: Template[] = [
  { id: 'tpl-blank', name: 'Blank', title: '', content: '', checklist: [], tags: [], color: 'charcoal' },
  {
    id: 'tpl-daily',
    name: 'Daily Log',
    title: `Daily Log — ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
    content: '<h2>Top Priorities</h2><p>Focus on the highest-leverage task first.</p><h2>Notes</h2><p></p>',
    checklist: [
      { text: 'Review morning priorities', completed: false },
      { text: 'Complete deep work block', completed: false },
    ],
    tags: ['daily'],
    color: 'midnight',
  },
  {
    id: 'tpl-meeting',
    name: 'Meeting Notes',
    title: 'Meeting Notes — ',
    content: '<h2>Agenda</h2><ul><li>Updates</li><li>Blockers</li></ul><h2>Decisions</h2><p></p>',
    checklist: [{ text: 'Send follow-up summary', completed: false }],
    tags: ['meeting'],
    color: 'slate',
  },
  {
    id: 'tpl-checklist',
    name: 'Quick Checklist',
    title: 'Checklist',
    content: '',
    checklist: [
      { text: 'First item', completed: false },
      { text: 'Second item', completed: false },
    ],
    tags: ['tasks'],
    color: 'emerald',
  },
  {
    id: 'tpl-ref',
    name: 'Quick Reference',
    title: 'Reference — ',
    content: '<p>Key details and reusable notes:</p><ul><li>Main point</li></ul>',
    checklist: [],
    tags: ['reference'],
    color: 'violet',
  },
];

export function normalizeNoteRecord(raw: Partial<Note> & { id: string }): Note {
  const now = Date.now();
  const content = typeof raw.content === 'string' ? raw.content : '';
  const plainText =
    typeof raw.plainText === 'string' && raw.plainText.length > 0
      ? raw.plainText
      : stripHtmlSafely(content);
  return {
    id: raw.id,
    title: typeof raw.title === 'string' ? raw.title : '',
    content,
    plainText,
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    folderId: typeof raw.folderId === 'string' && raw.folderId ? raw.folderId : null,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    color: typeof raw.color === 'string' ? raw.color : 'charcoal',
    isPinned: Boolean(raw.isPinned),
    isFavorite: Boolean(raw.isFavorite),
    isArchived: Boolean(raw.isArchived),
    isTrashed: Boolean(raw.isTrashed),
    reminderAt: typeof raw.reminderAt === 'string' && raw.reminderAt ? raw.reminderAt : null,
    attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
    order: raw.order,
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : now,
  };
}

export async function getTotalAttachmentStorageBytes(): Promise<number> {
  const [notes, blobs] = await Promise.all([db.notes.toArray(), db.attachmentBlobs.toArray()]);
  const blobIds = new Set(blobs.map((b) => b.id));
  let total = blobs.reduce((sum, b) => sum + (b.size || b.blob.size || 0), 0);
  for (const n of notes) {
    for (const a of n.attachments || []) {
      if (!blobIds.has(a.id)) total += a.size || 0;
    }
  }
  return total;
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read attachment data.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string, fallbackType = 'application/octet-stream'): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);base64/.exec(header || '');
  const mime = mimeMatch ? mimeMatch[1] : fallbackType;
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function seedDatabaseIfEmpty(): Promise<void> {
  const tplCount = await db.templates.count();
  if (tplCount === 0) {
    await db.templates.bulkPut(DEFAULT_TEMPLATES);
  }

  const [noteCount, folderCount] = await Promise.all([db.notes.count(), db.folders.count()]);
  if (noteCount === 0 && folderCount === 0) {
    const now = Date.now();
    await db.transaction('rw', db.folders, db.notes, async () => {
      await db.folders.bulkPut([
        { id: 'f-work', name: 'Work', color: '#818CF8', createdAt: now - 86400000 * 2 },
        { id: 'f-daily', name: 'Daily Logs', color: '#34D399', createdAt: now - 86400000 },
        { id: 'f-personal', name: 'Personal', color: '#60A5FA', createdAt: now },
      ]);

      await db.notes.bulkPut([
        {
          id: 'n-welcome',
          title: 'Quick Start & One-Click Copy',
          content: '<p>Use the separate <strong>Title</strong> and <strong>Content</strong> buttons on any card to copy instantly without opening the note.</p>',
          plainText: 'Use the separate Title and Content buttons on any card to copy instantly without opening the note.',
          checklist: [
            { id: crypto.randomUUID(), text: 'Click Content on any card to copy body without opening it', completed: true },
            { id: crypto.randomUUID(), text: 'Click Title to copy only the heading', completed: false },
          ],
          folderId: 'f-work',
          tags: ['guide', 'productivity'],
          color: 'midnight',
          isPinned: true,
          isFavorite: true,
          isArchived: false,
          isTrashed: false,
          reminderAt: null,
          attachments: [],
          order: 0,
          createdAt: now - 3600000,
          updatedAt: now - 600000,
        },
        {
          id: 'n-weekly',
          title: 'Weekly Priorities & Follow-Ups',
          content: '<p>Wrap up client presentation slides, confirm Thursday meeting agenda, and send out the weekly recap before 5 PM.</p>',
          plainText: 'Wrap up client presentation slides, confirm Thursday meeting agenda, and send out the weekly recap before 5 PM.',
          checklist: [
            { id: crypto.randomUUID(), text: 'Finalize Q4 summary deck', completed: true },
            { id: crypto.randomUUID(), text: 'Share agenda with team', completed: false },
          ],
          folderId: 'f-work',
          tags: ['weekly', 'tasks'],
          color: 'emerald',
          isPinned: true,
          isFavorite: false,
          isArchived: false,
          isTrashed: false,
          reminderAt: null,
          attachments: [],
          order: 1,
          createdAt: now - 7200000,
          updatedAt: now - 1800000,
        },
      ]);
    });
  }
}

export async function exportDatabaseJson(): Promise<string> {
  const [notes, folders, templates, blobs] = await Promise.all([
    db.notes.toArray(),
    db.folders.toArray(),
    db.templates.toArray(),
    db.attachmentBlobs.toArray(),
  ]);

  const blobMap = new Map(blobs.map((b) => [b.id, b]));
  const portableNotes: Note[] = [];

  for (const rawNote of notes) {
    const n = normalizeNoteRecord(rawNote);
    const hydratedAttachments: NoteAttachment[] = [];
    for (const att of n.attachments) {
      if (att.dataUrl) {
        hydratedAttachments.push(att);
      } else {
        const rec = blobMap.get(att.id);
        if (rec) {
          const dataUrl = await blobToDataUrl(rec.blob);
          hydratedAttachments.push({ ...att, dataUrl });
        }
      }
    }
    portableNotes.push({ ...n, attachments: hydratedAttachments });
  }

  return JSON.stringify(
    {
      app: 'MY NOTES',
      version: 2,
      exportedAt: new Date().toISOString(),
      notes: portableNotes,
      folders,
      templates,
    },
    null,
    2
  );
}

export async function importDatabaseJson(raw: string): Promise<{ added: number; updated: number; skipped: number }> {
  const existingFolders = await db.folders.toArray();
  const existingFolderIds = new Set(existingFolders.map((f) => f.id));

  // Full validation BEFORE opening write transaction so malformed backups never partially import
  const validated = validateAndSanitizeBackup(raw, existingFolderIds);

  return db.transaction('rw', db.notes, db.folders, db.templates, db.attachmentBlobs, async () => {
    if (validated.folders.length > 0) {
      await db.folders.bulkPut(validated.folders);
    }
    if (validated.templates.length > 0) {
      await db.templates.bulkPut(validated.templates);
    }

    const existing = new Map((await db.notes.toArray()).map((n) => [n.id, normalizeNoteRecord(n)]));
    const notesToPut: Note[] = [];
    const blobsToPut: AttachmentBlobRecord[] = [];
    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (const incoming of validated.notes) {
      const local = existing.get(incoming.id);
      const shouldWrite = !local || (incoming.updatedAt || 0) > (local.updatedAt || 0);
      if (!shouldWrite) {
        skipped++;
        continue;
      }

      const leanAttachments: NoteAttachment[] = incoming.attachments.map((att) => {
        if (att.dataUrl) {
          const blob = dataUrlToBlob(att.dataUrl, att.type);
          blobsToPut.push({
            id: att.id,
            noteId: incoming.id,
            name: att.name,
            type: att.type,
            size: att.size || blob.size,
            blob,
            createdAt: Date.now(),
          });
          return { id: att.id, name: att.name, type: att.type, size: att.size || blob.size, blobStored: true };
        }
        return att;
      });

      notesToPut.push({ ...incoming, attachments: leanAttachments });
      if (!local) added++;
      else updated++;
    }

    if (blobsToPut.length > 0) {
      await db.attachmentBlobs.bulkPut(blobsToPut);
    }
    if (notesToPut.length > 0) {
      await db.notes.bulkPut(notesToPut);
    }
    return { added, updated, skipped };
  });
}
