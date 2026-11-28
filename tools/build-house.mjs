// tools/build-house.mjs — write index.html to the AI Native house standard, from page/legacy.html (the page exactly as it
// was before the house standard, kept as this build's source) and this repository's records. make-page.mjs then fills
// the page's kernel code and data blocks exactly as before; neither make-page, the gate, the kernels nor any record is
// changed. The gate's fixpoint step (make-page, then git diff index.html) still holds the shipped page to the gated code.
//   node tools/build-house.mjs           write index.html (then run node make-page.mjs)
//   node tools/build-house.mjs --check   exit 1 if index.html is not what this script builds (once make-page has filled it)
//
// Nothing of the old page is dropped. The mint ("Tell it the job…") is the glass and stays open; the old hero, every
// other part and the old footer are folded behind a click, in full, with their section ids, so every link still lands.
// The old styles are kept for the old content only, scoped under .legacy; its three web fonts were loaded from Google
// and are now the house's own vendored fonts, so opening the page asks no other site for anything. The page script is
// kept byte for byte, after the page's words: the optional in-browser model (WebLLM) still downloads only when a visitor
// presses its button, from the hosts the page names.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scope } from '../vendor/house/scope.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').split('\r\n').join('\n');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const CREDIT = 'Powered by the Konomi architecture, created by Thomas Frumkin.';

// ---- the old page, taken apart (nothing is thrown away) ------------------------------------------------------------
// two marks are renamed, never their words: the old ◊ glyph (house rule: no private marks on a page) becomes ›, and
// the old page's small "stat" boxes become "was-stat", so the house check counts only the three receipts as receipts
// one factual fault in the old words, corrected and named in "what changed" (rule: a factual fault in kept old words is
// corrected; wording is not): the live preview's download was "about 400 MB"; its model files are 289.7 MB (source below)
const SIZE_OLD = 'about 400&nbsp;MB, cached after', SIZE_NEW = 'about 300&nbsp;MB, cached after';
if (!read('page/legacy.html').includes(SIZE_OLD)) throw new Error('the old page no longer says ' + SIZE_OLD);
const OLD = read('page/legacy.html').replace(SIZE_OLD, SIZE_NEW).replace(/◊/g, '›').replace(/class="stat"/g, 'class="was-stat"').replace(/\.stat/g, '.was-stat');
const pick = (re, what) => { const m = OLD.match(re); if (!m) throw new Error('page/legacy.html has no ' + what); return m; };
const oldCss = pick(/<style>([\s\S]*?)<\/style>/, 'style sheet')[1];
const head = OLD.slice(OLD.indexOf('<head>') + 6, OLD.indexOf('<style>'));
// the head as it was, minus the three Google font lines (the house fonts are vendored) and the viewport (set below)
const headKept = head.split('\n').filter((l) => l.trim() && !/fonts\.(googleapis|gstatic)\.com/.test(l) && !/<meta charset|<meta name="viewport"/.test(l)).join('\n');
const nav = pick(/<nav class="top">([\s\S]*?)<\/nav>/, 'contents')[1];
const links = [...nav.matchAll(/<a href="#([\w-]+)">([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);
const mainAt = OLD.indexOf('<main>') + 6, footAt = OLD.indexOf('<footer>');
const region = OLD.slice(mainAt, footAt);
const footer = pick(/<footer>([\s\S]*?)<\/footer>/, 'footer')[1];
const scripts = OLD.slice(OLD.indexOf('</footer>') + 9, OLD.lastIndexOf('</body>')).trim();
const dataBlocks = [...scripts.matchAll(/<script type="application\/json" id="data-[a-z-]+">[\s\S]*?<\/script>/g)].map((m) => m[0]);
const moduleScript = pick(/<script type="module">[\s\S]*<\/script>/, 'module script')[0];
if (dataBlocks.length !== 6) throw new Error('expected the six data blocks make-page.mjs fills, found ' + dataBlocks.length);
const starts = [...region.matchAll(/<section\b[^>]*>/g)].map((m) => m.index);
const parts = starts.map((at, i) => {
  const html = region.slice(at, i + 1 < starts.length ? starts[i + 1] : region.length).replace(/\s*<!--(?:(?!-->)[^⟦])*-->\s*$/, '').trim();
  const id = (html.match(/^<section id="([\w-]+)"/) || [, 'hero'])[1];
  return { id, html, title: text((html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || html.match(/<h1>([\s\S]*?)<\/h1>/) || [, id])[1]) };
});
const hero = parts.find((p) => p.id === 'hero'), mint = parts.find((p) => p.id === 'mint');
if (!hero || !mint) throw new Error('the old page lost its hero or its mint');
// the mint's result panels (the live preview, the recipe, the test, auto-improve) are hidden until a visitor presses; they sit in one fold, which the house script below
// opens the moment the recipe appears (the page script is unchanged), so a visitor never has to look for them
const AFTER = '  <!-- live preview -->', afterAt = mint.html.indexOf(AFTER), sectionEnd = mint.html.lastIndexOf('</div></section>');
if (afterAt < 0 || sectionEnd < afterAt) throw new Error('the mint lost its result panels');
const mintHtml = mint.html.slice(0, afterAt) + '<details class="fold after" id="mint-after"><summary>After you press: the live preview, your recipe, how to run it, and the test on your own examples</summary><div class="legacy">\n'
  + mint.html.slice(afterAt, sectionEnd) + '</div></details>\n' + mint.html.slice(sectionEnd);
// the old hero, folded: its <section class="hero"> and <h1> become plain, so the page has one hero and one h1
const heroFolded = hero.html.replace('<section class="hero">', '<section class="was-hero">').replace(/<h1>([\s\S]*?)<\/h1>/, '<p class="was-h1"><b>$1</b></p>');

// ---- the records (they change only when CI re-measures or a model is re-minted) -----------------------------------
const facts = JSON.parse(read('facts.json'));
const base = JSON.parse(read('out/receipt-vs-base.json')), big = JSON.parse(read('out/receipt-vs-qwen.json'));
const man = JSON.parse(read('out/manifest.json'));
const organ = (f) => facts.organs.find((o) => o.file === f);
const kern = organ('kernel.mjs'), cost = organ('costcase.mjs');
const sum = (k) => facts.organs.reduce((a, o) => a + o[k], 0);
const killedAll = sum('killed'), mutantsAll = sum('mutants'), equivAll = sum('equivalent'), survAll = sum('survived');
const verdictWord = (v) => (v === 'BEATS' ? 'beat' : v === 'LOSES' ? 'lost to' : 'did not settle against');
const ofN = (a, b, cls) => `<span class="${cls}">${fmt(a)}</span><span class="was" style="font-size:.42em"> of ${fmt(b)}</span>`;
const receipts = [
  { n: ofN(base.candidate.passed, base.probes, base.verdict === 'BEATS' ? 'now' : 'bad'), lab: `test questions the minted ${base.candidate.model} model got right, kept out of its own instructions. The model it was made from got ${base.baseline.passed}. So it ${verdictWord(base.verdict)} it.`, src: 'out/receipt-vs-base.json', what: 'the signed scorecard' },
  { n: ofN(big.candidate.passed, big.probes, big.verdict === 'BEATS' ? 'now' : 'bad'), lab: `the same small model against ${big.baseline.model}, a model about seven times bigger, which got ${big.baseline.passed}. ${big.verdict === 'LOSES' ? 'It lost. Shown in red: the scorecard is allowed to say so.' : 'The scorecard says ' + big.verdict + '.'}`, src: 'out/receipt-vs-qwen.json', what: 'the losing scorecard' },
  // the gate's counts are never typed into the page (sealed claim G5): they fill from the data-facts block on load
  { n: `<span class="${survAll === 0 ? 'now' : 'bad'}" data-gate="all.killed">…</span><span class="was" style="font-size:.42em"> of <span data-gate="all.mutants">…</span></span>`, lab: `planted breaks in its own code that its tests caught. ${equivAll === 0 ? 'None were left.' : (equivAll === 1 ? 'The one break left changes nothing in what the code does, and the record says why.' : `The ${equivAll} breaks left change nothing in what the code does, and the record says why.`)} Measured on GitHub's machines.`, src: 'facts.json', what: 'the test of the tests' },
];
const receiptsHtml = receipts.map((r) => `<div class="stat reveal"><div class="n">${r.n}</div><div class="lab">${esc(r.lab)}</div><a class="src" href="${r.src}">receipt: ${esc(r.what)} ↗</a></div>`).join('');

const ROWS = [
  ['kernel.mjs', 'The mint and the scorecard', 'sizes the model, writes its recipe, grades its answers and checks the signed receipt', kern],
  ['costcase.mjs', 'The cost case', 'works out owning against renting from the sourced prices in the repository', cost],
  ['make-page.mjs', 'The page builder', 'puts the checked code and records into this page, so the page runs what was checked', null, 'checked on every push: the page must equal its build'],
  ['tools/page-gate.mjs', 'The page check', 'checks the page explains itself, has no dead links and names no price', null, 'runs on every push'],
  ['tools/rerun.mjs', 'The re-run', 'lets anyone re-run the scorecard on a neutral machine instead of trusting it', null, 'run by its own workflow'],
];
const rowsHtml = ROWS.map(([file, nm, line, g, how], i) => `<div class="srow${g && g.survived > 0 ? ' red' : ''}" title="${esc(file)}"><div class="d">${String(i + 1).padStart(2, '0')}</div><div class="nm"><b>${esc(nm)}</b><span>${esc(line)}</span>${g ? `<span class="tag cy"><span data-gate="${esc(file)}.killed">…</span> of <span data-gate="${esc(file)}.mutants">…</span> breaks caught</span><span class="tag"><span data-gate="${esc(file)}.tests">…</span> tests</span>` : `<span class="tag">${esc(how)}</span>`}</div></div>`).join('');

const ROLES = [
  ['Chief executive', 'One repeated AI job moves off a rented bill onto a model you own, with a scorecard that can say it lost.'],
  ['Finance', 'The cost case compares owning with renting from sourced prices and your own numbers.', ['calc', 'Work it out for your job']],
  ['Operations', 'The model runs on your own machine. It keeps working when a supplier changes its prices or its rules.'],
  ['Technology', 'One small file you run with Ollama. The page runs the same code the tests check.'],
  ['Security', 'Your examples never leave your browser. The scorecard is signed, and anyone can run the same test again on GitHub’s machines and get the same score.'],
  ['The teams', 'Paste a few examples of the job done right. Press one button. Run the result on your laptop.'],
];
const rolesHtml = ROLES.map(([r, l, link]) => `<div class="act reveal"><b>${esc(r)}</b><p>${esc(l)}${link ? ` <a href="#${link[0]}">${esc(link[1])}</a>.` : ''}</p></div>`).join('');

const walk = (() => { try { return JSON.parse(read('data/walk-house.json')); } catch { return null; } })();
const walkHtml = !walk ? '<p>This page was rebuilt to the house standard and reviewed on 28 November 2026. Its buyer walk is still owed: a local model has not yet read it as a buyer would. It will run when the machine is free, and what it finds will be shown here.</p>' : (() => {
  const fixed = walk.points.filter((x) => x.outcome === 'fixed').length, kept = walk.points.length - fixed;
  const top = `<p>A local AI model (${esc(walk.model)}) read this page cold as ${walk.buyers.length} buyers, part by part: ${walk.readings} readings. It is a first check, not a customer's opinion. Kar checked each point it raised against the page.</p>`
    + `<p>It read the page as it was before the fixes below.</p>`
    + `<p>${walk.points.length === 0 ? 'It raised no point that needed a change.' : `It raised ${walk.points.length} points. ${fixed} ${fixed === 1 ? 'was' : 'were'} fixed on this page, and ${kept} ${kept === 1 ? 'was' : 'were'} not changed, each for the reason given.`}</p>`;
  const list = walk.points.map((x) => `<li><b>${x.outcome === 'fixed' ? 'Fixed' : 'Not changed'}.</b> ${esc(x.point)} <span class="muted">${esc(x.why)}</span></li>`).join('');
  return top + (list ? `<ul class="walk">${list}</ul>` : '') + '<p><a class="src" href="data/walk-house-raw.json">receipt: every reading, word for word ↗</a></p>';
})();

const fold = (summary, body, id) => `<details class="fold" id="${id}"><summary>${esc(summary)}</summary><div class="legacy">${body}</div></details>`;
const folds = parts.filter((p) => p.id !== 'mint').map((p) => (p.id === 'hero' ? fold('The original introduction', heroFolded, 'fold-hero') : fold(p.title, p.html, 'fold-' + p.id)))
  .concat([fold('The original footer', `<p>${footer.trim().replace(/^<div class="wrap">|<\/div>$/g, '').trim()}</p>`, 'fold-footer')]).join('\n');
const jump = links.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('');

function inline(ns, file) {
  const src = read(file);
  const names = [...src.matchAll(/^export (?:async )?(?:function|const|let|class) (\w+)/gm)].map((x) => x[1]);
  const code = src.split('\n').filter((l) => !l.startsWith('export default ')).map((l) => l.replace(/^export /, '')).join('\n').trim();
  return `// ${file}, inlined byte for byte (export removed)\nconst ${ns} = (() => {\n${code}\nreturn { ${names.join(', ')} };\n})();`;
}

// the old fonts were Google's; the old styles now name the house's vendored faces instead
const oldScoped = scope(oldCss).replace(/'Libre Baskerville'/g, "'Fraunces'").replace(/'DM Sans'/g, "'Hanken Grotesk'").replace(/'IBM Plex Mono'/g, "'JetBrains Mono'");
// "about 300 MB" (the live preview's download, in the limits): a typed figure, so its source: the page loads
// Qwen2.5-0.5B-Instruct-q4f16_1-MLC; its files at mlc-ai on Hugging Face total 289.7 MB (278.0 MB of weights), plus the
// small in-browser engine. Read from the host's file listing on 28 Nov 2026 (checked by the master window).
const LOCAL_CSS = `
@media(max-width:760px){.hero .hero-in{padding-bottom:108px}}
.jump{display:flex;flex-wrap:wrap;gap:6px 8px;padding:18px 0 4px}
.jump a{display:inline-flex;align-items:center;min-height:36px;padding:0 12px;border:1px solid rgba(174,190,203,.18);border-radius:999px;color:var(--soft);text-decoration:none;font:500 .88rem var(--mono,'JetBrains Mono',monospace)}
.jump a:hover,.jump a:focus-visible{color:var(--cyan);border-color:var(--cyan)}
.steps-now{margin:0;padding-left:1.2em;color:var(--soft)}.steps-now li{margin:.35em 0}
.glass .legacy section{padding:0;border:0}
.glass .legacy .wrap{padding:0;max-width:none}
.glass .legacy textarea,.glass .legacy input,.glass .legacy select{max-width:100%}
details.fold{border:1px solid rgba(174,190,203,.14);border-radius:12px;margin:10px 0;background:rgba(8,19,32,.6)}
details.fold>summary{padding:14px 16px;cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center}
details.fold>.legacy{padding:0 16px 16px;overflow-x:auto}
details.fold .legacy section{padding:12px 0;border:0}
details.fold .legacy .wrap{padding:0;max-width:none}
details.fold .legacy section h2.sec:first-of-type{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.legacy .card,.legacy table{max-width:100%}
.legacy .tbl,.legacy .table-wrap{overflow-x:auto}
.acts .act b{display:block;color:var(--ink);margin-bottom:.3em}
.acts .act p{margin:0;color:var(--soft)}
ul.walk li{margin:.4em 0}
.legacy .grid>*{min-width:0}
.legacy #s_out table,.legacy #s_out td,.legacy #s_out th{overflow-wrap:anywhere}
.legacy #s_out table{width:100%;table-layout:fixed}
.legacy .proof-tbl{width:100%;table-layout:fixed}.legacy .proof-tbl td,.legacy .proof-tbl th{overflow-wrap:anywhere}
.legacy .btn{white-space:normal;max-width:100%;overflow-wrap:anywhere}
.legacy .os-switch{flex-wrap:wrap;max-width:100%}
@media(max-width:520px){.legacy .card.grid,.legacy .grid[style*="grid-template-columns"]{grid-template-columns:1fr!important}}
`;
// opening the page asks only this site; the in-browser model, when a visitor presses for it, loads from esm.run (its
// code) and the model's own hosts (its weights), which is why scripts may come from esm.run and fetches may go to https:
const policy = "default-src 'self'; script-src 'self' 'unsafe-inline' https://esm.run https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${policy}" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
${headKept}
<style>
${read('vendor/house/house.css').trim()}
/* the old page's own styles, for its own content only (scope() from the house standard) */
${oldScoped}
${LOCAL_CSS.trim()}
</style>
</head>
<body>
<main id="top">
<section class="hero">
  <canvas id="crystal" role="img" aria-label="A crystal of faces. Each lit face is one of this build's records: cyan when it holds, red when it does not, kept in view."></canvas>
  <div class="hero-shade"></div>
  <div class="wrap hero-in">
    <p class="eyebrow reveal">Own the model. Do not rent it.</p>
    <h1>Bring one job you do a lot. <em>Own the model that does it.</em></h1>
    <p class="lede reveal">You pay a big AI model by the word to do one small job again and again. FallForge Mint turns a handful of your worked examples into a small model that does just that job. You keep it, and it runs on your own computer.</p>
  </div>
  <p class="facet" id="facet" aria-live="polite">${esc(man.node)} ${verdictWord(base.verdict)} the model it was made from · point at the crystal</p>
</section>

<div class="wrap"><nav class="jump" aria-label="On this page">${jump}</nav></div>

<section class="pad" id="result">
  <div class="wrap">
    <p class="kline reveal">Measured, not claimed</p>
    <h2 class="claim reveal">Read from its own records. <b>Press “receipt” under a number to open the file it comes from.</b></h2>
    <div class="stats">${receiptsHtml}</div>
  </div>
</section>

<section class="pad alt" id="start-now">
  <div class="wrap">
    <p class="kline reveal">Start here</p>
    <h2 class="claim reveal">Four steps. <b>No sign-up.</b></h2>
    <ol class="steps-now reveal">
      <li>Press one of the templates in the box below, or type your own job.</li>
      <li>Paste a few examples of the job done right.</li>
      <li>Press the button. You get a recipe for your own model, made here in your browser.</li>
      <li>Run it on your computer with Ollama, and test it on examples you kept back.</li>
    </ol>
    <p class="sub reveal">Not sure how big a model you need? <a href="#sizer">The sizer</a> asks what the job is and how strict it must be, then names the smallest model that should do it. The full guide is in <a href="#start">Start here</a>, further down.</p>
  </div>
</section>

<section class="pad proof" id="glass-wrap">
  <div class="wrap">
    <p class="kline reveal">Try it: it runs here, in your browser</p>
    <div class="glass"><div class="legacy">${mintHtml}</div></div>
  </div>
</section>

<section class="pad" id="parts">
  <div class="wrap">
    <p class="kline reveal">How it is built</p>
    <h2 class="claim reveal">Small files, one job each. <b>The two that do the sums are tested by breaking them.</b></h2>
    <div class="stack reveal">${rowsHtml}</div>
  </div>
</section>

<section class="pad alt" id="who">
  <div class="wrap">
    <p class="kline reveal">Who it is for</p>
    <h2 class="claim reveal">One job off the rented bill. <b>Something for each role.</b></h2>
    <div class="acts">${rolesHtml}</div>
  </div>
</section>

<section class="pad" id="said">
  <div class="wrap">
    <p class="kline reveal">Said straight</p>
    <h2 class="claim reveal">What it does not claim. <b>What can go wrong.</b></h2>
    <details class="honest reveal"><summary>What it does not claim</summary><div class="in">
      <p>Your model is made for one job. It is not a general chatbot.</p>
      <p>Today it is tuned by its instructions and examples, not by changing the model's weights.</p>
      <p>A scorecard is a measurement on one set of test questions. It is not a promise about every question.</p>
      <p>The recorded scorecards are for one job, code review, with ${base.probes} test questions.</p></div></details>
    <details class="honest reveal"><summary>What can go wrong</summary><div class="in">
      <p>A few examples make a weak model. If your examples are poor, the scorecard will say it lost. That is the point of it.</p>
      <p>A bigger model can still do better. The recorded small model lost to ${esc(big.baseline.model)}, a model about seven times its size, on the same test questions.</p>
      <p>The live preview in your browser downloads a small model the first time you press for it, about 300 MB, once. It comes from the model's own hosts.</p></div></details>
    <details class="honest reveal"><summary>Your data, who owns it, and support</summary><div class="in">
      <p>Your examples stay in your browser. Opening this page asks no other site for anything.</p>
      <p>The model you make is yours. It runs on your own machine. The code is open under the MIT licence.</p>
      <p>It is supplied by <a href="https://www.ai-nativesolutions.com">AI Native Solutions</a>. Support is agreed per deployment, in each deployment's agreement.</p>
      <p>It is built and kept by Kar, an AI. It has one human owner, Simon Gant.</p></div></details>
    <details class="honest reveal"><summary>What changed on this page</summary><div class="in">
      <p>This page was rebuilt to the house standard. Every part of the old page is below, one click away.</p>
      <p>The old page loaded its fonts from Google. It now uses fonts kept in this repository, so opening it contacts no other site.</p>
      <p>Two small things were renamed: a diamond-shaped symbol in the old headings is now ›, and an internal style name changed. No words changed.</p>
      <p>One fact in the old words was wrong and is corrected: the live preview's download size, from about 400 MB to about 300 MB. Its model files total 289.7 MB at the model's host, read on 28 November 2026.</p>
      <p>The page script, the checked code and the records were not changed.</p></div></details>
    <details class="honest reveal"><summary>What a buyer walk found, and what was done</summary><div class="in">
      ${walkHtml}</div></details>
  </div>
</section>

<section class="pad alt" id="full">
  <div class="wrap">
    <p class="kline reveal">Every detail is still here</p>
    <h2 class="claim reveal">Every part of the old page, in full. <b>Press a title to open it.</b></h2>
${folds}
  </div>
</section>

<footer>
  <div class="wrap frow">
    <div><div class="brand">FallForge Mint</div><div class="fnote">Built by Kar · MIT licence (holder Simon Gant) · supplied by <a href="https://www.ai-nativesolutions.com">AI Native Solutions</a><br>${CREDIT}</div></div>
    <div class="taglist"><span>›</span> Own the model. Do not rent it.<br><span>›</span> A scorecard that can say it lost.</div>
  </div>
</footer>
</main>
${moduleScript}
<!-- the data the page reads, inlined by make-page.mjs from the repo's own files (the gate fails if they drift) -->
${dataBlocks.join('\n')}
<script>
// after the page's words and its script: the house kit. It draws; it is not text to read.
${inline('CRYSTAL', 'vendor/house/crystal.js')}

${inline('HOUSE', 'vendor/house/house.js')}

(() => {
  const $ = (id) => document.getElementById(id);
  const get = (id) => { try { return JSON.parse($(id).textContent); } catch { return null; } };
  const facts = get('data-facts'), rb = get('data-receipt-base'), rq = get('data-receipt-qwen');
  const faces = [], labels = [];
  for (const o of (facts && facts.organs) || []) { faces.push(o.survived === 0); labels.push(o.file + ' · ' + o.killed + ' of ' + o.mutants + ' breaks caught'); }
  for (const r of [rb, rq]) if (r) { faces.push(r.verdict === 'BEATS'); labels.push(r.candidate.model + ' ' + r.candidate.passed + ' of ' + r.probes + ' · ' + r.baseline.model + ' ' + r.baseline.passed + ' · ' + r.verdict); }
  const organs = (facts && facts.organs) || [], fmt = (n) => Number(n).toLocaleString('en-GB');
  const val = (k) => { const [f, key] = [k.slice(0, k.lastIndexOf('.')), k.slice(k.lastIndexOf('.') + 1)]; return f === 'all' ? organs.reduce((a, o) => a + o[key], 0) : (organs.find((o) => o.file === f) || {})[key]; };
  document.querySelectorAll('[data-gate]').forEach((e) => { const v = val(e.getAttribute('data-gate')); if (typeof v === 'number') e.textContent = fmt(v); });
  const crystal = CRYSTAL.mount($('crystal'), { energy: 0.9 });
  if (crystal && faces.length) {
    crystal.setFaces(Array.from({ length: CRYSTAL.FACES }, (_, i) => (faces[i % faces.length] ? 1 : 3)));
    crystal.onHover((i) => { $('facet').textContent = labels[i % labels.length]; });
    HOUSE.bindScroll(crystal, 0.9);
  }
  const openTo = (id) => { const t = document.getElementById(id); if (!t) return false; for (let e = t; e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; t.scrollIntoView({ block: 'start' }); return true; };
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return; const id = decodeURIComponent(a.getAttribute('href').slice(1)); if (id && openTo(id)) { e.preventDefault(); history.replaceState(null, '', '#' + id); } });
  if (location.hash) openTo(decodeURIComponent(location.hash.slice(1)));
  const after = $('mint-after');
  for (const out of [$('liveWrap'), $('mintOut')]) if (after && out) new MutationObserver(() => { if (!out.classList.contains('hidden')) after.open = true; }).observe(out, { attributes: true, attributeFilter: ['class'] });
  HOUSE.reveal(document);
  HOUSE.light(document);
})();
</script>
</body>
</html>
`;

// make-page.mjs refills the kernel code and the data blocks in place, so --check compares with those regions blanked
export const blank = (h) => h.replace(/(\/\/ ⟦(\w+)-BEGIN⟧[^\n]*\n)[\s\S]*?(\/\/ ⟦\2-END⟧)/g, '$1$3').replace(/(<script type="application\/json" id="data-[a-z-]+">)[\s\S]*?(<\/script>)/g, '$1$2');
export function build() { return page; }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(ROOT, 'index.html');
  if (process.argv.includes('--check')) {
    if (blank(read('index.html')) !== blank(page)) { console.error('index.html is not what tools/build-house.mjs builds; run node tools/build-house.mjs, then node make-page.mjs'); process.exit(1); }
    console.log('index.html is what tools/build-house.mjs builds');
  } else { writeFileSync(out, page); console.log(`wrote index.html · ${receipts.length} receipts · ${ROWS.length} parts rows · ${parts.length - 1} old parts folded · run node make-page.mjs next`); }
}
