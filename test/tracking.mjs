// Tracking: following points from picture to picture, a clip stuck to footage,
// the camera steadied; Object Blur, Corner Pin, and which face is which.
import { start, js, ok, run, near, ff, dir, T } from './copy.mjs';

await run(async () => {
  // A patterned still, seen through a window that shakes: 120 + 14 sin(n / 2), 60 + 9 sin(n / 3).
  ff('-f', 'lavfi', '-i', "color=s=640x360:c=gray,format=gray,geq=lum='128+55*sin(X/9+Y/21)*sin(Y/11-X/27)+45*sin(X/5.3+sin(Y/31)*3)*sin(Y/6.1+sin(X/47)*4)'", '-frames:v', '1', 'still.png');
  ff('-loop', '1', '-framerate', '25', '-i', 'still.png', '-vf', "crop=320:180:x='120+14*sin(n/2)':y='60+9*sin(n/3)',format=yuv420p", '-frames:v', '50', '-c:v', 'libx264', '-crf', '12', 'shake.mp4');
  await start();
  const s = await js(`const F=await import('/ext/tracking/flow.js');const src=new OffscreenCanvas(900,700),g=src.getContext('2d');let q=3;const r=()=>(q=(q*16807)%2147483647)/2147483647;g.fillStyle='#777';g.fillRect(0,0,900,700);for(let i=0;i<900;i++){g.fillStyle='hsl(0 0% '+Math.round(r()*100)+'%)';g.fillRect(r()*900,r()*700,8+r()*40,8+r()*40)}
    const c=new OffscreenCanvas(480,270),x=c.getContext('2d',{willReadFrequently:true}),pic=(m)=>{x.setTransform(1,0,0,1,0,0);x.fillRect(0,0,480,270);x.setTransform(...m);x.drawImage(src,-200,-200);return F.greyOf(x.getImageData(0,0,480,270).data,480,270)};
    const at=(n)=>{const a=n*0.012,k=1+n*0.008,c=Math.cos(a)*k,s=Math.sin(a)*k;return [c,s,-s,c,205-c*205+s*125+n+12*Math.sin(n/6),125-s*205-c*125+n*0.3]},quad=[[150,80],[260,80],[260,170],[150,170]],out={};
    for(const way of ['turn','plane']){const f=F.follower(pic(at(0)),quad,way);let off=0;for(let n=1;n<=45;n++){const {H,good}=f.next(pic(at(n))),m=at(n);if(!good)off=99;for(const [u,v] of quad){const [X,Y]=F.moved(H,u,v);off=Math.max(off,Math.hypot(X-(m[0]*u+m[2]*v+m[4]),Y-(m[1]*u+m[3]*v+m[5])))}}out[way]=off}
    const P=[[0,0],[100,0],[100,100],[0,100],[50,30]],H=[0.9,0.1,5,-0.05,1.1,3,0.001,0.0007,1],Q=P.map(p=>F.moved(H,...p));out.plane4=Math.max(...F.plane(P,Q).map((v,i)=>Math.abs(v-H[i])));out.back=Math.max(...F.times(F.back(H),H).map((v,i)=>Math.abs(v-F.STILL[i])));
    const f=F.follower(pic(at(0)),quad,'turn');x.setTransform(1,0,0,1,0,0);x.fillStyle='#000';x.fillRect(0,0,480,270);out.lost=f.next(F.greyOf(x.getImageData(0,0,480,270).data,480,270)).good;
    out.fewer=F.fewer(Array.from({length:50},(_,i)=>[i,i<20?i:20]),0.1).length;const J=await import('/ext/face-blur/join.js');out.join=J.joined([[10,10,50,50],[200,10,50,50]],[[205,14,52,52],[400,10,50,50],[14,8,48,48]]);return out`);
  ok('turning, growing and sliding followed to half a pixel', s.turn < 0.7 && s.plane < 1.5, s); ok('a flat surface from its corners, and back again', s.plane4 < 1e-6 && s.back < 1e-9, s);
  ok('nothing there is lost', s.lost === 0, s); ok('keys on a straight line are left out', s.fewer === 3, s.fewer); ok('each face found again is its own', JSON.stringify(s.join) === '{"pairs":[[0,2],[1,0]],"fresh":[1]}', s.join);
  // A clip stuck to the footage.
  const t = await js(`window.M=await app.load('model');window.R=await app.load('render');window.PS=new (await app.load('media')).Pictures(3);const e=await app.load('editor'),A=await app.load('apply'),m=await app.load('media');const l=await m.importFiles(await bridge.media.grant([${JSON.stringify(`${dir}\\shake.mp4`)}]));A.addMedia(l,0);window.F=app.ed.project.tracks.flatMap(t=>t.clips).find(c=>c.kind==='video');
    e.setTime(0);const c=A.addMade('text',{text:'x',size:20},{length:2*${T}});window.C=c;const X=await import('/ext/tracking/index.js');const r=await X.track(c,[1],{to:'clip',way:'place',quad:[[60,40],[140,40],[140,120],[60,120]]});
    const v=(n)=>[M.valueAt(c.x,Math.round(n/25*${T})),M.valueAt(c.y,Math.round(n/25*${T}))];return {r,at:[0,3,9,20,33,44].map(n=>{const [x,y]=v(n);return [x+14*Math.sin(n/2),y+9*Math.sin(n/3)]})}`);
  ok('a clip goes with what is under it', t.r.frames === 50 && t.r.lost === null && t.at.every(([x, y]) => near(x, 0, 0.8) && near(y, 0, 0.8)), t);
  const st = await js(`const X=await import('/ext/tracking/index.js'),p=app.ed.project;p.tracks.find(t=>t.clips.includes(C)).clips=[];const path=await X.cameraPath(F);const off=Math.max(...path.k.map(([,v],n)=>Math.hypot(v[0]+14*Math.sin(n/2),v[1]+9*Math.sin(n/3))));
    const shot=async(n)=>{const c=await R.frameCanvas(p,Math.round(n/25*${T}),PS);return c.getContext('2d').getImageData(0,0,c.width,c.height).data},diff=(a,b)=>{let s=0,n=0;for(let i=0;i<a.length;i+=40){s+=Math.abs(a[i]-b[i]);n++}return s/n},all=async()=>diff(await shot(0),await shot(4));const before=await all();
    F.effects=[{id:'s1',kind:'steady',on:true,params:{way:'still',smooth:50,fill:true,path}}];const after=await all(),corner=(await shot(4)).slice(0,4);return {off,before,after,corner:[...corner]}`);
  ok('the camera\'s way is found', st.off < 1, st.off); ok('held still, nothing moves and no edge shows', st.after < st.before * 0.2 && st.corner[3] === 255 && st.corner[0] > 8, st);
  const o = await js(`const p=app.ed.project;F.effects=[{id:'o1',kind:'object-blur',on:true,params:{style:'color',color:'#ff0000',amount:40,shape:'box',x:25,y:25,w:20,h:20,angle:0,feather:0,outside:false}}];const px=async(x,y)=>{const c=await R.frameCanvas(p,0,PS);return [...c.getContext('2d').getImageData(x*c.width|0,y*c.height|0,1,1).data]};const a=[await px(.25,.25),await px(.5,.5),await px(.25,.75)];F.effects[0].params.outside=true;const b=[await px(.25,.25),await px(.5,.5)];
    F.effects=[{id:'k1',kind:'corner-pin',on:true,params:{x0:50,y0:0,x1:100,y1:0,x2:100,y2:50,x3:50,y3:50}}];const c=[await px(.25,.25),await px(.75,.25),await px(.75,.75)];F.effects=[];const orig=await px(.5,.5);return {a,b,c,orig}`);
  const red = (q) => q[0] > 240 && q[1] < 20;
  ok('only what is marked is hidden, or all but it', red(o.a[0]) && !red(o.a[1]) && !red(o.a[2]) && !red(o.b[0]) && red(o.b[1]), o); ok('a clip pinned by its corners', o.c[0][0] < 10 && near(o.c[1][0], o.orig[0], 25) && o.c[2][0] < 10, o);
});
