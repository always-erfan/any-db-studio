import { useId, useMemo, useState, type FormEvent } from 'react';
import { BracketsCurly, ListBullets, WarningCircle } from '@phosphor-icons/react';
import type { ColumnInfo, TableInfo } from '../lib/types';
import {
  cn,
  columnPlaceholder,
  isBooleanType,
  isJsonType,
  isLongTextType,
  isNumericType,
  parseFormValue,
  prettyJson,
} from '../lib/utils';
import { Modal } from './ui/Modal';
import { Spinner } from './ui/Spinner';

interface RecordFormProps {
  open: boolean;
  mode: 'create' | 'edit';
  table: TableInfo;
  initialRecord?: Record<string, unknown>;
  submitting: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (data: Record<string, unknown>) => void;
}

interface FieldState {
  value: string;
  isNull: boolean;
}

function isAutoColumn(column: ColumnInfo): boolean {
  return (
    column.name === '_id' ||
    column.defaultValue !== undefined ||
    (column.primaryKey && isNumericType(column.type))
  );
}

function toInputValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    try {
      return prettyJson(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function buildColumns(
  table: TableInfo,
  record: Record<string, unknown> | undefined
): ColumnInfo[] {
  const columns = [...table.columns];
  const known = new Set(columns.map((column) => column.name));

  if (record) {
    for (const key of Object.keys(record)) {
      if (!known.has(key)) {
        known.add(key);
        columns.push({
          name: key,
          type: 'unknown',
          nullable: true,
          primaryKey: false,
        });
      }
    }
  }

  return columns;
}

export function RecordForm({
  open,
  mode,
  table,
  initialRecord,
  submitting,
  error,
  onClose,
  onSubmit,
}: RecordFormProps) {
  const formId = useId();
  const allColumns = useMemo(
    () => buildColumns(table, initialRecord),
    [initialRecord, table]
  );

  const editableColumns = useMemo(
    () =>
      mode === 'create'
        ? allColumns.filter((column) => !isAutoColumn(column))
        : allColumns,
    [allColumns, mode]
  );

  const [jsonMode, setJsonMode] = useState(editableColumns.length === 0);
  const [jsonValue, setJsonValue] = useState(() =>
    initialRecord ? prettyJson(initialRecord) : '{}'
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const [values, setValues] = useState<Record<string, FieldState>>(() => {
    const result: Record<string, FieldState> = {};
    for (const column of allColumns) {
      const raw = initialRecord?.[column.name];
      result[column.name] = {
        value: toInputValue(raw),
        isNull: raw === null,
      };
    }
    return result;
  });

  const setField = (name: string, patch: Partial<FieldState>) => {
    setValues((current) => ({
      ...current,
      [name]: { ...current[name], ...patch },
    }));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    if (jsonMode) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonValue);
      } catch {
        setLocalError('Document is not valid JSON.');
        return;
      }

      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        setLocalError('Document must be a JSON object.');
        return;
      }

      const data = { ...(parsed as Record<string, unknown>) };
      if (mode === 'edit') {
        for (const key of table.primaryKeys) {
          delete data[key];
        }
      } else {
        delete data._id;
      }

      if (Object.keys(data).length === 0) {
        setLocalError('Add at least one field before saving.');
        return;
      }

      onSubmit(data);
      return;
    }

    const data: Record<string, unknown> = {};

    for (const column of editableColumns) {
      if (mode === 'edit' && column.primaryKey) continue;

      const state = values[column.name];
      if (!state) continue;

      if (state.isNull) {
        data[column.name] = null;
        continue;
      }

      if (state.value === '') {
        if (mode === 'create') {
          if (column.nullable) data[column.name] = null;
          continue;
        }
        if (column.nullable) {
          data[column.name] = null;
        } else {
          data[column.name] = '';
        }
        continue;
      }

      data[column.name] = parseFormValue(state.value, column, false);
    }

    if (Object.keys(data).length === 0 && mode === 'create') {
      setLocalError(
        'Add at least one field before saving, or insert a record using raw JSON.'
      );
      return;
    }

    onSubmit(data);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={
        mode === 'create'
          ? `New record in ${table.name}`
          : `Edit record in ${table.name}`
      }
      description={
        mode === 'create'
          ? 'Fields left empty fall back to database defaults. Auto-generated columns are hidden.'
          : 'Primary key columns are read-only. Empty nullable fields are saved as NULL.'
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost"
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            form={formId}
            className="btn btn-primary min-w-28"
            disabled={submitting}
          >
            {submitting ? <Spinner size={14} /> : null}
            {mode === 'create' ? 'Insert record' : 'Save changes'}
          </button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-faint">
          {mode === 'create'
            ? `${editableColumns.length} editable columns`
            : `${allColumns.length} columns`}
        </p>
        <button
          type="button"
          onClick={() => {
            setLocalError(null);
            setJsonMode((current) => !current);
          }}
          className="btn btn-ghost h-7 px-2 text-[11px]"
        >
          {jsonMode ? <ListBullets size={13} /> : <BracketsCurly size={13} />}
          {jsonMode ? 'Use form fields' : 'Edit as JSON'}
        </button>
      </div>

      {error || localError ? (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/5 p-3">
          <WarningCircle size={16} className="mt-0.5 shrink-0 text-danger" />
          <p className="text-xs leading-relaxed text-danger">
            {localError ?? error}
          </p>
        </div>
      ) : null}

      <form id={formId} onSubmit={handleSubmit}>
        {jsonMode ? (
          <div>
            <label
              htmlFor={`${formId}-json`}
              className="mb-1.5 block text-[11px] font-medium text-muted"
            >
              JSON document
            </label>
            <textarea
              id={`${formId}-json`}
              value={jsonValue}
              onChange={(event) => setJsonValue(event.target.value)}
              spellCheck={false}
              rows={14}
              className="input h-auto w-full resize-y p-3 font-mono text-xs leading-relaxed"
            />
            <p className="mt-1.5 text-[10px] leading-relaxed text-faint">
              Values are sent as-is, so you can use nested objects, arrays and
              special values supported by the adapter.
            </p>
          </div>
        ) : editableColumns.length === 0 ? (
          <p className="text-xs leading-relaxed text-muted">
            This table only exposes auto-generated columns. Switch to JSON mode
            to insert a custom document.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {editableColumns.map((column) => {
              const state = values[column.name] ?? {
                value: '',
                isNull: false,
              };
              const readonly = mode === 'edit' && column.primaryKey;
              const boolean = isBooleanType(column.type);
              const json = isJsonType(column.type);
              const longText = isLongTextType(column.type);
              const required =
                !column.nullable && !isAutoColumn(column) && !readonly;

              return (
                <div
                  key={column.name}
                  className={cn(
                    'flex flex-col gap-1.5',
                    (longText || json || readonly) && 'sm:col-span-2'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${formId}-${column.name}`}
                      className="flex min-w-0 items-center gap-1.5"
                    >
                      <span className="truncate font-mono text-[11px] font-semibold text-ink">
                        {column.name}
                      </span>
                      {column.primaryKey ? (
                        <span className="rounded border border-accent/25 bg-accent/10 px-1 py-px font-mono text-[8px] font-semibold uppercase text-accent">
                          pk
                        </span>
                      ) : null}
                      {required ? (
                        <span
                          className="text-[10px] text-danger"
                          title="Required"
                        >
                          *
                        </span>
                      ) : null}
                    </label>
                    <span className="shrink-0 font-mono text-[9px] text-faint">
                      {column.type}
                    </span>
                  </div>

                  {boolean && !readonly ? (
                    <select
                      id={`${formId}-${column.name}`}
                      value={
                        state.isNull ? '__null' : state.value || '__default'
                      }
                      onChange={(event) => {
                        const next = event.target.value;
                        if (next === '__null') {
                          setField(column.name, { isNull: true, value: '' });
                        } else if (next === '__default') {
                          setField(column.name, { isNull: false, value: '' });
                        } else {
                          setField(column.name, {
                            isNull: false,
                            value: next,
                          });
                        }
                      }}
                      className="select w-full"
                    >
                      <option value="__default">
                        {mode === 'create' ? 'database default' : 'empty'}
                      </option>
                      <option value="true">true</option>
                      <option value="false">false</option>
                      {column.nullable ? (
                        <option value="__null">NULL</option>
                      ) : null}
                    </select>
                  ) : json || longText ? (
                    <textarea
                      id={`${formId}-${column.name}`}
                      value={state.isNull ? '' : state.value}
                      onChange={(event) =>
                        setField(column.name, {
                          value: event.target.value,
                          isNull: false,
                        })
                      }
                      disabled={readonly || state.isNull}
                      placeholder={columnPlaceholder(column)}
                      rows={json ? 5 : 3}
                      spellCheck={false}
                      className={cn(
                        'input h-auto w-full resize-y p-2.5 leading-relaxed',
                        json && 'font-mono text-xs'
                      )}
                    />
                  ) : (
                    <input
                      id={`${formId}-${column.name}`}
                      type={
                        isNumericType(column.type) && !readonly
                          ? 'number'
                          : 'text'
                      }
                      value={state.isNull ? '' : state.value}
                      onChange={(event) =>
                        setField(column.name, {
                          value: event.target.value,
                          isNull: false,
                        })
                      }
                      disabled={readonly || state.isNull}
                      required={required && !state.isNull}
                      placeholder={columnPlaceholder(column)}
                      className="input"
                    />
                  )}

                  <div className="flex items-center justify-between gap-2">
                    {column.nullable && !readonly ? (
                      <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-faint">
                        <input
                          type="checkbox"
                          checked={state.isNull}
                          onChange={(event) =>
                            setField(column.name, {
                              isNull: event.target.checked,
                              value: event.target.checked ? '' : state.value,
                            })
                          }
                          className="size-3 accent-[var(--color-accent)]"
                        />
                        Set NULL
                      </label>
                    ) : (
                      <span />
                    )}
                    {readonly ? (
                      <span className="text-[9px] text-faint">
                        read-only primary key
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </form>
    </Modal>
  );
}
