// What New Extension starts with here (extension-code.js): kinds, what each does
// and its code. People learn from these, so they are short, use only the api and
// the app's own exports, and work as they are (test/extension-code.mjs).

// Names go into the code as strings; & marks a menu's shortcut letter.
const q = (s) => JSON.stringify(s).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
const label = (s) => q(s.replace(/&/g, '&&').replace(/\//g, '-'));

const CODE = {
  effect: (id, name) => `export function activate(api) {
  api.effects.add({
    kind: ${q(id)},
    name: ${q(name)},
    category: 'Stylise',
    // Each of these gets its own row in Effect Controls, with keyframes.
    // The shader reads one as p_amount.
    params: {
      amount: { label: 'Amount', value: 100, min: 0, max: 100, unit: '%' },
      color: { label: 'Colour', type: 'color', value: '#ffb35c' },
    },
    // GLSL, run for every pixel: uv is where it is, from 0 to 1.
    passes: [\`
      vec4 effect(vec2 uv) {
        vec4 c = texture(u_src, uv);
        vec3 tinted = luma(c.rgb) * p_color;
        return vec4(mix(c.rgb, tinted, p_amount / 100.0), c.a);
      }
    \`],
  });
}
`,
  command: (id, name) => `import { flash } from '/js/app.js';

export function activate(api) {
  const { checkpoint, changed, selectedClips } = api.editor;

  // Makes the selected clips half see-through.
  function run() {
    const clips = selectedClips();
    if (!clips.length) { flash('Select a clip first.'); return; }

    checkpoint(${q(name)});           // before any change, so it can be undone
    for (const clip of clips) clip.opacity = 50;
    changed('doc');                   // after it, so it is drawn
  }

  api.commands.add(${q(`${id}.run`)}, run, { label: ${label(name)}, menu: 'E&xtensions' });
}
`,
  tool: (id, name) => `import { ed } from '/js/editor.js';
import { addMade } from '/js/apply.js';

export function activate(api) {
  api.tools.add({
    id: ${q(id)},
    name: ${q(name)},
    icon: '<circle cx="12" cy="12" r="7"/>',
    cursor: 'crosshair',
    stage: {
      // Click in the preview to put words there. e.x and e.y are the project's
      // pixels; a clip's own x and y count from the middle. addMade() makes
      // the undo step.
      down(e) {
        const [width, height] = ed.project.size;
        addMade('text', { text: 'Hello', size: 120 }, { x: Math.round(e.x - width / 2), y: Math.round(e.y - height / 2) });
      },
    },
  });
}
`,
  panel: (id, name) => `import { addMade } from '/js/apply.js';

export function activate(api) {
  // Settings only have to be listed: they are drawn and remembered for you.
  // Read one with settings.values.size.
  const settings = api.settings([
    { key: 'size', label: 'Size', kind: 'range', value: 120, min: 20, max: 400 },
    { key: 'color', label: 'Colour', kind: 'color', value: '#ffffff' },
  ]);

  api.panels.add({
    id: ${q(id)},
    name: ${q(name)},
    icon: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    mount(body) {
      settings.mount(body);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Add Text';
      // A text clip at the playhead. addMade() makes the undo step.
      button.addEventListener('click', () => addMade('text', { text: 'Hello', size: settings.values.size, color: settings.values.color }));
      body.append(button);
    },
  });
}
`,
  theme: (id, name) => `import { addTheme } from '/ext/themes/index.js';

export function activate(api) {
  // Four colours are enough: the rest is worked out from them.
  addTheme(api, {
    id: ${q(id)},
    name: ${q(name)},
    colors: { background: '#1d2430', text: '#e6ebf2', accent: '#ff9f5a', canvas: '#11161f' },
  });
}
`,
};
const ABOUT = {
  effect: 'Tints the picture.', command: 'Makes the selected clips half see-through.', tool: 'Click in the preview to add words.',
  panel: 'A panel with settings that adds a text clip.', theme: 'A theme.',
};

const KINDS = [['effect', 'Effect'], ['command', 'Menu Command'], ['tool', 'Tool'], ['panel', 'Panel'], ['theme', 'Theme']];
// kind -> what its manifest has besides the usual.
const MORE = { tool: { requires: ['tool-text'] }, panel: { requires: ['tool-text'] }, theme: { category: 'Themes', requires: ['themes'] } };

module.exports = { KINDS, ABOUT, CODE, MORE };
