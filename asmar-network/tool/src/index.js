#!/usr/bin/env node
'use strict';
// asmar: inventory | plan | apply --phase=<n> [--dry-run|--apply] | report
//        oauth-url --channel=<key> | oauth-exchange --channel=<key>
const fs = require('fs');
const path = require('path');
const { CHANNELS, CHANNEL_KEYS } = require('./channels');
const { QuotaExceededError } = require('./api');

const ROOT = path.resolve(__dirname, '..', '..'); // asmar-network/

function parseArgs(argv) {
  const out = { _: [] };
  for (const a of argv) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    if (m) out[m[1]] = m[2] === undefined ? true : m[2];
    else out._.push(a);
  }
  return out;
}

function selectedChannels(args) {
  if (!args.channel || args.channel === 'all') return CHANNEL_KEYS;
  const keys = String(args.channel).split(',');
  for (const k of keys) if (!CHANNELS[k]) throw new Error(`unknown channel "${k}" (use ${CHANNEL_KEYS.join(', ')})`);
  return keys;
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

async function cmdInventory(args) {
  const { youtubeFor } = require('./auth');
  const { inventoryChannel } = require('./inventory');
  const outDir = path.resolve(args.out || path.join(ROOT, 'inventory'));
  const redact = args['include-non-public'] ? false : true;
  let failed = 0;
  for (const key of selectedChannels(args)) {
    const yt = youtubeFor(key);
    if (!yt) { console.log(`[${key}] skipped: ${CHANNELS[key].tokenEnv} is not set`); continue; }
    try {
      const inv = await inventoryChannel(yt, key, { redactNonPublic: redact });
      writeJson(path.join(outDir, `${key}.json`), inv);
      const c = inv.counts;
      console.log(`[${key}] ${inv.channel.title}: ${c.videos} videos, ${c.playlists} playlists, quota ${inv.quota.units} units`);
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        console.log(`[${key}] quota exceeded; stopping. Re-run after midnight Pacific time.`);
        return 2;
      }
      failed++;
      console.error(`[${key}] failed: ${err.message}`);
    }
  }
  return failed ? 1 : 0;
}

function loadInventories(dir) {
  const invs = [];
  const missing = [];
  for (const key of CHANNEL_KEYS) {
    const f = path.join(dir, `${key}.json`);
    if (fs.existsSync(f)) invs.push(JSON.parse(fs.readFileSync(f, 'utf8')));
    else missing.push(key);
  }
  return { invs, missing };
}

function cmdPlan(args) {
  const { buildMapping, toCsv, toSummary } = require('./plan');
  const inDir = path.resolve(args.in || path.join(ROOT, 'inventory'));
  const outDir = path.resolve(args.out || ROOT);
  const { invs, missing } = loadInventories(inDir);
  if (!invs.length) { console.error(`no inventory files in ${inDir}; run "inventory" first`); return 1; }
  const rows = buildMapping(invs);
  fs.mkdirSync(path.join(outDir, 'inventory'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'mapping.csv'), toCsv(rows));
  fs.writeFileSync(path.join(outDir, 'inventory', 'SUMMARY-AR.md'), toSummary(rows, invs, missing));
  const count = (a) => rows.filter((r) => r.action === a).length;
  console.log(`mapping.csv: ${rows.length} rows (keep ${count('keep')}, move ${count('move')}, review ${count('review')}, pause ${count('pause')})`);
  if (missing.length) console.log(`not inventoried: ${missing.join(', ')}`);
  return 0;
}

function cmdApply(args) {
  const phase = Number(args.phase);
  if (!phase) { console.error('apply needs --phase=<n>'); return 1; }
  const live = Boolean(args.apply) && !args['dry-run'];
  if (phase === 1) { console.log('Phase 1 is read-only: use "inventory" and "plan".'); return 0; }
  // Phases 2+ are built only after the owner approves mapping.csv.
  console.error(`Phase ${phase} is not implemented yet. It is blocked until the owner approves mapping.csv.${live ? ' Nothing was changed.' : ''}`);
  return 1;
}

function cmdReport(args) {
  const inDir = path.resolve(args.in || path.join(ROOT, 'inventory'));
  const { invs, missing } = loadInventories(inDir);
  for (const inv of invs) {
    const c = inv.channel; const n = inv.counts;
    console.log(`${inv.channel_key}\t${c.title}\t${c.handle}\tsubs=${c.subscribers ?? 'hidden'}\tvideos=${n.videos}\tplaylists=${n.playlists}\tgenerated=${inv.generated_at}`);
  }
  for (const k of missing) console.log(`${k}\t(not inventoried)`);
  return 0;
}

function cmdOauthUrl(args) {
  const { SCOPES, REDIRECT_URI } = require('./auth');
  const key = args.channel;
  if (!CHANNELS[key]) { console.error('need --channel=asmar|minbar|edu'); return 1; }
  const id = process.env.YT_CLIENT_ID;
  if (!id) { console.error('YT_CLIENT_ID is not set'); return 1; }
  const q = new URLSearchParams({
    client_id: id, redirect_uri: REDIRECT_URI, response_type: 'code',
    scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent select_account',
    include_granted_scopes: 'true', state: key,
  });
  console.log(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
  return 0;
}

// Exchanges the one-time code for a refresh token, checks that it belongs to
// the expected channel, and stores it as a repository secret with `gh`.
// The token is never printed.
async function cmdOauthExchange(args) {
  const { oauthClient } = require('./auth');
  const { google } = require('googleapis');
  const { handleMatches } = require('./channels');
  const { execFileSync } = require('child_process');
  const key = args.channel;
  if (!CHANNELS[key]) { console.error('need --channel=asmar|minbar|edu'); return 1; }
  let code = (process.env.YT_AUTH_CODE || '').trim();
  if (!code) { console.error('YT_AUTH_CODE is empty'); return 1; }
  const m = /[?&]code=([^&#\s]+)/.exec(code); // accept the full redirected address too
  if (m) code = decodeURIComponent(m[1]);

  const auth = oauthClient();
  const { tokens } = await auth.getToken(code);
  if (!tokens.refresh_token) {
    console.error('Google returned no refresh token. Remove the app at myaccount.google.com/permissions and try again.');
    return 1;
  }
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${tokens.refresh_token}`);
  auth.setCredentials(tokens);
  const yt = google.youtube({ version: 'v3', auth });
  const res = await yt.channels.list({ part: 'snippet', mine: true });
  const ch = (res.data.items || [])[0];
  if (!ch) { console.error('The approved account has no YouTube channel.'); return 1; }
  console.log(`Approved channel: ${ch.snippet.title} (${ch.snippet.customUrl})`);
  if (!handleMatches(key, ch.snippet.customUrl)) {
    console.error(`This is not ${CHANNELS[key].handle}. Pick the right channel on the consent screen. Nothing was saved.`);
    return 1;
  }
  const repo = process.env.GITHUB_REPOSITORY;
  execFileSync('gh', ['secret', 'set', CHANNELS[key].tokenEnv, '--repo', repo], {
    input: tokens.refresh_token, stdio: ['pipe', 'inherit', 'inherit'],
  });
  console.log(`Saved ${CHANNELS[key].tokenEnv}.`);
  return 0;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  const table = {
    inventory: cmdInventory, plan: cmdPlan, apply: cmdApply, report: cmdReport,
    'oauth-url': cmdOauthUrl, 'oauth-exchange': cmdOauthExchange,
  };
  if (!table[cmd]) {
    console.log('usage: asmar <inventory|plan|apply --phase=<n> [--dry-run|--apply]|report|oauth-url|oauth-exchange> [--channel=<key>]');
    return cmd ? 1 : 0;
  }
  return table[cmd](args);
}

if (require.main === module) {
  main().then((code) => process.exit(code || 0), (err) => {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  });
}

module.exports = { parseArgs };
