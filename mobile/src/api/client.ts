export type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
};

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data: unknown = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }

  fieldErrors(): Record<string, string> {
    if (!this.data || typeof this.data !== 'object') return {};
    return Object.fromEntries(Object.entries(this.data)
      .filter(([field, messages]) => field !== 'detail' && field !== 'non_field_errors' && Array.isArray(messages))
      .map(([field, messages]) => [field, (messages as string[]).join(' ')]));
  }
}

function summarize(data: unknown, status: number) {
  if (data && typeof data === 'object') {
    if ('detail' in data && typeof data.detail === 'string') return data.detail;
    if ('non_field_errors' in data && Array.isArray(data.non_field_errors)) return data.non_field_errors.join(' ');
    if (Object.keys(data).length) return 'Please fix the highlighted fields.';
  }
  return `Request failed (HTTP ${status}).`;
}

export function createApiClient(baseUrl: string, fetcher: typeof fetch = fetch) {
  return async function request<T>(path: string, { method = 'GET', body, token, signal }: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Token ${token}`;
    let response: Response;
    try {
      response = await fetcher(`${baseUrl.replace(/\/+$/, '')}${path}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw new ApiError('Cannot reach the server. Is the Django backend running?', 0);
    }
    if (response.status === 204) return null as T;
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(summarize(data, response.status), response.status, data);
    return data as T;
  };
}

export const apiRequest = createApiClient(process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000/api');
