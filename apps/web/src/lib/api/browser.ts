"use client";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function responseMessage(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object" || !("message" in payload)) {
    return undefined;
  }

  const message = payload.message;

  if (typeof message === "string") {
    return message;
  }

  if (Array.isArray(message)) {
    return message
      .filter((item): item is string => typeof item === "string")
      .join(" ");
  }

  return undefined;
}

export async function postJson<T>(
  path: string,
  body: unknown,
  credentials: RequestCredentials = "include",
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Expected a relative API path");
  }

  const response = await fetch(`/api/backend${path}`, {
    method: "POST",
    credentials,
    cache: "no-store",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      response.status === 429
        ? "Too many attempts. Please wait before trying again."
        : response.status >= 500
          ? "The request could not be confirmed. Check the latest state before retrying."
          : (responseMessage(payload) ?? "Unable to complete the request.");

    throw new ApiError(response.status, message);
  }

  if (payload === null) {
    throw new Error("The server returned an unexpected response");
  }

  return payload as T;
}
