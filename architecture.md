# Arquitetura e direção visual

## Direção aprovada
Aplicação de página única em React + TypeScript, entregue pelo Vite e sem backend. O documento será empacotado como conteúdo estático derivado do PDF enviado; preferências e posição de leitura ficam apenas no `localStorage`. A voz é produzida no dispositivo com Web Speech API, sem enviar texto ou áudio a um serviço externo.

## Design
- **Movimento:** editorial contemplativo contemporâneo, inspirado em um caderno de leitura espiritual.
- **Princípios:** leitura sem distrações; informação bibliográfica e origem sempre claras; controles previsíveis; acessibilidade e responsividade acima de efeitos decorativos.
- **Cores:** papel marfim e tinta verde-petróleo, com dourado discreto como acento; tema noturno reduz brilho e preserva contraste.
- **Layout:** cabeçalho leve; coluna lateral de capítulos; área central ampla para leitura; painel auxiliar com progresso e configurações, recolhido em telas menores.
- **Elementos de assinatura:** selo tipográfico circular, linhas editoriais finas, marcadores dourados de capítulo e barra de reprodução persistente.
- **Interação/animação:** transições suaves e curtas; destaque discreto no parágrafo narrado; respeito a `prefers-reduced-motion`.
- **Tipografia:** serifada de leitura para títulos e corpo (Lora) combinada a sans-serif neutra (DM Sans) para controles; alternativas locais quando a fonte remota estiver indisponível.
- **Essência:** um espaço de escuta pessoal para revisitar o documento com calma; sereno, cuidadoso, acessível.
- **Voz da marca:** acolhedora e direta. Exemplos: “Retome de onde você parou.” / “A leitura em voz alta acontece neste dispositivo.”
- **Marca:** monograma ENS tipográfico em medalhão, sem insinuar endosso ou marca oficial.
- **Cor proprietária:** verde profundo `#173f38`.

## Estrutura
`src/data/book.json` contém o texto e metadados do documento; `src/App.tsx` compõe navegação, busca e player; `src/styles.css` define temas e layouts; `public/manus-routes.json` lista a rota `/`. Não há autenticação, analytics de uso individual, gravação de áudio ou conta.
