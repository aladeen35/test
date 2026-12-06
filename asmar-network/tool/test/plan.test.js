'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { buildMapping, toCsv, toSummary, classify } = require('../src/plan');
const { inventoryChannel } = require('../src/inventory');
const { fakeYoutube, asmarFixture } = require('./fake-youtube');

const v = (id, title, views, playlists = []) => ({ video_id: id, title, views, published_at: '2025-01-01T00:00:00Z', privacy: 'public', is_short: 'no', playlists: playlists.map((t) => ({ title: t })) });
const inv = (key, videos) => ({ channel_key: key, channel: { title: key, handle: '@' + key }, counts: { videos: videos.length, playlists: 0, public: videos.length, unlisted: 0, private: 0 }, videos });

test('playlist name decides; strong beats weak (تخيل السودان is not تخيل)', () => {
  assert.strictEqual(classify(v('a', 'حلقة 1', 1, ['تخيل السودان']), 'edu').proposed, 'minbar');
  assert.strictEqual(classify(v('a', 'غرفة الكهرمان', 1), 'minbar').proposed, 'edu');
  assert.strictEqual(classify(v('a', 'حلقة', 1, ['خُلُود | قصص الأنبياء']), 'edu').proposed, 'asmar');
});

test('diacritics and alef forms are normalised', () => {
  assert.strictEqual(classify(v('a', 'سُورَةُ الإخلاص', 1), 'edu').proposed, 'asmar');
  assert.strictEqual(classify(v('a', 'اليس في بلاد العجائب', 1), 'asmar').proposed, 'minbar');
});

test('weak-only and unmatched titles go to review; conflicts go to review', () => {
  const rows = buildMapping([inv('asmar', [
    v('w', 'رواية جديدة', 10),
    v('n', 'فيديو عام', 10),
    v('c', 'حلقة', 10, ['القرآن الكريم', 'بودكاست الجودة']),
    v('top', 'سورة يس', 1000),
  ])]);
  const by = Object.fromEntries(rows.map((r) => [r.video_id, r]));
  assert.strictEqual(by.w.action, 'review');
  assert.strictEqual(by.w.proposed_channel, 'minbar');
  assert.strictEqual(by.n.action, 'review');
  assert.strictEqual(by.n.proposed_channel, 'asmar');
  assert.strictEqual(by.c.action, 'review');
  assert.match(by.c.reason, /تعارض/);
});

test('pause and per-episode review rules', () => {
  const rows = buildMapping([inv('asmar', [
    v('s', 'أغنية', 1, ['أغاني أسمر']), v('p', 'حلقة', 1, ['برامج مسموعة']), v('q', 'سورة الملك', 99, ['القرآن']),
  ])]);
  const by = Object.fromEntries(rows.map((r) => [r.video_id, r]));
  assert.strictEqual(by.s.action, 'pause');
  assert.strictEqual(by.p.action, 'review');
});

test('protection: top-viewed video and top program never move automatically', () => {
  const rows = buildMapping([inv('edu', [
    v('big', 'سورة الكهف', 5000),
    v('x1', 'الفصل 1', 100, ['جزيرة الكنز']), v('x2', 'الفصل 2', 90, ['جزيرة الكنز']),
    v('e1', 'التشفير المتماثل', 2000, ['خوارزميات التشفير']),
    v('r1', 'حلقة', 10, ['حكاياتنا السودانية']),
  ])]);
  const by = Object.fromEntries(rows.map((r) => [r.video_id, r]));
  assert.strictEqual(by.big.action, 'review');
  assert.match(by.big.reason, /الأعلى مشاهدة في قناته/);
  assert.strictEqual(by.e1.action, 'keep');
  // Quran is the top program (5000) but `big` already covered; others move
  assert.strictEqual(by.x1.action, 'move');
  assert.strictEqual(by.r1.action, 'move');
});

test('priority: top ten per playlist are 1', () => {
  const vids = Array.from({ length: 12 }, (_, i) => v(`q${i}`, `سورة ${i}`, 100 - i, ['القرآن الكريم']));
  const rows = buildMapping([inv('asmar', vids)]);
  assert.strictEqual(rows.filter((r) => r.priority === 1).length, 10);
  assert.ok(rows.find((r) => r.video_id === 'q11').priority === 2);
  assert.ok(rows.find((r) => r.video_id === 'q0').priority === 1);
});

test('csv has the exact columns and escapes commas/quotes', () => {
  const rows = buildMapping([inv('asmar', [v('a', 'سورة "الفاتحة", كاملة', 5)])]);
  const csv = toCsv(rows);
  assert.strictEqual(csv.split('\n')[0], 'video_id,source_channel,title,playlist,views,published_at,proposed_channel,action,reason,priority');
  assert.match(csv, /"سورة ""الفاتحة"", كاملة"/);
});

test('end to end: fake API -> inventory -> mapping + summary', async () => {
  const i = await inventoryChannel(fakeYoutube(asmarFixture()), 'asmar');
  const rows = buildMapping([i]);
  const by = Object.fromEntries(rows.map((r) => [r.video_id, r]));
  assert.strictEqual(by.v1.action, 'keep');
  // v3 is the channel's most viewed video -> protected
  assert.strictEqual(by.v3.action, 'review');
  // its program (Alice) is the top program too -> sibling episode is protected
  assert.strictEqual(by.v4.action, 'review');
  assert.strictEqual(by.v5.action, 'keep');
  const md = toSummary(rows, [i], ['minbar', 'edu']);
  assert.match(md, /لم تُجرد/);
  assert.match(md, /الحالات التي تحتاج قرارك/);
});
