// Testes do simulador da máquina de Turing: node tests/mt.test.js
"use strict";
require("../lib/mt.js");
const assert = require("assert");
const T = globalThis.SimTLC.mt;
const E = T.EXAMPLES;

function all(alpha, n) {
  const out = [""];
  let layer = [""];
  for (let k = 1; k <= n; k++) {
    layer = layer.flatMap((w) => alpha.map((a) => w + a));
    out.push(...layer);
  }
  return out;
}
function check(id, alpha, n, member) {
  const M = T.parseMachine(E[id].text);
  let count = 0;
  for (const w of all(alpha, n)) {
    const r = T.run(M, w, 100000);
    assert.ok(r.halted, `${id}: ${w} não parou`);
    assert.strictEqual(r.outcome === "aceita", member(w), `${id}: ${JSON.stringify(w)}`);
    count++;
  }
  return count;
}

// w.w do livro
const ww = (w) => { const p = w.split("."); return p.length === 2 && p[0] === p[1]; };
let n = check("w.w", ["a", "b", "."], 7, ww);
// 0ⁿ1ⁿ, n ≥ 0
n += check("0n1n", ["0", "1"], 10, (w) => /^0*1*$/.test(w) && w.split("0").length - 1 === w.length / 2);
// palíndromos
n += check("palindromo", ["a", "b"], 10, (w) => w === [...w].reverse().join(""));

// configurações do livro para ab.ab
{
  const M = T.parseMachine(E["w.w"].text);
  let c = T.start(M, "ab.ab");
  const seq = [T.configuration(c).text];
  for (let k = 0; k < 4; k++) { c = T.step(M, c); seq.push(T.configuration(c).text); }
  assert.deepStrictEqual(seq, [
    "⟨ε, q0, ab.ab⟩", "⟨x, qa, b.ab⟩", "⟨xb, qa, .ab⟩", "⟨xb., qa2, ab⟩", "⟨xb, qret, .xb⟩",
  ]);
  // volta ao branco antes da entrada
  for (let k = 0; k < 3; k++) c = T.step(M, c);
  assert.strictEqual(T.configuration(c).text, "⟨ε, qret, ⊔xb.xb⟩");
  const r = T.run(M, "ab.ba");
  assert.strictEqual(r.outcome, "rejeita");
  assert.match(r.why, /rejeição/);
}

// soma unária: transforma a fita
{
  const M = T.parseMachine(E.soma.text);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const r = T.run(M, "1".repeat(i) + "+" + "1".repeat(j));
    assert.strictEqual(r.outcome, "aceita");
    assert.strictEqual(T.tapeContent(r), "1".repeat(i + j));
  }
}

// notações alternativas, P / S, branco ⊔, sem transição => rejeita, limite de passos
{
  const M = T.parseMachine("q0, a -> q1, ⊔, R\nq1, ⊔ -> q1, ⊔, S\n");
  assert.strictEqual(M.initial, "q0");
  assert.strictEqual(M.get("q0", "a").move, "D");
  const r = T.run(M, "a", 50);
  assert.ok(!r.halted);
  assert.strictEqual(r.steps, 50);
  assert.strictEqual(T.run(M, "b").why, "δ(q0, b) não está definida");
  assert.deepStrictEqual(M.tape, ["a", "_"]);
}

// δ, d e delta no início da linha; nomes de estado que começam com d
{
  const show = (src) => T.parseMachine(src).transitions.map((t) => [t.from, t.read, t.to, t.write, t.move].join(" "));
  for (const l of ["δ(q0, a) = (q1, x, D)", "d(q0, a) = (q1, x, D)", "d (q0,a)=(q1,x,D)", "delta(q0, a) = (q1, x, D)", "D(q0, a) = (q1, x, d)", "(q0, a) = (q1, x, D)", "q0, a -> q1, x, D"])
    assert.deepStrictEqual(show(l), ["q0 a q1 x D"], l);
  assert.deepStrictEqual(show("dq, a -> d, a, E\nd, a -> delta1, a, P\ndelta1, a -> dq, a, D"), ["dq a d a E", "d a delta1 a P", "delta1 a dq a D"]);
  assert.throws(() => T.parseMachine("dx(q0, a) = (q1, a, D)"), /d\(q0, a\)/);
}

// erros
assert.throws(() => T.parseMachine("δ(q0, a) = (q1, a, D)\nδ(q0, a) = (q2, a, D)"), /linha 2.*determinística/);
assert.throws(() => T.parseMachine("δ(q0, a) = (q1, a, X)"), /linha 1/);
assert.throws(() => T.parseMachine("aceita: qf\nδ(qf, a) = (q1, a, D)"), /aceitação qf/);
assert.throws(() => T.parseMachine("# nada"), /não tem transições/);

// diagrama
assert.match(T.toDot(T.parseMachine(E["w.w"].text)), /doublecircle/);

console.log(`mt: ${n} cadeias conferidas, tudo certo.`);
