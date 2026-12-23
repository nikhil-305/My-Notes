export interface ChecklistItem {
  id: string;
  text: string;
  completed: boolean;
}

export interface NoteAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  /** Legacy Base64 data URL (preserved for backwards compatibility & JSON backups) */
  dataUrl?: string;
  /** True when binary payload is stored in the dedicated attachmentBlobs table */
  blobStored?: boolean;
}

export interface AttachmentBlobRecord {
  id: string;
  noteId: string;
  name: string;
  type: string;
  size: number;
  blob: Blob;
  createdAt: number;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  plainText: string;
  checklist: ChecklistItem[];
  folderId: string | null;
  tags: string[];
  color: string;
  isPinned: boolean;
  isFavorite: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  reminderAt: string | null;
  attachments: NoteAttachment[];
  order?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface Template {
  id: string;
  name: string;
  title: string;
  content: string;
  checklist: { text: string; completed: boolean }[];
  tags: string[];
  color: string;
}

export interface SearchHistoryItem {
  query: string;
  usedAt: number;
}

export type CopyMode = 'full' | 'body' | 'title' | 'checklist' | 'links';
export type QuickFilter = 'all' | 'pinned' | 'checklists' | 'links' | 'attachments' | 'reminders' | 'recent';
export type ViewMode = 'grid' | 'list';
export type CardDensity = 'comfortable' | 'compact';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ToastMessage {
  id: string;
  text: string;
  type: 'success' | 'info' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}
