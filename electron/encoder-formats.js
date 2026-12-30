// What can be exported besides what the page writes itself, and how FFmpeg is
// asked for it. No Electron, no files: test/encoder.mjs. The page is sent the
// list (fields and choices) and sends back choices; only this file makes the
// arguments, so nothing the page says ever reaches the command as it is.
//
// A format: { id, name, group, ext, need: [encoders, any one of a '|' list],
// alpha?, pictures? (a folder of files), fields, args(o, v) }. v: { width,
// height, fps, sound }. A field: { key, label, value, options | min, max, step
// | check, when: { key: [values] }, title }.

const pick = (key, label, value, options, more = {}) => ({ key, label, value, options: options.map((o) => (Array.isArray(o) ? o : [String(o), String(o)])), ...more });
const num = (key, label, value, min, max, more = {}) => ({ key, label, value, min, max, ...more }), check = (key, label, value, more = {}) => ({ key, label, value, check: true, ...more });

const RATE = [
  pick('mode', 'Bitrate', 'quality', [['quality', 'Constant Quality'], ['vbr', 'Variable, 1 Pass'], ['vbr2', 'Variable, 2 Passes'], ['cbr', 'Constant']]),
  num('quality', 'Quality', 80, 1, 100, { when: { mode: ['quality'] } }), num('bitrate', 'Mbit/s', 16, 0.1, 400, { step: 0.1, when: { mode: ['vbr', 'vbr2', 'cbr'] } }), num('peak', 'Highest Mbit/s', 24, 0.1, 600, { step: 0.1, when: { mode: ['vbr', 'vbr2'] } }),
];
const SPEED = pick('speed', 'Encoding', 'medium', [['veryfast', 'Fast'], ['medium', 'Good'], ['slow', 'Better'], ['veryslow', 'Best, Slow']]);
const GOP = num('gop', 'Key Frame Every', 2, 0, 20, { step: 0.5, title: 'Seconds; 0: every frame is one' });
const SOUNDS = { aac: ['AAC', ['-c:a', 'aac']], pcm16: ['Uncompressed, 16 Bit', ['-c:a', 'pcm_s16le']], pcm24: ['Uncompressed, 24 Bit', ['-c:a', 'pcm_s24le']], mp3: ['MP3', ['-c:a', 'libmp3lame']], opus: ['Opus', ['-c:a', 'libopus']], vorbis: ['Vorbis', ['-c:a', 'libvorbis']], ac3: ['Dolby Digital', ['-c:a', 'ac3']], flac: ['FLAC', ['-c:a', 'flac']], mp2: ['MP2', ['-c:a', 'mp2']] };
const sound = (list, value = list[0], kbps = 256) => [pick('acodec', 'Sound', value, list.map((k) => [k, SOUNDS[k][0]])), pick('abitrate', 'Sound kbit/s', String(kbps), [64, 96, 128, 160, 192, 224, 256, 320, 384, 448], { when: { acodec: list.filter((k) => !/pcm|flac/.test(k)) } }), pick('arate', 'Sample Rate', '48000', [['48000', '48 kHz'], ['44100', '44.1 kHz']], { when: { acodec: list.filter((k) => k !== 'opus') } }), pick('channels', 'Channels', '2', [['2', 'Stereo'], ['1', 'Mono']])];
const aud = (o) => [...SOUNDS[o.acodec][1], ...(/pcm|flac/.test(o.acodec) ? [] : ['-b:a', `${o.abitrate}k`]), '-ar', o.acodec === 'opus' ? '48000' : o.arate, '-ac', o.channels];
const gop = (o, v) => ['-g', String(Math.max(1, Math.round(o.gop * v.fps) || 1))];
const crf = (o, worst, best) => String(Math.round(worst - ((worst - best) * o.quality) / 100));
const rate = (o, worst, best) => (o.mode === 'quality' ? ['-crf', crf(o, worst, best)] : o.mode === 'cbr' ? ['-b:v', `${o.bitrate}M`, '-minrate', `${o.bitrate}M`, '-maxrate', `${o.bitrate}M`, '-bufsize', `${o.bitrate * 2}M`] : ['-b:v', `${o.bitrate}M`, '-maxrate', `${Math.max(o.peak, o.bitrate)}M`, '-bufsize', `${Math.max(o.peak, o.bitrate) * 2}M`]);
const TAG = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];
const DEPTH = (list) => pick('depth', 'Colour', list[0][0], list);

const FORMATS = [
  { id: 'h264', name: 'H.264', group: 'Video', ext: 'mp4', exts: ['mp4', 'mov', 'mkv', 'ts'], need: ['libx264'], passes: true,
    fields: [pick('ext', 'File', 'mp4', [['mp4', 'MP4'], ['mov', 'QuickTime'], ['mkv', 'Matroska'], ['ts', 'MPEG Transport Stream']]), ...RATE, SPEED, pick('profile', 'Profile', 'high', [['high', 'High'], ['main', 'Main'], ['baseline', 'Baseline']]), GOP, pick('tune', 'For', '', [['', 'Any Picture'], ['film', 'Film'], ['animation', 'Animation'], ['grain', 'Grain'], ['stillimage', 'Stills']]), ...sound(['aac', 'ac3', 'mp3'])],
    args: (o, v) => ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-profile:v', o.profile, '-preset', o.speed, ...(o.tune ? ['-tune', o.tune] : []), ...rate(o, 40, 12), ...gop(o, v), ...TAG, ...(['mp4', 'mov'].includes(o.ext) ? ['-movflags', '+faststart'] : [])] },
  { id: 'hevc', name: 'HEVC (H.265)', group: 'Video', ext: 'mp4', need: ['libx265'], fields: [pick('ext', 'File', 'mp4', [['mp4', 'MP4'], ['mov', 'QuickTime'], ['mkv', 'Matroska']]), ...RATE.map((f) => (f.key === 'mode' ? { ...f, options: f.options.filter(([k]) => k !== 'vbr2') } : f)), DEPTH([['8', '8 Bit'], ['10', '10 Bit']]), SPEED, GOP, ...sound(['aac', 'ac3', 'flac'])],
    args: (o, v) => ['-c:v', 'libx265', '-tag:v', 'hvc1', '-pix_fmt', o.depth === '10' ? 'yuv420p10le' : 'yuv420p', '-preset', o.speed, '-x265-params', 'log-level=error', ...rate(o, 42, 14), ...gop(o, v), ...TAG, ...(o.ext === 'mkv' ? [] : ['-movflags', '+faststart'])] },
  { id: 'av1', name: 'AV1', group: 'Video', ext: 'mp4', need: ['libsvtav1|libaom-av1'], fields: [pick('ext', 'File', 'mp4', [['mp4', 'MP4'], ['webm', 'WebM'], ['mkv', 'Matroska']]), num('quality', 'Quality', 75, 1, 100), DEPTH([['8', '8 Bit'], ['10', '10 Bit']]), pick('av1speed', 'Encoding', '8', [['10', 'Fast'], ['8', 'Good'], ['6', 'Better'], ['4', 'Best, Slow']]), GOP, ...sound(['opus', 'aac'])],
    args: (o, v, has) => [...(has('libsvtav1') ? ['-c:v', 'libsvtav1', '-preset', o.av1speed] : ['-c:v', 'libaom-av1', '-cpu-used', String(Math.min(8, Number(o.av1speed))), '-row-mt', '1', '-b:v', '0']), '-pix_fmt', o.depth === '10' ? 'yuv420p10le' : 'yuv420p', '-crf', crf(o, 58, 18), ...gop(o, v), ...TAG] },
  { id: 'prores', name: 'ProRes', group: 'Video', ext: 'mov', need: ['prores_ks'], alphaWhen: (o) => /^444/.test(o.profile), fields: [pick('profile', 'Kind', 'hq', [['proxy', '422 Proxy'], ['lt', '422 LT'], ['standard', '422'], ['hq', '422 HQ'], ['4444', '4444'], ['4444xq', '4444 XQ']]), check('clear', 'Transparent', false, { when: { profile: ['4444', '4444xq'] } }), ...sound(['pcm16', 'pcm24'])],
    args: (o) => ['-c:v', 'prores_ks', '-profile:v', o.profile, '-vendor', 'apl0', '-pix_fmt', /^444/.test(o.profile) ? (o.clear ? 'yuva444p10le' : 'yuv444p10le') : 'yuv422p10le', ...(o.clear ? ['-alpha_bits', '16'] : []), ...TAG] },
  { id: 'dnxhr', name: 'DNxHR', group: 'Video', ext: 'mov', need: ['dnxhd'], least: [256, 120], fields: [pick('ext', 'File', 'mov', [['mov', 'QuickTime'], ['mxf', 'MXF']]), pick('profile', 'Kind', 'dnxhr_hq', [['dnxhr_lb', 'LB'], ['dnxhr_sq', 'SQ'], ['dnxhr_hq', 'HQ'], ['dnxhr_hqx', 'HQX, 10 Bit'], ['dnxhr_444', '444, 10 Bit']]), ...sound(['pcm16', 'pcm24'])],
    args: (o) => ['-c:v', 'dnxhd', '-profile:v', o.profile, '-pix_fmt', o.profile === 'dnxhr_444' ? 'yuv444p10le' : o.profile === 'dnxhr_hqx' ? 'yuv422p10le' : 'yuv422p', ...TAG] },
  { id: 'cineform', name: 'CineForm', group: 'Video', ext: 'mov', need: ['cfhd'], alphaWhen: () => true, fields: [pick('cfq', 'Quality', 'film1', [['film3+', 'Film Scan 3+'], ['film2', 'Film Scan 2'], ['film1', 'Film Scan 1'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]), check('clear', 'Transparent', false), ...sound(['pcm16', 'pcm24'])], args: (o) => ['-c:v', 'cfhd', '-quality', o.cfq, '-pix_fmt', o.clear ? 'gbrap12le' : 'yuv422p10le', ...(o.clear ? [] : TAG)] },
  { id: 'webm', name: 'WebM', group: 'Video', ext: 'webm', need: ['libvpx-vp9'], passes: true, alphaWhen: () => true, fields: [pick('vp', 'Codec', 'libvpx-vp9', [['libvpx-vp9', 'VP9'], ['libvpx', 'VP8']]), ...RATE, check('clear', 'Transparent', false), pick('vpspeed', 'Encoding', '3', [['6', 'Fast'], ['3', 'Good'], ['1', 'Best, Slow']]), GOP, ...sound(['opus', 'vorbis'], 'opus', 160)],
    args: (o, v) => ['-c:v', o.vp, '-pix_fmt', o.clear ? 'yuva420p' : 'yuv420p', '-deadline', 'good', '-cpu-used', o.vpspeed, ...(o.vp === 'libvpx-vp9' ? ['-row-mt', '1'] : []), ...(o.clear ? ['-auto-alt-ref', '0'] : []), ...(o.mode === 'quality' ? [...rate(o, 55, 12), '-b:v', o.vp === 'libvpx' ? '40M' : '0'] : rate(o)), ...gop(o, v), ...(o.vp === 'libvpx-vp9' ? TAG : [])] },
  { id: 'animation', name: 'QuickTime Animation', group: 'Video', ext: 'mov', need: ['qtrle'], alphaWhen: () => true, fields: [check('clear', 'Transparent', true), ...sound(['pcm16', 'pcm24'])], args: (o) => ['-c:v', 'qtrle', '-pix_fmt', o.clear ? 'argb' : 'rgb24'] },
  { id: 'lossless', name: 'Lossless', group: 'Video', ext: 'mkv', need: ['ffv1'], alphaWhen: () => true, fields: [pick('ll', 'Codec', 'ffv1', [['ffv1', 'FFV1 (Matroska)'], ['utvideo', 'Ut Video (AVI)'], ['rawvideo', 'Uncompressed (AVI)'], ['v210', 'Uncompressed 10 Bit (QuickTime)']]), check('clear', 'Transparent', false, { when: { ll: ['ffv1', 'utvideo'] } }), ...sound(['pcm16', 'pcm24'])],
    extOf: (o) => ({ ffv1: 'mkv', v210: 'mov' }[o.ll] || 'avi'), args: (o) => ['-c:v', o.ll, '-pix_fmt', o.ll === 'v210' ? 'yuv422p10le' : o.ll === 'rawvideo' ? 'bgr24' : o.ll === 'ffv1' ? (o.clear ? 'bgra' : 'bgr0') : o.clear ? 'gbrap' : 'gbrp'] },
  { id: 'dvd', name: 'MPEG-2 (DVD)', group: 'Video', ext: 'mpg', need: ['mpeg2video'], fixed: (o) => (o.system === 'pal' ? { width: 720, height: 576, fps: 25 } : { width: 720, height: 480, fps: 30000 / 1001 }), fields: [pick('system', 'System', 'pal', [['pal', 'PAL'], ['ntsc', 'NTSC']]), pick('shape', 'Shape', '16:9', ['16:9', '4:3']), num('bitrate', 'Mbit/s', 7, 1, 9, { step: 0.1 }), ...sound(['ac3', 'mp2'], 'ac3', 224)], args: (o) => ['-target', `${o.system}-dvd`, '-aspect', o.shape, '-b:v', `${o.bitrate}M`, '-maxrate', '9M'] },
  { id: 'mpeg2', name: 'MPEG-2', group: 'Video', ext: 'mpg', need: ['mpeg2video'], fields: [pick('ext', 'File', 'mpg', [['mpg', 'MPEG Program Stream'], ['ts', 'MPEG Transport Stream'], ['mxf', 'MXF (4:2:2)']]), num('bitrate', 'Mbit/s', 35, 1, 300, { step: 0.1 }), ...sound(['mp2', 'ac3', 'pcm16'], 'mp2', 320)], args: (o, v) => ['-c:v', 'mpeg2video', '-pix_fmt', o.ext === 'mxf' ? 'yuv422p' : 'yuv420p', '-b:v', `${o.bitrate}M`, '-maxrate', `${o.bitrate * 1.2}M`, '-bufsize', `${Math.min(80, o.bitrate)}M`, '-g', '12', '-bf', '2', ...(v.fps > 29 && v.fps < 31 ? [] : []), ...TAG], soundOf: (o) => (o.ext === 'mxf' ? 'pcm16' : o.acodec === 'pcm16' ? 'mp2' : o.acodec) },
  { id: 'avi', name: 'AVI', group: 'Video', ext: 'avi', need: ['mpeg4'], fields: [num('quality', 'Quality', 85, 1, 100), ...sound(['mp3', 'pcm16'], 'mp3', 192)], args: (o) => ['-c:v', 'mpeg4', '-vtag', 'xvid', '-pix_fmt', 'yuv420p', '-q:v', String(Math.max(2, Math.round(15 - (o.quality * 13) / 100)))] },
  { id: 'wmv', name: 'Windows Media', group: 'Video', ext: 'wmv', need: ['wmv2'], fields: [num('bitrate', 'Mbit/s', 10, 0.5, 60, { step: 0.1 })], args: (o) => ['-c:v', 'wmv2', '-pix_fmt', 'yuv420p', '-b:v', `${o.bitrate}M`, '-c:a', 'wmav2', '-b:a', '192k'], own: true },

  { id: 'gif', name: 'Animated GIF', group: 'Pictures', ext: 'gif', need: ['gif'], silent: true, alphaWhen: () => true, fields: [num('colours', 'Colours', 256, 4, 256), pick('dither', 'Dither', 'sierra2_4a', [['sierra2_4a', 'Smooth'], ['bayer:bayer_scale=3', 'Pattern'], ['none', 'None']]), num('loop', 'Plays', 0, 0, 100, { title: '0: for ever' }), check('clear', 'Transparent', false)],
    filter: (o) => `split[a][b];[a]palettegen=max_colors=${o.colours}:stats_mode=${o.clear ? 'full' : 'diff'}${o.clear ? ':reserve_transparent=1' : ''}[p];[b][p]paletteuse=dither=${o.dither}${o.clear ? ':alpha_threshold=128' : ':diff_mode=rectangle'}`, args: (o) => ['-loop', String(o.loop === 1 ? -1 : o.loop === 0 ? 0 : o.loop - 1)] },
  { id: 'webp', name: 'Animated WebP', group: 'Pictures', ext: 'webp', need: ['libwebp_anim|libwebp'], silent: true, alphaWhen: () => true, fields: [num('quality', 'Quality', 80, 1, 100), num('loop', 'Plays', 0, 0, 100, { title: '0: for ever' }), check('clear', 'Transparent', false)], args: (o, _v, has) => ['-c:v', has('libwebp_anim') ? 'libwebp_anim' : 'libwebp', '-pix_fmt', o.clear ? 'yuva420p' : 'yuv420p', '-q:v', String(o.quality), '-loop', String(o.loop)] },
  { id: 'apng', name: 'Animated PNG', group: 'Pictures', ext: 'png', need: ['apng'], silent: true, alphaWhen: () => true, fields: [num('loop', 'Plays', 0, 0, 100, { title: '0: for ever' }), check('clear', 'Transparent', true)], args: (o) => ['-f', 'apng', '-c:v', 'apng', '-pix_fmt', o.clear ? 'rgba' : 'rgb24', '-plays', String(o.loop)] },
  ...[['png', 'PNG', 'png', ['png'], (o) => ['-c:v', 'png', '-pix_fmt', o.clear ? 'rgba' : 'rgb24'], [], true], ['jpeg', 'JPEG', 'jpg', ['mjpeg'], (o) => ['-c:v', 'mjpeg', '-pix_fmt', 'yuvj444p', '-q:v', String(Math.max(1, Math.round(31 - o.quality * 0.3)))], [num('quality', 'Quality', 95, 1, 100)], false], ['tiff', 'TIFF', 'tif', ['tiff'], (o) => ['-c:v', 'tiff', '-compression_algo', o.press, '-pix_fmt', o.clear ? 'rgba' : 'rgb24'], [pick('press', 'Compression', 'lzw', [['lzw', 'LZW'], ['deflate', 'ZIP'], ['raw', 'None']])], true], ['tga', 'Targa', 'tga', ['targa'], (o) => ['-c:v', 'targa', '-pix_fmt', o.clear ? 'bgra' : 'bgr24'], [], true], ['bmp', 'BMP', 'bmp', ['bmp'], () => ['-c:v', 'bmp', '-pix_fmt', 'bgr24'], [], false], ['dpx', 'DPX', 'dpx', ['dpx'], () => ['-c:v', 'dpx', '-pix_fmt', 'gbrp10be'], [], false], ['exr', 'OpenEXR', 'exr', ['exr'], (o) => ['-c:v', 'exr', '-compression', 'zip16', '-pix_fmt', o.clear ? 'gbrapf32le' : 'gbrpf32le'], [], true]]
    .map(([id, name, ext, need, args, fields, clear]) => ({ id: `${id}-sequence`, name: `${name} Sequence`, group: 'Pictures', ext, need, silent: true, pictures: true, ...(clear && { alphaWhen: () => true }), fields: [...fields, ...(clear ? [check('clear', 'Transparent', false)] : [])], args })),

  ...[['mp3', 'MP3', 'mp3', ['libmp3lame'], ['mp3'], 256], ['aac', 'AAC', 'm4a', ['aac'], ['aac'], 256], ['ogg', 'Ogg Vorbis', 'ogg', ['libvorbis'], ['vorbis'], 192], ['opus', 'Opus', 'opus', ['libopus'], ['opus'], 160], ['ac3', 'Dolby Digital', 'ac3', ['ac3'], ['ac3'], 448]].map(([id, name, ext, need, codecs, kbps]) => ({ id: `sound-${id}`, name, group: 'Sound', ext, need, soundOnly: true, fields: sound(codecs, codecs[0], kbps).filter((f) => f.key !== 'acodec' || codecs.length > 1), fill: { acodec: codecs[0] }, args: () => [] })),
  { id: 'sound-wav', name: 'WAV', group: 'Sound', ext: 'wav', need: ['pcm_s24le'], soundOnly: true, own: true, fields: [pick('bits', 'Depth', 'pcm_s24le', [['pcm_s16le', '16 Bit'], ['pcm_s24le', '24 Bit'], ['pcm_f32le', '32 Bit Float']]), pick('arate', 'Sample Rate', '48000', [['48000', '48 kHz'], ['44100', '44.1 kHz'], ['96000', '96 kHz']]), pick('channels', 'Channels', '2', [['2', 'Stereo'], ['1', 'Mono']])], args: (o) => ['-c:a', o.bits, '-ar', o.arate, '-ac', o.channels, '-rf64', 'auto'] },
  { id: 'sound-aiff', name: 'AIFF', group: 'Sound', ext: 'aiff', need: ['pcm_s24be'], soundOnly: true, own: true, fields: [pick('bits', 'Depth', 'pcm_s24be', [['pcm_s16be', '16 Bit'], ['pcm_s24be', '24 Bit']]), pick('arate', 'Sample Rate', '48000', [['48000', '48 kHz'], ['44100', '44.1 kHz']]), pick('channels', 'Channels', '2', [['2', 'Stereo'], ['1', 'Mono']])], args: (o) => ['-c:a', o.bits, '-ar', o.arate, '-ac', o.channels] },
  { id: 'sound-flac', name: 'FLAC', group: 'Sound', ext: 'flac', need: ['flac'], soundOnly: true, own: true, fields: [pick('sfmt', 'Depth', 's32', [['s16', '16 Bit'], ['s32', '24 Bit']]), pick('arate', 'Sample Rate', '48000', [['48000', '48 kHz'], ['44100', '44.1 kHz']])], args: (o) => ['-c:a', 'flac', '-sample_fmt', o.sfmt, '-ar', o.arate, '-compression_level', '8'] },
  { id: 'sound-alac', name: 'Apple Lossless', group: 'Sound', ext: 'm4a', need: ['alac'], soundOnly: true, own: true, fields: [], args: () => ['-c:a', 'alac', '-sample_fmt', 's16p'] },
];
const byId = new Map(FORMATS.map((f) => [f.id, f]));
const LOUD = pick('loudness', 'Loudness', '', [['', 'As It Is'], ['-14', '-14 LUFS (Streaming)'], ['-16', '-16 LUFS (Podcasts)'], ['-23', '-23 LUFS (EBU R128)'], ['-24', '-24 LUFS (ATSC A/85)']]);
const fieldsOf = (f) => [...f.fields, ...(f.silent ? [] : [LOUD])];

// Only what is on offer, each as its field allows; the rest as it starts.
function clean(f, given = {}) {
  const o = { ...f.fill };
  for (const x of fieldsOf(f)) { const v = given[x.key]; o[x.key] = x.check ? (typeof v === 'boolean' ? v : x.value) : x.options ? (x.options.some(([k]) => k === String(v)) ? String(v) : x.value) : Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(x.max, Math.max(x.min, Number(v))) : x.value; }
  for (const x of fieldsOf(f)) if (x.when && x.check && !Object.entries(x.when).every(([k, l]) => l.includes(o[k]))) o[x.key] = false;
  if (f.soundOf) o.acodec = f.soundOf(o);
  return o;
}
const extOf = (f, o) => f.extOf?.(o) || o.ext || f.ext;
const clearOf = (f, o) => !!f.alphaWhen?.(o) && !!o.clear;
// has(encoder): whether this FFmpeg has it.
const offered = (has) => FORMATS.filter((f) => f.need.every((n) => n.split('|').some(has)));
const listed = (has) => offered(has).map((f) => ({ id: f.id, name: f.name, group: f.group, ext: f.ext, silent: !!f.silent, soundOnly: !!f.soundOnly, pictures: !!f.pictures, passes: !!f.passes, clear: !!f.alphaWhen, fixed: f.fixed ? { pal: f.fixed({ system: 'pal' }), ntsc: f.fixed({ system: 'ntsc' }) } : null, fields: fieldsOf(f) }));

// The whole command. v: { width, height, fps: [n, d], sound: a WAV or raw file or null, pass: 0 | 1 | 2, log, out }.
function command(id, given, v, has = () => true) {
  const f = byId.get(id), o = clean(f, given), clear = clearOf(f, o), fps = v.fps[0] / v.fps[1], first = v.pass === 1, a = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y'];
  const heard = v.sound && !f.silent && !first, loud = o.loudness ? ['-af', `loudnorm=I=${o.loudness}:TP=-1.5:LRA=11`] : [];
  if (!f.soundOnly) a.push('-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${v.width}x${v.height}`, '-framerate', `${v.fps[0]}/${v.fps[1]}`, '-thread_queue_size', '64', '-i', 'pipe:0');
  if (heard || f.soundOnly) a.push('-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', v.sound);
  if (!f.soundOnly) {
    a.push('-map', '0:v'); if (heard) a.push('-map', '1:a');
    const fl = f.filter?.(o) || (clear ? '' : /yuv/.test(f.args(o, { ...v, fps }, has).join(' ')) ? 'scale=out_color_matrix=bt709:out_range=tv' : '');
    if (fl) a.push('-filter_complex'.replace('_complex', f.filter ? '_complex' : ':v'), f.filter ? `[0:v]${fl}` : fl);
    if (f.filter) a.splice(a.indexOf('-map'), 2);
  }
  a.push(...f.args(o, { ...v, fps }, has));
  if (v.pass) a.push('-pass', String(v.pass), '-passlogfile', v.log);
  if (!f.soundOnly && (!heard || f.silent)) a.push('-an'); else if (!f.own) a.push(...aud(o));
  if (heard || f.soundOnly) a.push(...loud, ...(loud.length && !a.includes('-ar') ? ['-ar', '48000'] : []));
  if (first) a.push('-f', 'null', '-'); else { if (f.pictures) a.push('-start_number', '0'); a.push(v.out); }
  return a;
}
const passesOf = (id, given) => { const f = byId.get(id); return f.passes && clean(f, given).mode === 'vbr2' ? 2 : 1; };

module.exports = { FORMATS, byId, clean, extOf, clearOf, offered, listed, command, passesOf, fieldsOf };
