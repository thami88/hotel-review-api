import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import type { CurrentUser } from "@/lib/api-types";

export async function apiGet<T>(path: string): Promise<T> {
  const backendOrigin = process.env.BACKEND_ORIGIN;

  if (!backendOrigin) {
    throw new Error("BACKEND_ORIGIN is required");
  }

  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Expected a relative API path");
  }

  const cookieStore = await cookies();

  const response = await fetch(`${backendOrigin}/v1${path}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Cookie: cookieStore.toString(),
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });

  if (response.status === 401) {
    redirect("/login");
  }

  if ([400, 403, 404].includes(response.status)) {
    notFound();
  }

  if (!response.ok) {
    throw new Error("Unable to load dashboard data");
  }

  return response.json() as Promise<T>;
}

export const requireUser = cache(() => apiGet<CurrentUser>("/me"));
