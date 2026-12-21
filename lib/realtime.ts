export type RealtimeEvent = {
  type: string;
  payload: unknown;
};

export interface RealtimeTransport {
  name: "polling" | "sse" | "websocket";
  subscribePath(conversationId: string): string;
}

export const pollingTransport: RealtimeTransport = {
  name: "polling",
  subscribePath: (id) => `/api/conversations/${id}/messages`,
};

export const sseTransport: RealtimeTransport = {
  name: "sse",
  subscribePath: (id) => `/api/conversations/${id}/stream`,
};

export function activeTransport(): RealtimeTransport {
  if (process.env.NEXT_PUBLIC_REALTIME !== "polling") return sseTransport;
  return pollingTransport;
}

export async function createSseStream(poll: () => Promise<RealtimeEvent | RealtimeEvent[] | null>, intervalMs = 200) {
  let closed = false;
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const push = (event: RealtimeEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      push({ type: "ready", payload: { transport: "sse" } });
      while (!closed) {
        try {
          const next = await poll();
          if (Array.isArray(next)) next.forEach(push);
          else if (next) push(next);
        } catch {
          push({ type: "error", payload: { message: "poll_failed" } });
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    },
    cancel() {
      closed = true;
    },
  });
}
