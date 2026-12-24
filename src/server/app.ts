import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { ZodError } from 'zod';
import { AdapterError } from '../adapters/errors';
import type { DatabaseAdapter } from '../adapters/types';
import type { DBStudioConfig } from '../types';
import { describeConnection } from './connection-info';
import { normalizeBasePath, registerRootRoutes } from './ui';
import {
  parseQueryOptions,
  parseRecordId,
  rawQuerySchema,
  readBody,
  recordBodySchema,
  requireParam,
} from './validation';

export interface CreateAppOptions {
  adapter: DatabaseAdapter;
  config?: Pick<DBStudioConfig, 'adapter' | 'studio'> | DBStudioConfig;
  name?: string;
  version?: string;
  uiDir?: string;
  basePath?: string;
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

export function createApp(options: CreateAppOptions): Hono {
  const { adapter } = options;
  const basePath = normalizeBasePath(
    options.basePath ?? options.config?.studio?.basePath
  );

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

  registerRootRoutes(app, {
    uiDir: options.uiDir,
    basePath,
    name: options.name,
    version: options.version,
  });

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
