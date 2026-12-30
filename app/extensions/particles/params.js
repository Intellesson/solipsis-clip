// Every setting of a particle system: what it starts as, and how it is shown.
// Lengths are in the project's pixels, for a frame 1080 high; adding a system
// to a project of another size fits them to it.

import { SHAPES } from './draw.js';

const W = 'W', H = 'H';
const up = [[0, 0], [0.12, 1], [0.6, 1], [1, 0]], flat = [[0, 1], [1, 1]], white = [[0, '#ffffff', 1], [1, '#ffffff', 1]];
const len = (label, value, max, more = {}) => ({ label, value, min: 0, max, unit: 'px', ...more, len: true }), pct = (label, value, max = 100, more = {}) => ({ label, value, min: 0, max, unit: '%', ...more }), deg = (label, value, more = {}) => ({ label, value, min: -360, max: 360, unit: '°', ...more });
const still = { moves: false }, choice = (label, value, options, more = {}) => ({ label, type: 'choice', value, options, moves: false, ...more }), check = (label, value, more = {}) => ({ label, type: 'check', value, moves: false, ...more });
const shapes = (k) => SHAPES.filter(([v]) => k || !['picture', 'text'].includes(v)), moved = (d) => d.pull?.k || d.pull > 0;

// [section, [[key, what it is, when it is shown]]]
export const FIELDS = [
  ['Emitter', [
    ['emitter', choice('Shape', 'point', [['point', 'Point'], ['line', 'Line'], ['box', 'Box'], ['disc', 'Circle'], ['ring', 'Ring'], ['text', 'Letters'], ['picture', 'Picture']])],
    ['words', { label: 'Letters', type: 'text', value: 'SOLID', moves: false }, (d) => d.emitter === 'text'], ['wordsFont', { label: 'Font', type: 'font', value: 'Arial Black', moves: false }, (d) => d.emitter === 'text'], ['from', { label: 'Picture', type: 'media', value: '', moves: false }, (d) => d.emitter === 'picture'],
    ['x', { label: 'Position X', value: 960, slider: false, of: W }], ['y', { label: 'Position Y', value: 540, slider: false, of: H }],
    ['width', len('Width', 400, 4000), (d) => d.emitter !== 'point'], ['height', len('Height', 400, 4000), (d) => ['box', 'disc', 'ring'].includes(d.emitter)], ['turn', deg('Rotation', 0), (d) => d.emitter !== 'point'],
    ['rate', { label: 'A Second', value: 60, min: 0, max: 2000, tip: 'How many are born each second' }], ['burst', { label: 'Burst', value: 0, min: 0, max: 5000, moves: false, tip: 'How many are born at once' }], ['every', { label: 'Again Every', value: 0, min: 0, max: 20, step: 0.1, unit: 's', moves: false, tip: '0: once' }, (d) => d.burst > 0],
    ['stop', { label: 'Stop After', value: 0, min: 0, max: 60, step: 0.1, unit: 's', moves: false, tip: '0: never' }], ['warm', { label: 'Head Start', value: 0, min: 0, max: 20, step: 0.1, unit: 's', moves: false, tip: 'How long it has been going when the clip begins' }], ['seed', { label: 'Variation', value: 1, min: 1, max: 1000, moves: false }],
  ]],
  ['Movement', [
    ['outward', check('Outwards', false, { tip: 'Away from the middle of the emitter' }), (d) => d.emitter !== 'point'], ['angle', deg('Direction', 0, { tip: '0 is up' }), (d) => !d.outward], ['spread', deg('Spread', 40, { min: 0 })], ['speed', len('Speed', 200, 3000, { unit: 'px/s' })], ['speedVary', pct('Speed Variation', 50, 100, still)], ['inherit', pct('From Emitter', 0, 200, { ...still, tip: 'How much of the emitter’s own speed they take' })],
    ['gravity', len('Gravity', 0, 3000, { min: -3000 })], ['wind', len('Wind', 0, 2000, { min: -2000 })], ['drag', pct('Drag', 0, 100, still)], ['swirl', deg('Swirl', 0, { min: -720, max: 720, unit: '°/s' })],
    ['turbulence', len('Turbulence', 0, 1000)], ['grain', len('Turbulence Size', 220, 2000, { min: 10, moves: false })], ['stir', { label: 'Turbulence Speed', value: 1, min: 0, max: 20, step: 0.1, moves: false }],
    ['pull', pct('Attraction', 0, 100, { tip: 'Drawn to a point by the end of their life' })], ['pullX', { label: 'Attract to X', value: 960, slider: false, of: W }, moved], ['pullY', { label: 'Attract to Y', value: 540, slider: false, of: H }, moved],
    ['floor', check('Floor', false)], ['floorY', { label: 'Floor At', value: 980, slider: false, of: H, moves: false }, (d) => d.floor], ['bounce', pct('Bounce', 40, 100, still), (d) => d.floor],
  ]],
  ['Particle', [
    ['shape', choice('Shape', 'soft', shapes(true))], ['letters', { label: 'Letters', type: 'text', value: '★♥♦', moves: false }, (d) => d.shape === 'text'], ['lettersFont', { label: 'Font', type: 'font', value: 'Segoe UI', moves: false }, (d) => d.shape === 'text'], ['picture', { label: 'Picture', type: 'media', value: '', moves: false }, (d) => d.shape === 'picture'],
    ['life', { label: 'Life', value: 2, min: 0.05, max: 30, step: 0.05, unit: 's', moves: false }], ['lifeVary', pct('Life Variation', 40, 100, still)], ['size', len('Size', 40, 800)], ['sizeVary', pct('Size Variation', 50, 100, still)], ['sizeLife', { label: 'Size Over Life', type: 'curve', value: flat }],
    ['opacity', pct('Opacity', 100)], ['fadeLife', { label: 'Opacity Over Life', type: 'curve', value: up }], ['twinkle', pct('Twinkle', 0, 100, still)], ['soft', pct('Softness', 30, 100, still)],
    ['face', choice('Facing', 'spin', [['spin', 'Its Spin'], ['random', 'Any Way, Then Its Spin'], ['path', 'The Way It Goes']])], ['spin', deg('Spin', 0, { min: -1440, max: 1440, unit: '°/s', moves: false }), (d) => d.face !== 'path'], ['spinVary', pct('Spin Variation', 100, 100, still), (d) => d.face === 'random'], ['stretch', pct('Stretch by Speed', 0, 400, still), (d) => d.face === 'path'],
    ['mode', choice('Blending', 'normal', [['normal', 'Normal'], ['add', 'Light (Add)']])],
  ]],
  ['Colour', [
    ['colourBy', choice('Goes By', 'life', [['life', 'Life'], ['random', 'Random'], ['order', 'Order of Birth']])], ['colour', { label: 'Colour', type: 'gradient', value: white }],
    ['inner', check('Within Each Particle', false, { tip: 'Another colour in the middle, changing over life' })], ['innerColour', { label: 'In the Middle', type: 'gradient', value: white }, (d) => d.inner],
    ['across', choice('Across the System', 'none', [['none', 'None'], ['x', 'Left to Right'], ['y', 'Top to Bottom'], ['out', 'Out From the Emitter'], ['random', 'Random']])], ['colour2', { label: 'Across', type: 'gradient', value: [[0, '#ff4d6d', 1], [0.5, '#ffd166', 1], [1, '#35c5ff', 1]] }, (d) => d.across !== 'none'], ['acrossSize', len('Reaches', 600, 4000, { min: 1, moves: false }), (d) => d.across === 'out'], ['acrossHow', choice('Mixed In', 'multiply', [['multiply', 'Multiplied'], ['half', 'Half and Half'], ['over', 'In Its Place']]), (d) => d.across !== 'none'],
  ]],
  ['Strands and Lines', [
    ['trail', { label: 'Strand', value: 0, min: 0, max: 5, step: 0.05, unit: 's', moves: false, tip: 'How much of its path each particle draws behind it' }], ['trailWidth', pct('Strand Width', 40, 200, still), (d) => d.trail > 0], ['trailTaper', pct('Taper', 100, 100, still), (d) => d.trail > 0], ['trailPoints', { label: 'Smoothness', value: 16, min: 2, max: 60, moves: false }, (d) => d.trail > 0],
    ['links', len('Lines Within', 0, 600, { ...still, tip: 'Joins particles nearer to each other than this' })], ['linkWidth', len('Line Width', 2, 20, { step: 0.1, moves: false }), (d) => d.links > 0], ['linkOpacity', pct('Line Opacity', 60, 100, still), (d) => d.links > 0],
  ]],
  ['Particles From Particles', [
    ['sub', choice('Left Behind', 'none', [['none', 'Nothing'], ['trail', 'All Along'], ['death', 'When It Dies'], ['birth', 'When It Is Born']])],
    ...[
      ['sub_count', { label: 'How Many', value: 20, min: 1, max: 500, moves: false, tip: 'All along: a second' }], ['sub_shape', choice('Shape', 'soft', shapes(false))], ['sub_life', { label: 'Life', value: 1, min: 0.05, max: 20, step: 0.05, unit: 's', moves: false }], ['sub_lifeVary', pct('Life Variation', 40, 100, still)], ['sub_size', len('Size', 16, 600)], ['sub_sizeVary', pct('Size Variation', 50, 100, still)], ['sub_sizeLife', { label: 'Size Over Life', type: 'curve', value: flat }],
      ['sub_opacity', pct('Opacity', 100)], ['sub_fadeLife', { label: 'Opacity Over Life', type: 'curve', value: [[0, 1], [0.5, 0.8], [1, 0]] }], ['sub_twinkle', pct('Twinkle', 0, 100, still)], ['sub_soft', pct('Softness', 30, 100, still)], ['sub_own', check('Colours of Its Own', true)], ['sub_colour', { label: 'Colour', type: 'gradient', value: white }, (d) => d.sub_own !== false],
      ['sub_angle', deg('Direction', 0)], ['sub_spread', deg('Spread', 360, { min: 0 })], ['sub_speed', len('Speed', 80, 3000, { unit: 'px/s' })], ['sub_speedVary', pct('Speed Variation', 60, 100, still)], ['sub_inherit', pct('From Its Parent', 0, 200, still)], ['sub_gravity', len('Gravity', 0, 3000, { min: -3000 })], ['sub_drag', pct('Drag', 0, 100, still)], ['sub_turbulence', len('Turbulence', 0, 1000)], ['sub_trail', { label: 'Strand', value: 0, min: 0, max: 3, step: 0.05, unit: 's', moves: false }],
    ].map(([k, o]) => [k, o, (d) => d.sub !== 'none' && (k !== 'sub_colour' || d.sub_own !== false)]),
  ]],
  ['Depth and Camera', [
    ['depth', len('Emitter Depth', 0, 6000, still)], ['deep', pct('Spread in Depth', 0, 100, still)], ['aperture', pct('Out of Focus', 0, 200, { tip: 'Blurs what is nearer or farther than the focus' })], ['focus', len('Focus', 0, 3000, { min: -1000 }), (d) => d.aperture?.k || d.aperture > 0], ['motionBlur', pct('Motion Blur', 0, 300, still)],
    ['camZ', len('Camera Forward', 0, 5000, { min: -3000 })], ['camX', deg('Camera Tilt', 0)], ['camY', deg('Camera Turn', 0)], ['camZoom', pct('Camera Zoom', 100, 400, { min: 10 })],
  ]],
];
export const ALL = new Map(FIELDS.flatMap(([, list]) => list.map(([k, o]) => [k, o])));
export const DEFAULTS = Object.fromEntries([...ALL].map(([k, o]) => [k, structuredClone(o.value)]));

// A system for a frame of another size. Places keep to the same part of it.
export function fitTo(d, size, from = [1920, 1080]) {
  const s = Math.min(size[0], size[1]) / Math.min(from[0], from[1]), out = structuredClone(d), by = (k, f) => { const v = out[k]; if (typeof v === 'number') out[k] = Math.round(v * f * 10) / 10; else if (v?.k) v.k = v.k.map((e) => [e[0], e[1] * f, e[2]]); };
  for (const [k, o] of ALL) if (o.of) by(k, o.of === W ? size[0] / from[0] : size[1] / from[1]); else if (o.len) by(k, s);
  // One as wide as the frame stays so.
  if (typeof d.width === 'number' && d.width >= from[0] * 0.9) out.width = Math.round((d.width * size[0]) / from[0]);
  return out;
}
