import {
  ClockCounterClockwise,
  Code,
  Copy,
  Play,
  Sparkle,
  Table as TableIcon,
  TerminalWindow,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import type {
  AdapterCapabilities,
  AdapterType,
  RawQueryResult,
  TableInfo,
} from '../lib/types';
import { adapterMeta } from '../lib/adapters';
import { api } from '../lib/api';
import { getErrorMessage } from '../lib/errors';
import { useLocalStorageState } from '../lib/hooks';
import { sqlDialectLabel } from '../lib/query-intelligence';
import {
  cn,
  copyText,
  createId,
  displayCell,
  formatDuration,
  formatNumber,
  prettyJson,
} from '../lib/utils';
import { EmptyState } from './ui/EmptyState';
import { Spinner } from './ui/Spinner';
import { useToast } from './ui/Toast';
import { SqlEditor } from './SqlEditor';

interface QueryConsoleProps {
  adapter?: AdapterType;
  tables: TableInfo[];
  capabilities?: AdapterCapabilities;
  configuredSchema?: string;
}

interface HistoryEntry {
  id: string;
  query: string;
  at: number;
  duration: number;
  rowCount: number;
  failed: boolean;
}

export function QueryConsole({
  adapter,
  tables,
  capabilities,
  configuredSchema,
}: QueryConsoleProps) {
  const { push } = useToast();
  const meta = adapterMeta(adapter);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<RawQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [view, setView] = useState<'table' | 'json'>('table');
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useLocalStorageState<HistoryEntry[]>(
    'db-studio:query-history',
    []
  );

  const disabled = capabilities ? !capabilities.rawQueries : false;
  const usesSqlEditor = adapter !== 'mongodb';
  const dialectLabel = sqlDialectLabel(adapter);

  const columns = useMemo(() => {
    if (!result) return [];
    const ordered = [...(result.fields ?? [])];
    const known = new Set(ordered);

    for (const row of result.data) {
      for (const key of Object.keys(row)) {
        if (!known.has(key)) {
          known.add(key);
          ordered.push(key);
        }
      }
    }

    return ordered;
  }, [result]);

  const run = async () => {
    const trimmed = query.trim();
    if (!trimmed || running || disabled) return;

    setRunning(true);
    setError(null);
    const startedAt = performance.now();

    try {
      const response = await api.rawQuery(trimmed);
      const elapsed = performance.now() - startedAt;
      setResult(response);
      setDuration(elapsed);
      setView('table');
      setHistory((current) =>
        [
          {
            id: createId(),
            query: trimmed,
            at: Date.now(),
            duration: elapsed,
            rowCount: response.rowCount,
            failed: false,
          },
          ...current,
        ].slice(0, 20)
      );
    } catch (reason: unknown) {
      const elapsed = performance.now() - startedAt;
      setResult(null);
      setDuration(elapsed);
      setError(
        getErrorMessage(reason, 'The query could not be executed.')
      );
      setHistory((current) =>
        [
          {
            id: createId(),
            query: trimmed,
            at: Date.now(),
            duration: elapsed,
            rowCount: 0,
            failed: true,
          },
          ...current,
        ].slice(0, 20)
      );
    } finally {
      setRunning(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void run();
    }
  };

  const loadSample = () => {
    setQuery(meta.sampleQuery(tables));
    setError(null);
  };

  const copyResults = async () => {
    if (!result) return;
    try {
      await copyText(prettyJson(result.data));
      push({ title: 'Results copied', tone: 'success' });
    } catch {
      push({ title: 'Could not copy results', tone: 'error' });
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-faint">
              <span>studio</span>
              <span aria-hidden="true">/</span>
              <span className="text-muted">query</span>
            </div>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink">
              <TerminalWindow size={22} className="text-accent" />
              Query console
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
              {meta.queryDescription}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSample}
              disabled={disabled}
              className="btn btn-secondary h-8 gap-1.5 px-2.5 text-[11px]"
            >
              <Sparkle size={14} />
              Load sample
            </button>
            <button
              type="button"
              onClick={() => setShowHistory((value) => !value)}
              className={cn(
                'btn btn-secondary h-8 gap-1.5 px-2.5 text-[11px]',
                showHistory && 'border-info/40 text-info'
              )}
              aria-pressed={showHistory}
            >
              <ClockCounterClockwise size={14} />
              History
              {history.length > 0 ? (
                <span className="rounded-full bg-elevated px-1.5 font-mono text-[9px]">
                  {history.length}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {disabled ? (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-warn/25 bg-warn/5 p-4">
            <WarningCircle size={18} className="mt-0.5 shrink-0 text-warn" />
            <div>
              <p className="text-sm font-semibold text-ink">
                Raw queries are disabled
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                The active adapter does not support executing raw queries.
              </p>
            </div>
          </div>
        ) : null}

        <section className="panel mt-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <div className="flex items-center gap-2">
              <Code size={14} className="text-muted" />
              <span className="text-xs font-semibold text-ink">
                {meta.queryTitle}
              </span>
              <span className="font-mono text-[9px] text-faint">
                {meta.queryKind}
              </span>
            </div>
            <span className="hidden items-center gap-1 text-[10px] text-faint sm:inline-flex">
              <span className="kbd">Ctrl</span>
              <span>+</span>
              <span className="kbd">↵</span>
              <span>to run</span>
            </span>
          </div>

          {usesSqlEditor ? (
            <div
              className={cn(
                'relative h-52 min-h-40 max-h-[72vh] resize-y overflow-hidden bg-canvas/60',
                disabled && 'opacity-50'
              )}
            >
              <SqlEditor
                value={query}
                onChange={setQuery}
                onRun={() => void run()}
                adapter={adapter}
                tables={tables}
                configuredSchema={configuredSchema}
                disabled={disabled}
                placeholder={meta.queryPlaceholder}
                ariaLabel="Query editor"
              />
            </div>
          ) : (
            <textarea
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              spellCheck={false}
              rows={8}
              aria-label="Query editor"
              placeholder={meta.queryPlaceholder}
              className="block min-h-40 w-full resize-y border-0 bg-canvas/60 p-3 font-mono text-xs leading-relaxed text-ink outline-none placeholder:text-faint disabled:opacity-50"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setResult(null);
                  setError(null);
                  setDuration(null);
                }}
                disabled={running || !query}
                className="btn btn-ghost h-7 px-2 text-[11px]"
              >
                <Trash size={12} />
                Clear
              </button>
              {usesSqlEditor ? (
                <span
                  className="ml-1 hidden items-center gap-1.5 text-[10px] text-faint sm:inline-flex"
                  title="Suggestions are generated locally from SQL keywords, functions, and your live schema."
                >
                  <Sparkle size={11} className="text-accent/80" />
                  <span>
                    {tables.length > 0 ? 'Schema-aware' : 'SQL'} suggestions
                    {' · '}
                    {dialectLabel}
                  </span>
                  <span className="ml-0.5 inline-flex items-center gap-1">
                    <span className="kbd">Ctrl</span>
                    <span className="kbd">Space</span>
                  </span>
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => void run()}
              disabled={running || !query.trim() || disabled}
              className="btn btn-primary h-8 min-w-24 gap-1.5 px-3 text-xs"
            >
              {running ? <Spinner size={14} /> : <Play size={13} weight="fill" />}
              {running ? 'Running' : 'Run query'}
            </button>
          </div>
        </section>

        {showHistory ? (
          <section className="panel animate-fade-in mt-4 overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <div className="flex items-center gap-2">
                <ClockCounterClockwise size={14} className="text-muted" />
                <h2 className="text-xs font-semibold text-ink">
                  Recent queries
                </h2>
              </div>
              {history.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHistory([])}
                  className="text-[10px] text-faint underline underline-offset-2 hover:text-ink"
                >
                  Clear history
                </button>
              ) : null}
            </div>

            {history.length === 0 ? (
              <p className="px-3 py-4 text-[11px] text-faint">
                Queries you run will appear here for quick reuse.
              </p>
            ) : (
              <ul className="max-h-64 divide-y divide-line/60 overflow-y-auto">
                {history.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(entry.query);
                        setError(null);
                      }}
                      className="flex w-full items-start gap-3 px-3 py-2 text-left transition-colors hover:bg-white/[0.025]"
                    >
                      <span
                        className={cn(
                          'mt-1 size-1.5 shrink-0 rounded-full',
                          entry.failed ? 'bg-danger' : 'bg-accent'
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-[11px] text-ink">
                          {entry.query.replace(/\s+/g, ' ')}
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 font-mono text-[9px] text-faint">
                          <span>{new Date(entry.at).toLocaleTimeString()}</span>
                          <span>{formatDuration(entry.duration)}</span>
                          {entry.failed ? (
                            <span className="text-danger">failed</span>
                          ) : (
                            <span>
                              {formatNumber(entry.rowCount)}{' '}
                              {entry.rowCount === 1 ? 'row' : 'rows'}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        <section className="panel mt-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <div className="flex items-center gap-2">
              <TableIcon size={14} className="text-muted" />
              <h2 className="text-xs font-semibold text-ink">Results</h2>
              {result ? (
                <span className="font-mono text-[9px] text-faint">
                  {formatNumber(result.rowCount)}{' '}
                  {result.rowCount === 1 ? 'row' : 'rows'}
                  {duration !== null ? ` · ${formatDuration(duration)}` : ''}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1">
              {result ? (
                <>
                  <div
                    className="flex rounded-lg border border-line p-0.5"
                    role="group"
                    aria-label="Result view"
                  >
                    <button
                      type="button"
                      onClick={() => setView('table')}
                      aria-pressed={view === 'table'}
                      className={cn(
                        'rounded-md px-2 py-0.5 text-[10px] transition-colors',
                        view === 'table'
                          ? 'bg-elevated text-ink'
                          : 'text-faint hover:text-ink'
                      )}
                    >
                      Table
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('json')}
                      aria-pressed={view === 'json'}
                      className={cn(
                        'rounded-md px-2 py-0.5 text-[10px] transition-colors',
                        view === 'json'
                          ? 'bg-elevated text-ink'
                          : 'text-faint hover:text-ink'
                      )}
                    >
                      JSON
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyResults()}
                    className="icon-btn size-7"
                    aria-label="Copy results as JSON"
                    title="Copy results"
                  >
                    <Copy size={13} />
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {error ? (
            <div className="m-3 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger/5 p-3">
              <WarningCircle size={16} className="mt-0.5 shrink-0 text-danger" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-ink">
                  Query failed
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-danger">
                  {error}
                </p>
              </div>
            </div>
          ) : result ? (
            result.data.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink">Query succeeded</p>
                <p className="mt-1 text-xs text-muted">
                  No rows were returned.
                </p>
              </div>
            ) : view === 'json' ? (
              <pre className="max-h-[520px] overflow-auto p-3 font-mono text-[11px] leading-relaxed text-muted">
                {prettyJson(result.data)}
              </pre>
            ) : (
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full min-w-max border-separate border-spacing-0 text-left text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th className="w-12 border-b border-line bg-panel px-3 py-2 text-right font-mono text-[10px] font-medium text-faint">
                        #
                      </th>
                      {columns.map((column) => (
                        <th
                          key={column}
                          className="border-b border-line bg-panel px-3 py-2 font-mono text-[10px] font-semibold text-ink"
                        >
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.map((row, index) => (
                      <tr
                        key={index}
                        className="transition-colors hover:bg-white/[0.025]"
                      >
                        <td className="border-b border-line/70 px-3 py-1.5 text-right font-mono text-[10px] text-faint">
                          {index + 1}
                        </td>
                        {columns.map((column) => {
                          const display = displayCell(row[column]);
                          return (
                            <td
                              key={column}
                              title={display.full}
                              className="max-w-80 border-b border-line/70 px-3 py-1.5 align-top"
                            >
                              <span
                                className={cn(
                                  'block max-w-72 truncate',
                                  display.kind === 'null' &&
                                    'font-mono text-[10px] text-faint',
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
                                {display.text}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <EmptyState
              icon={TerminalWindow}
              title="Ready when you are"
              description={meta.emptyQueryDescription}
              className="py-10"
            />
          )}
        </section>
      </div>
    </div>
  );
}
