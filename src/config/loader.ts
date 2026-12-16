import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import chalk from 'chalk';
import { createJiti } from 'jiti';
import { ZodError } from 'zod';
import {
  clearCapturedConfig,
  configSchema,
  getCapturedConfig,
  type ValidatedConfig,
} from './schema';

export const CONFIG_FILES = [
  'studio.config.ts',
  'studio.config.mts',
  'studio.config.js',
  'studio.config.mjs',
  'studio.config.cjs',
] as const;

function formatConfigError(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join('.') : 'config';
        return `  - ${path}: ${issue.message}`;
      })
      .join('\n');
  }

  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function findConfigFile(): string {
  for (const file of CONFIG_FILES) {
    const fullPath = resolve(process.cwd(), file);
    if (existsSync(fullPath)) {
      return fullPath;
    }
  }

  throw new Error(
    `No config file found in ${process.cwd()}.\nCreate one of: ${CONFIG_FILES.join(
      ', '
    )}`
  );
}

function extractDefault(namespace: unknown): unknown {
  if (
    namespace &&
    typeof namespace === 'object' &&
    'default' in namespace
  ) {
    return (namespace as { default?: unknown }).default;
  }
  return undefined;
}

export async function loadConfig(configPath?: string): Promise<ValidatedConfig> {
  const resolvedPath = configPath
    ? resolve(process.cwd(), configPath)
    : findConfigFile();

  if (!existsSync(resolvedPath)) {
    throw new Error(`Config file not found: ${resolvedPath}`);
  }

  console.log(chalk.blue(`Loading config from: ${resolvedPath}`));

  try {
    clearCapturedConfig();

    const jiti = createJiti(import.meta.url, {
      interopDefault: true,
      moduleCache: false,
    });

    const namespace = (await jiti.import(resolvedPath)) as unknown;
    let config = await Promise.resolve(extractDefault(namespace));

    if (config === undefined) {
      config = await Promise.resolve(getCapturedConfig());
    }

    if (config === undefined) {
      throw new Error(
        'Config file has no exported configuration. Add `export default defineConfig({ ... })` to your config file.'
      );
    }

    const validatedConfig = configSchema.parse(config);

    console.log(chalk.green('✓ Config loaded successfully'));

    return validatedConfig;
  } catch (error) {
    throw new Error(
      `Failed to load config:\n${formatConfigError(error)}`,
      { cause: error }
    );
  }
}
