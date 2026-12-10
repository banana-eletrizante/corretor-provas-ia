'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

type QuestionResult = {
  number: number;
  studentAnswer: string | null;
  correctAnswer: string;
  isCorrect: boolean | null;
};

type Mode = 'setup' | 'scan' | 'result';

export default function Home() {
  const [mode, setMode] = useState<Mode>('setup');
  const [numQuestions, setNumQuestions] = useState(10);
  const [gabarito, setGabarito] = useState<string[]>(Array(10).fill('A'));
  const [cameraOn, setCameraOn] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [results, setResults] = useState<QuestionResult[] | null>(null);
  const [processing, setProcessing] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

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
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch (e) {
      setError('Não foi possível acessar a câmera. Verifique as permissões do navegador.');
      console.error(e);
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleNumChange = (n: number) => {
    const val = Math.max(1, Math.min(50, n));
    setNumQuestions(val);
    setGabarito((prev) => {
      const next = [...prev];
      while (next.length < val) next.push('A');
      return next.slice(0, val);
    });
  };

  const setAnswer = (idx: number, letter: string) => {
    setGabarito((prev) => {
      const next = [...prev];
      next[idx] = letter;
      return next;
    });
  };

  const capture = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setCapturedImage(dataUrl);
    stopCamera();
    setMode('result');
    // Simula processamento (em produção: OCR + detecção de marcações ou chamada a API de visão)
    processImage(dataUrl);
  };

  const processImage = async (_dataUrl: string) => {
    setProcessing(true);
    setError(null);
    // Simulação de detecção de respostas (placeholder para visão computacional / IA)
    // Em versão completa: usar OpenCV.js, Tesseract ou API de visão (ex: GPT-4o / Gemini Vision)
    await new Promise((r) => setTimeout(r, 1800));

    const letters = ['A', 'B', 'C', 'D', 'E'];
    const simulated: QuestionResult[] = gabarito.map((correct, i) => {
      // Simula ~70% de acerto aleatório para demo
      const student =
        Math.random() > 0.3
          ? correct
          : letters[Math.floor(Math.random() * letters.length)];
      return {
        number: i + 1,
        studentAnswer: student,
        correctAnswer: correct,
        isCorrect: student === correct,
      };
    });
    setResults(simulated);
    setProcessing(false);
  };

  const score =
    results && results.length
      ? Math.round(
          (results.filter((r) => r.isCorrect).length / results.length) * 100
        )
      : 0;

  const reset = () => {
    setCapturedImage(null);
    setResults(null);
    setMode('setup');
    setStudentName('');
  };

  const goToScan = () => {
    if (gabarito.some((g) => !g)) {
      setError('Preencha todas as respostas do gabarito.');
      return;
    }
    setMode('scan');
    startCamera();
  };

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        maxWidth: 480,
        margin: '0 auto',
        padding: '16px',
        gap: 16,
      }}
    >
      <header style={{ textAlign: 'center', paddingTop: 8 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>
          Corretor de Provas IA
        </h1>
        <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>
          Escaneie a prova · Gabarito · Resultado automático
        </p>
      </header>

      {error && (
        <div
          style={{
            background: '#7f1d1d',
            color: '#fecaca',
            padding: '12px 14px',
            borderRadius: 12,
            fontSize: 14,
          }}
        >
          {error}
        </div>
      )}

      {mode === 'setup' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ fontSize: 14, color: '#94a3b8', display: 'block', marginBottom: 6 }}>
              Nome do aluno (opcional)
            </label>
            <input
              type="text"
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Ex: João Silva"
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <label style={{ fontSize: 14, color: '#94a3b8', display: 'block', marginBottom: 6 }}>
              Quantidade de questões
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={numQuestions}
              onChange={(e) => handleNumChange(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </div>

          <div>
            <p style={{ fontSize: 14, color: '#94a3b8', marginBottom: 10 }}>
              Gabarito (respostas corretas)
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(70px, 1fr))',
                gap: 8,
              }}
            >
              {gabarito.map((ans, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 12, color: '#64748b', textAlign: 'center' }}>
                    Q{idx + 1}
                  </span>
                  <select
                    value={ans}
                    onChange={(e) => setAnswer(idx, e.target.value)}
                    style={{ textAlign: 'center', padding: '10px 4px' }}
                  >
                    {['A', 'B', 'C', 'D', 'E'].map((l) => (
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
              background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
              color: 'white',
              padding: '16px',
              fontSize: 17,
              marginTop: 8,
            }}
          >
            Abrir câmera e escanear prova
          </button>

          <p style={{ fontSize: 12, color: '#64748b', textAlign: 'center', lineHeight: 1.5 }}>
            Dica: posicione a prova em boa iluminação, sem reflexos. O app usa a câmera traseira quando disponível.
          </p>
        </section>
      )}

      {mode === 'scan' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '3/4',
              background: '#000',
              borderRadius: 16,
              overflow: 'hidden',
              border: '2px solid #334155',
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
            {!cameraOn && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#1e293b',
                  color: '#94a3b8',
                }}
              >
                Iniciando câmera...
              </div>
            )}
            {/* Guia visual */}
            <div
              style={{
                position: 'absolute',
                inset: 24,
                border: '2px dashed rgba(56, 189, 248, 0.6)',
                borderRadius: 12,
                pointerEvents: 'none',
              }}
            />
          </div>

          <canvas ref={canvasRef} style={{ display: 'none' }} />

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => {
                stopCamera();
                setMode('setup');
              }}
              style={{
                flex: 1,
                background: '#334155',
                color: '#e2e8f0',
                padding: '14px',
              }}
            >
              Voltar
            </button>
            <button
              onClick={capture}
              disabled={!cameraOn}
              style={{
                flex: 2,
                background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                color: 'white',
                padding: '14px',
                fontSize: 16,
              }}
            >
              📸 Capturar e corrigir
            </button>
          </div>
        </section>
      )}

      {mode === 'result' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {capturedImage && (
            <img
              src={capturedImage}
              alt="Prova capturada"
              style={{
                width: '100%',
                borderRadius: 12,
                border: '1px solid #334155',
                maxHeight: 220,
                objectFit: 'contain',
                background: '#000',
              }}
            />
          )}

          {processing ? (
            <div style={{ textAlign: 'center', padding: 32 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  border: '3px solid #334155',
                  borderTopColor: '#38bdf8',
                  borderRadius: '50%',
                  margin: '0 auto 16px',
                  animation: 'spin 0.8s linear infinite',
                }}
              />
              <p style={{ color: '#94a3b8' }}>Analisando prova com IA...</p>
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            </div>
          ) : results ? (
            <>
              <div
                style={{
                  background: '#1e293b',
                  borderRadius: 16,
                  padding: 20,
                  textAlign: 'center',
                  border: '1px solid #334155',
                }}
              >
                {studentName && (
                  <p style={{ color: '#94a3b8', fontSize: 14, marginBottom: 4 }}>
                    {studentName}
                  </p>
                )}
                <p style={{ fontSize: 42, fontWeight: 800, color: score >= 70 ? '#4ade80' : score >= 50 ? '#fbbf24' : '#f87171' }}>
                  {score}%
                </p>
                <p style={{ color: '#94a3b8', fontSize: 14 }}>
                  {results.filter((r) => r.isCorrect).length} de {results.length} corretas
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {results.map((r) => (
                  <div
                    key={r.number}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: r.isCorrect ? 'rgba(34, 197, 94, 0.12)' : 'rgba(248, 113, 113, 0.12)',
                      border: `1px solid ${r.isCorrect ? '#166534' : '#7f1d1d'}`,
                      borderRadius: 12,
                      padding: '12px 14px',
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>Q{r.number}</span>
                    <span style={{ fontSize: 14 }}>
                      Aluno: <strong>{r.studentAnswer ?? '—'}</strong>
                      {' · '}
                      Gabarito: <strong>{r.correctAnswer}</strong>
                    </span>
                    <span style={{ fontSize: 18 }}>{r.isCorrect ? '✅' : '❌'}</span>
                  </div>
                ))}
              </div>

              <p style={{ fontSize: 12, color: '#64748b', textAlign: 'center' }}>
                Versão demo: as respostas do aluno são simuladas. Em produção, a IA lê as marcações da foto.
              </p>
            </>
          ) : null}

          <button
            onClick={reset}
            style={{
              background: '#334155',
              color: '#e2e8f0',
              padding: '14px',
              marginTop: 8,
            }}
          >
            Nova correção
          </button>
        </section>
      )}

      <footer style={{ marginTop: 'auto', textAlign: 'center', padding: '12px 0', fontSize: 11, color: '#475569' }}>
        Corretor de Provas IA · mobile-first
      </footer>
    </main>
  );
}