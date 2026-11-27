// claims.test.mjs — claims.json is current, and every one of the six sealed claims can FAIL on a tampered record
// (or, for G2, a weakened check). All six pass on the record, so these are what show none is a tautology.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as KERNEL from './kernel.mjs';
import { load, evaluate, json, planted } from './tools/make-claims.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const by = (v) => Object.fromEntries(v.map((c) => [c.id, c]));
const R0 = () => load(ROOT);

test('claims.json is exactly what the record forces (run: node tools/make-claims.mjs)', () => {
  assert.equal(readFileSync(join(ROOT, 'claims.json'), 'utf8').replace(/\r\n/g, '\n'), json(), 'claims.json is stale — regenerate it with: node tools/make-claims.mjs');
});

test('on the committed record all six sealed claims pass, and each says it was pre-registered', () => {
  const v = evaluate(R0());
  for (const c of v) { assert.equal(c.pass, true, `${c.id}: ${c.result}`); assert.match(c.registered, /^pre-registered/); }
  assert.equal(v.length, 6);
});

test('G2 plants at least the ten kinds of fault its bar requires', () => {
  const R = R0(), mine = KERNEL.gateFromFacts(R.facts, KERNEL.sha256(KERNEL.graderForm(KERNEL.graderFromPage(R.page))).hash);
  assert.ok(planted(mine.gate).length >= 10);
});

test('G1 fails when a receipt from before the gate no longer verifies', () => {
  const R = R0(); R.older = { ...R.older, receipt: { ...R.older.receipt, score: 0.123 } };
  assert.equal(by(evaluate(R)).G1.pass, false);
});

test('G2 fails when the block check lets one planted kind through', () => {
  const weak = { ...KERNEL, verifyGate: (g) => (g && g.note ? { ok: true, valid: true, why: 'let through' } : KERNEL.verifyGate(g)) };
  assert.equal(by(evaluate(R0(), weak)).G2.pass, false);
});

test('G3 fails when the grader on the page is not the one the gate measured', () => {
  const R = R0(); R.page = R.page.replace(/return /, 'return  ');
  assert.equal(by(evaluate(R)).G3.pass, false);
});

test('G4 fails when the rail cannot tell the forged receipt from the genuine one', () => {
  const R = R0(); R.forged = R.genuine;
  assert.equal(by(evaluate(R)).G4.pass, false);
});

test('G5 fails when the page types a copy of the kill count into its markup', () => {
  const R = R0(), k = R.facts.organs.find((o) => o.file === 'kernel.mjs');
  R.page = R.page.replace('</body>', `<p>${k.killed} of the ${k.mutants}</p></body>`);
  assert.equal(by(evaluate(R)).G5.pass, false);
});

test('G6 fails when something new is baselined', () => {
  const R = R0(); R.baseline = [...R.baseline, { line: 9, mutation: '> → >=', snippet: 'x > 0', reason: 'newly excused' }];
  assert.equal(by(evaluate(R)).G6.pass, false);
});

test('G6 fails when the grader changed after the gate measured it', () => {
  const R = R0(); R.kernelSrc = R.kernelSrc + '\n// edited\n';
  assert.equal(by(evaluate(R)).G6.pass, false);
});
