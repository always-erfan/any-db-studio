/**
 * Formats a host for use inside an HTTP URL. IPv6 addresses must be wrapped in
 * brackets so the port stays a separate URL component (e.g. http://[::1]:3000).
 */
export function formatHostForUrl(host: string): string {
  if (host.startsWith('[') && host.endsWith(']')) return host;
  return host.includes(':') ? `[${host}]` : host;
}

function stripBrackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']')
    ? host.slice(1, -1)
    : host;
}

function isLocalHost(host: string): boolean {
  const normalized = stripBrackets(host).toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '::' ||
    normalized === '0.0.0.0' ||
    normalized.startsWith('127.') ||
    normalized.startsWith('::ffff:127.')
  );
}

/**
 * Chooses the host shown in the startup URL. Loopback and wildcard binds are
 * displayed as `localhost` for a clean, clickable local URL.
 */
export function resolveDisplayHost(
  configuredHost: string,
  address?: string
): string {
  const candidate = stripBrackets(address || configuredHost);
  return isLocalHost(candidate) ? 'localhost' : candidate;
}

export function buildStudioUrl(
  host: string,
  port: number,
  basePath = '/'
): string {
  const path = basePath === '/' ? '' : basePath;
  return `http://${formatHostForUrl(host)}:${port}${path}`;
}
