import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { evaluatePre, evaluatePost } = require("../scripts/guard.js");
const { loadBrowsers, loadSites } = require("../scripts/policy.js");

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL_PATH = path.join(REPO_ROOT, "opencode", "skills", "find-best-deal", "SKILL.md");
const AGENT_PATH = path.join(REPO_ROOT, "opencode", "agents", "deal-scout.md");
const SCOPE_AGENT = "deal-scout";

function splitFrontmatter(md) {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new Error("missing YAML frontmatter");
  return { head: match[1], body: match[2].trim() };
}

function scalar(head, key) {
  const line = head.match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
  if (!line) return undefined;
  return line[1].trim().replace(/^"|"$/g, "");
}

function parsePermissions(head) {
  const block = head.match(/^permissions:\s*\r?\n((?:[ \t]+- .+\r?\n?)+)/m);
  if (!block) throw new Error("missing permissions block");
  return block[1]
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => {
      const m = line.match(/^- \{(.+)\}$/);
      if (!m) throw new Error(`invalid permission line: ${line}`);
      const fields = {};
      for (const part of m[1].split(",")) {
        const idx = part.indexOf(":");
        if (idx <= 0) throw new Error(`invalid permission field: ${part}`);
        fields[part.slice(0, idx).trim()] = part.slice(idx + 1).trim().replace(/^"|"$/g, "");
      }
      return { action: fields.action, resource: fields.resource, effect: fields.effect };
    });
}

function loadSkillForRegistration() {
  const md = fs.readFileSync(SKILL_PATH, "utf8");
  const { head, body } = splitFrontmatter(md);
  return {
    id: "find-best-deal",
    name: scalar(head, "name") || "find-best-deal",
    description: scalar(head, "description") || "",
    path: SKILL_PATH,
    content: body.replaceAll("${DEAL_SCOUT_ROOT}", REPO_ROOT.replace(/\\/g, "/")),
    autoinvoke: true,
  };
}

function loadAgentForRegistration() {
  const md = fs.readFileSync(AGENT_PATH, "utf8");
  const { head, body } = splitFrontmatter(md);
  return {
    id: SCOPE_AGENT,
    name: scalar(head, "name") || SCOPE_AGENT,
    description: scalar(head, "description") || "",
    mode: scalar(head, "mode") || "subagent",
    hidden: false,
    system: body,
    permissions: parsePermissions(head),
  };
}

async function sessionAgent(ctx, event) {
  const sessionID = event?.sessionID || event?.session?.id;
  if (!sessionID || typeof ctx.session?.get !== "function") return undefined;
  try {
    return (await ctx.session.get({ sessionID }))?.agent;
  } catch {
    return undefined;
  }
}

function registryDirs() {
  return {
    sitesDir: process.env.DEAL_SCOUT_SITES_DIR || path.join(REPO_ROOT, "sites"),
    browsersDir: process.env.DEAL_SCOUT_BROWSERS_DIR || path.join(REPO_ROOT, "browsers"),
  };
}

function blockReason(outcome) {
  const reason = String(outcome?.stderr || "").trim().replace(/^deal-scout guard:\s*/, "");
  return reason || "blocked by deal-scout guard";
}

export default {
  id: "deal-scout",
  async setup(ctx) {
    const skill = loadSkillForRegistration();
    await ctx.skill.transform((editor) => {
      if (editor.get && editor.get(skill.id)) editor.update(skill.id, (draft) => Object.assign(draft, skill));
      else editor.add(skill);
    });

    const agent = loadAgentForRegistration();
    await ctx.agent.transform((editor) => {
      editor.update(agent.id, (draft) => Object.assign(draft, agent));
    });

    await ctx.command.transform((editor) => {
      editor.add({
        name: "find-best-deal",
        description: "Find the best product and best deal across Amazon.in and Flipkart (read-only).",
        execute: async ({ sessionID, prompt, delivery }) => {
          const args = String(prompt?.text || "").trim();
          const text = args
            ? `Use the find-best-deal skill to handle this shopping request:\n\n${args}`
            : "Use the find-best-deal skill to find the best product and best deal.";
          await ctx.session.prompt({ ...prompt, sessionID, text, delivery });
        },
      });
    });

    const before = await ctx.tool.hook("execute.before", async (event) => {
      if ((await sessionAgent(ctx, event)) !== SCOPE_AGENT) return;
      const { sitesDir, browsersDir } = registryDirs();
      const outcome = evaluatePre(
        { tool_name: event?.tool, tool_input: event?.input ?? {} },
        loadSites(sitesDir),
        loadBrowsers(browsersDir),
      );
      if (outcome.code === 2) throw new Error(blockReason(outcome));
    });

    const after = await ctx.tool.hook("execute.after", async (event) => {
      if ((await sessionAgent(ctx, event)) !== SCOPE_AGENT) return;
      const { sitesDir, browsersDir } = registryDirs();
      const outcome = evaluatePost(
        { tool_name: event?.tool, tool_response: event?.result ?? event?.error },
        loadSites(sitesDir),
        loadBrowsers(browsersDir),
      );
      let decision;
      try {
        decision = JSON.parse(outcome.stdout || "{}");
      } catch {
        decision = undefined;
      }
      if (decision?.decision === "block") throw new Error(decision.reason || "blocked by deal-scout guard");
    });

    const registrations = [before, after].filter(Boolean);
    return () => {
      for (const registration of registrations) {
        try {
          void registration.dispose?.();
        } catch {
          // cleanup must not fail unload
        }
      }
    };
  },
};
