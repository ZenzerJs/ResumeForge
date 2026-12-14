import { describe, it, expect, vi, beforeEach } from "vitest";
import { chatOpenAI } from "@/lib/ai/providers/openai";
import { chatAnthropic } from "@/lib/ai/providers/anthropic";
import { chatGemini } from "@/lib/ai/providers/gemini";
import {
  buildQualitativeReviewUserPrompt,
  MAX_QUALITATIVE_RAW_DESCRIPTION_CHARS,
  MAX_QUALITATIVE_TYPST_CHARS,
} from "@/lib/ai/qualitative-prompt";
import {
  clearAiResponseCacheForTests,
  hashAiCacheKey,
  shareAiResponse,
} from "@/lib/ai/share-ai-response";
import { executeChatToolRoundStructured } from "@/lib/ai/chat-loop";

function sseResponse(events: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of events) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("Audit items 8 & 22: true provider SSE streaming & AI pipeline optimizations", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearAiResponseCacheForTests();
  });

  it("streams OpenAI SSE text deltas live and accumulates tool calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"world"}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"tc_1","function":{"name":"get_ats_score","arguments":"{\\"role"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"Profile\\":\\"Backend\\"}"}}]}}]}\n\n',
        "data: [DONE]\n\n",
      ])
    );

    const deltas: string[] = [];
    const res = await chatOpenAI(
      { provider: "openai", apiKey: "sk-test" },
      [{ role: "user", content: "Hi" }],
      [],
      (d) => deltas.push(d)
    );

    const reqBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(reqBody.stream).toBe(true);
    expect(deltas).toEqual(["Hello ", "world"]);
    expect(res.content).toBe("Hello world");
    expect(res.toolCalls).toEqual([
      { id: "tc_1", name: "get_ats_score", arguments: '{"roleProfile":"Backend"}' },
    ]);
  });

  it("streams Anthropic SSE text deltas with ephemeral prompt caching and tool_use", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      sseResponse([
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Anthropic "}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"live"}}\n\n',
        'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"get_job","input":{}}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"jobId\\":\\"j1\\"}"}}\n\n',
      ])
    );

    const deltas: string[] = [];
    const res = await chatAnthropic(
      { provider: "anthropic", apiKey: "sk-ant-test" },
      [
        { role: "system", content: "System instructions" },
        { role: "user", content: "Hi" },
      ],
      [],
      (d) => deltas.push(d)
    );

    const reqBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(reqBody.stream).toBe(true);
    expect(reqBody.system).toEqual([
      {
        type: "text",
        text: "System instructions",
        cache_control: { type: "ephemeral" },
      },
    ]);
    expect(deltas).toEqual(["Anthropic ", "live"]);
    expect(res.content).toBe("Anthropic live");
    expect(res.toolCalls).toEqual([
      { id: "toolu_1", name: "get_job", arguments: '{"jobId":"j1"}' },
    ]);
  });

  it("streams Gemini SSE via streamGenerateContent?alt=sse and skips thought parts", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      sseResponse([
        'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"hidden"},{"text":"Gem "}]}}]}\n\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"stream"}]}}]}\n\n',
      ])
    );

    const deltas: string[] = [];
    const res = await chatGemini(
      { provider: "gemini", apiKey: "AIzaSyTestKey", model: "gemini-2.5-flash" },
      [{ role: "user", content: "Hi" }],
      [],
      (d) => deltas.push(d)
    );

    expect(String(fetchSpy.mock.calls[0][0])).toContain(":streamGenerateContent?alt=sse");
    expect(deltas).toEqual(["Gem ", "stream"]);
    expect(res.content).toBe("Gem stream");
  });

  it("caps qualitative review rawDescription (16k) and typstContent (24k)", () => {
    const prompt = buildQualitativeReviewUserPrompt({
      providerConfig: { provider: "openai", apiKey: "sk-test" },
      typstContent: "A".repeat(MAX_QUALITATIVE_TYPST_CHARS + 5000),
      rawDescription: "B".repeat(MAX_QUALITATIVE_RAW_DESCRIPTION_CHARS + 5000),
      jobRequirements: {
        requiredSkills: ["TypeScript"],
        preferredSkills: [],
        domainTerms: [],
      },
      deterministicResult: {
        overallScore: 80,
        baseHealth: { score: 25, maxScore: 30, percentage: 83, findings: [] },
        requiredMatch: { score: 30, maxScore: 40, percentage: 75, findings: [] },
        preferredMatch: { score: 10, maxScore: 15, percentage: 67, findings: [] },
        roleEvidence: { score: 15, maxScore: 15, percentage: 100, findings: [] },
        skillEvaluations: [],
        gaps: [],
        selectedProfile: "Backend",
      },
    });

    expect(prompt).toContain("...[truncated]");
    expect(prompt).not.toContain("A".repeat(MAX_QUALITATIVE_TYPST_CHARS + 10));
    expect(prompt).not.toContain("B".repeat(MAX_QUALITATIVE_RAW_DESCRIPTION_CHARS + 10));
  });

  it("deduplicates concurrent calls and caches read-only AI responses with LRU TTL", async () => {
    let calls = 0;
    const key = hashAiCacheKey(["qualitative-review", "user-1", "openai", "gpt-4.1-mini", "doc"]);

    const [a, b] = await Promise.all([
      shareAiResponse(
        key,
        async () => {
          calls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return { success: true, rawJson: '{"ok":true}' };
        },
        { ttlMs: 5 * 60 * 1000, shouldCache: (v) => v.success }
      ),
      shareAiResponse(
        key,
        async () => {
          calls += 1;
          return { success: true, rawJson: '{"ok":false}' };
        },
        { ttlMs: 5 * 60 * 1000, shouldCache: (v) => v.success }
      ),
    ]);

    expect(calls).toBe(1);
    expect(a).toEqual(b);

    const c = await shareAiResponse(
      key,
      async () => {
        calls += 1;
        return { success: true, rawJson: '{"ok":false}' };
      },
      { ttlMs: 5 * 60 * 1000, shouldCache: (v) => v.success }
    );
    expect(calls).toBe(1);
    expect(c).toEqual(a);
  });

  it("executes multiple chat tool calls in parallel and preserves result order", async () => {
    const emitted: Array<{ type: string; id?: string; name?: string }> = [];
    const results = await executeChatToolRoundStructured({
      toolCalls: [
        { id: "t1", name: "get_ats_score", arguments: JSON.stringify({ typstContent: "= Jane", roleProfile: "Backend" }) },
        { id: "t2", name: "inspect_layout_budget", arguments: JSON.stringify({ typstSource: "= Jane\n- item" }) },
      ],
      emit: (c) => emitted.push(c as { type: string; id?: string; name?: string }),
    });

    expect(results.map((r) => r.toolCallId)).toEqual(["t1", "t2"]);
    expect(emitted[0]).toMatchObject({ type: "tool_start", id: "t1" });
    expect(emitted[1]).toMatchObject({ type: "tool_start", id: "t2" });
  });
});
