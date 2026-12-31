// Keep the asset fallback usable for WASM workers without authorizing inline page scripts.
export function appContentPolicy(development: boolean, nonce?: string): string {
  const scriptSources = [
    "'self'",
    "'wasm-unsafe-eval'",
    ...(development ? ["'unsafe-eval'", "'unsafe-inline'"] : nonce ? [`'nonce-${nonce}'`] : []),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' blob: https://generativelanguage.googleapis.com http://localhost:* http://127.0.0.1:*",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
