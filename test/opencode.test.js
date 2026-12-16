'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const REPO_ROOT_FWD = ROOT.replace(/\\/g, '/');

let pluginPromise;
function loadPlugin() {
  pluginPromise ??= import(pathToFileURL(path.join(ROOT, 'opencode', 'index.js')).href);
  return pluginPromise;
}

function makeEditor(store) {
  return {
    list: () => [...store.values()],
    get: (id) => store.get(id),
    add: (info) => store.set(info.id, { ...info }),
    update: (id, fn) => {
      const draft = store.get(id) ?? { id };
      fn(draft);
      store.set(id, draft);
    },
  };
}

async function setupPlugin(over = {}) {
  const { default: plugin } = await loadPlugin();
  const skills = new Map();
  const agents = new Map();
  const commands = new Map();
  const prompts = [];
  const hooks = {};
  const disposed = [];
  const sessions = new Map([['deal-session', { agent: 'deal-scout' }], ['other-session', { agent: 'other-agent' }]]);
  const ctx = {
    skill: {
      transform: async (cb) => {
        cb(makeEditor(skills));
        return { dispose: async () => {} };
      },
    },
    agent: {
      transform: async (cb) => {
        cb(makeEditor(agents));
        return { dispose: async () => {} };
      },
    },
    command: {
      transform: async (cb) => {
        cb({ add: (definition) => commands.set(definition.name, definition) });
        return { dispose: async () => {} };
      },
    },
    tool: {
      hook: async (name, cb) => {
        hooks[name] = cb;
        return { dispose: async () => disposed.push(name) };
      },
    },
    session: {
      get: async ({ sessionID }) => sessions.get(sessionID),
      prompt: async (input) => {
        prompts.push(input);
        return {};
      },
    },
    ...over,
  };
  if (over && over.session) ctx.session = over.session;
  const cleanup = await plugin.setup(ctx);
  return { plugin, ctx, skills, agents, commands, prompts, hooks, disposed, sessions, cleanup };
}

function parseStatic(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  assert.ok(m);
  return { head: m[1], body: m[2].trim() };
}

function parseStaticPermissions(head) {
  const block = head.match(/^permissions:\s*\r?\n((?:[ \t]+- .+\r?\n?)+)/m);
  assert.ok(block);
  return block[1]
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => {
      const m = l.match(/^- \{(.+)\}$/);
      assert.ok(m);
      const fields = {};
      for (const part of m[1].split(',')) {
        const idx = part.indexOf(':');
        fields[part.slice(0, idx).trim()] = part.slice(idx + 1).trim().replace(/^"|"$/g, '');
      }
      return { action: fields.action, resource: fields.resource, effect: fields.effect };
    });
}

test('setup registers skill, agent and scoped tool hooks without reading the registry', async () => {
  const oldBrowsers = process.env.DEAL_SCOUT_BROWSERS_DIR;
  const oldSites = process.env.DEAL_SCOUT_SITES_DIR;
  process.env.DEAL_SCOUT_BROWSERS_DIR = path.join(ROOT, 'does-not-exist-browsers');
  process.env.DEAL_SCOUT_SITES_DIR = path.join(ROOT, 'does-not-exist-sites');
  try {
    const { skills, agents, commands, hooks, disposed, cleanup } = await setupPlugin();
    assert.ok(skills.has('find-best-deal'));
    assert.ok(agents.has('deal-scout'));
    assert.ok(commands.has('find-best-deal'));
    assert.deepEqual(Object.keys(hooks).sort(), ['execute.after', 'execute.before']);
    assert.equal(typeof cleanup, 'function');
    cleanup();
    assert.deepEqual(disposed.sort(), ['execute.after', 'execute.before']);
  } finally {
    if (oldBrowsers === undefined) delete process.env.DEAL_SCOUT_BROWSERS_DIR;
    else process.env.DEAL_SCOUT_BROWSERS_DIR = oldBrowsers;
    if (oldSites === undefined) delete process.env.DEAL_SCOUT_SITES_DIR;
    else process.env.DEAL_SCOUT_SITES_DIR = oldSites;
  }
});

test('the find-best-deal slash command prompts the session to use the skill with its arguments', async () => {
  const { commands, prompts } = await setupPlugin();
  const command = commands.get('find-best-deal');
  assert.ok(command);
  await command.execute({ sessionID: 's1', prompt: { text: 'laptop under 50000' }, delivery: 'steer' });
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].sessionID, 's1');
  assert.equal(prompts[0].delivery, 'steer');
  assert.match(prompts[0].text, /find-best-deal skill/);
  assert.match(prompts[0].text, /laptop under 50000/);

  await command.execute({ sessionID: 's1', prompt: { text: '' }, delivery: 'queue' });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1].text, /Use the find-best-deal skill/);
  assert.equal(prompts[1].delivery, 'queue');
});

test('the registered skill substitutes the repo root and uses the foreground flat subagent', async () => {
  const { skills } = await setupPlugin();
  const skill = skills.get('find-best-deal');
  assert.equal(skill.id, 'find-best-deal');
  assert.equal(skill.name, 'find-best-deal');
  assert.equal(skill.path, path.join(ROOT, 'opencode', 'skills', 'find-best-deal', 'SKILL.md'));
  assert.equal(skill.autoinvoke, true);
  assert.match(skill.description, /Amazon\.in/);
  assert.ok(skill.content.includes(`${REPO_ROOT_FWD}/scripts/guard.js`));
  assert.ok(skill.content.includes(`${REPO_ROOT_FWD}/scripts/report.js`));
  assert.equal(skill.content.includes('${DEAL_SCOUT_ROOT}'), false);
  assert.match(skill.content, /`subagent`/);
  assert.match(skill.content, /background:\s*false/);
  assert.match(skill.content, /`deal-scout`/);
  assert.equal(skill.content.includes('${CLAUDE_PLUGIN_ROOT}'), false);
  assert.equal(skill.content.includes('claude-deal-scout:deal-scout'), false);
});

test('skill registration updates an existing id as well as adding a new one', async () => {
  const store = new Map([['find-best-deal', { id: 'find-best-deal', extra: 'kept' }]]);
  const { ctx } = await setupPlugin({
    skill: {
      transform: async (cb) => {
        cb(makeEditor(store));
        return { dispose: async () => {} };
      },
    },
  });
  assert.ok(ctx);
  const skill = store.get('find-best-deal');
  assert.equal(skill.extra, 'kept');
  assert.equal(skill.autoinvoke, true);
  assert.ok(skill.content.includes(`${REPO_ROOT_FWD}/scripts/guard.js`));
});

test('the registered agent is flat, subagent-mode, static-permissions verbatim, and model-independent', async () => {
  const { agents } = await setupPlugin();
  const agent = agents.get('deal-scout');
  const raw = fs.readFileSync(path.join(ROOT, 'opencode', 'agents', 'deal-scout.md'), 'utf8');
  const { head, body } = parseStatic(raw);
  assert.equal(agent.id, 'deal-scout');
  assert.equal(agent.name, 'deal-scout');
  assert.equal(agent.mode, 'subagent');
  assert.equal(agent.hidden, false);
  assert.equal(agent.system, body);
  assert.deepEqual(agent.permissions, parseStaticPermissions(head));
  assert.equal('model' in agent, false);
  assert.equal(/^model:/m.test(head), false);
});

test('execute.before scopes to deal-scout and enforces OpenCode tool and URL policy', async () => {
  const { hooks } = await setupPlugin();
  const pre = hooks['execute.before'];

  await assert.rejects(
    pre({ sessionID: 'deal-session', tool: 'chrome-devtools_click', input: {} }),
    /not in the read-only allow set/,
  );
  await assert.rejects(
    pre({ sessionID: 'deal-session', tool: 'chrome-devtools_navigate_page', input: { url: 'https://evil.example.com/x' } }),
    /not claimed by any site adapter/,
  );
  await pre({ sessionID: 'deal-session', tool: 'chrome-devtools_list_pages', input: {} });
  await pre({
    sessionID: 'deal-session',
    tool: 'chrome-devtools_navigate_page',
    input: { url: 'https://www.amazon.in/dp/B0XXXXXXXX' },
  });

  await pre({ sessionID: 'other-session', tool: 'chrome-devtools_click', input: {} });
  await pre({ sessionID: 'other-session', tool: 'chrome-devtools_navigate_page', input: { url: 'https://evil.example.com' } });
  await pre({ tool: 'chrome-devtools_click', input: {} });
});

test('registry loading happens after the scope gate and reads env per call', async () => {
  const oldBrowsers = process.env.DEAL_SCOUT_BROWSERS_DIR;
  const { hooks } = await setupPlugin();
  process.env.DEAL_SCOUT_BROWSERS_DIR = path.join(ROOT, 'does-not-exist-browsers');
  try {
    await hooks['execute.before']({ sessionID: 'other-session', tool: 'chrome-devtools_click', input: {} });
    await assert.rejects(
      hooks['execute.before']({ sessionID: 'deal-session', tool: 'chrome-devtools_list_pages', input: {} }),
      /ENOENT|no such file/i,
    );
    delete process.env.DEAL_SCOUT_BROWSERS_DIR;
    await hooks['execute.before']({ sessionID: 'deal-session', tool: 'chrome-devtools_list_pages', input: {} });
  } finally {
    if (oldBrowsers === undefined) delete process.env.DEAL_SCOUT_BROWSERS_DIR;
    else process.env.DEAL_SCOUT_BROWSERS_DIR = oldBrowsers;
  }
});

test('execute.after blocks off-allowlist landings for deal-scout and skips page-text tools', async () => {
  const { hooks } = await setupPlugin();
  const post = hooks['execute.after'];

  await assert.rejects(
    post({
      sessionID: 'deal-session',
      tool: 'chrome-devtools_navigate_page',
      result: { content: [{ type: 'text', text: '## Pages\n1: Promo (https://ad.example.com/promo) [selected]' }] },
    }),
    /not on the allowlist/,
  );
  await post({
    sessionID: 'deal-session',
    tool: 'chrome-devtools_navigate_page',
    result: { content: [{ type: 'text', text: '## Pages\n1: Amazon.in : phone (https://www.amazon.in/s?k=phone) [selected]' }] },
  });
  await post({
    sessionID: 'deal-session',
    tool: 'chrome-devtools_take_snapshot',
    result: { content: [{ type: 'text', text: 'uid=1_3 link "sponsored" url="https://ad.example.com/promo"' }] },
  });
  await post({
    sessionID: 'other-session',
    tool: 'chrome-devtools_navigate_page',
    result: { url: 'https://ad.example.com/promo' },
  });
});

test('session lookup failures and absent session APIs leave tools untouched (R13 fail-open scope)', async () => {
  const cases = [
    { session: { get: async () => undefined } },
    { session: {} },
    { session: { get: 'not-a-function' } },
    { session: { get: async () => { throw new Error('lookup failed'); } } },
  ];
  for (const over of cases) {
    const { hooks } = await setupPlugin(over);
    await hooks['execute.before']({ sessionID: 'deal-session', tool: 'chrome-devtools_click', input: {} });
    await hooks['execute.before']({ sessionID: 'deal-session', tool: 'chrome-devtools_navigate_page', input: { url: 'https://evil.example.com' } });
  }
  const { hooks } = await setupPlugin();
  await hooks['execute.before']({ tool: 'chrome-devtools_click', input: {} });
});

test('DS-4 metadata pin: renamed manifests, package and setup describe both harnesses', async () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'));
  const market = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'marketplace.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const openPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'opencode', 'package.json'), 'utf8'));
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8'));

  assert.equal(plugin.name, 'agentic-deal-scout');
  assert.equal(plugin.version, '0.2.1');
  assert.match(plugin.description, /Claude Code and OpenCode/);
  assert.equal(market.name, 'agentic-deal-scout');
  assert.equal(market.plugins[0].name, 'agentic-deal-scout');
  assert.match(market.description, /Claude Code and OpenCode/);
  assert.match(market.plugins[0].description, /Claude Code and OpenCode/);
  assert.equal(pkg.name, 'agentic-deal-scout');
  assert.equal(pkg.version, '0.2.1');
  assert.match(pkg.description, /Claude Code and OpenCode/);
  assert.equal(openPkg.name, 'opencode-agentic-deal-scout');
  assert.equal(openPkg.version, '0.2.1');
  assert.equal(openPkg.type, 'module');
  assert.equal(openPkg.exports['.'], './index.js');
  assert.match(hooks.description, /agentic-deal-scout/);
  assert.match(hooks.description, /agentic-deal-scout:deal-scout/);
});
