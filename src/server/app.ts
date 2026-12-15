import { existsSync, readFileSync } from 'node:fs';
import { basename, relative, resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { z, ZodError } from 'zod';
import { AdapterError, ValidationError } from '../adapters/errors';
import type {
  DatabaseAdapter,
  FilterCondition,
  FilterOperator,
  QueryOptions,
  SortCondition,
} from '../adapters/types';
import type {
  DBStudioConfig,
  MongoDBConnectionConfig,
  MySQLConnectionConfig,
  PostgresConnectionConfig,
  SQLiteConnectionConfig,
} from '../types';

export interface CreateAppOptions {
  adapter: DatabaseAdapter;
  config?: Pick<DBStudioConfig, 'adapter' | 'studio'> | DBStudioConfig;
  name?: string;
  version?: string;
  uiDir?: string;
  basePath?: string;
}

const filterOperators = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'like',
  'ilike',
  'in',
  'not_in',
  'is_null',
  'is_not_null',
] as const satisfies readonly FilterOperator[];

const filterSchema = z.array(
  z.object({
    field: z.string().min(1),
    operator: z.enum(filterOperators),
    value: z.unknown().optional(),
  })
);

const sortSchema = z.array(
  z.object({
    field: z.string().min(1),
    direction: z.enum(['asc', 'desc']).default('asc'),
  })
);

const queryStringSchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  sort: z.string().optional(),
  filter: z.string().optional(),
  search: z.string().optional(),
  searchFields: z.string().optional(),
});

const rawQuerySchema = z.object({
  query: z.string().min(1, 'Query must not be empty'),
});

const recordBodySchema = z.record(z.string(), z.unknown());

async function readBody(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }
}

function parseJson(value: string, label: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new ValidationError(`Invalid JSON provided for "${label}"`);
  }
}

function parseSort(raw: string | undefined): SortCondition[] | undefined {
  if (!raw) return undefined;

  if (raw.trim().startsWith('[')) {
    const parsed = parseJson(raw, 'sort');
    return sortSchema.parse(parsed);
  }

  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [field, direction] = part.split(':');
      if (!field) {
        throw new ValidationError(`Invalid sort expression: "${part}"`);
      }
      if (direction && direction !== 'asc' && direction !== 'desc') {
        throw new ValidationError(
          `Invalid sort direction "${direction}" for field "${field}"`
        );
      }
      return {
        field,
        direction: (direction ?? 'asc') as SortCondition['direction'],
      };
    });
}

function parseFilter(raw: string | undefined): FilterCondition[] | undefined {
  if (!raw) return undefined;

  const parsed = parseJson(raw, 'filter');
  return filterSchema.parse(parsed).map((item) => ({
    ...item,
    value: item.value,
  }));
}

function parseSearchFields(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;

  if (raw.trim().startsWith('[')) {
    const parsed = parseJson(raw, 'searchFields');
    return z.array(z.string().min(1)).parse(parsed);
  }

  return raw
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
}

function parseQueryOptions(query: Record<string, string>): QueryOptions {
  const parsed = queryStringSchema.parse(query);

  return {
    limit: parsed.limit,
    offset: parsed.offset,
    sort: parseSort(parsed.sort),
    filter: parseFilter(parsed.filter),
    search: parsed.search,
    searchFields: parseSearchFields(parsed.searchFields),
  };
}

function parseRecordId(raw: string): unknown {
  let id = raw;

  try {
    id = decodeURIComponent(raw);
  } catch {
    // Keep the original value when it is not valid percent-encoding.
  }

  const trimmed = id.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJson(trimmed, 'record id');
  }

  return id;
}

function statusForError(error: AdapterError): 400 | 404 | 500 | 503 {
  switch (error.code) {
    case 'NOT_FOUND':
    case 'TABLE_NOT_FOUND':
      return 404;
    case 'VALIDATION_ERROR':
    case 'QUERY_ERROR':
      return 400;
    case 'CONNECTION_ERROR':
      return 503;
    default:
      return 500;
  }
}

function requireParam(c: Context, name: string): string {
  const value = c.req.param(name);
  if (!value) {
    throw new ValidationError(`Missing route parameter "${name}"`);
  }
  return value;
}

function describeConnection(
  config: CreateAppOptions['config']
): Record<string, string | number> | undefined {
  if (!config || !('connection' in config) || !config.connection) {
    return undefined;
  }

  const connection = config.connection;

  switch (config.adapter) {
    case 'sqlite': {
      const { filename } = connection as SQLiteConnectionConfig;
      return { database: filename, file: basename(filename) };
    }
    case 'postgresql': {
      const pg = connection as PostgresConnectionConfig;
      if (pg.connectionString) {
        try {
          const url = new URL(pg.connectionString);
          return {
            host: url.hostname,
            port: url.port || 5432,
            database: url.pathname.replace(/^\//, ''),
            schema: pg.schema ?? 'public',
          };
        } catch {
          return { schema: pg.schema ?? 'public' };
        }
      }
      return {
        host: pg.host ?? 'localhost',
        port: pg.port ?? 5432,
        database: pg.database ?? '',
        schema: pg.schema ?? 'public',
      };
    }
    case 'mysql': {
      const mysql = connection as MySQLConnectionConfig;
      return {
        host: mysql.host,
        port: mysql.port ?? 3306,
        database: mysql.database,
      };
    }
    case 'mongodb': {
      const mongo = connection as MongoDBConnectionConfig;
      try {
        const url = new URL(mongo.uri);
        return { host: url.host, database: mongo.database };
      } catch {
        return { database: mongo.database };
      }
    }
    default:
      return undefined;
  }
}

function injectBaseTags(html: string, basePath: string): string {
  const href = `${basePath === '/' ? '' : basePath}/`;
  const escaped = href.replace(/"/g, '&quot;');
  const tags = `<base href="${escaped}">\n    <meta name="db-studio-base" content="${escaped}">`;

  return html.includes('<head>')
    ? html.replace('<head>', `<head>\n    ${tags}`)
    : `${tags}\n${html}`;
}

function normalizeBasePath(basePath: string | undefined): string {
  if (!basePath || basePath === '/') return '/';
  const withLeadingSlash = basePath.startsWith('/') ? basePath : `/${basePath}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function createApp(options: CreateAppOptions): Hono {
  const { adapter } = options;
  const basePath = normalizeBasePath(options.basePath ?? options.config?.studio?.basePath);

  const app = basePath === '/' ? new Hono() : new Hono().basePath(basePath);

  app.use('*', cors());

  app.get('/api/health', (c) =>
    c.json(
      {
        status: adapter.isConnected() ? 'ok' : 'disconnected',
        adapter: options.config?.adapter ?? 'unknown',
        uptime: Math.round(process.uptime()),
      },
      adapter.isConnected() ? 200 : 503
    )
  );

  app.get('/api/info', (c) =>
    c.json({
      name: options.name ?? 'any-db-studio',
      version: options.version ?? '0.0.0',
      adapter: options.config?.adapter ?? 'unknown',
      connected: adapter.isConnected(),
      studio: options.config?.studio,
      connection: describeConnection(options.config),
      capabilities: adapter.getCapabilities(),
    })
  );

  app.get('/api/capabilities', (c) =>
    c.json({ data: adapter.getCapabilities() })
  );

  app.get('/api/tables', async (c) => {
    const tables = await adapter.listTables();
    return c.json({ data: tables });
  });

  app.get('/api/tables/:table', async (c) => {
    const table = c.req.param('table');
    const info = await adapter.getTable(table);

    if (!info) {
      return c.json(
        {
          error: {
            code: 'TABLE_NOT_FOUND',
            message: `Table "${table}" not found`,
          },
        },
        404
      );
    }

    return c.json({ data: info });
  });

  app.get('/api/tables/:table/records', async (c) => {
    const table = c.req.param('table');
    const queryOptions = parseQueryOptions(c.req.query());
    const result = await adapter.getRecords(table, queryOptions);
    return c.json(result);
  });

  app.get('/api/tables/:table/records/:id', async (c) => {
    const table = c.req.param('table');
    const id = parseRecordId(c.req.param('id'));
    const record = await adapter.getRecordById(table, id);

    if (!record) {
      return c.json(
        {
          error: {
            code: 'NOT_FOUND',
            message: `Record not found in table "${table}"`,
          },
        },
        404
      );
    }

    return c.json({ data: record });
  });

  app.post('/api/tables/:table/records', async (c) => {
    const table = c.req.param('table');
    const body = recordBodySchema.parse(await readBody(c));
    const record = await adapter.insertRecord(table, body);
    return c.json({ data: record }, 201);
  });

  const updateRecord = async (c: Context) => {
    const table = requireParam(c, 'table');
    const id = parseRecordId(requireParam(c, 'id'));
    const body = recordBodySchema.parse(await readBody(c));
    const record = await adapter.updateRecord(table, id, body);
    return c.json({ data: record });
  };

  app.put('/api/tables/:table/records/:id', updateRecord);
  app.patch('/api/tables/:table/records/:id', updateRecord);

  app.delete('/api/tables/:table/records/:id', async (c) => {
    const table = c.req.param('table');
    const id = parseRecordId(c.req.param('id'));
    await adapter.deleteRecord(table, id);
    return c.json({ data: { deleted: true } });
  });

  app.post('/api/query', async (c) => {
    if (!adapter.executeRaw) {
      return c.json(
        {
          error: {
            code: 'NOT_SUPPORTED',
            message: 'Raw queries are not supported by this adapter',
          },
        },
        501
      );
    }

    const body = rawQuerySchema.parse(await readBody(c));
    const result = await adapter.executeRaw(body.query);
    return c.json(result);
  });

  const indexFile = options.uiDir
    ? resolve(options.uiDir, 'index.html')
    : undefined;

  if (options.uiDir && indexFile && existsSync(indexFile)) {
    const html = injectBaseTags(readFileSync(indexFile, 'utf8'), basePath);
    const root = relative(process.cwd(), options.uiDir) || '.';
    const rewriteRequestPath =
      basePath === '/'
        ? undefined
        : (path: string) => {
            if (!path.startsWith(basePath)) return path;
            return path.slice(basePath.length) || '/';
          };

    app.get('/', (c) => c.html(html));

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
  } else {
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

  app.notFound((c) =>
    c.json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }, 404)
  );

  app.onError((error, c) => {
    if (error instanceof AdapterError) {
      return c.json(
        {
          error: {
            code: error.code,
            message: error.message,
          },
        },
        statusForError(error)
      );
    }

    if (error instanceof ZodError) {
      return c.json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request payload',
            issues: error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })),
          },
        },
        400
      );
    }

    console.error(error);

    return c.json(
      {
        error: {
          code: 'INTERNAL_ERROR',
          message:
            error instanceof Error ? error.message : 'Unexpected server error',
        },
      },
      500
    );
  });

  return app;
}
