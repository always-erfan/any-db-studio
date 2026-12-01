import type { AdapterConstructor, DatabaseAdapter } from './types';
import type { DBStudioConfig } from '../types/index';
import { AdapterNotFoundError } from './errors';

class AdapterRegistry {
  private adapters = new Map<string, AdapterConstructor>();

  register(name: string, adapter: AdapterConstructor): void {
    this.adapters.set(name, adapter);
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