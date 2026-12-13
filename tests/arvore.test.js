// Testes do simulador da árvore sintática da Simples: node tests/arvore.test.js
"use strict";
require("../lib/arvore.js");
const assert = require("assert");
const S = globalThis.SimTLC.arvore;
const tree = (src) => S.show(S.parse(src).tree);
const prog = (body, decl) => `programa p\n${decl || ""}inicio\n${body}\nfimprograma`;
const expr = (e) => {
  const t = S.parse(prog("escreva " + e)).tree;
  return S.show(t.filhos[1].filhos[0].filhos[0]);
};

// programa do simulador antigo
assert.strictEqual(tree(S.EXAMPLES.maior.text),
  "programa(identificador[maior], declaração variáveis(tipo[inteiro], lista variáveis(identificador[a], lista variáveis(identificador[b]))), " +
  "lista comandos(leitura(identificador[a]), lista comandos(leitura(identificador[b]), lista comandos(seleção(compara maior(identificador[a], identificador[b]), " +
  "lista comandos(escrita(identificador[a])), lista comandos(escrita(identificador[b])))))))");

// precedência e associatividade (sintatico.y do livro)
assert.strictEqual(expr("a + b * c"), "soma(identificador[a], multiplicação(identificador[b], identificador[c]))");
assert.strictEqual(expr("a - b - c"), "subtração(subtração(identificador[a], identificador[b]), identificador[c])");
assert.strictEqual(expr("a div b * c"), "multiplicação(divisão(identificador[a], identificador[b]), identificador[c])");
assert.strictEqual(expr("a + 1 > b = V"), "compara igual(compara maior(soma(identificador[a], número[1]), identificador[b]), verdadeiro[V])");
assert.strictEqual(expr("a OU b E c"), "conjunção(disjunção(identificador[a], identificador[b]), identificador[c])");
assert.strictEqual(expr("a e b ou c"), "disjunção(conjunção(identificador[a], identificador[b]), identificador[c])");
assert.strictEqual(expr("NAO a E F"), "conjunção(negação(identificador[a]), falso[F])");
assert.strictEqual(expr("2 * (a + 30) - a"), "subtração(multiplicação(número[2], soma(identificador[a], número[30])), identificador[a])");
assert.strictEqual(expr("nao (a < b)"), "negação(compara menor(identificador[a], identificador[b]))");

// estruturas e listas vazias
assert.strictEqual(tree("programa vazio inicio fimprograma"), "programa(identificador[vazio])");
assert.strictEqual(tree(prog("enquanto V faca fimenquanto")), "programa(identificador[p], lista comandos(repetição(verdadeiro[V])))");
assert.strictEqual(tree(prog("se F entao senao leia x fimse")), "programa(identificador[p], lista comandos(seleção(falso[F], lista comandos(leitura(identificador[x])))))");
assert.strictEqual(tree(prog("x <- 1", "inteiro x\nlogico y z\n")),
  "programa(identificador[p], declaração variáveis(tipo[inteiro], lista variáveis(identificador[x]), declaração variáveis(tipo[logico], lista variáveis(identificador[y], lista variáveis(identificador[z])))), lista comandos(atribuição(identificador[x], número[1])))");
// comentários
assert.strictEqual(tree("// cabeçalho\nprograma c /* nada\n aqui */ inicio fimprograma"), "programa(identificador[c])");

// tokens, posições e trecho
{
  const r = S.parse(S.EXAMPLES.repete.text);
  assert.strictEqual(r.tokens.filter((t) => t.type === "T_IDENTIF").length, 13);
  const t = r.tokens.find((k) => k.text === "enquanto");
  assert.deepStrictEqual([t.line, t.col], [5, 3]);
  const rep = r.tree.filhos[2].filhos[1].filhos[0];
  assert.strictEqual(rep.tipo, "repetição");
  assert.ok(S.EXAMPLES.repete.text.slice(rep.start, rep.end).startsWith("enquanto i < 10"));
  assert.ok(S.EXAMPLES.repete.text.slice(rep.start, rep.end).endsWith("fimenquanto"));
  assert.strictEqual(S.count(r.tree), 43); // mesmo total do analisador Jison antigo
}

// erros, com linha e símbolos esperados
const err = (src) => { try { S.parse(src); } catch (e) { return e; } assert.fail("deveria dar erro: " + src); };
{
  const e = err(S.EXAMPLES.erro.text);
  assert.strictEqual(e.kind, "sintático");
  assert.strictEqual(e.tok.line, 7);
  assert.deepStrictEqual(e.expected, ["leia", "escreva", "enquanto", "se", "identificador", "senao"]);
  const l = err(prog("x <- 1 ; y"));
  assert.strictEqual(l.kind, "léxico");
  assert.match(l.message, /“;”/);
  assert.match(err(prog("x <- (1 + 2")).message, /esperados: \)/);
  assert.match(err(prog("x <- 1 +")).message, /fim do arquivo|fimprograma/);
  assert.match(err("programa p inicio fimprograma lixo").message, /fim do arquivo/);
  assert.match(err("programa p inteiro inicio fimprograma").message, /identificador/);
  assert.match(err("programa p /* aberto").message, /sem o \*\//);
}

assert.match(S.toDot(S.parse(S.EXAMPLES.maior.text).tree), /ordering="out"/);
console.log("arvore: tudo certo.");
