// Testes do simulador LR: node tests/lr.test.js
"use strict";
require("../lib/lr.js");
const assert = require("assert");
const L = globalThis.SimTLC.lr;

// Tabela do livro para E -> +EE | *EE | a | b
{
  const A = L.analyze("E -> +EE | *EE | a | b");
  assert.deepStrictEqual(A.table.cols, ["E", "+", "*", "a", "b", "#"]);
  const book = [
    "e1 e2 e3 e4 e5 .",
    ". . . . . acc",
    "e6 e2 e3 e4 e5 .",
    "e7 e2 e3 e4 e5 .",
    ". r3 r3 r3 r3 r3",
    ". r4 r4 r4 r4 r4",
    "e8 e2 e3 e4 e5 .",
    "e9 e2 e3 e4 e5 .",
    ". r1 r1 r1 r1 r1",
    ". r2 r2 r2 r2 r2",
  ];
  const got = A.table.T.map((row) => A.table.cols.map((c) => row[c].map(L.actionText).join("/") || ".").join(" "));
  assert.deepStrictEqual(got, book);
  assert.strictEqual(A.table.conflicts.length, 0);

  // Acompanhamento do livro para +*a+baa#
  const r = L.parse(A, "+*a+baa");
  assert.ok(r.accepted);
  const fmt = (s) => [
    s.stack.map((x) => (x.sym === null ? "e0" : x.sym + "_" + x.state)).join(" "),
    s.reduced || "",
    r.input.slice(s.ip).join(""),
    s.action,
  ].join(" | ");
  const exp = [
    "e0 |  | +*a+baa# | e2",
    "e0 +_2 |  | *a+baa# | e3",
    "e0 +_2 *_3 |  | a+baa# | e4",
    "e0 +_2 *_3 a_4 |  | +baa# | r3",
    "e0 +_2 *_3 | E | +baa# | e7",
    "e0 +_2 *_3 E_7 |  | +baa# | e2",
    "e0 +_2 *_3 E_7 +_2 |  | baa# | e5",
    "e0 +_2 *_3 E_7 +_2 b_5 |  | aa# | r4",
    "e0 +_2 *_3 E_7 +_2 | E | aa# | e6",
    "e0 +_2 *_3 E_7 +_2 E_6 |  | aa# | e4",
    "e0 +_2 *_3 E_7 +_2 E_6 a_4 |  | a# | r3",
    "e0 +_2 *_3 E_7 +_2 E_6 | E | a# | e8",
    "e0 +_2 *_3 E_7 +_2 E_6 E_8 |  | a# | r1",
    "e0 +_2 *_3 E_7 | E | a# | e9",
    "e0 +_2 *_3 E_7 E_9 |  | a# | r2",
    "e0 +_2 | E | a# | e6",
    "e0 +_2 E_6 |  | a# | e4",
    "e0 +_2 E_6 a_4 |  | # | r3",
    "e0 +_2 E_6 | E | # | e8",
    "e0 +_2 E_6 E_8 |  | # | r1",
    "e0 | E | # | e1",
    "e0 E_1 |  | # | acc",
  ];
  assert.deepStrictEqual(r.steps.map(fmt), exp);
  // derivação mais à direita termina na sentença
  const d = L.derivation(A, r.reductions);
  assert.strictEqual(d[d.length - 1].form.join(""), "+*a+baa");
  assert.strictEqual(d[0].form.join(""), "E");
  // rejeições
  assert.ok(!L.parse(A, "+a").accepted);
  assert.match(L.parse(A, "+a").steps.pop().note, /vazia/);
  assert.match(L.parse(A, "c").steps.pop().note, /não é um terminal/);
}

// Reconhecimento comparado com a geração das cadeias (gramáticas SLR(1))
function language(g, maxLen) {
  // cadeias de terminais deriváveis com comprimento ≤ maxLen (busca nas formas sentenciais)
  const out = new Set();
  const seen = new Set();
  const queue = [[g.start]];
  while (queue.length) {
    const f = queue.shift();
    const k = f.join("\u0001");
    if (seen.has(k)) continue;
    seen.add(k);
    const terms = f.filter((s) => !g.nonterminals.includes(s)).length;
    if (terms > maxLen || f.length > maxLen + 4) continue;
    const i = f.findIndex((s) => g.nonterminals.includes(s));
    if (i < 0) { out.add(f.join(g.spaced ? " " : "")); continue; }
    for (const p of g.productions.slice(1)) if (p.lhs === f[i]) queue.push([...f.slice(0, i), ...p.rhs, ...f.slice(i + 1)]);
  }
  return out;
}
function all(alpha, n) {
  let layer = [""], out = [""];
  for (let k = 1; k <= n; k++) { layer = layer.flatMap((w) => alpha.map((a) => w + a)); out.push(...layer); }
  return out;
}
let count = 0;
for (const [text, n] of [
  ["E -> +EE | *EE | a | b", 6],
  ["S -> a | [L]\nL -> S | L,S", 7],
  ["E -> E+T | T\nT -> T*F | F\nF -> (E) | a", 7],
  ["S -> aSb | ε", 8],
  ["S -> AB\nA -> aA | ε\nB -> bB | c", 6],
]) {
  const A = L.analyze(text);
  assert.strictEqual(A.table.conflicts.length, 0, text);
  const lang = language(A.g, n);
  for (const w of all(A.g.terminals, n)) {
    assert.strictEqual(L.parse(A, w).accepted, lang.has(w), `${text}: ${w}`);
    count++;
  }
}

// símbolos com espaços (id), FIRST/FOLLOW
{
  const A = L.analyze("E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id");
  assert.ok(L.parse(A, "id + id * ( id + id )").accepted);
  assert.ok(!L.parse(A, "id + * id").accepted);
  assert.deepStrictEqual([...A.ff.FOLLOW.T].sort(), ["#", ")", "*", "+"].sort());
  assert.deepStrictEqual([...A.ff.FIRST.E].sort(), ["(", "id"]);
  assert.strictEqual(L.itemText(A.g, { p: 1, d: 1 }), "E → E • + T");
}

// conflitos
{
  const A = L.analyze("E -> E+E | E*E | a");
  assert.ok(A.table.conflicts.some((c) => c.kind === "empilha/reduz"));
  const B = L.analyze("S -> A | B\nA -> a\nB -> a");
  assert.ok(B.table.conflicts.some((c) => c.kind === "reduz/reduz"));
}

// item e notação
{
  const A = L.analyze("E -> +EE | *EE | a | b");
  assert.strictEqual(L.itemText(A.g, { p: 1, d: 1 }), "E → +•EE");
  assert.strictEqual(L.itemText(A.g, { p: 0, d: 0 }), "E' → •E#");
  assert.match(L.toDot(A), /e9/);
}

// sentença sem espaços numa gramática escrita com espaços: separada nos terminais
{
  const A = L.analyze("S -> a S c\nS -> b");
  assert.deepStrictEqual(L.tokenize(A.g, "aabcc"), ["a", "a", "b", "c", "c"]);
  assert.ok(L.parse(A, "aabcc").accepted);
  assert.ok(L.parse(A, "a a b c c").accepted);
  assert.ok(!L.parse(A, "aabc").accepted);
  const r = L.parse(A, "abx");
  assert.match(r.steps[r.steps.length - 1].note, /“x” não é um terminal/);
  const B = L.analyze("E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id");
  assert.deepStrictEqual(L.tokenize(B.g, "id+id*(id)"), ["id", "+", "id", "*", "(", "id", ")"]);
  assert.ok(L.parse(B, "id+id*(id)").accepted);
}

// erros
assert.throws(() => L.analyze("E = a"), /linha 1/);
assert.throws(() => L.analyze("E -> a#"), /reservado/);

console.log(`lr: ${count} cadeias conferidas, tudo certo.`);
