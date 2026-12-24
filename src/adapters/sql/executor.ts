export interface SqlExecution {
  rows: Record<string, unknown>[];
  rowCount: number;
  fields?: string[];
  lastInsertId?: unknown;
}
