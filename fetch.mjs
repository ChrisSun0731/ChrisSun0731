#!/usr/bin/env node
// Refreshes data/github.json from the GitHub API: the contribution calendar
// for the last year and language bytes for the repositories listed in
// data/profile.json. Needs GITHUB_TOKEN (the workflow's own token is enough;
// a personal token in the PROFILE_TOKEN secret also counts private repos).
// Whatever cannot be fetched keeps its previous value.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data/github.json");
const profile = JSON.parse(readFileSync(join(ROOT, "data/profile.json"), "utf8"));
const previous = JSON.parse(readFileSync(OUT, "utf8"));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.error("GITHUB_TOKEN is not set");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${token}`, "User-Agent": "profile-charts", Accept: "application/vnd.github+json" };

async function contributions(login) {
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", { method: "POST", headers, body: JSON.stringify({ query, variables: { login } }) });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  return {
    source: "contributions",
    label: "Contributions in the last year",
    note: "GitHub contribution calendar",
    total: cal.totalContributions,
    start: days[0].date,
    counts: days.map((d) => d.contributionCount),
  };
}

async function languages(repos) {
  const bytes = {};
  const included = [];
  for (const repo of repos) {
    const res = await fetch(`https://api.github.com/repos/${repo}/languages`, { headers });
    if (!res.ok) {
      console.warn(`languages: skipped ${repo} (HTTP ${res.status})`);
      continue;
    }
    included.push(repo);
    for (const [lang, n] of Object.entries(await res.json())) bytes[lang] = (bytes[lang] || 0) + n;
  }
  if (!included.length) throw new Error("no repository could be read");
  return { source: "linguist", repos: included, note: `${included.length} project repos`, bytes };
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(new Date());
const data = { ...previous, generatedAt: new Date().toISOString(), today, login: profile.login };
try {
  data.activity = await contributions(profile.login);
} catch (e) {
  console.warn(`activity: kept previous data (${e.message})`);
}
try {
  data.languages = await languages(profile.languageRepos);
} catch (e) {
  console.warn(`languages: kept previous data (${e.message})`);
}

const text = JSON.stringify(data, null, 2).replace(/"counts": \[[^\]]*\]/, (m) => `"counts": [${JSON.parse(m.slice(10)).join(",")}]`);
writeFileSync(OUT, `${text}\n`);
console.log(`activity: ${data.activity.total} ${data.activity.source}; languages: ${data.languages.repos.join(", ")}`);
