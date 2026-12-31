// Generate Sound Effect: drag along the timeline where a sound is wanted and
// describe it. Every sound made is kept, so any can be used again for nothing.

import { ed, asOne, changed, checkpoint, select, selectedClips } from '/js/editor.js';
import { endOf, findClip, newClip, nextId, placeClip } from '/js/model.js';
import { secs, snapFrame, ticks } from '/js/time.js';
import { importFiles } from '/js/media.js';
import { freeTrack } from '/js/apply.js';
import { chooseTool } from '/js/toolbar.js';
import { el } from '/js/controls.js';
import { tell } from '/js/dialog.js';
import { button, credits, priced, ready, report, sheet, spend, spendAll } from '../elevenlabs/index.js';

const LEAST = 0.5, MOST = 30, clamp = (s) => Math.max(LEAST, Math.min(MOST, s)), sfx = (c) => c?.ext.sfx || null;

export async function put(made, about, { at, length, track = null, clip = null }) {
  let out = null;
  await asOne('Generate Sound Effect', async () => {
    const [m] = await importFiles([made]); if (!m) return; const p = ed.project, long = Math.max(1, Math.min(length, m.length)); checkpoint('Generate Sound Effect');
    if (clip) { const c = findClip(p, clip)?.clip; if (!c) return; Object.assign(c, { media: m.id, in: 0, speed: 1, length: Math.min(c.length, m.length), name: about.text.slice(0, 60) }); c.ext.sfx = about; out = c; } else {
      const c = newClip({ id: nextId(p, 'c'), kind: 'audio', name: about.text.slice(0, 60), media: m.id, at, length: long, ext: { sfx: about } }), want = p.tracks.find((t) => t.id === track && t.kind === 'sound' && !t.locked && !t.clips.some((x) => x.at < endOf(c) && endOf(x) > c.at));
      placeClip(p, want || freeTrack(p, 'sound', c.at, c.length), c); out = c;
    }
    select([out.id]); changed('doc');
  }); return out;
}

// where: { at, length, track } for a new one, or { clip } to change one there is.
export async function open(where) {
  if (!(await ready())) return null; const api = window.bridge.eleven, clip = where.clip && findClip(ed.project, where.clip)?.clip, was = sfx(clip) || {}, play = new Audio(); let all = await api.made('sound'), chosen = null, busy = false, mine = new Set();
  if (clip) { where = { ...where, at: clip.at, length: clip.length }; const path = ed.project.media.find((m) => m.id === clip.media)?.path; chosen = all.find((m) => m.file === path) || null; }
  const r = await sheet('eleven', 'Generate Sound Effect', (dlg, close) => {
    const text = el('textarea'), row = (label, title, o) => { const l = el('label', '', label), w = el('div', 'el-num'), a = el('input'), b = el('input'); a.type = 'range'; b.type = 'number'; for (const x of [a, b]) { Object.assign(x, o); x.title = title; } a.addEventListener('input', () => { b.value = a.value; price(); }); b.addEventListener('change', () => { a.value = b.value; b.value = a.value; price(); }); w.append(a, b); l.append(w); dlg.append(l); return a; };
    text.rows = 3; text.maxLength = 1000; text.placeholder = 'Describe the sound'; text.setAttribute('aria-label', 'Describe the sound'); text.value = was.text || ''; dlg.append(text);
    const len = row('Length', 'In seconds', { min: LEAST, max: MOST, step: 0.1, value: Math.round(clamp(secs(where.length)) * 10) / 10 }), inf = row('Influence', 'Higher keeps closer to the words, lower is freer', { min: 0, max: 100, step: 5, value: Math.round((was.influence ?? 0.3) * 100) });
    const l = el('label', '', 'Seamless Loop'), loop = el('input'); loop.type = 'checkbox'; loop.checked = !!was.loop; loop.style.justifySelf = 'start'; loop.title = 'Its end runs into its start'; l.append(loop); dlg.append(l);
    const say = el('p', 'note'), takes = el('div', 'takes'), buttons = el('div', 'buttons'); say.setAttribute('role', 'status'); let asked = 0;
    const go = button('Generate', make), use = button(clip ? 'Replace' : 'Add to Timeline', () => close(chosen), 'default'), price = async () => { const n = ++asked, t = await priced([...mine].length ? 'Generate Another' : 'Generate', 'sound', Number(len.value)); if (n === asked && !busy) go.textContent = t; };
    // Those that fit the words so far, the newest first, and what was made just now.
    const list = () => { const w = text.value.trim().toLowerCase(); return all.filter((m) => mine.has(m.file) || m === chosen || !w || m.text.toLowerCase().includes(w)).slice(0, 12); };
    const draw = () => {
      takes.replaceChildren(...list().map((m) => { const t = el('div', `take${m === chosen ? ' on' : ''}`), b = button('▶', (e) => { e.stopPropagation(); if (!play.paused && play.dataset.file === m.file) { play.pause(); return; } hear(m); }); b.title = 'Play'; t.append(b, el('span', '', m.text), el('small', '', `${m.seconds.toFixed(1)} s`)); t.title = m.text; t.addEventListener('click', () => { chosen = m; draw(); }); t.addEventListener('dblclick', () => { if (!busy) close(m); }); return t; }));
      use.disabled = !chosen || busy; go.disabled = busy || !text.value.trim();
    };
    const hear = (m) => { play.src = m.media.url; play.dataset.file = m.file; play.play().catch(() => {}); };
    async function make() {
      const words = text.value.trim(); if (!words || busy) return; busy = true; go.textContent = 'Generating…'; say.textContent = ''; draw();
      let got; try { got = await spend({ kind: 'sound', seconds: Number(len.value), text: words, influence: Number(inf.value) / 100, loop: loop.checked, again: [...mine].length > 0 }); } catch (err) { got = { error: err.message }; }
      busy = false; if (got.made) { all = await api.made('sound'); chosen = all.find((m) => m.file === got.made.path) || chosen; if (chosen) { mine.add(chosen.file); hear(chosen); } say.textContent = [got.credits ? `${credits(got.credits)} spent.` : 'Made before, so nothing was spent.', ...(got.near || [])].join(' '); } else say.textContent = got.error || '';
      draw(); price();
    }
    text.addEventListener('input', draw); text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); make(); } });
    buttons.append(go, button('Cancel', () => { if (!busy) close(); }), use); dlg.append(takes, say, buttons); draw(); price(); requestAnimationFrame(() => text.focus());
  }, { held: () => busy });
  play.pause(); if (!r) return null; return put(r.media, { text: r.text, ...(was.influence !== undefined && { influence: was.influence }) }, where);
}

export function activate(api) {
  let band = null; const stretch = () => { if (ed.range) return { at: ed.range[0], length: Math.min(ticks(MOST), ed.range[1] - ed.range[0]) }; return { at: snapFrame(ed.t, ed.project.rate), length: ticks(5) }; }, one = () => { const l = selectedClips(); return l.length === 1 && sfx(l[0]) ? l[0] : null; };
  const show = (w) => open(w).catch((err) => { console.error(err); tell('The sound effect wasn’t added', [err.message]); });
  api.tools.add({
    id: 'sound-effect', name: 'Sound Effect', shortcut: '', description: 'Drag along the timeline where a sound is wanted, then describe it.', order: 90, icon: '<path d="M3 10v4h3.5l4.5 4V6l-4.5 4z"/><path d="M17 5l1.2 3.3L21.5 9.5l-3.3 1.2L17 14l-1.2-3.3-3.3-1.2 3.3-1.2z"/><path d="M15 17.5h5"/>',
    timeline: {
      down(e) {
        if (e.track?.locked) return null; const from = e.snapped(Math.max(0, e.t)).t; band = { a: from, b: from, track: e.track };
        return { move(n) { const to = e.snapped(Math.max(0, n.t)).t, far = ticks(MOST), t = Math.max(from - far, Math.min(from + far, to)); band = { ...band, a: Math.min(from, t), b: Math.max(from, t) }; }, up() { const b = band; band = null; if (!b || b.b - b.a < ticks(0.1)) return; chooseTool('selection'); show({ at: b.a, length: b.b - b.a, track: b.track?.kind === 'sound' ? b.track.id : null }); } };
      },
      hover: () => 'crosshair', leave() { band = null; },
      draw(g, v) { if (!band) return; const r = v.rows.find((x) => x.track === band.track), x = v.xOf(band.a), w = v.xOf(band.b) - x, y = r ? r.y : v.RULER, h = r ? r.h - 1 : v.H - v.RULER; g.fillStyle = v.css.accent; g.globalAlpha = 0.35; g.fillRect(x, y, w, h); g.globalAlpha = 1; g.strokeStyle = v.css.accent; g.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), h - 1); if (w > 36) { g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(`${secs(band.b - band.a).toFixed(1)} s`, x + 6, y + Math.min(h, 24) / 2 + 4); } },
    },
    stage: { down() {} },
  });
  api.commands.add('sound.generate', () => { const c = one(); return show(c ? { clip: c.id } : stretch()); }, { label: '&Generate Sound Effect…', menu: 'Clip' });
  api.menus.add({ path: 'E&xtensions/&ElevenLabs', label: '&Generate Sound Effect…', command: 'sound.generate' });
  api.timeline.layer({ id: 'made', name: 'Generated Sounds', items: () => [], clipMenuEnd: (c) => (sfx(c) ? [['Change Sound Effect…', () => show({ clip: c.id })]] : []) });
  api.agent.tool({
    name: 'generate_sound', kind: 'edit', description: 'Makes sound effects from descriptions and puts them on sound tracks (ElevenLabs). It SPENDS THE USER\'S CREDITS, about 40 a second: only when they asked for sounds, once for each they asked for, no longer than needed. Work out every sound you will need first and give them ALL in one call: the user is asked about the whole list at once, and separate calls interrupt them each time. The same description and length again costs nothing; never set again: true (another version, paid for) unless they ask. For sounds, not speech: there is no text to speech.',
    input_schema: { type: 'object', properties: { sounds: { type: 'array', minItems: 1, maxItems: 60, items: { type: 'object', properties: { text: { type: 'string', description: 'the sound, described' }, at: { type: 'string', description: 'where it starts: h:m:s:f, or seconds as 1.5s' }, seconds: { type: 'number', description: '0.5 to 30' }, influence: { type: 'number', description: '0 to 1; 0.3' }, loop: { type: 'boolean' }, again: { type: 'boolean' } }, required: ['text', 'at', 'seconds'] } } }, required: ['sounds'] },
    async run(a) {
      const { readTime } = await import('/js/time.js'), list = Array.isArray(a.sounds) ? a.sounds : [a]; if (!list.length || list.length > 60) throw new Error('sounds is a list of 1 to 60.');
      const at = list.map((s, i) => { const t = readTime(String(s?.at), ed.project.rate), n = list.length > 1 ? `Sound ${i + 1}: ` : ''; if (!String(s?.text || '').trim()) throw new Error(`${n}text is missing.`); if (!Number.isFinite(t)) throw new Error(`${n}at isn’t a time.`); if (!(s.seconds >= LEAST && s.seconds <= MOST)) throw new Error(`${n}seconds is 0.5 to 30.`); return t; });
      const specs = list.map((s) => ({ kind: 'sound', seconds: s.seconds, text: String(s.text), influence: s.influence, loop: s.loop === true, again: s.again === true }));
      const all = await spendAll(specs, async (i, t) => {
        const s = list[i], r = await spend(specs[i], null, t); if (!r.made) return r;
        const clip = await put(r.made, { text: String(s.text).slice(0, 1000), influence: s.influence ?? 0.3, loop: s.loop === true }, { at: snapFrame(at[i], ed.project.rate), length: ticks(s.seconds) });
        return clip ? { ...r, clip } : { error: 'It was made and kept, but couldn’t be put on the timeline.' };
      });
      return report(all, (r, i) => `Added ${r.clip.id}: ${String(list[i].text).slice(0, 60)}.`);
    },
  });
}
