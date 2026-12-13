# simtlc

**simtlc** reúne os simuladores do livro *Teoria de Linguagens e Compiladores*
(<https://luizedsilva.github.io/livro-tlc/>) numa forma que roda no navegador, sem
servidor e sem etapa de build, e que pode ser embutida no texto do livro, como o
[jswi](https://github.com/luizedsilva/jswi) faz com a linguagem Simples.

Os simuladores antigos, em p5.js, ficam em `livro-tlc/p5js/` e são mostrados em
iframes de altura fixa. Aqui cada simulador é JavaScript puro, com HTML, SVG e CSS:
acompanha a largura da página, o texto é selecionável e a entrada inicial vem do
próprio livro.

| Simulador | Página | Situação |
| --- | --- | --- |
| Expressão regular → autômato finito | `er-af/` | pronto |
| Lema do bombeamento | | a fazer |
| Algoritmo CYK | | a fazer |
| Tabela de análise LR | | a fazer |
| Árvore sintática da linguagem Simples | | a fazer |
| Máquina de Turing | | a fazer |
| Máquina Virtual Simples (MVS) | | a fazer |
| Árvore de ativação e pilha de execução | | a fazer |

## Organização

| Caminho | Conteúdo |
| --- | --- |
| `lib/simtlc.js` | Núcleo: registro e montagem dos simuladores, Graphviz (Viz.js) e apoio à interface. |
| `lib/simtlc.css` | Estilos comuns; as variáveis `--simtlc-*` podem ser trocadas pela página. |
| `lib/er-af.js` | Simulador ER → AF: algoritmos (`SimTLC.erAf`) e interface. |
| `lib/pagina.css` | Estilo das páginas avulsas. |
| `er-af/index.html` | Página avulsa do simulador ER → AF (aceita `?er=(a|b)*abb`). |
| `tests/` | Testes dos algoritmos (Node). |

## ER → AF

A partir de uma expressão regular, mostra:

- o **AFN**, pelas construções de Sipser (símbolo, união, concatenação e fecho de
  Kleene; `+` e `?` como extensões);
- o **AFD**, pela construção dos subconjuntos, com os estados do AFN que formam cada
  estado na tabela de transição;
- o **AFD mínimo**, pelo algoritmo de pares distinguíveis;
- a **busca no texto**, que marca as ocorrências da linguagem num texto editável.

Os estados são nomeados como no livro: `q0, q1, …` no AFN, `q0′, q1′, …` no AFD e
`Q0, Q1, …` no AFD mínimo. O estado de erro (∅) fica oculto no AFD, como nas figuras do
livro, e aparece quando se marca **mostrar o estado de erro**.

Em **Testar cadeia**, os botões ⏮ ◀ ▶ ⏭ percorrem a cadeia símbolo a símbolo e
destacam no diagrama os estados ativos; no fim, o estado fica verde (aceita) ou vermelho
(rejeita).

Sintaxe: símbolos de um caractere, `|` (união), concatenação implícita, `*`, `+`, `?` e
parênteses; `ε` é a palavra vazia (há um botão para inseri-lo) e `\` antes de um
metacaractere o torna um símbolo comum.

## Embutir numa página

```html
<link rel="stylesheet" href="https://luizedsilva.github.io/simtlc/lib/simtlc.css">
<script src="https://luizedsilva.github.io/simtlc/lib/simtlc.js"></script>
<script src="https://luizedsilva.github.io/simtlc/lib/er-af.js"></script>

<div class="simtlc" data-sim="er-af" data-cadeia="0101">(0|1)*01</div>

<script>SimTLC.autoMount();</script>
```

O texto do elemento é a entrada inicial. Opções do `er-af` (atributos `data-*`):

| Atributo | Efeito |
| --- | --- |
| `data-etapa` | aba aberta de início: `afn` (padrão), `afd`, `min` ou `busca` |
| `data-cadeia` | cadeia já preenchida em **Testar cadeia** |
| `data-texto` | texto da busca (`\n` separa as linhas); sem ele, um texto aleatório |

O Viz.js (Graphviz) só é baixado quando o primeiro diagrama é desenhado. Para usar
outra cópia, defina `window.SIMTLC_VIZ_URL` antes de carregar os scripts.

## No livro (Quarto)

O filtro `simulacao.lua` do livro monta o simulador quando a div `.simulacao` tem o
atributo `sim`; o bloco de código dentro dela é a entrada inicial:

````markdown
::: {#sim-er-af .simulacao sim="er-af" cadeia="0101" titulo="..." url="/p5js/er-af/" image="..." qrcode="..."}
```
(0|1)*01
```
:::
````

No HTML aparece o simulador; no PDF, no EPUB e no DOCX continuam a imagem, o endereço
e o QR code. Um bloco ```` ```{.simtlc sim="er-af"} ```` no meio do texto também vira
simulador no HTML e continua um bloco de código nos formatos impressos. O endereço do
simtlc vem de `simtlc-url` no `_quarto.yml` (padrão:
`https://luizedsilva.github.io/simtlc/`).

## Usar localmente

```bash
python3 -m http.server 8000
```

Abra <http://localhost:8000/>. Para testar o livro com a cópia local, renderize com
`quarto render -M simtlc-url:http://localhost:8000/`.

## Testes

```bash
npm test
```

Os testes comparam o AFN, o AFD e o AFD mínimo com a expressão regular equivalente do
JavaScript em todas as cadeias de até 7 símbolos, e conferem o número de estados do
AFD mínimo, os erros de sintaxe e a busca.

## Novo simulador

1. Crie `lib/<nome>.js` com os algoritmos (testáveis no Node) e a interface, e
   registre-a com `SimTLC.register("<nome>", montar)`.
2. Crie a página avulsa `<nome>/index.html`.
3. No livro, acrescente `sim="<nome>"` e a entrada inicial à div `.simulacao`.
