import type {
  FilterCondition,
  RawQueryResult,
  RecordPage,
  SortCondition,
  StudioInfo,
  TableInfo,
} from './types';

function readBasePath(): string {
  const base = document.querySelector('base')?.getAttribute('href');
  if (!base) return '';
  return base.endsWith('/') ? base.slice(0, -1) : base;
}

export const API_BASE = `${readBasePath()}/api`;

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly issues?: { path: string; message: string }[];

  constructor(
    message: string,
    code: string,
    status: number,
    issues?: { path: string; message: string }[]
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

interface ErrorPayload {
  error?: {
    code?: string;
    message?: string;
    issues?: { path: string; message: string }[];
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(
      'Could not reach the studio server. Is it still running?',
      'NETWORK_ERROR',
      0
    );
  }

  const text = await response.text();
  let payload: unknown = undefined;

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = undefined;
    }
  }

  if (!response.ok) {
    const error = (payload as ErrorPayload | undefined)?.error;
    throw new ApiError(
      error?.message ?? `Request failed with status ${response.status}`,
      error?.code ?? 'REQUEST_FAILED',
      response.status,
      error?.issues
    );
  }

  return payload as T;
}

export interface RecordQuery {
  limit?: number;
  offset?: number;
  sort?: SortCondition[];
  filter?: FilterCondition[];
  search?: string;
  searchFields?: string[];
}

function tablePath(table: string): string {
  return `/tables/${encodeURIComponent(table)}`;
}

export function encodeRecordId(id: unknown): string {
  const serialized =
    typeof id === 'object' && id !== null ? JSON.stringify(id) : String(id);
  return encodeURIComponent(serialized);
}

export const api = {
  info(): Promise<StudioInfo> {
    return request<StudioInfo>('/info');
  },

  tables(): Promise<{ data: TableInfo[] }> {
    return request<{ data: TableInfo[] }>('/tables');
  },

  table(name: string): Promise<{ data: TableInfo }> {
    return request<{ data: TableInfo }>(tablePath(name));
  },

  records(
    name: string,
    query: RecordQuery = {}
  ): Promise<RecordPage> {
    const params = new URLSearchParams();

    if (query.limit !== undefined) params.set('limit', String(query.limit));
    if (query.offset !== undefined) params.set('offset', String(query.offset));
    if (query.sort?.length) params.set('sort', JSON.stringify(query.sort));
    if (query.filter?.length) {
      params.set('filter', JSON.stringify(query.filter));
    }
    if (query.search) params.set('search', query.search);
    if (query.searchFields?.length) {
      params.set('searchFields', JSON.stringify(query.searchFields));
    }

    const search = params.toString();
    return request<RecordPage>(
      `${tablePath(name)}/records${search ? `?${search}` : ''}`
    );
  },

  createRecord(
    table: string,
    data: Record<string, unknown>
  ): Promise<{ data: Record<string, unknown> }> {
    return request<{ data: Record<string, unknown> }>(
      `${tablePath(table)}/records`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  updateRecord(
    table: string,
    id: unknown,
    data: Record<string, unknown>
  ): Promise<{ data: Record<string, unknown> }> {
    return request<{ data: Record<string, unknown> }>(
      `${tablePath(table)}/records/${encodeRecordId(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
  },

  deleteRecord(
    table: string,
    id: unknown
  ): Promise<{ data: { deleted: boolean } }> {
    return request<{ data: { deleted: boolean } }>(
      `${tablePath(table)}/records/${encodeRecordId(id)}`,
      { method: 'DELETE' }
    );
  },

  rawQuery(query: string): Promise<RawQueryResult> {
    return request<RawQueryResult>('/query', {
      method: 'POST',
      body: JSON.stringify({ query }),
    });
  },
};
