import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const NVIDIA_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

type Body = {
  image: string;
  numQuestions: number;
  letters?: string[];
};

function collectText(message: any): string {
  if (!message) return '';
  const parts: string[] = [];
  if (typeof message.content === 'string' && message.content.trim()) {
    parts.push(message.content);
  }
  if (Array.isArray(message.content)) {
    for (const p of message.content) {
      if (typeof p === 'string') parts.push(p);
      else if (p?.text) parts.push(p.text);
    }
  }
  if (typeof message.reasoning_content === 'string' && message.reasoning_content.trim()) {
    parts.push(message.reasoning_content);
  }
  if (typeof message.reasoning === 'string') parts.push(message.reasoning);
  return parts.join('\n');
}

function allMatches(text: string, re: RegExp): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const r = new RegExp(re.source, flags);
  let m: RegExpExecArray | null;
  while ((m = r.exec(text)) !== null) {
    out.push(m);
    if (!r.global) break;
  }
  return out;
}

function extractJsonArray(text: string, n: number): (string | null)[] | null {
  if (!text) return null;

  const fences = allMatches(text, /```(?:json)?\s*([\s\S]*?)```/gi);
  for (let i = fences.length - 1; i >= 0; i--) {
    const inner = fences[i][1].trim();
    try {
      const parsed = JSON.parse(inner);
      if (Array.isArray(parsed)) return padArray(parsed, n);
    } catch {}
  }

  const arrays = allMatches(text, /\[[^\[\]]{0,400}\]/g);
  for (let i = arrays.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(arrays[i][0]);
      if (Array.isArray(parsed) && parsed.length > 0) return padArray(parsed, n);
    } catch {}
  }

  // Nested/longer arrays
  const start = text.lastIndexOf('[');
  const end = text.lastIndexOf(']');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (Array.isArray(parsed) && parsed.length > 0) return padArray(parsed, n);
    } catch {}
  }

  const map = new Map<number, string>();
  const lineRe =
    /(?:quest[aã]o\s*)?(\d{1,2})\s*[\):.\-–—]\s*(?:resposta\s*[:=]?\s*)?([A-Ea-e]|null|n\/?a|\?|-)/gi;
  let m: RegExpExecArray | null;
  while ((m = lineRe.exec(text)) !== null) {
    const num = parseInt(m[1], 10);
    if (num >= 1 && num <= n) map.set(num, m[2]);
  }
  if (map.size > 0) {
    const out: (string | null)[] = [];
    for (let i = 1; i <= n; i++) out.push(map.get(i) ?? null);
    return out;
  }

  const compact = text.match(
    /(?:answers|respostas|array)\s*[:=]\s*([A-Ea-enull,\s"'\[\]]{3,})/i
  );
  if (compact) {
    const tokens = compact[1]
      .replace(/[\[\]"']/g, '')
      .split(/[,\s]+/)
      .filter(Boolean);
    if (tokens.length >= Math.min(3, n)) return padArray(tokens, n);
  }

  return null;
}

function padArray(arr: any[], n: number): (string | null)[] {
  const out: (string | null)[] = [];
  for (let i = 0; i < n; i++) {
    out.push(i < arr.length ? String(arr[i]) : null);
  }
  return out;
}

function normalizeLetter(v: string | null, allowed: string[]): string | null {
  if (v == null) return null;
  const s = String(v).trim().toUpperCase();
  if (!s || ['NULL', 'NONE', 'N/A', 'NA', '?', '-', 'BLANK', 'VAZIO', 'EM BRANCO'].includes(s)) {
    return null;
  }
  const m = s.match(/[A-E]/);
  if (!m) return null;
  return allowed.includes(m[0]) ? m[0] : null;
}

async function callNvidia(image: string, numQuestions: number, letters: string[], key: string) {
  const prompt = `You are reading a photographed multiple-choice exam.

There are exactly ${numQuestions} questions (1..${numQuestions}).
Valid answers: ${letters.join(', ')}.

Look at the student's marks: filled bubbles, circled letters, underlined options, or handwritten A/B/C/D/E.

IMPORTANT: Your FINAL output must be ONLY one JSON array with exactly ${numQuestions} items.
Use null when blank or unreadable.
Example: ["A","C",null,"B","E"]

Do not write explanations after the JSON. Put the JSON array as the last thing you output.`;

  const res = await fetch(NVIDIA_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: NVIDIA_MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: image } },
          ],
        },
      ],
      temperature: 0.05,
      max_tokens: 2048,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || `NVIDIA HTTP ${res.status}`;
    throw new Error(msg);
  }

  const message = data?.choices?.[0]?.message || {};
  const text = collectText(message);
  const raw = extractJsonArray(text, numQuestions);

  return {
    text,
    raw,
    usage: data.usage || null,
    model: NVIDIA_MODEL,
  };
}

export async function POST(req: NextRequest) {
  try {
    const nvidiaKey = process.env.NVIDIA_API_KEY;
    if (!nvidiaKey) {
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

    if (!image.startsWith('data:')) {
      image = `data:image/jpeg;base64,${image}`;
    }

    if (image.length > 7_000_000) {
      return NextResponse.json(
        { error: 'Imagem muito grande. Aproxime a câmera da prova e recapture.' },
        { status: 400 }
      );
    }

    const result = await callNvidia(image, numQuestions, letters, nvidiaKey);

    if (!result.raw) {
      return NextResponse.json(
        {
          error:
            'A IA não retornou o gabarito em formato legível. Tente uma foto mais nítida e de frente, ou marque manualmente.',
          hint: 'Enquadre só a área das alternativas, com boa luz.',
          raw: (result.text || '').slice(0, 400),
        },
        { status: 502 }
      );
    }

    const answers = result.raw.map((v) => normalizeLetter(v, letters));

    return NextResponse.json({
      answers,
      model: result.model,
      usage: result.usage,
    });
  } catch (e: any) {
    console.error(e);
    return NextResponse.json(
      { error: e?.message || 'Erro interno ao corrigir.' },
      { status: 500 }
    );
  }
}
