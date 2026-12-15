import type { DBStudioConfig } from '../types';
import { AdapterNotFoundError } from './errors';
import type { AdapterConstructor, DatabaseAdapter } from './types';

class AdapterRegistry {
  private adapters = new Map<string, AdapterConstructor>();

  register<T>(name: string, adapter: AdapterConstructor<T>): void {
    this.adapters.set(name, adapter as AdapterConstructor);
  }

  unregister(name: string): void {
    this.adapters.delete(name);
  }

  has(name: string): boolean {
    return this.adapters.has(name);
  }

  list(): string[] {
    return Array.from(this.adapters.keys());
  }

  create(config: DBStudioConfig): DatabaseAdapter {
    const Adapter = this.adapters.get(config.adapter);
    if (!Adapter) {
      throw new AdapterNotFoundError(config.adapter);
    }
    return new Adapter(config.connection);
  }
}

export const adapterRegistry = new AdapterRegistry();
