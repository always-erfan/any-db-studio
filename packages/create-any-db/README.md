# create-any-db

Interactive setup wizard for [`any-db-studio`](https://www.npmjs.com/package/any-db-studio).

## Usage

```bash
npx create-any-db@latest
```

The wizard asks for a project directory (press Enter to use the current directory) and a database type. It then:

- creates `studio.config.ts`
- creates a minimal `package.json` with a `db:studio` script if one does not exist
- installs `any-db-studio` as a dev dependency
- installs the database driver for your selection (for example `mssql` for SQL Server)

Supported databases: PostgreSQL (`pg`), MySQL/MariaDB (`mysql2`), SQLite (`better-sqlite3`), SQL Server (`mssql`), libSQL/Turso (`@libsql/client`), DuckDB (`@duckdb/node-api`), and MongoDB (`mongodb`).

## Non-interactive usage

```bash
npx create-any-db@latest ./my-app --adapter sqlserver
```

### Options

| Option | Description |
| --- | --- |
| `-a, --adapter <type>` | Database adapter: `postgresql`, `mysql`, `sqlite`, `sqlserver`, `libsql`, `duckdb`, `mongodb` |
| `-p, --package-manager <name>` | Package manager: `npm`, `pnpm`, `yarn`, `bun` |
| `--no-install` | Create the config and `package.json` without installing packages |
| `-f, --force` | Overwrite an existing `studio.config.ts` |
| `-h, --help` | Show help |
| `-v, --version` | Show version |

After setup, update the connection details in `studio.config.ts` and start the studio:

```bash
npx db-studio
```
