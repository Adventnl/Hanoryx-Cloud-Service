export type Project = { id: string; name: string; created_at: number };
export type ProjectPage = { projects: Project[]; next: string | null };
export type Operation = { id: string; status: "completed" };
export type CreatedProject = { project: Project; operation: Operation };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("x-hanoryx-request", "1");
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const response = await fetch(`/api/v1${path}`, { ...options, headers });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error?.message ?? "Request failed. Try again.", response.status);
  }
  if (response.status !== 204) return response.json();
  return undefined as T;
}
