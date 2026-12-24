import { basename } from 'node:path';
import type {
  DBStudioConfig,
  DuckDBConnectionConfig,
  LibSQLConnectionConfig,
  MongoDBConnectionConfig,
  MySQLConnectionConfig,
  PostgresConnectionConfig,
  SQLServerConnectionConfig,
  SQLiteConnectionConfig,
} from '../types';

type AppConfig = Pick<DBStudioConfig, 'adapter' | 'studio'> | DBStudioConfig;

export function describeConnection(
  config: AppConfig | undefined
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
    case 'sqlserver': {
      const sqlserver = connection as SQLServerConnectionConfig;
      return {
        host: sqlserver.host,
        port: sqlserver.port ?? 1433,
        database: sqlserver.database,
        schema: sqlserver.schema ?? 'dbo',
      };
    }
    case 'libsql': {
      const libsql = connection as LibSQLConnectionConfig;
      const url = libsql.url;

      if (url === ':memory:' || url === 'file::memory:') {
        return { database: ':memory:' };
      }

      if (url.startsWith('file:')) {
        const filePath = url.slice('file:'.length);
        if (filePath === ':memory:') return { database: ':memory:' };
        return { database: filePath, file: basename(filePath) };
      }

      try {
        const parsed = new URL(url);
        const database = parsed.pathname.replace(/^\//, '');
        return {
          host: parsed.hostname,
          ...(parsed.port ? { port: parsed.port } : {}),
          ...(database ? { database } : {}),
        };
      } catch {
        return { database: url };
      }
    }
    case 'duckdb': {
      const duckdb = connection as DuckDBConnectionConfig;
      const path = duckdb.path ?? ':memory:';
      const schema = duckdb.schema ?? 'main';
      return path === ':memory:'
        ? { schema, database: ':memory:' }
        : { schema, database: path, file: basename(path) };
    }
    default:
      return undefined;
  }
}
