import { ChecklistItem, Folder, Note, NoteAttachment, Template } from '../types/note';

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE',
  'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'PRE', 'CODE',
  'BLOCKQUOTE', 'A', 'DIV', 'SPAN',
]);

const ALLOWED_COLORS = new Set([
  'charcoal', 'emerald', 'midnight', 'slate', 'maroon', 'amber', 'violet',
]);

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
]);

export const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'txt', 'md', 'json', 'csv',
]);

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB per file
export const MAX_TOTAL_STORAGE_BYTES = 25 * 1024 * 1024; // 25 MB total attachments
export const MAX_BACKUP_FILE_BYTES = 20 * 1024 * 1024; // 20 MB max JSON backup
export const MAX_BACKUP_NOTES = 10000;
export const MAX_BACKUP_FOLDERS = 500;
export const MAX_BACKUP_TEMPLATES = 200;
export const SUPPORTED_BACKUP_VERSIONS = new Set([1, 2]);

export function validateAttachmentFile(file: { name: string; type: string; size: number }): string | null {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!ext || !ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return `"${file.name}" has an unsupported file extension (.${ext || 'none'}).`;
  }
  if (file.type && !ALLOWED_ATTACHMENT_MIMES.has(file.type)) {
    return `"${file.name}" has an unsupported file type (${file.type}).`;
  }
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `"${file.name}" exceeds the 5 MB per-file limit.`;
  }
  return null;
}

export function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToSafeHtml(text: string): string {
  if (!text.trim()) return '';
  return text
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function sanitizeHtml(dirty: string): string {
  if (!dirty || typeof dirty !== 'string') return '';
  if (typeof DOMParser === 'undefined') {
    return escapeHtml(dirty);
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(dirty, 'text/html');

  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'FORM', 'INPUT', 'TEXTAREA', 'BUTTON'].includes(tag)) {
      return null;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      const frag = document.createDocumentFragment();
      Array.from(el.childNodes).forEach((child) => {
        const cleaned = cleanNode(child);
        if (cleaned) frag.appendChild(cleaned);
      });
      return frag;
    }

    const safeEl = document.createElement(tag.toLowerCase());
    if (tag === 'A') {
      const href = (el.getAttribute('href') || '').trim();
      if (/^(https?:|mailto:)/i.test(href)) {
        safeEl.setAttribute('href', href);
        safeEl.setAttribute('target', '_blank');
        safeEl.setAttribute('rel', 'noopener noreferrer');
      }
    }

    Array.from(el.childNodes).forEach((child) => {
      const cleaned = cleanNode(child);
      if (cleaned) safeEl.appendChild(cleaned);
    });
    return safeEl;
  };

  const container = document.createElement('div');
  Array.from(doc.body.childNodes).forEach((child) => {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  });
  return container.innerHTML;
}

export function stripHtmlSafely(html: string): string {
  if (!html || typeof html !== 'string') return '';
  const normalized = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|h4|li|pre|blockquote)>/gi, '\n');
  if (typeof DOMParser === 'undefined') {
    return normalized.replace(/<[^>]*>/g, '').replace(/\n{3,}/g, '\n\n').trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(normalized, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

export function extractHrefLinks(html: string): string[] {
  if (!html || typeof html !== 'string') return [];
  const results: string[] = [];
  const hrefRegex = /href=["'](https?:\/\/[^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(html)) !== null) {
    if (match[1]) results.push(match[1]);
  }
  return Array.from(new Set(results));
}

function isValidTimestamp(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 && val <= 8640000000000000;
}

function isValidReminderDate(val: unknown): val is string {
  if (typeof val !== 'string' || !val.trim()) return false;
  const parsed = Date.parse(val);
  return !Number.isNaN(parsed);
}

function sanitizeChecklist(raw: unknown, noteId: string): ChecklistItem[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Note "${noteId}" has a malformed checklist (expected an array).`);
  }
  const seen = new Set<string>();
  return raw.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Note "${noteId}" has an invalid checklist item at index ${idx}.`);
    }
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : crypto.randomUUID();
    if (seen.has(id)) {
      throw new Error(`Note "${noteId}" contains duplicate checklist item ID "${id}".`);
    }
    seen.add(id);
    if (typeof rec.text !== 'string') {
      throw new Error(`Note "${noteId}" has a checklist item without valid text.`);
    }
    return {
      id,
      text: rec.text.slice(0, 500),
      completed: Boolean(rec.completed),
    };
  });
}

function sanitizeAttachments(raw: unknown, noteId: string): NoteAttachment[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Note "${noteId}" has malformed attachments (expected an array).`);
  }
  const seen = new Set<string>();
  return raw.map((a, idx) => {
    if (!a || typeof a !== 'object') {
      throw new Error(`Note "${noteId}" has an invalid attachment at index ${idx}.`);
    }
    const rec = a as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : crypto.randomUUID();
    if (seen.has(id)) {
      throw new Error(`Note "${noteId}" contains duplicate attachment ID "${id}".`);
    }
    seen.add(id);

    const name = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim().slice(0, 200) : '';
    const type = typeof rec.type === 'string' ? rec.type.trim().slice(0, 100) : '';
    const size = typeof rec.size === 'number' && Number.isFinite(rec.size) && rec.size >= 0 ? rec.size : -1;

    if (!name || size < 0 || size > MAX_ATTACHMENT_BYTES) {
      throw new Error(`Note "${noteId}" has an invalid or oversized attachment "${name || idx}".`);
    }

    const extErr = validateAttachmentFile({ name, type, size: Math.max(size, 1) });
    if (extErr) {
      throw new Error(`Invalid attachment in note "${noteId}": ${extErr}`);
    }

    const dataUrl = typeof rec.dataUrl === 'string' ? rec.dataUrl : undefined;
    if (dataUrl) {
      const m = /^data:([a-zA-Z0-9/+.-]+);base64,/.exec(dataUrl);
      if (!m || !ALLOWED_ATTACHMENT_MIMES.has(m[1])) {
        throw new Error(`Attachment "${name}" in note "${noteId}" has an unsafe or unsupported data URL.`);
      }
    }

    return {
      id,
      name,
      type: type || 'application/octet-stream',
      size,
      dataUrl,
      blobStored: Boolean(rec.blobStored),
    };
  });
}

export interface ValidatedBackup {
  version: number;
  notes: Note[];
  folders: Folder[];
  templates: Template[];
}

export function validateAndSanitizeBackup(rawJson: string, existingFolderIds?: Set<string>): ValidatedBackup {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    throw new Error('Backup file is empty.');
  }
  if (rawJson.length > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file exceeds the 20 MB maximum size limit.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup root must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;

  if (typeof obj.version !== 'number' || !SUPPORTED_BACKUP_VERSIONS.has(obj.version)) {
    throw new Error(`Unsupported backup version (${String(obj.version)}). Supported versions: 1, 2.`);
  }

  if (!Array.isArray(obj.notes)) {
    throw new Error('Backup is missing a valid "notes" array.');
  }
  if (obj.notes.length > MAX_BACKUP_NOTES) {
    throw new Error(`Backup contains too many notes (max ${MAX_BACKUP_NOTES}).`);
  }

  if (obj.folders !== undefined && !Array.isArray(obj.folders)) {
    throw new Error('Backup "folders" field must be an array.');
  }
  if (Array.isArray(obj.folders) && obj.folders.length > MAX_BACKUP_FOLDERS) {
    throw new Error(`Backup contains too many folders (max ${MAX_BACKUP_FOLDERS}).`);
  }

  if (obj.templates !== undefined && !Array.isArray(obj.templates)) {
    throw new Error('Backup "templates" field must be an array.');
  }
  if (Array.isArray(obj.templates) && obj.templates.length > MAX_BACKUP_TEMPLATES) {
    throw new Error(`Backup contains too many templates (max ${MAX_BACKUP_TEMPLATES}).`);
  }

  // Validate folders and detect duplicate folder IDs
  const folderIdSet = new Set<string>();
  const folders: Folder[] = [];
  for (let i = 0; i < (Array.isArray(obj.folders) ? obj.folders.length : 0); i++) {
    const rawF = (obj.folders as unknown[])[i];
    if (!rawF || typeof rawF !== 'object') {
      throw new Error(`Invalid folder entry at index ${i}.`);
    }
    const f = rawF as Record<string, unknown>;
    if (typeof f.id !== 'string' || !f.id.trim()) {
      throw new Error(`Folder at index ${i} is missing a valid ID.`);
    }
    const id = f.id.trim();
    if (folderIdSet.has(id)) {
      throw new Error(`Backup contains duplicate folder ID "${id}".`);
    }
    folderIdSet.add(id);

    if (typeof f.name !== 'string' || !f.name.trim()) {
      throw new Error(`Folder "${id}" is missing a valid name.`);
    }
    if (f.createdAt !== undefined && !isValidTimestamp(f.createdAt)) {
      throw new Error(`Folder "${id}" has an invalid createdAt timestamp.`);
    }

    folders.push({
      id,
      name: f.name.trim().slice(0, 80),
      color: typeof f.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(f.color) ? f.color : '#818CF8',
      createdAt: isValidTimestamp(f.createdAt) ? f.createdAt : Date.now(),
    });
  }

  // Validate notes, detect duplicate note IDs, validate timestamps & folder references
  const noteIdSet = new Set<string>();
  const notes: Note[] = [];
  let totalAttachmentBytes = 0;

  for (let i = 0; i < obj.notes.length; i++) {
    const rawN = obj.notes[i];
    if (!rawN || typeof rawN !== 'object') {
      throw new Error(`Invalid note entry at index ${i}.`);
    }
    const n = rawN as Record<string, unknown>;
    if (typeof n.id !== 'string' || !n.id.trim()) {
      throw new Error(`Note at index ${i} is missing a valid ID.`);
    }
    const id = n.id.trim();
    if (noteIdSet.has(id)) {
      throw new Error(`Backup contains duplicate note ID "${id}".`);
    }
    noteIdSet.add(id);

    if (n.createdAt !== undefined && !isValidTimestamp(n.createdAt)) {
      throw new Error(`Note "${id}" has an invalid createdAt timestamp.`);
    }
    if (n.updatedAt !== undefined && !isValidTimestamp(n.updatedAt)) {
      throw new Error(`Note "${id}" has an invalid updatedAt timestamp.`);
    }
    if (n.reminderAt !== undefined && n.reminderAt !== null && !isValidReminderDate(n.reminderAt)) {
      throw new Error(`Note "${id}" has an invalid reminderAt date.`);
    }

    let folderId: string | null = null;
    if (n.folderId !== undefined && n.folderId !== null && n.folderId !== '') {
      if (typeof n.folderId !== 'string') {
        throw new Error(`Note "${id}" has a malformed folderId.`);
      }
      folderId = n.folderId.trim();
      const existsInBackup = folderIdSet.has(folderId);
      const existsInDb = existingFolderIds ? existingFolderIds.has(folderId) : false;
      if (!existsInBackup && !existsInDb) {
        throw new Error(`Note "${id}" references unknown folder ID "${folderId}".`);
      }
    }

    const attachments = sanitizeAttachments(n.attachments, id);
    totalAttachmentBytes += attachments.reduce((sum, a) => sum + a.size, 0);
    if (totalAttachmentBytes > MAX_TOTAL_STORAGE_BYTES) {
      throw new Error('Total attachments in backup exceed the 25 MB storage limit.');
    }

    const safeContent = sanitizeHtml(typeof n.content === 'string' ? n.content : '');
    const plain = stripHtmlSafely(safeContent) || (typeof n.plainText === 'string' ? n.plainText : '');
    const color = typeof n.color === 'string' && ALLOWED_COLORS.has(n.color) ? n.color : 'charcoal';
    const now = Date.now();

    notes.push({
      id,
      title: typeof n.title === 'string' ? n.title.slice(0, 300) : '',
      content: safeContent,
      plainText: plain,
      checklist: sanitizeChecklist(n.checklist, id),
      folderId,
      tags: Array.isArray(n.tags)
        ? Array.from(
            new Set(
              n.tags
                .filter((t): t is string => typeof t === 'string')
                .map((t) => t.trim().replace(/^#/, '').slice(0, 40))
                .filter(Boolean)
            )
          )
        : [],
      color,
      isPinned: Boolean(n.isPinned),
      isFavorite: Boolean(n.isFavorite),
      isArchived: Boolean(n.isArchived),
      isTrashed: Boolean(n.isTrashed),
      reminderAt: typeof n.reminderAt === 'string' && n.reminderAt.trim() ? n.reminderAt.trim() : null,
      attachments,
      order: typeof n.order === 'number' && Number.isFinite(n.order) ? n.order : undefined,
      createdAt: isValidTimestamp(n.createdAt) ? n.createdAt : now,
      updatedAt: isValidTimestamp(n.updatedAt) ? n.updatedAt : now,
    });
  }

  // Validate templates
  const templateIdSet = new Set<string>();
  const templates: Template[] = [];
  if (Array.isArray(obj.templates)) {
    for (let i = 0; i < obj.templates.length; i++) {
      const rawT = obj.templates[i];
      if (!rawT || typeof rawT !== 'object') {
        throw new Error(`Invalid template entry at index ${i}.`);
      }
      const t = rawT as Record<string, unknown>;
      if (typeof t.id !== 'string' || !t.id.trim() || typeof t.name !== 'string' || !t.name.trim()) {
        throw new Error(`Template at index ${i} is missing a valid ID or name.`);
      }
      const id = t.id.trim();
      if (templateIdSet.has(id)) {
        throw new Error(`Backup contains duplicate template ID "${id}".`);
      }
      templateIdSet.add(id);

      templates.push({
        id,
        name: t.name.trim().slice(0, 80),
        title: typeof t.title === 'string' ? t.title.slice(0, 200) : '',
        content: sanitizeHtml(typeof t.content === 'string' ? t.content : ''),
        checklist: Array.isArray(t.checklist)
          ? t.checklist
              .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object' && typeof (c as Record<string, unknown>).text === 'string')
              .map((c) => ({ text: (c.text as string).slice(0, 500), completed: Boolean(c.completed) }))
          : [],
        tags: Array.isArray(t.tags)
          ? t.tags.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
          : [],
        color: typeof t.color === 'string' && ALLOWED_COLORS.has(t.color) ? t.color : 'charcoal',
      });
    }
  }

  return { version: obj.version, notes, folders, templates };
}
