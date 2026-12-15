# any-db-studio

A universal database management studio for SQL and NoSQL databases. Point it at a database with a single config file and browse tables, inspect columns, and manage records through a local HTTP API (and, once the UI lands, a web dashboard).

> **Status:** the CLI, configuration system, adapters, and JSON API are implemented and tested. The frontend is the next milestone and is not built yet.

## Features

- One config file for any supported database.
- PostgreSQL, MySQL, SQLite, and MongoDB adapters.
- Browse tables/collections and inspect their columns, primary keys, and foreign keys.
- Read, create, update, and delete records/documents.
- Pagination, sorting, filtering, and full-text-style search.
- Raw query execution (SQL for relational databases, JSON commands for MongoDB).
- Pluggable adapter registry for custom database drivers.
- TypeScript config files loaded out of the box.
- Optional drivers: install only the ones you use.

## Requirements

- Node.js 20 or newer.

## Installation

```bash
npm install -D any-db-studio
```

Install the driver for the database you want to inspect:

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

## Quick start

Create `studio.config.ts` in your project root:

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

The server starts on `http://localhost:3000`. Until the UI is built, `/` returns API metadata and `/api/*` exposes the JSON API.

You can also add it to your `package.json`:

```json
{
  "scripts": {
    "db:studio": "db-studio"
  }
}
```

## Configuration

The config file is discovered automatically from the current working directory. Supported filenames:

- `studio.config.ts`
- `studio.config.mts`
- `studio.config.js`
- `studio.config.mjs`
- `studio.config.cjs`

TypeScript configs are supported in both development and installed-package usage.

### Common options

```ts
export default {
  adapter: 'postgresql', // postgresql | mysql | sqlite | mongodb | custom
  connection: {
    /* adapter-specific options */
  },
  studio: {
    port: 3000,       // default: 3000
    host: 'localhost', // default: localhost
    basePath: '/',    // default: /
  },
};
```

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
    // MySQL 8's default auth needs this over plain TCP.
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

MongoDB collections behave like tables. Their columns are inferred from a sample of documents, and `_id` is treated as the primary key.

### Custom adapters

Register an adapter programmatically before creating the server:

```ts
import { adapterRegistry, createApp } from 'any-db-studio';

adapterRegistry.register('custom', MyAdapter);
```

The adapter must implement the exported `DatabaseAdapter` interface.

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

All endpoints return JSON. Errors use the shape `{ "error": { "code": "...", "message": "..." } }`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server and connection health |
| `GET` | `/api/info` | Studio version, adapter, capabilities |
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

const app = createApp({ adapter, version: '0.1.0' });
serve({ fetch: app.fetch, port: 3000, hostname: 'localhost' });
```

## Development

```bash
npm install
npm run dev        # run the CLI with tsx watch
npm run typecheck
npm run lint
npm test
npm run build      # builds dist/index.js and dist/cli/index.js
```

Create a `studio.config.ts` in the repository root before running `npm run dev`.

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
  server/            Hono JSON API
  types/             Public configuration types
  index.ts           Package entry point
```

## Roadmap

- [x] Config system and validation
- [x] Adapter interface and registry
- [x] SQLite, PostgreSQL, MySQL, and MongoDB adapters
- [x] CLI and JSON API
- [ ] Web UI
- [ ] Publishing workflow and release automation

## License

MIT
