# Corretor de Provas

App mobile para corrigir provas de múltipla escolha com a câmera do celular.

**URL pública:** https://corretor-provas-ia.vercel.app

## Fluxo

1. Configure o gabarito (quantidade de questões + respostas A–E). Fica salvo no aparelho.
2. Abra a câmera, enquadre a prova e capture.
3. Olhando a foto, marque rapidamente o que o aluno respondeu (botões grandes).
4. Veja a nota e o detalhamento questão a questão.
5. Vá para o próximo aluno sem reconfigurar o gabarito.

Histórico das últimas 50 correções fica no `localStorage` do navegador.

## Stack

- Next.js 14 + React 18
- Câmera via `getUserMedia` (HTTPS obrigatório — ok no Vercel)
- Deploy automático no Vercel a cada push em `main`

## Local

```bash
npm install
npm run dev
```
