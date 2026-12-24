#!/usr/bin/env node

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import chalk from 'chalk';
import { serve } from '@hono/node-server';
import { loadConfig } from '../config/loader';
import { adapterRegistry } from '../adapters';
import { createApp } from '../server';
import type { DatabaseAdapter } from '../adapters/types';
import type { ValidatedConfig } from '../config/schema';
import { buildStudioUrl } from './url';

interface CliOptions {
  config?: string;
  port?: string;
  host?: string;
}

function getVersion(): string {
  const candidates = ['../package.json', '../../package.json'];

  for (const candidate of candidates) {
    try {
      const path = new URL(candidate, import.meta.url);
      if (!existsSync(path)) continue;

      const packageJson = JSON.parse(readFileSync(path, 'utf8')) as {
        name?: string;
        version?: string;
      };

      if (packageJson.name === 'any-db-studio' && packageJson.version) {
        return packageJson.version;
      }
    } catch {
      // Try the next candidate.
    }
  }

  return '0.0.0';
}

function parsePort(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;

  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: "${value}"`);
  }

  return port;
}

function findUiDir(): string | undefined {
  const candidates = [
    fileURLToPath(new URL('../ui', import.meta.url)),
    fileURLToPath(new URL('../../ui/dist', import.meta.url)),
  ];

  return candidates.find((directory) =>
    existsSync(resolve(directory, 'index.html'))
  );
}

function printBanner(
  config: ValidatedConfig,
  url: string,
  uiAvailable: boolean
): void {
  console.log('');
  console.log(chalk.bold.cyan('  any-db-studio'));
  console.log(chalk.gray('  ─────────────────────────────────────'));
  console.log(`  ${chalk.gray('Adapter:')} ${chalk.white(config.adapter)}`);
  console.log(`  ${chalk.gray('URL:')}     ${chalk.underline.blue(url)}`);
  console.log(
    `  ${chalk.gray('UI:')}      ${
      uiAvailable ? chalk.green('available') : chalk.yellow('not built (API only)')
    }`
  );
  console.log(chalk.gray('  ─────────────────────────────────────'));
  console.log(chalk.gray('  Press Ctrl+C to stop'));
  console.log('');
}

async function run(options: CliOptions): Promise<void> {
  const config = await loadConfig(options.config);

  const port = parsePort(options.port) ?? config.studio?.port ?? 3000;
  const host = options.host ?? config.studio?.host ?? 'localhost';
  const basePath = config.studio?.basePath ?? '/';

  const adapter: DatabaseAdapter = adapterRegistry.create(config);

  await adapter.connect();

  const uiDir = findUiDir();
  const app = createApp({
    adapter,
    config,
    version: getVersion(),
    uiDir,
    basePath,
  });

  const server = serve(
    {
      fetch: app.fetch,
      port,
      hostname: host,
    },
    (info) => {
      const displayHost =
        info.address === '::' || info.address === '0.0.0.0'
          ? host
          : info.address;
      printBanner(
        config,
        buildStudioUrl(displayHost, info.port, basePath),
        Boolean(uiDir)
      );
    }
  );

  let shuttingDown = false;

  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(chalk.yellow(`\nReceived ${signal}. Shutting down...`));

    server.close();
    adapter
      .disconnect()
      .catch((error: unknown) => {
        console.error(chalk.red('Failed to disconnect cleanly:'), error);
      })
      .finally(() => {
        process.exit(0);
      });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  server.on('error', (error) => {
    console.error(chalk.red('Server error:'), error);
    shutdown('server error');
  });
}

const program = new Command();

program
  .name('db-studio')
  .description('Universal database management studio for SQL and NoSQL databases')
  .version(getVersion())
  .option('-c, --config <path>', 'path to the studio config file')
  .option('-p, --port <port>', 'port to run the studio server on')
  .option('-H, --host <host>', 'host to bind the studio server to')
  .action(async (options: CliOptions) => {
    await run(options);
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(chalk.red(`\n✖ ${message}\n`));
  process.exitCode = 1;
});
