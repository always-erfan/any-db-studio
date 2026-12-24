import { basename } from 'node:path';
import type {
  DBStudioConfig,
  MongoDBConnectionConfig,
  MySQLConnectionConfig,
  PostgresConnectionConfig,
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
    default:
      return undefined;
  }
}
