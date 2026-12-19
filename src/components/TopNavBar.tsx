import type { User } from '../lib/firebase.ts';

export type WorkspaceTab = 'analyzer' | 'history' | 'simulator' | 'brief';

interface TopNavBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  isMenuOpen: boolean;
  onToggleMenu: () => void;
  user: User | null;
  onPrimaryAuthOrSave: () => void;
  canSaveCurrent: boolean;
  isSaving: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'analyzer', label: 'Analyzer' },
  { id: 'history', label: 'Drift History' },
  { id: 'simulator', label: 'Simulator' },
  { id: 'brief', label: 'Consult Brief' },
];

export function TopNavBar({
  activeTab,
  onSelectTab,
  isMenuOpen,
  onToggleMenu,
  user,
  onPrimaryAuthOrSave,
  canSaveCurrent,
  isSaving,
}: TopNavBarProps) {
  const primaryLabel = !user
    ? 'Sign In'
    : isSaving
      ? 'Saving...'
      : canSaveCurrent
        ? 'Save Checkup'
        : 'New Checkup';

  return (
    <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 md:gap-8 px-4 md:px-6 py-3 bg-white dark:bg-[#0B1120] border-b border-slate-200/90 dark:border-slate-800/90">
      {/* Zone 1: Tactile Animated Hamburger Trigger + Single Brand Wordmark */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          id="hamburger-menu-trigger"
          type="button"
          onClick={onToggleMenu}
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isMenuOpen}
          aria-controls="swasthlens-nav-drawer"
          className="group relative inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <span aria-hidden="true" className="relative flex flex-col justify-between w-4.5 h-3.5">
            <span
              className={`block h-0.5 w-full rounded-full bg-slate-800 dark:bg-slate-100 transition-transform duration-200 origin-center ${
                isMenuOpen ? 'translate-y-[6px] rotate-45' : ''
              }`}
            />
            <span
              className={`block h-0.5 rounded-full bg-blue-600 dark:bg-sky-400 transition-all duration-150 ${
                isMenuOpen ? 'w-full opacity-0 scale-x-0' : 'w-3.5 group-hover:w-full opacity-100'
              }`}
            />
            <span
              className={`block h-0.5 w-full rounded-full bg-slate-800 dark:bg-slate-100 transition-transform duration-200 origin-center ${
                isMenuOpen ? '-translate-y-[6px] -rotate-45' : ''
              }`}
            />
          </span>
        </button>

        <a
          href="#analyzer"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('analyzer');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          SwasthLens
        </a>
      </div>

      {/* Zone 2: 4 clean single-line navigation links */}
      <nav
        aria-label="Primary Workspace Views"
        className="hidden md:flex items-center gap-7 text-sm font-medium"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
                isActive
                  ? 'border-blue-600 text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onPrimaryAuthOrSave}
          disabled={isSaving}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {primaryLabel}
        </button>
      </div>
    </header>
  );
}
