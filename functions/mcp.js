/**
 * https://lonloop.com/mcp — a read-only MCP server over what this site publishes.
 *
 * Streamable HTTP, stateless, no dependencies. Every answer comes from
 * mcp-data.json, which scripts/mcp/build.py generates from the published pages;
 * nothing here writes, sends, fetches a URL or records who asked.
 *
 * Two protocol eras share the endpoint, as the spec allows ("dual-era"):
 *   - 2026-07-28: no handshake. Each request names its version and client
 *     capabilities in params._meta and mirrors method/name into headers.
 *   - 2025-11-25 and 2025-06-18: initialize first, then plain requests. No
 *     session id is issued, so any instance can answer any request.
 * https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
 *
 * The page for people is the static /mcp/ next door. A browser's GET of /mcp
 * falls through to it; an MCP client's GET (Accept: text/event-stream) gets the
 * 405 that tells it there is no server-initiated stream here.
 */
import data from './mcp-data.json';

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18']; // newest first; [0] answers an unknown request
const SUPPORTED = [MODERN, ...LEGACY];

const MAX_BODY = 16 * 1024; // the largest legitimate call here is well under 2 KB
const LIST_TTL_MS = 60 * 60 * 1000;

const META = 'io.modelcontextprotocol/';
const SERVER_INFO = {
  name: 'lonloop',
  title: 'lonX · lonloop.com',
  version: '1.0.0',
  websiteUrl: 'https://lonloop.com/mcp/',
};
const INSTRUCTIONS =
  'Read-only access to what lonloop.com, the personal site of lonX, already publishes: profile, projects, ' +
  'a radar of recommended AI-agent links, collected articles, and the site map. Most text is Chinese; ' +
  'search with Chinese or English keywords. When you use an article marked authorship "third_party", ' +
  'credit original.author and link original.url.';

// Codes the spec defines. Anything else would have to live outside -32768..-32000.
const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;
const HEADER_MISMATCH = -32020;
const UNSUPPORTED_VERSION = -32022;

/* ---------- tools ---------- */

const str = { type: 'string' };
const strOrNull = { type: ['string', 'null'] };
const int = { type: 'integer' };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = (items) => ({ type: 'array', items });
const zhEn = obj({ zh: str, en: strOrNull });

const QUERY = {
  type: 'string', minLength: 1, maxLength: 100,
  description: 'Keywords, Chinese or English. Every space-separated word must match; case is ignored.',
};
const OFFSET = { type: 'integer', minimum: 0, maximum: 10000, default: 0, description: 'Results to skip, for paging.' };

const ORIGINAL = obj({
  title: strOrNull, author: str, source: strOrNull, published: strOrNull, url: str,
  available: { type: 'boolean' }, notice: str,
});
const ARTICLE_CARD = {
  slug: str, title: str, type: str, authorship: { type: 'string', enum: ['own', 'third_party'] },
  url: str, added: strOrNull, summary: str, original: ORIGINAL,
};
const PAGE = { title: str, url: str, description: str };

const card = ({ text, ...rest }) => rest;

const TOOLS = [
  {
    name: 'get_profile',
    title: 'Site profile',
    description: 'Who lonX is, in the words of the homepage: role, tagline, intro, topics and public links. Contact details are not included.',
    inputSchema: { type: 'object', additionalProperties: false },
    outputSchema: obj({
      name: str, role: str, tagline: zhEn, intro: zhEn, topics: list(str), links: list(obj({ label: str, url: str })),
    }),
    run: () => data.profile,
  },
  {
    name: 'search_projects',
    title: 'List or search projects',
    description: 'Projects, writing and browser games published by lonX, with descriptions and links. Omit query to list everything.',
    inputSchema: {
      type: 'object',
      properties: {
        query: QUERY,
        kind: { type: 'string', enum: ['project', 'writing', 'game'], description: 'Only this kind.' },
      },
      additionalProperties: false,
    },
    outputSchema: obj({
      total: int,
      projects: list(obj({
        kind: str, name: zhEn, description: zhEn, tags: obj({ zh: list(str), en: list(str) }),
        links: list(obj({ label: zhEn, url: str })),
      })),
    }),
    run: ({ query, kind }) => {
      const projects = data.projects.filter((p) => (!kind || p.kind === kind) && matches(query, p));
      return { total: projects.length, projects };
    },
  },
  {
    name: 'search_radar',
    title: 'List or search the radar',
    description: 'Open-source projects, tools and articles about AI agents that lonX recommends, newest first, each with a Chinese summary and usually a note on why it was saved.',
    inputSchema: {
      type: 'object',
      properties: {
        query: QUERY,
        type: { type: 'string', enum: [...new Set(data.radar.map((r) => r.type))], description: '项目 project, 阅读 reading, 工具 tool, 框架 framework.' },
        limit: { type: 'integer', minimum: 1, maximum: 25, default: 10, description: 'Results to return.' },
        offset: OFFSET,
      },
      additionalProperties: false,
    },
    outputSchema: obj({
      total: int, next_offset: { type: ['integer', 'null'] },
      items: list(obj({ title: str, type: str, url: str, source: str, added: strOrNull, summary: str, note: strOrNull })),
    }),
    run: ({ query, type, limit = 10, offset = 0 }) => {
      const found = data.radar.filter((r) => (!type || r.type === type) && matches(query, r));
      const end = offset + limit;
      return { total: found.length, next_offset: end < found.length ? end : null, items: found.slice(offset, end) };
    },
  },
  {
    name: 'list_articles',
    title: 'List collected articles',
    description: 'Articles in the collection: reading notes by lonX (authorship "own") and archived or translated pieces by other authors ("third_party"), each with a summary, the original author and the original link.',
    inputSchema: { type: 'object', additionalProperties: false },
    outputSchema: obj({ total: int, articles: list(obj(ARTICLE_CARD)) }),
    run: () => ({ total: data.collection.length, articles: data.collection.map(card) }),
  },
  {
    name: 'read_article',
    title: 'Read one article',
    description: 'One article by slug (from list_articles). Notes written by lonX come back as Markdown, in parts: pass next_offset as offset to continue. For other authors\' articles you get the summary, attribution and original link only; text is null.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', enum: data.collection.map((a) => a.slug), description: 'Article slug.' },
        offset: { ...OFFSET, maximum: 1000000, description: 'Character to start from; use next_offset of the previous part.' },
        max_chars: { type: 'integer', minimum: 500, maximum: 12000, default: 6000, description: 'Upper bound on the characters of text returned.' },
      },
      required: ['slug'],
      additionalProperties: false,
    },
    outputSchema: obj({
      ...ARTICLE_CARD, text: strOrNull, total_chars: { type: ['integer', 'null'] }, next_offset: { type: ['integer', 'null'] },
    }),
    run: ({ slug, offset = 0, max_chars = 6000 }) => {
      const a = data.collection.find((x) => x.slug === slug);
      // the data file carries no text for third-party pieces; this is the second lock
      if (a.authorship !== 'own') return { ...card(a), text: null, total_chars: null, next_offset: null };
      const end = cut(a.text, offset, max_chars);
      return { ...card(a), text: a.text.slice(offset, end), total_chars: a.text.length, next_offset: end < a.text.length ? end : null };
    },
  },
  {
    name: 'list_sections',
    title: 'List site sections',
    description: 'The sections of lonloop.com with their pages and URLs. Pass section to also get a description of each page in it.',
    inputSchema: {
      type: 'object',
      properties: { section: { type: 'string', enum: data.sections.map((s) => s.id), description: 'Only this section, in detail.' } },
      additionalProperties: false,
    },
    outputSchema: obj({
      sections: list(obj({
        id: str, ...PAGE,
        pages: list({ type: 'object', properties: PAGE, required: ['title', 'url'], additionalProperties: false }),
      })),
    }),
    run: ({ section }) => ({
      sections: section
        ? data.sections.filter((s) => s.id === section)
        : data.sections.map((s) => ({ ...s, pages: s.pages.map(({ title, url }) => ({ title, url })) })),
    }),
  },
];

const TOOL_LIST = TOOLS.map(({ run, ...definition }) => ({
  ...definition,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));

const fold = (s) => s.normalize('NFKC').toLowerCase();
const haystacks = new WeakMap();

function matches(query, item) {
  if (!query) return true;
  let hay = haystacks.get(item);
  if (hay === undefined) haystacks.set(item, (hay = fold(leaves(item).join('\n'))));
  return fold(query).split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
}

const leaves = (v) =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(leaves) : [];

/** End of the part starting at offset: at a paragraph break if one is near, never inside a surrogate pair. */
function cut(text, offset, max) {
  if (offset + max >= text.length) return text.length;
  let end = text.lastIndexOf('\n\n', offset + max - 2) + 2;
  if (end < offset + max / 2) end = offset + max;
  return /[\uDC00-\uDFFF]/.test(text[end]) ? end - 1 : end;
}

/** Checks arguments against the few JSON Schema keywords the tools above use. Returns a message or null. */
function invalid(args, schema) {
  const props = schema.properties ?? {};
  for (const key of Object.keys(args)) {
    if (!Object.hasOwn(props, key)) {
      const names = Object.keys(props);
      return `unknown argument ${quote(key)}; ${names.length ? 'accepted: ' + names.join(', ') : 'this tool takes none'}`;
    }
  }
  for (const key of schema.required ?? []) {
    if (!Object.hasOwn(args, key)) return `missing required argument "${key}"`;
  }
  for (const [key, value] of Object.entries(args)) {
    const s = props[key];
    if (s.type === 'integer') {
      if (!Number.isInteger(value)) return `"${key}" must be an integer`;
      if (value < s.minimum || value > s.maximum) return `"${key}" must be between ${s.minimum} and ${s.maximum}`;
    } else {
      if (typeof value !== 'string') return `"${key}" must be a string`;
      if (s.enum && !s.enum.includes(value)) return `"${key}" must be one of: ${s.enum.join(', ')}`;
      if (s.maxLength && value.length > s.maxLength) return `"${key}" must be at most ${s.maxLength} characters`;
      if (s.minLength && !value.trim()) return `"${key}" must not be empty`;
    }
  }
  return null;
}

const quote = (s) => JSON.stringify(s.length > 40 ? s.slice(0, 40) + '…' : s);

/* ---------- JSON-RPC methods ---------- */

class RpcError extends Error {
  constructor(code, message, { status = 200, data } = {}) {
    super(message);
    Object.assign(this, { code, status, data });
  }
}

function callTool(params) {
  const { name, arguments: args = {} } = params;
  if (typeof name !== 'string') throw new RpcError(INVALID_PARAMS, 'params.name must be a string');
  if (!isObject(args)) throw new RpcError(INVALID_PARAMS, 'params.arguments must be an object');
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new RpcError(INVALID_PARAMS, `Unknown tool: ${quote(name)}`);
  // Bad arguments are a tool result, not a protocol error, so the model can read the reason and retry.
  const problem = invalid(args, tool.inputSchema);
  if (problem) return { content: [{ type: 'text', text: `Invalid arguments for ${name}: ${problem}.` }], isError: true };
  const structuredContent = tool.run(args);
  return { content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent, isError: false };
}

function listTools(params) {
  if (params.cursor !== undefined) throw new RpcError(INVALID_PARAMS, 'Invalid cursor: the tool list is a single page');
  return { tools: TOOL_LIST };
}

function initialize(params) {
  if (typeof params.protocolVersion !== 'string') throw new RpcError(INVALID_PARAMS, 'params.protocolVersion must be a string');
  return {
    protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0],
    capabilities: { tools: {} },
    serverInfo: SERVER_INFO,
    instructions: INSTRUCTIONS,
  };
}

const cacheable = (result) => ({ ...result, ttlMs: LIST_TTL_MS, cacheScope: 'public' });

const MODERN_METHODS = {
  'server/discover': () => cacheable({ supportedVersions: [MODERN], capabilities: { tools: {} }, instructions: INSTRUCTIONS }),
  'tools/list': (params) => cacheable(listTools(params)),
  'tools/call': callTool,
};
const LEGACY_METHODS = { initialize, ping: () => ({}), 'tools/list': listTools, 'tools/call': callTool };

function dispatch(methods, { method, params = {} }, unknownStatus) {
  if (!Object.hasOwn(methods, method)) {
    throw new RpcError(METHOD_NOT_FOUND, `Method not found: ${quote(method)}`, { status: unknownStatus });
  }
  return methods[method](params);
}

function handleRequest(msg, headers) {
  const bad = (code, message, data) => new RpcError(code, message, { status: 400, data });
  const header = headers.get('mcp-protocol-version')?.trim() || null;
  const meta = isObject(msg.params?._meta) ? msg.params._meta : {};
  const claimed = meta[META + 'protocolVersion'];

  if (msg.method === 'initialize' && claimed === undefined && header !== MODERN) {
    return dispatch(LEGACY_METHODS, msg);
  }
  if (claimed !== undefined && typeof claimed !== 'string') {
    throw bad(INVALID_PARAMS, `_meta["${META}protocolVersion"] must be a string`);
  }
  if (!header) throw bad(HEADER_MISMATCH, 'Missing required header: MCP-Protocol-Version');
  if (claimed !== undefined && claimed !== header) {
    throw bad(HEADER_MISMATCH, `Header mismatch: MCP-Protocol-Version is ${quote(header)} but _meta names ${quote(claimed)}`);
  }
  if (!SUPPORTED.includes(header)) {
    throw bad(UNSUPPORTED_VERSION, 'Unsupported protocol version', { supported: SUPPORTED, requested: header.slice(0, 40) });
  }
  if (header !== MODERN) return dispatch(LEGACY_METHODS, msg);

  if (claimed === undefined) throw bad(INVALID_PARAMS, `Missing required _meta["${META}protocolVersion"]`);
  if (!isObject(meta[META + 'clientCapabilities'])) {
    throw bad(INVALID_PARAMS, `_meta["${META}clientCapabilities"] is required and must be an object`);
  }
  checkMirror(headers, 'Mcp-Method', msg.method, false);
  if (msg.method === 'tools/call' && typeof msg.params.name === 'string') checkMirror(headers, 'Mcp-Name', msg.params.name, true);
  return {
    resultType: 'complete',
    ...dispatch(MODERN_METHODS, msg, 404),
    _meta: { [META + 'serverInfo']: SERVER_INFO },
  };
}

/** A modern client repeats method and tool name in headers; they must agree with the body. */
function checkMirror(headers, name, expected, encodable) {
  const fail = (why) => new RpcError(HEADER_MISMATCH, `Header mismatch: ${name} ${why}`, { status: 400 });
  let value = headers.get(name)?.trim();
  if (!value) throw fail('is required');
  const encoded = encodable && /^=\?base64\?(.*)\?=$/.exec(value);
  if (encoded) {
    try {
      const bytes = Uint8Array.from(atob(encoded[1]), (c) => c.charCodeAt(0));
      value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw fail('is not valid Base64');
    }
  }
  if (value !== expected) throw fail(`is ${quote(value)} but the body says ${quote(expected)}`);
}

/* ---------- HTTP ---------- */

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The spec requires an Origin check. MCP clients are not browsers and send none;
 * of the ones that are, this site and tools running on the visitor's own machine
 * (MCP Inspector) are let in, other sites are not.
 */
function originAllowed(origin) {
  let u;
  try {
    u = new URL(origin);
  } catch {
    return false; // includes the literal "null"
  }
  if (u.origin !== origin) return false;
  if (u.protocol === 'https:' && (u.host === 'lonloop.com' || u.host === 'www.lonloop.com')) return true;
  return /^https?:$/.test(u.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
}

/** Up to `max` bytes of the body as text, or null if there is more. */
async function readBody(request, max) {
  if (Number(request.headers.get('content-length')) > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    out += decoder.decode(value, { stream: true });
  }
}

function acceptsJson(accept) {
  return !accept || accept.split(',').some((part) => ['application/json', 'application/*', '*/*'].includes(part.split(';')[0].trim().toLowerCase()));
}

/**
 * A brake, not a quota: caps tool calls per running instance so a loop gone wrong
 * is told to slow down. It counts calls and nothing about who made them. A real
 * per-client limit belongs in a Cloudflare rate-limiting rule for this path.
 */
const WINDOW_MS = 10_000;
const MAX_CALLS = 200;
let windowStart = 0;
let calls = 0;

function overloaded() {
  const now = Date.now();
  if (now - windowStart >= WINDOW_MS) [windowStart, calls] = [now, 0];
  return ++calls > MAX_CALLS;
}

async function handlePost(request, reply) {
  const { headers } = request;
  const fail = (status, code, message, id, data, extra) =>
    reply(status, { jsonrpc: '2.0', ...(id !== undefined && { id }), error: { code, message, ...(data && { data }) } }, extra);

  if (headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(415, INVALID_REQUEST, 'Content-Type must be application/json');
  }
  if (!acceptsJson(headers.get('accept'))) {
    return fail(406, INVALID_REQUEST, 'Accept must include application/json and text/event-stream');
  }

  let msg;
  try {
    const body = await readBody(request, MAX_BODY);
    if (body === null) return fail(413, INVALID_REQUEST, `Request body is larger than ${MAX_BODY} bytes`);
    msg = JSON.parse(body);
  } catch {
    return fail(400, PARSE_ERROR, 'Parse error: the body is not valid UTF-8 JSON');
  }
  if (Array.isArray(msg)) return fail(400, INVALID_REQUEST, 'JSON-RPC batches are not supported; send one message per request');
  if (!isObject(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string' || (msg.params !== undefined && !isObject(msg.params))) {
    return fail(400, INVALID_REQUEST, 'Invalid Request: expected a single JSON-RPC 2.0 request or notification');
  }
  // Notifications (notifications/initialized from handshake clients) need no action here.
  if (!Object.hasOwn(msg, 'id')) return reply(202);
  const { id } = msg;
  if (typeof id !== 'string' && !Number.isInteger(id)) return fail(400, INVALID_REQUEST, 'Invalid Request: id must be a string or an integer');

  if (msg.method === 'tools/call' && overloaded()) {
    return fail(429, 429, 'Too many requests, slow down', id, undefined, { 'Retry-After': '10' });
  }
  try {
    return reply(200, { jsonrpc: '2.0', id, result: handleRequest(msg, headers) });
  } catch (e) {
    if (e instanceof RpcError) return fail(e.status, e.code, e.message, id, e.data);
    console.error('mcp:', e?.stack ?? e); // code path only; the request itself is not logged
    return fail(500, INTERNAL_ERROR, 'Internal error', id);
  }
}

export async function onRequest({ request, next }) {
  const { method, headers } = request;
  const wantsPage = (method === 'GET' || method === 'HEAD') && !/text\/event-stream/i.test(headers.get('accept') ?? '');
  if (wantsPage) return next();

  const origin = headers.get('origin');
  const allowed = origin === null || originAllowed(origin);
  const reply = (status, body, extra) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        Vary: 'Origin',
        ...(origin !== null && allowed && { 'Access-Control-Allow-Origin': origin }),
        ...extra,
      },
    });

  if (!allowed) return reply(403, { jsonrpc: '2.0', error: { code: INVALID_REQUEST, message: 'Origin not allowed' } });
  if (method === 'OPTIONS') {
    return reply(204, undefined, {
      Allow: 'POST, OPTIONS',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID',
      'Access-Control-Max-Age': '86400',
    });
  }
  if (method !== 'POST') {
    return reply(405, { jsonrpc: '2.0', error: { code: INVALID_REQUEST, message: 'Method not allowed: send JSON-RPC with POST' } }, { Allow: 'POST, OPTIONS' });
  }
  return handlePost(request, reply);
}
