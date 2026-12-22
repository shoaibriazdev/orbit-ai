#!/usr/bin/env node
// Test-only stand-in for the Claude Code command line. It answers like `claude -p --output-format stream-json`
// and really drives Orbit through the bundled MCP server, so the whole path is tested without a Claude plan.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { randomUUID } from 'node:crypto';

const args = process.argv.slice(2);
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
if (args[0] === 'auth') { out({ loggedIn: process.env.CLAUDE_STUB_LOGGED_OUT !== '1', authMethod: 'claude.ai' }); process.exit(0); }

const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
let message = '';
for await (const chunk of process.stdin) message += chunk;
const session = opt('--resume') ?? randomUUID();
const config = JSON.parse(opt('--mcp-config')).mcpServers.orbit;
const env = Object.fromEntries(Object.entries(config.env).map(([k, v]) => [k, String(v).replace(/\$\{(\w+)\}/g, (_, n) => process.env[n] ?? '')]));
const mcp = new Client({ name: 'claude-stub', version: '1' });
await mcp.connect(new StdioClientTransport({ command: config.command, args: config.args, env: { ...process.env, ...env } }));
out({ type: 'system', subtype: 'init', session_id: session, mcp_servers: [{ name: 'orbit', status: 'connected' }] });

let n = 0;
const call = async (name, input) => {
  const id = `t${++n}`;
  out({ type: 'assistant', session_id: session, message: { model: 'stub', content: [{ type: 'tool_use', id, name: `mcp__orbit__${name}`, input }] } });
  const r = await mcp.callTool({ name, arguments: input });
  out({ type: 'user', session_id: session, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !!r.isError }] } });
  return { error: !!r.isError, raw: r, data: (() => { try { return JSON.parse(r.content[0].text); } catch { return r.content[0].text; } })() };
};
const system = opt('--append-system-prompt') ?? '';
const companyName = system.match(/company "([^"]+)"/)?.[1];
let reply;
const attached = message.match(/mediaId ([0-9a-f-]{36})/)?.[1];
if (attached && /Attached image/.test(message)) {
  const look = await call('look_at_picture', { company: companyName, mediaId: attached });
  if (look.raw.content?.[1]?.type !== 'image') throw new Error('look_at_picture must return a picture');
  reply = `Tasveer dekh li: ${look.data.file}.`;
} else if (attached) {
  const look = await call('look_at_video', { company: companyName, mediaId: attached, pictures: 4 });
  if (look.raw.content?.[1]?.type !== 'image') throw new Error('look_at_video must return a picture');
  const len = look.data.duration;
  const r = await call('edit_video', { company: companyName, mediaId: attached, cut: [{ start: 0, end: 1 }], shape: '9:16', fill: 'blur', look: 'warm',
    texts: [{ text: 'Tip 1', start: 0, end: 2, position: 'top' }], endText: 'Follow for more', name: 'Assistant reel' });
  if (r.error) throw new Error(String(r.data));
  await call('open_page', { page: 'media' });
  reply = `Video dekh li (${len} second). Pehla second kaata, 9:16 banaya, warm rang aur text lagaya. Nayi file: **${r.data.video?.file}**. Asli video waisi hi hai.`;
} else if (/approve/i.test(message)) {
  const posts = (await call('list_posts', { company: companyName, search: message.replace(/approve/i, '').trim(), limit: 1 })).data;
  const r = await call('change_post_status', { postId: posts[0].id, to: 'approved' });
  if (!r.error) throw new Error('A token must never approve');
  await call('change_post_status', { postId: posts[0].id, to: 'pending_approval' });
  await call('ask_to_confirm', { postId: posts[0].id, action: 'approve', reason: 'It is ready and has no flags.' });
  reply = 'Approve ka button aap ko dikha diya hai. Faisla aap ka hai.';
} else if (/delete/i.test(message)) {
  const media = (await call('list_media', { company: companyName })).data;
  const r = await call('remove_item', { company: companyName, kind: 'picture_or_file', ids: [media[0].id] });
  const gone = (await call('list_removed', { company: companyName, kind: 'picture_or_file' })).data;
  if (!gone.some((m) => m.id === media[0].id)) throw new Error('not in the archive');
  await call('restore_item', { company: companyName, kind: 'picture_or_file', ids: [media[0].id] });
  const back = (await call('list_media', { company: companyName })).data;
  reply = `Hata diya aur wapas bhi la sakta hoon: ${media[0].file}. ${back.some((m) => m.id === media[0].id) ? 'Wapas aa gayi.' : 'Wapas nahi aayi.'} ${Object.values(r.data)[0]}`;
} else if (/calendar/i.test(message)) {
  const d = await call('dashboard', { company: companyName, days: 30 });
  await call('open_page', { page: 'calendar' });
  reply = `Calendar khol diya. Is mahine ${d.data.totals?.created ?? 0} post bane.`;
} else {
  const r = await call('create_post', { company: companyName, platform: 'linkedin', title: message.slice(0, 80), caption: 'Check coverage before every visit.' });
  reply = `Draft bana diya: ${r.data.title} (${r.data.status}).\nModel: ${opt('--model') ?? 'default'}. Tools: ${opt('--tools') || 'none'}.\n**Next:** review it in Orbit.`;
}
// Like the real Claude Code with --include-partial-messages: the words come first, then the whole answer.
const half = Math.ceil(reply.length / 2);
for (const part of [reply.slice(0, half), reply.slice(half)]) out({ type: 'stream_event', session_id: session, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } } });
out({ type: 'assistant', session_id: session, message: { model: 'stub', content: [{ type: 'text', text: reply }] } });
out({ type: 'result', subtype: 'success', is_error: false, result: reply, session_id: session });
await mcp.close();
