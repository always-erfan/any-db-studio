import { defineConfig } from 'any-db-studio';

/**
 * Copy this file to `studio.config.ts` and adjust the values.
 *
 * Supported adapters:
 *   - sqlite
 *   - postgresql
 *   - mysql
 *   - mongodb
 */
export default defineConfig({
  adapter: 'sqlite',
  connection: {
    filename: './data/app.db',
  },
  studio: {
    port: 3000,
    host: 'localhost',
    basePath: '/',
  },
});

/*
PostgreSQL example:

export default defineConfig({
  adapter: 'postgresql',
  connection: {
    host: 'localhost',
    port: 5432,
    database: 'mydb',
    user: 'postgres',
    password: 'password',
    schema: 'public',
  },
  studio: { port: 3000, host: 'localhost' },
});
*/

/*
MySQL example:

export default defineConfig({
  adapter: 'mysql',
  connection: {
    host: 'localhost',
    port: 3306,
    database: 'mydb',
    user: 'root',
    password: 'password',
  },
  studio: { port: 3000, host: 'localhost' },
});
*/

/*
MongoDB example:

export default defineConfig({
  adapter: 'mongodb',
  connection: {
    uri: 'mongodb://localhost:27017',
    database: 'mydb',
  },
  studio: { port: 3000, host: 'localhost' },
});
*/
