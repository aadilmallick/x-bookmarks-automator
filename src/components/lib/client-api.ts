/**
 * Thin fetch wrapper for the MarkVault API.
 *
 * Centralises three things every call needs: same-origin credentials, a 401
 * redirect to /login, and parsing the `{ error }` envelope the routes return.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

/**
 * A hard navigation is intentional here: it discards in-memory client state
 * (including any half-filled forms) that a soft router push would keep.
 */
function redirectToLogin(): void {
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = "/login";
}

export async function apiFetch<T>(input: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;

  const response = await fetch(input, {
    credentials: "same-origin",
    cache: "no-store",
    ...rest,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 401) {
    redirectToLogin();
    throw new ApiError("Your session expired. Please sign in again.", 401);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" && payload !== null && "error" in payload
        ? String((payload as { error: unknown }).error)
        : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

/** Read a streamed text response chunk-by-chunk into `onChunk`. */
export async function streamText(
  input: string,
  body: unknown,
  onChunk: (text: string) => void,
): Promise<string> {
  const response = await fetch(input, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (response.status === 401) {
    redirectToLogin();
    throw new ApiError("Your session expired. Please sign in again.", 401);
  }
  if (!response.ok) {
    const text = await response.text();
    let message = `Request failed (${response.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed.error) message = parsed.error;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(message, response.status);
  }
  if (!response.body) throw new ApiError("The server returned an empty stream.", 500);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let full = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    full += chunk;
    onChunk(chunk);
  }
  full += decoder.decode();
  return full;
}

/** Human-readable message for any thrown value. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
