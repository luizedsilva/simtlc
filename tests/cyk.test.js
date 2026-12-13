// Testes do cyk. Uso: node tests/cyk.test.js
"use strict";
const assert = require("assert");
const path = require("path");
require(path.join(__dirname, "..", "lib", "cyk.js"));
const C = globalThis.SimTLC.cyk;

// Todas as cadeias de terminais de comprimento ≤ max geradas pela gramática, por
// derivações mais à esquerda. Na FNC as formas sentenciais nunca encolhem, então
// basta podar as que passam de max.
function language(g, max) {
  const out = new Set();
  if (g.nullable) out.add("");
  const isVar = (x) => g.variables.includes(x);
  const seen = new Set();
  const stack = [[g.start]];
  while (stack.length) {
    const form = stack.pop();
    const k = form.join(" ");
    if (seen.has(k)) continue;
    seen.add(k);
    const i = form.findIndex(isVar);
    if (i < 0) { out.add(form.join("")); continue; }
    for (const r of g.terminal) if (r.left === form[i]) stack.push([...form.slice(0, i), r.a, ...form.slice(i + 1)]);
    if (form.length < max) {
      for (const r of g.binary) if (r.left === form[i]) stack.push([...form.slice(0, i), r.B, r.C, ...form.slice(i + 1)]);
    }
  }
  return out;
}

function* words(sigma, max) {
  let level = [""];
  yield "";
  for (let n = 1; n <= max; n++) {
    const next = [];
    for (const w of level) for (const a of sigma) next.push(w + a);
    yield* next;
    level = next;
  }
}

const GRAMMARS = [
  ["S -> AB | BC\nA -> BA | a\nB -> CC | b\nC -> AB | a", "ab"],
  // 0^n 1^n, n ≥ 1
  ["S -> Z U | Z X\nX -> S U\nZ -> 0\nU -> 1", "01"],
  // parênteses balanceados não vazios, ambígua
  ["S -> S S | A F | A B\nF -> S B\nA -> (\nB -> )", "()"],
  // com ε e variáveis de nomes longos
  ["Expr -> Expr Mais | a | ε\nMais -> Op Num\nOp -> +\nNum -> a", "a+"],
];

for (const [text, sigma] of GRAMMARS) {
  const g = C.parseGrammar(text);
  const L = language(g, 6);
  let n = 0;
  for (const w of words([...sigma], 6)) {
    const r = C.cyk(g, w);
    assert.strictEqual(r.accepted, L.has(w), `${g.start} / "${w}": esperado ${L.has(w)}`);
    if (r.accepted && w.length) {
      // cada árvore gera exatamente a cadeia
      for (const t of C.trees(r, 20)) {
        const leaves = [];
        (function walk(x) { if (x.leaf) leaves.push(x.label); else x.children.forEach(walk); })(t);
        assert.strictEqual(leaves.join(""), w);
      }
    }
    n++;
  }
  assert.ok(n > 10);
}

// a tabela do exemplo do livro (baaba)
const g = C.parseGrammar("S -> AB | BC\nA -> BA | a\nB -> CC | b\nC -> AB | a");
const r = C.cyk(g, "baaba");
const cell = (l, s) => [...r.P[l][s]].sort().join("");
assert.strictEqual(cell(1, 1), "B");
assert.strictEqual(cell(1, 2), "AC");
assert.strictEqual(cell(2, 1), "AS");
assert.strictEqual(cell(3, 1), "");
assert.strictEqual(cell(4, 2), "ACS");
assert.strictEqual(cell(5, 1), "ACS");
assert.ok(r.accepted);
assert.strictEqual(C.countTrees(r), 2);
// passos: 5 de produções A → a e Σ (n-l+1)(l-1) divisões
assert.strictEqual(r.steps.length, 5 + 20);

// ambiguidade: S → SS | a tem Catalan(n-1) árvores para a^n
const amb = C.parseGrammar("S -> S S | a");
assert.strictEqual(C.countTrees(C.cyk(amb, "aaaa")), 5);
assert.strictEqual(C.countTrees(C.cyk(amb, "aaaaaa")), 42);
assert.strictEqual(C.trees(C.cyk(amb, "aaaaaaaaaa"), 50).length, 50);

// erros
assert.throws(() => C.parseGrammar("S -> aB"), /Forma Normal de Chomsky/);
assert.throws(() => C.parseGrammar("S -> AB\nA -> ε\nB -> b"), /símbolo inicial/);
assert.throws(() => C.parseGrammar("S AB"), /seta/);
assert.throws(() => C.parseGrammar(""), /vazia/);

console.log("cyk: tudo certo.");
