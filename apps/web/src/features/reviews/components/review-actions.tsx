"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";

import type { ReviewItem } from "../types";

const actionLabels = {
  HIDE: "Hide review",
  UNHIDE: "Publish review",
  DELETE: "Delete review",
  RESTORE: "Restore as hidden",
} as const;

type Action = keyof typeof actionLabels;

export function ReviewActions({
  hotelId,
  review,
}: {
  hotelId: string;
  review: ReviewItem;
}) {
  const router = useRouter();

  const [pending, setPending] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  const actions: Action[] = review.deletedAt
    ? ["RESTORE"]
    : review.visibility === "PUBLISHED"
      ? ["HIDE", "DELETE"]
      : ["UNHIDE", "DELETE"];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending || completed) return;

    setPending(true);
    setError("");

    const formData = new FormData(event.currentTarget);

    try {
      const response = await fetch(
        `/api/backend/hotels/${encodeURIComponent(hotelId)}` +
          `/reviews/${encodeURIComponent(review.id)}/moderation`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: formData.get("action"),
            expectedVersion: review.version,
            reason: String(formData.get("reason") ?? "").trim(),
          }),
        },
      );

      if (response.status === 401) {
        window.location.replace("/login");
        return;
      }

      if (!response.ok) {
        if (response.status === 409) {
          setError(
            "This review changed. Reload the latest version before continuing.",
          );
        } else if (response.status === 403) {
          setError("You no longer have permission to make this change.");
        } else if (response.status === 400) {
          setError(
            "Choose an action and provide a reason of 3–1,000 characters.",
          );
        } else {
          setError(
            "We couldn't confirm the change. Reload before trying again.",
          );
        }
        return;
      }

      setCompleted(true);
      router.refresh();
    } catch {
      setError(
        "The connection was interrupted. Reload to check whether the change succeeded.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="mt-4 border-t pt-4">
      <summary className="cursor-pointer font-medium">Moderate review</summary>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-sm">
          Action
          <select
            name="action"
            defaultValue={actions[0]}
            disabled={pending || completed}
            className="mt-1 block w-full rounded-lg border p-2"
          >
            {actions.map((action) => (
              <option key={action} value={action}>
                {actionLabels[action]}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          Reason
          <textarea
            name="reason"
            required
            minLength={3}
            maxLength={1000}
            rows={2}
            disabled={pending || completed}
            className="mt-1 block w-full rounded-lg border p-2"
          />
        </label>

        <p className="text-sm text-slate-600">
          Deleted reviews remain available for restoration. Restored reviews
          must be published separately.
        </p>

        {error && (
          <div role="alert" className="text-sm text-red-700">
            <p>{error}</p>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 underline"
            >
              Reload latest version
            </button>
          </div>
        )}

        <button
          type="submit"
          disabled={pending || completed}
          className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {pending || completed ? "Updating…" : "Apply change"}
        </button>
      </form>
    </details>
  );
}
