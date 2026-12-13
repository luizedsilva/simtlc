// Testes do bombeamento. Uso: node tests/bombeamento.test.js
"use strict";
const assert = require("assert");
const path = require("path");
require(path.join(__dirname, "..", "lib", "er-af.js"));
require(path.join(__dirname, "..", "lib", "bombeamento.js"));
const B = globalThis.SimTLC.bombeamento;

// Linguagem regular: p é o número de estados do AFD mínimo, a cadeia sugerida pertence
// à linguagem e tem |s| ≥ p, e a decomposição pelo autômato resiste a todo i.
for (const re of [...B.REGULAR_EXAMPLES, "a", "(a|b)*abb", "1(0|1)*1|1"]) {
  const L = B.language(re);
  assert.ok(L.regular, re);
  const s = L.suggest(L.p);
  if (s === null) continue;
  assert.ok(L.member(s), `${re}: a cadeia sugerida "${s}" deveria pertencer à linguagem`);
  assert.ok([...s].length >= L.p, `${re}: |s| < p`);
  const d = B.dfaSplit(L, s);
  assert.ok(d && d.b > 0 && d.a + d.b <= L.p, `${re}: decomposição pelo autômato inválida`);
  for (let i = 0; i <= 6; i++) assert.ok(L.member(B.pump(s, d.a, d.b, i)), `${re}: xy^${i}z deveria pertencer`);
  // pelo lema, alguma decomposição resiste
  assert.ok(B.decompositions(L, s, L.p, 5).some((x) => x.breaks < 0), `${re}: nenhuma decomposição resiste`);
}

// linguagem finita: não há cadeia com |s| ≥ p
assert.strictEqual(B.language("a").suggest(B.language("a").p), null);

// Não regulares: com a cadeia sugerida, toda decomposição é quebrada (para p de 1 a 6).
for (const L0 of B.CATALOG) {
  const L = B.language(L0.id);
  for (let p = 1; p <= 6; p++) {
    const s = L.suggest(p);
    assert.ok(L.member(s), `${L.id}: a cadeia sugerida "${s}" deveria pertencer`);
    const list = B.decompositions(L, s, p, 5);
    assert.ok(list.every((d) => d.breaks >= 0), `${L.id}, p=${p}: a decomposição ${JSON.stringify(list.find((d) => d.breaks < 0))} resiste`);
  }
}

// "tantos 0s quanto 1s" com s = (01)^p: há decomposições que resistem (escolha ruim de s)
const iguais = B.language("iguais");
assert.ok(B.decompositions(iguais, "01".repeat(4), 4, 5).some((d) => d.breaks < 0));

// 0^i1^j com i > j: só i = 0 quebra (bombear para baixo)
const desc = B.language("0i1j");
const list = B.decompositions(desc, desc.suggest(4), 4, 5);
assert.ok(list.every((d) => d.breaks === 0));

// número de decomposições com |y| > 0 e |xy| ≤ p: p(p+1)/2
assert.strictEqual(B.decompositions(B.language("0n1n"), "00001111", 4, 3).length, 10);

console.log("bombeamento: tudo certo.");
