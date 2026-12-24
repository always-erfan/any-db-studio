import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'cli/index': 'src/cli/index.ts',
  },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  bundle: true,
  splitting: true,
  treeshake: true,
  clean: true,
  dts: true,
  sourcemap: true,
  external: [
    'better-sqlite3',
    'pg',
    'mysql2',
    'mongodb',
    'mssql',
    '@libsql/client',
    '@duckdb/node-api',
  ],
});
