export type Project = {
  bridge?: boolean;
  id: string;
  name: string;
  created_at: number;
};
export type ProjectPage = { projects: Project[]; next: string | null };
export type Operation = {
  id: string;
  status: string;
  kind?: string;
  created_at: number;
  request_id: string;
};
export type CreatedProject = { project: Project; operation: Operation };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function request<T>(
  path: string,
  { retryRead, ...options }: RequestInit & { retryRead?: boolean } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("x-hanoryx-request", "1");
  if (options.body !== undefined && !headers.has("content-type"))
    headers.set("content-type", "application/json");
  const readOnly = retryRead || !options.method || options.method === "GET";
  let response: Response | undefined;
  for (let attempt = 0; attempt < (readOnly ? 3 : 1); attempt++) {
    if (attempt) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 400));
      if (options.signal?.aborted) break;
    }
    response = await fetch(`/api/v1${path}`, { ...options, headers }).catch(
      () => undefined,
    );
    if (
      options.signal?.aborted ||
      (response && response.status !== 502 && response.status !== 504)
    )
      break;
  }
  if (!response) throw new Error("Could not reach the Hanoryx API. Try again.");
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(
      data?.error?.message ?? "Request failed. Try again.",
      response.status,
    );
  }
  if (response.status !== 204) {
    if (!response.headers.get("content-type")?.includes("application/json"))
      throw new Error("The Hanoryx API returned an unexpected response.");
    return response.json();
  }
  return undefined as T;
}
