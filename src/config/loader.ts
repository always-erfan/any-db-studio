import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import chalk from 'chalk';
import { createJiti } from 'jiti';
import { ZodError } from 'zod';
import { configSchema, type ValidatedConfig } from './schema';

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

export async function loadConfig(configPath?: string): Promise<ValidatedConfig> {
  const resolvedPath = configPath
    ? resolve(process.cwd(), configPath)
    : findConfigFile();

  if (!existsSync(resolvedPath)) {
    throw new Error(`Config file not found: ${resolvedPath}`);
  }

  console.log(chalk.blue(`Loading config from: ${resolvedPath}`));

  try {
    const jiti = createJiti(import.meta.url, {
      interopDefault: true,
      moduleCache: false,
    });

    const loaded = (await jiti.import(resolvedPath, {
      default: true,
    })) as unknown;

    const config = await Promise.resolve(loaded);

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
