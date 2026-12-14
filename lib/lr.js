/*
 * simtlc — lr: construção da tabela de análise SLR(1) e análise LR passo a passo.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="lr" data-cadeia="+*a+baa">
 *   E -> +EE | *EE | a | b
 *   </div>
 *
 * O texto do elemento é a gramática: uma linha por variável, alternativas separadas por
 * |, com ->, → ou ::=. A primeira variável é o símbolo inicial; as variáveis são os
 * símbolos que aparecem à esquerda. Sem espaços no lado direito, cada caractere é um
 * símbolo (E -> +EE); com espaços, os símbolos são as palavras (E -> E + T | id).
 * ε (ou uma alternativa vazia) é a cadeia vazia. # é reservado: marca o fim da entrada.
 *
 * Segue o livro: gramática aumentada S' -> S#, coleção de estados LR(0) e0, e1, …
 * (FECHO e TRANSFERE, na ordem em que os símbolos aparecem nos itens), tabela SLR(1)
 * com as colunas das variáveis (TRANSFERE) e dos terminais (ei, rj, acc), e o algoritmo
 * de análise com a variável “símbolo reduzido”.
 *
 * A sentença pode vir com ou sem espaços: sem espaços, é separada nos terminais da
 * gramática (o terminal mais longo em cada posição). Um seletor oferece as gramáticas
 * de exemplo (EXAMPLES).
 *
 * Opções (atributos data-*):
 *   cadeia   sentença a analisar (sem o #)
 *   aba      aba inicial: tabela | estados | automato | first | analise
 *
 * Os algoritmos ficam em SimTLC.lr e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  const END = "#";
  const EPS = "ε";

  // =========================================================
  // Gramática
  // =========================================================

  function parseGrammar(text) {
    const raw = [];
    String(text).split("\n").forEach((line, k) => {
      const t = line.replace(/\s+(#|\/\/)\s.*$/, "").trim();
      if (!t) return;
      const m = t.match(/^(\S+)\s*(?:->|→|::=)\s*(.*)$/);
      if (!m) throw new Error(`linha ${k + 1}: use A -> α | β.`);
      raw.push({ lhs: m[1], alts: m[2].split("|").map((s) => s.trim()), line: k + 1 });
    });
    if (!raw.length) throw new Error("a gramática está vazia.");
    const spaced = raw.some((r) => r.alts.some((a) => /\s/.test(a)));
    const nonterminals = [];
    for (const r of raw) if (!nonterminals.includes(r.lhs)) nonterminals.push(r.lhs);
    const productions = [];
    const terminals = [];
    for (const r of raw) {
      for (const alt of r.alts) {
        let rhs = alt === "" || alt === EPS ? [] : spaced ? alt.split(/\s+/) : [...alt];
        rhs = rhs.filter((s) => s !== EPS);
        for (const s of rhs) {
          if (s === END) throw new Error(`linha ${r.line}: # é reservado para o fim da entrada.`);
          if (!nonterminals.includes(s) && !terminals.includes(s)) terminals.push(s);
        }
        productions.push({ lhs: r.lhs, rhs, line: r.line });
      }
    }
    const start = nonterminals[0];
    let aug = start + "'";
    while (nonterminals.includes(aug) || terminals.includes(aug)) aug += "'";
    return {
      start, aug, spaced, nonterminals, terminals,
      // produção 0: S' -> S # ; as do usuário são 1, 2, …
      productions: [{ lhs: aug, rhs: [start, END] }, ...productions],
    };
  }

  function firstFollow(g) {
    const FIRST = {};
    const nullable = new Set();
    for (const A of g.nonterminals) FIRST[A] = new Set();
    const firstSeq = (seq) => {
      const out = new Set();
      for (const X of seq) {
        if (!g.nonterminals.includes(X)) { out.add(X); return { set: out, nullable: false }; }
        FIRST[X].forEach((a) => out.add(a));
        if (!nullable.has(X)) return { set: out, nullable: false };
      }
      return { set: out, nullable: true };
    };
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of g.productions.slice(1)) {
        const f = firstSeq(p.rhs);
        for (const a of f.set) if (!FIRST[p.lhs].has(a)) { FIRST[p.lhs].add(a); changed = true; }
        if (f.nullable && !nullable.has(p.lhs)) { nullable.add(p.lhs); changed = true; }
      }
    }
    const FOLLOW = {};
    for (const A of g.nonterminals) FOLLOW[A] = new Set();
    FOLLOW[g.start].add(END);
    changed = true;
    while (changed) {
      changed = false;
      for (const p of g.productions.slice(1)) {
        p.rhs.forEach((B, i) => {
          if (!g.nonterminals.includes(B)) return;
          const f = firstSeq(p.rhs.slice(i + 1));
          const add = [...f.set];
          if (f.nullable) add.push(...FOLLOW[p.lhs]);
          for (const a of add) if (!FOLLOW[B].has(a)) { FOLLOW[B].add(a); changed = true; }
        });
      }
    }
    return { FIRST, FOLLOW, nullable, firstSeq };
  }

  // =========================================================
  // Coleção LR(0)
  // =========================================================

  const key = (it) => it.p + "." + it.d;

  function closure(g, items) {
    const out = items.slice();
    const seen = new Set(out.map(key));
    for (let k = 0; k < out.length; k++) {
      const X = g.productions[out[k].p].rhs[out[k].d];
      if (!X || !g.nonterminals.includes(X)) continue;
      g.productions.forEach((p, i) => {
        if (p.lhs !== X || i === 0) return;
        const it = { p: i, d: 0 };
        if (!seen.has(key(it))) { seen.add(key(it)); out.push(it); }
      });
    }
    return out;
  }

  function transfer(g, items, X) {
    const kernel = items.filter((it) => g.productions[it.p].rhs[it.d] === X).map((it) => ({ p: it.p, d: it.d + 1 }));
    return kernel.length ? { kernel, items: closure(g, kernel) } : null;
  }

  function collection(g) {
    const sig = (kernel) => kernel.map(key).sort().join(" ");
    const k0 = [{ p: 0, d: 0 }];
    const states = [{ kernel: k0, items: closure(g, k0), from: null }];
    const index = new Map([[sig(k0), 0]]);
    const trans = [];
    for (let s = 0; s < states.length; s++) {
      trans[s] = {};
      const order = [];
      for (const it of states[s].items) {
        const X = g.productions[it.p].rhs[it.d];
        if (X && X !== END && !order.includes(X)) order.push(X);
      }
      for (const X of order) {
        const t = transfer(g, states[s].items, X);
        const k = sig(t.kernel);
        if (!index.has(k)) {
          index.set(k, states.length);
          states.push({ kernel: t.kernel, items: t.items, from: [s, X] });
        }
        trans[s][X] = index.get(k);
      }
    }
    return { states, trans };
  }

  // =========================================================
  // Tabela SLR(1)
  // =========================================================

  // Célula: lista de ações {t:"e", to} | {t:"r", p} | {t:"acc"}; mais de uma = conflito.
  function buildTable(g, C, FOLLOW) {
    const cols = [...g.nonterminals, ...g.terminals, END];
    const T = C.states.map(() => Object.fromEntries(cols.map((c) => [c, []])));
    const add = (s, X, a) => {
      const cell = T[s][X];
      if (!cell.some((b) => b.t === a.t && b.to === a.to && b.p === a.p)) cell.push(a);
    };
    C.states.forEach((st, s) => {
      for (const X in C.trans[s]) add(s, X, { t: "e", to: C.trans[s][X] });
      for (const it of st.items) {
        const p = g.productions[it.p];
        if (it.p === 0 && it.d === 1) add(s, END, { t: "acc" });
        if (it.d < p.rhs.length || it.p === 0) continue;
        for (const a of FOLLOW[p.lhs]) add(s, a, { t: "r", p: it.p });
      }
    });
    const conflicts = [];
    T.forEach((row, s) => cols.forEach((c) => {
      const cell = row[c];
      if (cell.length > 1) conflicts.push({ state: s, symbol: c, kind: cell.some((a) => a.t === "e") ? "empilha/reduz" : "reduz/reduz", actions: cell });
    }));
    return { cols, T, conflicts };
  }

  function analyze(text) {
    const g = parseGrammar(text);
    const ff = firstFollow(g);
    const C = collection(g);
    const table = buildTable(g, C, ff.FOLLOW);
    return { g, ff, C, table };
  }

  // =========================================================
  // Análise de uma sentença (algoritmo do livro)
  // =========================================================

  // Separa a sentença nos terminais da gramática. Os espaços separam símbolos; um trecho
  // sem espaços que não é terminal é dividido pelo terminal mais longo que casa em cada
  // posição (com S -> a S c, "aabcc" vira a a b c c). Um resto que não casa com nenhum
  // terminal fica como está, para a análise apontar o erro.
  function tokenize(g, text) {
    const s = String(text).trim().replace(/\s*#\s*$/, "");
    if (!s) return [];
    const pieces = g.spaced || /\s/.test(s) ? s.split(/\s+/) : [...s];
    const terms = [...g.terminals].sort((a, b) => b.length - a.length);
    const out = [];
    for (const piece of pieces) {
      if (g.terminals.includes(piece)) { out.push(piece); continue; }
      let i = 0;
      while (i < piece.length) {
        const t = terms.find((x) => x.length && piece.startsWith(x, i));
        if (!t) { out.push(piece.slice(i)); break; }
        out.push(t);
        i += t.length;
      }
    }
    return out;
  }

  // Passos: { stack:[{sym,state}], reduced, ip, cell:{state,symbol}, action, note, prod? }
  function parse(A, sentence, limit) {
    const { g, table } = A;
    const input = [...tokenize(g, sentence), END];
    const stack = [{ sym: null, state: 0 }];
    let ip = 0;
    let reduced = null;
    const steps = [];
    const reductions = [];
    limit = limit || 5000;
    for (let n = 0; n < limit; n++) {
      const top = stack[stack.length - 1].state;
      const s = reduced !== null ? reduced : input[ip];
      const step = { stack: stack.map((x) => Object.assign({}, x)), reduced, ip, cell: { state: top, symbol: s } };
      steps.push(step);
      if (reduced === null && !g.terminals.includes(s) && s !== END) {
        step.action = "erro";
        step.note = `“${s}” não é um terminal da gramática.`;
        return { input, steps, accepted: false, reductions };
      }
      const cell = table.T[top][s] || [];
      if (!cell.length) {
        step.action = "erro";
        step.note = `Tabela[e${top}, ${s}] está vazia: erro sintático.`;
        return { input, steps, accepted: false, reductions };
      }
      const a = cell[0];
      if (a.t === "acc") {
        step.action = "acc";
        step.note = "Sentença aceita.";
        return { input, steps, accepted: true, reductions };
      }
      if (a.t === "e") {
        step.action = "e" + a.to;
        step.note = reduced !== null
          ? `Tabela[e${top}, ${s}] = e${a.to}: empilha ${s} com o estado e${a.to}.`
          : `Tabela[e${top}, ${s}] = e${a.to}: desloca ${s} e empilha o estado e${a.to}.`;
        stack.push({ sym: s, state: a.to });
        if (reduced !== null) reduced = null;
        else ip++;
      } else {
        const p = g.productions[a.p];
        step.action = "r" + a.p;
        step.prod = a.p;
        step.note = `Tabela[e${top}, ${s}] = r${a.p}: reduz por ${prodText(g, a.p)}, desempilhando ${p.rhs.length} estado${p.rhs.length === 1 ? "" : "s"}.`;
        stack.length -= p.rhs.length;
        reduced = p.lhs;
        reductions.push(a.p);
      }
      if (cell.length > 1) step.note += " (célula com conflito: usada a primeira ação)";
    }
    return { input, steps, accepted: false, reductions, limit: true };
  }

  // Derivação mais à direita, a partir das reduções em ordem inversa.
  function derivation(A, reductions) {
    const { g } = A;
    let form = [g.start];
    const out = [{ form: form.slice(), p: null }];
    for (let k = reductions.length - 1; k >= 0; k--) {
      const p = g.productions[reductions[k]];
      let pos = -1;
      for (let j = form.length - 1; j >= 0; j--) if (g.nonterminals.includes(form[j])) { pos = j; break; }
      if (pos < 0 || form[pos] !== p.lhs) return out;
      form = [...form.slice(0, pos), ...p.rhs, ...form.slice(pos + 1)];
      out.push({ form: form.slice(), p: reductions[k] });
    }
    return out;
  }

  const join = (g, syms) => syms.join(g.spaced ? " " : "");
  function prodText(g, i) {
    const p = g.productions[i];
    return `${p.lhs} → ${p.rhs.length ? join(g, p.rhs) : EPS}`;
  }
  function itemText(g, it) {
    const p = g.productions[it.p];
    const a = p.rhs.slice(0, it.d), b = p.rhs.slice(it.d);
    const sp = g.spaced ? " " : "";
    return `${p.lhs} → ${join(g, a)}${a.length ? sp : ""}•${b.length ? sp : ""}${join(g, b)}`;
  }
  const actionText = (a) => (a.t === "e" ? "e" + a.to : a.t === "r" ? "r" + a.p : "acc");

  function toDot(A) {
    const { g, C } = A;
    const esc = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const lines = [
      "digraph LR {",
      '  graph [rankdir=LR, bgcolor="transparent", pad="0.15", nodesep="0.25", ranksep="0.45"];',
      '  node [shape=box, style="rounded,filled", fillcolor="white", color="#1f2328", fontname="Helvetica", fontsize=10, margin="0.1,0.05"];',
      '  edge [color="#1f2328", fontname="Helvetica", fontsize=11, arrowsize=0.7];',
    ];
    C.states.forEach((st, s) => {
      const items = st.items.map((it) => esc(itemText(g, it)) + "\\l").join("");
      const acc = st.items.some((it) => it.p === 0 && it.d === 1);
      const red = st.items.some((it) => it.p !== 0 && it.d === g.productions[it.p].rhs.length);
      lines.push(`  s${s} [label="e${s}\\n${items}", class="st-${s}"${acc ? ', penwidth=2.2' : red ? ', fillcolor="#f6f8fa"' : ""}];`);
    });
    C.trans.forEach((t, s) => {
      for (const X in t) lines.push(`  s${s} -> s${t[X]} [label="${esc(X)}"${g.nonterminals.includes(X) ? ', style=dashed' : ""}];`);
    });
    lines.push("}");
    return lines.join("\n");
  }

  const algorithms = { END, parseGrammar, firstFollow, closure, transfer, collection, buildTable, analyze, tokenize, parse, derivation, prodText, itemText, actionText, toDot };

  const EXAMPLES = {
    prefixa: { title: "prefixa (livro)", text: "E -> +EE | *EE | a | b", cadeia: "+*a+baa" },
    listas: { title: "listas", text: "S -> a | [L]\nL -> S | L,S", cadeia: "[a,[a,a]]" },
    expressoes: { title: "expressões", text: "E -> E+T | T\nT -> T*F | F\nF -> (E) | a", cadeia: "a+a*(a+a)" },
    ids: { title: "expressões com id", text: "E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id", cadeia: "id + id * id" },
    conflito: { title: "ambígua (conflito)", text: "E -> E+E | E*E | a", cadeia: "a+a*a" },
  };

  // =========================================================
  // Interface
  // =========================================================

  function mountLr(target, opts) {
    const { el, button, tabs } = global.SimTLC.ui;
    const root = el("div", "simtlc-root");

    const top = el("div", "simtlc-toolbar simtlc-cyk-top");
    const gLabel = el("label", "simtlc-label simtlc-grammar", "Gramática (A -> α | β; a primeira variável é a inicial)");
    const gram = el("textarea", "simtlc-text simtlc-mono");
    gram.spellcheck = false;
    gram.wrap = "off";
    const initial = (opts.text || EXAMPLES.prefixa.text).replace(/^[ \t]+/gm, "");
    gram.value = initial;
    gram.rows = Math.min(8, Math.max(3, initial.split("\n").length + 1));
    gLabel.append(gram);
    const side = el("div", "simtlc-cyk-side");
    const exLabel = el("label", "simtlc-label", "Exemplo");
    const exSel = el("select", "simtlc-input simtlc-select");
    exSel.append(new Option("— gramática do texto —", ""));
    for (const [id, ex] of Object.entries(EXAMPLES)) exSel.append(new Option(ex.title, id));
    exLabel.append(exSel);
    const sLabel = el("label", "simtlc-label", "Sentença (o # é acrescentado)");
    const sent = el("input", "simtlc-input simtlc-mono");
    sent.spellcheck = false;
    sent.setAttribute("autocomplete", "off");
    sent.value = opts.cadeia != null ? opts.cadeia : (opts.text ? "" : EXAMPLES.prefixa.cadeia);
    sLabel.append(sent);
    side.append(exLabel, sLabel);
    // o seletor mostra o exemplo quando a gramática é a de um deles
    const norm = (t) => t.replace(/[ \t]+/g, " ").trim();
    function syncExample() {
      const id = Object.keys(EXAMPLES).find((k) => norm(EXAMPLES[k].text) === norm(gram.value));
      exSel.value = id || "";
      exSel.options[0].text = id ? "— gramática do texto —" : "— gramática editada —";
    }
    top.append(gLabel, side);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const body = el("div", "simtlc-panel");
    const summary = el("div", "simtlc-lr-summary");
    const tb = tabs([["tabela", "Tabela LR"], ["estados", "Estados"], ["automato", "Autômato"], ["first", "FIRST / FOLLOW"], ["analise", "Análise"]]);
    const pTab = el("div", "simtlc-tablehost");
    const pStates = el("div", "simtlc-lr-states");
    const pAuto = el("div", "simtlc-diagram");
    const pFirst = el("div", "simtlc-tablehost");
    const pAna = el("div", "simtlc-lr-ana");
    const panes = { tabela: pTab, estados: pStates, automato: pAuto, first: pFirst, analise: pAna };
    const paneBox = el("div", "simtlc-mt-panes");
    paneBox.append(pTab, pStates, pAuto, pFirst, pAna);
    body.append(summary, tb.bar, paneBox);
    root.append(top, error, body);
    target.appendChild(root);

    // análise
    const ctl = el("div", "simtlc-steps simtlc-wrap");
    const bFirst = button("⏮", "simtlc-small", "Voltar ao início");
    const bPrev = button("◀", "simtlc-small", "Passo anterior");
    const bNext = button("▶", "simtlc-small", "Próximo passo");
    const bEnd = button("⏭", "simtlc-small", "Ir ao fim da análise");
    const counter = el("span", "simtlc-help");
    ctl.append(bFirst, bPrev, bNext, bEnd, counter);
    const note = el("div", "simtlc-at-msg");
    note.setAttribute("aria-live", "polite");
    const traceHost = el("div", "simtlc-tablehost simtlc-lr-tracehost");
    const deriv = el("details", "simtlc-lr-deriv");
    pAna.append(ctl, note, traceHost, deriv);

    let A = null;
    let run = null;
    let k = 0;
    let svg = null;
    let renderId = 0;

    function sym(s) { return s; }

    function load() {
      syncExample();
      error.hidden = true;
      try {
        A = analyze(gram.value);
      } catch (e) {
        A = null;
        error.textContent = "Erro: " + e.message;
        error.hidden = false;
      }
      drawSummary();
      drawTable();
      drawStates();
      drawFirst();
      drawAutomaton();
      parseSentence();
    }

    function parseSentence() {
      run = A ? parse(A, sent.value) : null;
      k = 0;
      renderAnalysis();
    }

    function drawSummary() {
      summary.textContent = "";
      if (!A) return;
      const { g, C, table } = A;
      const pl = el("div", "simtlc-lr-prods simtlc-mono");
      g.productions.forEach((p, i) => pl.append(el("span", i === 0 ? "simtlc-help" : "", `(${i}) ${prodText(g, i)}`)));
      summary.append(pl);
      const info = el("div", "simtlc-help", `${C.states.length} estados LR(0). `);
      if (table.conflicts.length) {
        const c = el("span", "simtlc-lr-conflict-msg", `${table.conflicts.length} conflito${table.conflicts.length > 1 ? "s" : ""} na tabela SLR(1): ` +
          table.conflicts.map((x) => `e${x.state} com ${x.symbol} (${x.kind})`).join("; ") + ". A gramática não é SLR(1).");
        info.append(c);
      } else info.append(document.createTextNode("Tabela SLR(1) sem conflitos."));
      summary.append(info);
    }

    function drawTable() {
      pTab.textContent = "";
      if (!A) return;
      const { table } = A;
      const t = el("table", "simtlc-table simtlc-lr-table");
      const h = el("tr");
      h.append(el("th", "", "Estado"));
      for (const c of table.cols) h.append(el("th", "simtlc-mono" + (A.g.nonterminals.includes(c) ? " simtlc-lr-nt" : ""), c));
      t.append(h);
      table.T.forEach((row, s) => {
        const tr = el("tr");
        tr.append(el("th", "simtlc-mono", "e" + s));
        for (const c of table.cols) {
          const cell = row[c];
          const td = el("td", "simtlc-mono" + (cell.length > 1 ? " simtlc-lr-conflict" : "") + (A.g.nonterminals.includes(c) ? " simtlc-lr-nt" : ""), cell.map(actionText).join(" / "));
          td.dataset.k = s + "\u0000" + c;
          tr.append(td);
        }
        t.append(tr);
      });
      pTab.append(t);
      pTab.append(el("p", "simtlc-help", "ei: desloca (ou, nas colunas das variáveis, transfere) e empilha o estado ei; rj: reduz pela produção j; acc: aceita; vazio: erro. Reduções nos símbolos de FOLLOW (SLR(1))."));
    }

    function drawStates() {
      pStates.textContent = "";
      if (!A) return;
      const { g, C } = A;
      C.states.forEach((st, s) => {
        const box = el("div", "simtlc-lr-state");
        box.dataset.s = s;
        const head = el("div", "simtlc-lr-shead");
        head.append(el("b", "", "e" + s));
        if (st.from) head.append(el("span", "simtlc-help", ` = TRANSFERE(e${st.from[0]}, ${st.from[1]})`));
        else head.append(el("span", "simtlc-help", ` = FECHO({${itemText(g, { p: 0, d: 0 })}})`));
        box.append(head);
        const kernel = new Set(st.kernel.map(key));
        for (const it of st.items) {
          const p = g.productions[it.p];
          const done = it.d === p.rhs.length || (it.p === 0 && it.d === 1);
          box.append(el("div", "simtlc-mono simtlc-lr-item" + (kernel.has(key(it)) ? "" : " simtlc-lr-closure") + (done ? " simtlc-lr-done" : ""), itemText(g, it)));
        }
        const tr = Object.entries(C.trans[s]);
        if (tr.length) box.append(el("div", "simtlc-help simtlc-lr-trans", tr.map(([X, d]) => `${X} → e${d}`).join("   ")));
        pStates.append(box);
      });
      pStates.append(el("p", "simtlc-help", "Em cada estado, os itens em cinza foram acrescentados pelo FECHO; em negrito, os itens completos (reduções)."));
    }

    function drawFirst() {
      pFirst.textContent = "";
      if (!A) return;
      const { g, ff } = A;
      const t = el("table", "simtlc-table");
      const h = el("tr");
      for (const x of ["Variável", "FIRST", "FOLLOW"]) h.append(el("th", "", x));
      t.append(h);
      for (const X of g.nonterminals) {
        const tr = el("tr");
        const f = [...ff.FIRST[X]];
        if (ff.nullable.has(X)) f.push(EPS);
        tr.append(el("th", "simtlc-mono", X), el("td", "simtlc-mono", "{ " + f.join(", ") + " }"), el("td", "simtlc-mono", "{ " + [...ff.FOLLOW[X]].join(", ") + " }"));
        t.append(tr);
      }
      pFirst.append(t);
    }

    async function drawAutomaton() {
      const id = ++renderId;
      svg = null;
      pAuto.textContent = "";
      if (!A) return;
      try {
        const node = await global.SimTLC.graphviz(toDot(A));
        if (id !== renderId) return;
        pAuto.textContent = "";
        pAuto.append(node);
        pAuto.append(el("p", "simtlc-help", "Arestas cheias: terminais (deslocamentos); tracejadas: variáveis (transferências após uma redução). Borda grossa: estado de aceitação; fundo cinza: estado com redução."));
        svg = node;
        highlight();
      } catch (e) {
        if (id === renderId) pAuto.textContent = "Não foi possível desenhar o autômato: " + e.message;
      }
    }

    function stackHTML(stack) {
      const span = el("span", "simtlc-mono");
      stack.forEach((x, i) => {
        if (i) span.append(" ");
        if (x.sym === null) { span.append("e"); span.append(el("sub", "", "0")); }
        else { span.append(x.sym); span.append(el("sub", "", String(x.state))); }
      });
      return span;
    }

    function inputHTML(input, ip, underline) {
      const span = el("span", "simtlc-mono");
      input.slice(ip).forEach((s, i) => {
        if (i && A.g.spaced) span.append(" ");
        span.append(i === 0 && underline ? el("u", "", s) : s);
      });
      return span;
    }

    function renderAnalysis() {
      traceHost.textContent = "";
      note.textContent = "";
      counter.textContent = "";
      deriv.textContent = "";
      deriv.hidden = true;
      for (const b of [bFirst, bPrev, bNext, bEnd]) b.disabled = !run;
      if (!run) { highlight(); return; }
      const last = run.steps.length - 1;
      bFirst.disabled = bPrev.disabled = k === 0;
      bNext.disabled = bEnd.disabled = k === last;
      counter.textContent = `passo ${k} de ${last}`;
      const st = run.steps[k];
      note.textContent = st.note;
      note.className = "simtlc-at-msg" + (st.action === "acc" ? " simtlc-ok" : st.action === "erro" ? " simtlc-no" : "");

      const t = el("table", "simtlc-table simtlc-lr-trace");
      const h = el("tr");
      for (const x of ["Passo", "Pilha", "Símbolo reduzido", "Cadeia de entrada", "Ação"]) h.append(el("th", "", x));
      t.append(h);
      for (let i = 0; i <= k; i++) {
        const s = run.steps[i];
        const tr = el("tr", i === k ? "simtlc-selected" : "");
        const red = el("td", "simtlc-mono");
        if (s.reduced !== null) red.append(el("u", "", s.reduced));
        tr.append(el("td", "", String(i)));
        const tdS = el("td");
        tdS.append(stackHTML(s.stack));
        const tdI = el("td");
        tdI.append(inputHTML(run.input, s.ip, s.reduced === null));
        tr.append(tdS, red, tdI, el("td", "simtlc-mono" + (s.action === "erro" ? " simtlc-lr-err" : ""), s.action));
        tr.addEventListener("click", () => { k = i; renderAnalysis(); });
        t.append(tr);
      }
      traceHost.append(t);
      const sel = t.querySelector(".simtlc-selected");
      if (sel && tb.current() === "analise") traceHost.scrollTop = sel.offsetTop - traceHost.clientHeight + sel.offsetHeight * 2;

      if (k === last && run.accepted) {
        deriv.hidden = false;
        deriv.open = true;
        deriv.append(el("summary", "", "Derivação mais à direita (reduções em ordem inversa)"));
        const d = derivation(A, run.reductions);
        const box = el("div", "simtlc-mono simtlc-lr-dlist");
        d.forEach((x, i) => {
          box.append(el("div", "", (i ? "⇒ " : "   ") + join(A.g, x.form) + (x.p ? `   (${x.p})` : "")));
        });
        deriv.append(box);
      }
      highlight();
    }

    function highlight() {
      for (const td of pTab.querySelectorAll(".simtlc-lr-cur")) td.classList.remove("simtlc-lr-cur");
      for (const b of pStates.querySelectorAll(".simtlc-lr-cur")) b.classList.remove("simtlc-lr-cur");
      if (svg) for (const g of svg.querySelectorAll(".simtlc-on")) g.classList.remove("simtlc-on");
      if (!run || !A) return;
      const st = run.steps[k];
      const td = pTab.querySelector(`td[data-k="${CSS.escape(st.cell.state + "\u0000" + st.cell.symbol)}"]`);
      if (td) td.classList.add("simtlc-lr-cur");
      const box = pStates.querySelector(`[data-s="${st.cell.state}"]`);
      if (box) box.classList.add("simtlc-lr-cur");
      if (svg) {
        const g = svg.querySelector(".st-" + st.cell.state);
        if (g) g.classList.add("simtlc-on");
      }
    }

    bFirst.addEventListener("click", () => { k = 0; renderAnalysis(); });
    bPrev.addEventListener("click", () => { k = Math.max(0, k - 1); renderAnalysis(); });
    bNext.addEventListener("click", () => { k = Math.min(run.steps.length - 1, k + 1); renderAnalysis(); });
    bEnd.addEventListener("click", () => { k = run.steps.length - 1; renderAnalysis(); });
    let debounce = null;
    gram.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(load, 400); });
    sent.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(parseSentence, 250); });
    exSel.addEventListener("change", () => {
      const ex = EXAMPLES[exSel.value];
      if (!ex) return;
      gram.value = ex.text;
      gram.rows = Math.min(8, Math.max(3, ex.text.split("\n").length + 1));
      sent.value = ex.cadeia;
      load();
    });
    sent.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); parseSentence(); tb.select("analise"); } });
    tb.onChange((id) => { for (const p in panes) panes[p].hidden = p !== id; });
    tb.select(panes[opts.aba] ? opts.aba : "tabela");

    load();
    return {
      load,
      setGrammar(text, cadeia) { gram.value = text; sent.value = cadeia || ""; load(); },
      go(step) { k = Math.min(Math.max(0, step), run.steps.length - 1); renderAnalysis(); },
      get result() { return { A, run }; },
      tabs: tb,
    };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.lr = Object.assign(algorithms, { EXAMPLES });
  if (global.SimTLC.register) global.SimTLC.register("lr", mountLr);
})(typeof window !== "undefined" ? window : globalThis);
