const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models";
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const GROQ_FREE_MODEL_CASCADE = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
  "llama-3.3-70b-versatile",
] as const;

export interface LlmGenerationResult {
  provider: "groq" | "gemini";
  model: string;
  text: string;
  totalTokens: number;
}

export interface LlmRequestParams {
  systemInstruction: string;
  prompt: string;
  jsonMode?: boolean;
  maxOutputTokens?: number;
}

function cleanReasoningTags(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

async function callGroqModel(
  apiKey: string,
  model: string,
  params: LlmRequestParams
): Promise<LlmGenerationResult | null> {
  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: params.systemInstruction },
        { role: "user", content: params.prompt },
      ],
      temperature: 0.2,
      max_completion_tokens: params.maxOutputTokens ?? 900,
      ...(params.jsonMode
        ? { response_format: { type: "json_object" } }
        : {}),
    }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) return null;

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { total_tokens?: number };
  };

  const content = cleanReasoningTags(
    data.choices?.[0]?.message?.content ?? ""
  );
  if (!content) return null;

  return {
    provider: "groq",
    model,
    text: content,
    totalTokens: data.usage?.total_tokens ?? 0,
  };
}

async function callGroqCascade(
  params: LlmRequestParams
): Promise<LlmGenerationResult | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  const configured = process.env.GROQ_MODEL?.trim();
  const candidates = configured
    ? [
        configured,
        ...GROQ_FREE_MODEL_CASCADE.filter((m) => m !== configured),
      ]
    : [...GROQ_FREE_MODEL_CASCADE];

  // Rotate across Groq's per-model free-tier buckets on 429/model errors
  for (const model of candidates) {
    const res = await callGroqModel(apiKey, model, params).catch(() => null);
    if (res) return res;
  }
  return null;
}

async function callGemini(
  params: LlmRequestParams
): Promise<LlmGenerationResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: params.prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: params.maxOutputTokens ?? 900,
        ...(params.jsonMode
          ? { responseMimeType: "application/json" }
          : {}),
      },
    }),
    signal: AbortSignal.timeout(8_000),
  });

  if (!response.ok) return null;

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
    usageMetadata?: { totalTokenCount?: number };
  };

  const text =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim() ?? "";

  if (!text) return null;

  return {
    provider: "gemini",
    model,
    text,
    totalTokens: data.usageMetadata?.totalTokenCount ?? 0,
  };
}

export async function generateWithLlm(
  params: LlmRequestParams
): Promise<LlmGenerationResult | null> {
  const preferred = process.env.LLM_PROVIDER?.trim().toLowerCase() || "auto";

  if (preferred === "gemini") {
    return (await callGemini(params)) ?? (await callGroqCascade(params));
  }

  // Default ("auto" or "groq"): try zero-cost Groq LPU cascade first, fail over to Gemini
  return (await callGroqCascade(params)) ?? (await callGemini(params));
}
