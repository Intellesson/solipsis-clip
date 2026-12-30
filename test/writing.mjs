// Handwriting and Text Animation: the strokes found in ink, the way they are
// written, and letters coming on and off.
import { start, js, ok, run, near, T } from './copy.mjs';

await run(async () => {
  await start();
  const s = await js(`const S=await import('/ext/handwriting/strokes.js'),w=200,h=100,mk=(f)=>{const c=new OffscreenCanvas(w,h),g=c.getContext('2d',{willReadFrequently:true});g.lineWidth=8;g.lineCap='round';f(g);const d=g.getImageData(0,0,w,h).data;return Uint8Array.from({length:w*h},(_,i)=>d[i*4+3]>110?1:0)};
    const line=(g,...p)=>{g.beginPath();g.moveTo(...p[0]);for(const q of p.slice(1))g.lineTo(...q);g.stroke()};
    const cross=mk(g=>{line(g,[20,50],[90,50]);line(g,[55,15],[55,85])}),two=mk(g=>{line(g,[20,20],[20,80]);line(g,[120,20],[120,80]);g.beginPath();g.arc(120,5,4,0,7);g.fill()}),ring=mk(g=>{g.beginPath();g.arc(60,50,30,0,7);g.stroke()});
    const a=S.findStrokes(cross,w,h),b=S.findStrokes(two,w,h),c=S.findStrokes(ring,w,h);
    const plan=S.schedule(a,0),t=S.moments(cross,w,h,plan);let never=0,order=true;for(let i=0;i<cross.length;i++)if(cross[i]&&!(t[i]<=1))never++;for(let x=24;x<86;x++)if(t[50*w+x]>t[50*w+x+1]+0.02)order=false;
    const m=S.strokeBetween(cross,w,h,[88,50],[55,84]);
    return {cross:a.map(l=>[l[0],l.at(-1)]),two:b.map(l=>Math.round(l[0][0])),ring:[c.length,Math.hypot(c[0][0][0]-c[0].at(-1)[0],c[0][0][1]-c[0].at(-1)[1])],never,order,m:[m[0],m[Math.floor(m.length/2)],m.at(-1)],pen:S.penAt(plan,0)}`);
  ok('a cross is two straight strokes', s.cross.length === 2 && s.cross.some(([a, b]) => Math.abs(a[1] - b[1]) < 5 && b[0] - a[0] > 55) && s.cross.some(([a, b]) => Math.abs(a[0] - b[0]) < 5 && Math.abs(b[1] - a[1]) > 55), s.cross);
  ok('left to right, a dot after what it is over', s.two.length === 3 && near(s.two[0], 20, 3) && near(s.two[1], 120, 3) && near(s.two[2], 120, 3), s.two);
  ok('a ring is one stroke, closed', s.ring[0] === 1 && s.ring[1] < 4, s.ring); ok('all of the ink is written, along the stroke', s.never === 0 && s.order, s);
  ok('between two marks it follows the ink round the corner', near(s.m[0][0], 88, 6) && near(s.m[1][0], 57, 8) && near(s.m[1][1], 52, 8) && near(s.m[2][1], 84, 6), s.m);
  await js(`window.M=await app.load('model');window.R=await app.load('render');window.PS=new (await app.load('media')).Pictures(2);const p=app.ed.project;p.size=[400,200];p.rate=[25,1];p.tracks[0].clips=[M.newClip({id:'c1',kind:'text',length:4*${T},data:{text:'mill',font:'Arial',size:90,weight:'400',color:'#ffffff'},effects:[{id:'e1',kind:'handwriting',on:true,params:{timing:'time',start:0.5,length:2,pace:'even',lift:0,pen:'none',strokes:null}}]})];app.changed('doc');
    window.ink=async(t,l=0,r=400)=>{const c=await R.frameCanvas(p,Math.round(t*${T}),PS),d=c.getContext('2d').getImageData(0,0,400,200).data;let s=0;for(let y=0;y<200;y++)for(let x=l;x<r;x++)s+=d[(y*400+x)*4];return s/255}`);
  const whole = await js('const e=M.findClip(app.ed.project,"c1").clip.effects[0];e.on=false;const v=await ink(1);e.on=true;return v'), got = await js('return [await ink(0.3),await ink(1.5),await ink(2.6),await ink(1.5,0,200),await ink(1.5,260,400)]');
  ok('nothing, then half, then all of it', got[0] === 0 && got[1] > whole * 0.3 && got[1] < whole * 0.75 && near(got[2], whole, whole * 0.01), { whole, got }); ok('the left half first', got[3] > 0 && got[4] < 40, got);
  await js(`const e=M.findClip(app.ed.project,'c1').clip.effects[0];const p=app.ed.project,[w,h]=R.sizeOf(p,M.findClip(p,'c1').clip,0);e.params.strokes=[[[w-9,h*0.2],[w-9,h*0.7]],[[20,h*0.6],[60,h*0.6]]];`); const by = await js('return [await ink(0.9,0,200),await ink(0.9,200,400),await ink(2.6)]');
  ok('strokes of your own set the order', by[1] > by[0] && near(by[2], whole, whole * 0.01), by);
  // Letters.
  await js(`const c=M.findClip(app.ed.project,'c1').clip;c.effects=[];Object.assign(c.data,{animIn:'type',animInEach:0.01,animInGap:0.5,animOut:'fade',animOutEach:0.5,animOutGap:0})`);
  const l = await js('return [await ink(0.2),await ink(0.7),await ink(1.2),await ink(2),await ink(3.75),await ink(3.99)]');
  ok('letters come on one by one, all go off together', l[0] > 0 && l[0] < l[1] && l[1] < l[2] && near(l[3], whole, whole * 0.02) && near(l[4], l[3] / 2, l[3] * 0.06) && l[5] < l[3] * 0.06, l);
  const st = await js(`const S=await import('/ext/text-animation/styles.js');return {bad:Object.entries(S.COME).filter(([,v])=>{const e=v[1](1,100,3);return Math.abs((e.x||0))+Math.abs(e.y||0)+Math.abs(e.rot||0)>0.01||Math.abs((e.scale??1)-1)>0.01||(e.alpha??1)<0.999||e.char||(e.blur||0)>0.01}).map(([k])=>k),order:['on','back','middle','random'].map(o=>S.turns(4,o))}`);
  ok('every style ends with the letter as it is', !st.bad.length && JSON.stringify(st.order[1]) === '[3,2,1,0]' && st.order[3].toSorted().join() === '0,1,2,3', st);
});
