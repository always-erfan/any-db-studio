export type DatabaseAdapterType =
  | 'postgresql'
  | 'mysql'
  | 'sqlite'
  | 'mongodb'
  | 'sqlserver'
  | 'libsql'
  | 'duckdb'
  | 'custom';

export interface PostgresSSLConfig {
  rejectUnauthorized?: boolean;
  ca?: string;
  cert?: string;
  key?: string;
}

export interface PostgresConnectionConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  schema?: string;
  ssl?: boolean | PostgresSSLConfig;
  maxConnections?: number;
}

export interface MySQLConnectionConfig {
  host: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
  maxConnections?: number;
  allowPublicKeyRetrieval?: boolean;
}

export interface SQLiteConnectionConfig {
  filename: string;
}

export interface MongoDBConnectionConfig {
  uri: string;
  database: string;
}

export interface SQLServerConnectionConfig {
  host: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  schema?: string;
  encrypt?: boolean;
  trustServerCertificate?: boolean;
  instanceName?: string;
  maxConnections?: number;
}

export interface LibSQLConnectionConfig {
  url: string;
  authToken?: string;
}

export interface DuckDBConnectionConfig {
  path?: string;
  schema?: string;
}

/**
 * Arbitrary connection options for adapters registered at runtime.
 */
export type CustomConnectionConfig = Record<string, unknown>;

export type ConnectionConfig =
  | PostgresConnectionConfig
  | MySQLConnectionConfig
  | SQLiteConnectionConfig
  | MongoDBConnectionConfig
  | SQLServerConnectionConfig
  | LibSQLConnectionConfig
  | DuckDBConnectionConfig
  | CustomConnectionConfig;

export interface StudioConfig {
  port?: number;
  host?: string;
  basePath?: string;
}

export interface DBStudioConfig {
  adapter: DatabaseAdapterType;
  connection: ConnectionConfig;
  studio?: StudioConfig;
}
