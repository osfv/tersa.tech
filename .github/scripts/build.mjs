// Builds the site into _site/ and fills in the numbers on the home page.
// Run it with: node .github/scripts/build.mjs
//
// No number lives in the source. Each one comes from its API at build time.
// If an API is down, the build reuses the value the live site already shows.
// If that fails too, the fact stays hidden instead of showing a stale guess.

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "_site");
const REPO = "osfv/BraveDebloater";
const LIVE = "https://tersa.tech/";

const warn = (msg) => console.log(`${process.env.GITHUB_ACTIONS ? "::warning::" : "warning: "}${msg}`);

async function get(url, headers = {}) {
  const res = await fetch(url, {
    headers: { "user-agent": "tersa.tech-build", ...headers },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res;
}

const isStars = (n) => Number.isInteger(n) && n >= 0;
const isScore = (n) => typeof n === "number" && n >= 0 && n <= 10;
const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

async function fromApis() {
  const facts = {};
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  try {
    const repo = await (await get(`https://api.github.com/repos/${REPO}`, {
      accept: "application/vnd.github+json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    })).json();
    if (!isStars(repo.stargazers_count)) throw new Error("GitHub sent no star count");
    facts.stars = repo.stargazers_count;
  } catch (err) {
    warn(`Could not read the BraveDebloater star count (${err.message}).`);
  }
  try {
    const card = await (await get(`https://api.scorecard.dev/projects/github.com/${REPO}`, { accept: "application/json" })).json();
    if (!isScore(card.score)) throw new Error("Scorecard sent no score");
    facts.score = card.score;
    const day = String(card.date ?? "").slice(0, 10);
    if (isDay(day)) facts.scored = day;
  } catch (err) {
    warn(`Could not read the BraveDebloater Scorecard score (${err.message}).`);
  }
  return facts;
}

// What the published site shows right now, for the facts an API did not give us.
async function fromLiveSite() {
  const facts = {};
  try {
    const html = await (await get(LIVE)).text();
    const stars = Number(html.match(/\sdata-stars(?![\w-])[^>]*>([\d,]+)</)?.[1]?.replace(/,/g, ""));
    const score = Number(html.match(/\sdata-scorecard(?![\w-])[^>]*>(\d+(?:\.\d+)?)</)?.[1]);
    const scored = html.match(/\sdata-scorecard-date(?![\w-])[^>]*\sdatetime="([^"]*)"/)?.[1];
    if (isStars(stars)) facts.stars = stars;
    if (isScore(score)) facts.score = score;
    if (isDay(scored)) facts.scored = scored;
  } catch (err) {
    warn(`Could not read the published site either (${err.message}).`);
  }
  return facts;
}

// Replace exactly one match, or stop the build: a missing hook means the page changed under us.
function swap(html, pattern, replacement, what) {
  const hits = html.match(new RegExp(pattern.source, "g"))?.length ?? 0;
  if (hits !== 1) throw new Error(`Expected one ${what} in index.html, found ${hits}.`);
  return html.replace(pattern, replacement);
}
const setText = (html, attr, text) =>
  swap(html, new RegExp(String.raw`(<[a-z]+\b[^>]*\s${attr}(?![\w-])[^>]*>)[^<]*(</)`), `$1${text}$2`, attr);
const show = (html, fact) =>
  swap(html, new RegExp(String.raw`(\sdata-fact="${fact}")\s+hidden(?:="")?`), "$1", `hidden data-fact="${fact}"`);

// Everything in the repository ships except dotfiles, the README and build output.
const ships = (name) => !name.startsWith(".") && name !== "_site" && name !== "node_modules" && name !== "README.md";
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const name of readdirSync(root).filter(ships)) {
  cpSync(join(root, name), join(out, name), { recursive: true, filter: (src) => ships(basename(src)) });
}

const api = await fromApis();
const missing = ["stars", "score"].filter((key) => !(key in api));
const facts = missing.length ? { ...(await fromLiveSite()), ...api } : api;
// The date belongs to the score: never pair a fresh score with a date read off the live site.
if ("score" in api && !("scored" in api)) delete facts.scored;

const page = join(out, "index.html");
let html = readFileSync(page, "utf8");

if ("stars" in facts) {
  html = show(setText(html, "data-stars", facts.stars.toLocaleString("en-US")), "stars");
  console.log(`BraveDebloater: ${facts.stars} stars${"stars" in api ? "" : " (reused from the published site)"}`);
} else {
  warn("No star count available. The home page leaves it out.");
}

if ("score" in facts) {
  html = show(setText(html, "data-scorecard", facts.score.toFixed(1)), "scorecard");
  console.log(`BraveDebloater: Scorecard ${facts.score.toFixed(1)}/10${"score" in api ? "" : " (reused from the published site)"}`);
  if (facts.scored) {
    const shown = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${facts.scored}T00:00:00Z`));
    html = swap(html, /<time\b[^>]*\sdata-scorecard-date(?![\w-])[^>]*>[^<]*<\/time>/,
      `<time data-scorecard-date datetime="${facts.scored}">${shown}</time>`, "data-scorecard-date");
    html = show(html, "scorecard-date");
  }
} else {
  warn("No Scorecard score available. The home page leaves it out.");
}

writeFileSync(page, html);
console.log(`Built ${out}`);
