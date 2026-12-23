import React from 'react';
import { Pencil } from 'lucide-react';
import { Folder, Note } from '../types/note';

interface Props {
  folder: Folder;
  notes: Note[];
  onOpen: (id: string) => void;
  onEdit: (folder: Folder) => void;
}

export const FolderCard: React.FC<Props> = React.memo(({ folder, notes, onOpen, onEdit }) => (
  <div className="folder-tile group relative w-40 sm:w-44 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]/80 hover:border-indigo-400/45 p-3 text-center transition">
    <button
      onClick={(e) => {
        e.stopPropagation();
        onEdit(folder);
      }}
      className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg bg-[var(--bg-app)]/80 border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
      aria-label={`Edit folder ${folder.name}`}
      title="Rename or delete folder"
    >
      <Pencil className="w-3 h-3" />
    </button>
    <button onClick={() => onOpen(folder.id)} className="w-full focus:outline-none">
      <div className="relative w-28 h-[76px] mx-auto my-3">
        <div
          className="absolute inset-0 rounded-xl border"
          style={{ borderColor: `${folder.color}44`, background: `${folder.color}18` }}
        >
          <div
            className="absolute -top-2 left-0 w-11 h-3 rounded-t-md border border-b-0"
            style={{ borderColor: `${folder.color}55`, background: `${folder.color}33` }}
          />
        </div>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={`folder-paper folder-paper-${i + 1} absolute left-3.5 right-3.5 bottom-2.5 h-12 rounded-md bg-[var(--bg-card)] border border-[var(--border-subtle)] p-1.5 text-left shadow`}
          >
            <div className="text-[8px] font-semibold truncate">{notes[i]?.title || 'Note'}</div>
          </div>
        ))}
        <div className="folder-front absolute -left-0.5 -right-0.5 bottom-0 h-14 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 flex items-end justify-between p-2.5 shadow-lg">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: folder.color }} />
          <span className="text-[10px] font-mono opacity-70">{notes.length}</span>
        </div>
      </div>
      <div className="text-xs font-semibold truncate">{folder.name}</div>
      <div className="text-[11px] text-[var(--text-muted)]">
        {notes.length} {notes.length === 1 ? 'note' : 'notes'}
      </div>
    </button>
  </div>
));
