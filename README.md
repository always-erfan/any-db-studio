# any-db-studio

A local web-based database studio for SQL and NoSQL databases. Connect with one config file and get a fast developer UI to browse tables, edit records, filter and search data, and run raw queries with schema-aware SQL autocomplete.

Everything runs on your machine: no cloud account, no telemetry, and your database credentials stay in your project.

Supported adapters: PostgreSQL, MySQL/MariaDB, SQLite, SQL Server, libSQL/Turso, DuckDB, MongoDB, and custom adapters.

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

Then install the driver for the database you want to use:

```bash
npm install better-sqlite3     # SQLite
npm install pg                 # PostgreSQL
npm install mysql2             # MySQL / MariaDB
npm install mssql              # SQL Server
npm install @libsql/client     # libSQL / Turso
npm install @duckdb/node-api   # DuckDB
npm install mongodb            # MongoDB
```

Drivers are optional peer dependencies and are loaded dynamically, so you only need the one(s) matching your config.

## Quick start

Create a config and install the matching database driver with the setup wizard:

```bash
npx create-any-db@latest
```

The wizard asks for a project directory (press Enter to use the current directory) and a database adapter. It creates `studio.config.ts` and installs `any-db-studio` plus the selected driver (for example `mssql` for SQL Server).

For non-interactive usage:

```bash
npx create-any-db@latest ./my-app --adapter sqlserver
```

Available options: `--adapter <type>`, `--package-manager <npm|pnpm|yarn|bun>`, `--no-install`, and `--force`.

Or set up manually by creating `studio.config.ts` (or `studio.config.mjs`) in your project root:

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
  adapter: 'postgresql', // postgresql | mysql | sqlite | sqlserver | libsql | duckdb | mongodb | custom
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

### SQL Server

```ts
export default defineConfig({
  adapter: 'sqlserver',
  connection: {
    host: 'localhost',
    port: 1433,
    database: 'mydb',
    user: 'sa',
    password: 'YourStrong@Passw0rd',
    schema: 'dbo',
    encrypt: true,
    // Set to true for local servers using a self-signed certificate.
    trustServerCertificate: false,
    maxConnections: 5,
  },
});
```

Queries use T-SQL (`SELECT TOP 50 ...`, `OFFSET ... FETCH`) and generated statements use `OUTPUT INSERTED.*` to return changed rows.

### libSQL / Turso

```ts
export default defineConfig({
  adapter: 'libsql',
  connection: {
    url: 'file:./data/app.db', // or 'libsql://<database>.turso.io'
    // authToken: '...', // required for remote Turso databases
  },
});
```

Plain file paths are treated as local `file:` URLs, and `:memory:` is supported. libSQL databases share the SQLite introspection and CRUD behavior.

### DuckDB

```ts
export default defineConfig({
  adapter: 'duckdb',
  connection: {
    path: './data/analytics.duckdb', // default: ':memory:'
    schema: 'main',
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

For custom adapters, see [CONTRIBUTING.md](./CONTRIBUTING.md#custom-adapters).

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

## Contributing

Development setup, architecture, Web UI details, the full HTTP API reference, programmatic usage, and contribution guidelines are documented in [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT
