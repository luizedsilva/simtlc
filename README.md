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
| Lema do bombeamento | `bombeamento/` | pronto |
| Algoritmo CYK | `cyk/` | pronto |
| Tabela de análise LR | `lr/` | pronto |
| Árvore sintática da linguagem Simples | `arvore/` | pronto |
| Máquina de Turing | `mt/` | pronto |
| Máquina Virtual Simples (MVS) | `mvs/` | pronto |
| Árvore de ativação e pilha de execução | `ativacao/` | pronto |

## Organização

| Caminho | Conteúdo |
| --- | --- |
| `lib/simtlc.js` | Núcleo: registro e montagem dos simuladores, Graphviz (Viz.js) e apoio à interface. |
| `lib/simtlc.css` | Estilos comuns; as variáveis `--simtlc-*` podem ser trocadas pela página. |
| `lib/er-af.js` | Simulador ER → AF: algoritmos (`SimTLC.erAf`) e interface. |
| `lib/bombeamento.js` | Lema do bombeamento: algoritmos (`SimTLC.bombeamento`) e interface; usa o `er-af.js`. |
| `bombeamento/index.html` | Página avulsa do lema do bombeamento (aceita `?L=ww` ou `?L=(ab)*`). |
| `lib/cyk.js` | Algoritmo CYK: algoritmos (`SimTLC.cyk`) e interface. |
| `cyk/index.html` | Página avulsa do CYK. |
| `lib/mt.js` | Máquina de Turing: algoritmos (`SimTLC.mt`) e interface. |
| `lib/mvs.js` | Máquina Virtual Simples: montador, interpretador (`SimTLC.mvs`) e interface. |
| `mvs/index.html` | Página avulsa da MVS (`?ex=soma`, `leia`, `enquanto`, `somatudo`, `fatorial`). |
| `lib/ativacao.js` | Árvore de ativação: programas instrumentados (`SimTLC.ativacao`) e interface. |
| `ativacao/index.html` | Página avulsa da árvore de ativação (`?programa=fibonacci&entrada=5`). |
| `lib/lr.js` | Tabela LR: estados LR(0), tabela SLR(1), análise (`SimTLC.lr`) e interface. |
| `lr/index.html` | Página avulsa da tabela LR (`?ex=prefixa`, `listas`, `expressoes`, `ids`, `conflito`). |
| `lib/arvore.js` | Árvore sintática da Simples: léxico, analisador (`SimTLC.arvore`) e interface. |
| `arvore/index.html` | Página avulsa da árvore sintática (`?ex=maior`, `repete`, `expressao`, `erro`). |
| `mt/index.html` | Página avulsa da máquina de Turing (`?ex=0n1n`, `palindromo`, `soma`, `w.w`). |
| `lib/pagina.css` | Estilo das páginas avulsas. |
| `er-af/index.html` | Página avulsa do simulador ER → AF (aceita `?er=(a|b)*abb&construcao=thompson`). |
| `tests/` | Testes dos algoritmos (Node). |

## ER → AF

A partir de uma expressão regular, mostra:

- o **AFN**, pela construção escolhida no seletor **Construção**:
  - **Sipser** (padrão): cria estados só quando precisa (símbolo, união, concatenação e
    fecho de Kleene; `+` e `?` como extensões);
  - **Thompson**, na forma do livro: cada operação cria um novo estado inicial e um novo
    estado final, e o AFN tem um único estado final. Os estados são numerados pela árvore
    da expressão, nível a nível; com `0*1|0` saem os estados `q0`…`q11` do exemplo do
    livro (figuras 4.17 e 4.18);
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

## Lema do bombeamento

A linguagem é o texto do elemento: uma expressão regular ou o nome de uma linguagem
não regular do livro: `0n1n`, `iguais` (tantos 0s quanto 1s), `ww`, `palindromos`,
`quadrados` (1 elevado a n²), `0i1j` (i > j) ou `parenteses`.

- Numa linguagem regular, *p* é o número de estados do AFD mínimo (obtido pelo
  `er-af`). A linha de estados mostra o caminho do AFD sobre *s* e o laço formado
  pelo estado repetido; **Pelo autômato** escolhe essa decomposição.
- Numa linguagem não regular, *p* é livre (de 1 a 10), ou escolhido pelo adversário.
- A tabela analisa todas as decomposições com |y| > 0 e |xy| ≤ p, para i = 0…5, e
  diz se todas são quebradas.

Opções: `data-p`, `data-cadeia`, `data-x`, `data-y` (comprimentos de x e y) e
`data-i`. O `er-af.js` precisa ser carregado antes do `bombeamento.js`.

## CYK

O texto do elemento é a gramática na Forma Normal de Chomsky: uma linha por variável,
alternativas separadas por `|`, com `->` ou `→`; a primeira variável é o símbolo
inicial. Variáveis de um caractere podem vir juntas (`A -> BC`); com nomes maiores,
separe por espaço (`Expr -> Termo Resto`). Só o símbolo inicial pode produzir `ε`.

A tabela segue a notação do livro: a célula P[l, s] tem as variáveis que geram a
subcadeia de comprimento l que começa na posição s, e é desenhada em pirâmide sobre a
cadeia. O passo a passo trata primeiro as produções A → a e depois cada divisão p
de cada subcadeia, destacando as células P[p, s] e P[l−p, s+p] combinadas. Se a
cadeia pertence à linguagem, o simulador mostra as árvores de derivação (até 50; o
total é contado) e destaca na tabela as variáveis da árvore escolhida.

Opções: `data-cadeia` e `data-passo="sim"` (começar no passo a passo, com a tabela
vazia).

## Máquina de Turing

O texto do elemento define a máquina, uma transição por linha, na notação do livro
(`δ(q0, a) = (q1, x, D)`, com `d` ou `delta` no lugar de `δ` se preferir) ou na forma curta `q0, a -> q1, x, D`. Movimentos `E`, `D`
e `P` (também `L`, `R` e `S`); o branco é `_` ou `⊔`. As linhas `inicial:`,
`aceita:`, `rejeita:` e `entrada:` (o alfabeto Σ) são opcionais; `#` começa um
comentário. Q e Γ saem das transições.

Como no livro, a fita é ilimitada nos dois sentidos e, sem transição para o par
(estado, símbolo lido), a máquina para e rejeita. A configuração é mostrada como
⟨u, q, av⟩, com ε quando à esquerda só há brancos. A execução para em `data-limite`
passos (padrão 10000), para tratar máquinas que não param.

Opções: `data-entrada` e `data-limite`.

## MVS

O texto do elemento é o programa, uma instrução por linha. O rótulo vem no início da
linha, antes da instrução (`L1	NADA`, `L1	ENSP`), separado por TAB ou espaços; as
instruções sem rótulo começam com TAB ou espaços. Comentários começam com `#` ou `//`.

A semântica é a do interpretador `mvs.c` do livro: `s` aponta o topo da pilha (−1
com a pilha vazia), `d` é o registrador de base, verdadeiro é 1 e falso é 0, e `DIVI`
faz a divisão inteira. Há as instruções do capítulo 6 e as de subprogramas do
capítulo 8 (`CRVL ARZL CREL CREG CRVI ARMI SVCP ENSP RTSP`), além de `CMDG`, `CMEG`,
`CMAG` e `INVE`. Na pilha, o simulador marca o registro de ativação corrente, o
endereço de retorno e o `d` anterior de cada ativação.

Opções: `data-entrada` (valores para `LEIA`) e `data-limite` (padrão 100000).

## Árvore de ativação

O simulador executa um programa recursivo, registra cada chamada e cada retorno e
mostra, passo a passo, a árvore de ativação (finalizadas, suspensas na pilha, a ativa
e as futuras, pontilhadas, como na figura do capítulo 8), a pilha de registros de
ativação com parâmetros e variáveis locais e o rastro “Entra no / Sai do” do livro.

Programas: `quicksort` (o do livro, com `partition`), `fatorial`, `fibonacci` e
`hanoi`. O texto do elemento (ou `data-entrada`) é a entrada: o vetor do Quicksort
ou o valor de n.

Opções: `data-programa`, `data-entrada` e `data-passo` (número do passo inicial ou
`fim`).

## Tabela LR

O texto do elemento é a gramática: uma linha por variável, alternativas com `|`, com
`->`, `→` ou `::=`; a primeira variável é a inicial. Sem espaços no lado direito,
cada caractere é um símbolo (`E -> +EE`); com espaços, os símbolos são as palavras
(`F -> ( E ) | id`). `ε` é a cadeia vazia e `#` marca o fim da entrada.

Como no livro, o simulador acrescenta S′ → S#, constrói a coleção de estados LR(0)
(e0, e1, … na ordem de TRANSFERE), a tabela SLR(1) com as colunas das variáveis e o
`acc` na coluna `#`, e segue o algoritmo de análise com o “símbolo reduzido”. O
acompanhamento usa a notação da tabela do livro (pilha e0 +2 *3 …). Conflitos ficam
em vermelho na tabela.

Opções: `data-cadeia` e `data-aba` (`tabela`, `estados`, `automato`, `first`,
`analise`).

## Árvore sintática da Simples

O texto do elemento é o programa-fonte. A linguagem é a do capítulo 5 (`lexico.l` e
`sintatico.y`); os operadores `E`, `OU` e `NAO` também valem em minúsculas, e `E` e
`OU` têm a mesma precedência, como no `%left T_E T_OU` do livro. O analisador é
descendente recursivo, com precedência nas expressões, e monta os mesmos nós das
ações semânticas do simulador antigo em Jison (as árvores conferem nos testes, exceto
pela precedência de `E`/`OU`). Mostra os tokens, a árvore (clique num nó para
selecionar o trecho do programa), o DOT e, num erro, a linha, a coluna, o símbolo
encontrado e os esperados.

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
| `data-construcao` | construção do AFN: `sipser` (padrão) ou `thompson` |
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
