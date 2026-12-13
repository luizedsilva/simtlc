/*
 * simtlc — mt: máquina de Turing.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="mt" data-entrada="ab.ab">
 *   inicial: q0
 *   aceita: qf
 *   rejeita: qr
 *   δ(q0, a) = (qa, x, D)
 *   ...
 *   </div>
 *
 * O texto do elemento define a máquina, na notação do livro: uma transição por linha,
 *   δ(q0, a) = (qa, x, D)      ou, mais curto,      q0, a -> qa, x, D
 * Em vez de δ, pode-se digitar d ou delta: d(q0, a) = (qa, x, D).
 * com os movimentos E (esquerda), D (direita) e P (permanece); L, R e S também valem.
 * O branco é _ (também ⊔). Linhas opcionais:
 *   inicial: q0         (padrão: o estado da primeira transição)
 *   aceita: qf          (estado de aceitação)
 *   rejeita: qr         (estado de rejeição)
 *   entrada: a, b, .    (alfabeto de entrada Σ; se faltar, a entrada não é conferida)
 * Q e Γ saem das transições. Como no livro, a fita é ilimitada nos dois sentidos e,
 * sem transição para o par (estado, símbolo), a máquina para e rejeita.
 *
 * Opções (atributos data-*):
 *   entrada   cadeia de entrada inicial
 *   limite    número máximo de passos de uma execução (padrão 10000)
 *
 * Os algoritmos ficam em SimTLC.mt e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  const BLANK = "_";
  const SHOW_BLANK = "⊔";
  const MOVES = { E: -1, L: -1, D: 1, R: 1, P: 0, S: 0 };
  const MOVE_NAME = { E: "E", L: "E", D: "D", R: "D", P: "P", S: "P" };

  // =========================================================
  // Definição da máquina
  // =========================================================

  const normSym = (s) => (s === "⊔" || s === "␣" || s === "□" || s === "B̸" ? BLANK : s);

  function parseMachine(text) {
    const delta = Object.create(null);
    const order = [];
    let initial = null;
    let accept = null;
    let reject = null;
    let input = null;
    const states = [];
    const addState = (q) => { if (q && !states.includes(q)) states.push(q); };
    const tapeSyms = [];
    const addSym = (a) => { if (!tapeSyms.includes(a)) tapeSyms.push(a); };

    String(text).split("\n").forEach((line, k) => {
      const t = line.replace(/(^|\s)(#|\/\/).*$/, "").trim();
      if (!t) return;
      const where = `linha ${k + 1}`;
      const kv = t.match(/^(inicial|aceita|aceitação|rejeita|rejeição|entrada)\s*[:=]\s*(.*)$/i);
      if (kv) {
        const key = kv[1].toLowerCase();
        const val = kv[2].trim();
        if (key === "inicial") initial = val;
        else if (key.startsWith("aceit")) accept = val;
        else if (key.startsWith("rejei")) reject = val;
        else input = val.split(/[\s,]+/).filter(Boolean).map(normSym);
        return;
      }
      // δ, d ou delta só valem como prefixo antes do "(": "dq, a -> ..." é o estado dq.
      const m = t.match(/^(?:(?:δ|delta|d)\s*(?=\())?\(?\s*([^\s,()]+)\s*,\s*(\S)\s*\)?\s*(?:=|->|→)\s*\(?\s*([^\s,()]+)\s*,\s*(\S)\s*,\s*([EDPLRS])\s*\)?$/i);
      if (!m) throw new Error(`${where}: não entendi “${t}”. Use δ(q0, a) = (q1, x, D), d(q0, a) = (q1, x, D) ou q0, a -> q1, x, D.`);
      const [, q, aRaw, r, bRaw, mvRaw] = m;
      const a = normSym(aRaw);
      const b = normSym(bRaw);
      const mv = mvRaw.toUpperCase();
      const key = q + "\u0000" + a;
      if (delta[key]) throw new Error(`${where}: δ(${q}, ${a}) já foi definida — a máquina é determinística.`);
      delta[key] = { from: q, read: a, to: r, write: b, move: MOVE_NAME[mv], line: k + 1 };
      order.push(delta[key]);
      addState(q);
      addState(r);
      addSym(a);
      addSym(b);
    });
    if (!order.length) throw new Error("a máquina não tem transições.");
    initial = initial || order[0].from;
    addState(initial);
    if (accept) addState(accept);
    if (reject) addState(reject);
    if (input) input.forEach(addSym);
    addSym(BLANK);
    // estados de parada não devem ter transições
    for (const t of order) {
      if (t.from === accept) throw new Error(`linha ${t.line}: o estado de aceitação ${accept} não pode ter transições.`);
      if (t.from === reject) throw new Error(`linha ${t.line}: o estado de rejeição ${reject} não pode ter transições.`);
    }
    const sortSyms = (xs) => xs.slice().sort((x, y) => (x === BLANK) - (y === BLANK) || (x < y ? -1 : x > y ? 1 : 0));
    return {
      delta, transitions: order, initial, accept, reject, input,
      states, tape: sortSyms(tapeSyms),
      get: (q, a) => delta[q + "\u0000" + a] || null,
    };
  }

  // =========================================================
  // Execução
  // =========================================================

  // A fita é um Map posição -> símbolo (só os não brancos).
  function start(M, word) {
    const tape = new Map();
    [...word].forEach((c, i) => { if (c !== BLANK) tape.set(i, c); });
    return { tape, head: 0, state: M.initial, steps: 0, halted: false, outcome: null, last: null };
  }

  const read = (cfg, i) => cfg.tape.get(i) || BLANK;

  // Aplica um passo; devolve uma nova configuração (a anterior não muda).
  function step(M, cfg) {
    if (cfg.halted) return cfg;
    const a = read(cfg, cfg.head);
    const t = M.get(cfg.state, a);
    if (!t) {
      return Object.assign({}, cfg, { halted: true, outcome: "rejeita", why: `δ(${cfg.state}, ${a}) não está definida`, last: null });
    }
    const tape = new Map(cfg.tape);
    if (t.write === BLANK) tape.delete(cfg.head);
    else tape.set(cfg.head, t.write);
    const next = { tape, head: cfg.head + MOVES[t.move], state: t.to, steps: cfg.steps + 1, halted: false, outcome: null, last: t };
    if (t.to === M.accept) Object.assign(next, { halted: true, outcome: "aceita" });
    else if (t.to === M.reject) Object.assign(next, { halted: true, outcome: "rejeita", why: "a máquina entrou no estado de rejeição" });
    return next;
  }

  function run(M, word, limit) {
    let cfg = start(M, word);
    limit = limit || 10000;
    while (!cfg.halted && cfg.steps < limit) cfg = step(M, cfg);
    return cfg;
  }

  function bounds(cfg) {
    const keys = [...cfg.tape.keys()];
    return keys.length ? [Math.min(...keys), Math.max(...keys)] : [cfg.head, cfg.head - 1];
  }

  // ⟨u, q, av⟩, com u desde o primeiro não branco e v até o último não branco.
  function configuration(cfg) {
    const [lo, hi] = bounds(cfg);
    let u = "";
    for (let i = Math.min(lo, cfg.head); i < cfg.head; i++) if (i >= lo) u += show(read(cfg, i));
    let av = show(read(cfg, cfg.head));
    for (let i = cfg.head + 1; i <= hi; i++) av += show(read(cfg, i));
    return { u: u || "ε", q: cfg.state, av, text: `⟨${u || "ε"}, ${cfg.state}, ${av}⟩` };
  }

  // Conteúdo da fita sem os brancos das pontas.
  function tapeContent(cfg) {
    const [lo, hi] = bounds(cfg);
    let s = "";
    for (let i = lo; i <= hi; i++) s += read(cfg, i);
    return s;
  }

  const show = (a) => (a === BLANK ? SHOW_BLANK : a);

  function transitionText(t) {
    return `δ(${t.from}, ${show(t.read)}) = (${t.to}, ${show(t.write)}, ${t.move})`;
  }

  function toDot(M) {
    const q = (s) => JSON.stringify(s);
    const lines = [
      "digraph MT {",
      '  graph [rankdir=LR, bgcolor="transparent", pad="0.15", nodesep="0.35", ranksep="0.6"];',
      '  node [shape=circle, style=filled, fillcolor="white", color="#1f2328", penwidth=1.3,',
      '        fontname="Helvetica", fontsize=12, width=0.5, height=0.5, fixedsize=true];',
      '  edge [color="#1f2328", penwidth=1.1, fontname="Helvetica", fontsize=11, arrowsize=0.7];',
      '  __inicio [shape=point, width=0.01, height=0.01, label="", color="transparent"];',
      `  __inicio -> ${q("s:" + M.initial)};`,
    ];
    M.states.forEach((s) => {
      const final = s === M.accept;
      lines.push(`  ${q("s:" + s)} [label=${q(s)}, class=${q("st-" + M.states.indexOf(s))}${final ? ", shape=doublecircle" : ""}${s === M.reject ? ', color="#b42318"' : ""}];`);
    });
    // uma aresta por par de estados, com um rótulo por transição
    const groups = new Map();
    for (const t of M.transitions) {
      const k = t.from + "\u0000" + t.to;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(t);
    }
    let e = 0;
    for (const ts of groups.values()) {
      const label = ts.map((t) => `${show(t.read)} → ${show(t.write)}, ${t.move}`).join("\\n");
      ts.forEach((t) => { t.edge = e; });
      lines.push(`  ${q("s:" + ts[0].from)} -> ${q("s:" + ts[0].to)} [label="${label.replace(/"/g, '\\"')}", class="ed-${e}"];`);
      e++;
    }
    lines.push("}");
    return lines.join("\n");
  }

  const algorithms = { BLANK, parseMachine, start, step, run, configuration, tapeContent, transitionText, toDot };

  // =========================================================
  // Exemplos
  // =========================================================

  const EXAMPLES = {
    "w.w": {
      title: "w.w (livro)",
      entrada: "ab.ab",
      text: `# L = { w.w | w ∈ {a,b}* }: marca com x cada símbolo comparado
inicial: q0
aceita: qf
rejeita: qr
entrada: a, b, .
δ(q0, a) = (qa, x, D)
δ(q0, b) = (qb, x, D)
δ(q0, x) = (q0, x, D)
δ(q0, .) = (qcheck, ., D)
δ(qa, a) = (qa, a, D)
δ(qa, b) = (qa, b, D)
δ(qa, x) = (qa, x, D)
δ(qa, .) = (qa2, ., D)
δ(qb, a) = (qb, a, D)
δ(qb, b) = (qb, b, D)
δ(qb, x) = (qb, x, D)
δ(qb, .) = (qb2, ., D)
δ(qa2, a) = (qret, x, E)
δ(qa2, b) = (qr, b, D)
δ(qa2, x) = (qa2, x, D)
δ(qa2, _) = (qr, _, D)
δ(qb2, a) = (qr, a, D)
δ(qb2, b) = (qret, x, E)
δ(qb2, x) = (qb2, x, D)
δ(qb2, _) = (qr, _, D)
δ(qret, a) = (qret, a, E)
δ(qret, b) = (qret, b, E)
δ(qret, x) = (qret, x, E)
δ(qret, .) = (qret, ., E)
δ(qret, _) = (q0, _, D)
δ(qcheck, x) = (qcheck, x, D)
δ(qcheck, a) = (qr, a, D)
δ(qcheck, b) = (qr, b, D)
δ(qcheck, _) = (qf, _, D)`,
    },
    "0n1n": {
      title: "0ⁿ1ⁿ",
      entrada: "0011",
      text: `# L = { 0ⁿ1ⁿ | n ≥ 0 }: X marca os 0s e Y os 1s já emparelhados
inicial: q0
aceita: qf
rejeita: qr
entrada: 0, 1
δ(q0, 0) = (q1, X, D)
δ(q0, Y) = (q3, Y, D)
δ(q0, _) = (qf, _, P)
δ(q1, 0) = (q1, 0, D)
δ(q1, Y) = (q1, Y, D)
δ(q1, 1) = (q2, Y, E)
δ(q2, 0) = (q2, 0, E)
δ(q2, Y) = (q2, Y, E)
δ(q2, X) = (q0, X, D)
δ(q3, Y) = (q3, Y, D)
δ(q3, _) = (qf, _, P)`,
    },
    palindromo: {
      title: "palíndromos",
      entrada: "abba",
      text: `# palíndromos sobre {a, b}: apaga as pontas enquanto coincidem
inicial: q0
aceita: qf
rejeita: qr
entrada: a, b
δ(q0, a) = (q1, _, D)
δ(q0, b) = (q4, _, D)
δ(q0, _) = (qf, _, P)
δ(q1, a) = (q1, a, D)
δ(q1, b) = (q1, b, D)
δ(q1, _) = (q2, _, E)
δ(q2, a) = (q3, _, E)
δ(q2, _) = (qf, _, P)
δ(q3, a) = (q3, a, E)
δ(q3, b) = (q3, b, E)
δ(q3, _) = (q0, _, D)
δ(q4, a) = (q4, a, D)
δ(q4, b) = (q4, b, D)
δ(q4, _) = (q5, _, E)
δ(q5, b) = (q3, _, E)
δ(q5, _) = (qf, _, P)`,
    },
    soma: {
      title: "soma unária",
      entrada: "111+11",
      text: `# soma unária: 111+11 vira 11111 (a máquina transforma a fita)
inicial: q0
aceita: qf
entrada: 1, +
δ(q0, 1) = (q0, 1, D)
δ(q0, +) = (q1, 1, D)
δ(q1, 1) = (q1, 1, D)
δ(q1, _) = (q2, _, E)
δ(q2, 1) = (q3, _, E)
δ(q3, 1) = (q3, 1, E)
δ(q3, _) = (qf, _, D)`,
    },
  };

  // =========================================================
  // Interface
  // =========================================================

  function mountMt(target, opts) {
    const { el, button, tabs } = global.SimTLC.ui;
    const LIMIT = parseInt(opts.limite, 10) || 10000;
    const root = el("div", "simtlc-root");

    // definição e entrada
    const top = el("div", "simtlc-toolbar simtlc-cyk-top");
    const dLabel = el("label", "simtlc-label simtlc-grammar", "Máquina: uma transição δ(q, a) = (r, b, E|D|P) por linha (digite d no lugar de δ)");
    const def = el("textarea", "simtlc-text simtlc-mono");
    def.spellcheck = false;
    def.wrap = "off";
    const initialText = (opts.text || EXAMPLES["w.w"].text).replace(/^[ \t]+/gm, "");
    def.value = initialText;
    def.rows = Math.min(12, Math.max(4, initialText.split("\n").length));
    dLabel.append(def);
    const side = el("div", "simtlc-cyk-side");
    const wLabel = el("label", "simtlc-label", "Entrada");
    const word = el("input", "simtlc-input simtlc-mono");
    word.spellcheck = false;
    word.setAttribute("autocomplete", "off");
    word.placeholder = "ε";
    word.value = opts.entrada != null ? opts.entrada : (opts.text ? "" : EXAMPLES["w.w"].entrada);
    wLabel.append(word);
    const ctl = el("div", "simtlc-steps simtlc-wrap");
    const bFirst = button("⏮", "simtlc-small", "Voltar à configuração inicial");
    const bPrev = button("◀", "simtlc-small", "Passo anterior");
    const bNext = button("▶", "simtlc-small", "Próximo passo");
    const bPlay = button("⏵ Executar", "simtlc-primary", "Executar com animação");
    const bEnd = button("⏭", "simtlc-small", "Ir direto ao fim da computação");
    ctl.append(bFirst, bPrev, bNext, bPlay, bEnd);
    const speedLabel = el("label", "simtlc-label simtlc-slider", "Velocidade");
    const speed = el("input");
    speed.type = "range";
    speed.min = 1;
    speed.max = 10;
    speed.value = 6;
    speedLabel.append(speed);
    side.append(wLabel, ctl, speedLabel);
    top.append(dLabel, side);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const body = el("div", "simtlc-panel");
    const tapeView = el("div", "simtlc-mt-tape simtlc-mono");
    const confLine = el("div", "simtlc-mt-conf simtlc-mono");
    const verdict = el("div", "simtlc-verdict");
    verdict.setAttribute("aria-live", "polite");
    const tb = tabs([["diag", "Diagrama"], ["tab", "Tabela de transição"], ["seq", "Configurações"]]);
    const pDiag = el("div", "simtlc-diagram");
    const pTab = el("div", "simtlc-tablehost");
    const pSeq = el("div", "simtlc-mt-seq simtlc-mono");
    const panes = { diag: pDiag, tab: pTab, seq: pSeq };
    const paneBox = el("div", "simtlc-mt-panes");
    paneBox.append(pDiag, pTab, pSeq);
    body.append(tapeView, confLine, verdict, tb.bar, paneBox);
    root.append(top, error, body);
    target.appendChild(root);

    // estado
    let M = null;
    let hist = [];    // configurações; hist[pos] é a mostrada
    let pos = 0;
    let timer = null;
    let svg = null;
    let renderId = 0;

    function stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      bPlay.textContent = "⏵ Executar";
    }

    function load() {
      stop();
      error.hidden = true;
      try {
        M = parseMachine(def.value);
        const w = word.value.trim();
        if (M.input) {
          const bad = [...w].find((c) => !M.input.includes(c));
          if (bad !== undefined) throw new Error(`o símbolo “${bad}” da entrada não pertence ao alfabeto de entrada {${M.input.join(", ")}}.`);
        }
        hist = [start(M, w)];
        pos = 0;
      } catch (e) {
        M = null;
        hist = [];
        error.textContent = "Erro: " + e.message;
        error.hidden = false;
      }
      drawDiagram();
      drawTable();
      render();
    }

    // avança o histórico até o passo k (calcula sob demanda)
    function reach(k) {
      while (hist.length - 1 < k && !hist[hist.length - 1].halted) {
        hist.push(step(M, hist[hist.length - 1]));
        if (hist.length > LIMIT + 1) break;
      }
      pos = Math.min(k, hist.length - 1);
    }

    function render() {
      tapeView.textContent = "";
      confLine.textContent = "";
      verdict.textContent = "";
      verdict.className = "simtlc-verdict";
      pSeq.textContent = "";
      for (const b of [bFirst, bPrev, bNext, bPlay, bEnd]) b.disabled = !M;
      if (!M) return;
      const cfg = hist[pos];
      bFirst.disabled = bPrev.disabled = pos === 0;
      const atLimit = cfg.steps >= LIMIT;
      bNext.disabled = bEnd.disabled = cfg.halted || atLimit;
      bPlay.disabled = (cfg.halted || atLimit) && !timer;

      // fita: do menor ao maior índice relevante, com 2 brancos de margem
      const keys = [...cfg.tape.keys()];
      let lo = Math.min(cfg.head, 0, ...keys) - 2;
      let hi = Math.max(cfg.head, [...word.value.trim()].length - 1, ...keys) + 2;
      const strip = el("div", "simtlc-mt-strip");
      for (let i = lo; i <= hi; i++) {
        const a = cfg.tape.get(i) || BLANK;
        const c = el("span", "simtlc-mt-cell" + (a === BLANK ? " simtlc-mt-blank" : "") + (i === cfg.head ? " simtlc-mt-head" : ""), show(a));
        if (cfg.last && i === cfg.head - MOVES[cfg.last.move] && cfg.steps > 0) c.classList.add("simtlc-mt-written");
        if (i === cfg.head) {
          const tag = el("span", "simtlc-mt-state", cfg.state);
          c.append(tag);
        }
        strip.append(c);
      }
      tapeView.append(strip);
      const headCell = strip.querySelector(".simtlc-mt-head");
      if (headCell) {
        const left = headCell.offsetLeft - tapeView.clientWidth / 2 + headCell.offsetWidth / 2;
        tapeView.scrollLeft = Math.max(0, left);
      }

      const c = configuration(cfg);
      confLine.textContent = `Passo ${cfg.steps}: ${c.text}`;
      if (cfg.last && cfg.steps > 0) confLine.append(el("span", "simtlc-mt-delta", "  por  " + transitionText(cfg.last)));

      if (cfg.halted) {
        const ok = cfg.outcome === "aceita";
        verdict.className = "simtlc-verdict " + (ok ? "simtlc-ok" : "simtlc-no");
        verdict.textContent = (ok ? `✓ A máquina parou em ${M.accept} e aceita a entrada` : `✗ A máquina rejeita a entrada: ${cfg.why}`) +
          ` (${cfg.steps} passo${cfg.steps === 1 ? "" : "s"}). Fita: ${tapeContent(cfg).split("").map(show).join("") || "vazia"}.`;
      } else if (atLimit) {
        verdict.className = "simtlc-verdict simtlc-no";
        verdict.textContent = `A máquina não parou em ${LIMIT} passos: ela pode estar em laço infinito (lembre do problema da parada).`;
      }

      // sequência de configurações (as últimas 200 até a posição atual)
      const from = Math.max(0, pos - 199);
      if (from > 0) pSeq.append(el("div", "simtlc-help", `… ${from} configurações anteriores omitidas`));
      for (let k = from; k <= pos; k++) {
        const row = el("div", "simtlc-mt-seqrow" + (k === pos ? " simtlc-selected" : ""), (k ? "⊢ " : "  ") + configuration(hist[k]).text);
        row.addEventListener("click", () => { stop(); pos = k; render(); });
        pSeq.append(row);
      }
      if (tb.current() === "seq") pSeq.lastChild && pSeq.lastChild.scrollIntoView({ block: "nearest" });
      highlight();
    }

    function drawTable() {
      pTab.textContent = "";
      if (!M) return;
      const t = el("table", "simtlc-table simtlc-mt-table");
      const head = el("tr");
      head.append(el("th", "", "Estado"));
      for (const a of M.tape) head.append(el("th", "simtlc-mono", show(a)));
      t.append(head);
      for (const q of M.states) {
        const tr = el("tr");
        const name = q + (q === M.initial ? " (inicial)" : q === M.accept ? " (aceita)" : q === M.reject ? " (rejeita)" : "");
        tr.append(el("th", "simtlc-mono", name));
        for (const a of M.tape) {
          const d = M.get(q, a);
          const td = el("td", "simtlc-mono", d ? `(${d.to}, ${show(d.write)}, ${d.move})` : "—");
          td.dataset.k = q + "\u0000" + a;
          tr.append(td);
        }
        t.append(tr);
      }
      pTab.append(t);
      pTab.append(el("p", "simtlc-help", "— transição não definida: a máquina para e rejeita."));
    }

    async function drawDiagram() {
      const id = ++renderId;
      svg = null;
      pDiag.textContent = "";
      if (!M) return;
      try {
        const node = await global.SimTLC.graphviz(toDot(M));
        if (id !== renderId) return;
        pDiag.textContent = "";
        pDiag.append(node);
        svg = node;
        highlight();
      } catch (e) {
        if (id === renderId) pDiag.textContent = "Não foi possível desenhar o diagrama: " + e.message;
      }
    }

    function highlight() {
      if (!M || !hist.length) return;
      const cfg = hist[pos];
      if (svg) {
        for (const g of svg.querySelectorAll(".simtlc-on, .simtlc-edge-on")) g.classList.remove("simtlc-on", "simtlc-accept", "simtlc-reject", "simtlc-edge-on");
        const g = svg.querySelector(".st-" + M.states.indexOf(cfg.state));
        if (g) {
          g.classList.add("simtlc-on");
          if (cfg.halted) g.classList.add(cfg.outcome === "aceita" ? "simtlc-accept" : "simtlc-reject");
        }
        if (cfg.last && cfg.steps > 0 && cfg.last.edge != null) {
          const e = svg.querySelector(".ed-" + cfg.last.edge);
          if (e) e.classList.add("simtlc-edge-on");
        }
      }
      for (const td of pTab.querySelectorAll("td.simtlc-mt-cur")) td.classList.remove("simtlc-mt-cur");
      if (!cfg.halted) {
        const td = pTab.querySelector(`td[data-k="${CSS.escape(cfg.state + "\u0000" + (cfg.tape.get(cfg.head) || BLANK))}"]`);
        if (td) td.classList.add("simtlc-mt-cur");
      }
    }

    function delay() {
      return Math.round(1000 / Math.pow(1.6, speed.value - 1));
    }

    function tick() {
      reach(pos + 1);
      render();
      const cfg = hist[pos];
      if (cfg.halted || cfg.steps >= LIMIT) { stop(); render(); return; }
      timer = setTimeout(tick, delay());
    }

    // eventos
    bFirst.addEventListener("click", () => { stop(); pos = 0; render(); });
    bPrev.addEventListener("click", () => { stop(); pos = Math.max(0, pos - 1); render(); });
    bNext.addEventListener("click", () => { stop(); reach(pos + 1); render(); });
    bEnd.addEventListener("click", () => { stop(); reach(LIMIT); render(); });
    bPlay.addEventListener("click", () => {
      if (timer) { stop(); render(); return; }
      if (hist[pos].halted) pos = 0;
      bPlay.textContent = "⏸ Pausar";
      timer = setTimeout(tick, 50);
    });
    let debounce = null;
    def.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(load, 400); });
    word.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(load, 200); });
    word.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); load(); bPlay.click(); } });
    tb.onChange((k) => { for (const p in panes) panes[p].hidden = p !== k; });
    tb.select("diag");

    load();
    return {
      load,
      setMachine(text, entrada) { def.value = text; word.value = entrada || ""; load(); },
      get config() { return hist[pos]; },
    };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.mt = Object.assign(algorithms, { EXAMPLES });
  if (global.SimTLC.register) global.SimTLC.register("mt", mountMt);
})(typeof window !== "undefined" ? window : globalThis);
