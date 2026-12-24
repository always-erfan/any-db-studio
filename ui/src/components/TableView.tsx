import { useEffect, useMemo, useState } from 'react';
import {
  ArrowClockwise,
  CaretLeft,
  CaretRight,
  Columns,
  Funnel,
  MagnifyingGlass,
  Plus,
  Table as TableIcon,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import type {
  AdapterType,
  ColumnInfo,
  FilterCondition,
  SortCondition,
  TableInfo,
} from '../lib/types';
import { api } from '../lib/api';
import {
  cn,
  formatNumber,
  getRecordId,
  isSearchableType,
  operatorNeedsValue,
  parseFilterValue,
  summarizeRecord,
} from '../lib/utils';
import { getErrorMessage } from '../lib/errors';
import { useDebouncedValue, useLocalStorageState } from '../lib/hooks';
import { DataGrid } from './DataGrid';
import { RecordForm } from './RecordForm';
import { FilterBuilder, createFilterDraft, type FilterDraft } from './FilterBuilder';
import { EmptyState } from './ui/EmptyState';
import { Modal } from './ui/Modal';
import { Skeleton, Spinner } from './ui/Spinner';
import { useToast } from './ui/Toast';

interface TableViewProps {
  tableName: string;
  adapter?: AdapterType;
  onRecordsChanged: () => void;
}

interface FormState {
  mode: 'create' | 'edit';
  record?: Record<string, unknown>;
}

function toFilterConditions(
  filters: FilterDraft[],
  columns: ColumnInfo[]
): FilterCondition[] {
  const conditions: FilterCondition[] = [];

  for (const filter of filters) {
    if (!filter.field) continue;

    if (operatorNeedsValue(filter.operator) && !filter.value.trim()) {
      continue;
    }

    const column = columns.find((item) => item.name === filter.field);
    conditions.push({
      field: filter.field,
      operator: filter.operator,
      value: operatorNeedsValue(filter.operator)
        ? parseFilterValue(filter.value, filter.operator, column)
        : undefined,
    });
  }

  return conditions;
}

const RECORD_ERROR_FALLBACK =
  'Something went wrong while talking to the studio server.';

export function TableView({
  tableName,
  adapter,
  onRecordsChanged,
}: TableViewProps) {
  const { push } = useToast();

  const [table, setTable] = useState<TableInfo | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortCondition[]>([]);
  const [filters, setFilters] = useState<FilterDraft[]>([]);
  const [limit, setLimit] = useLocalStorageState('db-studio:page-size', 50);
  const [offset, setOffset] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const [formState, setFormState] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [deleting, setDeleting] = useState(false);

  const debouncedSearch = useDebouncedValue(search, 280);

  const searchFields = useMemo(
    () =>
      (table?.columns ?? [])
        .filter(
          (column) =>
            column.name !== '_id' && isSearchableType(column.type)
        )
        .map((column) => column.name),
    [table]
  );

  const conditions = useMemo(
    () => toFilterConditions(filters, table?.columns ?? []),
    [filters, table]
  );

  const conditionKey = JSON.stringify(conditions);
  const sortKey = JSON.stringify(sort);
  const searchFieldsKey = searchFields.join(',');

  useEffect(() => {
    let cancelled = false;
    setTable(null);
    setTableError(null);

    api
      .table(tableName)
      .then((response) => {
        if (!cancelled) setTable(response.data);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setTableError(getErrorMessage(reason, RECORD_ERROR_FALLBACK));
      });

    return () => {
      cancelled = true;
    };
  }, [tableName, refreshToken]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .records(tableName, {
        limit,
        offset,
        sort: sort.length > 0 ? sort : undefined,
        filter: conditions.length > 0 ? conditions : undefined,
        search: debouncedSearch.trim() || undefined,
        searchFields:
          debouncedSearch.trim() && searchFields.length > 0
            ? searchFields
            : undefined,
      })
      .then((page) => {
        if (cancelled) return;
        setRows(page.data);
        setTotal(page.total);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setRows([]);
          setTotal(0);
          setError(getErrorMessage(reason, RECORD_ERROR_FALLBACK));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    tableName,
    limit,
    offset,
    debouncedSearch,
    searchFieldsKey,
    conditionKey,
    sortKey,
    refreshToken,
  ]);

  useEffect(() => {
    if (!loading && total > 0 && rows.length === 0 && offset > 0) {
      setOffset(Math.max(0, Math.min(offset, Math.floor((total - 1) / limit) * limit)));
    }
  }, [loading, offset, rows.length, total, limit]);

  const refresh = () => setRefreshToken((value) => value + 1);

  const activeFilterCount = conditions.length;
  const canMutate = Boolean(
    table &&
      (table.primaryKeys.length > 0 ||
        table.columns.some((column) => column.name === '_id'))
  );
  const hasConstraints = debouncedSearch.trim().length > 0 || filters.length > 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const currentPage = Math.floor(offset / limit) + 1;
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = offset + rows.length;

  const handleSort = (field: string) => {
    setOffset(0);
    setSort((current) => {
      const active = current.find((item) => item.field === field);
      if (!active) return [{ field, direction: 'asc' }];
      if (active.direction === 'asc') return [{ field, direction: 'desc' }];
      return [];
    });
  };

  const openCreate = () => {
    setFormError(null);
    setFormState({ mode: 'create' });
  };

  const openEdit = (record: Record<string, unknown>) => {
    setFormError(null);
    setFormState({ mode: 'edit', record });
  };

  const handleSubmit = async (data: Record<string, unknown>) => {
    if (!formState || !table) return;

    setSaving(true);
    setFormError(null);

    try {
      if (formState.mode === 'create') {
        await api.createRecord(tableName, data);
        push({
          title: 'Record inserted',
          description: `A new row was added to ${tableName}.`,
          tone: 'success',
        });
      } else if (formState.record) {
        const id = getRecordId(formState.record, table);
        await api.updateRecord(tableName, id, data);
        push({
          title: 'Record updated',
          description: summarizeRecord(formState.record, table),
          tone: 'success',
        });
      }

      setFormState(null);
      refresh();
      onRecordsChanged();
    } catch (reason: unknown) {
      setFormError(getErrorMessage(reason, RECORD_ERROR_FALLBACK));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete || !table) return;

    setDeleting(true);

    try {
      await api.deleteRecord(tableName, getRecordId(pendingDelete, table));
      push({
        title: 'Record deleted',
        description: summarizeRecord(pendingDelete, table),
        tone: 'success',
      });
      setPendingDelete(null);
      refresh();
      onRecordsChanged();
    } catch (reason: unknown) {
      push({
        title: 'Could not delete record',
        description: getErrorMessage(reason, RECORD_ERROR_FALLBACK),
        tone: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  const clearConstraints = () => {
    setSearch('');
    setFilters([]);
    setOffset(0);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line bg-surface/60 px-3 pt-3 sm:px-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-faint">
              <span className="truncate">{table?.schema ?? adapter ?? 'database'}</span>
              <span aria-hidden="true">/</span>
              <span className="truncate text-muted">{tableName}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="truncate font-mono text-lg font-semibold tracking-tight text-ink">
                {table?.name ?? tableName}
              </h1>
              <span className="badge font-mono text-[10px]">
                {loading && rows.length === 0
                  ? 'loading'
                  : `${formatNumber(total)} ${total === 1 ? 'row' : 'rows'}`}
              </span>
              {table && !canMutate ? (
                <span
                  className="rounded-full border border-warn/25 bg-warn/10 px-2 py-1 text-[10px] text-warn"
                  title="Records need a primary key to be edited or deleted"
                >
                  read-only
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={refresh}
              className="icon-btn"
              aria-label="Refresh records"
              title="Refresh"
            >
              <ArrowClockwise size={16} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={() => setShowColumns((value) => !value)}
              className={cn(
                'btn btn-secondary h-8 gap-1.5 px-2.5 text-[11px]',
                showColumns && 'border-info/40 text-info'
              )}
              aria-pressed={showColumns}
            >
              <Columns size={14} />
              <span className="hidden sm:inline">Schema</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              disabled={!table}
              className="btn btn-primary h-8 gap-1.5 px-2.5 text-[11px]"
            >
              <Plus size={14} weight="bold" />
              <span className="hidden sm:inline">New record</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <MagnifyingGlass
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setOffset(0);
              }}
              disabled={searchFields.length === 0}
              placeholder={
                searchFields.length === 0
                  ? 'No text columns to search'
                  : 'Search records'
              }
              aria-label="Search records"
              className="input h-8 pr-8 pl-8 text-xs"
            />
            {search ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setOffset(0);
                }}
                className="icon-btn absolute top-1/2 right-1 size-6 -translate-y-1/2"
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((value) => !value)}
            className={cn(
              'btn btn-secondary h-8 gap-1.5 px-2.5 text-[11px]',
              (showFilters || activeFilterCount > 0) && 'border-info/40 text-info'
            )}
            aria-pressed={showFilters}
            aria-expanded={showFilters}
          >
            <Funnel size={14} />
            Filters
            {activeFilterCount > 0 ? (
              <span className="rounded-full bg-info/15 px-1.5 font-mono text-[9px]">
                {activeFilterCount}
              </span>
            ) : null}
          </button>

          {activeFilterCount === 0 && filters.length === 0 ? (
            <button
              type="button"
              onClick={() => {
                setFilters([createFilterDraft(table?.columns[0]?.name ?? '')]);
                setShowFilters(true);
                setOffset(0);
              }}
              disabled={!table || table.columns.length === 0}
              className="btn btn-ghost hidden h-8 px-2 text-[11px] sm:inline-flex"
            >
              <Plus size={12} />
              Add filter
            </button>
          ) : null}

          {hasConstraints ? (
            <button
              type="button"
              onClick={clearConstraints}
              className="text-[11px] text-faint underline underline-offset-2 transition-colors hover:text-ink"
            >
              Reset view
            </button>
          ) : null}
        </div>

        <div className="h-3" />
      </div>

      {showFilters ? (
        <FilterBuilder
          columns={table?.columns ?? []}
          filters={filters}
          onChange={(next) => {
            setFilters(next);
            setOffset(0);
          }}
          onClose={() => setShowFilters(false)}
        />
      ) : null}

      {showColumns && table ? (
        <section
          aria-label="Table schema"
          className="animate-fade-in shrink-0 border-b border-line bg-panel/50 px-3 py-3 sm:px-4"
        >
          <div className="flex flex-wrap gap-1.5">
            {table.columns.map((column) => (
              <div
                key={column.name}
                className="flex min-w-36 flex-col gap-0.5 rounded-lg border border-line bg-canvas/50 px-2.5 py-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-semibold text-ink">
                    {column.name}
                  </span>
                  {column.primaryKey ? (
                    <span className="rounded border border-accent/25 bg-accent/10 px-1 font-mono text-[8px] font-semibold uppercase text-accent">
                      pk
                    </span>
                  ) : null}
                  {!column.nullable ? (
                    <span className="text-[9px] text-warn" title="Not nullable">
                      *
                    </span>
                  ) : null}
                </div>
                <span className="font-mono text-[9px] text-faint">
                  {column.type}
                  {column.defaultValue !== undefined &&
                  column.defaultValue !== null
                    ? ` · default ${String(column.defaultValue)}`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {tableError ? (
        <div className="m-4 max-w-2xl rounded-xl border border-danger/25 bg-danger/5 p-4">
          <div className="flex items-start gap-2.5">
            <WarningCircle size={18} className="mt-0.5 shrink-0 text-danger" />
            <div>
              <p className="text-sm font-semibold text-ink">
                Could not load this table
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {tableError}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="mx-3 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-danger/25 bg-danger/5 px-3 py-2.5 sm:mx-4">
          <WarningCircle size={16} className="shrink-0 text-danger" />
          <p className="min-w-0 flex-1 text-xs text-danger">{error}</p>
          <button
            type="button"
            onClick={refresh}
            className="btn btn-secondary h-7 px-2 text-[11px]"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          'relative min-h-0 flex-1 overflow-hidden',
          loading && rows.length > 0 && 'opacity-60 transition-opacity'
        )}
        aria-busy={loading}
      >
        {loading && rows.length === 0 && !error ? (
          <div className="space-y-1 p-3">
            {Array.from({ length: 12 }).map((_, index) => (
              <Skeleton key={index} className="h-8 w-full opacity-50" />
            ))}
          </div>
        ) : rows.length === 0 && !error ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={TableIcon}
              title={
                hasConstraints ? 'No matching records' : 'No records yet'
              }
              description={
                hasConstraints
                  ? 'Try a broader search or remove some filters.'
                  : canMutate
                    ? `Insert the first row into ${tableName}.`
                    : `This table does not have any rows yet.`
              }
              action={
                hasConstraints ? (
                  <button
                    type="button"
                    onClick={clearConstraints}
                    className="btn btn-secondary"
                  >
                    Reset view
                  </button>
                ) : canMutate ? (
                  <button
                    type="button"
                    onClick={openCreate}
                    disabled={!table}
                    className="btn btn-primary"
                  >
                    <Plus size={14} weight="bold" />
                    New record
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : table && rows.length > 0 ? (
          <DataGrid
            table={table}
            rows={rows}
            sort={sort}
            startIndex={offset}
            onSort={handleSort}
            onEdit={canMutate ? openEdit : undefined}
            onDelete={canMutate ? setPendingDelete : undefined}
          />
        ) : null}

        {loading && rows.length > 0 ? (
          <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-info/20">
            <div className="skeleton h-full w-1/3" />
          </div>
        ) : null}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-surface/60 px-3 py-2 sm:px-4">
        <p className="font-mono text-[10px] text-faint">
          {total === 0
            ? '0 records'
            : `Showing ${formatNumber(rangeStart)}–${formatNumber(
                rangeEnd
              )} of ${formatNumber(total)}`}
        </p>

        <div className="flex items-center gap-1.5">
          <label className="flex items-center gap-1.5 text-[10px] text-faint">
            <span className="hidden sm:inline">Rows</span>
            <select
              aria-label="Rows per page"
              value={limit}
              onChange={(event) => {
                setLimit(Number(event.target.value) || 50);
                setOffset(0);
              }}
              className="select h-7 px-1.5 text-[11px]"
            >
              {[10, 25, 50, 100, 200].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

          <span className="mx-1 font-mono text-[10px] text-faint">
            {currentPage} / {totalPages}
          </span>

          <button
            type="button"
            onClick={() => setOffset(Math.max(0, offset - limit))}
            disabled={offset === 0 || loading}
            className="icon-btn size-7"
            aria-label="Previous page"
          >
            <CaretLeft size={14} />
          </button>
          <button
            type="button"
            onClick={() => setOffset(offset + limit)}
            disabled={offset + limit >= total || loading}
            className="icon-btn size-7"
            aria-label="Next page"
          >
            <CaretRight size={14} />
          </button>
        </div>
      </footer>

      {formState && table ? (
        <RecordForm
          open
          mode={formState.mode}
          table={table}
          initialRecord={formState.record}
          submitting={saving}
          error={formError}
          onClose={() => {
            if (saving) return;
            setFormState(null);
            setFormError(null);
          }}
          onSubmit={handleSubmit}
        />
      ) : null}

      <Modal
        open={pendingDelete !== null}
        onClose={() => {
          if (deleting) return;
          setPendingDelete(null);
        }}
        title="Delete record?"
        description="This action cannot be undone."
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="btn btn-ghost"
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="btn btn-danger min-w-28"
              disabled={deleting}
            >
              {deleting ? <Spinner size={14} /> : null}
              Delete record
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-muted">
          You are about to permanently delete{' '}
          <span className="font-mono text-xs text-ink">
            {pendingDelete && table
              ? summarizeRecord(pendingDelete, table)
              : 'this record'}
          </span>{' '}
          from <span className="font-mono text-xs text-ink">{tableName}</span>.
        </p>
      </Modal>
    </div>
  );
}
