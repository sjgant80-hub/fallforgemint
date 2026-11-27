// make-claims.mjs — FallForge Mint's six sealed claims (CLAIMS.md, G1-G6), each verdict COMPUTED with the repo's
// own gated kernel functions (gateFromFacts, verifyGate, gateMeasured, verifyScorecardReceipt, graderForm,
// graderFromPage, sha256) on its committed record: facts.json, the grader inlined in index.html, the rail's
// committed bundles under rerun/proof/, and witness.baseline.json. Writes claims.json; `--check` fails if
// claims.json is not what the record forces.
//
// REGISTRATION: PRE-REGISTERED. The bars were sealed in CLAIMS.md at 3f7c2a1 (2026-11-10 02:43), before the
// commit that implemented the gate block, 06f125c (03:09). Only the evidence-reading below is new (2026-11-27).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as KERNEL from '../kernel.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const lf = (s) => s.replace(/\r\n/g, '\n');
const REGISTERED = 'pre-registered (CLAIMS.md sealed at 3f7c2a1, before the implementing commit 06f125c)';

export const NAMES = {
  G1: 'The field: minted receipts carry the gate block, and older receipts still verify',
  G2: 'It adds up, or it is refused',
  G3: 'Nobody touched the grader, checked in the tab',
  G4: 'The rail confirms it',
  G5: 'The page reads the gate from facts.json, never a typed number',
  G6: 'The gate on the code: clean, nothing newly baselined',
};

export function load(root = ROOT) {
  const rd = (p) => lf(readFileSync(join(root, p), 'utf8'));
  const bundle = (n) => JSON.parse(rd('rerun/proof/' + n + '.json'));
  return { facts: JSON.parse(rd('facts.json')), page: rd('index.html'), kernelSrc: rd('kernel.mjs'), testsSrc: rd('kernel.test.mjs'),
    baseline: JSON.parse(rd('witness.baseline.json')), genuine: bundle('gate-genuine'), forged: bundle('gate-forged'), older: bundle('genuine') };
}

// the planted inconsistent gate blocks of G2's bar, each built from a genuine block by one change
export function planted(g) {
  const c = (f) => { const x = JSON.parse(JSON.stringify(g)); f(x); return x; };
  return [
    ['a kill rate that is not killed ÷ mutants', c((x) => { x.killRate = x.killRate === 1 ? 0.5 : 1; })],
    ['killed + equivalent + survived ≠ mutants', c((x) => { x.killed += 1; })],
    ['a survivor count ≠ mutants − killed', c((x) => { x.survivors = []; })],
    ['a survivor with no reason', c((x) => { if (x.survivors[0]) x.survivors[0].reason = ''; else x.survivors.push({ line: 1, mutation: 'x', snippet: 'y', reason: '' }); })],
    ['a limit line the numbers do not generate', c((x) => { x.limit = x.limit + ' (edited)'; })],
    ['a grader hash that is not 64 hex characters', c((x) => { x.graderSha256 = 'abc'; })],
    ['a tests hash that is not 64 hex characters', c((x) => { x.testsSha256 = 'z'.repeat(64); })],
    ['a count that is not a whole number', c((x) => { x.tests = 1.5; })],
    ['a negative count', c((x) => { x.equivalent = -1; })],
    ['a field the block should not carry', c((x) => { x.note = 'trust me'; })],
    ['the wrong grader named', c((x) => { x.grader = 'other.mjs'; })],
    ['the wrong mutation gate named', c((x) => { x.witness = 'witness v9'; })],
    ['a gate that made no mutants', c((x) => { x.mutants = 0; x.killed = 0; x.equivalent = 0; x.survived = 0; x.survivors = []; x.killRate = 0; })],
  ];
}

export function evaluate(R, K = KERNEL) {
  const row = (id, pass, result) => ({ id, name: NAMES[id], registered: REGISTERED, pass, result });
  const hash = (t) => { const r = K.sha256(t); return r && r.ok ? r.hash : null; };
  const out = [];
  const organ = Array.isArray(R.facts.organs) ? R.facts.organs.find((o) => o.file === 'kernel.mjs') : null;
  const herePage = hash(K.graderForm(K.graderFromPage(R.page)) ?? '');
  const mine = K.gateFromFacts(R.facts, herePage);
  const bound = mine.ok === true && mine.bound === true;

  // G1 — the page binds a valid gate block, the rail's minted receipt carries one, and an older receipt verifies
  const minted = R.genuine.receipt && R.genuine.receipt.gate;
  const olderOk = R.older.receipt && R.older.receipt.gate === undefined && K.verifyScorecardReceipt(R.older.receipt).valid === true;
  out.push(row('G1', bound && K.verifyGate(mine.gate).valid === true && !!minted && K.verifyGate(minted).valid === true && olderOk,
    `the page binds a gate block that adds up (${bound ? 'bound' : 'not bound'}); the rail's minted receipt carries one (${minted ? 'yes' : 'no'}); a receipt from before the gate verifies unchanged (${olderOk ? 'yes' : 'no'})`));

  // G2 — every planted block refused at all three layers the bar names, for the gate reason; the genuine one accepted.
  //   verifyGate (the block), verifyScorecardReceipt on a receipt RE-FINGERPRINTED around the planted block (as a
  //   careless issuer would produce it — without that, the fingerprint check refuses first, for a different reason),
  //   and scorecardReceipt (the issuer must refuse to issue one).
  if (!bound) out.push(row('G2', null, 'pending: no genuine gate block to plant faults in'));
  else {
    const P = planted(mine.gate), r0 = R.genuine.receipt;
    const refp = (rc) => { const b = { ...rc }; delete b.hash; delete b.signature; return { ...b, hash: hash(K.canon(b)) }; };
    const issue = (g) => K.scorecardReceipt({ base: r0.base, modelFingerprint: r0.modelFingerprint, taskHash: r0.taskHash, evidenceHash: r0.evidenceHash, createdAt: r0.createdAt,
      sc: { n: r0.heldOut, baseHits: r0.baseHits, mintedHits: r0.mintedHits, verdict: r0.verdict }, gate: g });
    const forGate = (why) => /gate block does not add up/.test(why || '');
    const byGate = P.filter(([, g]) => K.verifyGate(g).valid === false).length;
    const byReceipt = P.filter(([, g]) => { const v = K.verifyScorecardReceipt(refp({ ...r0, gate: g })); return v.valid === false && forGate(v.why); }).length;
    const byIssuer = P.filter(([, g]) => { const v = issue(g); return v.ok === false && forGate(v.why); }).length;
    const genuineOk = K.verifyGate(mine.gate).valid === true && K.verifyScorecardReceipt(refp({ ...r0, gate: mine.gate })).valid === true && issue(mine.gate).ok === true;
    out.push(row('G2', P.length >= 10 && byGate === P.length && byReceipt === P.length && byIssuer === P.length && genuineOk,
      `${P.length} kinds of inconsistent block planted: refused by verifyGate ${byGate}, by verifyScorecardReceipt ${byReceipt}, by the issuer scorecardReceipt ${byIssuer} — each for the gate reason; the genuine block ${genuineOk ? 'accepted at all three' : 'REFUSED somewhere'}`));
  }

  // G3 — the grader the page runs is the one the gate measured; edit one byte and no block is bound
  const pageGrader = K.graderFromPage(R.page);
  let editedBound = null;
  if (pageGrader) {
    const i = pageGrader.indexOf('return'), edited = i < 0 ? pageGrader + ' ' : pageGrader.slice(0, i) + 'Return' + pageGrader.slice(i + 6);
    const e = K.gateFromFacts(R.facts, hash(K.graderForm(edited)));
    editedBound = e.ok === true && e.bound === true;
  }
  out.push(row('G3', !!organ && herePage === organ.graderSha256 && bound && editedBound === false,
    `the page's grader hashes to ${String(herePage).slice(0, 12)}, the gate measured ${String(organ && organ.graderSha256).slice(0, 12)}; with one byte edited the block is ${editedBound ? 'still bound' : 'withheld'}`));

  // G4 — the rail's own judgement on its committed bundles: genuine CONFIRMED, consistently forged CONTRADICTED
  const lv = (b) => (bound && b.receipt && b.receipt.gate ? K.gateMeasured(b.receipt.gate, mine.gate).level : null);
  const g4 = { genuine: lv(R.genuine), forged: lv(R.forged) };
  out.push(!bound ? row('G4', null, 'pending: the rail has no gate block of its own to compare against')
    : row('G4', g4.genuine === 'CONFIRMED' && g4.forged === 'CONTRADICTED',
      `with the rail's own gateMeasured on the committed bundles: the CI-minted receipt is ${g4.genuine}; the same receipt with its numbers edited consistently is ${g4.forged} (TAMPERED) — the edit adds up by itself (verifyGate ${K.verifyGate(R.forged.receipt.gate).valid ? 'valid' : 'invalid'}), so only the rail catches it`));

  // G5 — the page carries facts.json byte for byte and types no copy of the measured counts in its markup
  const d = R.page.match(/id="data-facts">([\s\S]*?)<\/script>/);
  let carried = false; try { carried = !!d && K.canon(JSON.parse(d[1])) === K.canon(R.facts); } catch { carried = false; }
  const markup = R.page.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const typed = organ ? [`${organ.killed} of the ${organ.mutants}`, `${organ.killed}/${organ.mutants}`, `${organ.killed} of ${organ.mutants}`].filter((s) => markup.includes(s)) : ['(no organ)'];
  out.push(row('G5', carried && typed.length === 0,
    `the page's data-facts block ${carried ? 'equals' : 'does not equal'} facts.json; typed copies of the kill count in the markup: ${typed.length === 0 ? 'none' : typed.join(', ')}`));

  // G6 — the measured gate is clean, its one exemption is the baselined one with its reason, and it is current
  const base = Array.isArray(R.baseline) ? R.baseline : [];
  const surv = organ ? organ.survivors || [] : [];
  const sameExemption = base.length === surv.length && surv.every((s) => base.some((b) => b.mutation === s.mutation && lf(String(b.snippet || '')).trim() === lf(String(s.snippet || '')).trim() && String(b.reason || '').trim().length > 0));
  const current = !!organ && hash(K.graderForm(R.kernelSrc)) === organ.graderSha256 && hash(R.testsSrc) === organ.testsSha256;
  out.push(row('G6', !!organ && R.facts.witness === 'sjgant80-hub/witness v0.6' && organ.survived === 0 && organ.killed + organ.equivalent === organ.mutants && sameExemption && current,
    organ ? `witness v0.6 on kernel.mjs: ${organ.killed} of ${organ.mutants} killed, ${organ.equivalent} equivalent (${base.length} baselined, each with its reason${sameExemption ? '' : ' — MISMATCH'}), ${organ.survived} survived; the measured hashes ${current ? 'are' : 'are NOT'} today's kernel.mjs and kernel.test.mjs` : 'facts.json has no kernel.mjs organ'));

  return out;
}

export function build() {
  const claims = evaluate(load());
  return { build: 'fallforgemint', passed: claims.filter((c) => c.pass === true).length, total: claims.length,
    registered: REGISTERED,
    source: 'generated by tools/make-claims.mjs with the kernel’s own gate functions on facts.json, index.html, rerun/proof/*.json and witness.baseline.json',
    claims };
}
export const json = () => JSON.stringify(build(), null, 2) + '\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const j = json(), b = JSON.parse(j);
  if (process.argv.includes('--check')) {
    let cur = ''; try { cur = lf(readFileSync(join(ROOT, 'claims.json'), 'utf8')); } catch { /* missing */ }
    if (cur !== j) { console.error('claims.json is stale — run: node tools/make-claims.mjs'); process.exit(1); }
    console.log('claims.json is current:', b.passed + '/' + b.total);
  } else { writeFileSync(join(ROOT, 'claims.json'), j); console.log('wrote claims.json', b.passed + '/' + b.total); for (const c of b.claims) console.log(' ', c.id, c.pass === true ? 'PASS' : c.pass === false ? 'FAIL' : 'pending', '—', c.result); }
}
