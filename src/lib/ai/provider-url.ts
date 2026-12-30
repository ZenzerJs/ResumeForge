/** Reject secrets/routing parameters in endpoint URLs; credentials belong in headers. */
export function isCredentialFreeBaseUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    const secure = url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
    return secure && !url.username && !url.password
      && !raw.includes("?") && !raw.includes("#");
  } catch {
    return false;
  }
}
