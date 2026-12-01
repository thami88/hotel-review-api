"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import { authClient } from "@/lib/auth-client";
import { invitationTokenFromHash } from "@/lib/invitation-links";

export function LoginForm() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;

    setError("");
    setPending(true);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    try {
      const result = await authClient.signIn.email({
        email,
        password,
      });

      if (result.error) {
        setError(
          result.error.status === 429
            ? "Too many attempts. Please wait and try again."
            : "Unable to sign in. Check your details and try again.",
        );
        return;
      }

      // Start a fresh server-rendered page with the new cookie.
      // window.location.replace("/dashboard");
      const invitationToken = invitationTokenFromHash(
        window.location.hash,
        "invite",
      );

      window.location.replace(
        invitationToken
          ? `/join#token=${encodeURIComponent(invitationToken)}`
          : "/dashboard",
      );
    } catch {
      setError("Unable to reach the server. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label htmlFor="email" className="block text-sm font-medium">
          Email
        </label>

        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          disabled={pending}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-medium">
          Password
        </label>

        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          disabled={pending}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-slate-900 p-3 text-white disabled:opacity-50"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
