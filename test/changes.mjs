// Changes lists what an agent did by the time it finishes, also when it
// reloaded the app halfway, before its work was a version. Played by a
// stand-in for Claude Code found on the PATH, so nothing is sent.
import fs from 'node:fs';
import path from 'node:path';
import { start, js, ok, run, until, dir } from './copy.mjs';

const bin = path.join(dir, 'bin');
fs.mkdirSync(bin, { recursive: true });
fs.writeFileSync(path.join(bin, 'package.json'), '{"version":"99.0.0"}');
fs.writeFileSync(path.join(bin, 'claude.cmd'), '@node "%dp0%\\stand-in.js" %*\r\n');
fs.writeFileSync(path.join(bin, 'claude'), '#!/usr/bin/env node\nrequire("./stand-in.js");\n', { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'stand-in.js'), `
const fs = require('fs'), arg = (n) => process.argv[process.argv.indexOf(n) + 1];
if (process.argv.includes('--help')) { console.log('--tools dontAsk --permission-prompt-tool'); process.exit(); }
if (process.argv.includes('--version')) { console.log('99.0.0 (Claude Code)'); process.exit(); }
const out = (m) => console.log(JSON.stringify({ session_id: 's1', ...m }));
process.stdin.resume();
process.stdin.on('end', async () => {
  out({ type: 'system', subtype: 'init', mcp_servers: [] });
  fs.mkdirSync('extensions/stand-in', { recursive: true });
  fs.writeFileSync('extensions/stand-in/extension.json', JSON.stringify({ id: 'stand-in', name: 'Stand-In', version: '1.0.0', description: 'A test.' }));
  fs.writeFileSync('extensions/stand-in/index.js', 'export function activate() {}');
  const s = Object.values(JSON.parse(fs.readFileSync(arg('--mcp-config'), 'utf8')).mcpServers)[0];
  const r = await fetch(s.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: 'Bearer ' + process.env.AGENT_BACKDOOR_TOKEN }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'reload_app', arguments: {} } }) });
  const said = await r.text();
  await new Promise((d) => setTimeout(d, 1500));
  out({ type: 'assistant', message: { id: 'a', content: [{ type: 'text', text: 'All done. ' + said.slice(0, 300) }] } });
  out({ type: 'result', subtype: 'success', result: 'ok', total_cost_usd: 0 });
});
`);
const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH');
process.env[key] = `${bin}${path.delimiter}${process.env[key]}`;

await run(async () => {
  await start();
  await js("await bridge.backdoor.setOn(true); window.before = 1; const c = await import('/js/claude.js'); c.askAgent('make a stand-in')");
  ok('the agent reloads the app as it works', await until("return !window.before && !!document.getElementById('claude-log')", 200));
  ok('and finishes', await until("return /All done/.test(document.getElementById('claude-log').textContent)", 150), await js("return document.getElementById('claude-log').textContent.slice(-400)"));
  ok('its extension waits in Changes', await until("return (await import('/js/review.js')).waitingChanges().some((w) => w.id === 'stand-in' && w.change === 'new')", 80), await js("return [(await import('/js/review.js')).waitingChanges(), await bridge.workspace.review()]"));
  ok('without another reload', await js("return !!(await import('/js/extensions.js')).extensionStatus().find((s) => s.id === 'stand-in')"));
});
