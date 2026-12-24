import { readFileSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';
import { parseArgs } from 'node:util';
import {
  cancel,
  intro,
  isCancel,
  log,
  outro,
  select,
  text,
} from '@clack/prompts';
import {
  DATABASE_CHOICES,
  formatInstallCommands,
  isAdapterId,
  isPackageManager,
  scaffoldProject,
  type AdapterId,
  type PackageManager,
} from './scaffold';

export interface ParsedCliOptions {
  directory?: string;
  adapter?: AdapterId;
  install: boolean;
  force: boolean;
  packageManager?: PackageManager;
  help: boolean;
  version: boolean;
}

function getVersion(): string {
  try {
    const packageJson = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as { version?: string };
    return packageJson.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function formatDisplayPath(
  filePath: string,
  cwd = process.cwd()
): string {
  const relativePath = relative(cwd, filePath);
  if (
    !relativePath ||
    relativePath.startsWith('..') ||
    isAbsolute(relativePath)
  ) {
    return filePath;
  }
  return relativePath;
}

export function parseCliArgs(argv: string[]): ParsedCliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      adapter: { type: 'string', short: 'a' },
      'package-manager': { type: 'string', short: 'p' },
      'no-install': { type: 'boolean' },
      force: { type: 'boolean', short: 'f', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });

  if (positionals.length > 1) {
    throw new Error(
      `Expected at most one target directory, received ${positionals.length}.`
    );
  }

  const adapterValue = values.adapter;
  if (
    adapterValue !== undefined &&
    (typeof adapterValue !== 'string' || !isAdapterId(adapterValue))
  ) {
    throw new Error(
      `Invalid adapter: ${String(adapterValue)}. Choose one of: ${DATABASE_CHOICES.map(
        (choice) => choice.value
      ).join(', ')}`
    );
  }

  const packageManagerValue = values['package-manager'];
  if (
    packageManagerValue !== undefined &&
    (typeof packageManagerValue !== 'string' ||
      !isPackageManager(packageManagerValue))
  ) {
    throw new Error(
      `Invalid package manager: ${String(
        packageManagerValue
      )}. Choose one of: npm, pnpm, yarn, bun`
    );
  }

  const directory = positionals[0];

  return {
    ...(directory ? { directory } : {}),
    ...(adapterValue ? { adapter: adapterValue as AdapterId } : {}),
    install: values['no-install'] !== true,
    force: values.force === true,
    ...(packageManagerValue
      ? { packageManager: packageManagerValue as PackageManager }
      : {}),
    help: values.help === true,
    version: values.version === true,
  };
}

function printHelp(): void {
  console.log(`create-any-db ${getVersion()}

Create an any-db-studio config and install the right database driver.

Usage:
  create-any-db [directory] [options]

Options:
  -a, --adapter <type>          Database: postgresql, mysql, sqlite, sqlserver, libsql, duckdb, mongodb
  -p, --package-manager <name>  Package manager: npm, pnpm, yarn, bun
      --no-install              Skip installing packages
  -f, --force                   Overwrite an existing studio.config.ts
  -h, --help                    Show this help
  -v, --version                 Show version

Interactive prompts are shown when the directory or adapter is omitted.
Press Enter at the directory prompt to use the current directory.`);
}

function canPrompt(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

async function promptDirectory(): Promise<string | null> {
  const answer = await text({
    message: 'Where should the studio config be created?',
    placeholder: '.',
    defaultValue: '.',
  });

  if (isCancel(answer)) {
    cancel('Setup cancelled.');
    return null;
  }

  return answer.trim() || '.';
}

async function promptAdapter(): Promise<AdapterId | null> {
  const answer = await select({
    message: 'Select your database',
    options: DATABASE_CHOICES.map((choice) => ({
      value: choice.value,
      label: choice.label,
      hint: choice.driver,
    })),
    initialValue: 'sqlite',
    maxItems: 8,
  });

  if (isCancel(answer)) {
    cancel('Setup cancelled.');
    return null;
  }

  return answer as AdapterId;
}

export async function runCli(
  argv: string[] = process.argv.slice(2)
): Promise<void> {
  let options: ParsedCliOptions;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  if (options.help) {
    printHelp();
    return;
  }

  if (options.version) {
    console.log(getVersion());
    return;
  }

  intro('create-any-db');

  let directory = options.directory;
  let adapter = options.adapter;
  const interactive = canPrompt();

  try {
    if (!directory) {
      if (!interactive) {
        throw new Error(
          'Missing target directory. Provide a directory or run in an interactive terminal.'
        );
      }
      const answer = await promptDirectory();
      if (answer === null) return;
      directory = answer;
    }

    if (!adapter) {
      if (!interactive) {
        throw new Error(
          'Missing database adapter. Provide --adapter <type> or run in an interactive terminal.'
        );
      }
      const answer = await promptAdapter();
      if (answer === null) return;
      adapter = answer;
    }

    const result = scaffoldProject({
      directory,
      adapter,
      install: options.install,
      force: options.force,
      packageManager: options.packageManager,
      logger: {
        info: (message) => log.info(message),
        warn: (message) => log.warn(message),
        success: (message) => log.success(message),
      },
    });

    if (!result.installed) {
      log.info(
        `Skipped installing packages. Run manually:\n  ${formatInstallCommands(
          result.commands
        ).replaceAll(' && ', '\n  ')}`
      );
    }

    const displayConfig = formatDisplayPath(result.configPath);
    log.info(
      `Update the connection details in ${displayConfig}, then run: npx db-studio`
    );
    outro('Setup complete');
  } catch (error) {
    log.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
