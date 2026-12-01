import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import chalk from 'chalk';
import { configSchema, ValidatedConfig } from './schema';
import { resolve } from 'node:path';

const CONFIG_FILES = [
  'studio.config.ts',
  'studio.config.js',
  'studio.config.mjs',
];

export async function loadConfig(configPath?: string): Promise<ValidatedConfig> {
  let resolvedPath: string | undefined;

  if (configPath) {
    resolvedPath = resolve(process.cwd(), configPath);
    if (!existsSync(resolvedPath)) {
      throw new Error(`Config file not found: ${resolvedPath}`);
    }
  } else {
    for (const file of CONFIG_FILES) {
      const fullPath = resolve(process.cwd(), file);
      if (existsSync(fullPath)) {
        resolvedPath = fullPath;
        break;
      }
    }
  }

  if (!resolvedPath) {
    throw new Error(
      `No config file found. Create one of: ${CONFIG_FILES.join(', ')}`
    );
  }

  console.log(chalk.blue(`Loading config from: ${resolvedPath}`));

  try {
    const fileUrl = pathToFileURL(resolvedPath).href;
    const module = await import(fileUrl);
    const config = module.default || module;

    const validatedConfig = configSchema.parse(config);
    
    console.log(chalk.green('✓ Config loaded successfully'));
    
    return validatedConfig;
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to load config: ${error.message}`);
    }
    throw error;
  }
}