import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const API_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';

type Body = {
  image: string; // data URL or raw base64
  numQuestions: number;
  letters?: string[];
};

function extractJsonArray(text: string): string[] | null {
  if (!text) return null;
  // try fenced code block
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : text.trim();

  // direct parse
  try {
    const parsed = JSON.parse(candidate);
    if (Array.isArray(parsed)) return parsed.map((x) => String(x).toUpperCase());
  } catch {}

  // find first [...] array
  const start = candidate.indexOf('[');
  const end = candidate.lastIndexOf(']');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      if (Array.isArray(parsed)) return parsed.map((x) => String(x).toUpperCase());
    } catch {}
  }
  return null;
}

function normalizeLetter(v: string, allowed: string[]): string | null {
  const s = (v || '').toString().trim().toUpperCase();
  if (!s || s === '?' || s === 'NULL' || s === 'NONE' || s === '-' || s === 'N/A') return null;
  // take first A-E char
  const m = s.match(/[A-E]/);
  if (!m) return null;
  const letter = m[0];
  return allowed.includes(letter) ? letter : null;
}

export async function POST(req: NextRequest) {
  try {
    const key = process.env.NVIDIA_API_KEY;
    if (!key) {
      return NextResponse.json(
        { error: 'NVIDIA_API_KEY não configurada no servidor.' },
        { status: 500 }
      );
    }

    const body = (await req.json()) as Body;
    let { image, numQuestions } = body;
    const letters = body.letters?.length ? body.letters : ['A', 'B', 'C', 'D', 'E'];

    if (!image || !numQuestions || numQuestions < 1 || numQuestions > 40) {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    // ensure data URL
    if (!image.startsWith('data:')) {
      image = `data:image/jpeg;base64,${image}`;
    }

    // size guard (~4MB base64 is already large for many VLMs)
    if (image.length > 6_000_000) {
      return NextResponse.json(
        { error: 'Imagem muito grande. Tire a foto mais perto ou com menos resolução.' },
        { status: 400 }
      );
    }

    const prompt = `You are grading a multiple-choice exam paper photographed by a phone.

Task: Look at the image and read which option the student selected for each question.
There are exactly ${numQuestions} questions, numbered 1 to ${numQuestions}.
Possible answers are only: ${letters.join(', ')}.

Rules:
- Detect filled bubbles, circled letters, or written letters (A/B/C/D/E).
- If a question is blank or unreadable, use null for that item.
- Return ONLY a JSON array of length ${numQuestions}, no markdown, no explanation.
- Example for 5 questions: ["A","C",null,"B","E"]

Output format: a single JSON array with ${numQuestions} elements.`;

    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: image } },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 1024,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const msg =
        data?.error?.message ||
        data?.message ||
        `Erro da API NVIDIA (${res.status})`;
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    const message = data?.choices?.[0]?.message || {};
    const text =
      message.content ||
      message.reasoning_content ||
      data?.choices?.[0]?.text ||
      '';

    const raw = extractJsonArray(String(text));
    if (!raw) {
      return NextResponse.json(
        {
          error: 'Não foi possível interpretar a resposta do modelo.',
          raw: String(text).slice(0, 500),
        },
        { status: 502 }
      );
    }

    const answers: (string | null)[] = [];
    for (let i = 0; i < numQuestions; i++) {
      answers.push(normalizeLetter(raw[i] ?? '', letters));
    }

    return NextResponse.json({
      answers,
      model: MODEL,
      usage: data.usage || null,
    });
  } catch (e: any) {
    console.error(e);
    return NextResponse.json(
      { error: e?.message || 'Erro interno ao corrigir.' },
      { status: 500 }
    );
  }
}
