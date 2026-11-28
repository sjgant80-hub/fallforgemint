// page.test.mjs — G3 (CLAIMS.md): the live page runs exactly the grader the gate measured, checked against the runner's
// facts.json. Kept OUT of kernel.test.mjs on purpose: witness runs that suite against every mutant of kernel.mjs, and a
// test that compares the page's grader with the (mutated) source would kill every mutant by a hash mismatch alone,
// which would make the kill rate meaningless. CI runs this after facts.json is measured.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sha256, graderForm, graderFromPage, gateFromFacts, verifyGate } from './kernel.mjs';

test('G3: the live page runs exactly the grader the gate measured; one changed byte unbinds it', () => {
  const page = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const src = readFileSync(new URL('./kernel.mjs', import.meta.url), 'utf8');
  const facts = JSON.parse(readFileSync(new URL('./facts.json', import.meta.url), 'utf8'));
  const script = [...page.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((t) => graderFromPage(t) !== null);
  const here = sha256(graderFromPage(script)).hash;
  assert.equal(graderFromPage(script), graderForm(src));
  const bound = gateFromFacts(facts, here);
  assert.deepEqual([bound.ok, bound.bound], [true, true]);
  assert.equal(bound.gate.graderSha256, here);
  const edited = script.replace('function gradeAnswer(correct, got) {', 'function gradeAnswer(correct, got)  {');
  assert.notEqual(edited, script);
  const unbound = gateFromFacts(facts, sha256(graderFromPage(edited)).hash);
  assert.deepEqual([unbound.ok, unbound.bound, 'gate' in unbound], [true, false, false]);
  assert.match(unbound.why, /not the one the gate measured/);
});

test('the committed facts.json carries the gate block for kernel.mjs, and it adds up', () => {
  const facts = JSON.parse(readFileSync(new URL('./facts.json', import.meta.url), 'utf8'));
  const src = readFileSync(new URL('./kernel.mjs', import.meta.url), 'utf8');
  const b = gateFromFacts(facts, sha256(graderForm(src)).hash);
  assert.deepEqual([b.ok, b.bound], [true, true]);
  assert.equal(verifyGate(b.gate).valid, true);
  const tests = readFileSync(new URL('./kernel.test.mjs', import.meta.url), 'utf8').split('\r\n').join('\n');
  assert.equal(b.gate.testsSha256, sha256(tests).hash, 'the tests the mutants faced are the ones committed');
});

// ---- the house standard (tools/build-house.mjs): the page holds to it and cannot drift back ------------------------
// The seven-rule ship gate and the reading check, vendored byte for byte from the house standard; index.html is what
// tools/build-house.mjs builds from page/legacy.html and the records (make-page.mjs fills the code and data regions);
// nothing the old page said is lost; the page script is the old one byte for byte; opening the page asks no other site.
import STANDARD from './vendor/house/standard.mjs';
import { check as plain } from './vendor/house/plain.mjs';
import { build, blank } from './tools/build-house.mjs';
const rd = (p) => readFileSync(new URL('./' + p, import.meta.url), 'utf8').split('\r\n').join('\n');
const flat = (h) => h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

test('house: the page passes all seven house-standard rules and the reading check', () => {
  const html = rd('index.html'), r = STANDARD.check(html), p = plain(html);
  assert.equal(r.pass, true, r.rules.filter((x) => !x.pass).map((x) => `${x.id} ${x.name}: ${x.why}`).join('\n'));
  assert.equal(p.pass, true, p.rules.filter((x) => !x.pass).map((x) => `${x.id} ${x.name}: ${x.why}`).join('\n'));
});

test('house: index.html is what tools/build-house.mjs builds (outside the regions make-page.mjs fills)', () => {
  assert.equal(blank(rd('index.html')), blank(build()), 'run node tools/build-house.mjs, then node make-page.mjs');
});

test('house: nothing the old page said is lost, and its script is kept byte for byte', () => {
  const html = rd('index.html'), legacy = rd('page/legacy.html');
  const have = flat(html);
  const lost = [...new Set(flat(legacy.slice(legacy.indexOf('<body'))).split(' ').filter((w) => w.length > 3 && !have.includes(w)))];
  assert.deepEqual(lost, [], 'the old page lost words');
  for (const m of legacy.matchAll(/<section id="([\w-]+)"/g)) assert.match(html, new RegExp('<section id="' + m[1] + '"'), 'part ' + m[1]);
  const mod = (h) => blank(h.match(/<script type="module">[\s\S]*<\/script>/)[0].split('</script>')[0]);
  assert.equal(mod(html), mod(legacy), 'the page script changed');
});

test('house: opening the page asks no other site for anything', () => {
  const html = rd('index.html');
  assert.doesNotMatch(html, /<(img|script|iframe|source|video|audio)\b[^>]*\bsrc="https?:/i, 'no outside src');
  assert.doesNotMatch(html, /<link\b[^>]*\brel="(stylesheet|preload|preconnect|icon|modulepreload)"[^>]*href="https?:/i, 'no outside stylesheet, font or preload');
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /url\(\s*['"]?https?:/, 'no outside url() in styles');
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/);
});

test('house: the credit line, the supplier and the name Kar are on the page', () => {
  const t = flat(rd('index.html'));
  for (const s of ['Powered by the Konomi architecture, created by Thomas Frumkin.', 'AI Native Solutions', 'Built by Kar', 'agreed per deployment']) assert.ok(t.includes(s), s);
});

test('house: the one corrected fact in the old words — the live preview download is about 300 MB everywhere, never 400', () => {
  const html = rd('index.html'), legacy = rd('page/legacy.html');
  assert.ok(legacy.includes('about 400&nbsp;MB, cached after'), 'the old page said 400');
  assert.ok(html.includes('about 300&nbsp;MB, cached after'), 'the kept old words now say 300');
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, '').replace('from about 400 MB to about 300 MB', ''), /400(&nbsp;|\s)MB/, 'the only 400 left is the sentence that names the correction');
  assert.match(html, /from about 400 MB to about 300 MB/, 'named in what changed');
});
