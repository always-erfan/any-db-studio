# any-db-studio

A local web-based database studio for SQL and NoSQL databases. Point it at a database with one config file and get a fast developer UI to browse tables, inspect schemas, edit records, filter and search data, and run raw queries — with support for PostgreSQL, MySQL, SQLite, and MongoDB.

Everything runs on your machine: no cloud account, no telemetry, and your database credentials stay in your project.

## Features

- **Built-in web UI** — dark, data-dense developer interface served by the CLI.
- **Table browser** — inspect columns, types, primary keys, defaults, and foreign keys.
- **Record management** — create, edit, and delete rows/documents through generated forms or raw JSON.
- **Powerful data view** — instant search, typed filters, multi-column sorting, and pagination.
- **Query console** — run SQL statements (or MongoDB JSON commands), view results as a table or JSON, and reuse query history.
- **One config file** — connect to any supported database with a single `studio.config.ts` (or `.js` / `.mjs` / `.cjs` / `.mts`).
- **Adapters** — PostgreSQL, MySQL/MariaDB, SQLite, MongoDB, plus a pluggable adapter registry for custom drivers.
- **Optional drivers** — install only the database driver you actually use.
- **JSON API** — everything the UI does is available under `/api/*`.
- **TypeScript-first** — typed config helper, public types, and programmatic API.

## Requirements

- Node.js 20 or newer.

## Installation

Install as a dev dependency in your project:

```bash
npm install -D any-db-studio
```

Or install globally:

```bash
npm install -g any-db-studio
```

Then install the driver for the database you want to connect to:

```bash
# SQLite
npm install better-sqlite3

# PostgreSQL
npm install pg

# MySQL / MariaDB
npm install mysql2

# MongoDB
npm install mongodb
```

Drivers are optional peer dependencies and are loaded dynamically, so you only need the one(s) matching your config.

## Quick start

Create `studio.config.ts` (or `studio.config.mjs`) in your project root:

```ts
import { defineConfig } from 'any-db-studio';

export default defineConfig({
  adapter: 'sqlite',
  connection: {
    filename: './data/app.db',
  },
  studio: {
    port: 3000,
    host: 'localhost',
  },
});
```

Start the studio:

```bash
npx db-studio
```

Open `http://localhost:3000` in your browser. The CLI serves both the web UI and the JSON API from the same server.

You can also add a script to your `package.json`:

```json
{
  "scripts": {
    "db:studio": "db-studio"
  }
}
```

> **Config export:** the config file must export the configuration with `export default defineConfig({ ... })`. As a convenience, the loader also accepts a top-level `defineConfig({ ... })` call without `export default`, but exporting the default is recommended.

## Configuration

The config file is discovered automatically in the current working directory. Supported filenames:

- `studio.config.ts`
- `studio.config.mts`
- `studio.config.js`
- `studio.config.mjs`
- `studio.config.cjs`

TypeScript config files work in both development and installed-package usage.

### Common options

```ts
import { defineConfig } from 'any-db-studio';

export default defineConfig({
  adapter: 'postgresql', // postgresql | mysql | sqlite | mongodb | custom
  connection: {
    /* adapter-specific options */
  },
  studio: {
    port: 3000,        // default: 3000
    host: 'localhost', // default: localhost
    basePath: '/',     // default: /
  },
});
```

When `basePath` is set (for example `/studio`), both the UI and API are served under that prefix.

### SQLite

```ts
export default defineConfig({
  adapter: 'sqlite',
  connection: {
    filename: './data/app.db',
  },
});
```

### PostgreSQL

Use either a connection string:

```ts
export default defineConfig({
  adapter: 'postgresql',
  connection: {
    connectionString: 'postgres://postgres:password@localhost:5432/mydb',
    schema: 'public',
  },
});
```

or individual fields:

```ts
export default defineConfig({
  adapter: 'postgresql',
  connection: {
    host: 'localhost',
    port: 5432,
    database: 'mydb',
    user: 'postgres',
    password: 'password',
    schema: 'public',
    ssl: false,
    maxConnections: 5,
  },
});
```

### MySQL / MariaDB

```ts
export default defineConfig({
  adapter: 'mysql',
  connection: {
    host: 'localhost',
    port: 3306,
    database: 'mydb',
    user: 'root',
    password: 'password',
    ssl: false,
    maxConnections: 5,
    // MySQL 8's default authentication needs this over plain TCP.
    // Set to false when connecting over TLS.
    allowPublicKeyRetrieval: true,
  },
});
```

### MongoDB

```ts
export default defineConfig({
  adapter: 'mongodb',
  connection: {
    uri: 'mongodb://localhost:27017',
    database: 'mydb',
  },
});
```

Collections behave like tables. Column metadata is inferred from a sample of documents, and `_id` is treated as the primary key.

### Custom adapters

Register an adapter programmatically before starting the server:

```ts
import { adapterRegistry, createApp } from 'any-db-studio';

adapterRegistry.register('custom', MyAdapter);
```

The adapter must implement the exported `DatabaseAdapter` interface.

## Web UI

The built-in interface is included in the npm package and is served automatically by `db-studio`.

- **Overview** — connection summary, adapter capabilities, table/row/column statistics, and quick access to every table.
- **Tables** — browse records with search, typed filters, column sorting, pagination, and an expandable schema strip.
- **Record editor** — create and update records with type-aware form fields, nullable toggles, or a raw JSON editor.
- **Query console** — execute SQL (or MongoDB commands), switch between table and JSON result views, and reload recent queries from history.
- **Responsive layout** — collapsible navigation drawer on smaller screens.

Keyboard shortcuts:

| Shortcut | Action |
| --- | --- |
| `G` then `O` | Go to overview |
| `G` then `Q` | Go to query console |
| `/` | Focus table search |
| `?` | Show keyboard shortcuts |
| `Ctrl`/`⌘` + `Enter` | Run query in the console |
| `Enter` | Open the focused record row |
| `Esc` | Close dialog, menu, or drawer |

## CLI

```bash
db-studio [options]
```

| Option | Description |
| --- | --- |
| `-c, --config <path>` | Path to the config file |
| `-p, --port <port>` | Override the configured port |
| `-H, --host <host>` | Override the configured host |
| `-V, --version` | Print the version |
| `-h, --help` | Print help |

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

For frontend development with hot reload:

```bash
npm run dev -- --port 3000        # terminal 1: API server
npm --prefix ui run dev           # terminal 2: Vite dev server on :5173
```

## Project structure

```
src/
  adapters/          Adapter interface, registry, SQL utilities and drivers
    postgres/
    mysql/
    mongodb/
    sqlite.ts
  cli/               db-studio command
  config/            Config schema and loader
  server/            Hono JSON API and UI serving
  types/             Public configuration types
  index.ts           Package entry point
ui/
  src/               React + Tailwind web interface
scripts/
  build-ui.mjs       Builds the UI and copies it into dist/ui
```

## Roadmap

- [x] Config system and validation
- [x] Adapter interface and registry
- [x] SQLite, PostgreSQL, MySQL, and MongoDB adapters
- [x] CLI and JSON API
- [x] Web UI
- [x] Published on npm
- [ ] Additional database adapters

## License

MIT
