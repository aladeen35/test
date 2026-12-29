import type { Metadata } from "next";
import Link from "next/link";
import { getDict } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDict();
  return { title: t.nav.childSafety };
}

const UPDATED = "2026-12-26";
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "aladeen35@gmail.com";
type Section = { h: string; p?: string; list?: string[] };

const AR: Section[] = [
  { h: "1. نطاق هذه المعايير", p: "تسري هذه المعايير على تطبيق وموقع «فزعة دم - FAZAT DAM»، من تطوير البشرى للتكنولوجيا (Al-Bushra Technology)، وعلى كل مستخدميه وكل محتوى فيه: الرسائل والطلبات والمبادرات والملفات المرفوعة." },
  { h: "2. حظر تام للاستغلال والإساءة الجنسية للأطفال", p: "نحظر حظراً تاماً الاستغلال والاعتداء الجنسي على الأطفال (CSAE) ومواد الاعتداء الجنسي على الأطفال (CSAM). ويشمل ذلك:", list: [
    "نشر أو إرسال أو طلب أي محتوى جنسي يتعلق بطفل، حقيقياً كان أو مرسوماً أو مولّداً آلياً.",
    "استدراج طفل أو التواصل معه لغرض جنسي.",
    "الابتزاز الجنسي لطفل أو التهديد بنشر صوره.",
    "الاتجار بالأطفال أو الترويج له أو تسهيله.",
    "أي محتوى يشجع على الإساءة إلى الأطفال أو يهوّن منها.",
  ] },
  { h: "3. الفئة العمرية", p: "المنصة موجّهة لمن أتمّ 18 عاماً. وإن علمنا بوجود حساب لمن هو دون ذلك حذفناه مع بياناته. إذا كان المريض طفلاً، يقدّم الطلب شخص بالغ من ذويه، ولا يلزم ذكر اسم المريض الكامل." },
  { h: "4. كيف تبلّغ", list: [
    "من داخل التطبيق: افتح بطاقة الطلب أو المتبرع أو صفحة الرسائل، ثم «إبلاغ / حظر»، واختر السبب «سلامة طفل».",
    "يمكنك من المكان نفسه حظر الطرف الآخر، فيتوقف التواصل بينكما.",
    "لأي محتوى آخر، أو إن لم يكن لديك حساب، راسلنا على البريد أدناه.",
    "لا ترسل لنا نسخة من أي صورة أو مقطع مسيء؛ يكفي وصف مكانه.",
    "إن كان هناك طفل في خطر الآن، فاتصل بالشرطة أو خدمات الطوارئ في بلدك أولاً.",
  ] },
  { h: "5. ما نفعله عند العلم بمخالفة", list: [
    "نراجع بلاغات سلامة الأطفال قبل غيرها من البلاغات.",
    "نزيل المحتوى المخالف ونوقف الحساب المسؤول عنه.",
    "نبلّغ عن مواد الاعتداء الجنسي المؤكدة على الأطفال إلى الجهة المختصة في البلد المعني أو إلى المركز الوطني الأمريكي للأطفال المفقودين والمستغَلين (NCMEC)، ونتعاون مع جهات إنفاذ القانون.",
  ] },
  { h: "6. الالتزام بالأنظمة", p: "نلتزم بأنظمة وقوانين حماية الطفل السارية في البلدان التي تعمل فيها المنصة." },
];

const EN: Section[] = [
  { h: "1. Scope", p: "These standards apply to the “فزعة دم - FAZAT DAM” app and website, developed by Al-Bushra Technology (البشرى للتكنولوجيا), to everyone who uses it and to all content in it: messages, requests, initiatives and uploaded files." },
  { h: "2. Child sexual abuse and exploitation is prohibited", p: "We strictly prohibit child sexual abuse and exploitation (CSAE) and child sexual abuse material (CSAM). This includes:", list: [
    "Posting, sending or asking for any sexual content involving a child, whether real, drawn or computer-generated.",
    "Grooming a child or contacting a child for a sexual purpose.",
    "Sexually extorting a child or threatening to share their images.",
    "Trafficking children, or promoting or facilitating it.",
    "Any content that encourages or trivialises the abuse of children.",
  ] },
  { h: "3. Age", p: "The platform is intended for people aged 18 and over. If we learn that an account belongs to someone younger, we delete it and its data. When the patient is a child, an adult relative submits the request, and the patient's full name is not required." },
  { h: "4. How to report", list: [
    "In the app: open the request or donor card, or the messages page, choose “Report / Block” and select the reason “Child safety”.",
    "You can block the other person from the same place, which stops contact between you.",
    "For any other content, or if you have no account, write to the email below.",
    "Do not send us a copy of any abusive image or video; describing where it is will do.",
    "If a child is in danger now, contact the police or emergency services in your country first.",
  ] },
  { h: "5. What we do when we learn of a violation", list: [
    "We review child safety reports ahead of all other reports.",
    "We remove the violating content and suspend the account responsible.",
    "We report confirmed CSAM to the competent authority in the country concerned or to the US National Center for Missing & Exploited Children (NCMEC), and we cooperate with law enforcement.",
  ] },
  { h: "6. Legal compliance", p: "We comply with the child protection laws that apply in the countries where the platform operates." },
];

export default async function ChildSafetyPage() {
  const { t, locale } = await getDict();
  const ar = locale === "ar";
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader title={t.nav.childSafety} intro={`${ar ? "آخر تحديث" : "Last updated"}: ${UPDATED}`} />
      {(ar ? AR : EN).map((s) => (
        <section key={s.h} className="card">
          <h2 className="section-title">{s.h}</h2>
          {s.p && <p className="mt-2 text-sm leading-7">{s.p}</p>}
          {s.list && <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm leading-7">{s.list.map((li) => <li key={li}>{li}</li>)}</ul>}
        </section>
      ))}
      <section className="card">
        <h2 className="section-title">{ar ? "7. مسؤول التواصل لسلامة الأطفال" : "7. Child safety contact"}</h2>
        <p className="mt-2 text-sm leading-7">
          {ar ? "للبلاغات والاستفسارات: " : "For reports and questions: "}
          <a href={`mailto:${CONTACT}?subject=Child%20safety`} className="latin font-semibold text-brand-600 underline">{CONTACT}</a>
        </p>
        <p className="mt-2 text-sm"><Link href="/privacy" className="font-semibold text-brand-600 underline">{t.nav.privacy}</Link></p>
      </section>
    </article>
  );
}
