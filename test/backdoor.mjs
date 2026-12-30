// The Agent Backdoor's panel in the app: Solipsis's own, on video tools. No
// agent is started and nothing is sent.
import { start, js, ok, run, until } from './copy.mjs';

await run(async () => {
  await start();
  await js("app.run('agent.toggle')");
  ok('opens', await js("return document.body.classList.contains('claude-open') && document.getElementById('claude').getBoundingClientRect().width > 300"));
  const agents = await js("return [...document.querySelectorAll('#claude-agent button')].map((b)=>b.textContent)");
  ok('the three agents', agents?.join() === 'Claude Code,Codex,Claude API', agents);
  ok('starts in Auto', /Auto/.test(await js("return document.getElementById('claude-mode').textContent")));
  ok('the prompt box names the app', !/\{app\}/.test(await js("return document.getElementById('claude-input').placeholder")));
  ok('the sign-in line fits its state', await js(`document.querySelector('[data-agent="codex"]').click(); const is = await bridge.backdoor.signedIn(); await new Promise((r)=>setTimeout(r,2500)); return document.getElementById('claude-signin').hidden === (is !== false)`));
  await js(`document.querySelector('[data-agent="api"]').click()`);
  ok('the API answers for its key', typeof (await js('return (await bridge.claude.status()).ready')) === 'boolean');
  await js(`document.querySelector('[data-agent="claude"]').click()`);

  // A call as the server sends it: through the mode, the tool, the chat.
  const call = (id, name, input) => js(`const c = await app.load('claude'); return await new Promise((r) => c.onCall('${id}', { kind: 'call', agent: 'Tester', name: '${name}', input: ${JSON.stringify(input)} }, (_i, res) => r(res)))`);
  const read = await call('t1', 'get_project', {});
  ok('a tool answers', !read?.isError && /playhead/.test(read?.content?.[0]?.text), read);
  const look = await call('t2', 'look', {});
  ok('a picture comes back as one', look?.content?.some((p) => p.type === 'image' && p.data && p.mimeType === 'image/jpeg'), look?.content?.map((p) => p.type));
  ok('and shows in the chat', await until("return !!document.querySelector('#claude-log img')"));
  const add = await call('t3', 'edit_clips', { actions: [{ do: 'add_track', kind: 'sound' }] });
  ok('Auto changes the project without asking', !add?.isError && /Added track/.test(add?.content?.[0]?.text), add);
  ok('every row says what it did', !(await js("return [...document.querySelectorAll('#claude-log .claude-tool-head span')].some((s)=>!s.textContent.trim())")));
  const list = await js("const c = await app.load('claude'); return c.mcpTools().every((t)=>t.name && t.inputSchema)");
  ok('the tools are listed', list);
  // Ctrl+Z is the prompt box's while the user is in it, and the document's once they press elsewhere.
  const undone = (press) => js(`const e = await app.load('editor'), i = document.getElementById('claude-input'); e.checkpoint('Step ${press}'); i.focus(); document.execCommand('insertText', false, 'typed');
    if (${press}) document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    const key = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(key); await new Promise((r) => setTimeout(r, 150));
    return [key.defaultPrevented, e.undoLabel() !== 'Step ${press}', document.activeElement === i].join()`);
  let z = await undone(false);
  ok('Ctrl+Z in the prompt box is left to it', z === 'false,false,true', z);
  z = await undone(true);
  ok('and is the document\'s after a press elsewhere', z === 'true,true,false', z);
  await js("app.run('agent.toggle')");
  ok('closes', await js("return !document.body.classList.contains('claude-open')"));
});
