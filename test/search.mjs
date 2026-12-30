// The search bar over Properties, in the app.
import { start, js, ok, wait, run } from './copy.mjs';

const type = (t) => js(`const f=document.querySelector('.find-field'); f.focus(); await new Promise(r=>setTimeout(r,250)); f.value=${JSON.stringify(t)}; f.dispatchEvent(new Event('input')); await new Promise(r=>setTimeout(r,80)); return [...document.querySelectorAll('#find-list .find-name')].map(x=>x.textContent)`);
const key = (k) => js(`document.querySelector('.find-field').dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',bubbles:true,cancelable:true})); await new Promise(r=>setTimeout(r,250))`);
run(async () => {
  await start(); await wait(600);
  ok('just above Properties', await js("const b=document.querySelector('.find-bar').getBoundingClientRect(),p=document.querySelector('#properties .props-tab').getBoundingClientRect(); return b.width>150&&Math.abs(b.bottom-p.top)<1&&b.top>=0"));
  let r = await type('razor'); ok('a tool', /Razor/.test(r[0]), r); await key('Enter'); ok('picked', (await js('return app.ed.tool')) === 'razor', await js('return app.ed.tool'));
  r = await type('chroma'); ok('an effect', r[0] === 'Chroma Key', r); await key('Enter'); ok('waits for a clip', (await js("return document.querySelector('.find-field').value")) === 'chroma');
  await key('Escape'); ok('Esc clears it', await js("return document.getElementById('find-list').hidden&&document.querySelector('.find-field').value===''"));
  r = await type('mixer'); ok('a panel', r[0] === 'Audio Mixer', r); await key('Enter'); ok('opened', await js("return (await app.load('dock')).isOpen('audio-mixer')||(await app.load('dock')).openPanels().join()"), await js("return (await app.load('dock')).openPanels()"));
  r = await type('comp width'); ok('a menu item', r[0] === 'Fit to Comp Width', r); await key('Escape');
  await js("(await app.load('dock')).setPropertiesShown(false); await new Promise(r=>setTimeout(r,200))"); ok('with Properties away, in the dock', await js("return !!document.querySelector('#dock .find-bar')"));
  await js("(await app.load('dock')).setPropertiesShown(true); await new Promise(r=>setTimeout(r,200))"); ok('and back', await js("return !!document.querySelector('#panels .find-bar')"));
});
