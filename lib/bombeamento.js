/*
 * simtlc — bombeamento: o lema do bombeamento para linguagens regulares.
 *
 * Uso numa página (depois de lib/simtlc.js e lib/er-af.js):
 *
 *   <div class="simtlc" data-sim="bombeamento" data-p="4">0n1n</div>
 *
 * O texto do elemento é a linguagem: o nome de uma linguagem do catálogo (abaixo) ou
 * uma expressão regular, na sintaxe do er-af. Para uma expressão regular, p é o número
 * de estados do AFD mínimo e o simulador mostra o caminho de estados percorrido.
 *
 * Opções (atributos data-*):
 *   p        comprimento de bombeamento inicial (só nas linguagens do catálogo)
 *   cadeia   cadeia s inicial (padrão: a sugerida para a linguagem)
 *   x, y     |x| e |y| iniciais
 *   i        expoente inicial
 *
 * Os algoritmos ficam em SimTLC.bombeamento e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  const count = (s, c) => [...s].filter((ch) => ch === c).length;
  const only = (re) => (s) => re.test(s);

  // Linguagens não regulares do livro (seção "Lema do bombeamento").
  const CATALOG = [
    {
      id: "0n1n",
      name: "{ 0ⁿ1ⁿ | n ≥ 0 }",
      info: "Mesma quantidade de 0s e 1s, com os 0s antes dos 1s.",
      member: (s) => only(/^0*1*$/)(s) && count(s, "0") === count(s, "1"),
      suggest: (p) => "0".repeat(p) + "1".repeat(p),
    },
    {
      id: "iguais",
      name: "{ w | w tem tantos 0s quanto 1s }",
      info: "Igual número de 0s e 1s, em qualquer ordem. Compare s = 0ᵖ1ᵖ com s = (01)ᵖ.",
      member: (s) => only(/^[01]*$/)(s) && count(s, "0") === count(s, "1"),
      suggest: (p) => "0".repeat(p) + "1".repeat(p),
    },
    {
      id: "ww",
      name: "{ ww | w ∈ {0,1}* }",
      info: "Uma palavra repetida duas vezes.",
      member: (s) => only(/^[01]*$/)(s) && s.length % 2 === 0 && s.slice(0, s.length / 2) === s.slice(s.length / 2),
      suggest: (p) => "0".repeat(p) + "1" + "0".repeat(p) + "1",
    },
    {
      id: "palindromos",
      name: "Palíndromos sobre {0,1}",
      info: "Cadeias iguais ao seu reverso.",
      member: (s) => only(/^[01]*$/)(s) && s === [...s].reverse().join(""),
      suggest: (p) => "0".repeat(p) + "1" + "0".repeat(p),
    },
    {
      id: "quadrados",
      name: "{ 1^(n²) | n ≥ 0 }",
      info: "Cadeias de 1s cujo comprimento é um quadrado perfeito.",
      member: (s) => only(/^1*$/)(s) && Math.round(Math.sqrt(s.length)) ** 2 === s.length,
      suggest: (p) => "1".repeat(p * p),
    },
    {
      id: "0i1j",
      name: "{ 0ⁱ1ʲ | i > j }",
      info: "Mais 0s do que 1s. Aqui é preciso bombear para baixo (i = 0).",
      member: (s) => only(/^0*1*$/)(s) && count(s, "0") > count(s, "1"),
      suggest: (p) => "0".repeat(p + 1) + "1".repeat(p),
    },
    {
      id: "parenteses",
      name: "Parênteses balanceados",
      info: "Cadeias sobre { (, ) } bem aninhadas, como nas expressões aritméticas.",
      member: (s) => {
        if (!only(/^[()]*$/)(s)) return false;
        let d = 0;
        for (const ch of s) if ((d += ch === "(" ? 1 : -1) < 0) return false;
        return d === 0;
      },
      suggest: (p) => "(".repeat(p) + ")".repeat(p),
    },
  ];

  // Linguagens regulares de exemplo (expressões regulares).
  const REGULAR_EXAMPLES = ["01*0", "(ab)*", "(0|1)*01", "0*(10*10*)*"];

  // ---------- linguagem regular a partir de uma expressão ----------

  function regular(regex) {
    const E = global.SimTLC && global.SimTLC.erAf;
    if (!E) throw new Error("o er-af (lib/er-af.js) não foi carregado.");
    const dfa = E.build(regex).min;
    const delta = (q, c) => {
      const t = dfa.transitions.find((t) => t.from === q && t.symbols.includes(c));
      return t ? t.to : -1;
    };
    const start = dfa.states.find((s) => s.initial).id;
    const path = (s) => {
      const seq = [start];
      let q = start;
      for (const c of s) {
        q = delta(q, c);
        if (q < 0) return null;
        seq.push(q);
      }
      return seq;
    };
    const member = (s) => {
      const seq = path(s);
      return seq !== null && dfa.states[seq[seq.length - 1]].final;
    };
    return {
      id: regex,
      name: regex,
      regular: true,
      dfa,
      path,
      member,
      p: dfa.states.length,
      info: `Linguagem regular: p = ${dfa.states.length}, o número de estados do AFD mínimo.`,
      suggest: (p) => shortestFrom(dfa, delta, start, p),
    };
  }

  // A menor cadeia aceita com comprimento ≥ p (null se não houver).
  function shortestFrom(dfa, delta, start, p) {
    // busca em largura em (estado, min(comprimento, p))
    const key = (q, l) => q * (p + 1) + l;
    const prev = new Map([[key(start, 0), null]]);
    const queue = [[start, 0]];
    while (queue.length) {
      const [q, l] = queue.shift();
      if (l === p && dfa.states[q].final) {
        let k = key(q, l);
        let s = "";
        while (prev.get(k)) {
          const [pk, c] = prev.get(k);
          s = c + s;
          k = pk;
        }
        return s;
      }
      for (const c of dfa.alphabet) {
        const r = delta(q, c);
        if (r < 0) continue;
        const nk = key(r, Math.min(l + 1, p));
        if (!prev.has(nk)) {
          prev.set(nk, [key(q, l), c]);
          queue.push([r, Math.min(l + 1, p)]);
        }
      }
    }
    return null;
  }

  function language(spec) {
    const text = String(spec || "").trim();
    const found = CATALOG.find((L) => L.id === text || L.name === text);
    if (found) return Object.assign({ regular: false }, found);
    return regular(text);
  }

  // ---------- o lema ----------

  // s = xyz, com |x| = a e |y| = b; as partes saem como listas de símbolos
  const split = (s, a, b) => {
    const c = [...s];
    return { x: c.slice(0, a), y: c.slice(a, a + b), z: c.slice(a + b) };
  };
  const pump = (s, a, b, i) => {
    const { x, y, z } = split(s, a, b);
    return x.join("") + y.join("").repeat(i) + z.join("");
  };

  // Todas as decomposições com |y| > 0 e |xy| ≤ p; para cada uma, o primeiro i em
  // 0..maxI que tira a cadeia da linguagem (ou -1, se resiste).
  function decompositions(L, s, p, maxI) {
    const chars = [...s];
    const limit = Math.min(p, chars.length);
    const list = [];
    for (let a = 0; a < limit; a++) {
      for (let b = 1; a + b <= limit; b++) {
        const inL = [];
        for (let i = 0; i <= maxI; i++) inL.push(L.member(pump(s, a, b, i)));
        list.push({ a, b, inL, breaks: inL.indexOf(false) });
      }
    }
    return list;
  }

  // Decomposição dada pelo caminho do AFD: o primeiro estado repetido entre os p+1 primeiros.
  function dfaSplit(L, s) {
    const seq = L.path(s);
    if (!seq) return null;
    const seen = new Map();
    for (let k = 0; k < seq.length && k <= L.p; k++) {
      if (seen.has(seq[k])) return { a: seen.get(seq[k]), b: k - seen.get(seq[k]) };
      seen.set(seq[k], k);
    }
    return null;
  }

  const algorithms = { CATALOG, REGULAR_EXAMPLES, language, regular, split, pump, decompositions, dfaSplit };

  // =========================================================
  // Interface
  // =========================================================

  const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const sup = (n) => String(n).split("").map((d) => SUP[d]).join("");
  const show = (w) => (w === "" ? "ε" : w);
  const MAX_P = 10;
  const MAX_I = 5;

  function mountBombeamento(target, opts) {
    const { el, button } = global.SimTLC.ui;
    const root = el("div", "simtlc-root");

    // ---------- 1. linguagem e p ----------
    const bar = el("div", "simtlc-toolbar");
    const langLabel = el("label", "simtlc-label", "Linguagem");
    const select = el("select", "simtlc-input simtlc-select");
    const gReg = el("optgroup");
    gReg.label = "Regulares (expressão regular)";
    for (const r of REGULAR_EXAMPLES) gReg.append(new Option(r, "er:" + r));
    gReg.append(new Option("outra expressão regular…", "er:"));
    const gNon = el("optgroup");
    gNon.label = "Não regulares";
    for (const L of CATALOG) gNon.append(new Option(L.name, L.id));
    select.append(gReg, gNon);
    langLabel.append(select);
    const erLabel = el("label", "simtlc-label", "Expressão regular");
    const erInput = el("input", "simtlc-input simtlc-mono");
    erInput.spellcheck = false;
    erInput.setAttribute("autocomplete", "off");
    erLabel.append(erInput);
    const pLabel = el("label", "simtlc-label simtlc-narrow", "p");
    const pInput = el("input", "simtlc-input simtlc-mono");
    pInput.type = "number";
    pInput.min = 1;
    pInput.max = MAX_P;
    pLabel.append(pInput);
    const bAdvP = button("Adversário escolhe p", "", "Um valor de p ao acaso, entre 3 e 7");
    bar.append(langLabel, erLabel, pLabel, bAdvP);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const body = el("div", "simtlc-panel");
    const info = el("p", "simtlc-help simtlc-info");

    // ---------- 2. cadeia ----------
    const sRow = el("div", "simtlc-row");
    const sLabel = el("label", "simtlc-label", "Cadeia s ∈ L, com |s| ≥ p");
    const sInput = el("input", "simtlc-input simtlc-mono");
    sInput.spellcheck = false;
    sInput.setAttribute("autocomplete", "off");
    sLabel.append(sInput);
    const bSuggest = button("Sugerir", "", "Uma cadeia da linguagem com |s| ≥ p");
    sRow.append(sLabel, bSuggest);
    const sStatus = el("div", "simtlc-verdict");

    // ---------- 3. decomposição ----------
    const dRow = el("div", "simtlc-row simtlc-sliders");
    const slider = (label, min, max) => {
      const wrap = el("label", "simtlc-label simtlc-slider");
      const head = el("span");
      const input = el("input");
      input.type = "range";
      input.min = min;
      input.max = max;
      wrap.append(head, input);
      return { wrap, head, input, label };
    };
    const sx = slider("|x|", 0, 3);
    const sy = slider("|y|", 1, 4);
    const si = slider("i", 0, MAX_I);
    const bDfa = button("Pelo autômato", "", "A decomposição dada pelo estado repetido no caminho do AFD");
    const bAdv = button("Adversário escolhe", "", "A decomposição mais difícil de quebrar");
    const dBtns = el("span", "simtlc-steps");
    dBtns.append(bDfa, bAdv);
    dRow.append(sx.wrap, sy.wrap, si.wrap, dBtns);

    const view = el("div", "simtlc-pumpview");
    const verdict = el("div", "simtlc-verdict");
    verdict.setAttribute("aria-live", "polite");

    // ---------- 4. todas as decomposições ----------
    const conclusion = el("div", "simtlc-conclusion");
    const tableBox = el("details", "simtlc-details");
    const tableSum = el("summary", "");
    const tableHost = el("div", "simtlc-tablehost");
    tableBox.append(tableSum, tableHost);
    if (target.dataset.layout === "page") tableBox.open = true;

    body.append(info, sRow, sStatus, dRow, view, verdict, conclusion, tableBox);
    root.append(bar, error, body);
    target.appendChild(root);

    // ---------- estado ----------
    let L = null;
    let p = 4;
    let s = "";
    let ok = false;
    let a = 0;
    let b = 1;
    let i = 2;

    function setLanguage(value, keepWord) {
      error.hidden = true;
      try {
        if (value.startsWith("er:")) {
          erLabel.hidden = false;
          if (value.length > 3) erInput.value = value.slice(3);
          L = regular(erInput.value.trim() || "ε");
        } else {
          erLabel.hidden = true;
          L = language(value);
        }
      } catch (e) {
        L = null;
        error.textContent = "Erro na expressão regular: " + e.message;
        error.hidden = false;
      }
      if (L && L.regular) {
        p = L.p;
        pInput.value = p;
        pInput.disabled = true;
        bAdvP.hidden = true;
        bDfa.hidden = false;
      } else {
        p = clamp(parseInt(pInput.value, 10) || 4, 1, MAX_P);
        pInput.value = p;
        pInput.disabled = false;
        bAdvP.hidden = false;
        bDfa.hidden = true;
      }
      info.textContent = L ? L.info : "";
      if (!keepWord) suggest();
      else applyWord();
    }

    function suggest() {
      const w = L ? L.suggest(p) : "";
      sInput.value = w == null ? "" : w;
      applyWord(w == null);
    }

    function applyWord(none) {
      s = sInput.value.trim();
      if (!L) {
        ok = false;
      } else if (none) {
        ok = false;
        sStatus.textContent = `A linguagem não tem cadeias com |s| ≥ p = ${p}: ela é finita, e o lema vale sem nada a verificar.`;
        sStatus.className = "simtlc-verdict";
      } else {
        const inL = L.member(s);
        ok = inL && [...s].length >= p;
        sStatus.className = "simtlc-verdict " + (ok ? "simtlc-ok" : "simtlc-no");
        sStatus.textContent = !inL
          ? `“${show(s)}” não pertence à linguagem. Escolha s ∈ L.`
          : !ok
            ? `|s| = ${[...s].length} < p = ${p}: o lema só fala de cadeias com |s| ≥ p.`
            : `s ∈ L e |s| = ${[...s].length} ≥ p = ${p}. Agora o adversário escolhe s = xyz, com |y| > 0 e |xy| ≤ p.`;
      }
      a = 0;
      b = 1;
      const d = ok && L.regular ? dfaSplit(L, s) : null;
      if (d) ({ a, b } = d);
      update();
    }

    function clamp(v, lo, hi) {
      return Math.max(lo, Math.min(hi, v));
    }

    function update() {
      const n = [...s].length;
      const limit = Math.min(p, n);
      a = clamp(a, 0, Math.max(0, limit - 1));
      b = clamp(b, 1, Math.max(1, limit - a));
      sx.input.max = Math.max(0, limit - 1);
      sy.input.max = Math.max(1, limit - a);
      sx.input.value = a;
      sy.input.value = b;
      si.input.value = i;
      sx.head.textContent = `|x| = ${a}`;
      sy.head.textContent = `|y| = ${b}`;
      si.head.textContent = `i = ${i}`;
      for (const x of [sx.input, sy.input, si.input, bDfa, bAdv]) x.disabled = !ok;
      draw();
      table();
    }

    // ---------- desenho ----------
    const SVGNS = "http://www.w3.org/2000/svg";
    function svgEl(tag, attrs, text) {
      const e = document.createElementNS(SVGNS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      if (text != null) e.textContent = text;
      return e;
    }
    const seg = (k, x, yl) => (k < x ? "x" : k < x + yl ? "y" : "z");

    function draw() {
      view.textContent = "";
      verdict.textContent = "";
      verdict.className = "simtlc-verdict";
      if (!ok) return;
      const chars = [...s];
      const n = chars.length;
      const C = 26; // largura de cada símbolo
      const left = 62;
      const path = L.regular ? L.path(s) : null;
      const top = path ? 70 : 24;
      const W = Math.max(left + n * C + 16, left + 250);
      const H = top + C + 44;
      const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "simtlc-pumpsvg", role: "img" });
      // escala fixa: o tamanho das letras não depende do comprimento da cadeia;
      // cadeias longas rolam para o lado
      svg.style.width = Math.round(W * 1.35) + "px";
      svg.setAttribute("aria-label", `s = ${s}, x = ${show(chars.slice(0, a).join(""))}, y = ${chars.slice(a, a + b).join("")}`);

      // estados percorridos pelo AFD
      if (path) {
        const cy = 34;
        svg.append(svgEl("text", { x: 4, y: cy + 4, class: "simtlc-svglabel" }, "estados"));
        const loop = path[a] === path[a + b];
        if (loop) {
          const x1 = left + a * C;
          const x2 = left + (a + b) * C;
          svg.append(svgEl("path", {
            d: `M ${x1} ${cy - 10} C ${x1} ${cy - 32}, ${x2} ${cy - 32}, ${x2} ${cy - 10}`,
            class: "simtlc-loop",
          }));
        }
        for (let k = 0; k <= n; k++) {
          const cx = left + k * C;
          const hl = loop && (k === a || k === a + b);
          svg.append(svgEl("circle", { cx, cy, r: 10, class: "simtlc-state" + (hl ? " simtlc-y" : "") }));
          if (L.dfa.states[path[k]].final) svg.append(svgEl("circle", { cx, cy, r: 7.5, class: "simtlc-state-in" }));
          svg.append(svgEl("text", { x: cx, y: cy + 3.5, class: "simtlc-statename" }, "q" + path[k]));
        }
      }

      // a cadeia s, com x, y e z
      svg.append(svgEl("text", { x: 4, y: top + C / 2 + 5, class: "simtlc-svglabel simtlc-big" }, "s"));
      chars.forEach((c, k) => {
        const g = seg(k, a, b);
        svg.append(svgEl("rect", { x: left + k * C, y: top, width: C, height: C, class: "simtlc-seg-" + g }));
        svg.append(svgEl("text", { x: left + k * C + C / 2, y: top + C / 2 + 5, class: "simtlc-sym" }, c));
      });
      // chaves x, y, z
      for (const [name, from, to] of [["x", 0, a], ["y", a, a + b], ["z", a + b, n]]) {
        if (to <= from) continue;
        const x1 = left + from * C + 2;
        const x2 = left + to * C - 2;
        svg.append(svgEl("line", { x1, y1: top - 5, x2, y2: top - 5, class: "simtlc-brace-" + name }));
        svg.append(svgEl("text", { x: (x1 + x2) / 2, y: top - 9, class: "simtlc-segname simtlc-txt-" + name }, name));
      }
      // os p primeiros símbolos
      const pe = Math.min(p, n);
      const yb = top + C + 10;
      svg.append(svgEl("path", { d: `M ${left} ${yb - 4} V ${yb} H ${left + pe * C} V ${yb - 4}`, class: "simtlc-pmark" }));
      svg.append(svgEl("text", { x: left, y: yb + 15, class: "simtlc-svglabel" }, 
        `p = ${p} primeiros símbolos (|xy| = ${a + b} ≤ p)`));
      view.append(svg);

      // cadeia bombeada
      const { x, y, z } = split(chars, a, b);
      const pumped = el("div", "simtlc-pumped simtlc-mono");
      const lab = el("span", "simtlc-pumplabel", "xy" + sup(i) + "z =");
      pumped.append(lab);
      const cells = el("span", "simtlc-cells");
      const cell = (c, g, extra) => cells.append(el("span", "simtlc-cell simtlc-seg-" + g + (extra || ""), c));
      x.forEach((c) => cell(c, "x"));
      for (let k = 0; k < i; k++) y.forEach((c, j) => cell(c, "y", j === 0 && k > 0 ? " simtlc-copy" : ""));
      z.forEach((c) => cell(c, "z"));
      if (!x.length && !z.length && i === 0) cells.append(el("span", "simtlc-cell simtlc-empty", "ε"));
      pumped.append(cells);
      view.append(pumped);

      const w = x.join("") + y.join("").repeat(i) + z.join("");
      const inL = L.member(w);
      verdict.className = "simtlc-verdict " + (inL ? "simtlc-ok" : "simtlc-no");
      verdict.textContent = (inL ? "✓ xy" + sup(i) + "z ∈ L: a cadeia bombeada continua na linguagem."
        : "✗ xy" + sup(i) + "z ∉ L: este i quebra a decomposição.") + ` (|xy${sup(i)}z| = ${[...w].length})`;
    }

    // ---------- tabela ----------
    function table() {
      tableHost.textContent = "";
      conclusion.textContent = "";
      conclusion.className = "simtlc-conclusion";
      if (!ok) {
        tableSum.textContent = "Todas as decomposições";
        return;
      }
      const list = decompositions(L, s, p, MAX_I);
      const resist = list.filter((d) => d.breaks < 0).length;
      tableSum.textContent = `Todas as ${list.length} decomposições com |y| > 0 e |xy| ≤ p`;
      if (resist === 0) {
        conclusion.classList.add("simtlc-no");
        conclusion.textContent = `Todas as ${list.length} decomposições são quebradas por algum i: para p = ${p}, s contradiz o lema. Uma prova repete esse argumento para qualquer p.`;
      } else if (L.regular) {
        conclusion.classList.add("simtlc-ok");
        conclusion.textContent = `${resist} de ${list.length} decomposições resistem (i = 0…${MAX_I}), como o lema garante para uma linguagem regular.`;
      } else {
        conclusion.textContent = `${resist} de ${list.length} decomposições resistem (i = 0…${MAX_I}): esta cadeia não leva à contradição. Escolha outra s.`;
      }
      const t = el("table", "simtlc-table simtlc-splits");
      const head = el("tr");
      head.append(el("th", "", "x"), el("th", "", "y"), el("th", "", "z"));
      for (let k = 0; k <= MAX_I; k++) head.append(el("th", "", "i=" + k));
      head.append(el("th", "", "resultado"));
      t.append(head);
      const chars = [...s];
      for (const d of list) {
        const { x, y, z } = split(chars, d.a, d.b);
        const tr = el("tr", d.a === a && d.b === b ? "simtlc-selected" : "");
        tr.append(el("td", "simtlc-mono simtlc-txt-x", show(x.join(""))),
          el("td", "simtlc-mono simtlc-txt-y", y.join("")),
          el("td", "simtlc-mono simtlc-txt-z", show(z.join(""))));
        d.inL.forEach((v) => tr.append(el("td", v ? "simtlc-in" : "simtlc-out", v ? "∈" : "∉")));
        tr.append(el("td", d.breaks >= 0 ? "simtlc-out" : "simtlc-in", d.breaks >= 0 ? "quebra com i=" + d.breaks : "resiste"));
        tr.title = "Ver esta decomposição";
        tr.addEventListener("click", () => { a = d.a; b = d.b; update(); view.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
        t.append(tr);
      }
      tableHost.append(t);
    }

    // ---------- eventos ----------
    select.addEventListener("change", () => setLanguage(select.value));
    erInput.addEventListener("keydown", (e) => { if (e.key === "Enter") setLanguage("er:"); });
    erInput.addEventListener("change", () => setLanguage("er:"));
    pInput.addEventListener("change", () => { p = clamp(parseInt(pInput.value, 10) || 1, 1, MAX_P); pInput.value = p; suggest(); });
    bAdvP.addEventListener("click", () => { p = 3 + Math.floor(Math.random() * 5); pInput.value = p; suggest(); });
    bSuggest.addEventListener("click", suggest);
    sInput.addEventListener("keydown", (e) => { if (e.key === "Enter") applyWord(); });
    sInput.addEventListener("change", () => applyWord());
    sx.input.addEventListener("input", () => { a = +sx.input.value; update(); });
    sy.input.addEventListener("input", () => { b = +sy.input.value; update(); });
    si.input.addEventListener("input", () => { i = +si.input.value; update(); });
    bDfa.addEventListener("click", () => { const d = dfaSplit(L, s); if (d) { ({ a, b } = d); update(); } });
    bAdv.addEventListener("click", () => {
      const list = decompositions(L, s, p, MAX_I);
      const res = list.filter((d) => d.breaks < 0);
      const worst = Math.max(...list.map((d) => d.breaks));
      const cand = res.length ? res : list.filter((d) => d.breaks === worst);
      const d = cand[Math.floor(Math.random() * cand.length)];
      a = d.a;
      b = d.b;
      update();
    });

    // ---------- início ----------
    const spec = (opts.text || "0n1n").trim();
    const known = CATALOG.find((x) => x.id === spec || x.name === spec);
    if (opts.p) pInput.value = opts.p;
    if (opts.i != null) i = clamp(parseInt(opts.i, 10) || 0, 0, MAX_I);
    if (known) {
      select.value = known.id;
    } else {
      const opt = [...select.options].find((o) => o.value === "er:" + spec);
      select.value = opt ? opt.value : "er:";
      erInput.value = spec;
    }
    if (opts.cadeia != null) {
      sInput.value = opts.cadeia;
      setLanguage(known ? known.id : "er:" + spec, true);
    } else {
      setLanguage(known ? known.id : "er:" + spec);
    }
    if (opts.x != null || opts.y != null) {
      if (opts.x != null) a = parseInt(opts.x, 10) || 0;
      if (opts.y != null) b = parseInt(opts.y, 10) || 1;
      update();
    }

    return { get state() { return { L, p, s, a, b, i, ok }; } };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.bombeamento = algorithms;
  if (global.SimTLC.register) global.SimTLC.register("bombeamento", mountBombeamento);
})(typeof window !== "undefined" ? window : globalThis);
