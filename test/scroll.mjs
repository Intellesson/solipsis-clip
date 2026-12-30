// The timeline scrolls the way two fingers move on a trackpad.
import { start, js, ok, run } from './copy.mjs';

await run(async () => {
  await start();
  await js("const m = await app.load('model'); for (let i = 0; i < 14; i++) m.addTrack(app.ed.project, i % 2 ? 'sound' : 'picture'); app.changed('doc'); await new Promise((r) => setTimeout(r, 300))");
  const swipe = (x, y, more = '') => js(`const h=document.querySelector('.tl-heads'), c=document.querySelector('.region-body[data-id="timeline"] canvas'), b=c.getBoundingClientRect(); c.dispatchEvent(new WheelEvent('wheel', { deltaX: ${x}, deltaY: ${y}, clientX: b.left + 200, clientY: b.top + 60, bubbles: true, cancelable: true${more} })); await new Promise((r)=>setTimeout(r,150)); const t=[...h.querySelectorAll('*'), h].map((e)=>/translateY\\((-?[\\d.]+)px/.exec(e.style.transform)?.[1]).find((v)=>v!==undefined); return { down: -Number(t || 0), along: app.ed.timeline.left, scale: app.ed.timeline.scale }`);
  const a = await swipe(0, 0);
  let b = await swipe(0, 80);
  ok('down goes down', b.down === a.down + 80 && b.along === a.along, [a, b]);
  let c = await swipe(3, 40);
  ok('a crooked swipe too, without drifting', c.down === b.down + 40 && c.along === b.along, [b, c]);
  b = await swipe(0, -60);
  ok('up goes up', b.down === c.down - 60, [c, b]);
  c = await swipe(90, 2);
  ok('across goes across', c.along > b.along && c.down === b.down, [b, c]);
  b = await swipe(0, 60, ', shiftKey: true');
  ok('Shift turns a wheel across', b.along > c.along && b.down === c.down, [c, b]);
  c = await swipe(0, -50, ', ctrlKey: true');
  ok('a pinch zooms', c.scale > b.scale, [b, c]);

  // Some trackpads send a sideways swipe as arrow keys: they scroll, and never move the picture.
  await js("const M=await app.load('model'),e=await app.load('editor'); app.ed.project.tracks.find(x=>x.kind==='picture').clips.push(M.newClip({id:'q',kind:'text',at:0,length:705600000*9,x:100,data:{text:'a'}})); e.select(['q']); app.changed('doc'); await new Promise((r)=>setTimeout(r,200))");
  const keys = (key, held, n = 1) => js(`const b=document.querySelector('.tl'), k=(t,o={})=>document.body.dispatchEvent(new KeyboardEvent(t,{key:'${key}',bubbles:true,cancelable:true,...o})); for(let i=0;i<${n};i++){ k('keydown'); await new Promise(r=>setTimeout(r,${held})); k('keyup'); } await new Promise(r=>setTimeout(r,120)); return { left:app.ed.timeline.left, t:app.ed.t, x:(await app.load('model')).findClip(app.ed.project,'q').clip.x }`);
  const over = (on) => js(`document.querySelector('.tl').dispatchEvent(new PointerEvent('${on ? 'pointermove' : 'pointerleave'}',{bubbles:true}))`);
  await over(true); await js("(await app.load('player')).seek(0)");
  let s, p = await keys('ArrowRight', 1), q = await keys('ArrowRight', 1, 5);
  ok('a swipe sent as arrow keys scrolls', q.left > p.left && q.t === 0 && q.x === 100, [p, q]);
  p = await keys('ArrowLeft', 1, 3); ok('and back', p.left < q.left && p.x === 100, [q, p]);
  q = await keys('ArrowRight', 90); ok('a finger on the key steps a frame', q.t > 0 && q.x === 100, q);
  await over(false); q = await keys('ArrowRight', 90); ok('off the timeline it nudges the clip, as before', q.x === 101, q);
  // Comma and full stop: a frame back, a frame on, whatever is selected and wherever the pointer is.
  s = await js("const P=await app.load('player'),{frameTicks}=await app.load('time'),f=frameTicks(app.ed.project.rate),k=async(key,code,o={})=>{document.body.dispatchEvent(new KeyboardEvent('keydown',{key,code,bubbles:true,cancelable:true,...o})); await new Promise(r=>setTimeout(r,60)); return Math.round(app.ed.t/f)}; P.seek(f*10); const out=[await k('.','Period'),await k('.','Period'),await k('.','Period',{repeat:true}),await k(',','Comma')]; document.querySelector('.tl').dispatchEvent(new PointerEvent('pointermove',{bubbles:true})); out.push(await k(',','Comma')); return [out.join(),(await app.load('model')).findClip(app.ed.project,'q').clip.x]");
  ok('comma and full stop step a frame', s[0] === '11,12,13,12,11' && s[1] === 101, s);
  s = await js("const S=await app.load('stage'),z=()=>S.view().zoom,k=(key,code)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key,code,shiftKey:true,bubbles:true,cancelable:true})),a=z(); k('>','Period'); const b=z(); k('<','Comma'); return [a,b,z()]"); ok('with Shift they zoom the preview', s[1] > s[0] && Math.abs(s[2] - s[0]) < 0.001, s);
});
