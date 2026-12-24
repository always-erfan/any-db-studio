import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Hono } from 'hono';

export interface RootRoutesOptions {
  uiDir?: string;
  basePath: string;
  name?: string;
  version?: string;
}

export function normalizeBasePath(basePath: string | undefined): string {
  if (!basePath || basePath === '/') return '/';
  const withLeadingSlash = basePath.startsWith('/') ? basePath : `/${basePath}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function injectBaseTags(html: string, basePath: string): string {
  const normalized = normalizeBasePath(basePath);
  const href = `${normalized === '/' ? '' : normalized}/`;
  const escaped = href.replace(/"/g, '&quot;');
  const tags = `<base href="${escaped}">\n    <meta name="db-studio-base" content="${escaped}">`;

  return html.includes('<head>')
    ? html.replace('<head>', `<head>\n    ${tags}`)
    : `${tags}\n${html}`;
}

export function registerRootRoutes(
  app: Hono,
  options: RootRoutesOptions
): void {
  const { uiDir, basePath } = options;
  const indexFile = uiDir ? resolve(uiDir, 'index.html') : undefined;

  if (uiDir && indexFile && existsSync(indexFile)) {
    const html = injectBaseTags(readFileSync(indexFile, 'utf8'), basePath);
    const root = relative(process.cwd(), uiDir) || '.';
    const rewriteRequestPath =
      basePath === '/'
        ? undefined
        : (path: string) => {
            if (!path.startsWith(basePath)) return path;
            return path.slice(basePath.length) || '/';
          };

    const indexPaths = new Set(
      basePath === '/'
        ? ['/', '/index.html']
        : [basePath, `${basePath}/`, `${basePath}/index.html`]
    );

    app.use('*', async (c, next) => {
      if (indexPaths.has(c.req.path)) {
        return c.html(html);
      }
      return next();
    });

    app.use('*', serveStatic({ root, rewriteRequestPath }));

    app.get('*', (c) => {
      if (/(^|\/)api(\/|$)/.test(c.req.path)) {
        return c.json(
          { error: { code: 'NOT_FOUND', message: 'API route not found' } },
          404
        );
      }
      return c.html(html);
    });

    return;
  }

  app.get('/', (c) =>
    c.json({
      name: options.name ?? 'any-db-studio',
      version: options.version ?? '0.0.0',
      status: 'running',
      message:
        'The web UI is not built yet. The JSON API is available under /api.',
      api: `${basePath === '/' ? '' : basePath}/api`,
      endpoints: [
        'GET /api/health',
        'GET /api/info',
        'GET /api/capabilities',
        'GET /api/tables',
        'GET /api/tables/:table',
        'GET /api/tables/:table/records',
        'GET /api/tables/:table/records/:id',
        'POST /api/tables/:table/records',
        'PATCH /api/tables/:table/records/:id',
        'DELETE /api/tables/:table/records/:id',
        'POST /api/query',
      ],
    })
  );
}
