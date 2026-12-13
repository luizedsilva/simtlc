// Testes do simulador da MVS: node tests/mvs.test.js
"use strict";
require("../lib/mvs.js");
const assert = require("assert");
const V = globalThis.SimTLC.mvs;
const E = V.EXAMPLES;
const out = (text, input) => {
  const r = V.run(V.parseProgram(text), input || "");
  assert.ok(r.halted && !r.error, r.error || "não terminou");
  return V.output(r);
};

// exemplos do livro
assert.deepStrictEqual(out(E.soma.text), [30]);
assert.deepStrictEqual(out(E.leia.text, "12 3"), [15]);
assert.deepStrictEqual(out(E.enquanto.text), [2, 4, 8, 16]);
assert.deepStrictEqual(out(E.somatudo.text), [25]);
for (let n = 0; n <= 7; n++) {
  let f = 1;
  for (let k = 2; k <= n; k++) f *= k;
  assert.deepStrictEqual(out(E.fatorial.text, String(n)), [f]);
}
// o programa sai com a pilha vazia
assert.strictEqual(V.run(V.parseProgram(E.fatorial.text), "5").s, -1);

// expressão B * (A + 30) - A do livro, com A = M[1] = 10 e B = M[3] = 2
assert.deepStrictEqual(out(`INPP
AMEM 4
CRCT 10
ARZG 1
CRCT 2
ARZG 3
CRVG  3
CRVG  1
CRCT  30
SOMA
MULT
CRVG  1
SUBT
ESCR
DMEM 4
FIMP`), [70]);

// programa "repete" do livro (rótulos com espaços), 81 saídas i + j
{
  const repete = `    INPP
    AMEM  2
    CRCT  1
    ARZG  0
L1  NADA
    CRVG  0
    CRCT  10
    CMME
    DSVF  L2
    CRCT  1
    ARZG  1
L3  NADA
    CRVG  1
    CRCT  10
    CMME
    DSVF  L4
    CRVG  0
    CRVG  1
    SOMA
    ESCR
    CRVG  1
    CRCT  1
    SOMA
    ARZG  1
    DSVS  L3
L4  NADA
    CRVG  0
    CRCT  1
    SOMA
    ARZG  0
    DSVS  L1
L2  NADA
    DMEM  2
    FIMP`;
  const exp = [];
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) exp.push(i + j);
  assert.deepStrictEqual(out(repete), exp);
}

// passagem por referência do capítulo 8 (CREG, CRVI, CREL, ARZL)
{
  const ref = `	INPP
	AMEM	2
	DSVS	L0
L1	ENSP
	AMEM	1
	CRVI	-3
	CRCT	2
	CMME
	DSVF	L2
	CRCT	1
	ARZG	1
	DSVS	L3
L2	NADA
	CRVI	-3
	CRCT	1
	SUBT
	ARZL	0
	CREL	0
	SVCP
	DSVS	L1
	CRVG	1
	CRVI	-3
	MULT
	ARZG	1
L3	NADA
	DMEM	1
	RTSP	1
L0	NADA
	CRCT	4
	ARZG	0
	CREG	0
	SVCP
	DSVS	L1
	CRVG	0
	ESCR
	CRVG	1
	ESCR
	DMEM	2
	FIMP`;
  assert.deepStrictEqual(out(ref), [4, 24]);
}

// semântica de cada instrução
assert.deepStrictEqual(out("INPP\nCRCT 7\nCRCT 2\nDIVI\nESCR\nCRCT -7\nCRCT 2\nDIVI\nESCR\nFIMP"), [3, -3]);
assert.deepStrictEqual(out("INPP\nCRCT 1\nNEGA\nESCR\nCRCT 1\nCRCT 0\nDISJ\nESCR\nCRCT 1\nCRCT 0\nCONJ\nESCR\nFIMP"), [0, 1, 0]);
assert.deepStrictEqual(out("INPP\nCRCT 2\nCRCT 3\nCMIG\nCRCT 2\nCRCT 3\nCMDG\nCRCT 3\nCRCT 3\nCMEG\nCRCT 2\nCRCT 3\nCMAG\nCRCT 5\nINVE\nESCR\nESCR\nESCR\nESCR\nESCR\nFIMP"), [-5, 0, 1, 1, 0]);
// rótulo sozinho na linha, com dois-pontos, e desvio numérico
assert.deepStrictEqual(out("INPP\nfim:\nCRCT 1\nDSVF 5\nCRCT 9\nESCR\nFIMP"), [9]);

// configuração: s e d como no livro, i depois de INPP
{
  const p = V.parseProgram(E.somatudo.text);
  let c = V.start();
  assert.deepStrictEqual([c.i, c.s, c.d], [0, -1, -1]);
  c = V.step(p, c);
  assert.deepStrictEqual([c.i, c.s, c.d], [1, -1, -1]);
  while (p.P[c.i].op !== "ENSP") c = V.step(p, c);
  c = V.step(p, c); // ENSP
  // 4 parâmetros em M[0..3], retorno em M[4], d anterior em M[5], d = 6
  assert.deepStrictEqual([c.s, c.d, c.M.slice(0, 6)], [5, 6, [10, 3, 4, 8, 19, -1]]);
  assert.deepStrictEqual(V.frames(c), [{ d: 6, ret: 19, prev: -1 }]);
}

// LEIA sem entrada espera; erros de execução
{
  const p = V.parseProgram("INPP\nLEIA\nESCR\nFIMP");
  const r = V.run(p, "");
  assert.ok(r.waiting && !r.halted && r.i === 1);
  assert.match(V.run(V.parseProgram("INPP\nSOMA\nFIMP")).error, /SOMA precisa de 2/);
  assert.match(V.run(V.parseProgram("INPP\nCRCT 1\nCRCT 0\nDIVI\nFIMP")).error, /divisão por zero/);
  assert.match(V.run(V.parseProgram("INPP\nCRCT 1")).error, /faltou FIMP/);
  assert.match(V.run(V.parseProgram("INPP\nLEIA\nFIMP"), "x").error, /não é um número/);
  const loop = V.run(V.parseProgram("L1 NADA\nDSVS L1"), "", 500);
  assert.ok(!loop.halted && loop.steps === 500);
}

// erros de montagem
assert.throws(() => V.parseProgram("INPP\nDSVS L9\nFIMP"), /linha 2.*L9 não foi definido/);
assert.throws(() => V.parseProgram("INPP\nCRCT\nFIMP"), /linha 2.*precisa de um operando/);
assert.throws(() => V.parseProgram("INPP\nSOMA 1\nFIMP"), /linha 2.*não tem operando/);
assert.throws(() => V.parseProgram("L1 NADA\nL1 NADA"), /linha 2.*já foi definido/);
assert.throws(() => V.parseProgram("INPP\nX1 FOO"), /linha 2.*desconhecida/);
assert.throws(() => V.parseProgram("INPP\nCRCT a"), /inteiro/);

console.log("mvs: tudo certo.");
