# Browser script policy

In production, every rendered Next.js page receives a fresh script nonce from
middleware. The same policy is passed to the renderer (to tag its inline
bootstrap) and to the browser. Nonce-bearing HTML must not be shared or
prerendered; if adding a static page, verify its hydration under the real
production server. Static assets use nonce-free response policies.
This follows the [Next.js 15 CSP guide](https://nextjs.org/docs/15/app/guides/content-security-policy).

Application pages still allow same-origin scripts (including Vercel
Analytics), WASM compilation for Typst, self/blob workers, and inline
**styles** for the editor. It does not allow inline event handlers, arbitrary
inline scripts, blob **scripts**, or JavaScript string evaluation on application
pages. Local dev keeps script eval/inline for the development runtime.
Browser connections for Gemini and local providers have not changed. Zod may
probe whether string evaluation is available; the blocked probe is expected
and its interpreter fallback does not need an exception.

Two worker contexts need JavaScript evaluation:

- Typst's pinned WebAssembly bindings call the JavaScript Function constructor
  during initialization. Only the build-owned, named and content-hashed
  `rf-typst-compiler` worker script has a response policy allowing this.
  Its network connections are same-origin only, and it cannot spawn workers.
  The trusted worker has no page DOM and accepts Typst source, not JavaScript,
  but remains same-origin. It is not a vault isolation boundary.
- For coding practice, `/practice/sandbox` serves a fixed document, not a React-rendered page. Its
policy authorizes the exact bootstrap by hash, and the iframe attribute and
response both sandbox it without `allow-same-origin`. Its policy blocks network
connections and frames; code runs in an ephemeral blob worker. Only an
opaque-origin ready message from the expected frame carrying the per-run
fragment token starts execution over a private MessageChannel. The token is
not sent in the HTTP request, and submitted code is not embedded in HTML or URLs.

Smoke-test changes using a **production build**: check fresh nonce-bearing
HTML, signed-out settings and navigation, actual Typst SVG updates after a
source edit, and a normal JavaScript solution in Practice. On Vercel, also
check the same-origin analytics script loads on a preview deployment before
promoting. Never add provider keys to telemetry or CSP violation reports.
A CSP limits which scripts can run; it is not a substitute for sanitization
and cannot protect a browser vault against already-trusted or compromised
same-origin JavaScript.
