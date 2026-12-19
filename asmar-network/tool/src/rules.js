'use strict';
// Distribution rules from PLAN-AR.md section 2.
// strong: a match is enough to decide on its own (title or playlist).
// weak:   only decides when it is a playlist name; in a title alone it gives a
//         suggestion and the row goes to `review`.
// action: forces an action regardless of channel (review / pause).
const { normalizeText } = require('./normalize');

const RAW_RULES = [
  {
    program: 'خُلُود: قصص الأنبياء', channel: 'asmar',
    strong: ['خلود', 'قصص الأنبياء', 'قصة النبي'],
    weak: ['عليه السلام', 'الأنبياء'],
  },
  {
    program: 'القرآن الكريم (الشيخ الزين محمد أحمد)', channel: 'asmar',
    strong: ['القرآن الكريم', 'سورة', 'تلاوة', 'الزين محمد أحمد', 'الشيخ الزين', 'quran'],
    weak: ['القرآن', 'الجزء', 'جزء عم', 'مصحف', 'تجويد'],
  },
  {
    program: 'أسماء الله الحسنى', channel: 'asmar',
    strong: ['أسماء الله الحسنى', 'اسم الله'],
    weak: ['الحسنى'],
  },
  {
    program: 'تخيل السودان', channel: 'minbar',
    strong: ['تخيل السودان'],
    weak: [],
  },
  {
    program: 'حكاياتنا السودانية', channel: 'minbar',
    strong: ['حكاياتنا السودانية', 'حكايات سودانية', 'حكاية سودانية'],
    weak: ['حكاية', 'حكايات', 'حكاوي', 'حجوة', 'أحاجي'],
  },
  {
    program: 'الروايات المسموعة', channel: 'minbar',
    strong: [
      'أليس في بلاد العجائب', 'اليس في بلاد العجائب', 'جيكل', 'سجين زندا', 'زندا',
      'غاليفر', 'جليفر', 'جين آير', 'جين اير', 'جزيرة الكنز', 'عودة عهد الممالك',
      'رواية مسموعة', 'روايات مسموعة', 'كتاب مسموع',
    ],
    weak: ['رواية', 'روايات', 'الفصل', 'هايد'],
  },
  {
    program: 'برامج مسموعة', channel: 'minbar', action: 'review',
    note: 'تحتاج مراجعة حلقة حلقة: القصصي منها يذهب إلى منبر الحكايات',
    strong: ['برامج مسموعة', 'برنامج مسموع'],
    weak: [],
  },
  {
    program: 'أغاني أسمر', channel: 'minbar', action: 'pause',
    note: 'متوقفة مؤقتًا حسب الخطة، بانتظار قرار المالك',
    strong: ['أغاني أسمر', 'اغاني اسمر'],
    weak: ['أغنية', 'أغاني', 'اغنيه'],
  },
  {
    program: 'خوارزميات التشفير', channel: 'edu',
    strong: ['خوارزميات التشفير', 'التشفير', 'تشفير', 'encryption', 'cryptography', 'cipher'],
    weak: ['خوارزمية', 'خوارزميات', 'rsa', 'aes'],
  },
  {
    program: 'الجودة (بودكاست الجودة، مصباح الجودة)', channel: 'edu',
    strong: ['بودكاست الجودة', 'مصباح الجودة', 'إدارة الجودة', 'ضبط الجودة', 'iso 9001', 'iso 22000', 'haccp'],
    weak: ['الجودة', 'جودة', 'quality', 'iso'],
  },
  {
    program: 'كيف صُنع؟', channel: 'edu',
    strong: ['كيف صنع', 'كيف تصنع', 'كيف يصنع', 'كيف صنعت', 'how it s made', 'how is it made'],
    weak: ['مصنع', 'مصانع', 'تصنيع'],
  },
  {
    program: 'تخيل (العامة)', channel: 'edu',
    strong: ['غرفة الكهرمان'],
    weak: ['تخيل'],
  },
  {
    program: 'Things Fall Apart: الإنجليزية من الأدب', channel: 'edu',
    strong: ['things fall apart', 'الأشياء تتداعى', 'تتداعى الأشياء', 'achebe', 'أتشيبي'],
    weak: ['english', 'الإنجليزية', 'انجليزي', 'انجليزية'],
  },
];

const RULES = RAW_RULES.map((r, i) => ({
  ...r,
  id: i,
  strongN: r.strong.map((k) => ({ raw: k, n: normalizeText(k) })),
  weakN: r.weak.map((k) => ({ raw: k, n: normalizeText(k) })),
}));

module.exports = { RULES };
