export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: { field?: string; reason?: string; by?: string; at?: string } | null) {
    super(message);
  }
}

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-nd-csrf': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Confira a internet e tente de novo.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('nd:unauthorized'));
    throw new ApiError(res.status, json.error ?? 'Algo deu errado. Tente de novo.', json.details);
  }
  return json as T;
}
