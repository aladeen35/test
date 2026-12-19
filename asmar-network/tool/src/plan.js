'use strict';
// Builds mapping.csv and SUMMARY-AR.md from inventory/<channel>.json.
// Pure functions: no API calls, no writes to YouTube.
const { RULES } = require('./rules');
const { CHANNELS } = require('./channels');
const { normalizeText, containsKeyword } = require('./normalize');

const NO_PLAYLIST = '(بلا قائمة)';

function matchRules(text) {
  const n = normalizeText(text);
  const strong = [];
  const weak = [];
  for (const r of RULES) {
    const s = r.strongN.find((k) => containsKeyword(n, k.n));
    if (s) { strong.push({ rule: r, kw: s.raw }); continue; }
    const w = r.weakN.find((k) => containsKeyword(n, k.n));
    if (w) weak.push({ rule: r, kw: w.raw });
  }
  return { strong, weak };
}

// A playlist name is a program name, so strong and weak both count there; but
// when any strong match exists the weak ones are ignored ("تخيل السودان" must
// not also count as "تخيل").
function playlistRule(title) {
  const { strong, weak } = matchRules(title);
  const hits = strong.length ? strong : weak;
  return hits;
}

const destOf = (rule) => `${rule.channel}|${rule.action || ''}`;
const uniqueBy = (arr, f) => [...new Map(arr.map((x) => [f(x), x])).values()];

function classify(video, source) {
  // 1) Playlists
  const plHits = [];
  for (const p of video.playlists || []) {
    for (const h of playlistRule(p.title)) plHits.push({ ...h, playlist: p.title });
  }
  if (plHits.length) {
    const dests = uniqueBy(plHits, (h) => destOf(h.rule));
    if (dests.length === 1) {
      const h = plHits[0];
      return { rule: h.rule, proposed: h.rule.channel, primary: h.playlist,
        reason: `القائمة «${h.playlist}» ← برنامج ${h.rule.program}`, confident: true };
    }
    return { rule: null, proposed: source, primary: plHits[0].playlist, confident: false,
      reason: `تعارض بين القوائم: ${uniqueBy(plHits, (h) => h.playlist).map((h) => `«${h.playlist}» (${h.rule.program})`).join('، ')}` };
  }

  const primary = (video.playlists && video.playlists[0] && video.playlists[0].title) || NO_PLAYLIST;

  // 2) Title (strong keywords decide; weak ones only suggest)
  const { strong, weak } = matchRules(video.title);
  if (strong.length) {
    const dests = uniqueBy(strong, (h) => destOf(h.rule));
    if (dests.length === 1) {
      return { rule: strong[0].rule, proposed: strong[0].rule.channel, primary, confident: true,
        reason: `العنوان يحتوي «${strong[0].kw}» ← برنامج ${strong[0].rule.program}` };
    }
    return { rule: null, proposed: source, primary, confident: false,
      reason: `العنوان يطابق أكثر من برنامج: ${strong.map((h) => `«${h.kw}» (${h.rule.program})`).join('، ')}` };
  }
  if (weak.length) {
    const dests = uniqueBy(weak, (h) => h.rule.channel);
    const suggestion = dests.length === 1 ? weak[0].rule.channel : source;
    return { rule: null, proposed: suggestion, primary, confident: false,
      reason: `تطابق ضعيف فقط: ${weak.map((h) => `«${h.kw}» (${h.rule.program})`).join('، ')}` };
  }
  return { rule: null, proposed: source, primary, confident: false,
    reason: 'لا يطابق أي برنامج في الخطة: يبقى مكانه حتى يُقرَّر' };
}

function buildMapping(inventories) {
  const rows = [];
  for (const inv of inventories) {
    const source = inv.channel_key;
    const videos = inv.videos || [];

    // Protection: the top-viewed video, and the top program (by total views),
    // of the source channel never move without a human decision.
    let topVideo = null;
    for (const v of videos) if (v.views != null && (!topVideo || v.views > topVideo.views)) topVideo = v;

    const classified = videos.map((v) => ({ v, c: classify(v, source) }));
    const programViews = new Map();
    for (const { v, c } of classified) {
      if (!c.rule) continue;
      programViews.set(c.rule.program, (programViews.get(c.rule.program) || 0) + (v.views || 0));
    }
    let topProgram = null;
    for (const [p, n] of programViews) if (!topProgram || n > topProgram[1]) topProgram = [p, n];

    for (const { v, c } of classified) {
      let action;
      let reason = c.reason;
      if (!c.confident) action = 'review';
      else if (c.rule.action) { action = c.rule.action; reason += ` (${c.rule.note})`; }
      else action = c.proposed === source ? 'keep' : 'move';

      if (action === 'move' && topVideo && v.video_id === topVideo.video_id) {
        action = 'review';
        reason += ' | حماية: هذا الفيديو هو الأعلى مشاهدة في قناته الحالية';
      } else if (action === 'move' && topProgram && c.rule && c.rule.program === topProgram[0]) {
        action = 'review';
        reason += ` | حماية: «${topProgram[0]}» هو البرنامج الأعلى مشاهدة في قناته الحالية`;
      }
      if (v.privacy && v.privacy !== 'public') reason += ` | الحالة الآن: ${v.privacy}`;
      if (v.is_short === 'yes') reason += ' | Short';

      rows.push({
        video_id: v.video_id,
        source_channel: source,
        title: v.title,
        playlist: c.primary,
        views: v.views,
        published_at: v.published_at,
        proposed_channel: c.proposed,
        action,
        reason,
        priority: null,
        _all_playlists: (v.playlists || []).map((p) => p.title),
      });
    }
  }

  // Priority: inside each (source channel, playlist) group, most viewed first;
  // the top ten are priority 1, the rest 2.
  const groups = new Map();
  for (const r of rows) {
    const k = `${r.source_channel}\u0000${r.playlist}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
    g.forEach((r, i) => { r.priority = i < 10 ? 1 : 2; });
  }

  const order = Object.keys(CHANNELS);
  rows.sort((a, b) => order.indexOf(a.source_channel) - order.indexOf(b.source_channel)
    || a.playlist.localeCompare(b.playlist, 'ar')
    || (b.views ?? -1) - (a.views ?? -1));
  return rows;
}

const COLUMNS = ['video_id', 'source_channel', 'title', 'playlist', 'views', 'published_at',
  'proposed_channel', 'action', 'reason', 'priority'];

function csvCell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows) {
  return [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
}

const label = (k) => (CHANNELS[k] ? CHANNELS[k].label : k);
const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const mdCell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function toSummary(rows, inventories, missingChannels = []) {
  const L = [];
  L.push('# ملخص الجرد: عائلة أسمر (المرحلة 1)', '');
  L.push(`> أُنتج تلقائيًا في ${new Date().toISOString().slice(0, 10)} من \`inventory/*.json\`. لم يُعدَّل أي شيء على يوتيوب.`, '');

  L.push('## القنوات', '', '| القناة | المعرّف | المشتركون | الفيديوهات | القوائم | عام / غير مدرج / خاص |', '|---|---|---|---|---|---|');
  for (const inv of inventories) {
    const c = inv.channel; const n = inv.counts;
    L.push(`| ${mdCell(c.title)} | ${mdCell(c.handle)} | ${c.subscribers_hidden ? 'مخفي' : fmt(c.subscribers)} | ${fmt(n.videos)} | ${fmt(n.playlists)} | ${n.public} / ${n.unlisted} / ${n.private} |`);
  }
  for (const k of missingChannels) L.push(`| ${label(k)} | ${CHANNELS[k].handle} | لم تُجرد (لا يوجد رمز) | | | |`);
  L.push('');

  const by = (f) => rows.reduce((m, r) => { const k = f(r); m[k] = (m[k] || 0) + 1; return m; }, {});
  const actions = by((r) => r.action);
  L.push('## الأرقام', '');
  L.push(`- إجمالي الفيديوهات: **${rows.length}**`);
  L.push(`- يبقى في مكانه (keep): **${actions.keep || 0}**`);
  L.push(`- يُنقل (move): **${actions.move || 0}**`);
  L.push(`- يحتاج قرارك (review): **${actions.review || 0}**`);
  L.push(`- متوقف (pause، أغاني أسمر): **${actions.pause || 0}**`, '');

  L.push('### النقل بين القنوات', '', '| من ← إلى | العدد |', '|---|---|');
  const moves = by((r) => (r.action === 'move' ? `${label(r.source_channel)} ← ${label(r.proposed_channel)}` : null));
  delete moves.null;
  if (!Object.keys(moves).length) L.push('| لا شيء | 0 |');
  for (const [k, n] of Object.entries(moves)) L.push(`| ${k} | ${n} |`);
  L.push('');

  L.push('### لكل قناة', '', '| القناة | يبقى | يُنقل منها | يحتاج قرارًا | متوقف | سيصل إليها |', '|---|---|---|---|---|---|');
  for (const k of Object.keys(CHANNELS)) {
    const src = rows.filter((r) => r.source_channel === k);
    const incoming = rows.filter((r) => r.action === 'move' && r.proposed_channel === k).length;
    L.push(`| ${label(k)} | ${src.filter((r) => r.action === 'keep').length} | ${src.filter((r) => r.action === 'move').length} | ${src.filter((r) => r.action === 'review').length} | ${src.filter((r) => r.action === 'pause').length} | ${incoming} |`);
  }
  L.push('');

  const review = rows.filter((r) => r.action === 'review');
  L.push(`## الحالات التي تحتاج قرارك (${review.length})`, '');
  if (!review.length) L.push('لا توجد.');
  else {
    L.push('| القناة | العنوان | المشاهدات | المقترح | السبب |', '|---|---|---|---|---|');
    for (const r of review.slice(0, 300)) {
      L.push(`| ${label(r.source_channel)} | [${mdCell(r.title)}](https://youtu.be/${r.video_id}) | ${fmt(r.views)} | ${label(r.proposed_channel)} | ${mdCell(r.reason)} |`);
    }
    if (review.length > 300) L.push('', `…و${review.length - 300} حالة أخرى في \`mapping.csv\`.`);
  }
  L.push('');

  L.push('## أسئلة مفتوحة للمالك', '');
  L.push('1. **الألوان:** ذهبي على أخضر داكن لأسمر، وعنبري لمنبر الحكايات، وأزرق للتعليمية. هل تعتمدها؟');
  L.push('2. **أيام النشر الثابتة** لكل قناة؟');
  L.push('3. **أغاني أسمر:** إيقاف، أم نقل إلى منبر الحكايات، أم مراجعة فيديو فيديو؟');
  L.push('4. **برامج مسموعة:** هل نراجعها حلقة حلقة (القصصي إلى منبر الحكايات)؟');
  L.push('5. **قبل الاعتماد:** من YouTube Studio ← الإحصاءات ← المحتوى ← آخر 365 يومًا، ما الفيديوهات التي جلبت أكثر المشتركين؟ واجهة البيانات (Data API) لا تعطي هذا الرقم، وما يذكره الجدول عن «الحماية» يعتمد على المشاهدات فقط.');
  L.push('');
  L.push('## الاعتماد', '', 'راجع `mapping.csv`، وعدّل عمود `action` أو `proposed_channel` لأي صف، ثم اكتب **«معتمد»** في تعليق على طلب الدمج أو في المحادثة. لن يُنفَّذ شيء قبل ذلك.', '');
  return L.join('\n');
}

module.exports = { classify, buildMapping, toCsv, toSummary, matchRules, COLUMNS, NO_PLAYLIST };
