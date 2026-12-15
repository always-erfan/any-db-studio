import { useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CaretUpDown,
  PencilSimple,
  Trash,
} from '@phosphor-icons/react';
import type {
  ColumnInfo,
  SortCondition,
  TableInfo,
} from '../lib/types';
import { cn, displayCell } from '../lib/utils';

interface DataGridProps {
  table: TableInfo;
  rows: Record<string, unknown>[];
  sort?: SortCondition[];
  startIndex?: number;
  onSort?: (field: string) => void;
  onEdit?: (row: Record<string, unknown>) => void;
  onDelete?: (row: Record<string, unknown>) => void;
}

function SortIcon({
  field,
  sort,
}: {
  field: string;
  sort?: SortCondition[];
}) {
  const active = sort?.find((item) => item.field === field);
  if (!active) {
    return <CaretUpDown size={12} className="text-faint opacity-60" />;
  }
  return active.direction === 'asc' ? (
    <ArrowUp size={12} className="text-accent" />
  ) : (
    <ArrowDown size={12} className="text-accent" />
  );
}

export function DataGrid({
  table,
  rows,
  sort,
  startIndex = 0,
  onSort,
  onEdit,
  onDelete,
}: DataGridProps) {
  const columns = useMemo(() => {
    const result = [...table.columns];
    const known = new Set(result.map((column) => column.name));

    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!known.has(key)) {
          known.add(key);
          result.push({
            name: key,
            type: 'unknown',
            nullable: true,
            primaryKey: false,
          });
        }
      }
    }

    return result;
  }, [rows, table.columns]);

  const sortFor = (field: string): 'ascending' | 'descending' | 'none' => {
    const active = sort?.find((item) => item.field === field);
    if (!active) return 'none';
    return active.direction === 'asc' ? 'ascending' : 'descending';
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-max border-separate border-spacing-0 text-left text-xs">
        <thead className="sticky top-0 z-20">
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-30 w-12 border-b border-line bg-panel px-3 py-2 text-right font-mono text-[10px] font-medium text-faint"
            >
              #
            </th>
            {columns.map((column) => (
              <th
                key={column.name}
                scope="col"
                aria-sort={sortFor(column.name)}
                className="border-b border-line bg-panel px-0 py-0"
              >
                <button
                  type="button"
                  onClick={() => onSort?.(column.name)}
                  className="group flex w-full items-center gap-1.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.03]"
                >
                  <span
                    className={cn(
                      'font-mono text-[11px] font-semibold tracking-tight',
                      column.primaryKey ? 'text-accent' : 'text-ink'
                    )}
                  >
                    {column.name}
                  </span>
                  {column.primaryKey ? (
                    <span className="rounded border border-accent/25 bg-accent/10 px-1 py-px font-mono text-[8px] font-semibold uppercase tracking-wide text-accent">
                      pk
                    </span>
                  ) : null}
                  <span className="ml-auto">
                    <SortIcon field={column.name} sort={sort} />
                  </span>
                  <span className="max-w-28 truncate font-mono text-[9px] font-normal text-faint">
                    {column.type}
                  </span>
                </button>
              </th>
            ))}
            <th
              scope="col"
              className="w-20 border-b border-line bg-panel px-2 py-2 text-right font-mono text-[10px] font-medium text-faint"
            >
              actions
            </th>
          </tr>
        </thead>

        <tbody>
          {rows.map((row, index) => (
            <tr
              key={index}
              tabIndex={0}
              onClick={() => onEdit?.(row)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onEdit?.(row);
              }}
              className="group cursor-pointer outline-none transition-colors hover:bg-white/[0.025] focus-visible:bg-white/[0.04]"
            >
              <td className="sticky left-0 z-10 border-b border-line/70 bg-surface px-3 py-2 text-right font-mono text-[10px] text-faint group-hover:bg-[#101a2b]">
                {startIndex + index + 1}
              </td>
              {columns.map((column) => {
                const display = displayCell(row[column.name]);
                return (
                  <td
                    key={column.name}
                    className="max-w-88 border-b border-line/70 px-3 py-2 align-middle"
                    title={display.full}
                  >
                    <span
                      className={cn(
                        'block max-w-80 truncate',
                        display.kind === 'null' && 'font-mono text-[10px] text-faint',
                        display.kind === 'number' &&
                          'font-mono text-[11px] tabular-nums text-info',
                        display.kind === 'boolean' &&
                          'font-mono text-[11px] text-accent',
                        display.kind === 'object' &&
                          'font-mono text-[11px] text-warn/90',
                        display.kind === 'date' && 'text-muted',
                        display.kind === 'string' && 'text-ink/90'
                      )}
                    >
                      {display.kind === 'boolean'
                        ? display.text === 'true'
                          ? 'true'
                          : 'false'
                        : display.text}
                    </span>
                  </td>
                );
              })}
              <td className="border-b border-line/70 px-1.5 py-1 text-right">
                <div className="flex items-center justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onEdit?.(row);
                    }}
                    className="icon-btn size-7"
                    aria-label={`Edit row ${startIndex + index + 1}`}
                    title="Edit record"
                  >
                    <PencilSimple size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDelete?.(row);
                    }}
                    className="icon-btn size-7 hover:bg-danger/10 hover:text-danger"
                    aria-label={`Delete row ${startIndex + index + 1}`}
                    title="Delete record"
                  >
                    <Trash size={13} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ColumnList({ columns }: { columns: ColumnInfo[] }) {
  return (
    <span className="text-muted">{columns.length} columns</span>
  );
}
