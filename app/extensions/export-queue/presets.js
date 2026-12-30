// What to export for: [group, name, settings]. The rest of the settings are the format's own.

const v = (format, options, more = {}) => ({ format, options, ...more }), sized = (width, height, fit = 'bars') => ({ size: 'own', width, height, fit });
export const PRESETS = [
  ['Web', 'YouTube, as the Project', v('h264', { mode: 'quality', quality: 82, speed: 'medium', loudness: '-14' })],
  ['Web', 'YouTube 4K', v('h264', { mode: 'vbr', bitrate: 45, peak: 60, speed: 'medium', loudness: '-14' }, sized(3840, 2160))],
  ['Web', 'YouTube 1080p', v('h264', { mode: 'vbr', bitrate: 12, peak: 16, speed: 'slow', loudness: '-14' }, sized(1920, 1080))],
  ['Web', 'Vertical 1080 × 1920', v('h264', { mode: 'vbr', bitrate: 12, peak: 18, speed: 'medium', loudness: '-14' }, sized(1080, 1920, 'fill'))],
  ['Web', 'Square 1080 × 1080', v('h264', { mode: 'vbr', bitrate: 8, peak: 12, speed: 'medium', loudness: '-14' }, sized(1080, 1080, 'fill'))],
  ['Web', 'Portrait 1080 × 1350', v('h264', { mode: 'vbr', bitrate: 9, peak: 14, speed: 'medium', loudness: '-14' }, sized(1080, 1350, 'fill'))],
  ['Web', 'Small, for Messages', v('h264', { mode: 'vbr2', bitrate: 1.6, peak: 2.4, speed: 'slow', abitrate: '96' }, sized(1280, 720))],
  ['Web', 'Web Page, VP9', v('webm', { mode: 'quality', quality: 55 })],
  ['Web', 'Web Page, AV1', v('av1', { quality: 62 })],
  ['Web', 'Animated GIF, 480 Wide', v('gif', { colours: 200 }, { size: 'own', width: 480, height: 270, fps: '15' })],
  ['Editing', 'ProRes 422 HQ', v('prores', { profile: 'hq', acodec: 'pcm24' })],
  ['Editing', 'ProRes 422 Proxy, Half Size', v('prores', { profile: 'proxy' }, { size: '0.5' })],
  ['Editing', 'DNxHR HQ', v('dnxhr', { profile: 'dnxhr_hq', acodec: 'pcm24' })],
  ['Editing', 'DNxHR HQX, MXF', v('dnxhr', { ext: 'mxf', profile: 'dnxhr_hqx', acodec: 'pcm24' })],
  ['Editing', 'CineForm', v('cineform', { cfq: 'film1' })],
  ['Transparent', 'ProRes 4444', v('prores', { profile: '4444', clear: true })],
  ['Transparent', 'WebM', v('webm', { mode: 'quality', quality: 80, clear: true })],
  ['Transparent', 'QuickTime Animation', v('animation', { clear: true })],
  ['Transparent', 'PNG Sequence', v('png-sequence', { clear: true })],
  ['Disc and Broadcast', 'DVD, PAL', v('dvd', { system: 'pal' })],
  ['Disc and Broadcast', 'DVD, NTSC', v('dvd', { system: 'ntsc' })],
  ['Disc and Broadcast', 'MPEG-2 4:2:2, 50 Mbit/s MXF', v('mpeg2', { ext: 'mxf', bitrate: 50, loudness: '-23' })],
  ['Keeping', 'Lossless, FFV1', v('lossless', { ll: 'ffv1', acodec: 'pcm24' })],
  ['Keeping', 'HEVC 10 Bit, High', v('hevc', { mode: 'quality', quality: 82, depth: '10', speed: 'slow' })],
  ['Keeping', 'OpenEXR Sequence', v('exr-sequence', {})],
  ['Sound', 'Podcast, MP3', v('sound-mp3', { abitrate: '128', loudness: '-16' })],
  ['Sound', 'Music, MP3 320', v('sound-mp3', { abitrate: '320' })],
  ['Sound', 'WAV 24 Bit', v('sound-wav', { bits: 'pcm_s24le' })],
  ['Sound', 'FLAC', v('sound-flac', {})],
];
const RATES = { 23.976: [24000, 1001], 29.97: [30000, 1001], 59.94: [60000, 1001] };
export const FPS = ['10', '12', '15', '23.976', '24', '25', '29.97', '30', '50', '59.94', '60'];
export const rateOf = (s, own) => RATES[s] || (Number(s) > 0 ? [Math.round(Number(s) * 1000), 1000] : own);
export const START = { format: 'h264', options: {}, size: '1', width: 1920, height: 1080, fit: 'bars', fps: '', range: 'whole', timecode: false, title: '', sound: true };
const even = (n) => Math.max(16, Math.min(8192, Math.round(n / 2) * 2));
// The size and rate something comes out at.
export function shapeOf(s, project, format) {
  if (format?.fixed) { const f = format.fixed[s.options.system || 'pal']; return { width: f.width, height: f.height, fps: rateOf(String(f.fps === 25 ? 25 : 29.97)), fit: s.fit, squeeze: s.options.shape === '4:3' ? 4 / 3 : 16 / 9 }; }
  const [w, h] = s.size === 'own' ? [s.width, s.height] : [project.size[0] * Number(s.size), project.size[1] * Number(s.size)];
  return { width: even(w), height: even(h), fps: rateOf(s.fps, project.rate), fit: s.fit };
}
