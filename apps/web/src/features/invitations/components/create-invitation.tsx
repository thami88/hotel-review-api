"use client";

import Image from "next/image";
import { useState } from "react";

interface Invitation {
  id: string;
  reviewUrl: string;
  qrDataUrl: string;
  expiresAt: string;
}

export function CreateInvitation({ hotelId }: { hotelId: string }) {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function createInvitation() {
    if (pending) return;

    setPending(true);
    setError("");

    try {
      const response = await fetch(
        `/api/backend/hotels/${encodeURIComponent(hotelId)}/review-invitations`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
        },
      );

      if (response.status === 401) {
        window.location.replace("/login");
        return;
      }

      if (!response.ok) {
        setError(
          response.status === 403
            ? "You cannot create invitations for this hotel."
            : "Could not create the invitation. Please try again.",
        );
        return;
      }

      setInvitation(await response.json());
    } catch {
      setError("Unable to reach the server.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-xl border bg-white p-6">
      <h2 className="text-lg font-semibold">Checkout review invitation</h2>

      <p className="mt-2 text-sm text-slate-600">
        Create one invitation for the departing guest.
      </p>

      <button
        type="button"
        onClick={createInvitation}
        disabled={pending}
        className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {pending ? "Creating…" : "Create checkout QR"}
      </button>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {invitation && (
        <div className="mt-6 space-y-4">
          <Image
            src={invitation.qrDataUrl}
            alt="Scan to leave a hotel review"
            width={320}
            height={320}
            unoptimized
            className="max-w-full"
          />

          <p className="text-sm text-slate-600">
            Expires: {new Date(invitation.expiresAt).toLocaleString()}
          </p>

          <div className="flex flex-wrap gap-4">
            <a
              href={invitation.qrDataUrl}
              download={`review-invitation-${invitation.id}.png`}
              className="underline"
            >
              Download QR
            </a>

            <a
              href={invitation.reviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Open review form
            </a>
          </div>

          <p className="text-sm text-slate-600">
            Save this QR before leaving the page. Creating another QR creates a
            separate invitation.
          </p>
        </div>
      )}
    </section>
  );
}
