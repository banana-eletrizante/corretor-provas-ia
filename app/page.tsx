'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

type Mode = 'setup' | 'scan' | 'mark' | 'result';
type Letter = 'A' | 'B' | 'C' | 'D' | 'E';

type HistoryItem = {
  id: string;
  name: string;
  score: number;
  correct: number;
  total: number;
  at: string;
};

const LETTERS: Letter[] = ['A', 'B', 'C', 'D', 'E'];
const STORAGE_KEY = 'corretor-provas-v2';

function loadStorage() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStorage(data: {
  numQuestions: number;
  gabarito: Letter[];
  history: HistoryItem[];
}) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

/** Reduz a foto para caber na API de visão */
async function compressImage(dataUrl: string, maxSide = 1280, quality = 0.72): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      const scale = Math.min(1, maxSide / Math.max(width, height));
      width = Math.round(width * scale);
      height = Math.round(height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default function Home() {
  const [mode, setMode] = useState<Mode>('setup');
  const [numQuestions, setNumQuestions] = useState(10);
  const [gabarito, setGabarito] = useState<Letter[]>(Array(10).fill('A') as Letter[]);
  const [studentAnswers, setStudentAnswers] = useState<(Letter | null)[]>(Array(10).fill(null));
  const [studentName, setStudentName] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);

  useEffect(() => {
    const data = loadStorage();
    if (data) {
      if (data.numQuestions) setNumQuestions(data.numQuestions);
      if (data.gabarito?.length) setGabarito(data.gabarito);
      if (data.history) setHistory(data.history);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    saveStorage({ numQuestions, gabarito, history });
  }, [numQuestions, gabarito, history, ready]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    trackRef.current = null;
    setCameraOn(false);
    setTorchOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const startCamera = useCallback(async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      trackRef.current = stream.getVideoTracks()[0];
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch (e: any) {
      if (e?.name === 'NotAllowedError') {
        setError('Permissão da câmera negada. Ative nas configurações do navegador.');
      } else if (e?.name === 'NotFoundError') {
        setError('Nenhuma câmera encontrada.');
      } else {
        setError('Não foi possível abrir a câmera.');
      }
    }
  }, []);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const caps = track.getCapabilities?.() as any;
    if (!caps?.torch) {
      setError('Lanterna não disponível neste aparelho.');
      return;
    }
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn }] } as any);
      setTorchOn((v) => !v);
      setError(null);
    } catch {
      setError('Não foi possível controlar a lanterna.');
    }
  };

  const handleNumChange = (n: number) => {
    const val = Math.max(1, Math.min(40, n || 1));
    setNumQuestions(val);
    setGabarito((prev) => {
      const next = [...prev] as Letter[];
      while (next.length < val) next.push('A');
      return next.slice(0, val);
    });
    setStudentAnswers((prev) => {
      const next = [...prev];
      while (next.length < val) next.push(null);
      return next.slice(0, val);
    });
  };

  const setGabaritoAnswer = (idx: number, letter: Letter) => {
    setGabarito((prev) => {
      const next = [...prev] as Letter[];
      next[idx] = letter;
      return next;
    });
  };

  const setStudentAnswer = (idx: number, letter: Letter) => {
    setStudentAnswers((prev) => {
      const next = [...prev];
      next[idx] = letter;
      return next;
    });
  };

  const runAiGrade = async (dataUrl: string) => {
    setAiLoading(true);
    setAiStatus('Comprimindo imagem…');
    setError(null);
    try {
      const compressed = await compressImage(dataUrl);
      setAiStatus('Analisando com IA NVIDIA…');
      const res = await fetch('/api/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: compressed,
          numQuestions,
          letters: LETTERS,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha na correção por IA');
      }
      const mapped = (data.answers as (string | null)[]).map((a) =>
        a && LETTERS.includes(a as Letter) ? (a as Letter) : null
      );
      // pad/truncate
      while (mapped.length < numQuestions) mapped.push(null);
      setStudentAnswers(mapped.slice(0, numQuestions));
      setAiStatus('IA preencheu as respostas — revise se precisar');
    } catch (e: any) {
      setError(e?.message || 'Erro ao chamar a IA. Você pode marcar manualmente.');
      setAiStatus('');
    } finally {
      setAiLoading(false);
    }
  };

  const goToScan = () => {
    setError(null);
    setCapturedImage(null);
    setStudentAnswers(Array(numQuestions).fill(null));
    setAiStatus('');
    setMode('scan');
    startCamera();
  };

  const capture = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraOn) return;

    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedImage(dataUrl);
    stopCamera();
    setMode('mark');
    // dispara IA em paralelo
    runAiGrade(dataUrl);
  };

  const results = gabarito.map((correct, i) => {
    const student = studentAnswers[i];
    return {
      number: i + 1,
      student,
      correct,
      isCorrect: student !== null && student === correct,
    };
  });

  const answeredCount = studentAnswers.filter((a) => a !== null).length;
  const correctCount = results.filter((r) => r.isCorrect).length;
  const score =
    numQuestions === 0 ? 0 : Math.round((correctCount / numQuestions) * 100);

  const finish = () => {
    const item: HistoryItem = {
      id: Date.now().toString(36),
      name: studentName.trim() || 'Sem nome',
      score,
      correct: correctCount,
      total: numQuestions,
      at: new Date().toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
    setHistory((h) => [item, ...h].slice(0, 50));
    setMode('result');
  };

  const nextStudent = () => {
    setStudentName('');
    setCapturedImage(null);
    setStudentAnswers(Array(numQuestions).fill(null));
    setAiStatus('');
    setMode('scan');
    startCamera();
  };

  const clearHistory = () => {
    if (confirm('Apagar todo o histórico de correções?')) setHistory([]);
  };

  if (!ready) {
    return (
      <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
        <div style={{ color: '#64748b' }}>Carregando…</div>
      </main>
    );
  }

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        maxWidth: 480,
        margin: '0 auto',
        padding: '12px 16px calc(16px + env(safe-area-inset-bottom))',
        gap: 14,
      }}
    >
      <header style={{ textAlign: 'center', paddingTop: 4 }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em', color: '#7dd3fc' }}>
          Corretor de Provas IA
        </h1>
        <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
          NVIDIA Vision · Gabarito · Câmera
        </p>
      </header>

      {error && (
        <div
          className="fade-in"
          style={{
            background: '#450a0a',
            color: '#fecaca',
            padding: '12px 14px',
            borderRadius: 12,
            fontSize: 13,
            lineHeight: 1.4,
          }}
        >
          {error}
          <button
            onClick={() => setError(null)}
            style={{
              display: 'block',
              marginTop: 8,
              background: 'transparent',
              color: '#fca5a5',
              fontSize: 12,
              padding: 0,
            }}
          >
            Fechar
          </button>
        </div>
      )}

      {mode === 'setup' && (
        <section className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>
          <div>
            <label style={{ fontSize: 13, color: '#94a3b8', display: 'block', marginBottom: 6 }}>
              Quantidade de questões
            </label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => handleNumChange(numQuestions - 1)}
                style={{ width: 48, height: 48, background: '#1e293b', color: '#e2e8f0', fontSize: 22 }}
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={40}
                value={numQuestions}
                onChange={(e) => handleNumChange(Number(e.target.value))}
                style={{ textAlign: 'center', fontWeight: 700, fontSize: 18 }}
              />
              <button
                type="button"
                onClick={() => handleNumChange(numQuestions + 1)}
                style={{ width: 48, height: 48, background: '#1e293b', color: '#e2e8f0', fontSize: 22 }}
              >
                +
              </button>
            </div>
          </div>

          <div>
            <p style={{ fontSize: 13, color: '#94a3b8', marginBottom: 10 }}>Gabarito (respostas corretas)</p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))',
                gap: 8,
              }}
            >
              {gabarito.map((ans, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 11, color: '#64748b', textAlign: 'center' }}>Q{idx + 1}</span>
                  <select
                    value={ans}
                    onChange={(e) => setGabaritoAnswer(idx, e.target.value as Letter)}
                    style={{ textAlign: 'center', padding: '12px 4px', fontWeight: 700 }}
                  >
                    {LETTERS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={goToScan}
            style={{
              background: 'linear-gradient(135deg, #0ea5e9, #0369a1)',
              color: 'white',
              padding: '16px',
              fontSize: 17,
              marginTop: 4,
            }}
          >
            Começar a escanear provas
          </button>

          {history.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <p style={{ fontSize: 13, color: '#94a3b8' }}>Últimas correções</p>
                <button
                  onClick={clearHistory}
                  style={{ background: 'transparent', color: '#64748b', fontSize: 12, padding: 4 }}
                >
                  Limpar
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
                {history.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: '#111827',
                      borderRadius: 10,
                      padding: '10px 12px',
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600 }}>{h.name}</div>
                      <div style={{ color: '#64748b', fontSize: 11 }}>{h.at}</div>
                    </div>
                    <div
                      style={{
                        fontWeight: 800,
                        color: h.score >= 70 ? '#4ade80' : h.score >= 50 ? '#fbbf24' : '#f87171',
                      }}
                    >
                      {h.score}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p style={{ fontSize: 11, color: '#475569', textAlign: 'center', lineHeight: 1.5, marginTop: 'auto' }}>
            Após capturar, a IA NVIDIA lê as marcações e preenche as respostas. Você pode corrigir qualquer questão antes de ver o resultado.
          </p>
        </section>
      )}

      {mode === 'scan' && (
        <section className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
          <div>
            <label style={{ fontSize: 13, color: '#94a3b8', display: 'block', marginBottom: 6 }}>
              Nome do aluno (opcional)
            </label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Ex: Maria Souza"
              autoComplete="off"
            />
          </div>

          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '3 / 4',
              background: '#000',
              borderRadius: 16,
              overflow: 'hidden',
              border: '2px solid #1e293b',
              flexShrink: 0,
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            {!cameraOn && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#0f172a',
                  color: '#94a3b8',
                  fontSize: 14,
                }}
              >
                Abrindo câmera…
              </div>
            )}
            <div
              style={{
                position: 'absolute',
                inset: 20,
                border: '2px dashed rgba(125, 211, 252, 0.55)',
                borderRadius: 12,
                pointerEvents: 'none',
              }}
            />
          </div>

          <canvas ref={canvasRef} style={{ display: 'none' }} />

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => {
                stopCamera();
                setMode('setup');
              }}
              style={{ flex: 1, background: '#1e293b', color: '#e2e8f0', padding: '14px' }}
            >
              Voltar
            </button>
            <button
              onClick={toggleTorch}
              disabled={!cameraOn}
              style={{
                width: 52,
                background: torchOn ? '#fbbf24' : '#1e293b',
                color: torchOn ? '#0f172a' : '#e2e8f0',
                padding: '14px 0',
                fontSize: 18,
              }}
            >
              🔦
            </button>
            <button
              onClick={capture}
              disabled={!cameraOn}
              style={{
                flex: 2,
                background: 'linear-gradient(135deg, #22c55e, #15803d)',
                color: 'white',
                padding: '14px',
                fontSize: 16,
              }}
            >
              Capturar + IA
            </button>
          </div>
        </section>
      )}

      {mode === 'mark' && (
        <section className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
          {capturedImage && (
            <img
              src={capturedImage}
              alt="Prova"
              style={{
                width: '100%',
                maxHeight: 140,
                objectFit: 'contain',
                borderRadius: 12,
                background: '#000',
                border: '1px solid #1e293b',
              }}
            />
          )}

          {aiLoading && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                background: '#0c4a6e',
                color: '#e0f2fe',
                padding: '12px 14px',
                borderRadius: 12,
                fontSize: 13,
              }}
            >
              <div
                style={{
                  width: 18,
                  height: 18,
                  border: '2px solid #7dd3fc',
                  borderTopColor: 'transparent',
                  borderRadius: '50%',
                  animation: 'spin 0.7s linear infinite',
                  flexShrink: 0,
                }}
              />
              {aiStatus || 'Analisando…'}
            </div>
          )}

          {!aiLoading && aiStatus && (
            <p style={{ fontSize: 12, color: '#4ade80' }}>{aiStatus}</p>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <p style={{ fontSize: 14, fontWeight: 600 }}>
              {studentName.trim() || 'Aluno'} — respostas
            </p>
            <span style={{ fontSize: 12, color: '#64748b' }}>
              {answeredCount}/{numQuestions}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, overflowY: 'auto' }}>
            {gabarito.map((_, idx) => (
              <div
                key={idx}
                style={{
                  background: '#111827',
                  borderRadius: 12,
                  padding: '10px 12px',
                  border: studentAnswers[idx]
                    ? studentAnswers[idx] === gabarito[idx]
                      ? '1px solid #166534'
                      : '1px solid #7f1d1d'
                    : '1px solid #1e293b',
                }}
              >
                <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Questão {idx + 1}</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {LETTERS.map((l) => {
                    const selected = studentAnswers[idx] === l;
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setStudentAnswer(idx, l)}
                        disabled={aiLoading}
                        style={{
                          flex: 1,
                          padding: '12px 0',
                          fontSize: 16,
                          fontWeight: 700,
                          background: selected ? '#0ea5e9' : '#1e293b',
                          color: selected ? '#0f172a' : '#e2e8f0',
                          borderRadius: 10,
                        }}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => {
                setCapturedImage(null);
                setAiStatus('');
                setMode('scan');
                startCamera();
              }}
              style={{ flex: 1, background: '#1e293b', color: '#e2e8f0', padding: '14px' }}
            >
              Nova foto
            </button>
            <button
              onClick={finish}
              disabled={aiLoading || answeredCount === 0}
              style={{
                flex: 2,
                background: 'linear-gradient(135deg, #0ea5e9, #0369a1)',
                color: 'white',
                padding: '14px',
                fontSize: 16,
              }}
            >
              Ver resultado
            </button>
          </div>
        </section>
      )}

      {mode === 'result' && (
        <section className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
          <div
            style={{
              background: '#111827',
              borderRadius: 16,
              padding: 24,
              textAlign: 'center',
              border: '1px solid #1e293b',
            }}
          >
            <p style={{ color: '#94a3b8', fontSize: 14, marginBottom: 4 }}>
              {studentName.trim() || 'Aluno'}
            </p>
            <p
              style={{
                fontSize: 48,
                fontWeight: 800,
                color: score >= 70 ? '#4ade80' : score >= 50 ? '#fbbf24' : '#f87171',
                lineHeight: 1,
              }}
            >
              {score}%
            </p>
            <p style={{ color: '#64748b', fontSize: 14, marginTop: 6 }}>
              {correctCount} de {numQuestions} corretas
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {results.map((r) => (
              <div
                key={r.number}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: r.isCorrect ? 'rgba(34,197,94,0.1)' : 'rgba(248,113,113,0.1)',
                  border: `1px solid ${r.isCorrect ? '#14532d' : '#7f1d1d'}`,
                  borderRadius: 10,
                  padding: '10px 12px',
                  fontSize: 14,
                }}
              >
                <span style={{ fontWeight: 600 }}>Q{r.number}</span>
                <span>
                  {r.student ?? '—'} → <strong>{r.correct}</strong>
                </span>
                <span>{r.isCorrect ? '✅' : '❌'}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
            <button
              onClick={() => {
                stopCamera();
                setMode('setup');
              }}
              style={{ flex: 1, background: '#1e293b', color: '#e2e8f0', padding: '14px' }}
            >
              Gabarito
            </button>
            <button
              onClick={nextStudent}
              style={{
                flex: 2,
                background: 'linear-gradient(135deg, #22c55e, #15803d)',
                color: 'white',
                padding: '14px',
                fontSize: 16,
              }}
            >
              Próximo aluno
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
