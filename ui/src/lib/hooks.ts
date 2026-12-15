import { useEffect, useState } from 'react';

export type Route =
  | { view: 'overview' }
  | { view: 'query' }
  | { view: 'table'; table: string };

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [segment, ...rest] = raw.split('/');

  if (segment === 'query') return { view: 'query' };
  if (segment === 'table' && rest.length > 0) {
    return { view: 'table', table: decodeURIComponent(rest.join('/')) };
  }

  return { view: 'overview' };
}

export function navigate(route: Route): void {
  switch (route.view) {
    case 'overview':
      window.location.hash = '#/';
      break;
    case 'query':
      window.location.hash = '#/query';
      break;
    case 'table':
      window.location.hash = `#/table/${encodeURIComponent(route.table)}`;
      break;
  }
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash());

  useEffect(() => {
    const handleChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', handleChange);
    return () => window.removeEventListener('hashchange', handleChange);
  }, []);

  return route;
}

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

export function useLocalStorageState<T>(
  key: string,
  initialValue: T
): [T, (value: T | ((current: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = window.localStorage.getItem(key);
      return stored === null ? initialValue : (JSON.parse(stored) as T);
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage may be unavailable in private mode.
    }
  }, [key, value]);

  return [value, setValue];
}
