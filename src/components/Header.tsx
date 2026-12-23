import React, { useEffect, useRef, useState } from 'react';
import { History, LayoutGrid, List, Menu, Moon, Plus, Rows3, Search, Sun, X } from 'lucide-react';
import { CardDensity, SearchHistoryItem, ViewMode } from '../types/note';

interface Props {
  searchInput: string;
  onSearchChange: (val: string) => void;
  onSearchCommit: (val: string) => void;
  onClearHistory: () => void;
  searchHistory: SearchHistoryItem[];
  searchInputRef: React.RefObject<HTMLInputElement>;
  viewMode: ViewMode;
  onViewModeChange: (v: ViewMode) => void;
  density: CardDensity;
  onDensityToggle: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onNewNote: () => void;
  onOpenMobileMenu: () => void;
}

export const Header: React.FC<Props> = ({
  searchInput,
  onSearchChange,
  onSearchCommit,
  onClearHistory,
  searchHistory,
  searchInputRef,
  viewMode,
  onViewModeChange,
  density,
  onDensityToggle,
  isDark,
  onToggleTheme,
  onNewNote,
  onOpenMobileMenu,
}) => {
  const [historyOpen, setHistoryOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <header className="sticky top-0 z-30 h-16 px-4 lg:px-8 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/90 backdrop-blur-md flex items-center gap-3">
      <button
        onClick={onOpenMobileMenu}
        className="lg:hidden h-10 w-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] flex items-center justify-center shrink-0"
        aria-label="Open navigation menu"
      >
        <Menu className="w-5 h-5" />
      </button>

      <div ref={searchWrapRef} className="relative flex-1 max-w-2xl">
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          value={searchInput}
          onFocus={() => setHistoryOpen(true)}
          onChange={(e) => onSearchChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onSearchCommit(searchInput);
              setHistoryOpen(false);
            }
          }}
          placeholder="Search notes, checklists, tags, links, folders..."
          className="w-full h-10 pl-10 pr-20 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-indigo-400/70"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
          {searchInput && (
            <button
              onClick={() => onSearchChange('')}
              className="p-1 rounded hover:bg-white/10 text-[var(--text-muted)]"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-mono rounded border border-[var(--border-subtle)] text-[var(--text-muted)]">
            Ctrl K
          </kbd>
        </div>

        {/* Usable Recent Search Suggestions */}
        {historyOpen && searchHistory.length > 0 && (
          <div className="absolute left-0 right-0 top-12 z-40 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl p-2">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <span>Recent Searches</span>
              <button onClick={onClearHistory} className="text-indigo-400 hover:underline">
                Clear
              </button>
            </div>
            <div className="mt-1 space-y-0.5">
              {searchHistory.map((item) => (
                <button
                  key={item.query}
                  onClick={() => {
                    onSearchChange(item.query);
                    onSearchCommit(item.query);
                    setHistoryOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)] text-left"
                >
                  <History className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  <span className="truncate">{item.query}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden sm:flex p-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)]">
          <button
            onClick={() => onViewModeChange('grid')}
            className={`p-1.5 rounded-md ${viewMode === 'grid' ? 'bg-indigo-500/20 text-indigo-400' : 'text-[var(--text-muted)]'}`}
            aria-label="Grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            onClick={() => onViewModeChange('list')}
            className={`p-1.5 rounded-md ${viewMode === 'list' ? 'bg-indigo-500/20 text-indigo-400' : 'text-[var(--text-muted)]'}`}
            aria-label="List view"
          >
            <List className="w-4 h-4" />
          </button>
        </div>
        <button
          onClick={onDensityToggle}
          className="hidden md:flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-xs text-[var(--text-secondary)]"
        >
          <Rows3 className="w-3.5 h-3.5" />
          {density === 'comfortable' ? 'Comfortable' : 'Compact'}
        </button>
        <button
          onClick={onToggleTheme}
          className="h-9 w-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] flex items-center justify-center text-[var(--text-secondary)]"
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          onClick={onNewNote}
          className="h-9 px-3.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">New Note</span>
        </button>
      </div>
    </header>
  );
};
