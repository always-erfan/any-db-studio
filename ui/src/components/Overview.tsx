import { useMemo } from 'react';
import {
  ArrowRight,
  CheckCircle,
  Columns,
  Database,
  Key,
  Rows,
  Table,
  TerminalWindow,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import type { StudioInfo, TableInfo } from '../lib/types';
import {
  adapterLabel,
  cn,
  formatCompact,
  formatNumber,
  tableLabel,
} from '../lib/utils';
import { EmptyState } from './ui/EmptyState';
import { Skeleton } from './ui/Spinner';

interface OverviewProps {
  info?: StudioInfo;
  tables?: TableInfo[];
  loading: boolean;
  error?: Error | null;
  onRetry: () => void;
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  accent,
}: {
  icon: typeof Table;
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
}) {
  return (
    <div className="panel animate-rise-in p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-medium tracking-wide text-muted">
          {label}
        </p>
        <span
          className={cn(
            'flex size-8 items-center justify-center rounded-lg border',
            accent
              ? 'border-accent/20 bg-accent/10 text-accent'
              : 'border-line bg-elevated text-muted'
          )}
        >
          <Icon size={15} />
        </span>
      </div>
      <p className="mt-3 font-mono text-2xl font-semibold tracking-tight text-ink">
        {value}
      </p>
      <p className="mt-1 text-[10px] text-faint">{hint}</p>
    </div>
  );
}

function TableCard({ table }: { table: TableInfo }) {
  return (
    <a
      href={`#/table/${encodeURIComponent(table.name)}`}
      className="group panel flex items-center gap-3 p-3.5 transition-colors hover:border-line-strong hover:bg-elevated/60"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-muted transition-colors group-hover:border-accent/25 group-hover:text-accent">
        <Table size={16} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-mono text-xs font-semibold text-ink">
            {table.name}
          </span>
          {table.schema ? (
            <span className="shrink-0 rounded bg-elevated px-1.5 py-0.5 font-mono text-[8px] text-faint">
              {table.schema}
            </span>
          ) : null}
        </span>
        <span className="mt-1 flex items-center gap-2.5 text-[10px] text-faint">
          <span>
            {table.rowCount === undefined
              ? 'unknown rows'
              : `${table.rowCountIsEstimate ? '~' : ''}${formatCompact(
                  table.rowCount
                )} rows`}
          </span>
          <span className="size-0.5 rounded-full bg-line-strong" />
          <span>{table.columns.length} columns</span>
        </span>
      </span>
      <ArrowRight
        size={14}
        className="shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-accent"
      />
    </a>
  );
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string | number | undefined;
}) {
  if (value === undefined || value === '') return null;

  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/60 py-2 last:border-0">
      <span className="text-[11px] text-faint">{label}</span>
      <span className="max-w-[60%] truncate font-mono text-[11px] text-ink">
        {value}
      </span>
    </div>
  );
}

function Capability({
  label,
  enabled,
}: {
  label: string;
  enabled: boolean;
}) {
  const Icon = enabled ? CheckCircle : XCircle;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px]',
        enabled
          ? 'border-accent/20 bg-accent/5 text-accent'
          : 'border-line bg-canvas text-faint'
      )}
    >
      <Icon size={11} weight="fill" />
      {label}
    </span>
  );
}

export function Overview({
  info,
  tables,
  loading,
  error,
  onRetry,
}: OverviewProps) {
  const stats = useMemo(() => {
    const list = tables ?? [];
    const schemas = new Set(
      list.map((table) => table.schema ?? 'default')
    );
    const totalRows = list.reduce(
      (total, table) => total + (table.rowCount ?? 0),
      0
    );
    const estimated = list.some((table) => table.rowCountIsEstimate);
    const totalColumns = list.reduce(
      (total, table) => total + table.columns.length,
      0
    );

    return {
      tables: list.length,
      schemas: schemas.size,
      totalRows,
      estimated,
      totalColumns,
    };
  }, [tables]);

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:py-8">
      <section className="animate-fade-in flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'size-1.5 rounded-full',
                info?.connected ? 'bg-accent' : 'bg-danger'
              )}
            />
            <p className="font-mono text-[10px] font-medium tracking-[0.16em] text-muted uppercase">
              {info?.connected ? 'Connected' : 'Disconnected'} ·{' '}
              {adapterLabel(info?.adapter)}
            </p>
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Your database, at a glance.
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Browse schemas, inspect table structure, edit records, and run
            queries without leaving your browser.
          </p>
        </div>

        <a href="#/query" className="btn btn-primary w-fit">
          <TerminalWindow size={15} />
          Open query console
        </a>
      </section>

      {error ? (
        <div className="panel mt-6 border-danger/25 bg-danger/5 p-4">
          <div className="flex items-start gap-3">
            <WarningCircle size={18} className="mt-0.5 text-danger" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-ink">
                Could not load database metadata
              </p>
              <p className="mt-1 text-xs text-muted">{error.message}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="btn btn-secondary h-8 text-xs"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      <section
        className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4"
        aria-label="Database summary"
      >
        {loading ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-[118px] rounded-[var(--radius-card)]" />
          ))
        ) : (
          <>
            <StatCard
              icon={Table}
              label="TABLES"
              value={formatNumber(stats.tables)}
              hint={`${stats.schemas} schema${stats.schemas === 1 ? '' : 's'}`}
              accent
            />
            <StatCard
              icon={Rows}
              label="ROWS"
              value={`${stats.estimated ? '~' : ''}${formatCompact(
                stats.totalRows
              )}`}
              hint={stats.estimated ? 'some counts are estimates' : 'exact counts'}
            />
            <StatCard
              icon={Columns}
              label="COLUMNS"
              value={formatNumber(stats.totalColumns)}
              hint="across all tables"
            />
            <StatCard
              icon={Database}
              label="ADAPTER"
              value={adapterLabel(info?.adapter)}
              hint={info?.connected ? 'connection healthy' : 'check connection'}
            />
          </>
        )}
      </section>

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="panel min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">Tables</h2>
              <p className="mt-0.5 text-[11px] text-faint">
                Select a table to browse its records
              </p>
            </div>
            <span className="badge font-mono text-[10px]">
              {stats.tables}
            </span>
          </div>

          <div className="max-h-[560px] overflow-y-auto p-2">
            {loading ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-[74px]" />
                ))}
              </div>
            ) : (tables?.length ?? 0) === 0 ? (
              <EmptyState
                icon={Table}
                title="No tables found"
                description="Create a table in your database and refresh the studio."
              />
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {tables?.map((table) => (
                  <TableCard key={tableLabel(table)} table={table} />
                ))}
              </div>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <section className="panel p-4">
            <div className="flex items-center gap-2">
              <Database size={15} className="text-accent" />
              <h2 className="text-sm font-semibold text-ink">Connection</h2>
            </div>
            <div className="mt-2">
              <DetailRow label="Adapter" value={adapterLabel(info?.adapter)} />
              <DetailRow label="Host" value={info?.connection?.host} />
              <DetailRow label="Port" value={info?.connection?.port} />
              <DetailRow label="Database" value={info?.connection?.database} />
              <DetailRow label="Schema" value={info?.connection?.schema} />
              <DetailRow label="File" value={info?.connection?.file} />
            </div>
          </section>

          <section className="panel p-4">
            <div className="flex items-center gap-2">
              <Key size={15} className="text-muted" />
              <h2 className="text-sm font-semibold text-ink">Capabilities</h2>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Capability
                label="Raw queries"
                enabled={Boolean(info?.capabilities.rawQueries)}
              />
              <Capability
                label="Transactions"
                enabled={Boolean(info?.capabilities.transactions)}
              />
              <Capability
                label="Schemas"
                enabled={Boolean(info?.capabilities.schemas)}
              />
              <Capability
                label="Foreign keys"
                enabled={Boolean(info?.capabilities.foreignKeys)}
              />
              <Capability
                label="Full-text search"
                enabled={Boolean(info?.capabilities.fullTextSearch)}
              />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
