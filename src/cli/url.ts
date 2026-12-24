/**
 * Formats a host for use inside an HTTP URL. IPv6 addresses must be wrapped in
 * brackets so the port stays a separate URL component (e.g. http://[::1]:3000).
 */
export function formatHostForUrl(host: string): string {
  if (host.startsWith('[') && host.endsWith(']')) return host;
  return host.includes(':') ? `[${host}]` : host;
}

export function buildStudioUrl(
  host: string,
  port: number,
  basePath = '/'
): string {
  const path = basePath === '/' ? '' : basePath;
  return `http://${formatHostForUrl(host)}:${port}${path}`;
}
