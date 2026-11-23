export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ZodIssueLike {
  path: (string | number)[];
  message: string;
}

const BASE_URL = '/api';

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: isFormData ? init?.headers : { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });

  if (!res.ok) {
    let message = `Erro ${res.status}`;
    try {
      const body = await res.json();
      if (Array.isArray(body.issues) && body.issues.length > 0) {
        message = (body.issues as ZodIssueLike[])
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ');
      } else {
        message = body.message ?? body.error ?? message;
      }
    } catch {
      // resposta sem corpo JSON (ex.: 404 de rota inexistente)
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}
