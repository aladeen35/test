// The clock of the company. GitHub runs "every 20 minutes" schedules hours apart, so
// the news site and the dashboard's own data went stale. Cloudflare wakes this Worker
// every 10 minutes on time (crons in wrangler.toml); it starts the GitHub workflow of
// each job that is due. The workflows keep their own schedule as a backup.
//
// Secret AUTOMATION_GH_TOKEN: fine-grained token for the repositories below, with
// "Actions: read and write" only. Without it nothing is started and the task board
// says so. It never leaves the Worker and is never logged.
// KV (AMEER): automation {at, ok, reason, jobs: {<id>: {sent, age, status}}}

export const JOBS = [
  {
    id: "news", repo: "aladeen35/albushra-news", workflow: "pages.yml", minutes: 20,
    // the interval the owner picks in the news admin page
    every: async () => (await getJson("https://raw.githubusercontent.com/aladeen35/albushra-news/main/content/settings.json"))?.fetch_minutes,
    updated: async () => (await getJson("https://aladeen35.github.io/albushra-news/data/meta.json"))?.last_updated,
  },
  {
    id: "dashboard", repo: "aladeen35/test", workflow: "ameer.yml", minutes: 30,
    updated: async (env) => (await env.AMEER.get("snapshot", { type: "json" }))?.receivedAt,
  },
];

async function getJson(url) {
  try {
    const r = await fetch(`${url}?t=${Math.floor(Date.now() / 6e4)}`, { headers: { "user-agent": "albushra-router" }, signal: AbortSignal.timeout(10_000) });
    return r.ok ? await r.json() : null;
  } catch (e) {
    return null;
  }
}
const minutesSince = (iso, now) => (iso && !isNaN(new Date(iso)) ? (now - new Date(iso).getTime()) / 6e4 : Infinity);

export async function heartbeat(env, now = Date.now()) {
  if (!env.AMEER) return null;
  const prev = (await env.AMEER.get("automation", { type: "json" })) || {};
  const state = { at: new Date(now).toISOString(), ok: true, reason: "", jobs: {} };
  await Promise.all(JOBS.map(async (job) => {
    const was = prev.jobs?.[job.id] || {};
    const [picked, updated] = await Promise.all([job.every ? job.every() : null, job.updated(env)]);
    const every = Number(picked) >= 10 && Number(picked) <= 360 ? Number(picked) : job.minutes;
    const age = minutesSince(updated, now);
    const me = (state.jobs[job.id] = { every, updated: updated || null, sent: was.sent || null, status: was.status ?? null });
    // due by the time since the last start; the data's age only stops a double start
    // right after someone else (the backup schedule, an editor's save) refreshed it
    if (!env.AUTOMATION_GH_TOKEN || minutesSince(was.sent, now) < every - 2 || age < every / 2) return;
    me.sent = state.at;
    try {
      const r = await fetch(`https://api.github.com/repos/${job.repo}/actions/workflows/${job.workflow}/dispatches`, {
        method: "POST", signal: AbortSignal.timeout(15_000),
        headers: { authorization: `Bearer ${env.AUTOMATION_GH_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "albushra-router", "content-type": "application/json" },
        body: JSON.stringify({ ref: "main" }),
      });
      me.status = r.status;
    } catch (e) {
      me.status = 0;
    }
  }));
  const st = Object.values(state.jobs).map((x) => x.status);
  if (!env.AUTOMATION_GH_TOKEN) Object.assign(state, { ok: false, reason: "no_token" });
  else if (st.some((s) => s === 401 || s === 403 || s === 404)) Object.assign(state, { ok: false, reason: "bad_token" });
  else if (st.some((s) => s != null && (s < 200 || s > 299))) Object.assign(state, { ok: false, reason: "failed" });
  await env.AMEER.put("automation", JSON.stringify(state));
  return state;
}
