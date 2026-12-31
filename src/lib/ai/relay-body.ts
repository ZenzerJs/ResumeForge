// Bound bytes as they arrive, including chunked bodies with no Content-Length.
// Cancel the source on limits, read errors, downstream cancellation or expiry.
export class BodyLimitError extends Error {}
export class BodyTimeoutError extends Error {}

export function boundedStream(
  source: ReadableStream<Uint8Array>, limit: number, timeoutMs: number,
): ReadableStream<Uint8Array> {
  const reader = source.getReader();
  let total = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout>;
  function close() { closed = true; clearTimeout(timer); }
  function cancel() { void reader.cancel().catch(() => {}); }
  return new ReadableStream({
    start(controller) {
      timer = setTimeout(() => {
        close(); cancel(); controller.error(new BodyTimeoutError("Body read timed out."));
      }, timeoutMs);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (closed) return;
        if (done) { close(); controller.close(); return; }
        total += value.byteLength;
        if (total > limit) throw new BodyLimitError("Body exceeds size limit.");
        controller.enqueue(value);
      } catch (e) {
        if (closed) return;
        close(); cancel();
        controller.error(e instanceof BodyLimitError ? e : new Error("Body read failed."));
      }
    },
    cancel() { close(); cancel(); },
  });
}

export async function readLimitedBytes(
  source: ReadableStream<Uint8Array> | null, limit: number, timeoutMs: number,
): Promise<ArrayBuffer> {
  if (!source) return new ArrayBuffer(0);
  return new Response(boundedStream(source, limit, timeoutMs)).arrayBuffer();
}

// The browser relay handles normal JSON data frames and [DONE]. Never relay
// free-form comments, malformed frames or upstream error events as raw text.
export function publicEventStream(source: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  let buffer = "";
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const emit = (record: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    const lines = record.split(/\r?\n/);
    const event = lines.find(l => l.startsWith("event:"))?.slice(6).trim();
    const data = lines.filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n");
    if (!data && event !== "error") return;
    if (data === "[DONE]" && !event) { controller.enqueue(encoder.encode("data: [DONE]\n\n")); return; }
    let payload;
    try { payload = JSON.parse(data); } catch { /* stop rather than forwarding an opaque frame */ }
    if (!payload || event === "error" || payload.error || payload.type === "error" || payload.type === "response.failed" || payload.response?.error) {
      controller.enqueue(encoder.encode('event: error\ndata: {"error":{"code":"PROVIDER_STREAM_ERROR","message":"The provider interrupted the response stream."}}\n\n'));
      controller.terminate();
      return false;
    }
    const name = event && /^[A-Za-z0-9_.-]{1,80}$/.test(event) ? `event: ${event}\n` : "";
    controller.enqueue(encoder.encode(`${name}data: ${JSON.stringify(payload)}\n\n`));
  };
  return source.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      for (;;) {
        const boundary = /\r?\n\r?\n/.exec(buffer);
        if (!boundary) {
          if (buffer.length > 512 * 1024) throw new BodyLimitError("Provider event exceeds size limit.");
          break;
        }
        if (boundary.index > 512 * 1024) throw new BodyLimitError("Provider event exceeds size limit.");
        const record = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        if (emit(record, controller) === false) { buffer = ""; return; }
      }
    },
    flush(controller) {
      buffer += decoder.decode();
      if (buffer) emit(buffer, controller);
    },
  }));
}
