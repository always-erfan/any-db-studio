import { AdapterError } from './errors';

export async function loadDriver<T>(packageName: string): Promise<T> {
  try {
    const module = await import(packageName);
    return (module.default ?? module) as T;
  } catch (error) {
    throw new AdapterError(
      `Driver "${packageName}" is not installed. Run: npm install ${packageName}`,
      'DRIVER_NOT_FOUND',
      error
    );
  }
}