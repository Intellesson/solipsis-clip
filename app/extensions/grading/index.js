// Colour curves, looks and LUTs. A look is a LUT worked out here (looks.js); one
// from a file is kept whole in the effect, so the project needs nothing else.
import { changed, checkpoint, selectedClips } from '/js/editor.js';
import { addEffect } from '/js/apply.js';
import { curveTable } from '/js/ramps.js';
import { el } from '/js/controls.js';
import { notify } from '/js/dialog.js';
import { LOOKS, cubeStrip, lookStrip, readCube } from './looks.js';

const LINE = [[0, 0], [1, 1]], amount = { label: 'Amount', unit: '%', value: 100, min: 0, max: 100 };
const LUT = `uniform sampler2D u_lut; uniform float u_none;
vec3 lut(vec3 c, float n) { c = clamp(c, 0.0, 1.0) * (n - 1.0); float b = min(floor(c.b), n - 2.0), y = (c.g + 0.5) / n; vec2 at = vec2((b * n + c.r + 0.5) / (n * n), y); return mix(texture(u_lut, at).rgb, texture(u_lut, at + vec2(1.0 / n, 0.0)).rgb, c.b - b); }`;
const pass = (body) => `vec4 effect(vec2 uv) { vec4 s = flat_(texture(u_src, uv)); vec3 c = s.rgb; ${body} return mult_(vec4(c, s.a)); }`;
const strips = new Map(), kept = (key, make) => { let s = strips.get(key); if (!s) { strips.set(key, s = { key, ...make() }); if (strips.size > 24) strips.delete(strips.keys().next().value); } return s; };
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), text64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const PLAIN = () => kept('plain', () => ({ ...lookStrip((r, g, b) => [r, g, b]) }));
const lutOf = (p) => { const l = p.lut; if (!l?.data) return PLAIN(); try { return kept(`lut:${l.n}:${l.data.length}:${l.data.slice(4000, 4200)}:${l.data.slice(-200)}`, () => cubeStrip({ n: l.n, values: bytes(l.data) })); } catch { return PLAIN(); } };

export function activate(api) {
  api.effects.add({
    kind: 'curves', name: 'Curves', category: 'Colour',
    params: { all: { label: 'All', type: 'curve', value: LINE, moves: false }, red: { label: 'Red', type: 'curve', value: LINE, moves: false }, green: { label: 'Green', type: 'curve', value: LINE, moves: false }, blue: { label: 'Blue', type: 'curve', value: LINE, moves: false }, amount },
    tables: (p) => { const list = ['red', 'green', 'blue', 'all'].map((k) => p[k] || LINE); return { u_curves: kept(`curves${JSON.stringify(list)}`, () => { const t = list.map((c) => curveTable(c)), data = new Float32Array(1024); for (let i = 0; i < 256; i++) for (let k = 0; k < 4; k++) data[i * 4 + k] = t[k][i]; return { w: 256, h: 1, data }; }) }; },
    passes: [`uniform sampler2D u_curves; vec4 at(float v) { return texture(u_curves, vec2((clamp(v, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.5)); }\n${pass('vec3 k = vec3(at(at(c.r).r).a, at(at(c.g).g).a, at(at(c.b).b).a); c = mix(c, k, p_amount / 100.0);')}`],
  });
  api.effects.add({
    kind: 'look', name: 'Look', category: 'Colour', params: { look: { label: 'Look', type: 'choice', value: 'teal-orange', options: Object.entries(LOOKS).map(([k, [n]]) => [k, n]), moves: false }, amount: { ...amount, value: 80 } },
    tables: (p) => ({ u_lut: LOOKS[p.look] ? kept(`look:${p.look}`, () => lookStrip(LOOKS[p.look][1])) : PLAIN() }), passes: [`${LUT}\n${pass('c = mix(c, lut(c, 33.0), p_amount / 100.0);')}`],
  });
  api.effects.add({ kind: 'lut', name: 'LUT', category: 'Colour', params: { lut: { label: 'LUT', value: null, hidden: true }, amount }, tables: (p) => ({ u_lut: lutOf(p) }), passes: [`${LUT}\n${pass('float n = float(textureSize(u_lut, 0).y); c = mix(c, lut(c, n), p_amount / 100.0);')}`] });
  const effectOf = (c) => c?.effects.findLast((e) => e.kind === 'lut');
  function load() {
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.cube';
    f.addEventListener('change', async () => {
      const got = f.files[0], clips = selectedClips(); if (!got || !clips.length) return;
      try { const { n, values } = readCube(await got.text()), lut = { name: got.name.replace(/\.cube$/i, ''), n, data: text64(values) }; if (clips.some((c) => !effectOf(c))) addEffect('lut', clips.filter((c) => !effectOf(c))); else checkpoint('LUT'); for (const c of clips) effectOf(c).params.lut = lut; changed('doc'); } catch (err) { notify(err.message); }
    });
    f.click();
  }
  api.commands.add('lut.load', load, { label: 'Load &LUT…', menu: 'E&xtensions/Curves && Loo&ks', enabled: () => selectedClips().length > 0 });
  let name;
  api.properties.add({ id: 'lut', group: 'effects', title: 'LUT File', order: 11, when: (clips) => clips.length > 0 && clips.every(effectOf), mount(b) { const row = el('div', 'prop-row'), go = el('button', 'small', 'Load…'); name = el('span', 'ctl-name'); go.type = 'button'; go.addEventListener('click', load); row.append(name, go); b.append(row); }, render([c]) { name.textContent = effectOf(c).params.lut?.name || 'None'; } });
}
