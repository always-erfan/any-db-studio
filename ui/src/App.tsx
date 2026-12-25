import { useCallback, useEffect, useRef, useState } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import { Header } from './components/Header';
import { Overview } from './components/Overview';
import { QueryConsole } from './components/QueryConsole';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { Sidebar } from './components/Sidebar';
import { TableView } from './components/TableView';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import { api } from './lib/api';
import { useHashRoute } from './lib/hooks';
import type { StudioInfo, TableInfo } from './lib/types';
import { cn } from './lib/utils';

export function App() {
  const route = useHashRoute();
  const [info, setInfo] = useState<StudioInfo | undefined>(undefined);
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const lastG = useRef(0);

  const refresh = useCallback(() => {
    setReloadToken((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([api.info(), api.tables()])
      .then(([infoResponse, tablesResponse]) => {
        if (cancelled) return;
        setInfo(infoResponse);
        setTables(tablesResponse.data);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setError(
          reason instanceof Error
            ? reason
            : new Error('Could not connect to the studio server.')
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  useEffect(() => {
    if (route.view === 'table') {
      document.title = `${route.table} · any-db-studio`;
    } else if (route.view === 'query') {
      document.title = 'Query console · any-db-studio';
    } else {
      document.title = 'any-db-studio';
    }
  }, [route]);

  useEffect(() => {
    const focusSearch = () => {
      const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
      if (isDesktop) {
        document.getElementById('table-search')?.focus();
        return;
      }
      setSidebarOpen(true);
      window.setTimeout(() => {
        document.getElementById('table-search-mobile')?.focus();
      }, 80);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      let typing = false;
      if (target) {
        typing =
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable;
      }

      if (event.key === 'Escape') {
        setSidebarOpen(false);
        setShortcutsOpen(false);
        return;
      }

      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen((value) => !value);
        return;
      }

      if (event.key === '/') {
        event.preventDefault();
        focusSearch();
        return;
      }

      if (event.key.toLowerCase() === 'g') {
        lastG.current = Date.now();
        return;
      }

      if (Date.now() - lastG.current < 900) {
        if (event.key.toLowerCase() === 'o') {
          event.preventDefault();
          window.location.hash = '#/';
          lastG.current = 0;
        } else if (event.key.toLowerCase() === 'q') {
          event.preventDefault();
          window.location.hash = '#/query';
          lastG.current = 0;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const sidebarProps = {
    info,
    tables,
    loading: loading && tables.length === 0,
    error,
    route,
    onRetry: refresh,
    onNavigate: () => setSidebarOpen(false),
  };

  return (
    <ToastProvider>
      <ErrorBoundary>
        <div className="flex h-dvh min-h-0 overflow-hidden bg-canvas">
          <div className="hidden w-64 shrink-0 lg:block xl:w-72">
            <Sidebar {...sidebarProps} />
          </div>

          {sidebarOpen ? (
            <div
              className="fixed inset-0 z-50 lg:hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
            >
              <button
                type="button"
                className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation"
                tabIndex={-1}
              />
              <div className="animate-fade-in absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r border-line bg-surface shadow-2xl shadow-black/60">
                <Sidebar
                  {...sidebarProps}
                  searchInputId="table-search-mobile"
                />
              </div>
            </div>
          ) : null}

          <div className="flex min-w-0 flex-1 flex-col">
            <Header
              info={info}
              onOpenSidebar={() => setSidebarOpen(true)}
              onOpenShortcuts={() => setShortcutsOpen(true)}
            />

            {error ? (
              <div
                role="alert"
                className="flex shrink-0 flex-wrap items-center gap-2 border-b border-danger/25 bg-danger/10 px-3 py-2 sm:px-4"
              >
                <WarningCircle size={14} className="shrink-0 text-danger" />
                <p className="min-w-0 flex-1 text-[11px] text-danger">
                  {error.message}
                </p>
                <button
                  type="button"
                  onClick={refresh}
                  className="text-[11px] font-medium text-ink underline underline-offset-2"
                >
                  Retry
                </button>
              </div>
            ) : null}

            <main className={cn('min-h-0 flex-1 overflow-hidden')}>
              {route.view === 'overview' ? (
                <div className="h-full overflow-y-auto">
                  <Overview
                    info={info}
                    tables={tables}
                    loading={loading && tables.length === 0}
                    error={error}
                    onRetry={refresh}
                  />
                </div>
              ) : route.view === 'query' ? (
                <QueryConsole
                  adapter={info?.adapter}
                  tables={tables}
                  capabilities={info?.capabilities}
                  configuredSchema={info?.connection?.schema}
                />
              ) : (
                <TableView
                  key={route.table}
                  tableName={route.table}
                  adapter={info?.adapter}
                  onRecordsChanged={refresh}
                />
              )}
            </main>
          </div>
        </div>
      </ErrorBoundary>

      <ShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </ToastProvider>
  );
}
