import { requireUserId } from "@/lib/security/auth-request";
import { maskReviewText, reviewDestination } from "@/lib/ai/request-preview";
import { readReviewBody, reviewResponse } from "@/lib/ai/review-response";
import { ChatRequestSchema, type ChatStreamChunk } from "@/lib/ai/chat-types";
import { buildChatSystemPrompt, buildChatContextPreamble } from "@/lib/ai/chat-prompt";
import { sendChatCompletion } from "@/lib/ai/gateway";
import { CHAT_TOOL_SCHEMAS } from "@/lib/ai/tools/definitions";
import {
  MAX_CHAT_TOOL_ROUNDS,
  encodeSseChunk,
  executeChatToolRoundStructured,
} from "@/lib/ai/chat-loop";
import type { ProviderChatMessage } from "@/lib/ai/providers/custom";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 120;

function emitTextChunks(text: string, emit: (chunk: ChatStreamChunk) => void) {
  if (!text) return;
  const size = 48;
  for (let i = 0; i < text.length; i += size) {
    emit({ type: "text", content: text.slice(i, i + size) });
  }
}

/**
 * POST /api/ai/chat
 *
 * Multi-turn career assistant chat with read-only tool calling.
 * Streams SSE chunks: text | tool_start | tool_result | done | error.
 */
export async function POST(request: Request) {
  const auth = await requireUserId(request);
  if (auth instanceof Response) return auth;
  const userId = auth;

  const encoder = new TextEncoder();

  const body = readReviewBody(await request.json().catch(() => null));
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    if (body && typeof body === "object" && "review" in body) return Response.json({ success: false }, { status: 400 });
    return new Response(encodeSseChunk({ type: "error", message: "Invalid chat request." }),
      { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
  }
  const { messages, providerConfig, context, continuation } = parsed.data;
  const reviewed = body && typeof body === "object" && "review" in body;
  let authorizedActiveJobId: string | undefined;
  let activeJobTitle: string | undefined;
  let activeJobCompany: string | undefined;
  if (context?.activeJobId) {
    try {
      const job = await prisma.job.findFirst({
        where: {
          id: context.activeJobId,
          OR: [
            { userId },
            { userId: null, applications: { some: { userId } } },
          ],
        },
        select: { id: true, roleTitle: true, company: true },
      });
      if (job) {
        authorizedActiveJobId = job.id;
        activeJobTitle = job.roleTitle || undefined;
        activeJobCompany = job.company || undefined;
      }
    } catch {
      // Job lookup is optional context.
    }
  }


  const preamble = buildChatContextPreamble({
    typstSourceLength: context?.typstSource?.length,
    activeJobTitle,
    activeJobCompany,
  });

  const conversation: ProviderChatMessage[] = [];
  const history = messages
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-20);
  const firstUserIndex = history.findIndex((m) => m.role === "user");
  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    conversation.push({
      role: m.role === "assistant" ? "assistant" : "user",
      content: i === firstUserIndex && preamble ? `${preamble}${m.content}` : m.content,
    });
  }

  if (reviewed) {
    const removeContact = !(body.review && typeof body.review === "object" &&
      "removeContact" in body.review && body.review.removeContact === false);
    try {
      providerConfig.baseUrl = reviewDestination(providerConfig).baseUrl;
    } catch {
      return Response.json({ success: false }, { status: 400 });
    }
    conversation.push(...(continuation ?? []));
    const sections = conversation.map((message, index) => {
      message.content = maskReviewText(message.content, providerConfig, removeContact);
      const title = index >= history.length && message.role === "user" ? "Lookup results" :
        message.role === "assistant" ? "Assistant" : "Your message";
      return { title: `${index + 1}. ${title}`, value: message.content };
    });
    const response = reviewResponse(body, sections, userId, providerConfig);
    if (response) return response;
  }
  conversation.unshift({ role: "system", content: buildChatSystemPrompt() });

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (chunk: ChatStreamChunk) => {
        controller.enqueue(encoder.encode(encodeSseChunk(chunk)));
      };

      try {
        let ranAnyTool = false;
        for (let round = 0; round < MAX_CHAT_TOOL_ROUNDS; round++) {
          const completion = await sendChatCompletion(
            providerConfig,
            conversation,
            CHAT_TOOL_SCHEMAS
          );

          if (completion.toolCalls.length > 0) {
            ranAnyTool = true;
            conversation.push({
              role: "assistant",
              content: completion.content || "",
              toolCalls: completion.toolCalls,
              rawModelParts: completion.rawModelParts,
            });

            const toolResults = await executeChatToolRoundStructured({
              toolCalls: completion.toolCalls,
              context: {
                typstSource: context?.typstSource,
                activeJobId: authorizedActiveJobId,
              },
              userId,
              emit,
            });

            // Tool output was unknown at consent time. End this provider round
            // and require a new snapshot before the next one.
            if (reviewed) {
              emit({
                type: "review_lookup",
                content: maskReviewText(completion.content || "", providerConfig, false),
                result: maskReviewText(toolResults.map((r) => `[Tool result: ${r.name}]\n${r.serialized}`).join("\n\n"), providerConfig, false),
              });
              controller.close();
              return;
            }
            for (const tr of toolResults) {
              conversation.push({
                role: "tool",
                toolCallId: tr.toolCallId,
                providerCallId: tr.providerCallId,
                name: tr.name,
                content: tr.serialized,
                result: tr.result,
                isError: tr.isError,
              });
            }
            continue;
          }

          let finalContent = completion.content?.trim() ? completion.content : "";
          if (!finalContent && ranAnyTool) {
            const synthesis = await sendChatCompletion(
              providerConfig,
              [
                ...conversation,
                { role: "assistant", content: "I have collected the requested tool results." },
                {
                  role: "user",
                  content: "Using the tool results above, answer my question directly and concisely.",
                },
              ],
              []
            );
            finalContent = synthesis.content?.trim() ? synthesis.content : "";
          }

          if (!finalContent) {
            emit({
              type: "error",
              message:
                "The model finished running tools but did not return a reply. Try again or check your model in Settings.",
            });
            controller.close();
            return;
          }

          emitTextChunks(finalContent, emit);
          emit({ type: "done" });
          controller.close();
          return;
        }

        emit({
          type: "error",
          message: "Tool loop limit reached. Try a more specific question.",
        });
        controller.close();
      } catch {
        emit({
          type: "error",
          message: "Chat failed. Check your AI settings and try again.",
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
