# MY NOTES — Local-First Personal Notes Studio

A fast, zero-backend personal notes application built with **React 18**, **TypeScript**, **Vite**, **Tailwind CSS**, and **Dexie (IndexedDB)**—designed for instant capture, one-click clipboard workflows, and reliable offline persistence.

**Live Demo:** [https://own-notes.netlify.app](https://own-notes.netlify.app/)

---

## Features

- **One-Click Copy System:** Separate **Title** and **Content** copy buttons on every note card (no need to open the note first), plus a copy menu for full note, checklist items, or extracted links.
- **Local-First IndexedDB Persistence:** Powered by Dexie with per-note serialized save queues, flush-on-close/switch protection, and dedicated `Blob` storage for file attachments (preserving legacy Base64 compatibility).
- **Instant Full-Text Search:** Debounced search (`Ctrl/Cmd + K`) across titles, rich-text/plain-text content, hyperlink URLs, checklists, tags, folders, and attachment filenames, with recent search history and quick filter chips.
- **Distraction-Free Editor:** Switch between **Rich Text** and **Plain Text** modes, manage interactive checklists, apply reusable templates, attach files (up to 5 MB each / 25 MB total), color-code notes, and export individual notes as `.md` or `.txt`.
- **Organization & Reminders:** Persistent desktop sidebar with slide-out mobile drawer, interactive folder cards, custom folder creation/renaming/deletion, pinning, favorites, archive, trash recovery, and in-browser reminders with overdue badges.
- **Safe Backup & Restore:** One-click JSON export and schema-validated, HTML-sanitized atomic JSON import with deduplication by `id` and `updatedAt`.
- **Dark & Light Themes:** Deep charcoal dark theme by default with a smooth light theme toggle and reduced-motion support.

---

## Keyboard Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Focus instant search | `Ctrl / Cmd + K` |
| Create a new note | `Ctrl / Cmd + N` |
| Copy selected note content | `Ctrl / Cmd + Shift + C` |
| Close editor or modal | `Esc` |
| Open shortcuts help | `?` |

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite
- **Styling & Icons:** Tailwind CSS, Lucide React
- **Local Database:** Dexie.js (IndexedDB)
- **Hosting:** Netlify (static SPA with `public/_redirects`)

---

## Project Structure

```text
my-notes-netlify/
├── public/
│   └── _redirects            # SPA fallback routing for Netlify
├── src/
│   ├── components/
│   │   ├── FolderCard.tsx    # Interactive folder cards
│   │   ├── FolderModal.tsx   # Create, rename & delete folders
│   │   ├── Header.tsx        # Search bar, history, view & theme toggles
│   │   ├── NoteCard.tsx      # Separate Title/Content copy & quick actions
│   │   ├── NoteEditor.tsx    # Auto-saving rich/plain editor & attachments
│   │   ├── ShortcutHelp.tsx  # Keyboard shortcut reference modal
│   │   ├── Sidebar.tsx       # Desktop persistent / mobile slide-out navigation
│   │   └── ToastContainer.tsx
│   ├── db/
│   │   └── db.ts             # Dexie v2 schema, Blob table & atomic import/export
│   ├── hooks/
│   │   └── useNotes.ts       # Serialized saves, atomic checklists, search & reminders
│   ├── types/
│   │   └── note.ts           # TypeScript interfaces
│   ├── utils/
│   │   ├── clipboard.ts      # Safe text formatting & clipboard fallback
│   │   └── sanitize.ts       # DOMParser HTML sanitizer & backup validator
│   └── App.tsx
└── vite.config.ts
