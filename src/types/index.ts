export type DatabaseAdapterType = 
  | 'postgresql' 
  | 'mysql' 
  | 'sqlite' 
  | 'mongodb'
  | 'custom';

export interface PostgresConnectionConfig {
  host: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  ssl?: boolean;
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