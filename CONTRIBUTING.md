# Contributing to any-db-studio

This guide covers the project overview, architecture, advanced usage, HTTP API, and development workflow. For installation and basic configuration, see [README.md](./README.md).

## Features

- **Built-in web UI** — dark, data-dense developer interface served by the CLI.
- **Table browser** — inspect columns, types, primary keys, defaults, and foreign keys.
- **Record management** — create, edit, and delete rows/documents through generated forms or raw JSON.
- **Powerful data view** — instant search, typed filters, multi-column sorting, and pagination.
- **Query console** — run SQL statements (or MongoDB JSON commands) in a syntax-highlighted CodeMirror editor with local, dialect-aware, schema-aware autocomplete for keywords, functions, tables, and columns; view results as a table or JSON, and reuse query history.
- **One config file** — connect to any supported database with a single `studio.config.ts` (or `.js` / `.mjs` / `.cjs` / `.mts`).
- **Adapters** — PostgreSQL, MySQL/MariaDB, SQLite, SQL Server, libSQL/Turso, DuckDB, MongoDB, plus a pluggable adapter registry for custom drivers.
- **Optional drivers** — install only the database driver you actually use.
- **JSON API** — everything the UI does is available under `/api/*`.
- **TypeScript-first** — typed config helper, public types, and programmatic API.

## Custom adapters

Register an adapter programmatically before starting the server:

```ts
import { adapterRegistry, createApp } from 'any-db-studio';

adapterRegistry.register('custom', MyAdapter);
```

The adapter must implement the exported `DatabaseAdapter` interface. SQL adapters can extend `BaseSqlAdapter` and provide a dialect, table-name qualification, and a normalized `execute()` method; the shared CRUD, filtering, sorting, and pagination logic is handled by the base class.

## Web UI

The built-in interface is included in the npm package and is served automatically by `db-studio`.

- **Overview** — connection summary, adapter capabilities, table/row/column statistics, and quick access to every table.
- **Tables** — browse records with search, typed filters, column sorting, pagination, and an expandable schema strip.
- **Record editor** — create and update records with type-aware form fields, nullable toggles, or a raw JSON editor.
- **Query console** — edit SQL in a syntax-highlighted editor with local, dialect-aware, schema-aware autocomplete for keywords, functions, tables, and columns. Execute with `Ctrl`/`⌘` + `Enter`, switch between table and JSON result views, and reload recent queries from history. MongoDB commands use a plain text editor.
- **Responsive layout** — collapsible navigation drawer on smaller screens.

Keyboard shortcuts:

| Shortcut | Action |
| --- | --- |
| `G` then `O` | Go to overview |
| `G` then `Q` | Go to query console |
| `/` | Focus table search |
| `?` | Show keyboard shortcuts |
| `Ctrl`/`⌘` + `Enter` | Run query in the console |
| `Ctrl` + `Space` | Trigger SQL autocomplete in the console |
| `Enter` | Open the focused record row |
| `Esc` | Close dialog, menu, or drawer |

## HTTP API

All API endpoints return JSON. Errors use the shape `{ "error": { "code": "...", "message": "..." } }`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server and connection health |
| `GET` | `/api/info` | Studio version, adapter, connection summary, capabilities |
| `GET` | `/api/capabilities` | Adapter capabilities |
| `GET` | `/api/tables` | List tables/collections |
| `GET` | `/api/tables/:table` | Inspect a table/collection |
| `GET` | `/api/tables/:table/records` | List records with pagination/filtering |
| `GET` | `/api/tables/:table/records/:id` | Get one record |
| `POST` | `/api/tables/:table/records` | Insert a record |
| `PUT` / `PATCH` | `/api/tables/:table/records/:id` | Update a record |
| `DELETE` | `/api/tables/:table/records/:id` | Delete a record |
| `POST` | `/api/query` | Execute a raw query/command |

### Query options

`GET /api/tables/users/records` accepts:

| Parameter | Example | Description |
| --- | --- | --- |
| `limit` | `50` | Page size (1–1000, default 50) |
| `offset` | `0` | Number of records to skip |
| `sort` | `name:asc,id:desc` or JSON | Sort fields |
| `filter` | JSON array | Structured filters |
| `search` | `ada` | Search text |
| `searchFields` | `name,email` or JSON | Fields used for search |

Filter example:

```json
[
  { "field": "age", "operator": "gte", "value": 18 },
  { "field": "role", "operator": "in", "value": ["admin", "user"] }
]
```

Supported operators: `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `like`, `ilike`, `in`, `not_in`, `is_null`, `is_not_null`.

Composite primary keys are passed as a JSON object in the id segment:

```bash
# id = { "tenant_id": 1, "user_id": 2 }
curl "http://localhost:3000/api/tables/memberships/records/%7B%22tenant_id%22%3A1%2C%22user_id%22%3A2%7D"
```

### Raw queries

SQL databases:

```bash
curl -X POST http://localhost:3000/api/query \
  -H 'Content-Type: application/json' \
  -d '{"query":"SELECT * FROM users LIMIT 5"}'
```

MongoDB expects a JSON database command:

```bash
curl -X POST http://localhost:3000/api/query \
  -H 'Content-Type: application/json' \
  -d '{"query":"{\"find\":\"users\",\"filter\":{},\"limit\":5}"}'
```

## Programmatic usage

```ts
import { SQLiteAdapter, createApp } from 'any-db-studio';
import { serve } from '@hono/node-server';

const adapter = new SQLiteAdapter({ filename: './data/app.db' });
await adapter.connect();

const app = createApp({
  adapter,
  version: '1.0.0',
  uiDir: './dist/ui', // optional: serve the built web UI
});

serve({ fetch: app.fetch, port: 3000, hostname: 'localhost' });
```

## Development

```bash
npm install
npm --prefix ui install  # install frontend dependencies once

npm run dev              # run the CLI with tsx watch
npm run typecheck
npm run lint
npm test
npm run build            # build server bundles and copy the UI into dist/ui
```

Create a `studio.config.ts` in the repository root before running `npm run dev`.

To run the `create-any-db` setup wizard from source:

```bash
npm run dev --workspace create-any-db
```

For frontend development with hot reload:

```bash
npm run dev -- --port 3000        # terminal 1: API server
npm --prefix ui run dev           # terminal 2: Vite dev server on :5173
```

Before opening a pull request, run:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Project structure

```
src/
  adapters/          Adapter interface, registry, SQL utilities and drivers
    sql/             Shared SQL CRUD base, dialects, introspection and value helpers
    postgres/
    mysql/
    sqlite/
    sqlserver/
    libsql/
    duckdb/
    mongodb/
  cli/               db-studio command
  config/            Config schema and loader
  server/            Hono JSON API and UI serving
  types/             Public configuration types
  index.ts           Package entry point
packages/
  create-any-db/     Interactive setup CLI (npx create-any-db@latest)
ui/
  src/               React + Tailwind web interface
scripts/
  build-ui.mjs       Builds the UI and copies it into dist/ui
```
