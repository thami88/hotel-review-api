"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

type ViewState = "loading" | "ready" | "done" | "unavailable";

export function GuestReviewForm() {
  const [state, setState] = useState<ViewState>("loading");
  const [hotelName, setHotelName] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submissionKey = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const value = new URLSearchParams(window.location.hash.slice(1)).get(
      "token",
    );

    async function loadInvitation() {
      if (!value || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
        setState("unavailable");
        return;
      }

      setToken(value);

      try {
        const response = await fetch("/api/backend/guest/invitations/resolve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ token: value }),
          cache: "no-store",
        });

        if (cancelled) return;

        if (!response.ok) {
          setState("unavailable");
          setError(
            response.status === 410
              ? "This review link has expired or is unavailable."
              : "We couldn't check this link. Please reload and try again.",
          );
          return;
        }

        const result = await response.json();

        if (cancelled) return;

        if (result.state === "USED") {
          setState("done");
          return;
        }

        setHotelName(result.hotelName);
        setState("ready");
      } catch {
        if (!cancelled) {
          setError("Unable to connect. Please reload and try again.");
          setState("unavailable");
        }
      }
    }

    void loadInvitation();

    return () => {
      cancelled = true;
    };
  }, []);

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;

    setPending(true);
    setError("");

    submissionKey.current ??= crypto.randomUUID();

    const formData = new FormData(event.currentTarget);

    const payload = {
      token,
      submissionKey: submissionKey.current,
      displayName: String(formData.get("displayName") ?? "").trim(),
      rating: Number(formData.get("rating")),
      comment: String(formData.get("comment") ?? "").trim(),
    };

    try {
      const response = await fetch("/api/backend/guest/reviews", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (response.ok) {
        setState("done");
        return;
      }

      if (response.status === 409) {
        setError(
          "This invitation already has a review. Reload to check its status.",
        );
      } else if (response.status === 410) {
        setError("This invitation is no longer available.");
      } else if (response.status === 429) {
        setError("Please wait a moment before trying again.");
      } else if (response.status === 400) {
        setError("Check your name, rating, and comment.");
      } else {
        setError("Could not submit your review. Please try again.");
      }
    } catch {
      setError(
        "The connection was interrupted. You can safely try submitting again.",
      );
    } finally {
      setPending(false);
    }
  }

  if (state === "loading") {
    return <p role="status">Checking your review invitation…</p>;
  }

  if (state === "done") {
    return (
      <div>
        <h1 className="text-2xl font-semibold">Thank you</h1>
        <p className="mt-3 text-slate-600">
          A review has been received for this invitation.
        </p>
      </div>
    );
  }

  if (state === "unavailable") {
    return (
      <div>
        <h1 className="text-2xl font-semibold">Review link unavailable</h1>

        <p className="mt-3 text-slate-600">
          {error || "Please ask the hotel for a valid review invitation."}
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg border px-4 py-2"
        >
          Reload
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submitReview} className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">How was your stay?</h1>
        <p className="mt-2 text-slate-600">{hotelName}</p>
      </div>

      <div>
        <label htmlFor="displayName" className="block text-sm font-medium">
          Display name
        </label>

        <input
          id="displayName"
          name="displayName"
          required
          maxLength={100}
          disabled={pending}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </div>

      <div>
        <label htmlFor="rating" className="block text-sm font-medium">
          Star rating
        </label>

        <select
          id="rating"
          name="rating"
          required
          defaultValue=""
          disabled={pending}
          className="mt-2 w-full rounded-lg border p-3"
        >
          <option value="" disabled>
            Select your rating
          </option>

          {[1, 2, 3, 4, 5].map((rating) => (
            <option key={rating} value={rating}>
              {rating} {rating === 1 ? "star" : "stars"}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="comment" className="block text-sm font-medium">
          Your review
        </label>

        <textarea
          id="comment"
          name="comment"
          required
          maxLength={5000}
          rows={5}
          disabled={pending}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </div>

      <p className="text-sm text-slate-600">
        Your display name, rating, and comment may appear on the hotel’s
        website. Avoid including private information.
      </p>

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
        {pending ? "Submitting…" : "Submit review"}
      </button>
    </form>
  );
}
