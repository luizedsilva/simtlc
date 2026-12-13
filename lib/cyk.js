/*
 * simtlc — cyk: o algoritmo de Cocke-Younger-Kasami.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="cyk" data-cadeia="baaba">
 *   S -> AB | BC
 *   A -> BA | a
 *   B -> CC | b
 *   C -> AB | a
 *   </div>
 *
 * O texto do elemento é a gramática, na Forma Normal de Chomsky: uma produção (ou várias,
 * separadas por |) por linha, com -> ou →. O lado esquerdo da primeira linha é o símbolo
 * inicial. Variáveis de um caractere podem vir juntas (A -> BC); com nomes maiores,
 * separe por espaço (Expr -> Termo Resto). Só o símbolo inicial pode produzir ε.
 *
 * Opções (atributos data-*):
 *   cadeia   cadeia de entrada (padrão: vazia)
 *   passo    "sim" para começar no passo a passo em vez de mostrar a tabela pronta
 *
 * A notação segue o livro: P[l, s] é o conjunto de variáveis que geram a subcadeia de
 * comprimento l que começa na posição s; uma divisão em p combina P[p, s] e P[l-p, s+p].
 *
 * Os algoritmos ficam em SimTLC.cyk e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  const EPS = "ε";

  // =========================================================
  // Gramática
  // =========================================================

  function parseGrammar(text) {
    const raw = [];
    const lines = String(text).split("\n");
    lines.forEach((line, k) => {
      const t = line.replace(/#.*$/, "").trim();
      if (!t) return;
      const m = t.split(/->|→/);
      if (m.length !== 2) throw new Error(`linha ${k + 1}: falta a seta (-> ou →) em “${t}”.`);
      const left = m[0].trim();
      if (!/^[A-Za-z][A-Za-z0-9_']*$/.test(left)) throw new Error(`linha ${k + 1}: “${left}” não é um nome de variável.`);
      for (const alt of m[1].split("|")) raw.push({ left, right: alt.trim(), line: k + 1 });
    });
    if (!raw.length) throw new Error("a gramática está vazia.");
    const start = raw[0].left;
    const variables = [...new Set(raw.map((r) => r.left))];
    const isVar = (x) => variables.includes(x);

    const binary = [];
    const terminal = [];
    let nullable = false;
    for (const r of raw) {
      let symbols;
      if (/\s/.test(r.right)) symbols = r.right.split(/\s+/);
      else if (r.right.length === 2 && isVar(r.right[0]) && isVar(r.right[1])) symbols = [r.right[0], r.right[1]];
      else symbols = [r.right];
      const where = `linha ${r.line}: ${r.left} → ${r.right || EPS}`;
      if (symbols.length === 1 && (symbols[0] === EPS || symbols[0] === "")) {
        if (r.left !== start) throw new Error(`${where} — na FNC, só o símbolo inicial pode produzir ε.`);
        nullable = true;
      } else if (symbols.length === 2 && isVar(symbols[0]) && isVar(symbols[1])) {
        binary.push({ left: r.left, B: symbols[0], C: symbols[1] });
      } else if (symbols.length === 1 && !isVar(symbols[0]) && [...symbols[0]].length === 1) {
        terminal.push({ left: r.left, a: symbols[0] });
      } else {
        throw new Error(`${where} não está na Forma Normal de Chomsky (A → BC ou A → a).`);
      }
    }
    return { start, variables, binary, terminal, nullable };
  }

  // A → a, A → BC (variáveis de um caractere juntas) ou A → Expr Termo
  function ruleText(r) {
    if (r.a !== undefined) return `${r.left} → ${r.a}`;
    const B = r.B, C = r.C;
    return `${r.left} → ${B}${B.length === 1 && C.length === 1 ? "" : " "}${C}`;
  }

  // =========================================================
  // CYK
  // =========================================================

  // Preenche a tabela e devolve também a lista de passos para a animação:
  //   { kind: "term", l: 1, s, added: [{A, rule}] }
  //   { kind: "split", l, s, p, added: [{A, B, C}] }   (added pode ser vazio)
  // P[l][s] é um Set de variáveis; back[l][s][A] é a lista de backpointers.
  function cyk(g, word) {
    const w = [...word];
    const n = w.length;
    const P = [];
    const back = [];
    for (let l = 0; l <= n; l++) {
      P.push([]);
      back.push([]);
      for (let s = 0; s <= n; s++) {
        P[l].push(new Set());
        back[l].push(Object.create(null));
      }
    }
    const add = (l, s, A, ptr) => {
      P[l][s].add(A);
      (back[l][s][A] = back[l][s][A] || []).push(ptr);
    };
    const steps = [];
    for (let s = 1; s <= n; s++) {
      const added = [];
      for (const r of g.terminal) {
        if (r.a === w[s - 1]) {
          if (!P[1][s].has(r.left)) added.push({ A: r.left, rule: r });
          add(1, s, r.left, { a: r.a });
        }
      }
      steps.push({ kind: "term", l: 1, s, added });
    }
    for (let l = 2; l <= n; l++) {
      for (let s = 1; s <= n - l + 1; s++) {
        for (let p = 1; p <= l - 1; p++) {
          const added = [];
          for (const r of g.binary) {
            if (P[p][s].has(r.B) && P[l - p][s + p].has(r.C)) {
              if (!P[l][s].has(r.left)) added.push({ A: r.left, B: r.B, C: r.C });
              else added.push({ A: r.left, B: r.B, C: r.C, again: true });
              add(l, s, r.left, { p, B: r.B, C: r.C });
            }
          }
          steps.push({ kind: "split", l, s, p, added });
        }
      }
    }
    const accepted = n === 0 ? g.nullable : P[n][1].has(g.start);
    return { word: w, n, P, back, steps, accepted, start: g.start };
  }

  // Árvores de derivação a partir dos backpointers (no máximo `limit`).
  function trees(res, limit) {
    limit = limit || 50;
    const memo = new Map();
    function build(l, s, A) {
      const key = l + "," + s + "," + A;
      if (memo.has(key)) return memo.get(key);
      const out = [];
      for (const ptr of res.back[l][s][A] || []) {
        if (ptr.a !== undefined) out.push({ label: A, l, s, children: [{ label: ptr.a, leaf: true, s }] });
        else {
          const L = build(ptr.p, s, ptr.B);
          const R = build(l - ptr.p, s + ptr.p, ptr.C);
          for (const x of L) {
            for (const y of R) {
              out.push({ label: A, l, s, children: [x, y] });
              if (out.length >= limit) break;
            }
            if (out.length >= limit) break;
          }
        }
        if (out.length >= limit) break;
      }
      memo.set(key, out);
      return out;
    }
    if (!res.accepted || res.n === 0) return [];
    return build(res.n, 1, res.start);
  }

  // Número de árvores, sem limite (programação dinâmica sobre os backpointers).
  function countTrees(res) {
    if (!res.accepted || res.n === 0) return res.accepted ? 1 : 0;
    const memo = new Map();
    function count(l, s, A) {
      const key = l + "," + s + "," + A;
      if (memo.has(key)) return memo.get(key);
      let c = 0;
      for (const ptr of res.back[l][s][A] || []) {
        c += ptr.a !== undefined ? 1 : count(ptr.p, s, ptr.B) * count(l - ptr.p, s + ptr.p, ptr.C);
      }
      memo.set(key, c);
      return c;
    }
    return count(res.n, 1, res.start);
  }

  const algorithms = { parseGrammar, cyk, trees, countTrees, ruleText };

  // =========================================================
  // Interface
  // =========================================================

  function mountCyk(target, opts) {
    const { el, button } = global.SimTLC.ui;
    const root = el("div", "simtlc-root");

    // entrada
    const top = el("div", "simtlc-toolbar simtlc-cyk-top");
    const gLabel = el("label", "simtlc-label simtlc-grammar", "Gramática (Forma Normal de Chomsky)");
    const gText = el("textarea", "simtlc-text simtlc-mono");
    gText.spellcheck = false;
    gText.value = (opts.text || "S -> AB | BC\nA -> BA | a\nB -> CC | b\nC -> AB | a").replace(/^[ \t]+/gm, "");
    gText.rows = Math.min(10, Math.max(3, gText.value.split("\n").length));
    gLabel.append(gText);
    const right = el("div", "simtlc-cyk-side");
    const wLabel = el("label", "simtlc-label", "Cadeia");
    const word = el("input", "simtlc-input simtlc-mono");
    word.spellcheck = false;
    word.setAttribute("autocomplete", "off");
    word.value = opts.cadeia != null ? opts.cadeia : "baaba";
    wLabel.append(word);
    const btns = el("div", "simtlc-steps simtlc-wrap");
    const bRun = button("Executar", "simtlc-primary", "Preencher a tabela inteira (Ctrl+Enter)");
    const bFirst = button("⏮", "simtlc-small", "Recomeçar o passo a passo");
    const bPrev = button("◀", "simtlc-small", "Passo anterior");
    const bNext = button("▶", "simtlc-small", "Próximo passo");
    btns.append(bRun, bFirst, bPrev, bNext);
    right.append(wLabel, btns);
    top.append(gLabel, right);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const body = el("div", "simtlc-panel");
    const stepInfo = el("div", "simtlc-stepinfo");
    stepInfo.setAttribute("aria-live", "polite");
    const tableWrap = el("div", "simtlc-cyk-wrap");
    const verdict = el("div", "simtlc-verdict");
    const treeBox = el("div", "simtlc-cyk-trees");
    body.append(stepInfo, tableWrap, verdict, treeBox);
    root.append(top, error, body);
    target.appendChild(root);

    // estado
    let g = null;
    let res = null;
    let step = -1;     // último passo aplicado; res.steps.length - 1 = tabela completa
    let treeList = [];
    let treeIndex = 0;
    let total = 0;

    function compute() {
      error.hidden = true;
      try {
        g = parseGrammar(gText.value);
        const w = word.value.replace(/\s+/g, "");
        const unknown = [...w].find((c) => !g.terminal.some((r) => r.a === c));
        res = cyk(g, w);
        if (unknown !== undefined) {
          error.textContent = `O símbolo “${unknown}” não aparece em nenhuma produção A → a: a cadeia não pode ser gerada.`;
          error.hidden = false;
        }
        treeList = trees(res, 50);
        total = countTrees(res);
        treeIndex = 0;
      } catch (e) {
        g = res = null;
        error.textContent = "Erro na gramática: " + e.message;
        error.hidden = false;
      }
    }

    // tabela até o passo k
    function snapshot(k) {
      const n = res.n;
      const cells = [];
      for (let l = 0; l <= n; l++) cells.push(Array.from({ length: n + 2 }, () => []));
      for (let i = 0; i <= k && i < res.steps.length; i++) {
        const st = res.steps[i];
        for (const a of st.added) if (!a.again && !cells[st.l][st.s].includes(a.A)) cells[st.l][st.s].push(a.A);
      }
      return cells;
    }

    function inTree(node, l, s, A) {
      if (!node || node.leaf) return false;
      if (node.l === l && node.s === s && node.label === A) return true;
      return node.children.some((c) => inTree(c, l, s, A));
    }

    function render() {
      tableWrap.textContent = "";
      treeBox.textContent = "";
      verdict.textContent = "";
      stepInfo.textContent = "";
      verdict.className = "simtlc-verdict";
      bFirst.disabled = bPrev.disabled = bNext.disabled = !res;
      if (!res) return;
      const n = res.n;
      const last = res.steps.length - 1;
      const done = step >= last;
      bPrev.disabled = bFirst.disabled = step < 0;
      bNext.disabled = done;
      if (n === 0) {
        verdict.className = "simtlc-verdict " + (res.accepted ? "simtlc-ok" : "simtlc-no");
        verdict.textContent = res.accepted ? `✓ A cadeia vazia pertence à linguagem (${g.start} → ε).` : "✗ A cadeia vazia não pertence à linguagem.";
        return;
      }
      // o passo em destaque (nenhum antes do primeiro e depois do último)
      const shown = done || step < 0 ? null : res.steps[step];
      const cells = snapshot(step);
      const tree = done && treeList.length ? treeList[treeIndex] : null;

      // pirâmide: a linha l = n em cima e l = 1 embaixo; cada célula ocupa 2 meias-colunas
      const grid = el("div", "simtlc-cyk");
      grid.style.gridTemplateColumns = `auto repeat(${2 * n}, minmax(2.1em, 1fr))`;
      let row = 1;
      for (let l = n; l >= 1; l--, row++) {
        const lab = el("div", "simtlc-cyk-l", "l = " + l);
        lab.style.gridRow = row;
        lab.style.gridColumn = 1;
        grid.append(lab);
        for (let s = 1; s <= n - l + 1; s++) {
          const c = el("div", "simtlc-cyk-cell");
          c.style.gridRow = row;
          c.style.gridColumn = `${2 + 2 * (s - 1) + (l - 1)} / span 2`;
          const vars = cells[l][s];
          if (vars.length) c.classList.add(l === 1 ? "simtlc-cyk-t" : "simtlc-cyk-v");
          if (shown && shown.l === l && shown.s === s) c.classList.add("simtlc-cyk-cur");
          if (shown && shown.kind === "split") {
            if (l === shown.p && s === shown.s) c.classList.add("simtlc-cyk-b");
            if (l === shown.l - shown.p && s === shown.s + shown.p) c.classList.add("simtlc-cyk-c");
          }
          if (done && l === n && s === 1) c.classList.add(res.accepted ? "simtlc-cyk-ok" : "simtlc-cyk-no");
          const set = el("span", "simtlc-cyk-set");
          set.append("{");
          vars.forEach((A, k) => {
            if (k) set.append(", ");
            const v = el("span", tree && inTree(tree, l, s, A) ? "simtlc-cyk-intree" : "", A);
            set.append(v);
          });
          set.append("}");
          if (!vars.length) set.textContent = "∅";
          c.append(set, el("span", "simtlc-cyk-pos", `(${l},${s})`));
          c.title = `P[${l}, ${s}]: variáveis que geram “${res.word.slice(s - 1, s - 1 + l).join("")}”`;
          grid.append(c);
        }
      }
      // a cadeia, embaixo
      for (let s = 1; s <= n; s++) {
        const sym = el("div", "simtlc-cyk-sym simtlc-mono", res.word[s - 1]);
        sym.style.gridRow = row;
        sym.style.gridColumn = `${2 + 2 * (s - 1)} / span 2`;
        sym.append(el("span", "simtlc-cyk-pos", "s = " + s));
        grid.append(sym);
      }
      tableWrap.append(grid);

      // explicação do passo
      if (shown) {
        const sub = (l, s) => res.word.slice(s - 1, s - 1 + l).join("");
        if (shown.kind === "term") {
          stepInfo.append(`Passo ${step + 1} de ${last + 1} — P[1, ${shown.s}], símbolo “${res.word[shown.s - 1]}”: `,
            shown.added.length ? shown.added.map((a) => ruleText(a.rule)).join(", ") : "nenhuma produção A → " + res.word[shown.s - 1]);
        } else {
          const B = cells[shown.p][shown.s];
          const C = cells[shown.l - shown.p][shown.s + shown.p];
          const fmt = (v) => (v.length ? "{" + v.join(", ") + "}" : "∅");
          const found = shown.added.length
            ? shown.added.map((a) => ruleText({ left: a.A, B: a.B, C: a.C }) + (a.again ? " (já estava)" : "")).join(", ")
            : "nenhuma produção combina essas variáveis";
          stepInfo.append(`Passo ${step + 1} de ${last + 1} — P[${shown.l}, ${shown.s}] (“${sub(shown.l, shown.s)}”), divisão p = ${shown.p}: `);
          const b = el("span", "simtlc-cyk-tagb", `P[${shown.p}, ${shown.s}] = ${fmt(B)}`);
          const c = el("span", "simtlc-cyk-tagc", `P[${shown.l - shown.p}, ${shown.s + shown.p}] = ${fmt(C)}`);
          stepInfo.append(b, " × ", c, " ⇒ " + found);
        }
      } else if (step < 0) {
        stepInfo.textContent = `Passo a passo: ${last + 1} passos (${n} para as produções A → a e ${last + 1 - n} divisões). Use ▶ ou Executar.`;
      }

      if (!done) return;
      verdict.className = "simtlc-verdict " + (res.accepted ? "simtlc-ok" : "simtlc-no");
      verdict.textContent = res.accepted
        ? `✓ ${g.start} ∈ P[${n}, 1]: a cadeia pertence à linguagem.` + (total > 1 ? ` A gramática é ambígua para esta cadeia: ${total} árvores de derivação.` : "")
        : `✗ ${g.start} ∉ P[${n}, 1]: a cadeia não pertence à linguagem.`;
      if (treeList.length) drawTree();
    }

    // ---------- árvore ----------
    function drawTree() {
      const t = treeList[treeIndex];
      const nav = el("div", "simtlc-row simtlc-statsrow");
      const info = el("span", "simtlc-stats",
        `Árvore de derivação ${treeIndex + 1} de ${total}` + (total > treeList.length ? ` (mostrando as ${treeList.length} primeiras)` : "") +
        ". As variáveis da árvore aparecem destacadas na tabela.");
      const nb = el("span", "simtlc-steps");
      const bp = button("◀", "simtlc-small", "Árvore anterior");
      const bn = button("▶", "simtlc-small", "Próxima árvore");
      bp.disabled = bn.disabled = treeList.length < 2;
      bp.addEventListener("click", () => { treeIndex = (treeIndex - 1 + treeList.length) % treeList.length; render(); });
      bn.addEventListener("click", () => { treeIndex = (treeIndex + 1) % treeList.length; render(); });
      nb.append(bp, bn);
      nav.append(info, nb);
      treeBox.append(nav);

      // posições: cada folha na coluna do seu símbolo; o pai no meio dos filhos
      const nodes = [];
      let depth = 0;
      function place(node, d) {
        depth = Math.max(depth, d);
        node.d = d;
        if (node.leaf) node.x = node.s - 0.5;
        else {
          node.children.forEach((c) => place(c, d + 1));
          node.x = node.children.reduce((a, c) => a + c.x, 0) / node.children.length;
        }
        nodes.push(node);
      }
      place(t, 0);
      // as folhas ficam todas na última linha, alinhadas com a cadeia
      for (const nd of nodes) if (nd.leaf) nd.d = depth;
      const DX = 46;
      const DY = 46;
      const W = res.n * DX;
      const H = depth * DY + 34;
      const NS = "http://www.w3.org/2000/svg";
      const mk = (tag, a, text) => {
        const e = document.createElementNS(NS, tag);
        for (const k in a) e.setAttribute(k, a[k]);
        if (text != null) e.textContent = text;
        return e;
      };
      const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, class: "simtlc-tree", role: "img", "aria-label": "Árvore de derivação" });
      svg.style.width = W * 1.1 + "px";
      const X = (nd) => nd.x * DX;
      const Y = (nd) => 17 + nd.d * DY;
      for (const nd of nodes) {
        if (nd.leaf) continue;
        for (const c of nd.children) {
          svg.append(mk("line", { x1: X(nd), y1: Y(nd) + 11, x2: X(c), y2: Y(c) - 11, class: c.leaf ? "simtlc-tree-leafedge" : "" }));
        }
      }
      for (const nd of nodes) {
        if (nd.leaf) {
          svg.append(mk("text", { x: X(nd), y: Y(nd) + 5, class: "simtlc-tree-leaf" }, nd.label));
        } else {
          svg.append(mk("circle", { cx: X(nd), cy: Y(nd), r: 13 }));
          svg.append(mk("text", { x: X(nd), y: Y(nd) + 4.5 }, nd.label));
        }
      }
      const wrap = el("div", "simtlc-tree-wrap");
      wrap.append(svg);
      treeBox.append(wrap);
    }

    // ---------- eventos ----------
    function runAll() {
      compute();
      step = res ? res.steps.length - 1 : -1;
      render();
    }
    function ensure() {
      if (!res) compute();
      return !!res;
    }
    bRun.addEventListener("click", runAll);
    bFirst.addEventListener("click", () => { if (ensure()) { step = -1; render(); } });
    bPrev.addEventListener("click", () => { if (ensure()) { step = Math.max(-1, step - 1); render(); } });
    bNext.addEventListener("click", () => { if (ensure()) { step = Math.min(res.steps.length - 1, step + 1); render(); } });
    word.addEventListener("keydown", (e) => { if (e.key === "Enter") runAll(); });
    gText.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) runAll(); });
    // mudar a entrada invalida o resultado; o passo a passo recomeça
    const stale = () => {
      const full = res && step >= res.steps.length - 1;
      compute();
      step = res && full ? res.steps.length - 1 : -1;
      render();
    };
    word.addEventListener("input", stale);
    gText.addEventListener("input", stale);

    compute();
    step = res && !/^(sim|true|1)$/i.test(opts.passo || "") ? res.steps.length - 1 : -1;
    render();

    return { run: runAll, get result() { return res; } };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.cyk = algorithms;
  if (global.SimTLC.register) global.SimTLC.register("cyk", mountCyk);
})(typeof window !== "undefined" ? window : globalThis);
