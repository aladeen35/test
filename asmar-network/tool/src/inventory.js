'use strict';
// Phase 1 inventory: READ-ONLY. Only *.list methods are called.
const { Api } = require('./api');
const { CHANNELS, handleMatches } = require('./channels');

function parseDuration(iso) {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso);
  if (!m) return null;
  const [, d, h, mi, s] = m;
  return (+d || 0) * 86400 + (+h || 0) * 3600 + (+mi || 0) * 60 + Math.round(+s || 0);
}

// The Data API has no "is Short" field. Decide only from facts we have:
// Shorts are at most 3 minutes and vertical or square. Without the frame
// size (fileDetails) a short clip stays "unknown" instead of guessing.
function shortStatus(durationSec, stream) {
  if (durationSec == null) return 'unknown';
  if (durationSec > 180) return 'no';
  if (stream && stream.widthPixels && stream.heightPixels) {
    return stream.heightPixels >= stream.widthPixels ? 'yes' : 'no';
  }
  return 'unknown';
}

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function fetchVideos(api, ids) {
  const out = [];
  for (const batch of chunk(ids, 50)) {
    let data;
    try {
      data = await api.call('videos.list', {
        part: 'snippet,contentDetails,statistics,status,fileDetails',
        id: batch.join(','), maxResults: 50,
      });
    } catch (err) {
      // fileDetails is owner-only; fall back without it rather than fail.
      if ((err.code || 0) !== 403 && (err.code || 0) !== 400) throw err;
      data = await api.call('videos.list', {
        part: 'snippet,contentDetails,statistics,status',
        id: batch.join(','), maxResults: 50,
      });
    }
    out.push(...(data.items || []));
  }
  return out;
}

async function inventoryChannel(yt, key, { redactNonPublic = true, now = new Date() } = {}) {
  const api = new Api(yt);

  const chData = await api.call('channels.list', {
    part: 'snippet,statistics,brandingSettings,contentDetails,status', mine: true,
  });
  const ch = (chData.items || [])[0];
  if (!ch) throw new Error(`[${key}] the token returned no channel`);
  if (!handleMatches(key, ch.snippet.customUrl)) {
    throw new Error(`[${key}] token belongs to ${ch.snippet.customUrl || ch.id}, expected ${CHANNELS[key].handle}`);
  }

  const playlistsRaw = await api.paginate('playlists.list', {
    part: 'snippet,contentDetails,status', mine: true, maxResults: 50,
  });

  const playlists = [];
  const membership = new Map(); // videoId -> [{id,title,position}]
  for (const p of playlistsRaw) {
    const items = await api.paginate('playlistItems.list', {
      part: 'snippet,contentDetails,status', playlistId: p.id, maxResults: 50,
    });
    const entries = items.map((it) => ({
      video_id: it.contentDetails.videoId,
      position: it.snippet.position,
      owner_channel_id: it.snippet.videoOwnerChannelId || null,
      privacy: it.status && it.status.privacyStatus,
    }));
    playlists.push({
      id: p.id,
      title: p.snippet.title,
      description: p.snippet.description,
      privacy: p.status && p.status.privacyStatus,
      published_at: p.snippet.publishedAt,
      item_count: p.contentDetails.itemCount,
      items: entries,
    });
    for (const e of entries) {
      if (e.owner_channel_id && e.owner_channel_id !== ch.id) continue; // other channel's video
      if (!membership.has(e.video_id)) membership.set(e.video_id, []);
      membership.get(e.video_id).push({ id: p.id, title: p.snippet.title, position: e.position });
    }
  }

  const uploadsId = ch.contentDetails && ch.contentDetails.relatedPlaylists
    && ch.contentDetails.relatedPlaylists.uploads;
  const uploadIds = uploadsId
    ? (await api.paginate('playlistItems.list', { part: 'contentDetails', playlistId: uploadsId, maxResults: 50 }))
      .map((it) => it.contentDetails.videoId)
    : [];

  const uploadSet = new Set(uploadIds);
  const allIds = [...new Set([...uploadIds, ...membership.keys()])];
  const vids = await fetchVideos(api, allIds);
  const found = new Set(vids.map((v) => v.id));

  const videos = vids
    .filter((v) => v.snippet.channelId === ch.id)
    .map((v) => {
      const dur = parseDuration(v.contentDetails.duration);
      const stream = v.fileDetails && v.fileDetails.videoStreams && v.fileDetails.videoStreams[0];
      const privacy = v.status.privacyStatus;
      const hide = redactNonPublic && privacy !== 'public';
      return {
        video_id: v.id,
        title: v.snippet.title,
        description: hide ? null : v.snippet.description,
        tags: hide ? null : (v.snippet.tags || []),
        redacted: hide || undefined,
        category_id: v.snippet.categoryId,
        default_language: v.snippet.defaultLanguage || null,
        default_audio_language: v.snippet.defaultAudioLanguage || null,
        published_at: v.snippet.publishedAt,
        duration_sec: dur,
        duration_iso: v.contentDetails.duration,
        definition: v.contentDetails.definition,
        frame: stream ? { w: stream.widthPixels, h: stream.heightPixels } : null,
        is_short: shortStatus(dur, stream),
        views: v.statistics.viewCount != null ? Number(v.statistics.viewCount) : null,
        likes: v.statistics.likeCount != null ? Number(v.statistics.likeCount) : null,
        comments: v.statistics.commentCount != null ? Number(v.statistics.commentCount) : null,
        privacy,
        publish_at: v.status.publishAt || null,
        upload_status: v.status.uploadStatus,
        made_for_kids: v.status.madeForKids,
        license: v.status.license,
        in_uploads: uploadSet.has(v.id),
        playlists: membership.get(v.id) || [],
      };
    });

  const missing = allIds.filter((id) => !found.has(id));

  return {
    generated_at: now.toISOString(),
    channel_key: key,
    channel: {
      id: ch.id,
      title: ch.snippet.title,
      handle: ch.snippet.customUrl,
      description: ch.snippet.description,
      published_at: ch.snippet.publishedAt,
      country: ch.snippet.country || null,
      keywords: (ch.brandingSettings && ch.brandingSettings.channel && ch.brandingSettings.channel.keywords) || null,
      subscribers: ch.statistics.hiddenSubscriberCount ? null : Number(ch.statistics.subscriberCount),
      subscribers_hidden: Boolean(ch.statistics.hiddenSubscriberCount),
      video_count: Number(ch.statistics.videoCount),
      view_count: Number(ch.statistics.viewCount),
      uploads_playlist: uploadsId || null,
    },
    counts: {
      playlists: playlists.length,
      videos: videos.length,
      public: videos.filter((v) => v.privacy === 'public').length,
      unlisted: videos.filter((v) => v.privacy === 'unlisted').length,
      private: videos.filter((v) => v.privacy === 'private').length,
      shorts_yes: videos.filter((v) => v.is_short === 'yes').length,
      shorts_unknown: videos.filter((v) => v.is_short === 'unknown').length,
      unavailable_ids: missing.length,
    },
    unavailable_video_ids: missing,
    playlists,
    videos,
    quota: { units: api.used, calls: api.calls },
  };
}

module.exports = { inventoryChannel, parseDuration, shortStatus };
