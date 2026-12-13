/*
 * simtlc — mvs: Máquina Virtual Simples.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="mvs" data-entrada="5">
 *       INPP
 *       LEIA
 *       ESCR
 *       FIMP
 *   </div>
 *
 * O texto do elemento é o programa, uma instrução por linha. Um rótulo vem no início
 * da linha, antes da instrução (L1  NADA ou L1  ENSP); a separação pode ser feita com
 * TAB ou espaços, e o rótulo pode terminar em “:”. Comentários começam com # ou //.
 *
 * A semântica é a do interpretador mvs.c do livro: s aponta o topo da pilha (−1 com a
 * pilha vazia), d é o registrador de base, verdadeiro é 1 e falso é 0, e a divisão é
 * inteira. Instruções dos capítulos 6 e 8: CRCT CRVG ARZG AMEM DMEM SOMA SUBT MULT DIVI
 * CMIG CMMA CMME CONJ DISJ NEGA DSVS DSVF NADA LEIA ESCR INPP FIMP CRVL ARZL CREL CREG
 * CRVI ARMI SVCP ENSP RTSP; também CMDG (≠), CMEG (≤), CMAG (≥) e INVE (−x).
 *
 * Opções (atributos data-*):
 *   entrada   valores lidos por LEIA, separados por espaço, vírgula ou linha
 *   limite    número máximo de passos de uma execução (padrão 100000)
 *
 * Os algoritmos ficam em SimTLC.mvs e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  // nome: [tem operando?, descrição]
  const OPS = {
    CRCT: [1, "carrega a constante k"],
    CRVG: [1, "carrega o valor da variável global M[n]"],
    ARZG: [1, "armazena o topo em M[n]"],
    AMEM: [1, "aloca n posições"],
    DMEM: [1, "desaloca n posições"],
    SOMA: [0, "soma"],
    SUBT: [0, "subtrai"],
    MULT: [0, "multiplica"],
    DIVI: [0, "divide (divisão inteira)"],
    INVE: [0, "inverte o sinal"],
    CMIG: [0, "compara se igual"],
    CMDG: [0, "compara se diferente"],
    CMMA: [0, "compara se maior"],
    CMME: [0, "compara se menor"],
    CMAG: [0, "compara se maior ou igual"],
    CMEG: [0, "compara se menor ou igual"],
    CONJ: [0, "conjunção (e)"],
    DISJ: [0, "disjunção (ou)"],
    NEGA: [0, "negação (não)"],
    DSVS: [1, "desvia sempre"],
    DSVF: [1, "desvia se falso"],
    NADA: [0, "não faz nada"],
    LEIA: [0, "lê um valor"],
    ESCR: [0, "escreve o topo"],
    INPP: [0, "inicia o programa principal"],
    FIMP: [0, "fim do programa"],
    CRVL: [1, "carrega o valor local M[d + n]"],
    ARZL: [1, "armazena o topo em M[d + n]"],
    CREL: [1, "carrega o endereço local d + n"],
    CREG: [1, "carrega o endereço global n"],
    CRVI: [1, "carrega o valor indireto M[M[d + n]]"],
    ARMI: [1, "armazena o topo em M[M[d + n]]"],
    SVCP: [0, "salva o contador de programa (i + 2)"],
    ENSP: [0, "entrada em subprograma"],
    RTSP: [1, "retorno de subprograma com n parâmetros"],
  };
  const JUMPS = new Set(["DSVS", "DSVF"]);

  // =========================================================
  // Montagem
  // =========================================================

  function parseProgram(text) {
    const P = [];
    const labels = Object.create(null);
    const pending = []; // rótulos à espera da próxima instrução
    String(text).split("\n").forEach((raw, k) => {
      const line = k + 1;
      const t = raw.replace(/(#|\/\/|;).*$/, "").trim();
      if (!t) return;
      const tok = t.split(/\s+/);
      let label = null;
      if (!OPS[tok[0].toUpperCase()]) {
        label = tok.shift().replace(/:$/, "");
        if (!/^[A-Za-z_][\w]*$/.test(label)) throw new Error(`linha ${line}: “${label}” não é uma instrução nem um rótulo válido.`);
        if (labels[label] !== undefined || pending.some((p) => p.name === label)) throw new Error(`linha ${line}: o rótulo ${label} já foi definido.`);
        pending.push({ name: label, line });
        if (!tok.length) return; // rótulo sozinho: vale para a próxima instrução
      }
      const op = tok[0].toUpperCase();
      if (!OPS[op]) throw new Error(`linha ${line}: instrução “${tok[0]}” desconhecida.`);
      const needs = OPS[op][0];
      if (needs && tok.length !== 2) throw new Error(`linha ${line}: ${op} precisa de um operando.`);
      if (!needs && tok.length !== 1) throw new Error(`linha ${line}: ${op} não tem operando.`);
      const ins = { op, arg: null, target: null, label: null, line, text: raw.trim() };
      if (needs) {
        const a = tok[1];
        if (JUMPS.has(op)) ins.target = a;
        else if (/^[+-]?\d+$/.test(a)) ins.arg = parseInt(a, 10);
        else throw new Error(`linha ${line}: o operando de ${op} deve ser um número inteiro.`);
      }
      if (pending.length) {
        ins.label = pending.map((p) => p.name).join(", ");
        for (const p of pending) labels[p.name] = P.length;
        pending.length = 0;
      }
      P.push(ins);
    });
    if (pending.length) throw new Error(`linha ${pending[0].line}: o rótulo ${pending[0].name} não marca nenhuma instrução.`);
    if (!P.length) throw new Error("o programa está vazio.");
    for (const ins of P) {
      if (ins.target === null) continue;
      if (labels[ins.target] !== undefined) ins.arg = labels[ins.target];
      else if (/^\d+$/.test(ins.target)) ins.arg = parseInt(ins.target, 10);
      else throw new Error(`linha ${ins.line}: o rótulo ${ins.target} não foi definido.`);
      if (ins.arg >= P.length) throw new Error(`linha ${ins.line}: o desvio para ${ins.target} sai do programa.`);
    }
    return { P, labels };
  }

  function parseInput(text) {
    return String(text || "").split(/[\s,;]+/).filter(Boolean);
  }

  // =========================================================
  // Execução
  // =========================================================

  // Configuração: { i, s, d, M (vetor), out [], inPos, steps, halted, error, waiting, last }
  function start() {
    return { i: 0, s: -1, d: -1, M: [], out: [], inPos: 0, steps: 0, halted: false, error: null, waiting: false, last: null };
  }

  // Executa P[i]; devolve uma nova configuração, com last = { pc, ins, reads:[], writes:[], jumped }.
  function step(prog, cfg, input) {
    if (cfg.halted) return cfg;
    const P = prog.P;
    const c = Object.assign({}, cfg, { M: cfg.M.slice(), out: cfg.out.slice(), waiting: false });
    const pc = c.i;
    if (pc < 0 || pc >= P.length) return Object.assign(c, { halted: true, error: `o registrador i = ${pc} saiu do programa.` });
    const ins = P[pc];
    const n = ins.arg;
    const reads = [];
    const writes = [];
    const fail = (msg) => { throw new Error(msg); };
    const addr = (a) => {
      if (!Number.isInteger(a) || a < 0 || a > 65535) fail(`endereço M[${a}] inválido.`);
      return a;
    };
    const get = (a) => { addr(a); reads.push(a); return c.M[a] || 0; };
    const set = (a, v) => { addr(a); writes.push(a); c.M[a] = v; };
    const need = (k) => { if (c.s + 1 < k) fail(`a pilha tem ${c.s + 1} valor${c.s === 0 ? "" : "es"}; ${ins.op} precisa de ${k}.`); };
    const push = (v) => { c.s++; set(c.s, v); };
    const bin = (f) => { need(2); const b = get(c.s), a = get(c.s - 1); c.s--; set(c.s, f(a, b)); };
    let next = pc + 1;
    try {
      switch (ins.op) {
        case "CRCT": push(n); break;
        case "CRVG": { const v = get(n); push(v); break; }
        case "ARZG": need(1); { const v = get(c.s); set(n, v); c.s--; } break;
        case "AMEM":
          for (let k = 1; k <= n; k++) { if (c.M[c.s + k] === undefined) c.M[c.s + k] = 0; writes.push(c.s + k); }
          c.s += n;
          break;
        case "DMEM": if (n > c.s + 1) fail(`DMEM ${n} desaloca mais posições do que a pilha tem.`); c.s -= n; break;
        case "SOMA": bin((a, b) => a + b); break;
        case "SUBT": bin((a, b) => a - b); break;
        case "MULT": bin((a, b) => a * b); break;
        case "DIVI": bin((a, b) => { if (b === 0) fail("divisão por zero."); return Math.trunc(a / b); }); break;
        case "INVE": need(1); { const v = get(c.s); set(c.s, -v); } break;
        case "CMIG": bin((a, b) => (a === b ? 1 : 0)); break;
        case "CMDG": bin((a, b) => (a !== b ? 1 : 0)); break;
        case "CMMA": bin((a, b) => (a > b ? 1 : 0)); break;
        case "CMME": bin((a, b) => (a < b ? 1 : 0)); break;
        case "CMAG": bin((a, b) => (a >= b ? 1 : 0)); break;
        case "CMEG": bin((a, b) => (a <= b ? 1 : 0)); break;
        case "CONJ": bin((a, b) => (a && b ? 1 : 0)); break;
        case "DISJ": bin((a, b) => (a || b ? 1 : 0)); break;
        case "NEGA": need(1); { const v = get(c.s); set(c.s, 1 - v); } break;
        case "DSVS": next = n; break;
        case "DSVF": need(1); { const v = get(c.s); if (v === 0) next = n; c.s--; } break;
        case "NADA": break;
        case "LEIA": {
          const vals = input || [];
          if (c.inPos >= vals.length) {
            return Object.assign(c, { waiting: true, last: null });
          }
          const raw = vals[c.inPos];
          if (!/^[+-]?\d+$/.test(raw)) fail(`LEIA: “${raw}” não é um número inteiro.`);
          c.inPos++;
          push(parseInt(raw, 10));
          c.out.push({ kind: "in", text: raw });
          break;
        }
        case "ESCR": need(1); { const v = get(c.s); c.out.push({ kind: "out", text: String(v) }); c.s--; } break;
        case "INPP": c.s = -1; c.d = -1; break;
        case "FIMP": c.halted = true; break;
        case "CRVL": { const v = get(c.d + n); push(v); break; }
        case "ARZL": need(1); { const v = get(c.s); set(c.d + n, v); c.s--; } break;
        case "CREL": push(c.d + n); break;
        case "CREG": push(n); break;
        case "CRVI": { const v = get(get(c.d + n)); push(v); break; }
        case "ARMI": need(1); { const v = get(c.s); set(get(c.d + n), v); c.s--; } break;
        case "SVCP": push(pc + 2); break;
        case "ENSP": push(c.d); c.d = c.s + 1; break;
        case "RTSP": {
          need(2);
          const d = get(c.s);
          const ret = get(c.s - 1);
          c.d = d;
          next = ret;
          c.s -= n + 2;
          if (c.s < -1) fail(`RTSP ${n} deixaria a pilha com tamanho negativo.`);
          break;
        }
        default: fail(`instrução ${ins.op} sem implementação.`);
      }
    } catch (e) {
      return Object.assign(c, { halted: true, error: `P[${pc}] ${ins.op}${ins.arg !== null ? " " + (ins.target || ins.arg) : ""}: ${e.message}`, last: { pc, ins, reads, writes } });
    }
    c.i = c.halted ? pc : next;
    c.steps = cfg.steps + 1;
    c.last = { pc, ins, reads, writes, jumped: next !== pc + 1 };
    if (!c.halted && (c.i < 0 || c.i >= P.length)) {
      c.halted = true;
      c.error = `o registrador i = ${c.i} saiu do programa (faltou FIMP?).`;
    }
    return c;
  }

  function run(prog, input, limit) {
    const vals = Array.isArray(input) ? input : parseInput(input);
    let c = start();
    limit = limit || 100000;
    while (!c.halted && !c.waiting && c.steps < limit) c = step(prog, c, vals);
    return c;
  }

  const output = (cfg) => cfg.out.filter((o) => o.kind === "out").map((o) => Number(o.text));

  // Registros de ativação a partir de d: [{ d, ret, prev }]
  function frames(cfg) {
    const out = [];
    let d = cfg.d;
    const seen = new Set();
    while (d >= 2 && d - 1 <= cfg.s && !seen.has(d)) {
      seen.add(d);
      const prev = cfg.M[d - 1] || 0;
      out.push({ d, ret: cfg.M[d - 2] || 0, prev });
      d = prev;
    }
    return out;
  }

  const algorithms = { OPS, parseProgram, parseInput, start, step, run, output, frames };

  // =========================================================
  // Exemplos (do livro)
  // =========================================================

  const EXAMPLES = {
    soma: {
      title: "soma (cap. 6)",
      entrada: "",
      text: `\tINPP
\tCRCT\t10
\tCRCT\t20
\tSOMA
\tESCR
\tFIMP`,
    },
    leia: {
      title: "leia A, B",
      entrada: "12 3",
      text: `\tINPP
\tAMEM\t2
\tLEIA
\tARZG\t0
\tLEIA
\tARZG\t1
\tCRVG\t0
\tCRVG\t1
\tSOMA
\tESCR
\tDMEM\t2
\tFIMP`,
    },
    enquanto: {
      title: "enquanto x < 10",
      entrada: "",
      text: `\tINPP
\tAMEM\t1
\tCRCT\t1
\tARZG\t0
L1\tNADA
\tCRVG\t0
\tCRCT\t10
\tCMME
\tDSVF\tL2
\tCRCT\t2
\tCRVG\t0
\tMULT
\tARZG\t0
\tCRVG\t0
\tESCR
\tDSVS\tL1
L2\tNADA
\tDMEM\t1
\tFIMP`,
    },
    somatudo: {
      title: "procedimento (cap. 8)",
      entrada: "",
      text: `\tINPP
\tDSVS\tL0
L1\tENSP
\tCRVL\t-6
\tCRVL\t-5
\tSOMA
\tCRVL\t-4
\tSOMA
\tCRVL\t-3
\tSOMA
\tESCR
\tRTSP\t4
L0\tNADA
\tCRCT\t10
\tCRCT\t3
\tCRCT\t4
\tCRCT\t8
\tSVCP
\tDSVS\tL1
\tFIMP`,
    },
    fatorial: {
      title: "fatorial recursivo (cap. 8)",
      entrada: "5",
      text: `\tINPP
\tAMEM\t1
\tDSVS\tL0
L1\tENSP
\tCRVL\t-3
\tCRCT\t0
\tCMMA
\tDSVF\tL2
\tAMEM\t1
\tCRVL\t-3
\tCRCT\t1
\tSUBT
\tSVCP
\tDSVS\tL1
\tCRVL\t-3
\tMULT
\tARZL\t-4
\tDSVS\tL3
L2\tNADA
\tCRCT\t1
\tARZL\t-4
L3\tNADA
\tRTSP\t1
L0\tNADA
\tLEIA
\tARZG\t0
\tAMEM\t1
\tCRVG\t0
\tSVCP
\tDSVS\tL1
\tESCR
\tDMEM\t1
\tFIMP`,
    },
  };

  // =========================================================
  // Interface
  // =========================================================

  function mountMvs(target, opts) {
    const { el, button } = global.SimTLC.ui;
    const LIMIT = parseInt(opts.limite, 10) || 100000;
    const root = el("div", "simtlc-root");

    // editor
    const top = el("div", "simtlc-toolbar simtlc-cyk-top");
    const pLabel = el("label", "simtlc-label simtlc-grammar", "Programa MVS (rótulo no início da linha; TAB ou espaços antes da instrução)");
    const code = el("textarea", "simtlc-text simtlc-mono");
    code.spellcheck = false;
    code.wrap = "off";
    const initial = (opts.text || EXAMPLES.soma.text).replace(/^\n+/, "");
    code.value = initial;
    code.rows = Math.min(12, Math.max(5, initial.split("\n").length));
    code.style.tabSize = 6;
    code.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && !e.shiftKey) {
        e.preventDefault();
        code.setRangeText("\t", code.selectionStart, code.selectionEnd, "end");
        code.dispatchEvent(new Event("input"));
      }
    });
    pLabel.append(code);
    const side = el("div", "simtlc-cyk-side");
    const inLabel = el("label", "simtlc-label", "Entrada (valores lidos por LEIA)");
    const input = el("input", "simtlc-input simtlc-mono");
    input.spellcheck = false;
    input.setAttribute("autocomplete", "off");
    input.placeholder = "ex.: 12 3";
    input.value = opts.entrada != null ? opts.entrada : (opts.text ? "" : EXAMPLES.soma.entrada);
    inLabel.append(input);
    const ctl = el("div", "simtlc-steps simtlc-wrap");
    const bFirst = button("⏮", "simtlc-small", "Voltar ao início");
    const bPrev = button("◀", "simtlc-small", "Instrução anterior");
    const bNext = button("▶", "simtlc-small", "Executar a próxima instrução");
    const bPlay = button("⏵ Executar", "simtlc-primary", "Executar com animação");
    const bEnd = button("⏭", "simtlc-small", "Executar até o fim");
    ctl.append(bFirst, bPrev, bNext, bPlay, bEnd);
    const speedLabel = el("label", "simtlc-label simtlc-slider", "Velocidade");
    const speed = el("input");
    speed.type = "range";
    speed.min = 1;
    speed.max = 10;
    speed.value = 6;
    speedLabel.append(speed);
    side.append(inLabel, ctl, speedLabel);
    top.append(pLabel, side);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    // estado da máquina
    const body = el("div", "simtlc-panel");
    const regs = el("div", "simtlc-mvs-regs simtlc-mono");
    const msg = el("div", "simtlc-mvs-msg");
    msg.setAttribute("aria-live", "polite");
    const grid = el("div", "simtlc-mvs-grid");
    const colP = el("div", "simtlc-mvs-col");
    colP.append(el("div", "simtlc-mvs-title", "Programa P"));
    const listP = el("div", "simtlc-mvs-list simtlc-mvs-p");
    colP.append(listP);
    const colM = el("div", "simtlc-mvs-col");
    colM.append(el("div", "simtlc-mvs-title", "Memória de dados M (pilha)"));
    const listM = el("div", "simtlc-mvs-list simtlc-mvs-m");
    colM.append(listM);
    grid.append(colP, colM);
    const term = el("div", "simtlc-mvs-term simtlc-mono");
    term.setAttribute("aria-live", "polite");
    body.append(regs, msg, grid, el("div", "simtlc-mvs-title", "Terminal"), term);
    root.append(top, error, body);
    target.appendChild(root);

    let prog = null;
    let hist = [];
    let pos = 0;
    let timer = null;

    function stop() {
      if (timer) clearTimeout(timer);
      timer = null;
      bPlay.textContent = "⏵ Executar";
    }

    function load() {
      stop();
      error.hidden = true;
      try {
        prog = parseProgram(code.value);
        hist = [start()];
        pos = 0;
      } catch (e) {
        prog = null;
        hist = [];
        error.textContent = "Erro: " + e.message;
        error.hidden = false;
      }
      drawProgram();
      render();
    }

    function vals() { return parseInput(input.value); }

    function advance() {
      if (pos < hist.length - 1) { pos++; return; }
      const cur = hist[pos];
      if (cur.halted || cur.steps >= LIMIT) return;
      const nx = step(prog, cur, vals());
      if (nx.waiting) { hist[pos] = Object.assign({}, cur, { waiting: true }); return; }
      hist.push(nx);
      pos++;
    }

    function drawProgram() {
      listP.textContent = "";
      if (!prog) return;
      const t = el("table", "simtlc-mvs-table");
      const h = el("tr");
      for (const c of ["end.", "rótulo", "instrução", ""]) h.append(el("th", "", c));
      t.append(h);
      prog.P.forEach((ins, k) => {
        const tr = el("tr");
        tr.dataset.k = k;
        tr.append(el("td", "simtlc-mvs-addr", String(k)), el("td", "", ins.label || ""),
          el("td", "", ins.op + (ins.arg !== null ? " " + (ins.target || ins.arg) : "")),
          el("td", "simtlc-mvs-dest", ins.target && ins.target !== String(ins.arg) ? "→ " + ins.arg : ""));
        tr.title = OPS[ins.op][1];
        t.append(tr);
      });
      listP.append(t);
    }

    function render() {
      for (const b of [bFirst, bPrev, bNext, bPlay, bEnd]) b.disabled = !prog;
      regs.textContent = "";
      msg.textContent = "";
      msg.className = "simtlc-mvs-msg";
      listM.textContent = "";
      term.textContent = "";
      if (!prog) return;
      const c = hist[pos];
      bFirst.disabled = bPrev.disabled = pos === 0;
      const done = c.halted || c.steps >= LIMIT;
      bNext.disabled = bEnd.disabled = done && pos === hist.length - 1;
      bPlay.disabled = done && !timer && pos === hist.length - 1;

      const reg = (name, v, cls) => {
        const b = el("span", "simtlc-mvs-reg " + (cls || ""));
        b.append(el("b", "", name + " = "), document.createTextNode(String(v)));
        regs.append(b);
      };
      reg("i", c.halted ? "—" : c.i, "simtlc-mvs-ri");
      reg("s", c.s, "simtlc-mvs-rs");
      reg("d", c.d, "simtlc-mvs-rd");
      regs.append(el("span", "simtlc-mvs-steps", `${c.steps} instruç${c.steps === 1 ? "ão executada" : "ões executadas"}`));

      // mensagem
      if (c.error) {
        msg.className += " simtlc-no";
        msg.textContent = "✗ Erro: " + c.error;
      } else if (c.halted) {
        msg.className += " simtlc-ok";
        msg.textContent = `✓ FIMP: fim do programa depois de ${c.steps} instruções.`;
      } else if (c.waiting) {
        msg.className += " simtlc-no";
        msg.textContent = "LEIA: a entrada acabou. Acrescente um valor no campo Entrada e avance.";
      } else if (c.steps >= LIMIT) {
        msg.className += " simtlc-no";
        msg.textContent = `O programa não terminou em ${LIMIT} instruções: pode estar em laço infinito.`;
      } else if (c.last) {
        const ins = c.last.ins;
        msg.textContent = `Executou P[${c.last.pc}] ${ins.op}${ins.arg !== null ? " " + (ins.target || ins.arg) : ""} — ${OPS[ins.op][1]}${c.last.jumped ? `; desvio para P[${c.i}]` : ""}. Próxima: P[${c.i}].`;
      } else {
        msg.textContent = "Pronto para executar P[0].";
      }

      // programa: próxima instrução e a executada
      for (const tr of listP.querySelectorAll("tr[data-k]")) {
        const k = +tr.dataset.k;
        tr.classList.toggle("simtlc-mvs-next", !c.halted && k === c.i);
        tr.classList.toggle("simtlc-mvs-done", !!c.last && k === c.last.pc);
      }
      const nextRow = listP.querySelector(".simtlc-mvs-next") || listP.querySelector(".simtlc-mvs-done");
      if (nextRow) scrollInto(listP, nextRow);

      // memória: do topo para a base
      const fr = frames(c);
      const notes = new Map();
      for (const f of fr) {
        notes.set(f.d - 1, "d anterior");
        notes.set(f.d - 2, "retorno");
      }
      const writes = new Set(c.last ? c.last.writes : []);
      const reads = new Set(c.last ? c.last.reads : []);
      const tbl = el("table", "simtlc-mvs-table");
      const h = el("tr");
      for (const x of ["end.", "valor", ""]) h.append(el("th", "", x));
      tbl.append(h);
      if (c.s < 0) {
        const tr = el("tr");
        const td = el("td", "simtlc-help", "pilha vazia (s = −1)");
        td.colSpan = 3;
        tr.append(td);
        tbl.append(tr);
      }
      for (let a = c.s; a >= 0; a--) {
        const tr = el("tr");
        if (a === c.s) tr.classList.add("simtlc-mvs-top");
        if (writes.has(a)) tr.classList.add("simtlc-mvs-w");
        else if (reads.has(a)) tr.classList.add("simtlc-mvs-r");
        if (fr.length && a >= fr[0].d) tr.classList.add("simtlc-mvs-frame");
        const tags = [];
        if (a === c.s) tags.push("← s");
        if (a === c.d) tags.push("← d");
        if (notes.has(a)) tags.push(notes.get(a));
        tr.append(el("td", "simtlc-mvs-addr", String(a)), el("td", "", String(c.M[a] || 0)), el("td", "simtlc-mvs-tag", tags.join("  ")));
        tbl.append(tr);
      }
      listM.append(tbl);

      // terminal
      for (const o of c.out) term.append(el("div", "simtlc-mvs-" + o.kind, (o.kind === "in" ? "? " : "") + o.text));
      if (!c.out.length) term.append(el("div", "simtlc-help", "As leituras (LEIA) e escritas (ESCR) aparecem aqui."));
      term.scrollTop = term.scrollHeight;
    }

    function scrollInto(box, row) {
      const r = row.offsetTop, h = row.offsetHeight;
      if (r < box.scrollTop + h || r + h > box.scrollTop + box.clientHeight - h) box.scrollTop = Math.max(0, r - box.clientHeight / 2);
    }

    const delay = () => Math.round(1000 / Math.pow(1.6, speed.value - 1));
    function tick() {
      const before = pos;
      advance();
      render();
      const c = hist[pos];
      if (pos === before || c.halted || c.steps >= LIMIT) { stop(); render(); return; }
      timer = setTimeout(tick, delay());
    }

    bFirst.addEventListener("click", () => { stop(); pos = 0; render(); });
    bPrev.addEventListener("click", () => { stop(); pos = Math.max(0, pos - 1); render(); });
    bNext.addEventListener("click", () => { stop(); advance(); render(); });
    bEnd.addEventListener("click", () => {
      stop();
      let guard = 0;
      while (guard++ <= LIMIT) {
        const before = pos;
        advance();
        if (pos === before) break;
      }
      // não guardar centenas de milhares de configurações
      if (hist.length > 5000) { hist = hist.slice(-2000); pos = hist.length - 1; }
      render();
    });
    bPlay.addEventListener("click", () => {
      if (timer) { stop(); render(); return; }
      if (hist[pos].halted) pos = 0;
      bPlay.textContent = "⏸ Pausar";
      timer = setTimeout(tick, 50);
    });
    let debounce = null;
    code.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(load, 400); });
    // nova entrada: recomeça, a menos que o programa esteja parado esperando LEIA
    input.addEventListener("input", () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        if (prog && hist[pos] && hist[pos].waiting) { hist[pos] = Object.assign({}, hist[pos], { waiting: false }); hist.length = pos + 1; render(); }
        else load();
      }, 300);
    });

    load();
    return {
      load,
      setProgram(text, entrada) { code.value = text; input.value = entrada || ""; load(); },
      get config() { return hist[pos]; },
    };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.mvs = Object.assign(algorithms, { EXAMPLES });
  if (global.SimTLC.register) global.SimTLC.register("mvs", mountMvs);
})(typeof window !== "undefined" ? window : globalThis);
