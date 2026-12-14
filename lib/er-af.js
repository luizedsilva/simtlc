/*
 * simtlc — er-af: expressão regular -> AFN -> AFD -> AFD mínimo, e busca de padrões.
 *
 * Uso numa página (depois de lib/simtlc.js):
 *
 *   <div class="simtlc" data-sim="er-af" data-cadeia="0101">(0|1)*01</div>
 *
 * Opções (atributos data-*):
 *   construcao  construção do AFN: sipser (padrão) ou thompson
 *   etapa    aba aberta de início: afn (padrão), afd, min ou busca
 *   cadeia   cadeia já preenchida no campo "Testar cadeia"
 *   texto    texto da aba "Busca no texto" (padrão: texto aleatório)
 *
 * Sintaxe da expressão: símbolos de um caractere, | (união), concatenação implícita,
 * * (fecho de Kleene), + (fecho positivo), ? (opcional) e parênteses. ε é a palavra
 * vazia. Um metacaractere precedido de \ vale como símbolo (\*, \|, \ε, ...).
 *
 * O AFN pode ser obtido por duas construções, à escolha do usuário:
 *
 * Sipser (Introdução à Teoria da Computação), que cria estados só quando precisa:
 *   - símbolo a: dois estados novos e a transição a entre eles;
 *   - união R|S: um novo estado inicial com ε para o início de R e de S;
 *   - concatenação RS: ε de cada final de R para o início de S;
 *   - fecho R*: um novo estado inicial e final com ε para o início de R, e ε de
 *     cada final de R de volta ao início de R.
 *
 * Thompson, na forma apresentada no livro (Vieira), em que cada operação cria um
 * novo estado inicial qi e um novo estado final qf, único final do resultado:
 *   - símbolo a: qi -a-> qf;
 *   - união R|S: qi -ε-> início de R e de S; finais de R e de S -ε-> qf;
 *   - concatenação RS: qi -ε-> início de R; final de R -ε-> início de S;
 *     final de S -ε-> qf;
 *   - fecho R*: qi -ε-> início de R e qf; final de R -ε-> qf; qf -ε-> qi;
 *   - R+ e R?: como R*, sem a ligação qi -ε-> qf (R+) ou sem a volta qf -ε-> qi (R?).
 * Os estados são numerados percorrendo a árvore da expressão nível a nível, cada nó
 * recebendo o par (qi, qf): para 0*1|0 resultam os nomes q0 ... q11 do exemplo do livro.
 * O AFD sai da construção dos subconjuntos (com o estado ∅, quando aparece) e o AFD
 * mínimo, do algoritmo de pares distinguíveis.
 *
 * Os algoritmos ficam em SimTLC.erAf e também funcionam no Node (ver tests/).
 */
(function (global) {
  "use strict";

  const EPS = "ε";

  // =========================================================
  // 1. Análise da expressão
  // =========================================================

  function tokenize(regex) {
    const tokens = [];
    for (let i = 0; i < regex.length; i++) {
      const c = regex[i];
      if (c === "\\") {
        if (i + 1 >= regex.length) throw new Error("Escape incompleto no final da expressão.");
        tokens.push({ type: "symbol", value: regex[++i], pos: i - 1 });
      } else if (c === EPS) {
        tokens.push({ type: "epsilon", value: EPS, pos: i });
      } else if ("|()*+?".includes(c)) {
        tokens.push({ type: c, value: c, pos: i });
      } else if (!/\s/.test(c)) {
        tokens.push({ type: "symbol", value: c, pos: i });
      }
    }
    if (!tokens.length) throw new Error("A expressão não possui símbolos.");

    // concatenação implícita
    const out = [];
    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      out.push(a);
      if (!b) continue;
      const aEnds = ["symbol", "epsilon", ")", "*", "+", "?"].includes(a.type);
      const bStarts = ["symbol", "epsilon", "("].includes(b.type);
      if (aEnds && bStarts) out.push({ type: ".", value: "." });
    }
    return out;
  }

  const PREC = { "|": 1, ".": 2 };

  function toPostfix(tokens) {
    const output = [];
    const stack = [];
    for (const t of tokens) {
      if (t.type === "symbol" || t.type === "epsilon" || t.type === "*" || t.type === "+" || t.type === "?") {
        output.push(t);
      } else if (t.type === "(") {
        stack.push(t);
      } else if (t.type === ")") {
        while (stack.length && stack[stack.length - 1].type !== "(") output.push(stack.pop());
        if (!stack.length) throw new Error("Parênteses não balanceados: sobra um “)”.");
        stack.pop();
      } else {
        while (stack.length && stack[stack.length - 1].type !== "(" && PREC[stack[stack.length - 1].type] >= PREC[t.type]) {
          output.push(stack.pop());
        }
        stack.push(t);
      }
    }
    while (stack.length) {
      const t = stack.pop();
      if (t.type === "(") throw new Error("Parênteses não balanceados: falta um “)”.");
      output.push(t);
    }
    // validação
    let depth = 0;
    for (const t of output) {
      if (t.type === "symbol" || t.type === "epsilon") depth++;
      else if (t.type === "*" || t.type === "+" || t.type === "?") {
        if (depth < 1) throw new Error(`Operador ${t.value} sem operando.`);
      } else {
        if (depth < 2) throw new Error(t.type === "|" ? "União (|) sem um dos operandos." : "Concatenação inválida.");
        depth--;
      }
    }
    if (depth !== 1) throw new Error("Expressão regular inválida.");
    return output;
  }

  // =========================================================
  // 2. ER -> AFN-ε
  // =========================================================

  // 2a. Construções de Sipser
  function sipser(postfix) {
    const states = [];
    const transitions = [];
    const newState = () => {
      states.push({ id: states.length, initial: false, final: false });
      return states.length - 1;
    };
    const add = (from, to, symbol) => transitions.push({ from, to, symbols: [symbol] });
    const frag = (start, finals) => ({ start, finals: new Set(finals) });

    function symbol(a) {
      const s = newState();
      const f = newState();
      add(s, f, a);
      return frag(s, [f]);
    }
    function union(A, B) {
      const s = newState();
      add(s, A.start, EPS);
      add(s, B.start, EPS);
      return frag(s, [...A.finals, ...B.finals]);
    }
    function concat(A, B) {
      for (const f of A.finals) add(f, B.start, EPS);
      return frag(A.start, B.finals);
    }
    function star(A) {
      const s = newState();
      add(s, A.start, EPS);
      for (const f of A.finals) add(f, A.start, EPS);
      return frag(s, [s, ...A.finals]);
    }
    function plus(A) {
      // R+ = RR*: os finais de R voltam ao início de R
      for (const f of A.finals) add(f, A.start, EPS);
      return frag(A.start, A.finals);
    }

    const stack = [];
    for (const t of postfix) {
      if (t.type === "symbol") stack.push(symbol(t.value));
      else if (t.type === "epsilon") stack.push(symbol(EPS));
      else if (t.type === "*") stack.push(star(stack.pop()));
      else if (t.type === "+") stack.push(plus(stack.pop()));
      else if (t.type === "?") stack.push(union(symbol(EPS), stack.pop()));
      else {
        const B = stack.pop();
        const A = stack.pop();
        stack.push(t.type === "." ? concat(A, B) : union(A, B));
      }
    }
    const r = stack.pop();
    states[r.start].initial = true;
    for (const f of r.finals) states[f].final = true;
    return renumber(automaton(states, transitions));
  }

  // 2b. Construção de Thompson, como no livro: cada nó da árvore da expressão recebe
  // um novo estado inicial e um novo estado final.
  function tree(postfix) {
    const stack = [];
    for (const t of postfix) {
      if (t.type === "symbol" || t.type === "epsilon") stack.push({ op: "sym", value: t.value, kids: [] });
      else if (t.type === "*" || t.type === "+" || t.type === "?") stack.push({ op: t.type, kids: [stack.pop()] });
      else {
        const B = stack.pop();
        const A = stack.pop();
        stack.push({ op: t.type, kids: [A, B] });
      }
    }
    return stack.pop();
  }

  function thompson(postfix) {
    const root = tree(postfix);
    // numeração nível a nível: o par (qi, qf) de cada nó, da raiz para as folhas
    let next = 0;
    const queue = [root];
    while (queue.length) {
      const n = queue.shift();
      n.qi = next++;
      n.qf = next++;
      queue.push(...n.kids);
    }
    const transitions = [];
    const add = (from, to, symbol) => transitions.push({ from, to, symbols: [symbol] });
    (function gen(n) {
      n.kids.forEach(gen);
      const [A, B] = n.kids;
      switch (n.op) {
        case "sym":
          add(n.qi, n.qf, n.value);
          break;
        case "|":
          add(n.qi, A.qi, EPS);
          add(n.qi, B.qi, EPS);
          add(A.qf, n.qf, EPS);
          add(B.qf, n.qf, EPS);
          break;
        case ".":
          add(n.qi, A.qi, EPS);
          add(A.qf, B.qi, EPS);
          add(B.qf, n.qf, EPS);
          break;
        case "*":
        case "+":
        case "?":
          add(n.qi, A.qi, EPS);
          add(A.qf, n.qf, EPS);
          if (n.op !== "+") add(n.qi, n.qf, EPS);
          if (n.op !== "?") add(n.qf, n.qi, EPS);
          break;
      }
    })(root);
    const states = Array.from({ length: next }, (_, id) => ({
      id, initial: id === root.qi, final: id === root.qf,
    }));
    return automaton(states, transitions);
  }

  const CONSTRUCTIONS = { sipser, thompson };

  // Renumera os estados na ordem em que são alcançados a partir do inicial (busca em
  // largura), para que o inicial seja q0 e os nomes acompanhem o desenho.
  function renumber(aut) {
    const order = [];
    const seen = new Set();
    const queue = aut.states.filter((s) => s.initial).map((s) => s.id);
    queue.forEach((id) => seen.add(id));
    while (queue.length) {
      const s = queue.shift();
      order.push(s);
      const out = aut.transitions.filter((t) => t.from === s)
        .sort((a, b) => symbolOrder(a.symbols[0], b.symbols[0]));
      for (const t of out) if (!seen.has(t.to)) { seen.add(t.to); queue.push(t.to); }
    }
    for (const s of aut.states) if (!seen.has(s.id)) order.push(s.id);
    const map = new Map(order.map((old, i) => [old, i]));
    return {
      states: order.map((old, i) => ({ ...aut.states[old], id: i })),
      transitions: aut.transitions.map((t) => ({ ...t, from: map.get(t.from), to: map.get(t.to) })),
      alphabet: aut.alphabet,
    };
  }

  // =========================================================
  // 3. AFN -> AFD (construção dos subconjuntos)
  // =========================================================

  function epsilonClosure(nfa, set) {
    const closure = new Set(set);
    const stack = [...set];
    while (stack.length) {
      const s = stack.pop();
      for (const t of nfa.transitions) {
        if (t.from === s && t.symbols.includes(EPS) && !closure.has(t.to)) {
          closure.add(t.to);
          stack.push(t.to);
        }
      }
    }
    return closure;
  }

  function move(nfa, set, symbol) {
    const r = new Set();
    for (const s of set) {
      for (const t of nfa.transitions) if (t.from === s && t.symbols.includes(symbol)) r.add(t.to);
    }
    return r;
  }

  const setKey = (set) => [...set].sort((a, b) => a - b).join(",");

  function subsetConstruction(nfa) {
    const alphabet = nfa.alphabet;
    const initial = epsilonClosure(nfa, nfa.states.filter((s) => s.initial).map((s) => s.id));
    const index = new Map([[setKey(initial), 0]]);
    const subsets = [initial];
    const transitions = [];
    for (let i = 0; i < subsets.length; i++) {
      for (const a of alphabet) {
        // δ'(S, a) = ε-fecho(mover(S, a)); o conjunto vazio também é um estado
        const target = epsilonClosure(nfa, move(nfa, subsets[i], a));
        const k = setKey(target);
        if (!index.has(k)) {
          index.set(k, subsets.length);
          subsets.push(target);
        }
        transitions.push({ from: i, to: index.get(k), symbols: [a] });
      }
    }
    const states = subsets.map((sub, i) => ({
      id: i,
      initial: i === 0,
      final: [...sub].some((id) => nfa.states[id].final),
      subset: [...sub].sort((a, b) => a - b),
    }));
    return automaton(states, transitions, alphabet);
  }

  // =========================================================
  // 4. Minimização (pares distinguíveis)
  // =========================================================

  function target(dfa, from, symbol) {
    const t = dfa.transitions.find((t) => t.from === from && t.symbols.includes(symbol));
    return t ? t.to : -1;
  }

  function minimizeDFA(dfa) {
    const alphabet = dfa.alphabet;
    const n = dfa.states.length;
    // só os estados alcançáveis a partir do inicial entram na minimização
    const reach = new Set([0]);
    const queue = [0];
    while (queue.length) {
      const s = queue.shift();
      for (const a of alphabet) {
        const t = target(dfa, s, a);
        if (t >= 0 && !reach.has(t)) { reach.add(t); queue.push(t); }
      }
    }
    const dist = Array.from({ length: n }, () => Array(n).fill(false));
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        if (dfa.states[i].final !== dfa.states[j].final) dist[i][j] = dist[j][i] = true;
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (dist[i][j]) continue;
          for (const a of alphabet) {
            const p = target(dfa, i, a);
            const q = target(dfa, j, a);
            if (p !== q && (p < 0 || q < 0 || dist[p][q])) {
              dist[i][j] = dist[j][i] = true;
              changed = true;
              break;
            }
          }
        }
      }
    }
    const classOf = Array(n).fill(-1);
    const classes = [];
    for (let i = 0; i < n; i++) {
      if (classOf[i] !== -1 || !reach.has(i)) continue;
      const cls = [];
      for (let j = i; j < n; j++) if (reach.has(j) && classOf[j] === -1 && !dist[i][j]) cls.push(j);
      for (const s of cls) classOf[s] = classes.length;
      classes.push(cls);
    }
    const states = classes.map((cls, i) => ({
      id: i,
      initial: cls.includes(0),
      final: dfa.states[cls[0]].final,
      members: cls,
    }));
    const transitions = [];
    classes.forEach((cls, i) => {
      for (const a of alphabet) {
        const t = target(dfa, cls[0], a);
        if (t >= 0) transitions.push({ from: i, to: classOf[t], symbols: [a] });
      }
    });
    return automaton(states, transitions, alphabet);
  }

  // =========================================================
  // Apoio
  // =========================================================

  // Junta as transições de mesma origem e destino e calcula o alfabeto.
  function automaton(states, transitions, alphabet) {
    const merged = new Map();
    for (const t of transitions) {
      const k = t.from + ">" + t.to;
      if (!merged.has(k)) merged.set(k, { from: t.from, to: t.to, symbols: [] });
      for (const s of t.symbols) if (!merged.get(k).symbols.includes(s)) merged.get(k).symbols.push(s);
    }
    const ts = [...merged.values()];
    for (const t of ts) t.symbols.sort(symbolOrder);
    const sigma = alphabet || [...new Set(ts.flatMap((t) => t.symbols).filter((s) => s !== EPS))].sort(symbolOrder);
    return { states, transitions: ts, alphabet: sigma };
  }

  function symbolOrder(a, b) {
    if (a === EPS) return b === EPS ? 0 : -1;
    if (b === EPS) return 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // Estados a partir dos quais nenhum estado final é alcançável (o "poço").
  function deadStates(aut) {
    const alive = new Set(aut.states.filter((s) => s.final).map((s) => s.id));
    let changed = true;
    while (changed) {
      changed = false;
      for (const t of aut.transitions) {
        if (alive.has(t.to) && !alive.has(t.from)) { alive.add(t.from); changed = true; }
      }
    }
    return new Set(aut.states.filter((s) => !alive.has(s.id)).map((s) => s.id));
  }

  // construction: "sipser" (padrão) ou "thompson"
  function build(regex, construction) {
    const kind = CONSTRUCTIONS[construction] ? construction : "sipser";
    const postfix = toPostfix(tokenize(regex));
    const nfa = CONSTRUCTIONS[kind](postfix);
    const dfa = subsetConstruction(nfa);
    const min = minimizeDFA(dfa);
    return { regex, construction: kind, nfa, dfa, min };
  }

  // Executa o autômato sobre a cadeia. Devolve a sequência de conjuntos de estados:
  // passos[0] é o conjunto inicial (com ε-fecho), passos[i] o conjunto depois do i-ésimo símbolo.
  function run(aut, word) {
    const chars = [...word];
    let cur = epsilonClosure(aut, aut.states.filter((s) => s.initial).map((s) => s.id));
    const steps = [cur];
    for (const c of chars) {
      cur = epsilonClosure(aut, move(aut, cur, c));
      steps.push(cur);
    }
    const last = steps[steps.length - 1];
    const accepted = [...last].some((id) => aut.states[id].final);
    return { chars, steps, accepted };
  }

  function accepts(aut, word) {
    return run(aut, word).accepted;
  }

  // Ocorrências da linguagem no texto, linha a linha, com o AFD mínimo: de cada posição,
  // todas as subcadeias aceitas; nas sobreposições fica a maior (no empate, a primeira).
  function findMatches(dfa, text) {
    const dead = deadStates(dfa);
    const initial = dfa.states.find((s) => s.initial).id;
    const lines = text.split("\n");
    const result = [];
    lines.forEach((line, ln) => {
      const chars = [...line];
      const cand = [];
      for (let start = 0; start < chars.length; start++) {
        let s = initial;
        for (let pos = start; pos < chars.length; pos++) {
          s = target(dfa, s, chars[pos]);
          if (s < 0 || dead.has(s)) break;
          if (dfa.states[s].final) cand.push({ line: ln, start, end: pos + 1 });
        }
      }
      cand.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
      const chosen = [];
      for (const c of cand) if (!chosen.some((o) => c.start < o.end && c.end > o.start)) chosen.push(c);
      chosen.sort((a, b) => a.start - b.start);
      result.push(...chosen);
    });
    return result;
  }

  // Nomes como no livro: q0, q1, ... no AFN; q0′, q1′, ... no AFD; Q0, Q1, ... no AFD mínimo.
  function stateName(kind, s) {
    if (kind === "min") return "Q" + s.id;
    if (kind === "afd") return s.subset.length === 0 ? "∅" : "q" + s.id + "′";
    return "q" + s.id;
  }

  function toDot(aut, kind, hide) {
    const q = (s) => JSON.stringify(s);
    const lines = [
      "digraph AF {",
      '  graph [rankdir=LR, bgcolor="transparent", pad="0.15", nodesep="0.35", ranksep="0.55"];',
      '  node [shape=circle, style=filled, fillcolor="white", color="#1f2328", penwidth=1.3,',
      '        fontname="Helvetica", fontsize=13, width=0.45, height=0.45, fixedsize=true];',
      '  edge [color="#1f2328", penwidth=1.1, fontname="Helvetica", fontsize=12, arrowsize=0.7];',
    ];
    const init = aut.states.find((s) => s.initial);
    if (init) {
      lines.push('  __inicio [shape=point, width=0.01, height=0.01, label="", color="transparent"];');
      lines.push(`  __inicio -> s${init.id};`);
    }
    for (const s of aut.states) {
      if (hide && hide.has(s.id)) continue;
      lines.push(`  s${s.id} [label=${q(stateName(kind, s))}, class="st-${s.id}"${s.final ? ", shape=doublecircle" : ""}];`);
    }
    for (const t of aut.transitions) {
      if (hide && (hide.has(t.from) || hide.has(t.to))) continue;
      lines.push(`  s${t.from} -> s${t.to} [label=${q(" " + t.symbols.join(", ") + " ")}, class="tr-${t.from}-${t.to}"];`);
    }
    lines.push("}");
    return lines.join("\n");
  }

  const algorithms = {
    EPS, tokenize, toPostfix, sipser, thompson, epsilonClosure, move, subsetConstruction,
    minimizeDFA, deadStates, build, run, accepts, findMatches, toDot,
  };

  // =========================================================
  // Interface
  // =========================================================

  function mountErAf(target, opts) {
    const { el, button, tabs } = global.SimTLC.ui;
    const STAGES = [
      ["afn", "AFN", "Autômato finito não determinístico, pela construção escolhida"],
      ["afd", "AFD", "Autômato finito determinístico, pela construção dos subconjuntos"],
      ["min", "AFD mínimo", "AFD com o menor número de estados"],
      ["busca", "Busca no texto", "Ocorrências da linguagem num texto, com o AFD mínimo"],
    ];

    const root = el("div", "simtlc-root");

    // linha da expressão
    const form = el("form", "simtlc-toolbar");
    const label = el("label", "simtlc-label", "Expressão regular");
    const input = el("input", "simtlc-input simtlc-mono");
    input.value = opts.text || "(0|1)*01";
    input.spellcheck = false;
    input.autocapitalize = "off";
    input.setAttribute("autocomplete", "off");
    input.setAttribute("aria-label", "Expressão regular");
    label.appendChild(input);
    const btnEps = button("ε", "simtlc-small", "Inserir ε (palavra vazia)");
    const btnGo = button("Gerar", "simtlc-primary", "Gerar os autômatos (Enter)");
    btnGo.type = "submit";
    const consLabel = el("label", "simtlc-label simtlc-construcao", "Construção");
    const cons = el("select", "simtlc-input simtlc-select");
    cons.append(new Option("Sipser", "sipser"), new Option("Thompson", "thompson"));
    cons.title = "Sipser cria estados só quando precisa; Thompson cria um novo estado inicial e um novo estado final em cada operação";
    cons.value = (opts.construcao || "").toLowerCase() === "thompson" ? "thompson" : "sipser";
    consLabel.append(cons);
    form.append(label, btnEps, btnGo, consLabel);

    const error = el("div", "simtlc-error");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const tb = tabs(STAGES);

    // painel dos autômatos
    const autPanel = el("div", "simtlc-panel");
    const diagram = el("div", "simtlc-diagram");
    const stats = el("div", "simtlc-stats");
    const sinkLabel = el("label", "simtlc-check");
    const sinkBox = el("input");
    sinkBox.type = "checkbox";
    sinkLabel.append(sinkBox, " mostrar o estado de erro");
    const statsRow = el("div", "simtlc-row simtlc-statsrow");
    statsRow.append(stats, sinkLabel);

    // teste de cadeia, passo a passo
    const testRow = el("div", "simtlc-row simtlc-test");
    const wordLabel = el("label", "simtlc-label", "Testar cadeia");
    const word = el("input", "simtlc-input simtlc-mono simtlc-word");
    word.spellcheck = false;
    word.autocapitalize = "off";
    word.setAttribute("autocomplete", "off");
    word.placeholder = "ε";
    word.value = opts.cadeia || "";
    wordLabel.appendChild(word);
    const bFirst = button("⏮", "simtlc-small", "Início");
    const bPrev = button("◀", "simtlc-small", "Passo anterior");
    const bNext = button("▶", "simtlc-small", "Próximo passo");
    const bLast = button("⏭", "simtlc-small", "Fim da cadeia");
    const stepBtns = el("span", "simtlc-steps");
    stepBtns.append(bFirst, bPrev, bNext, bLast);
    testRow.append(wordLabel, stepBtns);
    const tape = el("div", "simtlc-tape simtlc-mono");
    const verdict = el("div", "simtlc-verdict");
    verdict.setAttribute("aria-live", "polite");

    const tableBox = el("details", "simtlc-details");
    const tableSum = el("summary", "", "Tabela de transição");
    const tableHost = el("div", "simtlc-tablehost");
    tableBox.append(tableSum, tableHost);

    autPanel.append(diagram, statsRow, testRow, tape, verdict, tableBox);

    // painel da busca
    const searchPanel = el("div", "simtlc-panel");
    const textArea = el("textarea", "simtlc-text simtlc-mono");
    textArea.rows = 5;
    textArea.spellcheck = false;
    textArea.setAttribute("aria-label", "Texto para a busca");
    const searchBar = el("div", "simtlc-row");
    const bRandom = button("Texto aleatório", "", "Gerar outro texto com os símbolos do alfabeto");
    const searchInfo = el("span", "simtlc-stats");
    searchBar.append(bRandom, searchInfo);
    const searchOut = el("pre", "simtlc-search simtlc-mono");
    const searchHelp = el("p", "simtlc-help",
      "O texto é lido pelo AFD mínimo a partir de cada posição; quando duas ocorrências se sobrepõem, fica a maior.");
    searchPanel.append(textArea, searchBar, searchOut, searchHelp);

    root.append(form, error, tb.bar, autPanel, searchPanel);
    target.appendChild(root);

    // ---------- estado ----------
    let result = null;
    let pos = 0;           // passo mostrado na simulação da cadeia
    let runInfo = null;
    let svg = null;
    let renderId = 0;

    const current = () => tb.current();
    const aut = () => (result ? result[current() === "afd" ? "dfa" : current() === "min" ? "min" : "nfa"] : null);

    const name = (s) => stateName(current(), s);
    const setText = (set, a) => (set.size === 0 ? "∅" : "{" + [...set].sort((x, y) => x - y).map((id) => name(a.states[id])).join(", ") + "}");

    function showError(msg) {
      error.textContent = msg;
      error.hidden = !msg;
    }

    function generate() {
      try {
        result = build(input.value.trim() || EPS, cons.value);
        showError("");
        input.classList.remove("simtlc-invalid");
      } catch (e) {
        result = null;
        showError("Erro: " + e.message);
        input.classList.add("simtlc-invalid");
      }
      if (result && !textArea.dataset.user) randomText();
      refresh();
    }

    function hidden(a) {
      if (current() === "afn" || sinkBox.checked) return null;
      return deadStates(a);
    }

    async function refresh() {
      const k = current();
      autPanel.hidden = k === "busca";
      searchPanel.hidden = k !== "busca";
      if (!result) {
        diagram.textContent = "";
        stats.textContent = "";
        tableHost.textContent = "";
        tape.textContent = "";
        verdict.textContent = "";
        searchOut.textContent = "";
        searchInfo.textContent = "";
        return;
      }
      if (k === "busca") return search();
      const a = aut();
      const dead = deadStates(a);
      sinkLabel.hidden = k === "afn" || dead.size === 0;
      const hide = hidden(a);
      const nT = a.transitions.length;
      stats.textContent =
        `${a.states.length} estado${a.states.length === 1 ? "" : "s"} · ` +
        `${nT} transiç${nT === 1 ? "ão" : "ões"} · alfabeto {${a.alphabet.join(", ")}}` +
        (hide && hide.size ? " · estado de erro oculto" : "");
      table(a, hide);
      simulate();
      const id = ++renderId;
      diagram.classList.add("simtlc-loading");
      try {
        const node = await global.SimTLC.graphviz(toDot(a, k, hide));
        if (id !== renderId) return;
        diagram.textContent = "";
        diagram.appendChild(node);
        svg = node;
        highlight();
      } catch (e) {
        if (id !== renderId) return;
        diagram.textContent = "Não foi possível desenhar o diagrama: " + e.message;
      } finally {
        if (id === renderId) diagram.classList.remove("simtlc-loading");
      }
    }

    function table(a, hide) {
      const k = current();
      const cols = k === "afn" ? [EPS, ...a.alphabet] : a.alphabet;
      const t = el("table", "simtlc-table");
      const head = el("tr");
      head.append(el("th", "", ""), el("th", "", "Estado"));
      if (k === "afd") head.append(el("th", "", "Estados do AFN"));
      if (k === "min") head.append(el("th", "", "Estados do AFD"));
      for (const c of cols) head.append(el("th", "simtlc-mono", c));
      t.append(head);
      for (const s of a.states) {
        if (hide && hide.has(s.id)) continue;
        const tr = el("tr");
        tr.append(el("td", "simtlc-mark", (s.initial ? "→" : "") + (s.final ? "*" : "")));
        tr.append(el("td", "simtlc-mono", name(s)));
        if (k === "afd") tr.append(el("td", "simtlc-mono", s.subset.length ? "{" + s.subset.map((i) => "q" + i).join(", ") + "}" : "∅"));
        if (k === "min") tr.append(el("td", "simtlc-mono", "{" + s.members.map((i) => stateName("afd", result.dfa.states[i])).join(", ") + "}"));
        for (const c of cols) {
          const to = a.transitions.filter((x) => x.from === s.id && x.symbols.includes(c)).map((x) => x.to)
            .filter((x) => !(hide && hide.has(x)));
          const text = k === "afn"
            ? (to.length ? "{" + to.sort((x, y) => x - y).map((x) => name(a.states[x])).join(", ") + "}" : "∅")
            : (to.length ? name(a.states[to[0]]) : "—");
          tr.append(el("td", "simtlc-mono", text));
        }
        t.append(tr);
      }
      tableHost.textContent = "";
      tableHost.append(t);
      const note = k === "afn" ? "→ estado inicial; * estado final."
        : "→ estado inicial; * estado final" + (hide && hide.size ? "; — leva ao estado de erro, que está oculto." : ".");
      tableHost.append(el("p", "simtlc-help", note));
    }

    function simulate() {
      const a = aut();
      runInfo = run(a, word.value);
      pos = Math.min(pos, runInfo.chars.length);
      drawStep();
    }

    function drawStep() {
      const a = aut();
      const { chars, steps, accepted } = runInfo;
      tape.textContent = "";
      if (!chars.length) tape.append(el("span", "simtlc-cell simtlc-empty", "ε"));
      chars.forEach((c, i) => {
        const cell = el("span", "simtlc-cell" + (i < pos ? " simtlc-read" : "") + (i === pos ? " simtlc-head" : ""), c);
        tape.append(cell);
      });
      const set = steps[pos];
      const end = pos === chars.length;
      const unknown = chars.slice(0, pos).find((c) => !a.alphabet.includes(c));
      let msg;
      if (current() === "afn") {
        msg = `Passo ${pos} de ${chars.length}: estados ativos ${setText(set, a)}`;
      } else {
        const s = [...set][0];
        msg = `Passo ${pos} de ${chars.length}: estado ` + (s === undefined ? "nenhum (a transição não existe)" : name(a.states[s]));
      }
      if (unknown !== undefined) msg += ` — o símbolo “${unknown}” não pertence ao alfabeto`;
      if (end) msg += accepted ? ". A cadeia é aceita." : ". A cadeia é rejeitada.";
      verdict.textContent = msg;
      verdict.className = "simtlc-verdict" + (end ? (accepted ? " simtlc-ok" : " simtlc-no") : "");
      bFirst.disabled = bPrev.disabled = pos === 0;
      bNext.disabled = bLast.disabled = end;
      highlight();
    }

    function highlight() {
      if (!svg || !runInfo) return;
      for (const g of svg.querySelectorAll(".simtlc-on")) g.classList.remove("simtlc-on", "simtlc-accept", "simtlc-reject");
      const set = runInfo.steps[pos];
      const end = pos === runInfo.chars.length;
      for (const id of set) {
        const g = svg.querySelector(".st-" + id);
        if (!g) continue;
        g.classList.add("simtlc-on");
        if (end) g.classList.add(aut().states[id].final ? "simtlc-accept" : "simtlc-reject");
      }
    }

    // ---------- busca ----------
    function randomText() {
      const sigma = result ? result.min.alphabet : [];
      if (!sigma.length) { textArea.value = ""; return; }
      const lines = [];
      for (let l = 0; l < 5; l++) {
        let s = "";
        for (let c = 0; c < 40; c++) s += sigma[Math.floor(Math.random() * sigma.length)];
        lines.push(s);
      }
      textArea.value = lines.join("\n");
    }

    function search() {
      const matches = findMatches(result.min, textArea.value);
      const lines = textArea.value.split("\n");
      searchOut.textContent = "";
      let k = 0;
      lines.forEach((line, ln) => {
        const chars = [...line];
        let at = 0;
        for (const m of matches.filter((m) => m.line === ln)) {
          searchOut.append(chars.slice(at, m.start).join(""));
          const mark = el("mark", "simtlc-hit simtlc-hit" + (k++ % 6), chars.slice(m.start, m.end).join(""));
          searchOut.append(mark);
          at = m.end;
        }
        searchOut.append(chars.slice(at).join("") + (ln < lines.length - 1 ? "\n" : ""));
      });
      searchInfo.textContent = `${matches.length} ocorrência${matches.length === 1 ? "" : "s"} de ${result.regex}`;
    }

    // ---------- eventos ----------
    form.addEventListener("submit", (e) => { e.preventDefault(); generate(); });
    btnEps.addEventListener("click", () => {
      const a = input.selectionStart ?? input.value.length;
      const b = input.selectionEnd ?? a;
      input.value = input.value.slice(0, a) + EPS + input.value.slice(b);
      input.focus();
      input.setSelectionRange(a + 1, a + 1);
    });
    tb.onChange(() => { pos = Math.min(pos, runInfo ? runInfo.chars.length : 0); refresh(); });
    sinkBox.addEventListener("change", refresh);
    cons.addEventListener("change", generate);
    word.addEventListener("input", () => { if (result) { pos = 0; simulate(); } });
    word.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); if (result) { pos = runInfo.chars.length; drawStep(); } }
    });
    bFirst.addEventListener("click", () => { pos = 0; drawStep(); });
    bPrev.addEventListener("click", () => { pos = Math.max(0, pos - 1); drawStep(); });
    bNext.addEventListener("click", () => { pos = Math.min(runInfo.chars.length, pos + 1); drawStep(); });
    bLast.addEventListener("click", () => { pos = runInfo.chars.length; drawStep(); });
    bRandom.addEventListener("click", () => { delete textArea.dataset.user; randomText(); search(); });
    textArea.addEventListener("input", () => { textArea.dataset.user = "1"; if (result) search(); });

    if (opts.texto) {
      textArea.value = opts.texto.replace(/\\n/g, "\n");
      textArea.dataset.user = "1";
    }
    const first = { afn: "afn", afd: "afd", min: "min", minimo: "min", busca: "busca" }[(opts.etapa || "afn").toLowerCase()] || "afn";
    tb.select(first);
    generate();

    return {
      generate,
      select: tb.select,
      setConstruction(kind) { cons.value = kind === "thompson" ? "thompson" : "sipser"; generate(); },
      get result() { return result; },
    };
  }

  global.SimTLC = global.SimTLC || {};
  global.SimTLC.erAf = algorithms;
  if (global.SimTLC.register) global.SimTLC.register("er-af", mountErAf);
})(typeof window !== "undefined" ? window : globalThis);
