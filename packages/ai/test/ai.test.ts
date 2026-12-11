// Adapter tests against a LOCAL STUB server that imitates provider response formats.
// These prove request/response handling and fallback logic only. They are NOT evidence that
// a real provider works — that requires a real key and is recorded separately in TASKS.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { complete, completeWithFallback, listModels, costUsd } from '../src';

let server: Server;
let base = '';
const seen: { path: string; headers: Record<string, unknown>; body: any }[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      seen.push({ path: req.url ?? '', headers: req.headers, body });
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'stub-small' }, { id: 'stub-large' }] }));
      if (req.url === '/v1/chat/completions') {
        if (body.model === 'broken-model') {
          res.statusCode = 503;
          return res.end(JSON.stringify({ error: { message: 'overloaded' } }));
        }
        return res.end(
          JSON.stringify({ model: body.model, choices: [{ message: { content: `echo:${body.messages.at(-1).content}` } }], usage: { prompt_tokens: 12, completion_tokens: 3 } }),
        );
      }
      if (req.url === '/v1/messages') {
        return res.end(JSON.stringify({ model: body.model, content: [{ type: 'text', text: 'hi from claude-format' }], usage: { input_tokens: 5, output_tokens: 4 } }));
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'not found' }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('ai adapters (stub server)', () => {
  it('lists models for an OpenAI-compatible endpoint and sends the bearer key', async () => {
    const models = await listModels({ kind: 'openai_compatible', baseUrl: `${base}/v1`, apiKey: 'k-123' });
    expect(models).toEqual(['stub-small', 'stub-large']);
    expect(seen.at(-1)!.headers.authorization).toBe('Bearer k-123');
  });

  it('formats an Anthropic Messages request', async () => {
    const r = await complete({ kind: 'anthropic', baseUrl: base, apiKey: 'a-key' }, { model: 'm', system: 'sys', messages: [{ role: 'user', content: 'hello' }] });
    expect(r.text).toBe('hi from claude-format');
    expect(r.inputTokens).toBe(5);
    const last = seen.at(-1)!;
    expect(last.headers['x-api-key']).toBe('a-key');
    expect(last.body.system).toBe('sys');
  });

  it('falls back to the next model, then reports cost', async () => {
    const r = await completeWithFallback(
      [
        { id: 'p1', label: 'Budget hit', config: { kind: 'openai', baseUrl: `${base}/v1` }, models: ['x'], priceInputPerM: 0, priceOutputPerM: 0, skipReason: 'monthly budget reached' },
        { id: 'p2', label: 'Stub', config: { kind: 'openai_compatible', baseUrl: `${base}/v1` }, models: ['broken-model', 'stub-small'], priceInputPerM: 1, priceOutputPerM: 2 },
      ],
      { messages: [{ role: 'user', content: 'ping' }] },
    );
    expect(r.text).toBe('echo:ping');
    expect(r.model).toBe('stub-small');
    expect(r.attempts.map((a) => a.skipped ?? (a.ok ? 'ok' : 'err'))).toEqual(['monthly budget reached', 'err', 'ok']);
    expect(r.costUsd).toBeCloseTo(costUsd(12, 3, 1, 2));
  });
});
