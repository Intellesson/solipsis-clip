// Captions: what is said on the timeline, as text clips timed to the words.
// Each is ordinary text; which word is being said is the keyed setting `say`,
// and the look (data.cap…) is drawn through the letters of tool-text.

import { ed, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { addTrack, endOf, everyClip, findClip, hasSound, newClip, nextId, valueAt } from '/js/model.js';
import { TICKS, frameTicks, secs, snapFrame, ticks } from '/js/time.js';
import { scripted } from '/js/fitted-words.js';
import { heard, readyToListen, wordsIn } from '/js/hearing.js';
import { control, el } from '/js/controls.js';
import { working } from '/js/loading.js';
import { ask, notify } from '/js/dialog.js';
import { measure } from '/ext/tool-text/index.js';
import { phrases, said, sayingAt } from './words.js';

const L = { look: 'word', hi: '#ffd21e', pop: 6 };
export const LOOKS = [['plain', 'Plain'], ['word', 'Word Colour'], ['fill', 'Karaoke'], ['box', 'Boxed Word'], ['appear', 'Words Appear'], ['one', 'One Word at a Time']];
// chars and lines are for a wide picture; a tall one has fewer to a line.
export const STYLES = {
  subtitles: ['Subtitles', { chars: 42, lines: 2, size: 1 / 20, y: 0.38, weight: '600', cap: 'plain', stroke: 1 / 270 }],
  words: ['Word Colour', { chars: 24, lines: 2, size: 1 / 12, y: 0.24, weight: '900', cap: 'word', stroke: 1 / 110 }],
  karaoke: ['Karaoke', { chars: 32, lines: 2, size: 1 / 14, y: 0.3, weight: '700', cap: 'fill', stroke: 1 / 150 }],
  boxed: ['Boxed Word', { chars: 26, lines: 2, size: 1 / 13, y: 0.26, weight: '700', cap: 'box', stroke: 0, hi: '#e0332c' }],
  appear: ['Words Appear', { chars: 24, lines: 2, size: 1 / 11, y: 0, weight: '900', cap: 'appear', stroke: 1 / 130 }],
  one: ['One Word at a Time', { chars: 14, lines: 1, size: 1 / 6, y: 0, weight: '900', cap: 'one', stroke: 1 / 90 }],
};
const isCap = (c) => c.kind === 'text' && !!c.data.say, mine = () => selectedClips().filter(isCap);

// ---------- hearing the words ----------
// [[word, from, to]] in the timeline's seconds. clips: only what they say.
export async function transcribe(clips = null) {
  if (!(await readyToListen())) return null;
  const p = ed.project, talk = (clips || p.tracks.flatMap((t) => (t.muted ? [] : t.clips))).filter((c) => hasSound(p, c)); if (!talk.length) { notify('There is no sound there to listen to.'); return null; }
  const a = Math.min(...talk.map((c) => c.at)), b = Math.max(...talk.map(endOf));
  const got = await working('Listening', async (job) => {
    const s = await heard(a, b, { clips: clips && talk, job: { cancelled: job.cancelled, progress: (v) => job.progress(v * 0.2, 'Listening') } }); if (!s) return null;
    return wordsIn(s, job, 0.2);
  });
  if (got?.error) notify(got.error);
  return got?.words?.map(([w, x, y]) => [w, x + secs(a), y + secs(a)]) || null;
}
// ---------- on the timeline ----------
export function place(words, style = 'words', more = {}) {
  const p = ed.project, [W, H] = p.size, s = { ...STYLES[style][1], ...more }, tall = H > W, chars = more.chars || (tall ? Math.max(8, Math.round(s.chars * 0.62)) : s.chars), unit = Math.min(W, H);
  const list = phrases(words, { chars, lines: s.lines, ...(s.cap === 'one' && { most: 3 }) }); if (!list.length) return [];
  checkpoint('Captions');
  if (more.replace) for (const t of p.tracks) t.clips = t.locked ? t.clips : t.clips.filter((c) => !isCap(c));
  const track = addTrack(p, 'picture'); track.name = 'Captions'; const f = Math.round(frameTicks(p.rate)), made = [];
  const data = { size: Math.round(unit * s.size * (tall && s.lines > 1 ? 1.05 : 1)), weight: s.weight, stroke: '#000000', strokeWidth: Math.round(unit * s.stroke), leading: 115, capLook: s.cap, capHi: s.hi || L.hi, ...(s.font && { font: s.font }), ...(s.color && { color: s.color }) };
  let end = 0;
  for (const q of list) {
    const at = Math.max(end, snapFrame(ticks(q.from), p.rate)), stop = Math.max(at + f, snapFrame(ticks(q.to), p.rate)); end = stop;
    const text = more.capitals ? q.text.toUpperCase() : q.text;
    const c = newClip({ id: nextId(p, 'c'), kind: 'text', name: text.replace(/\n/g, ' ').slice(0, 60), at, length: stop - at, y: Math.round(H * s.y), data: { ...data, text, say: said(q.words, secs(at), ticks), sayOf: q.words.length }, ext: { subtitle: true } });
    track.clips.push(c); made.push(c);
  }
  // One size for all of them, that the widest fits at.
  const wide = s.cap === 'one' ? 0 : Math.max(...made.map((c) => measure({ ...c.data }, 0).w)); if (wide > W * 0.92) for (const c of made) c.data.size = Math.floor((c.data.size * W * 0.92) / wide);
  select([made[0].id]); changed('doc');
  return made;
}
async function make() {
  const talk = selectedClips().filter((c) => hasSound(ed.project, c)), had = ed.project.tracks.some((t) => t.clips.some(isCap));
  const o = await ask('Captions from Speech', [
    { key: 'from', label: 'Listen To', options: [...(talk.length ? [['selected', talk.length > 1 ? `${talk.length} Selected Clips` : 'Selected Clip']] : []), ['all', 'Everything']], value: talk.length ? 'selected' : 'all' },
    { key: 'style', label: 'Style', options: Object.entries(STYLES).map(([k, [n]]) => [k, n]), value: 'words' },
    { key: 'script', label: 'Script, if There Is One', text: true, value: '' }, { key: 'capitals', label: 'Capitals', check: true, value: false }, ...(had ? [{ key: 'replace', label: 'Replace the captions there are', check: true, value: true }] : []),
  ], ['Make Captions']);
  if (!o || o.button === 'Cancel') return null;
  const words = await transcribe(o.from === 'selected' ? talk : null); if (!words) return null;
  if (!words.length) { notify('No speech was heard.'); return null; }
  const known = o.script?.trim() ? scripted(o.script, words) : words; if (!known) { notify('That isn’t what is said there.'); return null; }
  return place(known, o.style, { capitals: o.capitals, replace: o.replace });
}

// ---------- how they are drawn ----------
const back = (u) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
function boxes(cells, m) {
  const out = []; for (const c of cells) { const g = out[c.word]; if (g) { g.r = Math.max(g.r, c.x + c.w); g.n++; } else out[c.word] = { l: c.x, r: c.x + c.w, y: c.y, n: 1, first: c.letter }; }
  for (const g of out) { g.cx = (g.l + g.r) / 2; g.cy = g.y - m.up * 0.36; }
  return out;
}
function now(clip, t, count) { const s = sayingAt(clip.data.say, t); if (!s) return null; const of = clip.data.sayOf || count; return { ...s, n: of === count ? s.n : Math.ceil((s.n * count) / of) }; }
const LETTERS = {
  spread: (clip, t) => (isCap(clip) && clip.data.capLook !== 'plain' ? valueAt(clip.data.size, t) * 0.8 : 0),
  state(clip, t, cells, m) {
    const d = clip.data, look = d.capLook || 'plain'; if (!d.say || look === 'plain' || !cells.length) return null;
    const g = boxes(cells, m), s = now(clip, t, g.length); if (!s) return null;
    const hi = valueAt(d.capHi ?? L.hi, t), pop = (d.capPop ?? L.pop) / 100, grow = 1 + pop * back(Math.min(1, (s.since || 0) / 0.14));
    return cells.map((c) => {
      const w = g[c.word], i = c.word + 1, on = s.on && i === s.n, at = { cx: w.cx, cy: w.cy };
      if (look === 'word') return on ? { ...at, color: hi, scale: grow } : null;
      if (look === 'box') return on ? { ...at, color: valueAt(d.capOver ?? '#ffffff', t), scale: grow } : null;
      if (look === 'fill') return i < s.n || (i === s.n && (!s.on || (c.letter - w.first + 0.5) / w.n <= s.u)) ? { color: hi } : null;
      if (look === 'appear') return i > s.n ? { alpha: 0 } : i === s.n ? { ...at, alpha: Math.min(1, (s.on ? s.since : 1) / 0.06), scale: s.on ? 0.6 + 0.4 * back(Math.min(1, s.since / 0.18)) : 1, color: hi } : null;
      if (i !== s.n) return { alpha: 0 };
      return { ...at, x: m.w / 2 - w.cx, y: m.h / 2 - w.cy, scale: s.on ? 0.75 + 0.25 * back(Math.min(1, s.since / 0.14)) + pop * 0.5 * s.u : 1 + pop * 0.5, color: hi };
    });
  },
  under(ctx, clip, t, cells, m) {
    const d = clip.data; if (d.capLook !== 'box' || !cells.length || !d.say) return;
    const g = boxes(cells, m), s = now(clip, t, g.length), w = s?.on && g[s.n - 1]; if (!w) return;
    const size = m.v('size'), pad = size * 0.16, k = back(Math.min(1, s.since / 0.14)), W = w.r - w.l + pad * 2, H = size * 1.12;
    ctx.save(); ctx.translate(w.cx, w.cy); ctx.scale(0.8 + 0.2 * k + (d.capPop ?? L.pop) / 100, 0.8 + 0.2 * k); ctx.fillStyle = valueAt(d.capHi ?? L.hi, t); ctx.beginPath(); ctx.roundRect(-W / 2, -H / 2, W, H, size * 0.16); ctx.fill(); ctx.restore();
  },
};
const SHARED = ['font', 'size', 'weight', 'italic', 'color', 'stroke', 'strokeWidth', 'align', 'leading', 'tracking', 'box', 'boxColor', 'boxOpacity', 'boxPad', 'capLook', 'capHi', 'capOver', 'capPop'];

export function activate(api) {
  api.clips.letters('captions', LETTERS);
  api.commands.add('captions.make', make, { label: '&Captions from Speech…', menu: 'Clip', separator: true });
  api.menus.add({ path: 'E&xtensions/&Captions', label: '&From Speech…', command: 'captions.make' });
  const others = () => { const from = mine()[0], track = from && findClip(ed.project, from.id)?.track; return track ? track.clips.filter(isCap) : []; };
  api.commands.add('captions.all', () => { select(others().map((c) => c.id)); }, { label: 'Select &All Captions', enabled: () => mine().length > 0 });
  api.commands.add('captions.match', () => { const a = mine()[0]; if (!a) return; checkpoint('Match Captions'); for (const c of others()) { if (c === a) continue; for (const k of SHARED) if (a.data[k] === undefined) delete c.data[k]; else c.data[k] = structuredClone(a.data[k]); for (const k of ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity']) c[k] = structuredClone(a[k]); c.effects = structuredClone(a.effects).map((e) => ({ ...e, id: nextId(ed.project, 'e') })); } changed('doc'); }, { label: '&Make All Look Like This', enabled: () => mine().length > 0 });
  for (const [label, command] of [['Select &All', 'captions.all'], ['&Make All Look Like This', 'captions.match']]) api.menus.add({ path: 'E&xtensions/&Captions', label, command });
  let rows = [];
  api.properties.add({
    id: 'captions', title: 'Captions', order: 9, when: (clips) => clips.length > 0 && clips.every(isCap),
    mount(b) {
      const bar = el('div', 'cap-bar'); for (const [label, id, tip] of [['Make All Match', 'captions.match', 'Gives every caption on this track this one’s font, colours, place and effects'], ['Select All', 'captions.all', '']]) { const x = el('button', 'small', label); x.type = 'button'; x.title = tip; x.addEventListener('click', () => api.commands.run?.(id) ?? import('/js/commands.js').then((m) => m.run(id))); bar.append(x); }
      bar.style.cssText = 'display:flex;gap:calc(6rem / 12);padding:calc(4rem / 12) 0'; b.append(bar);
      const add = (key, o, when) => { const r = control({ moves: false, ...o, holders: () => mine().map((c) => [c.data, key, o.moves ? c : undefined]) }); rows.push({ r, when }); b.append(r.el); }; rows = [];
      add('capLook', { label: 'Words', type: 'choice', options: LOOKS, value: 'plain' }); const live = (d) => (d.capLook || 'plain') !== 'plain';
      add('capHi', { label: 'Colour of the Word Said', type: 'color', value: L.hi }, live); add('capOver', { label: 'Letters in the Box', type: 'color', value: '#ffffff' }, (d) => d.capLook === 'box'); add('capPop', { label: 'Grows By', unit: '%', min: 0, max: 100, value: L.pop }, (d) => ['word', 'box', 'one'].includes(d.capLook));
    },
    render(clips) { for (const { r, when } of rows) { r.el.hidden = !!when && !when(clips[0].data); r.render(); } },
  });
  api.agent.tool({
    name: 'captions', kind: 'edit',
    description: `What is said on the timeline, in English, recognised on this computer. action "transcript" gives every word with the time it starts (seconds), for finding what is said where: to cut on words, or to time pictures to them; it changes nothing. "add" makes captions timed to the words. clips: only what these say (all that plays if left out). style: ${Object.entries(STYLES).map(([k, [n]]) => `${k} (${n})`).join(', ')}. chars: letters to a line. y: how far below the middle, as a part of the height (-0.5 to 0.5). size: letters' height as a part of the frame's shorter side. script: what is said, word for word, when it is known: the captions then have its spelling and punctuation. Otherwise mistakes are put right by editing a caption's text; its times are kept.`,
    input_schema: { type: 'object', properties: { action: { type: 'string', enum: ['transcript', 'add'] }, clips: { type: 'array', items: { type: 'string' } }, style: { type: 'string', enum: Object.keys(STYLES) }, chars: { type: 'number' }, lines: { type: 'number' }, y: { type: 'number' }, size: { type: 'number' }, font: { type: 'string' }, colour: { type: 'string' }, highlight: { type: 'string' }, capitals: { type: 'boolean' }, replace: { type: 'boolean' }, script: { type: 'string' } }, required: ['action'] },
    async run(i) {
      const clips = i.clips?.map((id) => { const c = findClip(ed.project, id)?.clip; if (!c) throw new Error(`There is no clip ${id}.`); return c; }), words = await transcribe(clips); if (!words) throw new Error('The speech could not be recognised.');
      if (Math.abs(i.y || 0) > 0.55 || i.size > 0.6) throw new Error('y and size are parts of the frame, such as y 0.35 and size 0.06.');
      if (i.action === 'transcript') return words.map(([w, a]) => `${a.toFixed(2)} ${w}`).join('\n') || 'No speech was heard.';
      const known = i.script ? scripted(i.script, words) : words; if (!known) throw new Error('The script is not what is said there.');
      const made = place(known, i.style || 'words', Object.fromEntries(Object.entries({ chars: i.chars, lines: i.lines, y: i.y, size: i.size, font: i.font, color: i.colour, hi: i.highlight, capitals: i.capitals, replace: i.replace }).filter(([, v]) => v !== undefined)));
      return made.map((c) => `${c.id} ${secs(c.at).toFixed(2)}–${secs(endOf(c)).toFixed(2)} ${c.data.text.replace(/\n/g, ' / ')}`).join('\n') || 'No speech was heard.';
    },
  });
}
