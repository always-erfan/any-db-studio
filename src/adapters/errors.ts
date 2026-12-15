export class AdapterError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly originalError?: unknown
  ) {
    super(message);
    this.name = 'AdapterError';
  }
}

export class ConnectionError extends AdapterError {
  constructor(message: string, originalError?: unknown) {
    super(message, 'CONNECTION_ERROR', originalError);
    this.name = 'ConnectionError';
  }
}

export class QueryError extends AdapterError {
  constructor(message: string, originalError?: unknown) {
    super(message, 'QUERY_ERROR', originalError);
    this.name = 'QueryError';
  }
}

export class TableNotFoundError extends AdapterError {
  constructor(table: string) {
    super(`Table "${table}" not found`, 'TABLE_NOT_FOUND');
    this.name = 'TableNotFoundError';
  }
}

export class NotFoundError extends AdapterError {
  constructor(table: string, id: unknown) {
    super(
      `Record not found in table "${table}" with id: ${String(id)}`,
      'NOT_FOUND'
    );
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends AdapterError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}

export class AdapterNotFoundError extends AdapterError {
  constructor(adapterName: string) {
    super(
      `Database adapter "${adapterName}" is not registered. Make sure to install the required adapter package.`,
      'ADAPTER_NOT_FOUND'
    );
    this.name = 'AdapterNotFoundError';
  }
}
