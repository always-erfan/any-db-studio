import { Component, type ErrorInfo, type ReactNode } from 'react';
import { WarningOctagon } from '@phosphor-icons/react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI error boundary caught an error', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center p-6">
          <div className="panel max-w-lg p-6 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-xl border border-danger/30 bg-danger/10 text-danger">
              <WarningOctagon size={22} />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {this.state.error.message}
            </p>
            <button
              type="button"
              className="btn btn-secondary mt-5"
              onClick={() => window.location.reload()}
            >
              Reload studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
