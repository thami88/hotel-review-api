"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { ApiError, postJson } from "@/lib/api/browser";

type Props = {
  path: string;
  buttonLabel: string;
  values?: Record<string, string | number>;
};

export function ReasonActionForm({ path, buttonLabel, values = {} }: Props) {
  const router = useRouter();
  const reasonId = useId();

  const [pending, setPending] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending || locked) return;

    const formData = new FormData(event.currentTarget);
    const reason = String(formData.get("reason") ?? "").trim();

    if (reason.length < 3 || reason.length > 1000) {
      setError("Enter a reason between 3 and 1,000 characters.");
      return;
    }

    setPending(true);
    setError(null);
    setSuccess(null);

    try {
      await postJson<unknown>(path, {
        ...values,
        reason,
      });

      // Prevent another submission using the old membership version.
      setLocked(true);
      setSuccess("Change saved. Refreshing the list…");
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setLocked(true);
        window.location.replace("/login");
        return;
      }

      const mustReload =
        !(cause instanceof ApiError) ||
        cause.status >= 500 ||
        [403, 404, 409, 410].includes(cause.status);

      setLocked(mustReload);

      setError(
        cause instanceof ApiError
          ? cause.message
          : "We could not confirm whether the change completed. " +
              "Reload the current status before trying again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <fieldset disabled={pending || locked} className="space-y-3">
        <div className="space-y-1">
          <label htmlFor={reasonId} className="block font-medium">
            Reason
          </label>

          <textarea
            id={reasonId}
            name="reason"
            required
            minLength={3}
            maxLength={1000}
            rows={2}
            className="w-full rounded border p-2 disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : buttonLabel}
        </button>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      {success && (
        <p role="status" className="text-sm text-green-700">
          {success}
        </p>
      )}

      {locked && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="text-sm underline"
        >
          Reload current status
        </button>
      )}
    </form>
  );
}
