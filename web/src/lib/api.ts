export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function csrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)cp_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]!) : '';
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json', ...(options.headers ?? {}) };
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers['x-csrf-token'] = csrfToken();

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'Network unavailable. Check your connection and try again.');
  }

  const text = await response.text();
  const data = text ? safeJson(text) : null;
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    if (data && typeof data === 'object' && 'error' in data) {
      const raw = (data as { error: unknown }).error;
      if (typeof raw === 'string' && raw) message = raw;
    }
    const code = data && typeof data === 'object' && 'code' in data ? String((data as { code: unknown }).code) : undefined;
    throw new ApiError(response.status, message, code, data);
  }
  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body }),
  postForm: <T>(path: string, form: FormData) => request<T>(path, { method: 'POST', body: form }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export async function uploadGame(
  path: string,
  fields: Record<string, string | undefined>,
  files: {
    package?: File | null;
    cover?: File | null;
    banner?: File | null;
    screenshots?: File[];
    source?: File | null;
    controller?: File | null;
  },
): Promise<unknown> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== '') form.append(key, value);
  }
  if (files.package) form.append('package', files.package);
  if (files.cover) form.append('cover', files.cover);
  if (files.banner) form.append('banner', files.banner);
  if (files.source) form.append('source', files.source);
  if (files.controller) form.append('controller', files.controller);
  for (const shot of files.screenshots ?? []) form.append('screenshots', shot);
  return api.postForm(path, form);
}
