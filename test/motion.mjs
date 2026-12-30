// Time and movement: bent time (ramps, backwards, freeze), hand-drawn eases,
// the Graph Editor, parents, track mattes and motion blur.
import path from 'node:path';
import { start, js, ok, run, wait, dir, ff, near, T } from './copy.mjs';

await run(async () => {
  // Each second a different grey, so a picture says when it is from; a tone that rises.
  ff('-f', 'lavfi', '-i', "color=black:s=160x90:r=25:d=4,format=gray,geq=lum='16+N*2'", '-f', 'lavfi', '-i', 'sine=440:d=4', '-c:v', 'libx264', '-crf', '4', '-pix_fmt', 'yuv420p', '-c:a', 'aac', 'grey.mp4');
  await start();
  await js(`window.M=await app.load('model');window.R=await app.load('render');window.ME=await app.load('media');window.ED=await app.load('editor');
    const p=M.newProject();p.size=[160,90];p.rate=[25,1];ED.openProject?.(p,null);app.ed.project.size=[160,90];app.ed.project.rate=[25,1];
    const {addMedia}=await app.load('apply');addMedia(await ME.importFiles(await bridge.media.grant([${JSON.stringify(path.join(dir, 'grey.mp4'))}])),0);app.changed('doc');
    window.c0=()=>M.allClips(app.ed.project).find(c=>c.media&&c.kind==='video');window.PS=new ME.Pictures(6);
    window.lum=async(t,x=80,y=45)=>{const c=await R.frameCanvas(app.ed.project,Math.round(t*${T}),PS,{});return [...c.getContext('2d').getImageData(x,y,1,1).data]};`);
  await wait(300);
  const at = (t) => js(`return Math.round(((await lum(${t}))[0]-16)/2)`);   // which picture of the file it is
  ok('it starts plain', near(await at(1), 25, 1.6) && near(await at(3), 75, 1.6), [await at(1), await at(3)]);
  await js(`app.ed.sel=new Set([c0().id]);await app.run('time.reverse')`);
  const back = [await at(0), await at(1), await at(3.96)];
  ok('backwards: last picture first', near(back[0], 99, 1.6) && near(back[1], 74, 1.6) && near(back[2], 0, 1.6), back);
  const quick = await js('const s=performance.now();for(let i=0;i<60;i++) await R.collect(app.ed.project,Math.round((0.4+i/25)*705600000),PS);return performance.now()-s');
  ok('playing backwards keeps up', quick < 60 * 40, quick);
  const loud = await js(`const {Mix}=await app.load('mixer');const m=new Mix(app.ed.project),[l]=await m.take(24000,24000);let s=0;for(const v of l)s+=v*v;return Math.sqrt(s/l.length)`);
  ok('its sound plays too', loud > 0.03, loud);
  await js(`await app.run('time.plain')`); ok('and straight again', near(await at(1), 25, 1.6) && await js('return c0().time===undefined&&c0().in===0'));
  await js(`await app.run('time.ramp-bullet')`);
  const r = await js(`const c=c0(),q=[];for(let i=0;i<=40;i++)q.push(M.sourceTime(c,c.at+c.length*i/40)/${T});let up=true;for(let i=1;i<q.length;i++)if(q[i]<q[i-1])up=false;return {q:[q[0],q[40]],up,len:c.length/${T}}`);
  ok('a ramp shows the same stretch, longer', r.up && near(r.q[0], 0, 0.01) && near(r.q[1], 4, 0.05) && r.len > 4.2, r);
  const rate = await js(`const s=await import('/ext/speed-ramps/ramp.js'),c=c0(),v=[];for(let i=1;i<200;i++)v.push(s.rateAt(c.time,c.length*i/200));let jump=0;for(let i=1;i<v.length;i++)jump=Math.max(jump,Math.abs(v[i]-v[i-1])/Math.max(v[i],v[i-1]));return {least:Math.min(...v),most:Math.max(...v),jump}`);
  ok('its speed is what was drawn, without steps', near(rate.least, 0.174, 0.02) && near(rate.most, 2, 0.1) && rate.jump < 0.35, rate);
  const half = await js(`const c=c0(),t=c.at+M.sourceTime.length*0+Math.round(c.length/2),s=M.sourceTime(c,t),f=M.findClip(app.ed.project,c.id),x=M.splitClip(app.ed.project,f.track,c,t);return [s,M.sourceTime(x,t),M.sourceTime(c,t-1)]`);
  ok('cut in two it goes on where it was', near(half[0], half[1], 40) && near(half[0], half[2], 40), half);
  await js('await app.run("edit.undo")').catch(() => {});
  await js(`const {newProject,newClip,newTrack}=M;const p=newProject();p.size=[160,90];p.rate=[25,1];p.media=structuredClone(app.ed.project.media);p.next=50;p.tracks=[newTrack('t1','picture','V1')];p.tracks[0].clips=[newClip({id:'c1',kind:'video',media:p.media[0].id,length:4*${T}})];Object.assign(app.ed.whole,p);app.ed.project=app.ed.whole;app.ed.sel=new Set(['c1']);app.ed.t=${T};app.changed('doc');await app.run('time.freeze')`);
  const f = [await at(1), await at(2.5), await at(3), await at(4)];
  ok('a frozen picture is held, then it goes on', near(f[0], 25, 1.6) && near(f[1], 25, 1.6) && near(f[2], 25, 1.6) && near(f[3], 50, 1.6), f);
  // Eases drawn by hand.
  const e = await js(`const v=(e,u)=>M.easeAt(e,u);return [v([0.25,0.1,0.25,1],0.5),v([1/3,0,2/3,1],0.3)-v('ease',0.3),v([1/3,1/3,2/3,2/3],0.7),v([0.34,1.56,0.64,1],0.6),v([1,0,0,1],0.5),v([0,0,1,1],0.001)]`);
  ok('an ease by its handles', near(e[0], 0.8024, 0.001) && near(e[1], 0, 1e-4) && near(e[2], 0.7, 1e-5) && e[3] > 1 && near(e[4], 0.5, 1e-3) && near(e[5], 0.001, 1e-3), e);
  const kept = await js(`const c=M.newClip({id:'q',kind:'solid',x:{k:[[0,0,[0.1,0,0.2,1.4]],[100,5,'nonsense']]},time:{k:[[0,5,'linear'],[9,1,'linear']]},parent:{id:'c1',m:[1,0,0,1,0,0]},matte:{id:'c1',mode:'luma'}});const p=M.readProject(JSON.stringify({...M.newProject(),tracks:[{...M.newTrack('t1','picture','V'),clips:[c,{...c,id:'z',time:'x',parent:{id:4},matte:7}]}]}));const [a,b]=p.tracks[0].clips;return [a.x.k,a.time.k.length,a.parent.id,a.matte.mode,b.time===undefined&&b.parent===undefined&&b.matte===undefined]`);
  ok('they are saved, and nonsense is not', JSON.stringify(kept) === JSON.stringify([[[0, 0, [0.1, 0, 0.2, 1.4]], [100, 5, 'linear']], 2, 'c1', 'luma', true]), kept);
  // Parents.
  const par = await js(`const p=M.newProject();p.size=[400,400];p.rate=[25,1];p.tracks=[M.newTrack('t1','picture','V1'),M.newTrack('t2','picture','V2'),M.newTrack('t3','picture','V3')];const mk=(id,o)=>M.newClip({id,kind:'null',length:${T},...o});p.tracks[0].clips=[mk('a',{x:50,rotation:{k:[[0,0,'linear'],[${T},90,'linear']]}})];p.tracks[1].clips=[mk('b',{x:100,scaleX:50,scaleY:50})];p.tracks[2].clips=[mk('d',{x:150})];const [a]=p.tracks[0].clips,[b]=p.tracks[1].clips,[d]=p.tracks[2].clips,mid=(c,t)=>{const q=R.matrixOf(p,c,t).transformPoint(new DOMPoint(50,50));return [Math.round(q.x),Math.round(q.y)]};
    const first=mid(b,0);R.setParent(p,b,a,0);R.setParent(p,d,b,0);const o={same:[first,mid(b,0),mid(d,0)],turned:[mid(b,${T}),mid(d,${T})],circle:R.setParent(p,a,d,0)};R.setParent(p,b,null,${T});o.free=[mid(b,${T}),Math.round(b.rotation)];o.moved=(b.x+=10,mid(d,${T}));return o`);
  ok('a clip tied to another stays, then turns with it', JSON.stringify(par.same) === '[[300,200],[300,200],[350,200]]' && JSON.stringify(par.turned) === '[[250,250],[250,300]]', par);
  ok('never in a circle; let go, it stays where it is', par.circle === false && JSON.stringify(par.free) === '[[250,250],90]' && par.moved[0] === 260, par);
  // Track mattes and motion blur, on plain colours.
  await js(`const p=M.newProject();p.size=[160,90];p.rate=[25,1];p.tracks=[M.newTrack('t1','picture','V1'),M.newTrack('t2','picture','V2'),M.newTrack('t3','picture','V3')];const mk=(id,o)=>M.newClip({id,kind:'solid',length:2*${T},...o});p.tracks[0].clips=[mk('m',{data:{color:'#808080'},x:-80})];p.tracks[1].clips=[mk('r',{data:{color:'#ff0000'},matte:{id:'m',mode:'alpha'}})];p.tracks[2].clips=[mk('u',{data:{color:'#0000ff'}})];Object.assign(app.ed.whole,p);app.ed.project=app.ed.whole;app.ed.sel=new Set(['r']);app.changed('doc')`);
  const L = () => js('return [await lum(0.5,30,45),await lum(0.5,130,45)]'), mode = (m) => js(`M.findClip(app.ed.project,'r').clip.matte={id:'m',mode:'${m}'}`);
  const a1 = await L(); await mode('alpha-inverted'); const a2 = await L(); await mode('luma'); const a3 = await L();
  ok('alpha matte', a1[0][0] === 255 && a1[1][2] === 255 && a1[1][0] === 0, a1); ok('inverted', a2[0][2] === 255 && a2[1][0] === 255, a2); ok('luma matte', near(a3[0][0], 128, 3) && near(a3[0][2], 127, 3) && a3[1][2] === 255, a3);
  await js(`const p=app.ed.project;p.tracks[0].clips=[];const r=M.findClip(p,'r').clip;delete r.matte;r.scaleX=10;r.scaleY=200;r.x={k:[[0,-80,'linear'],[${T},420,'linear']]};r.motionBlur=180`);
  const b = await js('const o=[];for(let x=0;x<160;x++)o.push((await lum(0.16,x,45))[0]);return o'), some = b.filter((v) => v > 4 && v < 251).length, sum = b.reduce((s, v) => s + v, 0) / 255;
  ok('a moving clip smears, no more and no less of it', some >= 14 && near(sum, 16, 0.6), { some, sum });
  await js(`M.findClip(app.ed.project,'r').clip.x=0`); ok('a still one is sharp', await js("const a=(await lum(0.16,70,45))[0],z=(await lum(0.16,75,45))[0];return a===0&&z===255"));
  // The Graph Editor's sums, then the window.
  await js(`const r=M.findClip(app.ed.project,'r').clip;r.x={k:[[0,0,'linear'],[${T},100,'ease'],[2*${T},0,'linear']]};app.ed.sel=new Set(['r']);app.changed('doc');await app.run('graph.show')`); await wait(300);
  const G = await js(`const g=await import('/ext/graph-editor/graph.js'),r=M.findClip(app.ed.project,'r').clip,v=g.moving(r,()=>null).find(x=>x.key==='x');g.moveHandle(v,0,1,${T}*0.5,100);const out=JSON.stringify(r.x.k);g.moveKey(v,1,9e15,50);return {out,k:r.x.k[1].slice(0,2),n:document.querySelectorAll('.graph-row').length,seen:document.querySelector('.graph-canvas').clientWidth}`);
  ok('a handle dragged shapes both sides of its key', JSON.parse(G.out)[0][2][2] === 0.5 && JSON.parse(G.out)[0][2][3] === 1 && near(JSON.parse(G.out)[1][2][1], 0, 1e-6), G.out);
  ok('a key stops at its neighbour', G.k[0] === 2 * T - 1 && G.k[1] === 50, G.k); ok('the graph lists what moves', G.n === 1 && G.seen > 200, G);
  // Its zoom buttons: how wide the curve is drawn, by the playhead put at 0 and
  // then at a second. The playhead stays where it is as it zooms.
  const Z = await js(`const P=CanvasRenderingContext2D.prototype,was=P.moveTo,xs=[];P.moveTo=function(x,y){if(this.canvas.className==='graph-canvas'&&this.strokeStyle==='#ff4d4d')xs.push(x);return was.call(this,x,y)};const E=await import('/js/editor.js'),f=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))),at=async(t)=>{E.setTime(t);app.changed('doc');await f();return xs.at(-1)},wide=async()=>{const a=await at(0),b=await at(${T});return [b-a,b]},press=async(k)=>{document.querySelector('.graph-bar [data-zoom='+k+']').click();await f()};const out=[await wide()];await press('in');out.push(await wide());await press('out');out.push(await wide());P.moveTo=was;return out`);
  ok('Zoom In makes the graph larger about the playhead', near(Z[1][0] / Z[0][0], 1.4, 0.03) && near(Z[1][1], Z[0][1], 1.1), Z); ok('and Zoom Out undoes it', near(Z[2][0], Z[0][0], 2), Z);
});
