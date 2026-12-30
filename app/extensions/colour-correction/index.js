// Colour effects. All work on the plain colour, with its transparency put back after.

const one = (body) => [`vec4 effect(vec2 uv) { vec4 s = flat_(texture(u_src, uv)); vec3 c = s.rgb; ${body} return mult_(vec4(max(c, 0.0), s.a)); }`];
const pct = (label, value = 0, min = -100, max = 100, more = {}) => ({ label, value, min, max, ...more });
const HSL = `
vec3 toHsv(vec3 c) { vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0), p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)), q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x); }
vec3 fromHsv(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
`;
export function activate(api) {
  const add = (kind, name, params, passes) => api.effects.add({ kind, name, category: 'Colour', params, passes });
  add('colour-correction', 'Colour Correction', {
    exposure: { label: 'Exposure', value: 0, min: -4, max: 4, step: 0.05 }, contrast: pct('Contrast'), highlights: pct('Highlights'), shadows: pct('Shadows'), whites: pct('Whites'), blacks: pct('Blacks'),
    temperature: pct('Temperature'), tint: pct('Tint'), saturation: pct('Saturation', 100, 0, 200), vibrance: pct('Vibrance'),
  }, one(`
    c = pow(pow(c, vec3(2.2)) * exp2(p_exposure) * (1.0 + vec3(0.28, 0.0, -0.28) * p_temperature / 100.0 + vec3(0.08, -0.16, 0.08) * p_tint / 100.0), vec3(1.0 / 2.2));
    float y = luma(c), dark = 1.0 - smoothstep(0.0, 0.55, y), light = smoothstep(0.45, 1.0, y);
    c += c * (1.0 - y) * dark * p_shadows / 70.0 + (1.0 - c) * light * max(0.0, p_highlights) / 130.0 + c * light * min(0.0, p_highlights) / 250.0;
    c += (1.0 - smoothstep(0.0, 0.3, y)) * p_blacks / 700.0 + smoothstep(0.7, 1.0, y) * p_whites / 500.0;
    float k = p_contrast / 100.0; c = (c - 0.435) * (k >= 0.0 ? 1.0 + k : 1.0 + k * 0.8) + 0.435;
    y = luma(c); float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    c = mix(vec3(y), c, p_saturation / 100.0 * (1.0 + p_vibrance / 100.0 * (1.0 - clamp(sat * 1.4, 0.0, 1.0))));`));
  add('lift-gamma-gain', 'Lift, Gamma, Gain', {
    lift: { label: 'Lift', type: 'color', value: '#808080', tip: 'Shadows; mid-grey changes nothing' }, liftLevel: pct('Lift Level'), gamma: { label: 'Gamma', type: 'color', value: '#808080', tip: 'Midtones; mid-grey changes nothing' }, gammaLevel: pct('Gamma Level'), gain: { label: 'Gain', type: 'color', value: '#808080', tip: 'Highlights; mid-grey changes nothing' }, gainLevel: pct('Gain Level'),
  }, one(`
    vec3 grey = vec3(128.0 / 255.0), l = (p_lift - grey) * 0.5 + p_liftLevel / 300.0, g = exp2(-((p_gamma - grey) * 1.6 + p_gammaLevel / 80.0)), n = 1.0 + (p_gain - grey) * 1.2 + p_gainLevel / 100.0;
    c = c * n + l * (1.0 - c); c = pow(max(c, 0.0), g);`));
  add('levels', 'Levels', { inBlack: pct('Input Black', 0, 0, 255), inWhite: pct('Input White', 255, 0, 255), gamma: { label: 'Gamma', value: 1, min: 0.1, max: 4, step: 0.01 }, outBlack: pct('Output Black', 0, 0, 255), outWhite: pct('Output White', 255, 0, 255) },
    one('c = pow(clamp((c * 255.0 - p_inBlack) / max(1.0, p_inWhite - p_inBlack), 0.0, 1.0), vec3(1.0 / p_gamma)) * (p_outWhite - p_outBlack) / 255.0 + p_outBlack / 255.0;'));
  add('hue-saturation', 'Hue/Saturation', { hue: { label: 'Hue', unit: '°', value: 0, min: -180, max: 180 }, saturation: pct('Saturation'), lightness: pct('Lightness') },
    [HSL + one('vec3 h = toHsv(clamp(c, 0.0, 1.0)); h.x = fract(h.x + p_hue / 360.0); h.y = clamp(h.y * (1.0 + p_saturation / 100.0), 0.0, 1.0); c = fromHsv(h); float l = p_lightness / 100.0; c = l > 0.0 ? mix(c, vec3(1.0), l) : c * (1.0 + l);')[0]]);
  add('black-white', 'Black & White', { red: pct('Red', 21, -50, 150), green: pct('Green', 72, -50, 150), blue: pct('Blue', 7, -50, 150) }, one('c = vec3(dot(c, vec3(p_red, p_green, p_blue) / 100.0));'));
  add('tint', 'Tint', { black: { label: 'Map Black To', type: 'color', value: '#1a1230' }, white: { label: 'Map White To', type: 'color', value: '#ffe9c9' }, amount: pct('Amount', 100, 0, 100) }, one('c = mix(c, mix(p_black, p_white, clamp(luma(c), 0.0, 1.0)), p_amount / 100.0);'));
  add('invert', 'Invert', { amount: pct('Amount', 100, 0, 100) }, one('c = mix(c, 1.0 - c, p_amount / 100.0);'));
}
