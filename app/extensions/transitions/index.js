// Transitions, and their section in Properties. At the start or end of a clip
// with nothing beside it, one comes from, or goes to, nothing: a fade.

import { ed, changed, checkpoint, selectedClips } from '/js/editor.js';
import { transitions } from '/js/registry.js';
import { addTransition } from '/js/apply.js';
import { control, el } from '/js/controls.js';
import { secs, ticks, snapFrame } from '/js/time.js';
import { popup } from '/js/popup.js';

const WAY = { label: 'Direction', type: 'choice', value: 'left', moves: false, options: [['left', 'From Left'], ['right', 'From Right'], ['top', 'From Top'], ['bottom', 'From Bottom']] };
const VEC = 'vec2 way() { return p_dir < 0.5 ? vec2(1.0, 0.0) : p_dir < 1.5 ? vec2(-1.0, 0.0) : p_dir < 2.5 ? vec2(0.0, -1.0) : vec2(0.0, 1.0); }\nfloat ease_(float t) { return t * t * (3.0 - 2.0 * t); }\n';
const over = 'vec4 over(vec4 a, vec4 b) { return a + b * (1.0 - a.a); }\n';
const soft = { label: 'Softness', value: 5, min: 0, max: 100, moves: false };
export function activate(api) {
  const add = (kind, name, shader, params = {}) => api.transitions.add({ kind, name, category: 'Transitions', shader, params });
  add('cross-dissolve', 'Cross Dissolve', 'vec4 transition(vec2 uv) { return mix(getFrom(uv), getTo(uv), progress); }');
  add('fade-colour', 'Fade Through Colour', 'vec4 transition(vec2 uv) { vec4 k = vec4(p_color, 1.0); return progress < 0.5 ? mix(getFrom(uv), k, progress * 2.0) : mix(k, getTo(uv), progress * 2.0 - 1.0); }', { color: { label: 'Colour', type: 'color', value: '#000000', moves: false } });
  add('wipe', 'Wipe', `${VEC}vec4 transition(vec2 uv) { float s = max(p_softness / 100.0, 0.002), at = dot(uv - 0.5, way()) + 0.5, m = 1.0 - smoothstep(progress * (1.0 + s) - s, progress * (1.0 + s), at); return mix(getFrom(uv), getTo(uv), m); }`, { dir: WAY, softness: soft });
  add('push', 'Push', `${VEC}vec4 transition(vec2 uv) { float t = ease_(progress); vec2 w = way(); vec4 b = getTo(uv + w * (1.0 - t)), a = getFrom(uv - w * t); return a + b; }`, { dir: WAY });
  add('slide', 'Slide', `${VEC}${over}vec4 transition(vec2 uv) { return over(getTo(uv + way() * (1.0 - ease_(progress))), getFrom(uv)); }`, { dir: WAY });
  add('iris', 'Iris', 'vec4 transition(vec2 uv) { vec2 d = (uv - 0.5) * vec2(ratio, 1.0); float r = length(d) / length(vec2(ratio, 1.0) * 0.5), s = max(p_softness / 100.0, 0.004); return mix(getFrom(uv), getTo(uv), 1.0 - smoothstep(progress * (1.0 + s) - s, progress * (1.0 + s), r)); }', { softness: soft });
  add('clock-wipe', 'Clock Wipe', 'vec4 transition(vec2 uv) { vec2 d = (uv - 0.5) * vec2(ratio, 1.0); float a = fract(atan(d.x, d.y) / 6.28318 + 1.0), s = max(p_softness / 200.0, 0.001); return mix(getFrom(uv), getTo(uv), 1.0 - smoothstep(progress * (1.0 + s) - s, progress * (1.0 + s), a)); }', { softness: soft });
  add('blur-dissolve', 'Blur Dissolve', 'vec4 transition(vec2 uv) { float r = (0.5 - abs(progress - 0.5)) * 2.0 * p_amount / 1000.0; vec4 a = vec4(0.0), b = vec4(0.0); for (int i = 0; i < 48; i++) { float t = float(i) * 2.39996, q = sqrt(float(i) / 48.0) * r; vec2 o = clamp(uv + vec2(cos(t), sin(t) * ratio) * q, 0.0, 1.0); a += getFrom(o); b += getTo(o); } return mix(a, b, smoothstep(0.3, 0.7, progress)) / 48.0; }', { amount: { label: 'Blur', value: 50, min: 0, max: 200, moves: false } });
  add('zoom', 'Zoom', 'vec4 transition(vec2 uv) { float t = progress * progress * (3.0 - 2.0 * progress); vec2 d = uv - 0.5; return mix(getFrom(d / (1.0 + t * p_amount / 50.0) + 0.5), getTo(d / (1.0 + (t - 1.0) * p_amount / 220.0) + 0.5), smoothstep(0.35, 0.65, progress)); }', { amount: { label: 'Amount', value: 50, min: 0, max: 100, moves: false } });

  api.commands.add('clip.dissolve', () => { const c = selectedClips()[0]; if (c) addTransition('cross-dissolve', c, ed.t > c.at + c.length / 2); }, { label: 'Cross &Dissolve', menu: 'Clip', accelerator: 'CmdOrCtrl+Alt+D', enabled: () => ed.sel.size === 1 });
  let body, key = '', rows = [];
  // The transitions as a menu, each of them going on that side of the clip.
  const choices = (side) => [...transitions.entries().map(([k, d]) => [d.name, () => { checkpoint(d.name); const x = selectedClips()[0]; x[side] = { kind: k, length: x[side]?.length || snapFrame(Math.min(ticks(1), x.length), ed.project.rate), params: Object.fromEntries(Object.entries(d.params || {}).map(([p, q]) => [p, q.value])) }; changed('doc'); }])];
  api.properties.add({
    id: 'transitions', group: 'transitions', order: 50, when: (clips) => clips.length === 1,
    applied: ([c]) => !!(c.transIn || c.transOut),
    adds: ([c]) => [['transIn', 'Start'], ['transOut', 'End']].filter(([side]) => !c[side]).map(([side, name]) => [name, null, choices(side)]),
    mount(b) { body = b; key = ''; },
    render([clip]) {
      const now = JSON.stringify([clip.id, clip.transIn?.kind, clip.transOut?.kind]);
      if (now !== key) {
        key = now; rows = [];
        body.replaceChildren(...[['transIn', 'Start'], ['transOut', 'End']].filter(([side]) => clip[side]).flatMap(([side, name]) => {
          const c = () => selectedClips()[0], t = clip[side], head = el('div', 'fx-head mask-head'), n = el('span', 'fx-name', `${name}: ${transitions.get(t.kind)?.name || t.kind}`), pick = el('button', 'ic', '⋯');
          pick.title = `${name} Transition`;
          pick.addEventListener('click', () => { const r = pick.getBoundingClientRect(); popup(r.left, r.bottom, [['None', () => { checkpoint('Remove Transition'); delete c()[side]; changed('doc'); }], null, ...choices(side)]); });;
          head.append(n, pick);
          const list = [control({ label: 'Duration', unit: 's', step: 0.05, min: 0, max: clip.length, slider: false, moves: false, value: ticks(1), show: secs, read: (v) => Math.max(snapFrame(ticks(v), ed.project.rate), Math.round(ticks(0.04))), holders: () => [[c()?.[side], 'length']] }),
            ...Object.entries(transitions.get(t.kind)?.params || {}).map(([k, d]) => control({ ...d, moves: false, holders: () => [[c()?.[side]?.params, k]] }))];
          rows.push(...list);
          return [head, ...list.map((r) => r.el)];
        }));
      }
      for (const r of rows) r.render();
    },
  });
}
