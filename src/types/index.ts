export type DatabaseAdapterType = 
  | 'postgresql' 
  | 'mysql' 
  | 'sqlite' 
  | 'mongodb'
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
}

export interface SQLiteConnectionConfig {
  filename: string;
}

export interface MongoDBConnectionConfig {
  uri: string;
  database: string;
}

export type ConnectionConfig = 
  | PostgresConnectionConfig
  | MySQLConnectionConfig
  | SQLiteConnectionConfig
  | MongoDBConnectionConfig;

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