// Testes do simulador da árvore de ativação: node tests/ativacao.test.js
"use strict";
require("../lib/ativacao.js");
const assert = require("assert");
const A = globalThis.SimTLC.ativacao;

// Quicksort do livro: o rastro sem partition é o da saída do programa em C
{
  const tr = A.trace("quicksort", A.PROGRAMS.quicksort.entrada);
  const lines = A.traceLines(tr).filter((l) => !/partition/.test(l));
  const book = `Entra no main()
...Entra no qSort(0,10)
......Entra no qSort(0,4)
.........Entra no qSort(0,1)
............Entra no qSort(0,-1)
............Sai do qSort(0,-1)
............Entra no qSort(1,1)
............Sai do qSort(1,1)
.........Sai do qSort(0,1)
.........Entra no qSort(3,4)
............Entra no qSort(3,2)
............Sai do qSort(3,2)
............Entra no qSort(4,4)
............Sai do qSort(4,4)
.........Sai do qSort(3,4)
......Sai do qSort(0,4)
......Entra no qSort(6,10)
.........Entra no qSort(6,5)
.........Sai do qSort(6,5)
.........Entra no qSort(7,10)
............Entra no qSort(7,9)
...............Entra no qSort(7,7)
...............Sai do qSort(7,7)
...............Entra no qSort(9,9)
...............Sai do qSort(9,9)
............Sai do qSort(7,9)
............Entra no qSort(11,10)
............Sai do qSort(11,10)
.........Sai do qSort(7,10)
......Sai do qSort(6,10)
...Sai do qSort(0,10)
Sai do main()`.split("\n");
  assert.deepStrictEqual(lines, book);
  // vetor ordenado no fim
  assert.deepStrictEqual(tr.events[tr.events.length - 1].array, [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95]);
  // resultados de partition da figura do livro
  const p = Object.fromEntries(tr.nodes.filter((n) => n.name === "partition").map((n) => [n.args.map((a) => a[1]).join(","), n.ret]));
  assert.deepStrictEqual(p, { "0,10": 5, "0,4": 2, "0,1": 0, "3,4": 3, "6,10": 6, "7,10": 10, "7,9": 8 });
  assert.strictEqual(tr.nodes.length, 1 + 15 + 7);

  // instante da figura: chamada ativa qSort(3,2)
  const k = tr.events.findIndex((e) => e.type === "call" && A.callText(tr.nodes[e.node]) === "qSort(3, 2)");
  const st = A.stateAt(tr, k);
  const name = (id) => A.nodeLabel(tr.nodes[id]);
  assert.deepStrictEqual(st.frames.map((f) => name(f.id)).reverse(), ["q(3,2)", "q(3,4)", "q(0,4)", "q(0,10)", "main"]);
  assert.deepStrictEqual(st.frames.map((f) => f.locals.i), [undefined, 5, 2, 3, undefined]);
  const count = (s) => st.status.filter((x) => x === s).length;
  assert.strictEqual(count("ativa"), 1);
  assert.strictEqual(count("viva"), 4);
  assert.strictEqual(count("finalizada"), 7); // p(0,10) p(0,4) q(0,1) p(0,1) q(0,-1) q(1,1) p(3,4)
  // no retorno, a ativa é a chamadora
  const r = tr.events.findIndex((e) => e.type === "return" && name(e.node) === "p(0,10) = 5");
  assert.strictEqual(name(A.stateAt(tr, r).top), "q(0,10)");
  assert.strictEqual(A.stateAt(tr, r).status[tr.events[r].node], "finalizada");
}

// chamadas em pré-ordem e retornos em pós-ordem
for (const [prog, input] of [["fibonacci", "6"], ["hanoi", "3"], ["fatorial", "5"], ["quicksort", "3 1 2 5 4"]]) {
  const tr = A.trace(prog, input);
  const pre = [];
  const post = [];
  const walk = (id) => { pre.push(id); tr.nodes[id].children.forEach(walk); post.push(id); };
  walk(0);
  assert.deepStrictEqual(tr.events.filter((e) => e.type === "call").map((e) => e.node), pre, prog);
  assert.deepStrictEqual(tr.events.filter((e) => e.type === "return").map((e) => e.node), post, prog);
  assert.strictEqual(tr.events.length, 2 * tr.nodes.length);
}

// resultados
assert.strictEqual(A.trace("fatorial", "5").nodes[1].ret, 120);
assert.strictEqual(A.trace("fibonacci", "6").nodes[1].ret, 8);
assert.strictEqual(A.trace("fibonacci", "6").nodes.length, 1 + 25);
assert.deepStrictEqual(A.trace("hanoi", "2").output, ["A -> B", "A -> C", "B -> C"]);
assert.strictEqual(A.trace("hanoi", "4").output.length, 15);

// erros
assert.throws(() => A.trace("fatorial", "x"), /inteiro/);
assert.throws(() => A.trace("fibonacci", "20"), /0 a 10/);
assert.throws(() => A.trace("quicksort", "1, a"), /vetor/);

// diagrama
assert.match(A.toDot(A.trace("quicksort", "2 1")), /ordering="out"/);

console.log("ativacao: tudo certo.");
