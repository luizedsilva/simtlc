/*
 * simtlc — ativacao: árvore de ativação e pilha de execução.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="ativacao" data-programa="quicksort"
 *        data-entrada="95, 60, 10, 40, 30, 1, 20, 90, 70, 80, 50"></div>
 *
 * O simulador executa um programa recursivo, registra cada chamada e cada retorno e
 * mostra, passo a passo, a árvore de ativação (finalizadas, vivas na pilha, a ativa e
 * as que ainda vão ocorrer, pontilhadas), a pilha de registros de ativação e o rastro
 * “Entra no / Sai do” do livro.
 *
 * Programas: quicksort (o do livro, com partition), fatorial, fibonacci e hanoi.
 *
 * Opções (atributos data-*):
 *   programa   quicksort | fatorial | fibonacci | hanoi
 *   entrada    o vetor (quicksort) ou n
 *   passo      número do passo inicial (padrão 0; "fim" para o último)
 *
 * Os algoritmos ficam em SimTLC.ativacao e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  const MAX_NODES = 400;

  // =========================================================
  // Registro das ativações
  // =========================================================

  function tracer() {
    const nodes = [];
    const events = [];
    const stack = [];
    const T = { nodes, events, array: null, output: [] };
    function snap(type, node, note) {
      events.push({
        type, node, note,
        frames: stack.map((n) => ({ id: n.id, locals: Object.assign({}, n.locals) })),
        array: T.array ? T.array.slice() : null,
        out: T.output.length,
      });
    }
    // name: nome da rotina; args: [[nome, valor]]; body(frame) devolve o resultado
    T.call = function (name, args, short, body) {
      if (nodes.length >= MAX_NODES) throw new Error(`a execução passa de ${MAX_NODES} ativações; use uma entrada menor.`);
      const node = {
        id: nodes.length, name, short, args, parent: stack.length ? stack[stack.length - 1].id : null,
        children: [], depth: stack.length, locals: {}, ret: undefined,
      };
      if (node.parent !== null) nodes[node.parent].children.push(node.id);
      nodes.push(node);
      stack.push(node);
      snap("call", node.id);
      const r = body(node);
      node.ret = r;
      snap("return", node.id);
      stack.pop();
      return r;
    };
    T.note = function (text) { if (events.length) events[events.length - 1].note = text; };
    return T;
  }

  const argText = (n) => n.args.map((a) => a[1]).join(", ");
  const callText = (n) => `${n.name}(${argText(n)})`;

  // =========================================================
  // Programas
  // =========================================================

  const PROGRAMS = {
    quicksort: {
      title: "Quicksort (livro)",
      entrada: "95, 60, 10, 40, 30, 1, 20, 90, 70, 80, 50",
      hint: "vetor, valores separados por vírgula",
      source: `int partition(int p, int r) {
    int x = a[r]; /* pivô */
    int i = p - 1;
    for (int j = p; j < r; j++)
        if (a[j] <= x) { i++; troca(a[i], a[j]); }
    troca(a[i + 1], a[r]);
    return i + 1;
}

void qSort(int m, int n) {
    if (m < n) {
        int i = partition(m, n);
        qSort(m, i - 1);
        qSort(i + 1, n);
    }
}

int main() {
    qSort(0, TAM);
}`,
      parse(text) {
        const v = String(text).split(/[\s,;]+/).filter(Boolean).map(Number);
        if (!v.length || v.some((x) => !Number.isFinite(x))) throw new Error("informe os valores do vetor, separados por vírgula.");
        if (v.length > 40) throw new Error("use um vetor de no máximo 40 valores.");
        return v;
      },
      run(T, a) {
        T.array = a.slice();
        const A = T.array;
        function partition(p, r) {
          return T.call("partition", [["p", p], ["r", r]], "p", (f) => {
            const x = A[r];
            let i = p - 1;
            for (let j = p; j < r; j++) {
              if (A[j] <= x) { i++; [A[i], A[j]] = [A[j], A[i]]; }
            }
            [A[i + 1], A[r]] = [A[r], A[i + 1]];
            f.locals.x = x;
            return i + 1;
          });
        }
        function qSort(m, n) {
          T.call("qSort", [["m", m], ["n", n]], "q", (f) => {
            if (m < n) {
              const i = partition(m, n);
              f.locals.i = i;
              qSort(m, i - 1);
              qSort(i + 1, n);
            }
          });
        }
        T.call("main", [], "main", () => { qSort(0, A.length - 1); });
      },
    },
    fatorial: {
      title: "Fatorial",
      entrada: "4",
      hint: "n (0 a 12)",
      source: `int fat(int n) {
    if (n <= 1)
        return 1;
    return n * fat(n - 1);
}

int main() {
    printf("%d", fat(N));
}`,
      parse: (t) => intIn(t, 0, 12),
      run(T, n) {
        const fat = (k) => T.call("fat", [["n", k]], "fat", () => (k <= 1 ? 1 : k * fat(k - 1)));
        T.call("main", [], "main", (f) => { f.locals.r = fat(n); T.output.push(String(f.locals.r)); });
      },
    },
    fibonacci: {
      title: "Fibonacci",
      entrada: "5",
      hint: "n (0 a 10)",
      source: `int fib(int n) {
    if (n < 2)
        return n;
    return fib(n - 1) + fib(n - 2);
}

int main() {
    printf("%d", fib(N));
}`,
      parse: (t) => intIn(t, 0, 10),
      run(T, n) {
        const fib = (k) => T.call("fib", [["n", k]], "fib", (f) => {
          if (k < 2) return k;
          f.locals.a = fib(k - 1);
          f.locals.b = fib(k - 2);
          return f.locals.a + f.locals.b;
        });
        T.call("main", [], "main", (f) => { f.locals.r = fib(n); T.output.push(String(f.locals.r)); });
      },
    },
    hanoi: {
      title: "Torres de Hanói",
      entrada: "3",
      hint: "número de discos (1 a 5)",
      source: `void hanoi(int n, char o, char d, char a) {
    if (n > 0) {
        hanoi(n - 1, o, a, d);
        printf("%c -> %c\\n", o, d);
        hanoi(n - 1, a, d, o);
    }
}

int main() {
    hanoi(N, 'A', 'C', 'B');
}`,
      parse: (t) => intIn(t, 1, 5),
      run(T, n) {
        const hanoi = (k, o, d, a) => T.call("hanoi", [["n", k], ["o", o], ["d", d], ["a", a]], "h", () => {
          if (k > 0) {
            hanoi(k - 1, o, a, d);
            T.output.push(`${o} -> ${d}`);
            hanoi(k - 1, a, d, o);
          }
        });
        T.call("main", [], "main", () => { hanoi(n, "A", "C", "B"); });
      },
    },
  };

  function intIn(t, lo, hi) {
    const s = String(t).trim();
    if (!/^\d+$/.test(s)) throw new Error(`informe um número inteiro de ${lo} a ${hi}.`);
    const n = parseInt(s, 10);
    if (n < lo || n > hi) throw new Error(`use um valor de ${lo} a ${hi}.`);
    return n;
  }

  function trace(programa, entrada) {
    const P = PROGRAMS[programa];
    if (!P) throw new Error(`programa “${programa}” desconhecido.`);
    const T = tracer();
    P.run(T, P.parse(entrada));
    return { nodes: T.nodes, events: T.events, output: T.output, program: programa };
  }

  // Estado no passo k: status de cada ativação e a ativa (topo da pilha).
  function stateAt(tr, k) {
    const status = new Array(tr.nodes.length).fill("futura");
    for (let e = 0; e <= k; e++) {
      const ev = tr.events[e];
      status[ev.node] = ev.type === "call" ? "viva" : "finalizada";
    }
    const ev = tr.events[k];
    // no retorno, o registro da rotina que terminou já saiu da pilha
    const frames = ev.type === "return" ? ev.frames.slice(0, -1) : ev.frames;
    const top = frames.length ? frames[frames.length - 1].id : null;
    if (top !== null) status[top] = "ativa";
    return { status, frames, top, event: ev };
  }

  // Rastro no formato do livro: “...Entra no qSort(0,10)”
  function traceLines(tr) {
    return tr.events.map((ev) => {
      const n = tr.nodes[ev.node];
      const dots = "...".repeat(n.depth);
      return `${dots}${ev.type === "call" ? "Entra no" : "Sai do"} ${n.name}(${n.args.map((a) => a[1]).join(",")})`;
    });
  }

  function nodeLabel(n) {
    const args = n.args.map((a) => a[1]).join(",");
    const base = n.short === "main" ? "main" : `${n.short}(${args})`;
    return n.ret !== undefined ? `${base} = ${n.ret}` : base;
  }

  function toDot(tr) {
    const q = (s) => JSON.stringify(s);
    const lines = [
      "digraph A {",
      '  graph [bgcolor="transparent", pad="0.15", nodesep="0.18", ranksep="0.38", ordering="out"];',
      '  node [shape=box, style="rounded,filled", fillcolor="white", color="#1f2328", penwidth=1.2,',
      '        fontname="Helvetica", fontsize=11, height=0.3, margin="0.08,0.03"];',
      '  edge [color="#57606a", arrowhead=none, penwidth=1];',
    ];
    for (const n of tr.nodes) lines.push(`  n${n.id} [label=${q(nodeLabel(n))}, class="an-${n.id}"];`);
    for (const n of tr.nodes) if (n.parent !== null) lines.push(`  n${n.parent} -> n${n.id} [class="ae-${n.id}"];`);
    lines.push("}");
    return lines.join("\n");
  }

  const algorithms = { PROGRAMS, trace, stateAt, traceLines, nodeLabel, toDot, callText };

  // =========================================================
  // Interface
  // =========================================================

  function mountAtivacao(target, opts) {
    const { el, button, tabs } = global.SimTLC.ui;
    const root = el("div", "simtlc-root");

    const bar = el("div", "simtlc-toolbar");
    const pLabel = el("label", "simtlc-label", "Programa");
    const sel = el("select", "simtlc-input");
    for (const [id, p] of Object.entries(PROGRAMS)) {
      const o = el("option", "", p.title);
      o.value = id;
      sel.append(o);
    }
    sel.value = PROGRAMS[opts.programa] ? opts.programa : "quicksort";
    pLabel.append(sel);
    const eLabel = el("label", "simtlc-label simtlc-grow", "Entrada");
    const entry = el("input", "simtlc-input simtlc-mono");
    entry.spellcheck = false;
    entry.setAttribute("autocomplete", "off");
    entry.value = opts.entrada || (opts.text && opts.text.trim()) || PROGRAMS[sel.value].entrada;
    eLabel.append(entry);
    bar.append(pLabel, eLabel);

    const ctl = el("div", "simtlc-steps simtlc-wrap");
    const bFirst = button("⏮", "simtlc-small", "Voltar ao início");
    const bPrev = button("◀", "simtlc-small", "Evento anterior");
    const bNext = button("▶", "simtlc-small", "Próximo evento (chamada ou retorno)");
    const bPlay = button("⏵ Executar", "simtlc-primary", "Executar com animação");
    const bEnd = button("⏭", "simtlc-small", "Ir ao fim da execução");
    const counter = el("span", "simtlc-help");
    ctl.append(bFirst, bPrev, bNext, bPlay, bEnd, counter);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const body = el("div", "simtlc-panel");
    const msg = el("div", "simtlc-at-msg");
    msg.setAttribute("aria-live", "polite");
    const arrView = el("div", "simtlc-at-array simtlc-mono");
    const grid = el("div", "simtlc-at-grid");
    const treeCol = el("div", "simtlc-at-col");
    treeCol.append(el("div", "simtlc-mvs-title", "Árvore de ativação"));
    const treeBox = el("div", "simtlc-diagram simtlc-at-tree");
    const legend = el("div", "simtlc-at-legend");
    for (const [cls, txt] of [["finalizada", "finalizada"], ["viva", "suspensa na pilha"], ["ativa", "ativa"], ["futura", "ainda não ocorreu"]]) {
      const it = el("span", "simtlc-at-key simtlc-at-" + cls, txt);
      legend.append(it);
    }
    treeCol.append(treeBox, legend);
    const stackCol = el("div", "simtlc-at-col simtlc-at-stackcol");
    stackCol.append(el("div", "simtlc-mvs-title", "Pilha de execução"));
    const stackBox = el("div", "simtlc-at-stack");
    stackCol.append(stackBox);
    grid.append(treeCol, stackCol);

    const tb = tabs([["rastro", "Rastro da execução"], ["codigo", "Código"], ["saida", "Saída"]]);
    const pTrace = el("div", "simtlc-mvs-list simtlc-at-trace simtlc-mono");
    const pCode = el("pre", "simtlc-at-code simtlc-mono");
    const pOut = el("div", "simtlc-mvs-term simtlc-mono");
    const panes = { rastro: pTrace, codigo: pCode, saida: pOut };
    const paneBox = el("div", "simtlc-mt-panes");
    paneBox.append(pTrace, pCode, pOut);

    body.append(ctl, msg, arrView, grid, tb.bar, paneBox);
    root.append(bar, error, body);
    target.appendChild(root);

    let tr = null;
    let k = 0;
    let svg = null;
    let timer = null;
    let renderId = 0;

    function stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      bPlay.textContent = "⏵ Executar";
    }

    function load(keepStep) {
      stop();
      error.hidden = true;
      const P = PROGRAMS[sel.value];
      entry.placeholder = P.hint;
      pCode.textContent = P.source;
      try {
        tr = trace(sel.value, entry.value);
        k = keepStep === "fim" ? tr.events.length - 1 : Math.min(Math.max(0, keepStep | 0), tr.events.length - 1);
      } catch (e) {
        tr = null;
        error.textContent = "Erro: " + e.message;
        error.hidden = false;
      }
      pTrace.textContent = "";
      if (tr) {
        traceLines(tr).forEach((line, e) => {
          const row = el("div", "simtlc-mt-seqrow simtlc-at-" + tr.events[e].type, line);
          row.addEventListener("click", () => { stop(); k = e; render(); });
          pTrace.append(row);
        });
      }
      drawTree();
      render();
    }

    async function drawTree() {
      const id = ++renderId;
      svg = null;
      treeBox.textContent = "";
      if (!tr) return;
      try {
        const node = await global.SimTLC.graphviz(toDot(tr));
        if (id !== renderId) return;
        treeBox.textContent = "";
        treeBox.append(node);
        svg = node;
        paint();
      } catch (e) {
        if (id === renderId) treeBox.textContent = "Não foi possível desenhar a árvore: " + e.message;
      }
    }

    function paint() {
      if (!svg || !tr) return;
      const st = stateAt(tr, k);
      for (const n of tr.nodes) {
        const g = svg.querySelector(".an-" + n.id);
        if (g) g.setAttribute("data-st", st.status[n.id]);
        const e = svg.querySelector(".ae-" + n.id);
        if (e) e.setAttribute("data-st", st.status[n.id]);
      }
      const cur = svg.querySelector(".an-" + st.event.node);
      if (cur && treeBox.scrollWidth > treeBox.clientWidth) {
        const box = cur.getBoundingClientRect();
        const host = treeBox.getBoundingClientRect();
        const dx = box.left + box.width / 2 - (host.left + host.width / 2);
        if (Math.abs(dx) > host.width / 3) treeBox.scrollLeft += dx;
      }
    }

    function render() {
      for (const b of [bFirst, bPrev, bNext, bPlay, bEnd]) b.disabled = !tr;
      msg.textContent = "";
      arrView.textContent = "";
      stackBox.textContent = "";
      pOut.textContent = "";
      counter.textContent = "";
      if (!tr) return;
      const last = tr.events.length - 1;
      bFirst.disabled = bPrev.disabled = k === 0;
      bNext.disabled = bEnd.disabled = k === last;
      bPlay.disabled = k === last && !timer;
      counter.textContent = `evento ${k + 1} de ${tr.events.length}`;
      const st = stateAt(tr, k);
      const ev = st.event;
      const n = tr.nodes[ev.node];

      // mensagem
      if (ev.type === "call") {
        msg.textContent = `Chamada ${callText(n)}: o registro de ativação é criado e empilhado` +
          (n.parent !== null ? `; ${callText(tr.nodes[n.parent])} fica suspensa.` : ".");
      } else {
        const back = n.parent !== null ? ` A execução volta a ${callText(tr.nodes[n.parent])}.` : " Fim da execução.";
        msg.textContent = `Retorno de ${callText(n)}${n.ret !== undefined ? ` com o valor ${n.ret}` : ""}: o registro é desempilhado.${back}`;
      }

      // vetor (quicksort)
      if (ev.array) {
        const range = n.name === "main" ? null : [n.args[0][1], n.args[1][1]];
        ev.array.forEach((v, i) => {
          const c = el("span", "simtlc-at-cell", String(v));
          c.append(el("small", "", String(i)));
          if (range && i >= range[0] && i <= range[1]) c.classList.add("simtlc-at-in");
          if (ev.type === "return" && n.name === "partition" && i === n.ret) c.classList.add("simtlc-at-pivot");
          arrView.append(c);
        });
      }

      // pilha: topo primeiro
      const frames = st.frames.slice().reverse();
      if (!frames.length) stackBox.append(el("div", "simtlc-help", "pilha vazia"));
      else stackBox.append(el("div", "simtlc-at-toplabel", "topo"));
      frames.forEach((f, idx) => {
        const node = tr.nodes[f.id];
        const box = el("div", "simtlc-at-frame" + (idx === 0 ? " simtlc-at-cur" : ""));
        box.append(el("div", "simtlc-at-fname", node.name === "main" ? "main" : `${node.name}(${argText(node)})`));
        const parts = node.args.map((a) => `${a[0]} = ${a[1]}`);
        for (const [key, v] of Object.entries(f.locals)) parts.push(`${key} = ${v}`);
        box.append(el("div", "simtlc-at-fvars", parts.join("   ") || (idx === 0 ? "ativa" : "")));
        stackBox.append(box);
      });

      // rastro
      const rows = pTrace.children;
      for (let e = 0; e < rows.length; e++) {
        rows[e].classList.toggle("simtlc-selected", e === k);
        rows[e].classList.toggle("simtlc-at-later", e > k);
      }
      if (tb.current() === "rastro" && rows[k]) {
        const r = rows[k];
        if (r.offsetTop < pTrace.scrollTop || r.offsetTop + r.offsetHeight > pTrace.scrollTop + pTrace.clientHeight) pTrace.scrollTop = r.offsetTop - pTrace.clientHeight / 2;
      }

      // saída
      const out = tr.output.slice(0, ev.out);
      if (!out.length) pOut.append(el("div", "simtlc-help", tr.output.length ? "(nada escrito até aqui)" : "(este programa não escreve nada)"));
      for (const line of out) pOut.append(el("div", "simtlc-mvs-out", line));

      paint();
    }

    const delay = () => 600;
    function tick() {
      if (k >= tr.events.length - 1) { stop(); render(); return; }
      k++;
      render();
      timer = setTimeout(tick, delay());
    }

    bFirst.addEventListener("click", () => { stop(); k = 0; render(); });
    bPrev.addEventListener("click", () => { stop(); k = Math.max(0, k - 1); render(); });
    bNext.addEventListener("click", () => { stop(); k = Math.min(tr.events.length - 1, k + 1); render(); });
    bEnd.addEventListener("click", () => { stop(); k = tr.events.length - 1; render(); });
    bPlay.addEventListener("click", () => {
      if (timer) { stop(); render(); return; }
      if (k >= tr.events.length - 1) k = 0;
      bPlay.textContent = "⏸ Pausar";
      timer = setTimeout(tick, 100);
    });
    sel.addEventListener("change", () => { entry.value = PROGRAMS[sel.value].entrada; load(0); });
    let debounce = null;
    entry.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(() => load(0), 400); });
    tb.onChange((id) => { for (const p in panes) panes[p].hidden = p !== id; render(); });
    tb.select("rastro");

    load(opts.passo === "fim" ? "fim" : parseInt(opts.passo, 10) || 0);
    return {
      load,
      setProgram(p, e) { sel.value = p; entry.value = e != null ? e : PROGRAMS[p].entrada; load(0); },
      go(step) { stop(); k = Math.min(Math.max(0, step), tr.events.length - 1); render(); },
      get trace() { return tr; },
    };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.ativacao = algorithms;
  if (global.SimTLC.register) global.SimTLC.register("ativacao", mountAtivacao);
})(typeof window !== "undefined" ? window : globalThis);
