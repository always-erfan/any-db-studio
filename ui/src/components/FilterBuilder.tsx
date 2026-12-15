import { Funnel, Plus, Trash, X } from '@phosphor-icons/react';
import type { ColumnInfo, FilterOperator } from '../lib/types';
import { cn, operatorNeedsValue } from '../lib/utils';

export interface FilterDraft {
  id: string;
  field: string;
  operator: FilterOperator;
  value: string;
}

interface FilterBuilderProps {
  columns: ColumnInfo[];
  filters: FilterDraft[];
  onChange: (filters: FilterDraft[]) => void;
  onClose: () => void;
}

const operators: { value: FilterOperator; label: string }[] = [
  { value: 'eq', label: 'equals' },
  { value: 'neq', label: 'not equals' },
  { value: 'gt', label: 'greater than' },
  { value: 'gte', label: 'greater or equal' },
  { value: 'lt', label: 'less than' },
  { value: 'lte', label: 'less or equal' },
  { value: 'like', label: 'contains' },
  { value: 'ilike', label: 'contains (case-insensitive)' },
  { value: 'in', label: 'in list' },
  { value: 'not_in', label: 'not in list' },
  { value: 'is_null', label: 'is null' },
  { value: 'is_not_null', label: 'is not null' },
];

function createId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createFilterDraft(field: string): FilterDraft {
  return {
    id: createId(),
    field,
    operator: 'eq',
    value: '',
  };
}

export function FilterBuilder({
  columns,
  filters,
  onChange,
  onClose,
}: FilterBuilderProps) {
  const update = (id: string, patch: Partial<FilterDraft>) => {
    onChange(
      filters.map((filter) =>
        filter.id === id ? { ...filter, ...patch } : filter
      )
    );
  };

  const remove = (id: string) => {
    onChange(filters.filter((filter) => filter.id !== id));
  };

  const add = () => {
    onChange([...filters, createFilterDraft(columns[0]?.name ?? '')]);
  };

  const valueHint = (operator: FilterOperator): string => {
    if (operator === 'in' || operator === 'not_in') {
      return 'value1, value2, value3';
    }
    if (operator === 'like' || operator === 'ilike') return 'text to match';
    return 'value';
  };

  return (
    <section
      aria-label="Record filters"
      className="animate-fade-in border-b border-line bg-panel/60 px-3 py-3 sm:px-4"
    >
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
            <Funnel size={13} />
            <span>Filters</span>
            <span className="rounded-full bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-faint">
              {filters.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={add}
              className="btn btn-ghost h-7 px-2 text-[11px]"
            >
              <Plus size={12} />
              Add condition
            </button>
            <button
              type="button"
              onClick={onClose}
              className="icon-btn size-7"
              aria-label="Close filters"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {filters.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-faint">
            Combine conditions to narrow down records. Filters are applied
            instantly.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {filters.map((filter, index) => {
              const column = columns.find(
                (item) => item.name === filter.field
              );
              const needsValue = operatorNeedsValue(filter.operator);

              return (
                <div
                  key={filter.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas/60 p-2"
                >
                  <span className="hidden w-8 shrink-0 text-center font-mono text-[9px] font-semibold tracking-wider text-faint uppercase sm:inline">
                    {index === 0 ? 'where' : 'and'}
                  </span>
                  <select
                    aria-label={`Filter ${index + 1} column`}
                    value={filter.field}
                    onChange={(event) =>
                      update(filter.id, { field: event.target.value })
                    }
                    className="select h-8 min-w-28 flex-1 text-xs sm:flex-none"
                  >
                    {columns.map((item) => (
                      <option key={item.name} value={item.name}>
                        {item.name}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label={`Filter ${index + 1} operator`}
                    value={filter.operator}
                    onChange={(event) =>
                      update(filter.id, {
                        operator: event.target.value as FilterOperator,
                      })
                    }
                    className="select h-8 min-w-32 flex-1 text-xs sm:flex-none"
                  >
                    {operators.map((operator) => (
                      <option key={operator.value} value={operator.value}>
                        {operator.label}
                      </option>
                    ))}
                  </select>

                  {needsValue ? (
                    <input
                      aria-label={`Filter ${index + 1} value`}
                      type="text"
                      value={filter.value}
                      onChange={(event) =>
                        update(filter.id, { value: event.target.value })
                      }
                      placeholder={valueHint(filter.operator)}
                      className={cn(
                        'input h-8 min-w-32 flex-1 py-0 text-xs',
                        !filter.value && 'text-faint'
                      )}
                    />
                  ) : (
                    <span className="flex h-8 flex-1 items-center px-1 text-[11px] text-faint">
                      no value needed
                    </span>
                  )}

                  <span
                    className="hidden max-w-24 truncate font-mono text-[9px] text-faint md:inline"
                    title={column?.type}
                  >
                    {column?.type ?? ''}
                  </span>

                  <button
                    type="button"
                    onClick={() => remove(filter.id)}
                    className="icon-btn size-7 hover:bg-danger/10 hover:text-danger"
                    aria-label={`Remove filter ${index + 1}`}
                  >
                    <Trash size={13} />
                  </button>
                </div>
              );
            })}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[11px] text-faint underline underline-offset-2 transition-colors hover:text-ink"
              >
                Clear all filters
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
