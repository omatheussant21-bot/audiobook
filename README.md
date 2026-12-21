# Carisma, Mística e Espiritualidade

Leitor responsivo e narrador neural para o documento **Carisma, Mística e Espiritualidade**, preservando o conteúdo da Introdução à Bibliografia.

## Recursos

- Texto fiel ao conteúdo tratado do PDF, sem índice ou páginas editoriais preliminares na experiência principal.
- Navegação pelos sete capítulos, acompanhamento do parágrafo, progresso, velocidade, volume e retomada local.
- Abertura animada de livro, layout responsivo, acessibilidade e suporte a redução de movimento.
- Narração neural protegida com a voz masculina **Algieba**, em português brasileiro.
- Numeração técnica de seções e marcadores editoriais não são falados; números reais do conteúdo permanecem na narração.
- Fallback explícito para a voz local do navegador quando o serviço neural não estiver disponível.

## Desenvolvimento local

```bash
npm install
npm run dev
```

O site abre na porta `3000`. Para o serviço neural local, o ambiente precisa fornecer `MANUS_API_URL` e `MANUS_API_KEY` sem colocá-los no código ou no navegador.

## Deploy no Vercel

1. Importe este repositório no Vercel.
2. Mantenha o framework **Vite** e o comando `npm run build`; o `vercel.json` já deixa essas opções explícitas.
3. Em **Project Settings → Environment Variables**, configure `MANUS_API_URL` e `MANUS_API_KEY` com os valores protegidos do projeto de fala.
4. Habilite as variáveis para o ambiente de produção e faça o deploy.
5. Sem essas variáveis, o texto continua disponível e o navegador tenta usar a voz local como alternativa; a narração neural depende delas.

A função serverless em `api/tts/[...path].js` mantém as credenciais no servidor e atende `/api/tts/voices` e `/api/tts/audio`.
