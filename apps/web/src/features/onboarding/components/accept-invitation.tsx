"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { ApiError, postJson } from "@/lib/api/browser";
import {
  invitationLoginPath,
  invitationTokenFromHash,
} from "@/lib/invitation-links";
import type { ResolvedAdminInvitation } from "../types";

const inputClass = "mt-1 block w-full rounded-lg border p-3";

export function AcceptInvitation() {
  const [token, setToken] = useState("");
  const [invitation, setInvitation] = useState<ResolvedAdminInvitation | null>(
    null,
  );

  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);

  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const value = invitationTokenFromHash(window.location.hash);

        if (!value) {
          throw new Error("Invalid invitation link");
        }

        const result = await postJson<ResolvedAdminInvitation>(
          "/admin-invitations/resolve",
          { token: value },
          "omit",
        );

        if (!cancelled) {
          setToken(value);
          setInvitation(result);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof ApiError
              ? error.message
              : "We couldn't open this invitation. Check the link or try again.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    function reloadForChangedLink() {
      window.location.reload();
    }

    void load();

    window.addEventListener("hashchange", reloadForChangedLink);

    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", reloadForChangedLink);
    };
  }, []);

  function handleActionError(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      window.location.replace(invitationLoginPath(token));
      return;
    }

    const mustRecheck =
      !(error instanceof ApiError) ||
      error.status >= 500 ||
      error.status === 409 ||
      error.status === 410;

    setNeedsReload(mustRecheck);

    setActionError(
      error instanceof ApiError
        ? error.message
        : "We couldn't confirm the result. Reload the invitation before retrying.",
    );
  }

  async function acceptNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      pending ||
      needsReload ||
      invitation?.state !== "READY" ||
      invitation.existingAccount
    ) {
      return;
    }

    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    const confirmation = String(formData.get("confirmation") ?? "");

    if (password !== confirmation) {
      setActionError("The passwords do not match.");
      return;
    }

    setPending(true);
    setActionError("");

    try {
      await postJson<{ accepted: boolean }>(
        "/admin-invitations/accept-new",
        {
          token,
          name: String(formData.get("name") ?? "").trim(),
          password,
        },
        "omit",
      );

      setCreatedAccount(true);
      setInvitation({ state: "ACCEPTED" });
    } catch (error) {
      handleActionError(error);
    } finally {
      setPending(false);
    }
  }

  async function acceptExisting() {
    if (
      pending ||
      needsReload ||
      invitation?.state !== "READY" ||
      !invitation.existingAccount
    ) {
      return;
    }

    setPending(true);
    setActionError("");

    try {
      await postJson<{ accepted: boolean }>(
        "/admin-invitations/accept-existing",
        { token },
      );

      window.location.replace("/dashboard");
    } catch (error) {
      handleActionError(error);
    } finally {
      setPending(false);
    }
  }

  if (loading) {
    return <p role="status">Checking your invitation…</p>;
  }

  if (!invitation) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Invitation unavailable</h1>

        <p role="alert">{loadError}</p>

        <p className="text-sm text-slate-600">
          If the link has expired or been revoked, ask the platform
          administrator for a new invitation.
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-lg border px-4 py-2"
        >
          Try again
        </button>
      </div>
    );
  }

  if (invitation.state === "ACCEPTED") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">
          {createdAccount ? "Your account is ready" : "Invitation accepted"}
        </h1>

        <p>
          {createdAccount
            ? "Sign in with your invited email address and the password you just chose."
            : "This invitation has already been accepted."}
        </p>

        <Link
          href="/login"
          className="inline-block rounded-lg bg-slate-900 px-4 py-3 text-white"
        >
          Sign in
        </Link>

        {!createdAccount && (
          <Link href="/dashboard" className="ml-4 underline">
            Open dashboard
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Join {invitation.hotelName}</h1>

        <p className="mt-3 text-slate-600">
          You have been invited to manage this hotel.
        </p>

        <p className="mt-2 font-medium">{invitation.email}</p>
      </div>

      {invitation.existingAccount ? (
        <div className="space-y-4">
          <p>
            You already have an account. Sign in using the email above, then
            accept this invitation.
          </p>

          <Link
            href={invitationLoginPath(token)}
            prefetch={false}
            className="inline-block underline"
          >
            Sign in with the invited account
          </Link>

          <button
            type="button"
            onClick={acceptExisting}
            disabled={pending || needsReload}
            className="block rounded-lg bg-slate-900 px-4 py-3 text-white disabled:opacity-50"
          >
            {pending ? "Accepting…" : "Accept administrator access"}
          </button>
        </div>
      ) : (
        <form onSubmit={acceptNew} className="space-y-4">
          <label className="block text-sm font-medium">
            Your name
            <input
              name="name"
              autoComplete="name"
              required
              maxLength={150}
              disabled={pending || needsReload}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            Password
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={pending || needsReload}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            Confirm password
            <input
              name="confirmation"
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              disabled={pending || needsReload}
              className={inputClass}
            />
          </label>

          <p className="text-sm text-slate-600">
            Use a password between 12 and 128 characters.
          </p>

          <button
            type="submit"
            disabled={pending || needsReload}
            className="rounded-lg bg-slate-900 px-4 py-3 text-white disabled:opacity-50"
          >
            {pending ? "Creating account…" : "Create account and accept"}
          </button>
        </form>
      )}

      {actionError && (
        <div role="alert" className="space-y-3 text-sm text-red-700">
          <p>{actionError}</p>

          {needsReload && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="underline"
            >
              Reload invitation status
            </button>
          )}
        </div>
      )}
    </div>
  );
}
