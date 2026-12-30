// The Export Queue: every format this FFmpeg can make is made from a real
// project and read back with ffprobe; what can't be read here comes in through
// a copy; Matroska is read to the frame.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { start, js, ok, run, wait, dir, ff, near } from './copy.mjs';

const F = createRequire(import.meta.url)('../electron/encoder-formats.js');
const seen = (f) => { const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,profile,channels,sample_rate,nb_frames:format=duration', '-of', 'json', f], { encoding: 'utf8' }); try { return JSON.parse(r.stdout); } catch { return { streams: [], format: {} }; } };
const half = process.argv[2];   // 'one' or 'two': half the formats, to run beside the other
await run(async () => {
  // What the page says never reaches the command as it is.
  const cmd = F.command('h264', { speed: 'fast; rm', bitrate: 1e9, mode: 'vbr', ext: '../x', tune: '-vf' }, { width: 64, height: 36, fps: [25, 1], sound: null, out: 'o.mp4' }).join(' ');
  ok('only what is on offer goes to the encoder', !/ rm|fast;|1000000000|\.\.|-vf/.test(cmd) && /400M/.test(cmd), cmd);
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'sine=440:d=2', '-c:v', 'libx264', '-bf', '2', '-c:a', 'aac', 'a.mkv');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'sine=440:d=2', '-c:v', 'prores_ks', '-c:a', 'pcm_s16le', 'b.mov');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=1', '-c:v', 'wmv2', 'c.wmv'); ff('-f', 'lavfi', '-i', 'testsrc2=s=160x90:r=10:d=1', 'd.gif'); ff('-f', 'lavfi', '-i', 'sine=440:d=1', 'e.aiff'); ff('-f', 'lavfi', '-i', 'testsrc2=s=160x90:d=0.04', '-frames:v', '1', 'f.tif');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=2', '-f', 'lavfi', '-i', 'sine=440:d=3', '-c:v', 'libx264', '-c:a', 'aac', 'g.mp4');
  await start();
  const names = ['a.mkv', 'b.mov', 'c.wmv', 'd.gif', 'e.aiff', 'f.tif', 'g.mp4'], got = await js(`const m=await app.load('media'); const l=await m.importFiles(await bridge.media.grant(${JSON.stringify(names.map((n) => path.join(dir, n)))})); const out=[]; for(const x of l){const i=await m.infoOf(x); out.push([x.name,x.kind,x.width,x.length/705600000,!!i.index,x.sound])} return out`);
  const by = Object.fromEntries((got || []).map((x) => [x[0], x]));
  ok('a Matroska file has an index of its own', by['a.mkv']?.[4] && near(by['a.mkv'][3], 2, 0.05), by['a.mkv']);
  ok('ProRes, WMV, AIFF and TIFF come in', by['b.mov']?.[1] === 'video' && by['b.mov'][2] === 320 && by['b.mov'][5] && by['c.wmv']?.[1] === 'video' && by['e.aiff']?.[1] === 'audio' && by['f.tif']?.[1] === 'image', got);
  ok('a GIF that moves is a video', by['d.gif']?.[1] === 'video' && near(by['d.gif'][3], 1, 0.15), by['d.gif']);
  ok('sound past the last picture is kept', near(by['g.mp4']?.[3], 3, 0.1), by['g.mp4']);
  const same = await js(`const m=await app.load('media'), ps=new m.Pictures(4), l=app.ed.project.media, at=async(x,s)=>{const p=await ps.get('k'+x.id,x,s),c=new OffscreenCanvas(320,180),g=c.getContext('2d');g.drawImage(p.image,0,0,320,180);return g.getImageData(0,0,320,180).data}; const A=l.find(x=>x.name==='a.mkv'),B=l.find(x=>x.name==='g.mp4'); const r=[]; for(const s of [0.02,0.5,1.02,1.9]){const a=await at(A,s),b=await at(B,s);let d=0;for(let i=0;i<a.length;i++)d+=Math.abs(a[i]-b[i]);r.push(d/a.length)} ps.close(); return r`);
  ok('and gives the same pictures as an MP4 of it', same?.every((d) => d < 4), same);
  await js(`const {addMedia}=await app.load('apply'); app.ed.project.size=[320,180]; app.ed.project.rate=[25,1]; addMedia([app.ed.project.media.find(x=>x.name==='a.mkv')],0); app.ed.range=[0,705600000]; app.changed('doc')`); await wait(300);
  const list = await js('return (await bridge.encoder.formats()).map(f=>f.id)'); ok('formats are found', list?.length > 25, list);
  const mark = (s) => js(`const q=await import('/ext/export-queue/run.js'),{settle}=await import('/ext/export-queue/dialog.js'); await q.formats(); const x=await q.add(settle(${JSON.stringify({ range: 'marks', ...s })}),q.snapshot(),${JSON.stringify(s.name || `${s.format}-${Object.values(s.options || {}).join('-').replace(/\W/g, '')}`)}); try { await q.runOne(x,{progress(){},cancelled:()=>false}); return x.path } catch(e) { return 'FAILED '+e.message }`);
  const clear = { prores: { profile: '4444', clear: true }, webm: { clear: true }, animation: { clear: true }, 'png-sequence': { clear: true } };
  const jobs = [...(list || []).map((format) => ({ format })), ...Object.entries(clear).map(([format, options]) => ({ format, options, name: `${format} clear` })), { format: 'h264', options: { mode: 'vbr2', bitrate: 2 }, name: 'two passes' }, { format: 'h264', size: 'own', width: 180, height: 320, fit: 'fill', fps: '29.97', timecode: true, name: 'tall' }, { format: 'dnxhr', options: { ext: 'mxf' }, name: 'mxf' }, { format: 'mpeg2', options: { ext: 'mxf' }, name: 'xdcam' }].filter((_j, i) => !half || i % 2 === (half === 'one' ? 0 : 1));
  for (const j of jobs) {
    const f = F.byId.get(j.format), file = await mark(j), what = j.name || j.format;
    if (!file || file.startsWith('FAILED')) { ok(what, false, file); continue; }
    if (f.pictures) { const l = fs.readdirSync(file); ok(`${what}: 25 pictures`, l.length === 25, l.length); if (j.options?.clear) { const s = seen(path.join(file, l[0])).streams[0]; ok('see-through', /rgba/.test(s?.pix_fmt), s); } continue; }
    if (f.id === 'webp') { ok('webp moves', fs.readFileSync(file).includes('ANMF')); continue; }
    const s = seen(file), v = s.streams?.find((x) => x.codec_type === 'video'), a = s.streams?.find((x) => x.codec_type === 'audio'), size = f.fixed ? [720, 576] : j.width ? [j.width, j.height] : [320, 180];
    const good = (f.soundOnly || (v?.width === size[0] && v.height === size[1])) && (f.silent ? !a : !!a) && (f.silent || near(Number(s.format?.duration ?? 1), 1, 0.12));
    ok(`${what}: ${v ? `${v.codec_name} ${v.pix_fmt}` : ''} ${a?.codec_name || ''}`, good && (j.fps ? v.r_frame_rate === '30000/1001' : true) && (!j.options?.clear || /a|argb/.test(v.pix_fmt) || j.format === 'webm'), s);
  }
  ok('nothing is left in the temp folder', !fs.readdirSync(dir).some((n) => n.endsWith('.part')), fs.readdirSync(dir));
});
