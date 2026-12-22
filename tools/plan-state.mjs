#!/usr/bin/env node
/**
 * Blue Fit plans page data (copied from the REACTIV plans page, Leo, 21 Dec 2026). One file per plan in
 * tools/plans/<name>.json; every call rewrites the data block inside tools/plans.html (open it with the "plans"
 * entry of .claude/launch.json, http://localhost:8768/plans.html; it re-reads itself every 2 seconds).
 *
 * A plan is a draft until it is reviewed and Leo approves it (`lock`). After that a step's title and "what" never
 * change and no step is added unless the call carries Leo's words (--his-yes "<his words>"). Progress is free.
 *
 *   node tools/plan-state.mjs new <name> "<title>" "<his words>" "<where it came from>"
 *   node tools/plan-state.mjs step <name> <n> "<title>" ["<what it must do>"]   adds or renames a step
 *   node tools/plan-state.mjs status <name> <n> next|ongoing|done|replaced|dropped|waiting ["<note>"]
 *       ongoing and done need an approved plan; done needs proof; replaced and dropped need a note
 *   node tools/plan-state.mjs set <name> <n> what|proof|pr|note "<text>"
 *   node tools/plan-state.mjs add <name> <n> files|features|tests|docs "<item>" ...
 *   node tools/plan-state.mjs lock <name> "<his words approving it>"
 *   node tools/plan-state.mjs build
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const PLANS = join(DIR, 'plans');
const PAGE = join(DIR, 'plans.html');
const STATUSES = ['next', 'ongoing', 'done', 'replaced', 'dropped', 'waiting'];
const LISTS = ['files', 'features', 'tests', 'docs'];
const now = () => new Date().toISOString();
const file = (name) => join(PLANS, `${name}.json`);
const load = (name) => JSON.parse(readFileSync(file(name), 'utf8'));
const save = (p) => writeFileSync(file(p.name), JSON.stringify(p, null, 2) + '\n');
const stepOf = (p, n) => { const s = p.steps.find((x) => x.n === Number(n)); if (!s) throw new Error(`${p.name} has no step ${n}`); return s; };

/** A locked plan's title/what change only with Leo's words, kept on the step. */
function guard(p, s, field, hisYes) {
  if (!p.locked) return;
  if (!hisYes) throw new Error(`${p.name} is approved: changing ${field} needs --his-yes "<his words>"`);
  if (s) (s.changes ||= []).push({ at: now(), field, hisYes });
}

export function build() {
  const plans = readdirSync(PLANS).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(PLANS, f), 'utf8')))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  const html = readFileSync(PAGE, 'utf8');
  const data = JSON.stringify(plans).replace(/</g, '\\u003c');
  writeFileSync(PAGE, html.replace(/(<script id="plans-data" type="application\/json">)[\s\S]*?(<\/script>)/, `$1${data}$2`));
}

function main(argv) {
  const yesAt = argv.indexOf('--his-yes');
  const hisYes = yesAt >= 0 ? argv.splice(yesAt, 2)[1] : null;
  const [cmd, name, ...rest] = argv;
  if (cmd === 'build') return build();
  if (cmd === 'new') {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`name must be kebab-case: ${name}`);
    const [title, words, source] = rest;
    save({ name, title, hisWords: words ?? '', source: source ?? '', started: now(), steps: [] });
  } else {
    const p = load(name);
    const [n, a, b] = rest;
    if (cmd === 'step') {
      const s = p.steps.find((x) => x.n === Number(n));
      if (s) { if (s.title !== a) guard(p, s, 'title', hisYes); s.title = a; if (b !== undefined) { guard(p, s, 'what', hisYes); s.what = b; } }
      else { guard(p, null, 'new step', hisYes); p.steps.push({ n: Number(n), title: a, status: 'next', note: '', what: b ?? '', proof: '', pr: '', files: [], features: [], tests: [], docs: [], changes: [], at: now() }); p.steps.sort((x, y) => x.n - y.n); }
    } else if (cmd === 'status') {
      const s = stepOf(p, n);
      if (!STATUSES.includes(a)) throw new Error(`status must be one of ${STATUSES.join(', ')}`);
      if ((a === 'ongoing' || a === 'done') && !p.locked) throw new Error(`${name} is not approved yet (lock it first)`);
      if (a === 'done' && !s.proof) throw new Error(`step ${n} needs proof before done (set ${name} ${n} proof "...")`);
      if ((a === 'replaced' || a === 'dropped') && !b) throw new Error(`${a} needs a note saying why`);
      s.status = a; if (b) s.note = b; s.at = now();
    } else if (cmd === 'set') {
      const s = stepOf(p, n);
      if (!['what', 'proof', 'pr', 'note'].includes(a)) throw new Error('set takes what, proof, pr or note');
      if (a === 'what') guard(p, s, 'what', hisYes);
      s[a] = b; s.at = now();
    } else if (cmd === 'add') {
      const s = stepOf(p, n);
      if (!LISTS.includes(a)) throw new Error(`add takes ${LISTS.join(', ')}`);
      for (const x of rest.slice(2)) if (!s[a].includes(x)) s[a].push(x);
      s.at = now();
    } else if (cmd === 'lock') {
      if (!n) throw new Error('lock needs his words approving the plan');
      Object.assign(p, { locked: true, lockedAt: now(), approvedBy: n });
    } else throw new Error(`unknown command: ${cmd}`);
    save(p);
  }
  build();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
