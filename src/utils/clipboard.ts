import { CopyMode, Note } from '../types/note';
import { extractHrefLinks, stripHtmlSafely } from './sanitize';

export function stripHtmlToPlainText(html: string): string {
  return stripHtmlSafely(html);
}

export function extractLinks(text: string, html?: string): string[] {
  const fromText = text ? text.match(/https?:\/\/[^\s"'<>)\]]+/gi) || [] : [];
  const fromHref = html ? extractHrefLinks(html) : [];
  return Array.from(new Set([...fromText, ...fromHref]));
}

export function formatNoteForCopy(note: Note, mode: CopyMode = 'full'): string {
  const body = stripHtmlToPlainText(note.content || note.plainText || '');
  const checklist = (note.checklist || [])
    .map((item) => `${item.completed ? '- [x]' : '- [ ]'} ${item.text}`)
    .join('\n');

  switch (mode) {
    case 'title':
      return (note.title || '').trim();
    case 'body': {
      const bodyParts: string[] = [];
      if (body) bodyParts.push(body);
      if (checklist) bodyParts.push(checklist);
      return bodyParts.join('\n\n');
    }
    case 'checklist':
      return checklist;
    case 'links':
      return extractLinks([note.title || '', body, checklist].join('\n'), note.content).join('\n');
    case 'full':
    default: {
      const parts: string[] = [];
      if ((note.title || '').trim()) parts.push(note.title.trim());
      if (body) parts.push(body);
      if (checklist) parts.push(checklist);
      return parts.join('\n\n');
    }
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand when Clipboard API is denied or unavailable
    }
  }

  if (typeof document === 'undefined') return false;

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);

  const selection = document.getSelection();
  const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }

  document.body.removeChild(textarea);
  if (previousRange && selection) {
    selection.removeAllRanges();
    selection.addRange(previousRange);
  }
  return ok;
}
