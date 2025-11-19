import { NextResponse } from "next/server";
export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ ok: true, route: "/api/summarize" });
}

const HF_API_URL =
  "https://router.huggingface.co/hf-inference/models/facebook/bart-large-cnn";

// helpers 
function wordCount(s) {
  return (s.match(/\b\w+\b/g) || []).length;
}

// Deduplicate repeated/near-identical sentences
function cleanSummary(output) {
  const sentences = (output || "")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const seen = new Set();
  const keep = [];
  for (const s of sentences) {
    const norm = s
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[^\w\s]|_/g, "") 
      .trim();
    if (!norm) continue;
    if (seen.has(norm)) continue;
    seen.add(norm);
    keep.push(s);
  }
  return keep.join(" ");
}

// route 
export async function POST(request) {
  try {
    const body = await request.json();
    const { text, max_new_tokens, temperature, top_p } = body || {};

    if (!text || typeof text !== "string" || !text.trim()) {
      return NextResponse.json({ error: "Text is required." }, { status: 400 });
    }

    const apiKey = process.env.HUGGINGFACE_API_KEY;
    if (!apiKey) {
      console.error("Missing HUGGINGFACE_API_KEY");
      return NextResponse.json(
        { error: "Server is not configured for AI yet." },
        { status: 500 }
      );
    }

    // SHORT-INPUT handling
    const wc = wordCount(text);
    const isShort = wc < 40;

    // Deterministic decoding + anti-repetition
    const params = {
      max_new_tokens:
        typeof max_new_tokens === "number"
          ? max_new_tokens
          : isShort
          ? 24
          : 80,
      do_sample: false,
      num_beams: 6,
      // anti-repetition knobs
      no_repeat_ngram_size: 3,
      repetition_penalty: 1.3,
      // Encourage brevity for short inputs
      length_penalty: isShort ? 0.8 : 1.0,
      min_length: isShort ? 6 : 20,
      temperature: typeof temperature === "number" ? temperature : 0.7,
      top_p: typeof top_p === "number" ? top_p : 0.9,
    };

    const hfRes = await fetch(HF_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ inputs: text, parameters: params }),
    });

    if (!hfRes.ok) {
      const errText = await hfRes.text();
      console.error("Hugging Face API error:", hfRes.status, errText);
      return NextResponse.json(
        { error: "The AI request failed." },
        { status: 502 }
      );
    }

    const data = await hfRes.json();

    // summarization return shape: [{ summary_text: "..." }]
    let summary =
      Array.isArray(data) && data[0]?.summary_text
        ? data[0].summary_text
        : typeof data === "string"
        ? data
        : null;

    if (!summary) {
      console.error("Unexpected HF response:", data);
      return NextResponse.json(
        { error: "Unexpected response from the AI service." },
        { status: 500 }
      );
    }

    // remove duplicated sentences
    summary = cleanSummary(summary);

    return NextResponse.json({ summary });
  } catch (err) {
    console.error("Error in /api/summarize:", err);
    return NextResponse.json({ error: "Server error." }, { status: 500 });
  }
}
