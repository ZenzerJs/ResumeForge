import { createHash } from "node:crypto";
import { buildSandboxWorkerSource } from "@/lib/dsa-runner";

// Static, credential-free document. Neither the submitted code nor the per-run
// handshake token reaches this endpoint; the token lives in the URL fragment.
export const dynamic = "force-static";
const workerSourceLiteral = JSON.stringify(buildSandboxWorkerSource()).replace(/</g, "\\u003c");
const script = `(function () {
  "use strict";
  var WORKER_SOURCE = ${workerSourceLiteral};
  var BOOTSTRAP_TOKEN = window.location.hash.slice(1);
  if (!/^[A-Za-z0-9-]+$/.test(BOOTSTRAP_TOKEN) || window.parent === window) return;
  var started = false;
  var activeWorker = null;
  var activeBlobUrl = null;
  var activePort = null;

  function teardown() {
    if (activeWorker) {
      try { activeWorker.terminate(); } catch (_) {}
      activeWorker = null;
    }
    if (activeBlobUrl) {
      try { URL.revokeObjectURL(activeBlobUrl); } catch (_) {}
      activeBlobUrl = null;
    }
    if (activePort) {
      try { activePort.close(); } catch (_) {}
      activePort = null;
    }
  }

  window.addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    if (started) return;
    var data = event.data;
    if (!data || data.type !== "dsa:execute" || typeof data.runId !== "string") return;
    var port = event.ports && event.ports[0];
    if (!port) return;

    started = true;
    activePort = port;
    var runId = data.runId;
    var payload = data.payload || {};
    var totalCount = Array.isArray(payload.testCases) ? payload.testCases.length : 0;

    port.onmessage = function (portEvent) {
      var msg = portEvent.data;
      if (msg && msg.type === "dsa:abort" && msg.runId === runId) {
        teardown();
      }
    };

    try {
      var blob = new Blob([WORKER_SOURCE], { type: "application/javascript" });
      activeBlobUrl = URL.createObjectURL(blob);
      activeWorker = new Worker(activeBlobUrl);
    } catch (err) {
      try {
        port.postMessage({
          type: "dsa:result",
          runId: runId,
          summary: {
            status: "Runtime Error",
            passedCount: 0,
            totalCount: totalCount,
            totalTimeMs: 0,
            results: [],
            errorMessage: err && err.message ? err.message : "Failed to start sandbox worker.",
          },
        });
      } catch (_) {}
      teardown();
      return;
    }

    activeWorker.onmessage = function (workerEvent) {
      var msg = workerEvent.data;
      if (!msg || msg.runId !== runId || !msg.summary) return;
      try {
        port.postMessage({
          type: "dsa:result",
          runId: runId,
          summary: msg.summary,
        });
      } catch (_) {}
      teardown();
    };

    activeWorker.onerror = function (err) {
      try {
        port.postMessage({
          type: "dsa:result",
          runId: runId,
          summary: {
            status: "Runtime Error",
            passedCount: 0,
            totalCount: totalCount,
            totalTimeMs: 0,
            results: [],
            errorMessage: (err && err.message) || "Worker execution error",
          },
        });
      } catch (_) {}
      teardown();
    };

    activeWorker.postMessage({
      runId: runId,
      sanitizedCode: payload.sanitizedCode,
      entryFunctionName: payload.entryFunctionName,
      parameterNames: payload.parameterNames,
      testCases: payload.testCases,
    });
  });

  window.parent.postMessage({ type: "dsa:ready", bootstrapToken: BOOTSTRAP_TOKEN }, "*");
})();`;
const digest = createHash("sha256").update(script).digest("base64");

export function GET(): Response {
  return new Response(`<!DOCTYPE html><meta charset="utf-8"><title>Practice runner</title><script>${script}</script>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // The header sandbox also applies on direct navigation (not just via the iframe attribute).
      "Content-Security-Policy": [
        "sandbox allow-scripts", "default-src 'none'", `script-src 'sha256-${digest}' 'unsafe-eval'`,
        "worker-src blob:", "connect-src 'none'", "frame-src 'none'", "frame-ancestors 'self'",
        "form-action 'none'", "base-uri 'none'",
      ].join("; "),
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "no-referrer",
    },
  });
}
