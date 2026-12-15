import {
  Database,
  GithubLogo,
  Keyboard,
  List,
  PlugsConnected,
  WarningCircle,
} from '@phosphor-icons/react';
import type { StudioInfo } from '../lib/types';
import { adapterLabel, cn } from '../lib/utils';

interface HeaderProps {
  info?: StudioInfo;
  onOpenSidebar: () => void;
  onOpenShortcuts: () => void;
}

export function Header({
  info,
  onOpenSidebar,
  onOpenShortcuts,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface/85 px-3 backdrop-blur-md sm:px-4">
      <button
        type="button"
        onClick={onOpenSidebar}
        className="icon-btn lg:hidden"
        aria-label="Open navigation"
      >
        <List size={18} />
      </button>

      <a href="#/" className="group flex items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent shadow-[0_0_20px_-6px_rgb(34_197_94/0.5)]">
          <Database size={16} weight="fill" />
        </span>
        <span className="flex flex-col leading-none">
          <span className="font-mono text-[13px] font-semibold tracking-tight text-ink">
            any-db-studio
          </span>
          <span className="mt-1 hidden font-mono text-[9px] tracking-[0.18em] text-faint uppercase sm:block">
            database workbench
          </span>
        </span>
      </a>

      <div className="mx-2 hidden h-5 w-px bg-line sm:block" />

      <div className="hidden items-center gap-2 sm:flex">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
            info?.connected
              ? 'border-accent/25 bg-accent/10 text-accent'
              : 'border-danger/25 bg-danger/10 text-danger'
          )}
        >
          {info?.connected ? (
            <PlugsConnected size={12} weight="fill" />
          ) : (
            <WarningCircle size={12} weight="fill" />
          )}
          {info?.connected ? 'Connected' : 'Disconnected'}
        </span>

        {info?.adapter ? (
          <span className="badge font-mono text-[10px]">
            {adapterLabel(info.adapter)}
          </span>
        ) : null}
      </div>

      <div className="ml-auto flex items-center gap-1">
        <span className="mr-1 hidden font-mono text-[10px] text-faint md:inline">
          v{info?.version ?? '0.0.0'}
        </span>

        <button
          type="button"
          onClick={onOpenShortcuts}
          className="icon-btn"
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
        >
          <Keyboard size={16} />
        </button>

        <a
          href="https://github.com/always-erfan/any-db-studio"
          target="_blank"
          rel="noreferrer"
          className="icon-btn"
          aria-label="Open any-db-studio on GitHub"
          title="GitHub repository"
        >
          <GithubLogo size={16} />
        </a>
      </div>
    </header>
  );
}
