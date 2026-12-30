// Cut Out: something found from strokes, followed, put right by hand, and drawn.
import { start, js, ok, run, near, ff, dir, T } from './copy.mjs';

await run(async () => {
  // A red patterned disc, 44 across the radius, going over a blue-green pattern: middle at 90 + 3n, 90 + 12 sin(n / 6).
  const R = 'hypot(X-(90+3*N),Y-(90+12*sin(N/6)))';
  ff('-f', 'lavfi', '-i', `color=s=320x180:r=25:d=1.6,format=gbrp,geq=r='if(lt(${R},44),190+40*sin(X/5)*sin(Y/7),40+25*sin(X/9))':g='if(lt(${R},44),60,120+50*sin(X/11+Y/6))':b='if(lt(${R},44),50,130+45*sin(Y/8-X/13))'`, '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', 'disc.mp4');
  await start();
  const a = await js(`const e=await app.load('editor'),A=await app.load('apply'),m=await app.load('media');window.M=await app.load('model');window.K=await import('/ext/cut-out/index.js');const l=await m.importFiles(await bridge.media.grant([${JSON.stringify(dir.replaceAll('\\', '/') + '/disc.mp4')}]));app.ed.project.size=[320,180];const c=A.addMedia(l,0);window.C=app.ed.project.tracks.flatMap(t=>t.clips).find(x=>x.kind==='video');e.select([C.id]);
    e.setTime(Math.round(10/25*${T}));A.addEffect('cut-out',[C]);window.E=C.effects[0];const x=120,y=90+12*Math.sin(10/6);E.params.strokes=[{t:Math.round(10/25*${T}),keep:true,w:14,pts:[[x-20,y],[x+20,y]]}];const f=await K.find(C);
    window.fit=(n)=>{const v=M.valueAt(E.params.shape,Math.round(n/25*${T})+2),X=90+3*n,Y=90+12*Math.sin(n/6);let w=0,m=0;for(const q of v)for(let i=0;i<q.length;i+=2){const d=Math.abs(Math.hypot(q[i]-X,q[i+1]-Y)-44);w=Math.max(w,d);m++}return {pieces:v.length,w,m}};return {f,s:fit(10)}`);
  ok('one stroke finds the whole of it', a.f && a.s.pieces === 1 && a.s.w < 2.5, a);
  const b = await js(`const r=await K.follow(C,[-1,1]);return {r,keys:E.params.shape.k.length,at:[0,5,15,25,39].map(fit)}`);
  ok('it is followed both ways', b.r.frames === 39 && b.keys === 40 && b.at.every((s) => s.pieces === 1 && s.w < 4), b);
  const c = await js(`const R=await app.load('render'),P=new (await app.load('media')).Pictures(2);app.ed.project.background='#ffffff';const px=async(n,x,y)=>{const c=await R.frameCanvas(app.ed.project,Math.round(n/25*${T}),P);return [...c.getContext('2d').getImageData(Math.round(x*c.width/320),Math.round(y*c.height/180),1,1).data]};
    const n=20,X=150,Y=90+12*Math.sin(20/6),o={in:await px(n,X,Y),out:await px(n,X-70,Y)};E.params.invert=true;o.inv=[await px(n,X,Y),await px(n,X-70,Y)];E.params.invert=false;E.params.grow=20;o.grown=await px(n,X+54,Y);E.params.grow=-20;o.less=await px(n,X+34,Y);E.params.grow=0;return o`);
  const white = (p) => p[0] > 245 && p[1] > 245 && p[2] > 245; ok('only it is drawn, or all but it, larger or smaller', !white(c.in) && white(c.out) && white(c.inv[0]) && !white(c.inv[1]) && !white(c.grown) && white(c.less), c);
  const d = await js(`const e=await app.load('editor'),t=Math.round(30/25*${T}),X=180,Y=90+12*Math.sin(5);e.setTime(t);const s={t,keep:false,w:20,pts:[[X-60,Y-30],[X-60,Y+30]]},k={t,keep:true,w:20,pts:[[X,Y],[X,Y]]};const bad=M.valueAt(E.params.shape,t+2);E.params.shape.k.find(k=>Math.abs(k[0]-t)<1000)[1]=[...bad,[10,10,60,10,60,60,10,60]];E.params.strokes=[...E.params.strokes,{t,keep:false,w:30,pts:[[20,35],[50,35]]}];await K.find(C,[E.params.strokes.at(-1)]);const put=fit(30);
    const was=JSON.stringify(M.valueAt(E.params.shape,Math.round(10/25*${T})+2));e.setTime(Math.round(5/25*${T}));const r=await K.follow(C,[1]);return {put,r,kept:was===JSON.stringify(M.valueAt(E.params.shape,Math.round(10/25*${T})+2))}`);
  ok('a stroke puts one picture right and leaves the rest of it', d.put.pieces === 1 && d.put.w < 4, d); ok('following stops at a picture put right by hand', d.r.frames === 4 && d.kept, d);
});
