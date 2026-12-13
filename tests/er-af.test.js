// Testes do er-af: AFN, AFD e AFD mínimo têm de aceitar exatamente as mesmas cadeias
// que a expressão regular equivalente do JavaScript, para todas as cadeias até um tamanho.
// Uso: node tests/er-af.test.js
"use strict";
const assert = require("assert");
const path = require("path");
require(path.join(__dirname, "..", "lib", "er-af.js"));
const E = globalThis.SimTLC.erAf;

// expressão do simulador -> RegExp do JavaScript
function toJs(re) {
  return new RegExp("^(?:" + re.replace(/ε/g, "(?:)") + ")$");
}

function* words(sigma, max) {
  yield "";
  let level = [""];
  for (let n = 1; n <= max; n++) {
    const next = [];
    for (const w of level) for (const a of sigma) next.push(w + a);
    yield* next;
    level = next;
  }
}

const CASES = [
  // [expressão, alfabeto do teste, estados do AFD mínimo (com o estado de erro, se houver)]
  ["(0|1)*01", "01", 3],
  ["0*1|0", "01", 5],
  ["(a|b)*abb", "ab", 4],
  ["a", "ab", 3],
  ["ε", "a", 1],
  ["a*", "ab", 1],
  ["a+b?", "ab", 4],
  ["(ab|a)*", "ab", 3],
  ["1(0|1)*1|1", "01", 4],
  ["(0|1)(0|1)(0|1)", "01", 5],
  ["((a|ε)b)*", "ab", 3],
  ["(a|b)*a(a|b)(a|b)", "ab", 8],
  ["x(y|z)+x?", "xyz", 5],
];

let checked = 0;
for (const [re, sigma, minStates] of CASES) {
  const r = E.build(re);
  const js = toJs(re);
  for (const w of words([...sigma], 7)) {
    const want = js.test(w);
    for (const k of ["nfa", "dfa", "min"]) {
      assert.strictEqual(E.accepts(r[k], w), want, `${re}: ${k} em "${w}" deveria ${want ? "aceitar" : "rejeitar"}`);
    }
    checked++;
  }
  assert.strictEqual(r.min.states.length, minStates, `${re}: AFD mínimo com ${r.min.states.length} estados, esperado ${minStates}`);
  // o AFD é completo: uma transição por símbolo em cada estado
  for (const a of [r.dfa, r.min]) {
    for (const s of a.states) {
      const n = a.transitions.filter((t) => t.from === s.id).reduce((x, t) => x + t.symbols.length, 0);
      assert.strictEqual(n, a.alphabet.length, `${re}: estado ${s.id} não tem todas as transições`);
    }
  }
}

// erros de sintaxe
for (const bad of ["(a|b", "a|b)", "*a", "a|", "|a", "()", "a\\"]) {
  assert.throws(() => E.build(bad), Error, `"${bad}" deveria dar erro`);
}

// escape: \* é o símbolo *
assert.ok(E.accepts(E.build("a\\*").min, "a*"));
assert.ok(!E.accepts(E.build("a\\*").min, "aa"));

// busca: maior ocorrência em cada sobreposição
const busca = E.findMatches(E.build("10*1").min, "1010011001");
assert.deepStrictEqual(busca.map((m) => [m.start, m.end]), [[2, 6], [6, 10]]);

// o DOT esconde o estado de erro quando pedido
const r = E.build("(0|1)*01");
const dead = E.deadStates(E.build("a").min);
assert.strictEqual(dead.size, 1);
assert.ok(!/∅/.test(E.toDot(E.build("ab").dfa, "afd", E.deadStates(E.build("ab").dfa))));
assert.ok(E.toDot(r.nfa, "afn").startsWith("digraph"));

console.log(`er-af: ${CASES.length} expressões, ${checked} cadeias conferidas, tudo certo.`);
