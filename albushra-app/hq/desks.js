// Who sits at which desk in the HQ. Each product of Albushra Technology is one
// "employee": its shirt is the product colour and the sign above its head shows
// live numbers from /api/state (site health from the collector, repository
// activity, Claude's commits, CI). `app` = registry id (sites), `repo` = GitHub
// repository name. Add a product by adding a row; empty slots show "+ hire".
export const DESKS = [
  { id: "amir", app: "amir", repo: "ameer-gift", color: "#C9A24B", kind: "man", name: { ar: "هدايا أمير", en: "Ameer Gift" } },
  { id: "fazatdam", app: "fazatdam", repo: "test", color: "#E5484D", kind: "woman", name: { ar: "فزعة دم", en: "Fazat Dam" } },
  { id: "education", app: "education", repo: "bushra-academy-demo", color: "#2FA36B", kind: "man", name: { ar: "أكاديمية البشرى", en: "Albushra Academy" } },
  { id: "maab", app: "maab", repo: "Maab", color: "#14A3A3", kind: "woman", name: { ar: "أكاديمية مآب", en: "Maab Academy" } },
  { id: "bushra", app: "bushra", repo: "mushaf", color: "#3B5BDB", kind: "man", name: { ar: "بُشرى — القرآن", en: "Bushra Quran" } },
  { id: "news", app: "news", repo: "albushra-news", color: "#F08C00", kind: "woman", name: { ar: "أخبار البشرى", en: "Albushra News" } },
  { id: "claude", ai: true, color: "#7B2FF0", kind: "man", name: { ar: "Claude", en: "Claude" } },
  { id: "games", app: "kids-games", repo: "Games", color: "#E64980", kind: "woman", name: { ar: "الألعاب", en: "Games" } },
  { id: "altafaoul", app: "altafaoul", repo: "altafaoul", color: "#1C7ED6", kind: "man", name: { ar: "التفاؤل", en: "Altafaoul" } },
  null, // empty desk: "+ hire"
];
