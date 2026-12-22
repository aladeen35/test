# دليل رفع تطبيق «أدوات الجودة» على Google Play

## 1) بيانات التطبيق

| البند | القيمة |
| :--- | :--- |
| اسم الحزمة (لا يتغير بعد الرفع) | `com.aladeen35.qualitytools` |
| الإصدار | versionName `1.0.0` · versionCode `1` |
| الملف المطلوب رفعه | `app-release.aab` (Android App Bundle موقّع) |
| أقل إصدار أندرويد | Android 7.0 (API 24) |
| الإصدار المستهدف | Android 16 (API 36) — يحقق شرط Google Play الحالي |
| الصلاحيات | الإنترنت فقط |
| الإعلانات | لا يوجد |
| الحجم | نحو 10 ميجابايت |
| التقنية | Capacitor 8 (نسخة من الموقع تعمل داخل التطبيق ومحفوظة عليه بالكامل) |

**مفتاح الرفع (Upload key):** الملف `quality-tools-upload.jks` وكلمة مروره أُرسلا لك منفصلين.
احفظهما في مكان آمن (Google Drive خاص + نسخة على جهازك). ستحتاجهما لكل تحديث. فعّل **Play App Signing** (مفعّل تلقائياً للتطبيقات الجديدة)؛ إن ضاع مفتاح الرفع يمكن طلب استبداله من Google.

بصمة الشهادة SHA-256:
`CD:D6:90:D5:D0:84:6A:6E:6B:42:BF:7E:E7:B5:54:CC:8B:DB:E0:23:D2:59:34:56:E3:64:67:39:AB:F4:FB:CC`

## 2) خطوات الرفع

1. أنشئ حساب مطوّر على https://play.google.com/console (رسوم لمرة واحدة 25 دولار، وتوثيق الهوية).
2. **Create app** ← الاسم: `أدوات الجودة وسلامة الغذاء` ← اللغة الافتراضية: العربية ← App ← Free.
3. **حساب شخصي جديد؟** Google تشترط اختباراً مغلقاً مع **12 مختبِراً على الأقل لمدة 14 يوماً** قبل طلب النشر للعامة. ارفع الملف أولاً في **Testing ← Closed testing**، أضف 12 بريداً (زملاء/أصدقاء)، ثم بعد 14 يوماً اطلب **Production access**.
4. ارفع `app-release.aab` في الإصدار، واكتب ملاحظات الإصدار (القسم 5).
5. أكمل **App content** و **Store listing** بالبيانات أدناه، ثم **Send for review**.

## 3) صفحة المتجر (Store listing)

**الاسم (30 حرفاً كحد أقصى)**
- عربي: `أدوات الجودة وسلامة الغذاء`
- English: `Food Quality & Safety Tools`

**الوصف القصير (80 حرفاً)**
- عربي: `37 أداة عملية للجودة وسلامة الغذاء: ملصقات، HACCP، سجلات، حاسبات وقاموس`
- English: `37 practical food quality & safety tools: labels, HACCP, logs, calculators`

**الوصف الكامل — عربي**
```
«أدوات الجودة» تطبيق عملي لأخصائيي الجودة وسلامة الغذاء والمشرفين في المطابخ المركزية ومطابخ المستشفيات والمصانع والمقاهي، من إعداد م. علاء الدين عمر.

الأدوات هي الشاشة الرئيسية: 37 أداة تعمل على جهازك حتى بدون إنترنت، مع بحث سريع والمفضلة وآخر ما استخدمت.

الأدوات العملية
• مولّد بطاقة المنتج بمقاسات حرارية وA4، مع مسببات الحساسية والباركود وQR
• رموز التشغيلة والتواريخ وGS1-128
• ملصقات التحضير بنظام ألوان الأيام
• باركود EAN-13 ومدقّق رقم التحقق
• الصلاحية بعد الفتح، الوزن الصافي، تكبير الوصفات وتكلفتها، مؤقتات المطبخ

السجلات والمتابعة
• قوائم تفتيش GMP/GHP، سجل الحرارة، التبريد، المعايرة، المسحات وATP، الآفات، الشكاوى، التدريب، الزيارات

الخطط والتحليل
• خطة HACCP وشجرة القرار، تقرير عدم المطابقة NCR، تحليل السبب الجذري، تقييم المخاطر، مصفوفة الحساسية، الاستدعاء الوهمي، تقييم الموردين، خطط التنظيف وأخذ العينات

الحاسبات
• تخفيف المطهرات، نسبة الامتثال، CFU، القيمة الغذائية

وأيضاً
• مصباح الجودة: دروس قصيرة واختبارات
• قاموس الجودة: أكثر من 500 مصطلح بالعربية والإنجليزية مع المرجع
• المكتبة العلمية: مراجع Codex وWHO وSFDA وISO وأدلة عربية مجانية
• أخبار سلامة الغذاء العالمية والعربية

بياناتك لك: ما تدخله في الأدوات يُحفظ على جهازك فقط، بلا إعلانات ولا تتبع. يمكنك حفظ التقارير PDF وطباعتها ومشاركتها.

تنبيه: الأدوات تعليمية ومساندة ولا تحل محل التشريعات ومتطلبات الجهات الرقابية ودراسات منشأتك.
```

**Full description — English**
```
Quality Tools is a practical app for food quality and safety professionals and supervisors in central kitchens, hospital kitchens, factories and cafés, by Eng. Alaeldeen Omer.

The tools are the home screen: 37 tools that run on your device, even offline, with quick search, favourites and recently used.

Practical tools
• Product label generator for thermal rolls and A4, with allergens, barcode and QR
• Batch and date codes, GS1-128
• Day-dot prep labels
• EAN-13 barcode generator and check-digit validator
• Shelf life after opening, net content, recipe scaling and costing, kitchen timers

Logs & monitoring
• GMP/GHP inspections, temperature log, cooling, calibration, swabs & ATP, pest control, complaints, training, visits

Plans & analysis
• HACCP plan and decision tree, NCR, root cause analysis, risk assessment, allergen matrix, mock recall, supplier evaluation, cleaning and sampling plans

Calculators
• Sanitiser dilution, compliance %, CFU, nutrition

Also
• Quality Lamp: short lessons and quizzes
• Quality Dictionary: 500+ Arabic/English terms with references
• Digital library: Codex, WHO, SFDA, ISO and free Arabic references
• Global and Arabic food safety news

Your data stays yours: what you enter is saved on your device only. No ads, no tracking. Save reports as PDF, print and share them.

Note: the tools are educational and supportive; they don't replace regulations, authority requirements or your own site studies.
```

**التصنيف:** Productivity (الإنتاجية) — أو Education.
**البريد:** aladeen35@gmail.com · **الموقع:** https://aladeen35.github.io/test/alaeldeen/

**الصور (في مجلد `store/`):**
- أيقونة 512×512: `graphics/icon-512.png`
- صورة العرض 1024×500: `graphics/feature-graphic-1024x500.png`
- لقطات الهاتف 1080×1920: `screenshots/ar-*.png` للعربية و `screenshots/en-*.png` للإنجليزية (ارفع من 4 إلى 8 لكل لغة)

## 4) محتوى التطبيق (App content)

| القسم | الإجابة |
| :--- | :--- |
| Privacy policy | https://aladeen35.github.io/test/alaeldeen/privacy.html |
| Ads | No, my app does not contain ads |
| App access | All functionality is available without special access (الأدوات لا تحتاج تسجيل دخول) |
| Target audience | 18+ (مهنيون وطلاب) — ليس موجهاً للأطفال |
| News app | No (الأخبار جزء ثانوي تعرض روابط لمصادرها) |
| Health apps | ليس تطبيقاً صحياً؛ إن سُئلت: Nutrition & weight management غير مطبقة كخدمة طبية → اختر None |
| Government app | No |
| Financial features | None |
| Content rating (IARC) | الفئة: Reference, news or educational. أجب بـ No على العنف والمحتوى الجنسي والقمار والمخدرات. **User interaction: Yes** — المستخدمون يتفاعلون (مجتمع فيه مقالات وتعليقات تُراجع قبل النشر، وزر إبلاغ، وإخفاء محتوى عضو). النتيجة المتوقعة: 3+ / Everyone أو 12+ بسبب التفاعل |

**Data safety (أمان البيانات)**
- Does your app collect or share user data? **Yes**
- Is all data encrypted in transit? **Yes** (HTTPS)
- Can users request data deletion? **Yes** — https://aladeen35.github.io/test/alaeldeen/delete-account.html
- البيانات المجمعة:
  - **Personal info → Email address**: Collected · Not shared · Optional · الغرض: Account management (فقط لمن سجّل في المجتمع، والتسجيل يتم من الموقع)
  - **Personal info → Name** (الاسم الظاهر): Collected · Optional · Account management
  - **App activity → Other user-generated content** (المقالات والتعليقات): Collected · Optional · App functionality
  - **Device or other IDs**: Collected · Not shared · Required for likes · App functionality (رقم عشوائي مجهول لعدّ الإعجابات)
- بيانات الأدوات لا تُجمع (تبقى على الجهاز) فلا تُذكر.
- **AI assistant:** يرسل نص السؤال لمزود خدمة الذكاء الاصطناعي عند استخدامه فقط → App activity → Other user-generated content: Shared · Optional · App functionality.

## 5) ملاحظات الإصدار 1.0.0
```
<ar-SA>
الإصدار الأول: 37 أداة عملية للجودة وسلامة الغذاء، قاموس 500 مصطلح، مكتبة مراجع، ودروس مصباح الجودة.
</ar-SA>
<en-US>
First release: 37 practical food quality & safety tools, a 500-term dictionary, a reference library and Quality Lamp lessons.
</en-US>
```

## 6) بناء تحديث جديد لاحقاً

```bash
cd alaeldeen
npm ci
# ارفع versionCode و versionName في android/app/build.gradle
# ضع android/keystore.properties (لا يُرفع إلى GitHub):
#   storeFile=/المسار/quality-tools-upload.jks
#   storePassword=...
#   keyAlias=upload
#   keyPassword=...
npm run android:bundle
# الملف: android/app/build/outputs/bundle/release/app-release.aab
```
يحتاج JDK 21 وAndroid SDK (platform 36). تعديل أي أداة في الموقع يصل للتطبيق بعد إعادة البناء ورفع إصدار جديد.
