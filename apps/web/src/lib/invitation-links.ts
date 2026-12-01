export function invitationTokenFromHash(
  hash: string,
  key: "token" | "invite" = "token",
): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, "")).get(key);

  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

export function invitationLoginPath(token: string): string {
  return `/login#invite=${encodeURIComponent(token)}`;
}
