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
for (const construction of ["sipser", "thompson"]) for (const [re, sigma, minStates] of CASES) {
  const r = E.build(re, construction);
  assert.strictEqual(r.construction, construction);
  const js = toJs(re);
  for (const w of words([...sigma], 7)) {
    const want = js.test(w);
    for (const k of ["nfa", "dfa", "min"]) {
      assert.strictEqual(E.accepts(r[k], w), want, `${construction}, ${re}: ${k} em "${w}" deveria ${want ? "aceitar" : "rejeitar"}`);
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

// Thompson: um único estado final e 2 estados por nó da árvore da expressão
for (const [re] of CASES) {
  const nfa = E.build(re, "thompson").nfa;
  assert.strictEqual(nfa.states.filter((s) => s.final).length, 1, `${re}: Thompson com mais de um final`);
  assert.strictEqual(nfa.states.find((s) => s.initial).id, 0);
}

// Thompson para 0*1|0 reproduz o AFN e o AFD do exemplo do livro (figuras 4.17 e 4.18)
{
  const t = E.build("0*1|0", "thompson");
  const arcs = t.nfa.transitions.map((x) => `q${x.from}-${x.symbols.join()}-q${x.to}`).sort();
  assert.deepStrictEqual(arcs, [
    "q0-ε-q2", "q0-ε-q4", "q10-0-q11", "q11-ε-q7", "q2-ε-q6", "q3-ε-q1", "q4-0-q5",
    "q5-ε-q1", "q6-ε-q10", "q6-ε-q7", "q7-ε-q6", "q7-ε-q8", "q8-1-q9", "q9-ε-q3",
  ].sort());
  assert.strictEqual(t.nfa.states.find((s) => s.final).id, 1);
  assert.deepStrictEqual(t.dfa.states.map((s) => s.subset.join(",")),
    ["0,2,4,6,7,8,10", "1,5,6,7,8,10,11", "1,3,9", "6,7,8,10,11", ""]);
}

// construção desconhecida: usa Sipser
assert.strictEqual(E.build("a", "outra").construction, "sipser");

// erros de sintaxe
for (const bad of ["(a|b", "a|b)", "*a", "a|", "|a", "()", "a\\"]) {
  assert.throws(() => E.build(bad), Error, `"${bad}" deveria dar erro`);
  assert.throws(() => E.build(bad, "thompson"), Error, `"${bad}" deveria dar erro (Thompson)`);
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

console.log(`er-af: ${CASES.length} expressões nas duas construções, ${checked} cadeias conferidas, tudo certo.`);
