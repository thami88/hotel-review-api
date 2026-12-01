"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { ApiError, postJson } from "@/lib/api/browser";
import type { OnboardingResult } from "../types";

const inputClass = "mt-1 block w-full rounded-lg border p-3";

export function HotelOnboardingForm({ hotelId }: { hotelId?: string }) {
  const router = useRouter();

  const [result, setResult] = useState<OnboardingResult | null>(null);
  const [pending, setPending] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState("");
  const [copyMessage, setCopyMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;

    const formData = new FormData(event.currentTarget);

    const body = {
      adminEmail: String(formData.get("adminEmail") ?? "").trim(),
      ...(!hotelId
        ? {
            name: String(formData.get("name") ?? "").trim(),
            slug: String(formData.get("slug") ?? "").trim(),
          }
        : {}),
    };

    const path = hotelId
      ? `/admin/hotels/${encodeURIComponent(hotelId)}/invitations`
      : "/admin/hotels";

    setPending(true);
    setError("");

    try {
      const data = await postJson<OnboardingResult>(path, body);

      setResult(data);
      setRevoked(false);
      setCopyMessage("");

      // Refresh the server-rendered invitation list after creation.
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/login");
        return;
      }

      setError(
        error instanceof ApiError
          ? error.message
          : hotelId
            ? "Could not confirm the invitation. Issuing a new one will replace any outstanding link for this email."
            : "Could not confirm hotel creation. Check the dashboard before trying again.",
      );
    } finally {
      setPending(false);
    }
  }

  async function copyInvitation() {
    if (!result || revoked) return;

    try {
      await navigator.clipboard.writeText(result.invitation.url);
      setCopyMessage("Invitation link copied.");
    } catch {
      setCopyMessage("Select the link below and copy it manually.");
    }
  }

  async function revoke(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!result || pending || revoked) return;

    const formData = new FormData(event.currentTarget);

    setPending(true);
    setError("");

    try {
      await postJson<{ revoked: boolean }>(
        `/admin/hotels/${encodeURIComponent(result.hotel.id)}` +
          `/invitations/${encodeURIComponent(result.invitation.id)}/revoke`,
        {
          reason: String(formData.get("reason") ?? "").trim(),
        },
      );

      setRevoked(true);
      setCopyMessage("");

      // Refresh the server-rendered invitation list after revocation.
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        window.location.replace("/login");
        return;
      }

      setError(
        error instanceof ApiError
          ? error.message
          : "Could not confirm revocation. Check the invitation before sharing it.",
      );
    } finally {
      setPending(false);
    }
  }

  if (result) {
    return (
      <section className="space-y-5 rounded-xl border bg-white p-6">
        <h2 className="text-lg font-semibold">{result.hotel.name}</h2>

        {revoked ? (
          <p role="status">
            Invitation revoked. You can issue a replacement from the hotel
            dashboard.
          </p>
        ) : (
          <>
            <p>
              Invitation created. Copy this link and share it with the intended
              administrator. No email has been sent.
            </p>

            <label className="block text-sm font-medium">
              Invitation link
              <input
                readOnly
                value={result.invitation.url}
                onFocus={(event) => event.currentTarget.select()}
                className={inputClass}
              />
            </label>

            <p className="text-sm text-slate-600">
              Expires: {new Date(result.invitation.expiresAt).toLocaleString()}
            </p>

            <button
              type="button"
              onClick={copyInvitation}
              disabled={pending}
              className="rounded-lg border px-4 py-2 disabled:opacity-50"
            >
              Copy invitation link
            </button>

            {copyMessage && <p role="status">{copyMessage}</p>}

            <p className="text-sm text-slate-600">
              Save or share this link before leaving. If you lose it, issue a
              fresh invitation from the hotel dashboard.
            </p>

            <details className="border-t pt-4">
              <summary className="cursor-pointer">
                Revoke this invitation
              </summary>

              <form onSubmit={revoke} className="mt-4 space-y-3">
                <label className="block text-sm">
                  Reason
                  <input
                    name="reason"
                    required
                    minLength={3}
                    maxLength={1000}
                    disabled={pending}
                    className={inputClass}
                  />
                </label>

                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg border px-4 py-2 disabled:opacity-50"
                >
                  {pending ? "Revoking…" : "Revoke invitation"}
                </button>
              </form>
            </details>
          </>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <Link
          href={`/dashboard/hotels/${result.hotel.id}`}
          className="inline-block underline"
        >
          Open hotel dashboard
        </Link>
      </section>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-5 rounded-xl border bg-white p-6"
    >
      {!hotelId && (
        <>
          <label className="block text-sm font-medium">
            Hotel name
            <input
              name="name"
              required
              maxLength={200}
              disabled={pending}
              className={inputClass}
            />
          </label>

          <label className="block text-sm font-medium">
            Hotel slug
            <input
              name="slug"
              required
              minLength={3}
              maxLength={100}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              placeholder="ocean-view-hotel"
              disabled={pending}
              className={inputClass}
            />
            <span className="mt-1 block font-normal text-slate-600">
              Use lowercase letters, numbers, and single hyphens.
            </span>
          </label>
        </>
      )}

      <label className="block text-sm font-medium">
        Administrator email
        <input
          name="adminEmail"
          type="email"
          required
          maxLength={320}
          disabled={pending}
          className={inputClass}
        />
      </label>

      {hotelId && (
        <p className="text-sm text-slate-600">
          Issuing another invitation to the same email replaces any outstanding
          invitation for this hotel.
        </p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-slate-900 px-4 py-3 text-white disabled:opacity-50"
      >
        {pending
          ? "Creating…"
          : hotelId
            ? "Create administrator invitation"
            : "Create hotel and invitation"}
      </button>
    </form>
  );
}
