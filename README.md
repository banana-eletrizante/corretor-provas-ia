# Corretor de Provas IA

Site mobile-first para correção de provas de múltipla escolha usando a câmera do celular.

## Funcionalidades

- **Gabarito configurável**: defina o número de questões e a resposta correta de cada uma (A–E).
- **Acesso à câmera**: abre a câmera traseira no celular, com guia visual para enquadrar a prova.
- **Captura + resultado**: tira a foto e mostra nota percentual + lista questão a questão (acerto/erro).
- **Nome do aluno** (opcional) para anotar na correção.

> **Nota sobre a IA**: a versão atual simula a leitura das respostas do aluno para demonstrar o fluxo completo. Em produção, a detecção de marcações pode usar visão computacional (OpenCV.js), OCR (Tesseract) ou modelos de visão (GPT-4o, Gemini, etc.).

## Stack

- Next.js 14 (App Router)
- TypeScript
- Câmera via `getUserMedia`
- Deploy pronto para Vercel

## Desenvolvimento local

```bash
npm install
npm run dev
```

Abra `http://localhost:3000` (no celular use o IP da máquina na mesma rede).

## Deploy

Conecte o repositório no Vercel — cada push em `main` publica automaticamente.
