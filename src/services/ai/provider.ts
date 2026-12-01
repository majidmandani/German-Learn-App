/**
 * AI provider abstraction (Task 01 architecture: `src/services/ai`).
 *
 * Keys are read **server-side only** from environment variables and are never
 * returned to the client or written to the database. Nothing here fabricates
 * a result: when no provider is configured the service reports that plainly.
 *
 * Configuration (all optional — absence means "unavailable"):
 *   AI_PROVIDER   logical name shown to the user (e.g. "openai")
 *   AI_API_KEY    secret key
 *   AI_BASE_URL   OpenAI-compatible endpoint (defaults to the public API)
 *   AI_MODEL      model identifier
 */

export interface AiConfig {
  provider: string;
  model: string;
  baseUrl: string;
}

export class AiUnavailableError extends Error {
  readonly code = "AI_UNAVAILABLE";
  constructor(message: string) {
    super(message);
    this.name = "AiUnavailableError";
  }
}

export class AiResponseError extends Error {
  readonly code = "AI_BAD_RESPONSE";
  constructor(message: string) {
    super(message);
    this.name = "AiResponseError";
  }
}

/** Reads configuration without ever exposing the key. */
export function getAiConfig(): AiConfig | null {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (!apiKey) return null;

  return {
    provider: process.env.AI_PROVIDER?.trim() || "openai-compatible",
    model: process.env.AI_MODEL?.trim() || "gpt-4o-mini",
    baseUrl: (process.env.AI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, ""),
  };
}

export function isAiConfigured(): boolean {
  return getAiConfig() !== null;
}

/** Human-readable status for the UI — never includes the key. */
export function describeAiStatus(): { configured: boolean; provider: string | null; model: string | null } {
  const config = getAiConfig();
  return {
    configured: config !== null,
    provider: config?.provider ?? null,
    model: config?.model ?? null,
  };
}

const DEFAULT_TIMEOUT_MS = 45_000;

/**
 * Minimal OpenAI-compatible chat-completions call.
 * Throws typed errors for "not configured", timeout and malformed output so
 * callers can show an understandable message instead of a silent failure.
 */
export async function chatJson(
  systemPrompt: string,
  userPrompt: string,
  options: { timeoutMs?: number } = {},
): Promise<string> {
  const config = getAiConfig();
  if (!config) {
    throw new AiUnavailableError(
      "No AI provider is configured, so this text cannot be evaluated.",
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.AI_API_KEY as string}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new AiResponseError(
        `The AI provider responded with ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`,
      );
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new AiResponseError("The AI provider returned an empty response.");
    }
    return content;
  } catch (error) {
    if (error instanceof AiUnavailableError || error instanceof AiResponseError) throw error;
    if ((error as Error).name === "AbortError") {
      throw new AiResponseError("The AI request timed out.");
    }
    throw new AiResponseError(
      `The AI provider could not be reached: ${(error as Error).message}`,
    );
  } finally {
    clearTimeout(timeout);
  }
}

/** Extracts a JSON object from a model response, tolerating code fences. */
export function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new AiResponseError("The AI response did not contain a JSON object.");
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (error) {
    throw new AiResponseError(
      `The AI response was not valid JSON: ${(error as Error).message}`,
    );
  }
}
