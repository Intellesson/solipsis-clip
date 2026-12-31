// The question an agent's spending is asked with (elevenlabs.js): one list of
// all it wants made, over the app's own window and in the theme's look. It is a
// window of ours and not a dialog of the page's, so that nothing in the page, an
// agent's script or an extension, can press it.

const { BrowserWindow, screen } = require('electron');

const LOOK = ['color', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-origin', 'background-clip', 'border', 'border-radius', 'box-shadow', 'padding', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'line-height', 'margin', 'min-width', 'width'];
// How the app's own dialogs look just now. It comes from the page, so only
// plain values are taken.
const READ = `(() => {
  const d = document.createElement('dialog'); d.className = 'message'; d.innerHTML = '<h2>x</h2><p class="detail">x</p><div class="buttons"><button>x</button><button class="default">x</button></div>'; document.body.append(d);
  const of = (el) => { const c = getComputedStyle(el); return Object.fromEntries(${JSON.stringify(LOOK)}.map((k) => [k, c.getPropertyValue(k)])); }, [no, yes] = d.querySelectorAll('button');
  const root = getComputedStyle(document.documentElement), out = { box: of(d), h2: of(d.querySelector('h2')), detail: of(d.querySelector('p')), no: of(no), yes: of(yes), size: root.fontSize, accent: root.getPropertyValue('--accent').trim(), line: root.getPropertyValue('--line').trim(), field: root.getPropertyValue('--field').trim() };
  d.remove(); return out;
})()`;
const plain = (v) => { const s = String(v ?? ''); return s && s.length < 600 && /^[\w\s#%(),."'/+-]+$/.test(s) && !/url|expression|\/\*/i.test(s) ? s : ''; };
const css = (o) => LOOK.map((k) => [k, plain(o?.[k])]).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// q: { title, items: [{ text, note, cost }], ok(picked) -> the button's words, about(picked) -> { total, over } }
function pageOf(q, look) {
  const l = look || {}, many = q.items.length > 1;
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><title>${esc(q.title)}</title><style>
*{box-sizing:border-box}html{font-size:${plain(l.size) || '12px'};color-scheme:dark}
body{margin:0;height:100vh;display:grid;place-items:center;overflow:hidden;background:rgba(0,0,0,.25);user-select:none;cursor:default}
main{color:#d8d8d8;background:#323232;border:1px solid #1e1e1e;font:1rem "Segoe UI",sans-serif;padding:16px;${css({ ...l.box, margin: '0', width: '' })};width:calc(${many ? 460 : 380}rem/12);max-width:94vw;max-height:88vh;display:flex;flex-direction:column}
h2{font-size:calc(13rem/12);${css({ ...l.h2, width: '' })}}
ul{list-style:none;margin:0;padding:0;overflow-y:auto;min-height:0;scrollbar-width:thin}
li label{display:flex;gap:8px;align-items:baseline;padding:6px 2px;border-top:1px solid ${plain(l.line) || '#1e1e1e'}}li:first-child label{border-top:0}
li span{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.4}li small{font-size:calc(11rem/12);opacity:.75;white-space:nowrap;font-variant-numeric:tabular-nums}
input{accent-color:${plain(l.accent) || '#2f8cff'};margin:0;align-self:center}
#total{margin:10px 0 0;font-weight:600;text-align:right}#over{margin:6px 0 0;white-space:pre-line;line-height:1.45}#over:empty{display:none}
.buttons{display:flex;justify-content:flex-end;gap:6px;margin-top:14px}
button{color:#d8d8d8;background:#454545;border:1px solid #1e1e1e;border-radius:3px;padding:4px 10px;${css({ ...l.no, margin: '0', width: '' })}}#yes{background:#2f8cff;color:#fff;${css({ ...l.yes, margin: '0', width: '' })}}
button:disabled{opacity:.45}button:focus-visible{outline:2px solid ${plain(l.accent) || '#2f8cff'};outline-offset:2px}button:hover:enabled{filter:brightness(1.12)}
</style><main role="dialog" aria-labelledby="t"><h2 id="t">${esc(q.title)}</h2>
<ul>${q.items.map((i) => `<li><label>${many ? '<input type="checkbox" checked>' : ''}<span>${esc(i.text)}</span><small>${esc(i.note)}</small><small>${esc(i.cost)}</small></label></li>`).join('')}</ul>
<p id="total"></p><p id="over" role="status"></p><div class="buttons"><button id="no">Cancel</button><button id="yes"></button></div></main><script>
const $=(i)=>document.getElementById(i),boxes=[...document.querySelectorAll('input')],picked=()=>boxes.length?boxes.flatMap((b,i)=>b.checked?[i]:[]):[0];
// It has no way to us but this: opening a window, which is refused.
const say=(k)=>window.open('https://answer.invalid/?'+k+'='+picked().join(','));
// What it says next to a changed list is worked out by the app.
window.about=(v)=>{$('total').textContent=v.total;$('over').textContent=v.over;$('yes').textContent=v.ok;$('yes').disabled=!v.any};
// Up without warning, so a press meant for what was here before isn't taken for an answer.
let from=Infinity;window.shown=()=>{from=performance.now()+600;$('no').focus()};const early=()=>performance.now()<from;
for(const b of boxes)b.addEventListener('change',()=>say('pick'));
$('no').onclick=()=>{if(!early())window.open('https://answer.invalid/?no=')};$('yes').onclick=()=>{if(!early())say('yes')};
addEventListener('keydown',(e)=>{if(early()){e.preventDefault();return}if(e.key==='Escape')$('no').click()});
</script>`;
}

let last = Promise.resolve();
// -> the places in q.items of those agreed to; none for Cancel. One question at a time.
function askToSpend(win, q) { const next = last.then(() => put(win, q)); last = next.catch(() => {}); return next; }

async function put(win, q) {
  if (!win || win.isDestroyed()) return [];
  const look = await Promise.race([win.webContents.executeJavaScript(READ).catch(() => null), new Promise((r) => setTimeout(r, 1500, null))]);
  if (win.isDestroyed()) return [];
  // Over the inside of the window; on a monitor or off them all, as the window is.
  const place = () => { const b = win.getContentBounds(), a = win.isMaximized() ? screen.getDisplayMatching(b).workArea : b, x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, width: Math.max(200, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(150, Math.min(a.y + a.height, b.y + b.height) - y) }; };
  // Not a modal one: Windows never shows those while another program is in front.
  const w = new BrowserWindow({
    parent: win, ...place(), show: false, frame: false, transparent: true, thickFrame: false, roundedCorners: false, hasShadow: false,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, title: q.title,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  w.setMenu(null);
  const tell = (picked) => { if (!w.isDestroyed()) w.webContents.executeJavaScript(`about(${JSON.stringify({ ...q.about(picked), ok: q.ok(picked), any: picked.length > 0 })})`).catch(() => {}); };
  const all = q.items.map((_i, n) => n), events = ['resize', 'move', 'enter-full-screen', 'leave-full-screen'], front = () => { if (!w.isDestroyed() && w.isVisible()) w.focus(); }, follow = () => { if (!w.isDestroyed() && !win.isMinimized()) w.setBounds(place()); };
  return new Promise((done) => {
    let answer = [];
    w.webContents.setWindowOpenHandler(({ url }) => {
      const m = /^https:\/\/answer\.invalid\/\?(pick|yes|no)=([\d,]*)$/.exec(url), picked = m ? all.filter((n) => m[2].split(',').includes(String(n))) : [];
      if (m?.[1] === 'pick') tell(picked); else if (m) { if (m[1] === 'yes') answer = picked; setImmediate(() => { if (!w.isDestroyed()) w.destroy(); }); }
      return { action: 'deny' };
    });
    w.webContents.on('will-navigate', (e) => e.preventDefault()); w.webContents.on('render-process-gone', () => { if (!w.isDestroyed()) w.destroy(); });
    const show = () => {
      if (w.isDestroyed()) return; if (win.isMinimized()) { win.once('restore', show); return; }
      if (win.isFocused()) w.show(); else w.showInactive(); w.setBounds(place()); w.webContents.executeJavaScript('shown()').catch(() => {});
    };
    for (const e of events) win.on(e, follow);
    win.on('focus', front);   // the keys are the question's while it is up
    w.once('closed', () => { win.removeListener('restore', show); win.removeListener('focus', front); for (const e of events) win.removeListener(e, follow); if (!win.isDestroyed()) win.flashFrame(false); done(answer); });
    if (!win.isFocused()) win.flashFrame(true);
    w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(pageOf(q, look))}`).then(() => { tell(all); show(); }).catch((err) => { console.error('The question about spending:', err); if (!w.isDestroyed()) w.destroy(); });
  });
}
module.exports = { askToSpend };
