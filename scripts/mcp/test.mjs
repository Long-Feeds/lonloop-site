#!/usr/bin/env node
/**
 * Protocol tests for the /mcp endpoint. Node standard library only.
 *
 *   node scripts/mcp/test.mjs [base-url] [--burst]
 *
 * base-url defaults to http://127.0.0.1:8788 (npx wrangler pages dev .).
 * --burst also trips the overload brake; use it locally, not against production.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) ?? 'http://127.0.0.1:8788').replace(/\/$/, '');
const MCP = BASE + '/mcp';
const DATA = JSON.parse(readFileSync(new URL('../../functions/mcp-data.json', import.meta.url), 'utf8'));
const MODERN = '2026-07-28';
const P = 'io.modelcontextprotocol/';
const TOOLS = ['get_profile', 'search_projects', 'search_radar', 'list_articles', 'read_article', 'list_sections'];

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log('ok   ' + name);
  } catch (e) {
    failures.push(name);
    console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 6).join('\n     ')}`);
  }
}

async function post(body, headers = {}, url = MCP) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    redirect: 'manual',
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, headers: res.headers, text, json };
}

/** A well-formed 2026-07-28 request; `headers` and `meta` override single fields, undefined removes one. */
function modern(method, params = {}, { headers = {}, meta = {}, id = 1 } = {}) {
  const h = {
    'MCP-Protocol-Version': MODERN, 'Mcp-Method': method,
    ...(params.name !== undefined && { 'Mcp-Name': String(params.name) }), ...headers,
  };
  for (const k of Object.keys(h)) if (h[k] === undefined) delete h[k];
  return post({
    jsonrpc: '2.0', id, method,
    params: { ...params, _meta: { [P + 'protocolVersion']: MODERN, [P + 'clientInfo']: { name: 'test', version: '1' }, [P + 'clientCapabilities']: {}, ...meta } },
  }, h);
}
const legacy = (method, params, version = '2025-11-25') =>
  post({ jsonrpc: '2.0', id: 7, method, ...(params && { params }) }, version ? { 'MCP-Protocol-Version': version } : {});

function expectError(r, status, code) {
  assert.equal(r.status, status, `HTTP ${r.status}: ${r.text.slice(0, 200)}`);
  assert.equal(r.json?.error?.code, code, r.text.slice(0, 200));
  assert.equal(r.json.jsonrpc, '2.0');
  assert.ok(!('result' in r.json));
}

/** Enough JSON Schema to hold results to the outputSchema the server declares. */
function conform(value, schema, at = '$') {
  const types = [schema.type].flat();
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  assert.ok(types.includes(actual), `${at}: ${actual}, expected ${types}`);
  if (schema.enum) assert.ok(schema.enum.includes(value), `${at}: ${value} not in enum`);
  if (actual === 'array') value.forEach((v, i) => conform(v, schema.items, `${at}[${i}]`));
  if (actual === 'object') {
    for (const k of schema.required ?? []) assert.ok(k in value, `${at}.${k} missing`);
    for (const [k, v] of Object.entries(value)) {
      assert.ok(schema.properties[k], `${at}.${k} not declared`);
      conform(v, schema.properties[k], `${at}.${k}`);
    }
  }
}

let defs = {};
async function call(name, args) {
  const r = await modern('tools/call', { name, ...(args !== undefined && { arguments: args }) });
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.equal(r.json.result.resultType, 'complete');
  return r.json.result;
}
async function good(name, args) {
  const result = await call(name, args);
  assert.equal(result.isError, false, result.content[0].text);
  conform(result.structuredContent, defs[name].outputSchema);
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  return result.structuredContent;
}
async function refused(name, args, pattern) {
  const result = await call(name, args);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, pattern);
  assert.ok(!('structuredContent' in result));
}

/* ---------- current protocol, 2026-07-28 ---------- */

await test('server/discover', async () => {
  const r = await modern('server/discover');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^application\/json/);
  const x = r.json.result;
  assert.equal(r.json.id, 1);
  assert.deepEqual(x.supportedVersions, [MODERN]);
  assert.deepEqual(x.capabilities, { tools: {} });
  assert.equal(x.resultType, 'complete');
  assert.ok(x.ttlMs >= 0 && x.cacheScope === 'public');
  assert.equal(x._meta[P + 'serverInfo'].name, 'lonloop');
});
await test('tools/list', async () => {
  const x = (await modern('tools/list')).json.result;
  assert.deepEqual(x.tools.map((t) => t.name), TOOLS);
  assert.ok(x.ttlMs >= 0 && x.cacheScope === 'public' && x.resultType === 'complete');
  for (const t of x.tools) {
    assert.ok(t.description && t.inputSchema.type === 'object' && t.outputSchema.type === 'object');
    assert.equal(t.annotations.readOnlyHint, true);
    assert.ok(!('run' in t));
  }
  defs = Object.fromEntries(x.tools.map((t) => [t.name, t]));
});
await test('string ids are echoed', async () => assert.equal((await modern('tools/list', {}, { id: 'a-1' })).json.id, 'a-1'));
await test('tools/list with an unknown cursor', async () => expectError(await modern('tools/list', { cursor: 'x' }), 200, -32602));
await test('unknown method is 404 / -32601', async () => expectError(await modern('resources/list'), 404, -32601));
await test('prototype names are not methods', async () => expectError(await modern('constructor'), 404, -32601));
await test('initialize does not exist in this version', async () => expectError(await modern('initialize'), 404, -32601));
await test('missing MCP-Protocol-Version', async () => expectError(await modern('tools/list', {}, { headers: { 'MCP-Protocol-Version': undefined } }), 400, -32020));
await test('version header disagrees with body', async () => expectError(await modern('tools/list', {}, { headers: { 'MCP-Protocol-Version': '2025-11-25' } }), 400, -32020));
await test('unsupported version', async () => {
  const r = await modern('tools/list', {}, { headers: { 'MCP-Protocol-Version': '1900-01-01' }, meta: { [P + 'protocolVersion']: '1900-01-01' } });
  expectError(r, 400, -32022);
  assert.equal(r.json.error.data.requested, '1900-01-01');
  assert.ok(r.json.error.data.supported.includes(MODERN));
});
await test('missing _meta version', async () => expectError(await modern('tools/list', {}, { meta: { [P + 'protocolVersion']: undefined } }), 400, -32602));
await test('missing clientCapabilities', async () => expectError(await modern('tools/list', {}, { meta: { [P + 'clientCapabilities']: undefined } }), 400, -32602));
await test('missing Mcp-Method', async () => expectError(await modern('tools/list', {}, { headers: { 'Mcp-Method': undefined } }), 400, -32020));
await test('Mcp-Method disagrees with body', async () => expectError(await modern('tools/list', {}, { headers: { 'Mcp-Method': 'tools/call' } }), 400, -32020));
await test('missing Mcp-Name', async () => expectError(await modern('tools/call', { name: 'get_profile' }, { headers: { 'Mcp-Name': undefined } }), 400, -32020));
await test('Mcp-Name disagrees with body', async () => expectError(await modern('tools/call', { name: 'get_profile' }, { headers: { 'Mcp-Name': 'foo' } }), 400, -32020));
await test('Mcp-Name in Base64 form', async () => {
  const ok = await modern('tools/call', { name: 'get_profile' }, { headers: { 'Mcp-Name': `=?base64?${btoa('get_profile')}?=` } });
  assert.equal(ok.json.result.isError, false);
  expectError(await modern('tools/call', { name: 'get_profile' }, { headers: { 'Mcp-Name': '=?base64?%%%?=' } }), 400, -32020);
});

/* ---------- handshake protocols ---------- */

for (const v of ['2025-11-25', '2025-06-18']) {
  await test(`handshake client, ${v}`, async () => {
    const init = await post({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: v, capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.protocolVersion, v);
    assert.equal(init.json.result.serverInfo.name, 'lonloop');
    assert.equal(init.headers.get('mcp-session-id'), null);
    const note = await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { 'MCP-Protocol-Version': v });
    assert.equal(note.status, 202);
    assert.equal(note.text, '');
    assert.deepEqual((await legacy('ping', undefined, v)).json.result, {});
    assert.equal((await legacy('tools/list', undefined, v)).json.result.tools.length, TOOLS.length);
    assert.equal((await legacy('tools/call', { name: 'get_profile' }, v)).json.result.structuredContent.name, 'lonX');
  });
}
await test('handshake with an unknown version offers the newest one', async () =>
  assert.equal((await legacy('initialize', { protocolVersion: '1.0' }, null)).json.result.protocolVersion, '2025-11-25'));
await test('handshake without a version', async () => expectError(await legacy('initialize', {}, null), 200, -32602));
await test('handshake client, unknown method', async () => expectError(await legacy('prompts/list'), 200, -32601));
await test('handshake client, unsupported version header', async () => expectError(await legacy('tools/list', undefined, '2024-01-01'), 400, -32022));
await test('handshake client, no version header', async () => expectError(await legacy('tools/list', undefined, null), 400, -32020));

/* ---------- every tool ---------- */

await test('get_profile', async () => {
  const p = await good('get_profile');
  assert.equal(p.name, 'lonX');
  assert.ok(p.intro.zh && p.intro.en && p.topics.length);
});
await test('search_projects', async () => {
  const all = await good('search_projects', {});
  assert.equal(all.total, DATA.projects.length);
  assert.ok((await good('search_projects', { kind: 'game' })).projects.every((p) => p.kind === 'game'));
  assert.deepEqual((await good('search_projects', { query: 'PLAYWRIGHT chromium' })).projects.map((p) => p.name.en), ['Daily Tools']);
  assert.ok((await good('search_projects', { query: '塔防' })).total >= 1);
  assert.equal((await good('search_projects', { query: 'zzzz-nothing' })).total, 0);
});
await test('search_radar, paging covers every item once', async () => {
  const seen = [];
  for (let offset = 0; offset !== null;) {
    const page = await good('search_radar', { limit: 7, offset });
    assert.ok(page.items.length <= 7);
    seen.push(...page.items.map((i) => i.url));
    offset = page.next_offset;
  }
  assert.deepEqual(seen, DATA.radar.map((r) => r.url));
  assert.equal((await good('search_radar')).items.length, Math.min(10, DATA.radar.length));
  assert.deepEqual((await good('search_radar', { offset: 9999 })).items, []);
});
await test('search_radar, query and type', async () => {
  const tts = await good('search_radar', { query: 'tts' });
  assert.ok(tts.total >= 1 && tts.items.every((i) => /tts/i.test(JSON.stringify(i))));
  assert.ok((await good('search_radar', { type: '框架' })).items.every((i) => i.type === '框架'));
});
await test('list_articles carries attribution for every piece', async () => {
  const { articles } = await good('list_articles');
  assert.equal(articles.length, DATA.collection.length);
  for (const a of articles) assert.ok(a.original.author && /^https:\/\//.test(a.original.url) && !('text' in a));
});
await test('read_article, own notes in parts', async () => {
  const a = DATA.collection.find((x) => x.authorship === 'own');
  let text = '';
  for (let offset = 0; offset !== null;) {
    const part = await good('read_article', { slug: a.slug, offset, max_chars: 5000 });
    assert.ok(part.text.length > 0 && part.text.length <= 5000);
    text += part.text;
    offset = part.next_offset;
  }
  assert.equal(text, a.text);
  assert.equal((await good('read_article', { slug: a.slug, offset: 1000000 })).text, '');
});
await test('read_article, third-party pieces give no text', async () => {
  const others = DATA.collection.filter((x) => x.authorship === 'third_party');
  assert.ok(others.length);
  for (const a of others) {
    assert.ok(!('text' in a), 'the data file must not hold it either');
    const r = await good('read_article', { slug: a.slug, max_chars: 12000 });
    assert.equal(r.text, null);
    assert.ok(r.summary.length < 600 && r.original.author && r.original.url);
  }
});
await test('list_sections', async () => {
  const all = await good('list_sections');
  assert.deepEqual(all.sections.map((s) => s.id), DATA.sections.map((s) => s.id));
  assert.doesNotMatch(JSON.stringify(all), /taiwan|worldmonitor/);
  const one = await good('list_sections', { section: 'games' });
  assert.ok(one.sections.length === 1 && one.sections[0].pages.every((p) => p.description));
});

/* ---------- bad arguments ---------- */

await test('unknown tool', async () => expectError(await modern('tools/call', { name: 'send_message' }), 200, -32602));
await test('tool name of the wrong type', async () => expectError(await modern('tools/call', { name: 5 }), 200, -32602));
await test('arguments that are not an object', async () => expectError(await modern('tools/call', { name: 'get_profile', arguments: [1] }), 200, -32602));
await test('bad argument values explain themselves', async () => {
  await refused('get_profile', { a: 1 }, /takes none/);
  await refused('search_projects', { kind: 'secret' }, /must be one of/);
  await refused('search_projects', { query: 'x'.repeat(101) }, /at most 100/);
  await refused('search_projects', { query: '   ' }, /must not be empty/);
  await refused('search_projects', { query: null }, /must be a string/);
  await refused('search_radar', { limit: 26 }, /between 1 and 25/);
  await refused('search_radar', { limit: 1.5 }, /must be an integer/);
  await refused('search_radar', { limit: '5' }, /must be an integer/);
  await refused('search_radar', { offset: -1 }, /between 0/);
  await refused('search_radar', JSON.parse('{"__proto__": 1}'), /unknown argument/);
  await refused('read_article', {}, /missing required argument "slug"/);
  await refused('read_article', { slug: '../../index' }, /must be one of/);
  await refused('read_article', { slug: 'https://example.com/' }, /must be one of/);
  await refused('read_article', { slug: DATA.collection[0].slug, max_chars: 12001 }, /between 500 and 12000/);
  await refused('list_sections', { section: 'constructor' }, /must be one of/);
});

/* ---------- HTTP ---------- */

await test('malformed bodies', async () => {
  expectError(await post('{'), 400, -32700);
  expectError(await post(''), 400, -32700);
  expectError(await post([]), 400, -32600);
  expectError(await post('null'), 400, -32600);
  expectError(await post({ id: 1, method: 'ping' }), 400, -32600);
  expectError(await post({ jsonrpc: '2.0', id: null, method: 'ping' }), 400, -32600);
  expectError(await post({ jsonrpc: '2.0', id: 1, method: 'ping', params: [] }), 400, -32600);
  expectError(await post({ jsonrpc: '2.0', id: 1, result: {} }), 400, -32600);
});
await test('oversize body, declared length', async () => expectError(await post('"' + 'x'.repeat(17000) + '"'), 413, -32600));
await test('oversize body, chunked without a length', async () => {
  const body = new ReadableStream({
    start(c) {
      for (let i = 0; i < 20; i++) c.enqueue(new TextEncoder().encode('x'.repeat(1000)));
      c.close();
    },
  });
  const r = await fetch(MCP, { method: 'POST', duplex: 'half', body, headers: { 'Content-Type': 'application/json' } });
  assert.equal(r.status, 413);
});
await test('wrong Content-Type and Accept', async () => {
  expectError(await post('{}', { 'Content-Type': 'text/plain' }), 415, -32600);
  expectError(await post('{}', { Accept: 'text/html' }), 406, -32600);
});
await test('wrong verbs', async () => {
  for (const [method, headers] of [['GET', { Accept: 'text/event-stream' }], ['DELETE', { 'Mcp-Session-Id': 'x' }], ['PUT', {}], ['PATCH', {}]]) {
    const r = await fetch(MCP, { method, headers });
    assert.equal(r.status, 405, method);
    assert.match(r.headers.get('allow'), /POST/);
  }
});
await test('Origin and CORS', async () => {
  const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
  const H = { 'MCP-Protocol-Version': '2025-11-25' };
  for (const Origin of ['https://lonloop.com', 'http://localhost:6274']) {
    const r = await post(ping, { ...H, Origin });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), Origin);
  }
  for (const Origin of ['https://evil.example', 'null', 'https://lonloop.com.evil.example', 'http://lonloop.com', 'http://localhost.evil.example']) {
    const r = await post(ping, { ...H, Origin });
    assert.equal(r.status, 403, Origin);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  }
  const pre = (Origin) => fetch(MCP, { method: 'OPTIONS', headers: { Origin, 'Access-Control-Request-Method': 'POST' } });
  const ok = await pre('http://localhost:6274');
  assert.equal(ok.status, 204);
  assert.match(ok.headers.get('access-control-allow-headers'), /mcp-protocol-version.*mcp-method.*mcp-name/i);
  assert.equal((await pre('https://evil.example')).status, 403);
});
await test('the page and the endpoint coexist', async () => {
  const hop = await fetch(MCP, { redirect: 'manual', headers: { Accept: 'text/html' } });
  assert.ok([301, 302, 307, 308].includes(hop.status), String(hop.status));
  assert.equal(new URL(hop.headers.get('location'), BASE).pathname, '/mcp/');
  const page = await fetch(MCP + '/');
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  for (const t of TOOLS) assert.ok(html.includes(`<code>${t}</code>`), `${t} is not on the page`);
});
// Pages leaves functions/ out of a deployment; `wrangler pages dev` serves it, so only check a real one.
if (!/localhost|127\.0\.0\.1/.test(BASE)) {
  await test('the generated data file is not served', async () =>
    assert.equal((await fetch(BASE + '/functions/mcp-data.json')).status, 404));
}
if (args.includes('--burst')) {
  await test('overload brake', async () => {
    const codes = [];
    for (let i = 0; i < 260 && !codes.includes(429); i++) codes.push((await legacy('tools/call', { name: 'get_profile' })).status);
    assert.ok(codes.includes(429), 'never slowed down');
    assert.equal((await legacy('ping')).status, 200);
  });
}

console.log(`\n${passed} passed, ${failures.length} failed (${MCP}, data ${DATA.revision})`);
process.exit(failures.length ? 1 : 0);
