// Drawings (SVG read into layers), Skeleton (bones and reaching) and Puppet (pins).
import { start, js, ok, run, near, T } from './copy.mjs';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 20 400 300"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs>
<g id="Sky_x20_Blue"><rect x="10" y="20" width="400" height="300" fill="#0000ff"/></g>
<g id="Arm" transform="translate(110 120)"><path d="M0 0h20v100h-20z" style="fill:#ff0000"/><circle id="pivot" cx="10" cy="0" r="3"/></g>
<g id="Ring"><circle cx="310" cy="120" r="40" fill="none" stroke="url(#g)" stroke-width="10"/><text x="0" y="0">no</text></g><script>window.BAD=1</script></svg>`;
await run(async () => {
  await start();
  const r = await js(`window.M=await app.load('model');window.R=await app.load('render');window.D=await import('/ext/drawings/index.js');const e=await app.load('editor');app.ed.project.size=[400,300];const S=(await import('/ext/drawings/svg.js')).readSVG(${JSON.stringify(svg)});
    window.G=D.addDrawing(${JSON.stringify(svg)},{at:0,length:2*${T}});window.px=async(x,y,t=0)=>{const c=await R.frameCanvas(app.ed.project,t*${T},new (await app.load('media')).Pictures(2));const d=c.getContext('2d').getImageData(0,0,c.width,c.height),i=(Math.round(y*c.height/300)*c.width+Math.round(x*c.width/400))*4;return [...d.data.slice(i,i+3)]};
    return {names:S.layers.map(l=>l.name),pivot:S.layers[1].pivot,left:S.left,bad:window.BAD,n:G.clips.length,hung:G.clips.every(c=>c.parent?.id===G.hub.id),arm:await px(110,150),sky:await px(60,250),ring:[await px(300-39,100),await px(300+39,100)]}`);
  ok('an SVG becomes a layer for each group, by name', r.names.join() === 'Sky Blue,Arm,Ring' && r.n === 3 && r.hung, r); ok('a pivot is taken, and not drawn', near(r.pivot[0], 110, 0.1) && near(r.pivot[1], 100, 0.1), r.pivot);
  ok('what cannot be taken is said, and nothing in it runs', r.left.join() === '1 text' && !r.bad, r); ok('everything is where it was', r.arm[0] > 250 && r.arm[2] < 5 && r.sky[2] > 250 && r.ring[0][0] > 200 && r.ring[1][2] > 200, r);
  const t = await js(`const ring=G.clips[2];ring.data.end=50;const a=[await px(300,60),await px(300,140)];delete ring.data.end;const arm=G.clips[1];arm.rotation=-90;const b=await px(180,100);arm.rotation=0;return {a,b}`);
  ok('a line draws itself part of the way', (t.a[0][0] > 60) !== (t.a[1][0] > 60), t.a); ok('a layer turns about its pivot', t.b[0] > 250, t.b);
  const b = await js(`const B=await import('/ext/skeleton/bones.js'),C=await import('/ext/drawings/bent.js');const bones=[{p:-1,a:[0,0],b:[0,100]},{p:0,a:[0,100],b:[0,200]}],rest=[[0,0,0],[5,0,0]],to=[90,120],q=B.reach(bones,rest,1,to),end=B.put(B.placed(bones,q)[1],bones[1].b),far=B.put(B.placed(bones,B.reach(bones,rest,1,[900,0]))[1],bones[1].b);
    const w=B.without([{p:-1,a:[0,0],b:[1,1]},{p:0,a:[0,0],b:[1,1]},{p:1,a:[0,0],b:[1,1]},{p:0,a:[0,0],b:[1,1]}],1);
    const P=C.curves('M10 10l10 0 0 10zm5 5h3A5 5 0 01 28 15q5 5 10 0t10 0c1 1 2 2 3 3s1 1 3 3'),L=P.filter(Boolean).at(-1);return {end,far,w,L,n:P.length}`);
  ok('a limb reaches for a place, and no further than it can', near(b.end[0], 90, 0.01) && near(b.end[1], 120, 0.01) && near(b.far[0], 200, 0.1), b); ok('a bone goes with all that hangs on it', b.w.keep.join() === '0,3' && b.w.bones[1].p === 0, b.w); ok('every kind of path is read', near(b.L[4], 54, 0.01) && near(b.L[5], 21, 0.01), b);
  const k = await js(`const arm=G.clips[1],[w,h]=[arm.data.box[2],arm.data.box[3]];await app.tools?.x;const add=(e)=>{arm.effects=[e]};const before=await px(110,190);
    add({id:'e1',kind:'skeleton',on:true,params:{setup:false,loop:'once',bend:50,sway:0,speed:60,lag:40,bones:[{p:-1,a:[w/2,0],b:[w/2,h]}],pose:[[-90,0,0]]}});const turned=[await px(110,190),await px(190,101)];
    add({id:'e2',kind:'puppet',on:true,params:{loop:'once',stiff:50,sway:0,speed:60,lag:40,rest:[[w/2,5],[w/2,h-5]],pose:[[w/2,5],[w/2+90,h-5]]}});const pulled=[await px(110,190),await px(195,190),await px(110,107)];arm.effects=[];
    const V=await import('/ext/puppet/mesh.js');const v={k:[[0,0],[10,1]]};return {before,turned,pulled,loop:[V.looped(v,25,'cycle'),V.looped(v,15,'swing'),V.looped(v,25,'swing'),V.looped(v,25,'once')]}`);
  ok('a bone takes the drawing with it', k.before[0] > 250 && k.turned[0][0] < 5 && k.turned[1][0] > 250, k); ok('pins bend it and hold it', k.pulled[0][0] < 5 && k.pulled[1][0] > 200 && k.pulled[2][0] > 200, k); ok('a movement goes on, or there and back', k.loop.join() === '5,5,5,25', k.loop);
  const a = JSON.parse(await js(`return JSON.stringify(await (async()=>{const id=G.clips[1].id,reg=await app.load('registry');const g=(n)=>{const t=reg.agentTools.get(n);return t.run||t};let bad='';try{await g('pose_bones')({clip:id,bones:[{name:'a',from:[0,0],to:[1,1],parent:'b'}]})}catch(e){bad=e.message}const m=await g('pose_bones')({clip:id,bones:[{name:'a',from:[0,0],to:[0,50]}],poses:[{time:1,turns:{a:30}},{time:0}],loop:'swing'});return {bad,m,pose:G.clips[1].effects[0].params.pose.k.map(k=>k[0])}})())`));
  ok('an agent can pose it', /hangs on b/.test(a.bad) && a.pose[0] === 0 && a.pose[1] === T, a);
});
