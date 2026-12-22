// Who sits at which desk in the HQ. Each product of Albushra Technology is one
// "employee": its shirt is the product colour and the sign above its head shows
// live numbers from /api/state (site health from the collector, repository
// activity, Claude's commits, CI). `app` = registry id (sites), `repo` = GitHub
// repository name. `icon` = logo file in site/icons (logo wall, desk and T-shirt),
// `look`/`skin`/`glasses` = default character (hq/avatars.js); the owner can change
// them from the office card. Add a product by adding a row.
export const DESKS = [
  { id: "amir", look: "m6", skin: 0, glasses: 0, icon: "ameer-gift", app: "amir", repo: "ameer-gift", color: "#C9A24B", kind: "man", name: { ar: "هدايا أمير", en: "Ameer Gift" } },
  { id: "fazatdam", look: "f5", skin: 0, glasses: 0, icon: "fazatdam", app: "fazatdam", repo: "test", color: "#E5484D", kind: "woman", name: { ar: "فزعة دم", en: "Fazat Dam" } },
  { id: "education", look: "m2", skin: 0, glasses: 1, icon: "academy", app: "education", repo: "bushra-academy-demo", color: "#2FA36B", kind: "man", name: { ar: "أكاديمية البشرى", en: "Albushra Academy" } },
  { id: "maab", look: "f1", skin: 0, glasses: 0, icon: "maab", app: "maab", repo: "Maab", color: "#14A3A3", kind: "woman", name: { ar: "أكاديمية مآب", en: "Maab Academy" } },
  { id: "bushra", look: "m3", skin: 0, glasses: 0, icon: "bushra", app: "bushra", repo: "mushaf", color: "#3B5BDB", kind: "man", name: { ar: "بُشرى — القرآن", en: "Bushra Quran" } },
  { id: "news", look: "f2", skin: 0, glasses: 0, icon: "albushra-news", app: "news", repo: "albushra-news", color: "#F08C00", kind: "woman", name: { ar: "أخبار البشرى", en: "Albushra News" } },
  { id: "claude", look: "m1", skin: 0, glasses: 1, ai: true, color: "#7B2FF0", kind: "man", name: { ar: "Claude", en: "Claude" } },
  { id: "games", look: "f6", skin: 0, glasses: 0, icon: "atheer", app: "kids-games", repo: "Games", color: "#E64980", kind: "woman", name: { ar: "الألعاب", en: "Games" } },
  { id: "altafaoul", look: "m4", skin: 0, glasses: 0, icon: "altafaoul", app: "altafaoul", repo: "altafaoul", color: "#1C7ED6", kind: "man", name: { ar: "التفاؤل", en: "Altafaoul" } },
  null, // empty desk: "+ hire"
];
