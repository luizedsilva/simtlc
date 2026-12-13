/*
 * simtlc — arvore: análise léxica e sintática da linguagem Simples e árvore sintática.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="arvore">
 *   programa exemplo
 *     inteiro a
 *   inicio
 *     leia a
 *     escreva a * 2
 *   fimprograma
 *   </div>
 *
 * O texto do elemento é o programa-fonte. A linguagem é a do capítulo 5 (lexico.l e
 * sintatico.y): os operadores lógicos E, OU e NAO também valem em minúsculas; E e OU
 * têm a mesma precedência, como no %left do sintatico.y. Comentários: // até o fim da linha ou entre barra-asterisco.
 *
 * A árvore tem os mesmos nós das ações semânticas do analisador do livro: programa,
 * declaração variáveis, tipo, lista variáveis, lista comandos, leitura, escrita,
 * repetição, seleção, atribuição, os operadores e as folhas (identificador, número,
 * verdadeiro, falso).
 *
 * Os algoritmos ficam em SimTLC.arvore e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  // =========================================================
  // Léxico
  // =========================================================

  const KEYWORDS = {
    programa: "T_PROG", inicio: "T_INICIO", fimprograma: "T_FIM", leia: "T_LEIA", escreva: "T_ESCREVA",
    se: "T_SE", entao: "T_ENTAO", senao: "T_SENAO", fimse: "T_FIMSE", enquanto: "T_ENQTO", faca: "T_FACA",
    fimenquanto: "T_FIMENQTO", inteiro: "T_INTEIRO", logico: "T_LOGICO", V: "T_V", F: "T_F", div: "T_DIV",
    E: "T_E", OU: "T_OU", NAO: "T_NAO", e: "T_E", ou: "T_OU", nao: "T_NAO",
  };
  const SYMBOLS = [["<-", "T_ATRIB"], ["+", "T_MAIS"], ["-", "T_MENOS"], ["*", "T_VEZES"], [">", "T_MAIOR"], ["<", "T_MENOR"], ["=", "T_IGUAL"], ["(", "T_ABRE"], [")", "T_FECHA"]];

  // Nomes dos tokens nas mensagens, como a função nome_token() do livro.
  const NAMES = {
    T_PROG: "programa", T_INICIO: "inicio", T_FIM: "fimprograma", T_IDENTIF: "identificador", T_LEIA: "leia",
    T_ESCREVA: "escreva", T_ENQTO: "enquanto", T_FACA: "faca", T_FIMENQTO: "fimenquanto", T_SE: "se",
    T_ENTAO: "entao", T_SENAO: "senao", T_FIMSE: "fimse", T_ATRIB: "<-", T_VEZES: "*", T_DIV: "div",
    T_MAIS: "+", T_MENOS: "-", T_MAIOR: ">", T_MENOR: "<", T_IGUAL: "=", T_E: "E", T_OU: "OU", T_V: "V",
    T_F: "F", T_NUMERO: "número", T_NAO: "NAO", T_ABRE: "(", T_FECHA: ")", T_LOGICO: "logico",
    T_INTEIRO: "inteiro", EOF: "fim do arquivo",
  };

  class SimplesError extends Error {
    constructor(kind, msg, tok, extra) {
      super(msg);
      this.kind = kind;
      this.tok = tok;
      Object.assign(this, extra || {});
    }
  }

  function lex(src) {
    const toks = [];
    let i = 0, line = 1, col = 1;
    const adv = (n) => {
      for (let k = 0; k < n; k++) {
        if (src[i] === "\n") { line++; col = 1; } else col++;
        i++;
      }
    };
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { adv(1); continue; }
      if (src.startsWith("//", i)) { while (i < src.length && src[i] !== "\n") adv(1); continue; }
      if (src.startsWith("/*", i)) {
        const end = src.indexOf("*/", i + 2);
        if (end < 0) throw new SimplesError("léxico", "comentário /* sem o */ de fechamento.", { line, col, text: "/*", start: i, end: i + 2 });
        adv(end + 2 - i);
        continue;
      }
      const start = i, l0 = line, c0 = col;
      let m;
      if ((m = /^[a-zA-Z][a-zA-Z0-9]*/.exec(src.slice(i)))) {
        const w = m[0];
        toks.push({ type: KEYWORDS[w] || "T_IDENTIF", text: w, line: l0, col: c0, start, end: start + w.length });
        adv(w.length);
        continue;
      }
      if ((m = /^[0-9]+/.exec(src.slice(i)))) {
        toks.push({ type: "T_NUMERO", text: m[0], line: l0, col: c0, start, end: start + m[0].length });
        adv(m[0].length);
        continue;
      }
      const sym = SYMBOLS.find(([s]) => src.startsWith(s, i));
      if (sym) {
        toks.push({ type: sym[1], text: sym[0], line: l0, col: c0, start, end: start + sym[0].length });
        adv(sym[0].length);
        continue;
      }
      throw new SimplesError("léxico", `símbolo “${c}” desconhecido.`, { line, col, text: c, start, end: start + 1 });
    }
    toks.push({ type: "EOF", text: "", line, col, start: src.length, end: src.length });
    return toks;
  }

  // =========================================================
  // Sintático (descendente recursivo, mesma linguagem do sintatico.y)
  // =========================================================

  const T = {
    PRG: "programa", DVR: "declaração variáveis", TIP: "tipo", LVR: "lista variáveis", LCM: "lista comandos",
    LEI: "leitura", ESC: "escrita", REP: "repetição", SEL: "seleção", ATR: "atribuição",
    MUL: "multiplicação", DIV: "divisão", SOM: "soma", SUB: "subtração", MAI: "compara maior",
    MEN: "compara menor", IGU: "compara igual", CON: "conjunção", DIS: "disjunção",
    IDN: "identificador", NUM: "número", VER: "verdadeiro", FAL: "falso", NAO: "negação",
  };
  // precedência (maior = mais forte), todos associativos à esquerda
  const BIN = {
    T_E: [1, T.CON], T_OU: [1, T.DIS], T_IGUAL: [2, T.IGU], T_MAIOR: [3, T.MAI], T_MENOR: [3, T.MEN],
    T_MAIS: [4, T.SOM], T_MENOS: [4, T.SUB], T_VEZES: [5, T.MUL], T_DIV: [5, T.DIV],
  };
  const TERM_START = ["T_IDENTIF", "T_NUMERO", "T_V", "T_F", "T_NAO", "T_ABRE"];
  const CMD_START = ["T_LEIA", "T_ESCREVA", "T_ENQTO", "T_SE", "T_IDENTIF"];

  function parse(src) {
    const toks = lex(src);
    let p = 0;
    let nid = 0;
    const peek = () => toks[p];
    const node = (tipo, valor, from, to) => ({ id: nid++, tipo, valor: valor || "", filhos: [], start: from, end: to });
    const fail = (expected) => {
      const t = peek();
      const exp = [...new Set(expected)].map((x) => NAMES[x] || x);
      throw new SimplesError("sintático", `símbolo encontrado: ${t.type === "EOF" ? "fim do arquivo" : `“${t.text}”`}; símbolos esperados: ${exp.join(", ")}.`, t, { expected: exp });
    };
    const eat = (type) => {
      if (peek().type !== type) fail([type]);
      return toks[p++];
    };
    const span = (n, a, b) => { n.start = a; n.end = b; return n; };
    const ident = () => {
      const t = eat("T_IDENTIF");
      return node(T.IDN, t.text, t.start, t.end);
    };

    function programa() {
      const t0 = eat("T_PROG");
      const nome = ident();
      const root = node(T.PRG, "", t0.start, 0);
      root.filhos.push(nome);
      if (["T_INTEIRO", "T_LOGICO"].includes(peek().type)) root.filhos.push(declaracoes());
      else if (peek().type !== "T_INICIO") fail(["T_INTEIRO", "T_LOGICO", "T_INICIO"]);
      eat("T_INICIO");
      const cmds = comandos(["T_FIM"]);
      if (cmds) root.filhos.push(cmds);
      const tf = eat("T_FIM");
      if (peek().type !== "EOF") fail(["EOF"]);
      root.end = tf.end;
      return root;
    }
    function declaracoes() {
      const t = toks[p++];
      const tipo = node(T.TIP, t.type === "T_INTEIRO" ? "inteiro" : "logico", t.start, t.end);
      if (peek().type !== "T_IDENTIF") fail(["T_IDENTIF"]);
      const lista = variaveis();
      const d = node(T.DVR, "", t.start, lista.end);
      d.filhos.push(tipo, lista);
      if (["T_INTEIRO", "T_LOGICO"].includes(peek().type)) {
        const resto = declaracoes();
        d.filhos.push(resto);
        d.end = resto.end;
      }
      return d;
    }
    function variaveis() {
      const id = ident();
      const l = node(T.LVR, "", id.start, id.end);
      l.filhos.push(id);
      if (peek().type === "T_IDENTIF") {
        const resto = variaveis();
        l.filhos.push(resto);
        l.end = resto.end;
      }
      return l;
    }
    // lista_comandos: vazio | comando lista_comandos (até um dos símbolos de parada)
    function comandos(stop) {
      if (!CMD_START.includes(peek().type)) {
        if (!stop.includes(peek().type)) fail([...CMD_START, ...stop]);
        return null;
      }
      const c = comando();
      const l = node(T.LCM, "", c.start, c.end);
      l.filhos.push(c);
      const resto = comandos(stop);
      if (resto) { l.filhos.push(resto); l.end = resto.end; }
      return l;
    }
    function comando() {
      const t = peek();
      switch (t.type) {
        case "T_LEIA": {
          p++;
          const id = ident();
          const n = node(T.LEI, "", t.start, id.end);
          n.filhos.push(id);
          return n;
        }
        case "T_ESCREVA": {
          p++;
          const e = expressao();
          const n = node(T.ESC, "", t.start, e.end);
          n.filhos.push(e);
          return n;
        }
        case "T_ENQTO": {
          p++;
          const e = expressao();
          eat("T_FACA");
          const corpo = comandos(["T_FIMENQTO"]);
          const tf = eat("T_FIMENQTO");
          const n = node(T.REP, "", t.start, tf.end);
          n.filhos.push(e);
          if (corpo) n.filhos.push(corpo);
          return n;
        }
        case "T_SE": {
          p++;
          const e = expressao();
          eat("T_ENTAO");
          const c1 = comandos(["T_SENAO"]);
          eat("T_SENAO");
          const c2 = comandos(["T_FIMSE"]);
          const tf = eat("T_FIMSE");
          const n = node(T.SEL, "", t.start, tf.end);
          n.filhos.push(e);
          if (c1) n.filhos.push(c1);
          if (c2) n.filhos.push(c2);
          return n;
        }
        case "T_IDENTIF": {
          const id = ident();
          eat("T_ATRIB");
          const e = expressao();
          const n = node(T.ATR, "", t.start, e.end);
          n.filhos.push(id, e);
          return n;
        }
        default:
          return fail(CMD_START);
      }
    }
    function expressao(minPrec) {
      minPrec = minPrec || 1;
      let left = termo();
      for (;;) {
        const op = BIN[peek().type];
        if (!op || op[0] < minPrec) return left;
        p++;
        const right = expressao(op[0] + 1);
        const n = node(op[1], "", left.start, right.end);
        n.filhos.push(left, right);
        left = n;
      }
    }
    function termo() {
      const t = peek();
      switch (t.type) {
        case "T_IDENTIF": p++; return node(T.IDN, t.text, t.start, t.end);
        case "T_NUMERO": p++; return node(T.NUM, t.text, t.start, t.end);
        case "T_V": p++; return node(T.VER, "V", t.start, t.end);
        case "T_F": p++; return node(T.FAL, "F", t.start, t.end);
        case "T_NAO": {
          p++;
          const x = termo();
          const n = node(T.NAO, "", t.start, x.end);
          n.filhos.push(x);
          return n;
        }
        case "T_ABRE": {
          p++;
          const e = expressao();
          const tf = eat("T_FECHA");
          return span(e, e.start, e.end) && Object.assign(e, { paren: [t.start, tf.end] });
        }
        default:
          return fail(TERM_START);
      }
    }

    const tree = programa();
    return { tree, tokens: toks, count: nid };
  }

  // =========================================================
  // Saída
  // =========================================================

  function count(n) { return n ? 1 + n.filhos.reduce((s, f) => s + count(f), 0) : 0; }
  function height(n) { return n.filhos.length ? 1 + Math.max(...n.filhos.map(height)) : 0; }

  // forma textual parentetizada, útil nos testes: soma(identificador[a], número[2])
  function show(n) {
    const head = n.valor ? `${n.tipo}[${n.valor}]` : n.tipo;
    return n.filhos.length ? `${head}(${n.filhos.map(show).join(", ")})` : head;
  }

  function toDot(tree) {
    const q = (s) => JSON.stringify(s);
    const lines = [
      "digraph AS {",
      '  graph [bgcolor="transparent", pad="0.15", nodesep="0.18", ranksep="0.32", ordering="out"];',
      '  node [shape=box, style="rounded,filled", fillcolor="white", color="#57606a", fontname="Helvetica", fontsize=11, height=0.3, margin="0.08,0.03"];',
      '  edge [color="#57606a", arrowsize=0.6];',
    ];
    (function visit(n) {
      const leaf = !n.filhos.length && n.valor;
      const label = n.valor ? `${n.tipo}\n${n.valor}` : n.tipo;
      lines.push(`  n${n.id} [label=${q(label)}, class="as-${n.id}"${leaf ? ', fillcolor="#dafbe1", color="#1a7f37"' : ""}];`);
      for (const f of n.filhos) { visit(f); lines.push(`  n${n.id} -> n${f.id};`); }
    })(tree);
    lines.push("}");
    return lines.join("\n");
  }

  const algorithms = { lex, parse, toDot, show, count, height, NAMES, T };

  const EXAMPLES = {
    maior: {
      title: "maior de dois",
      text: `programa maior
  inteiro a b
inicio
  leia a
  leia b
  se a > b
    entao escreva a
    senao escreva b
  fimse
fimprograma`,
    },
    repete: {
      title: "laços (repete)",
      text: `programa repete
  inteiro i j
inicio
  i <- 1
  enquanto i < 10 faca
    j <- 1
    enquanto j < 10 faca
      escreva i + j
      j <- j + 1
    fimenquanto
    i <- i + 1
  fimenquanto
fimprograma`,
    },
    expressao: {
      title: "expressões",
      text: `programa expr
  inteiro a b
  logico x
inicio
  a <- 10
  b <- 2 * (a + 30) - a
  x <- a > b E NAO (b = 0) OU F
  escreva b div 3
fimprograma`,
    },
    erro: {
      title: "com erro",
      text: `programa erro
  inteiro a
inicio
  leia a
  se a > 0 entao
    escreva a
  fimse
fimprograma`,
    },
  };

  // =========================================================
  // Interface
  // =========================================================

  function mountArvore(target, opts) {
    const { el, button, tabs } = global.SimTLC.ui;
    const root = el("div", "simtlc-root");

    const top = el("div", "simtlc-toolbar simtlc-cyk-top");
    const sLabel = el("label", "simtlc-label simtlc-grammar", "Programa na linguagem Simples");
    const src = el("textarea", "simtlc-text simtlc-mono");
    src.spellcheck = false;
    src.wrap = "off";
    const initial = opts.text || EXAMPLES.maior.text;
    src.value = initial;
    src.rows = Math.min(16, Math.max(6, initial.split("\n").length + 1));
    sLabel.append(src);
    top.append(sLabel);

    const status = el("div", "simtlc-at-msg");
    status.setAttribute("aria-live", "polite");

    const body = el("div", "simtlc-panel");
    const tb = tabs([["arvore", "Árvore sintática"], ["tokens", "Tokens"], ["dot", "DOT"]]);
    const pTree = el("div", "simtlc-diagram simtlc-as-tree");
    const pTok = el("div", "simtlc-mvs-list simtlc-as-tokens");
    const pDot = el("pre", "simtlc-at-code simtlc-mono");
    const panes = { arvore: pTree, tokens: pTok, dot: pDot };
    const paneBox = el("div", "simtlc-mt-panes");
    paneBox.append(pTree, pTok, pDot);
    const sel = el("div", "simtlc-as-sel simtlc-mono");
    body.append(tb.bar, paneBox, sel);
    root.append(top, status, body);
    target.appendChild(root);

    let res = null;
    let renderId = 0;
    const byId = new Map();

    function selectRange(a, b) {
      src.focus({ preventScroll: true });
      src.setSelectionRange(a, b);
    }

    async function build() {
      const id = ++renderId;
      status.className = "simtlc-at-msg";
      sel.textContent = "";
      pTok.textContent = "";
      byId.clear();
      let tokens = null;
      try {
        tokens = lex(src.value);
        res = parse(src.value);
      } catch (e) {
        res = null;
        status.className += " simtlc-no";
        const where = e.tok ? `linha ${e.tok.line}, coluna ${e.tok.col}: ` : "";
        status.textContent = `✗ Erro ${e.kind || ""} — ${where}${e.message}`;
        drawTokens(tokens, e.tok);
        pDot.textContent = "";
        pTree.textContent = "";
        if (e.tok) markError(e.tok);
        return;
      }
      clearError();
      status.className += " simtlc-ok";
      status.textContent = `✓ Programa sintaticamente correto: ${res.tokens.length - 1} tokens, árvore com ${count(res.tree)} nós e altura ${height(res.tree)}. Clique num nó para ver o trecho do programa correspondente.`;
      drawTokens(res.tokens);
      const dot = toDot(res.tree);
      pDot.textContent = dot;
      (function index(n) { byId.set(n.id, n); n.filhos.forEach(index); })(res.tree);
      try {
        const svg = await global.SimTLC.graphviz(dot);
        if (id !== renderId) return;
        pTree.textContent = "";
        pTree.append(svg);
        for (const g of svg.querySelectorAll("g.node")) {
          const m = /as-(\d+)/.exec(g.getAttribute("class") || "");
          if (!m) continue;
          g.style.cursor = "pointer";
          g.addEventListener("click", () => pick(svg, +m[1]));
        }
      } catch (e) {
        if (id === renderId) pTree.textContent = "Não foi possível desenhar a árvore: " + e.message;
      }
    }

    function pick(svg, id) {
      for (const g of svg.querySelectorAll(".simtlc-on")) g.classList.remove("simtlc-on");
      const g = svg.querySelector(".as-" + id);
      if (g) g.classList.add("simtlc-on");
      const n = byId.get(id);
      const a = n.paren ? n.paren[0] : n.start, b = n.paren ? n.paren[1] : n.end;
      sel.textContent = "";
      sel.append(el("b", "", n.tipo + (n.valor ? ` [${n.valor}]` : "") + ": "), document.createTextNode(src.value.slice(a, b).replace(/\s+/g, " ")));
      selectRange(a, b);
    }

    function drawTokens(tokens, errTok) {
      pTok.textContent = "";
      if (!tokens) {
        if (errTok) pTok.append(el("p", "simtlc-help", "A análise léxica parou no símbolo desconhecido."));
        return;
      }
      const t = el("table", "simtlc-mvs-table");
      const h = el("tr");
      for (const x of ["#", "linha", "lexema", "token"]) h.append(el("th", "", x));
      t.append(h);
      tokens.forEach((k, i) => {
        if (k.type === "EOF") return;
        const tr = el("tr", errTok && errTok.start === k.start ? "simtlc-as-errrow" : "");
        tr.append(el("td", "simtlc-mvs-addr", String(i + 1)), el("td", "simtlc-mvs-addr", String(k.line)), el("td", "", k.text), el("td", "simtlc-mvs-tag", k.type));
        tr.addEventListener("click", () => selectRange(k.start, k.end));
        tr.style.cursor = "pointer";
        t.append(tr);
      });
      pTok.append(t);
    }

    function markError() { src.classList.add("simtlc-invalid"); }
    function clearError() { src.classList.remove("simtlc-invalid"); }

    let debounce = null;
    src.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(build, 500); });
    src.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); src.setRangeText("  ", src.selectionStart, src.selectionEnd, "end"); }
    });
    tb.onChange((id) => { for (const p in panes) panes[p].hidden = p !== id; });
    tb.select("arvore");

    build();
    return { build, setProgram(text) { src.value = text; build(); }, get result() { return res; } };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.arvore = Object.assign(algorithms, { EXAMPLES });
  if (global.SimTLC.register) global.SimTLC.register("arvore", mountArvore);
})(typeof window !== "undefined" ? window : globalThis);
