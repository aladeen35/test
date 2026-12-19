'use strict';
// Thin wrapper over googleapis calls: quota accounting, retry on transient
// errors, and a typed error for quotaExceeded so callers can stop calmly.

// Unit costs verified on 2026-12-06 against
// https://developers.google.com/youtube/v3/determine_quota_cost
// (videos.insert and search.list now use their own 100-calls/day buckets).
const COST = {
  'channels.list': 1,
  'playlists.list': 1,
  'playlistItems.list': 1,
  'videos.list': 1,
};

class QuotaExceededError extends Error {
  constructor(msg) { super(msg); this.name = 'QuotaExceededError'; }
}

function reasonOf(err) {
  const e = err && err.errors && err.errors[0];
  if (e && e.reason) return e.reason;
  const d = err && err.response && err.response.data && err.response.data.error;
  if (d && d.errors && d.errors[0]) return d.errors[0].reason;
  return undefined;
}

function statusOf(err) {
  return (err && (err.code || (err.response && err.response.status))) || 0;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Api {
  constructor(yt, { maxRetries = 4, baseDelayMs = 1000 } = {}) {
    this.yt = yt;
    this.used = 0;
    this.calls = 0;
    this.maxRetries = maxRetries;
    this.baseDelayMs = baseDelayMs;
  }

  async call(method, params) {
    const [resource, verb] = method.split('.');
    for (let attempt = 0; ; attempt++) {
      try {
        this.calls++;
        this.used += COST[method] || 1;
        const res = await this.yt[resource][verb](params);
        return res.data;
      } catch (err) {
        const reason = reasonOf(err);
        if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
          throw new QuotaExceededError(`${method}: ${reason}`);
        }
        const status = statusOf(err);
        const transient = status >= 500 || status === 429 || reason === 'rateLimitExceeded'
          || reason === 'backendError' || ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(err.code);
        if (!transient || attempt >= this.maxRetries) throw err;
        await sleep(this.baseDelayMs * 2 ** attempt);
      }
    }
  }

  async paginate(method, params) {
    const items = [];
    let pageToken;
    do {
      const data = await this.call(method, { ...params, pageToken });
      items.push(...(data.items || []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    return items;
  }
}

module.exports = { Api, QuotaExceededError, reasonOf, COST };
