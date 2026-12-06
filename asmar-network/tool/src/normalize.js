'use strict';
// Arabic-aware text normalisation used only for keyword matching.
// Original titles are never modified.
const HARAKAT = /[ؐ-ًؚ-ٰٟۖ-ۭ]/g;

function normalizeText(s) {
  if (!s) return '';
  return String(s)
    .normalize('NFKC')
    .replace(HARAKAT, '')
    .replace(/ـ/g, '') // tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/[|｜\-_–—:،,.!?؟()\[\]{}«»"'#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LATIN = /^[a-z0-9 ]+$/;

// Latin keywords match on word boundaries ("iso" must not match "isolated");
// Arabic keywords match as substrings because of attached prefixes (ال، و، ب).
function containsKeyword(normText, normKw) {
  if (!normKw) return false;
  if (LATIN.test(normKw)) {
    return (' ' + normText + ' ').includes(' ' + normKw + ' ');
  }
  return normText.includes(normKw);
}

module.exports = { normalizeText, containsKeyword };
