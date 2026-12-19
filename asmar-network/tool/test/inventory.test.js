'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { inventoryChannel, parseDuration, shortStatus } = require('../src/inventory');
const { fakeYoutube, asmarFixture } = require('./fake-youtube');

test('parseDuration', () => {
  assert.strictEqual(parseDuration('PT10M5S'), 605);
  assert.strictEqual(parseDuration('PT1H'), 3600);
  assert.strictEqual(parseDuration('P1DT2S'), 86402);
  assert.strictEqual(parseDuration('PT0S'), 0);
  assert.strictEqual(parseDuration(undefined), null);
});

test('shortStatus never guesses without frame size', () => {
  assert.strictEqual(shortStatus(45, null), 'unknown');
  assert.strictEqual(shortStatus(45, { widthPixels: 1080, heightPixels: 1920 }), 'yes');
  assert.strictEqual(shortStatus(45, { widthPixels: 1920, heightPixels: 1080 }), 'no');
  assert.strictEqual(shortStatus(600, null), 'no');
});

test('inventory reads everything, paginates, and only calls list methods', async () => {
  const fx = asmarFixture();
  const yt = fakeYoutube(fx);
  const inv = await inventoryChannel(yt, 'asmar');
  assert.ok(yt.calls.every(([m]) => m.endsWith('.list')));
  assert.strictEqual(inv.counts.videos, 5);
  assert.strictEqual(inv.counts.playlists, 3);
  assert.strictEqual(inv.counts.private, 1);
  const v3 = inv.videos.find((v) => v.video_id === 'v3');
  assert.deepStrictEqual(v3.playlists.map((p) => p.title), ['أليس في بلاد العجائب']);
  assert.strictEqual(v3.views, 9000);
  // another channel's video in a playlist is listed in the playlist but not owned
  assert.ok(!inv.videos.some((v) => v.video_id === 'OTHER1'));
  assert.strictEqual(inv.playlists.find((p) => p.id === 'PL_FAV').items.length, 1);
  assert.strictEqual(inv.videos.find((v) => v.video_id === 'v5').is_short, 'yes');
  assert.strictEqual(inv.quota.units, inv.quota.calls);
});

test('non-public videos are redacted by default', async () => {
  const inv = await inventoryChannel(fakeYoutube(asmarFixture()), 'asmar');
  const v4 = inv.videos.find((v) => v.video_id === 'v4');
  assert.strictEqual(v4.description, null);
  assert.strictEqual(v4.redacted, true);
  assert.strictEqual(v4.title, 'أليس في بلاد العجائب | الفصل 2');
  const inv2 = await inventoryChannel(fakeYoutube(asmarFixture()), 'asmar', { redactNonPublic: false });
  assert.strictEqual(inv2.videos.find((v) => v.video_id === 'v4').description, 'desc v4');
});

test('a token for the wrong channel is rejected', async () => {
  const fx = asmarFixture();
  fx.channel.snippet.customUrl = '@someoneelse';
  await assert.rejects(inventoryChannel(fakeYoutube(fx), 'asmar'), /expected @-asmr249/);
});

test('quotaExceeded surfaces as QuotaExceededError', async () => {
  const { QuotaExceededError } = require('../src/api');
  const yt = fakeYoutube(asmarFixture());
  yt.playlists.list = async () => { const e = new Error('quota'); e.code = 403; e.errors = [{ reason: 'quotaExceeded' }]; throw e; };
  await assert.rejects(inventoryChannel(yt, 'asmar'), (e) => e instanceof QuotaExceededError);
});
