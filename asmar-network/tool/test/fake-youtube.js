'use strict';
// Minimal in-memory stand-in for googleapis' youtube client. Any method other
// than *.list throws, so a test fails if the inventory ever tries to write.
function fakeYoutube({ channel, playlists, items, videos, pageSize = 2 }) {
  const calls = [];
  const page = (all, token) => {
    const start = token ? Number(token) : 0;
    const slice = all.slice(start, start + pageSize);
    const next = start + pageSize < all.length ? String(start + pageSize) : undefined;
    return { data: { items: slice, nextPageToken: next } };
  };
  const forbid = (name) => () => { throw new Error(`write call ${name} is not allowed`); };
  return {
    calls,
    channels: { list: async (p) => { calls.push(['channels.list', p]); return { data: { items: [channel] } }; }, update: forbid('channels.update') },
    playlists: { list: async (p) => { calls.push(['playlists.list', p]); return page(playlists, p.pageToken); }, insert: forbid('playlists.insert') },
    playlistItems: { list: async (p) => { calls.push(['playlistItems.list', p]); return page(items[p.playlistId] || [], p.pageToken); }, insert: forbid('playlistItems.insert') },
    videos: {
      list: async (p) => {
        calls.push(['videos.list', p]);
        const ids = p.id.split(',');
        return { data: { items: videos.filter((v) => ids.includes(v.id)) } };
      },
      update: forbid('videos.update'), insert: forbid('videos.insert'), delete: forbid('videos.delete'),
    },
  };
}

const CH_ID = 'UC_ASMAR';
const vid = (id, title, views, opts = {}) => ({
  id,
  snippet: { channelId: opts.channelId || CH_ID, title, description: `desc ${id}`, tags: ['t'], categoryId: '22', publishedAt: '2025-01-01T00:00:00Z' },
  contentDetails: { duration: opts.duration || 'PT10M5S', definition: 'hd' },
  statistics: { viewCount: String(views), likeCount: '1', commentCount: '0' },
  status: { privacyStatus: opts.privacy || 'public', uploadStatus: 'processed', madeForKids: false, license: 'youtube' },
  fileDetails: opts.frame ? { videoStreams: [{ widthPixels: opts.frame[0], heightPixels: opts.frame[1] }] } : undefined,
});
const pli = (videoId, position, owner = CH_ID) => ({
  snippet: { position, videoOwnerChannelId: owner }, contentDetails: { videoId }, status: { privacyStatus: 'public' },
});

function asmarFixture() {
  return {
    channel: {
      id: CH_ID,
      snippet: { title: 'أسمر', customUrl: '@-asmr249', description: 'd', publishedAt: '2020-01-01T00:00:00Z' },
      statistics: { subscriberCount: '1000', videoCount: '5', viewCount: '99999', hiddenSubscriberCount: false },
      brandingSettings: { channel: { keywords: 'قرآن' } },
      contentDetails: { relatedPlaylists: { uploads: 'UU_ASMAR' } },
    },
    playlists: [
      { id: 'PL_Q', snippet: { title: 'القرآن الكريم كاملاً', description: '', publishedAt: '2021-01-01T00:00:00Z' }, status: { privacyStatus: 'public' }, contentDetails: { itemCount: 2 } },
      { id: 'PL_ALICE', snippet: { title: 'أليس في بلاد العجائب', description: '', publishedAt: '2021-01-01T00:00:00Z' }, status: { privacyStatus: 'public' }, contentDetails: { itemCount: 2 } },
      { id: 'PL_FAV', snippet: { title: 'مفضلات', description: '', publishedAt: '2021-01-01T00:00:00Z' }, status: { privacyStatus: 'public' }, contentDetails: { itemCount: 1 } },
    ],
    items: {
      PL_Q: [pli('v1', 0), pli('v2', 1)],
      PL_ALICE: [pli('v3', 0), pli('v4', 1)],
      PL_FAV: [pli('OTHER1', 0, 'UC_SOMEONE_ELSE')],
      UU_ASMAR: [pli('v1', 0), pli('v2', 1), pli('v3', 2), pli('v4', 3), pli('v5', 4)],
    },
    videos: [
      vid('v1', 'سورة البقرة | الجزء الأول', 500),
      vid('v2', 'سورة آل عمران', 300),
      vid('v3', 'أليس في بلاد العجائب | الفصل 1', 9000),
      vid('v4', 'أليس في بلاد العجائب | الفصل 2', 100, { privacy: 'private' }),
      vid('v5', 'اسم الله الرحمن', 50, { duration: 'PT45S', frame: [1080, 1920] }),
    ],
  };
}

module.exports = { fakeYoutube, asmarFixture, CH_ID };
