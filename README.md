
# any-db-studio

A universal database management studio for SQL and NoSQL databases. Manage multiple database systems through a single web-based interface.

## Features

- Support for multiple database systems, including PostgreSQL, MySQL, SQLite, and MongoDB.
- Modern web-based user interface.
- Browse, inspect, and edit database records.
- Execute raw SQL queries.
- Lightweight and fast.
- Extensible architecture with a plugin-based adapter system.

## Installation

Install the package as a development dependency:

```bash
npm install -D any-db-studio
```

## Quick Start

### 1. Create a configuration file

Create a `studio.config.ts` file in your project root:

```typescript
import { defineConfig } from 'any-db-studio';

export default defineConfig({
  adapter: 'postgresql',
  connection: {
    host: 'localhost',
    port: 5432,
    database: 'mydb',
    user: 'postgres',
    password: 'password',
  },
});
```

### 2. Start the studio

Run the following command:

```bash
npx db-studio
```

### 3. Open the dashboard

Once the server is running, open the following URL in your browser:

[http://localhost:3000](http://localhost:3000)

## Configuration

For a complete list of available configuration options, see [`studio.config.example.ts`](./studio.config.example.ts).

## Example Configuration

Below is an example of a complete configuration file:

```typescript
import { defineConfig } from './src/config/schema.js';

export default defineConfig({
  adapter: 'postgresql',

  connection: {
    host: 'localhost',
    port: 5432,
    database: 'mydb',
    user: 'postgres',
    password: 'password',
  },

  studio: {
    port: 3000,
    host: 'localhost',
  },
});
```

## License

This project is licensed under the [MIT License](./LICENSE).
