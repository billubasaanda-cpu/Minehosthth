import {
  DirectGitHubError,
  directGitHubApiFetch,
  isStandaloneApkMode,
} from './directGitHubClient';

export class HttpApiError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown },
): Promise<T> {
  if (isStandaloneApkMode()) {
    try {
      return await directGitHubApiFetch<T>(path, options);
    } catch (err) {
      if (err instanceof DirectGitHubError) {
        throw new HttpApiError(err.message, err.status);
      }
      throw new HttpApiError(err instanceof Error ? err.message : 'GitHub request failed.', 500);
    }
  }

  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    credentials: 'include',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = (isJson ? await res.json().catch(() => null) : null) as Record<string, unknown> | null;

  if (!res.ok) {
    const msg =
      data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    throw new HttpApiError(msg, res.status);
  }
  if (!data || typeof data !== 'object') {
    throw new HttpApiError('Server returned an unexpected response. Please try again.', res.status || 500);
  }
  return data as T;
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
