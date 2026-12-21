# Arquitetura e direção visual

## Direções consideradas

- **Livro-objeto editorial** (0,06): uma mesa de leitura com matéria, papel, ritmo lento e navegação lateral.
- **Capela contemporânea** (0,04): mais atmosfera e silêncio, com foco em contemplação.
- **Biblioteca noturna** (0,03): contraste profundo e foco em escuta.

## Escolha

### Movimento de design
Livro-objeto editorial: um livro digital premium que trata o texto como matéria principal, com vinho profundo, azul-noite, papel quente e dourado fosco.

### Princípios
1. O conteúdo é protagonista: nenhuma ornamentação compete com a leitura.
2. Cada interação deve parecer uma ação de livro: abrir, avançar, marcar, retomar.
3. A escuta é uma camada de companhia, nunca um obstáculo ao texto.
4. Movimento discreto, com respeito à concentração e à acessibilidade.

### Filosofia de cor
O azul-noite cria silêncio e profundidade para a abertura; o papel marfim acolhe longas leituras; o vinho assinala capítulos e estados ativos; o dourado fosco funciona como uma nota de orientação, não como decoração.

### Paradigma de layout
Uma coluna de leitura editorial com navegação de capítulos em trilho lateral, player fixo em forma de mesa de áudio e marcadores de margem. Em telas pequenas, o trilho se transforma em uma barra horizontal rolável.

### Elementos de assinatura
- Abertura em forma de livro com capa, lombada e páginas em CSS.
- Marcador dourado de capítulo ativo e linha de progresso no topo.
- Cartão de narração com estado honesto: voz neural ou voz do dispositivo.

### Interação e animação
Transições com deslocamento curto, opacidade suave e mudanças de página discretas. A animação inicial dura poucos segundos e pode ser pulada; `prefers-reduced-motion` remove deslocamentos e viradas.

### Narração
A voz principal é neural, gerada no servidor pelo serviço de fala do projeto com a voz masculina Algieba e estilo de audiobook em português brasileiro. O texto é dividido em blocos curtos respeitando frases, e o navegador recebe somente o áudio; a credencial permanece no servidor. O desenvolvimento local usa o middleware do Vite e o deploy no Vercel usa a função serverless em `api/tts/[...path].js`. A voz local do dispositivo é fallback explícito.

### Tipografia
Cormorant Garamond para títulos e a assinatura editorial; Source Sans 3 para navegação, metadados e controles. O corpo usa Source Serif 4 via fontes do sistema como fallback, com medida confortável e alto espaçamento.

### Essência
Um livro digital para ler e escutar um documento de formação espiritual com calma, fidelidade e continuidade.

Personalidade: sereno, rigoroso, acolhedor.

### Voz da marca
Os títulos são contemplativos e diretos. CTAs são pequenos convites: “Continuar leitura” e “Ouvir este capítulo”.

### Marca
Um monograma abstrato de três linhas, lembrando lombada, página e caminho, aplicado como selo em vinho e dourado.

### Cor proprietária
Vinho-oratório `#7A2F3F`, usado apenas nos estados de ação e nos pontos de orientação.
