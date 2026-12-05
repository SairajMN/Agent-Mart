import { NextResponse } from "next/server";

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data audio upload" },
      { status: 400 }
    );
  }

  const audio = formData.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return NextResponse.json(
      { error: "Audio recording is empty" },
      { status: 400 }
    );
  }

  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Audio clip exceeds 8MB limit" },
      { status: 413 }
    );
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (groqKey) {
    try {
      const upstream = new FormData();
      upstream.append("file", audio, "brief-voice.webm");
      upstream.append("model", "whisper-large-v3-turbo");
      upstream.append("response_format", "json");

      const res = await fetch(
        "https://api.groq.com/openai/v1/audio/transcriptions",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${groqKey}` },
          body: upstream,
          signal: AbortSignal.timeout(12_000),
        }
      );

      if (res.ok) {
        const json = (await res.json()) as { text?: string };
        if (json.text?.trim()) {
          return NextResponse.json({
            transcript: json.text.trim(),
            engine: "groq-whisper-v3-turbo",
          });
        }
      }
    } catch {
      // Fall over to Gemini audio transcription if configured
    }
  }

  if (geminiKey) {
    try {
      const buf = Buffer.from(await audio.arrayBuffer());
      const mimeType = audio.type || "audio/webm";
      const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: "Transcribe this spoken audio accurately into plain text only. Output nothing except the exact words spoken.",
                  },
                  {
                    inline_data: {
                      mime_type: mimeType,
                      data: buf.toString("base64"),
                    },
                  },
                ],
              },
            ],
          }),
          signal: AbortSignal.timeout(12_000),
        }
      );

      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const transcript =
          json.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? "")
            .join("")
            .trim() ?? "";
        if (transcript) {
          return NextResponse.json({
            transcript,
            engine: model,
          });
        }
      }
    } catch {
      // Handled below
    }
  }

  return NextResponse.json(
    {
      error:
        "Add GROQ_API_KEY or GEMINI_API_KEY in .env to enable server-side voice transcription.",
    },
    { status: 503 }
  );
}
