import { AdapterError } from './errors';

function isModuleNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ERR_MODULE_NOT_FOUND'
  );
}

export async function loadDriver<T>(packageName: string): Promise<T> {
  try {
    const module = await import(packageName);
    return (module.default ?? module) as T;
  } catch (error) {
    if (isModuleNotFound(error)) {
      throw new AdapterError(
        `Driver "${packageName}" is not installed. Run: npm install ${packageName}`,
        'DRIVER_NOT_FOUND',
        error
      );
    }

    throw new AdapterError(
      `Failed to load driver "${packageName}": ${
        error instanceof Error ? error.message : 'Unknown error'
      }`,
      'DRIVER_LOAD_ERROR',
      error
    );
  }
}
