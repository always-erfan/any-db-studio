import { useMemo, useState } from 'react';
import {
  Database,
  MagnifyingGlass,
  SquaresFour,
  Table,
  TerminalWindow,
  X,
} from '@phosphor-icons/react';
import type { Route } from '../lib/hooks';
import type { StudioInfo, TableInfo } from '../lib/types';
import {
  adapterLabel,
  cn,
  formatCompact,
  tableLabel,
} from '../lib/utils';
import { Skeleton } from './ui/Spinner';

interface SidebarProps {
  info?: StudioInfo;
  tables?: TableInfo[];
  loading: boolean;
  error?: Error | null;
  route: Route;
  onRetry: () => void;
  onNavigate?: () => void;
  searchInputId?: string;
}

interface NavLinkProps {
  active: boolean;
  href: string;
  icon: typeof Database;
  label: string;
  hint?: string;
  onClick?: () => void;
}

function NavLink({
  active,
  href,
  icon: Icon,
  label,
  hint,
  onClick,
}: NavLinkProps) {
  return (
    <a
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
        active
          ? 'bg-accent/10 text-ink'
          : 'text-muted hover:bg-white/[0.035] hover:text-ink'
      )}
    >
      <Icon
        size={16}
        weight={active ? 'fill' : 'regular'}
        className={active ? 'text-accent' : 'text-faint group-hover:text-muted'}
      />
      <span className="flex-1 font-medium">{label}</span>
      {hint ? <span className="kbd">{hint}</span> : null}
    </a>
  );
}

function TableItem({
  table,
  active,
  onClick,
}: {
  table: TableInfo;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <a
      href={`#/table/${encodeURIComponent(table.name)}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={tableLabel(table)}
      className={cn(
        'group flex items-center gap-2 rounded-lg py-1.5 pr-2 pl-2 text-xs transition-colors',
        active
          ? 'bg-accent/10 text-ink'
          : 'text-muted hover:bg-white/[0.035] hover:text-ink'
      )}
    >
      <Table
        size={13}
        weight={active ? 'bold' : 'regular'}
        className={cn('shrink-0', active ? 'text-accent' : 'text-faint')}
      />
      <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
        {table.name}
      </span>
      <span className="shrink-0 font-mono text-[9px] tabular-nums text-faint">
        {table.rowCount === undefined
          ? '—'
          : `${table.rowCountIsEstimate ? '~' : ''}${formatCompact(
              table.rowCount
            )}`}
      </span>
    </a>
  );
}

export function Sidebar({
  info,
  tables,
  loading,
  error,
  route,
  onRetry,
  onNavigate,
  searchInputId = 'table-search',
}: SidebarProps) {
  const [search, setSearch] = useState('');

  const groups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = (tables ?? []).filter((table) => {
      if (!query) return true;
      return (
        table.name.toLowerCase().includes(query) ||
        table.schema?.toLowerCase().includes(query)
      );
    });

    const map = new Map<string, TableInfo[]>();
    for (const table of filtered) {
      const key = table.schema ?? 'default';
      const list = map.get(key) ?? [];
      list.push(table);
      map.set(key, list);
    }

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [search, tables]);

  const tableCount = tables?.length ?? 0;

  return (
    <aside className="flex h-full w-full flex-col border-r border-line bg-surface/80 backdrop-blur">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <div className="relative flex-1">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint"
          />
          <input
            id={searchInputId}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tables"
            aria-label="Search tables"
            className="input h-8 pr-12 pl-8 text-xs"
          />
          <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2">
            <span className="kbd">/</span>
          </span>
        </div>
        <button
          type="button"
          onClick={onNavigate}
          className="icon-btn size-8 lg:hidden"
          aria-label="Close navigation"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="px-2 pb-2" aria-label="Main navigation">
        <NavLink
          active={route.view === 'overview'}
          href="#/"
          icon={SquaresFour}
          label="Overview"
          onClick={onNavigate}
        />
        <NavLink
          active={route.view === 'query'}
          href="#/query"
          icon={TerminalWindow}
          label="Query console"
          onClick={onNavigate}
        />
      </nav>

      <div className="flex items-center justify-between px-3 pt-3 pb-1.5">
        <span className="font-mono text-[10px] font-semibold tracking-[0.14em] text-faint uppercase">
          Tables
        </span>
        <span className="rounded-full bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted">
          {tableCount}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {loading ? (
          <div className="space-y-1 px-1 pt-1">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-7 w-full opacity-60" />
            ))}
          </div>
        ) : error ? (
          <div className="mx-1 mt-2 rounded-lg border border-danger/25 bg-danger/5 p-3">
            <p className="text-[11px] leading-relaxed text-danger">
              Could not load tables.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 text-[11px] font-medium text-ink underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        ) : groups.length === 0 ? (
          <p className="px-2 py-4 text-[11px] leading-relaxed text-faint">
            {search
              ? 'No tables match your search.'
              : 'This database has no tables yet.'}
          </p>
        ) : (
          <div className="space-y-3 pt-1">
            {groups.map(([schema, schemaTables]) => (
              <section key={schema}>
                <h3 className="mb-1 px-2 font-mono text-[9px] font-medium tracking-wider text-faint uppercase">
                  {schema}
                  <span className="ml-1.5 text-faint/70">
                    {schemaTables.length}
                  </span>
                </h3>
                <div className="space-y-0.5">
                  {schemaTables.map((table) => (
                    <TableItem
                      key={tableLabel(table)}
                      table={table}
                      active={
                        route.view === 'table' && route.table === table.name
                      }
                      onClick={() => onNavigate?.()}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent/10 text-accent">
            <Database size={15} weight="fill" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-ink">
              {adapterLabel(info?.adapter)}
            </p>
            <p className="truncate font-mono text-[10px] text-faint">
              {info?.connection?.database ?? 'Not connected'}
            </p>
          </div>
          <span
            className={cn(
              'size-1.5 shrink-0 rounded-full',
              info?.connected ? 'bg-accent' : 'bg-danger'
            )}
            title={info?.connected ? 'Connected' : 'Disconnected'}
          />
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[9px] text-faint">
          <span>v{info?.version ?? '0.0.0'}</span>
          <span>{info?.connection?.host ?? 'local'}</span>
        </div>
      </div>
    </aside>
  );
}
