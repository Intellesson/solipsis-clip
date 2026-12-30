// What paid requests cost, and the user's caps on them (app/extensions/credit-cap).
// Kept in credits.json in the user data folder, which only the main process
// writes, so neither a script in the page nor an agent gets round a cap.
// No Electron here: test/logic.mjs runs it.
const fs = require('fs'), path = require('path');

const NEAR = 0.8, KEEP = 70 * 86400000;
const CAPS = [['request', 'per request'], ['day', 'today'], ['month', 'this month']];
const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
// A cap left blank is null: none.
const cleanCaps = (v) => Object.fromEntries(CAPS.map(([k]) => [k, Number.isFinite(v?.[k]) && v[k] >= 0 ? Math.min(1e9, Math.round(v[k])) : null]));
const clean = (v) => ({ caps: cleanCaps(v?.caps), spent: (Array.isArray(v?.spent) ? v.spent : []).filter((e) => e && Number.isFinite(e.at)).map((e) => ({ at: e.at, kind: String(e.kind || ''), credits: num(e.credits), guess: num(e.guess), seconds: Number(e.seconds) || 0, real: e.real === true })) });
const began = (now) => { const d = new Date(now); return { day: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), month: new Date(d.getFullYear(), d.getMonth(), 1).getTime() }; };
const totals = (spent, now = Date.now()) => { const b = began(now), sum = (from) => spent.reduce((n, e) => n + (e.at >= from ? e.credits : 0), 0); return { day: sum(b.day), month: sum(b.month) }; };
const n = (v) => Math.round(v).toLocaleString('en-GB');

// What `cost` more would do: the caps it goes over, and those it comes near.
function judge(caps, so, cost) {
  const over = [], near = [];
  for (const [k, name] of CAPS) {
    const cap = caps[k]; if (cap === null) continue;
    const had = k === 'request' ? 0 : so[k], all = had + cost;
    const line = k === 'request' ? `This request: about ${n(cost)} of ${n(cap)} credits.` : `${name[0].toUpperCase()}${name.slice(1)}: ${n(had)} of ${n(cap)} credits spent, ${n(Math.max(0, cap - had))} left.`;
    if (all > cap) over.push(line); else if (all >= cap * NEAR) near.push(k === 'request' ? line : `${name[0].toUpperCase()}${name.slice(1)}: ${n(all)} of ${n(cap)} credits, ${n(cap - all)} left.`);
  }
  return { over, near };
}
const anyCap = (caps) => Object.values(caps).some((v) => v !== null);

function store(file) {
  const read = () => { try { return clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (err) { if (err.code !== 'ENOENT') throw new Error('What has been spent couldn’t be read, so nothing was sent.'); return clean({}); } };
  const write = (v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const part = `${file}.${process.pid}.part`; fs.writeFileSync(part, JSON.stringify(v)); fs.renameSync(part, file); };
  return {
    read, totals: () => totals(read().spent),
    setCaps(caps) { const v = read(); v.caps = cleanCaps(caps); write(v); return v.caps; },
    add(e) { const v = read(), now = Date.now(); v.spent = [...v.spent.filter((x) => now - x.at < KEEP), { at: now, ...e }]; write(clean(v)); },
    // Credits a second, by the last one of its kind whose real price is known.
    rate(kind, or) { const e = read().spent.findLast((x) => x.kind === kind && x.real && x.seconds > 0 && x.credits > 0); return e ? e.credits / e.seconds : or; },
  };
}
module.exports = { store, judge, totals, cleanCaps, anyCap, say: n };
