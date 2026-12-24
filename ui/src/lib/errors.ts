export function getErrorMessage(reason: unknown, fallback: string): string {
  if (reason instanceof Error) return reason.message;
  return fallback;
}
