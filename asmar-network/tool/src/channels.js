'use strict';
// The three channels of the Asmar family. `handle` is used to verify that a
// refresh token really belongs to the expected Brand Account channel.
const CHANNELS = {
  asmar: {
    key: 'asmar',
    handle: '@-asmr249',
    label: 'أسمر',
    targetName: 'أسمر | Asmar',
    tokenEnv: 'YT_REFRESH_ASMAR',
  },
  minbar: {
    key: 'minbar',
    handle: '@منبرالحكايات',
    label: 'منبر الحكايات',
    targetName: 'منبر الحكايات | من أسمر',
    tokenEnv: 'YT_REFRESH_MINBAR',
  },
  edu: {
    key: 'edu',
    handle: '@Albushrasd',
    label: 'أسمر التعليمية (albushra)',
    targetName: 'أسمر التعليمية | Asmar Edu',
    tokenEnv: 'YT_REFRESH_EDU',
  },
};

const CHANNEL_KEYS = Object.keys(CHANNELS);

function normalizeHandle(h) {
  if (!h) return '';
  let s = String(h).trim();
  try { s = decodeURIComponent(s); } catch (_) { /* keep as is */ }
  s = s.normalize('NFC').toLowerCase();
  return s.startsWith('@') ? s : '@' + s;
}

function handleMatches(key, customUrl) {
  return normalizeHandle(CHANNELS[key].handle) === normalizeHandle(customUrl);
}

module.exports = { CHANNELS, CHANNEL_KEYS, normalizeHandle, handleMatches };
