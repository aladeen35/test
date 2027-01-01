# دليل رفع تطبيق «أدوات الجودة» على Google Play

## 1) بيانات التطبيق

| البند | القيمة |
| :--- | :--- |
| اسم الحزمة (لا يتغير بعد الرفع) | `com.aladeen35.qualitytools` |
| الإصدار | versionName `2.1.0` · versionCode `4` |
| الملف المطلوب رفعه | `quality-tools-2.1.0.aab` (Android App Bundle موقّع) |
| أقل إصدار أندرويد | Android 7.0 (API 24) |
| الإصدار المستهدف | Android 16 (API 36) — يحقق شرط Google Play الحالي |
| الصلاحيات | الإنترنت وحالة الشبكة، والاهتزاز، والشراء عبر Google Play (`com.android.vending.BILLING`) |
| الإعلانات | لا يوجد |
| المشتريات داخل التطبيق | 3 منتجات بدفعة واحدة (القسم 2ب) |
| الحجم | نحو 10 ميجابايت |
| التقنية | Capacitor 8 (نسخة من الموقع تعمل داخل التطبيق ومحفوظة عليه بالكامل) |

**مفتاح الرفع (Upload key):** الملف `quality-tools-upload.jks` وكلمة مروره أُرسلا لك منفصلين.
احفظهما في مكان آمن (Google Drive خاص + نسخة على جهازك). ستحتاجهما لكل تحديث. فعّل **Play App Signing** (مفعّل تلقائياً للتطبيقات الجديدة)؛ إن ضاع مفتاح الرفع يمكن طلب استبداله من Google.

بصمة الشهادة SHA-256:
`CD:D6:90:D5:D0:84:6A:6E:6B:42:BF:7E:E7:B5:54:CC:8B:DB:E0:23:D2:59:34:56:E3:64:67:39:AB:F4:FB:CC`

## 2) خطوات الرفع

1. أنشئ حساب مطوّر على https://play.google.com/console : رسوم 25 دولارًا لمرة واحدة (بطاقة غير مسبقة الدفع)، وتوثيق الهوية، ثم تأكيد جهاز أندرويد من تطبيق Play Console (للحساب الشخصي).
2. **Create app**: الاسم `أدوات الجودة وسلامة الغذاء`، الحزمة `com.aladeen35.qualitytools`، اللغة العربية، App، Free.
3. أكمل **App content** (القسم 4) و**Store listing** (القسم 3) من لوحة Dashboard.
4. **Test and release ← Testing ← Internal testing**: ارفع `quality-tools-2.1.0.aab` وجرّبه على جوالك.
5. الحساب الشخصي المنشأ بعد 13 نوفمبر 2023: **Closed testing** مع 12 مختبِرًا على الأقل، مشتركين 14 يومًا متصلة. من يخرج ويعود يبدأ العدّ من جديد.
6. **Dashboard ← Apply for production**: أجب عن أسئلة الاختبار. المراجعة عادة 7 أيام أو أقل.
7. **Production ← Create new release**: اختر الملف نفسه، والدول، ثم أرسل للمراجعة.

## 2ب) تفعيل الدفع

1. **ملف المدفوعات:** أنشئه واربطه بحساب المطوّر. لا يمكن تغييره بعد الربط. السعودية مدعومة. في الحساب الشخصي الذي يبيع، تعرض Google عنوانك الكامل للجميع.
2. **ارفع `quality-tools-2.1.0.aab` إلى Internal testing أولًا**: لا تظهر إعدادات المنتجات قبل نشر نسخة فيها نظام الدفع على أي مسار.
3. **Monetize with Play ← Products ← One-time products ← Create product**، وأنشئ الثلاثة بهذه المعرّفات حرفيًا (لا يمكن تغييرها ولا إعادة استخدامها):

| Product ID | الاسم عربي | Title (English) | الوصف |
| :--- | :--- | :--- | :--- |
| `labels_pack` | حزمة الملصقات والرموز | Labels & codes pack | 5 أدوات: بطاقة المنتج، رمز التشغيلة، ملصقات التحضير، باركود EAN-13، بطاقة QR |
| `plans_pack` | حزمة الخطط | Plans pack | 6 أدوات: HACCP، مسببات الحساسية، الاستدعاء، أخذ العينات، الموردون، التنظيف |
| `pro_all` | Pro — كل شيء | Pro — everything | الحزمتان، وشعارك على التقارير، والتقرير الشهري، وKPI، والزيارات، والتدريب، والعمر التخزيني |

4. حدّد السعر لكل منتج، ثم **Save changes** و**Activate**. السعر يظهر في التطبيق من Google Play مباشرة، وتستطيع تغييره دون تحديث التطبيق. لا تفعّل Multi-quantity.
5. **التجربة بلا دفع:** Manage account ← Play apps settings ← Monetization settings ← License testing، وأضف بريد المختبِرين، ثم ثبّت التطبيق من رابط Internal testing واشترِ كل منتج.
6. جرّب أيضًا: إلغاء الشراء، وإعادة التثبيت ثم «استعادة المشتريات»، وفتح أداة مشتراة بلا إنترنت.

## 3) صفحة المتجر (Store listing)

**الاسم (30 حرفاً كحد أقصى)**
- عربي: `أدوات الجودة وسلامة الغذاء`
- English: `Food Quality & Safety Tools`

**الوصف القصير (80 حرفاً)**
- عربي: `22 أداة مجانية للجودة وسلامة الغذاء، مع حزم إضافية للملصقات وخطط HACCP`
- English: `22 free food quality & safety tools, plus optional labels and HACCP packs`

**الوصف الكامل — عربي**
```
«أدوات الجودة» تطبيق عملي لأخصائيي الجودة وسلامة الغذاء والمشرفين في المطابخ المركزية ومطابخ المستشفيات والمصانع والمقاهي، من إعداد م. علاء الدين عمر.

الأدوات هي الشاشة الرئيسية: 37 أداة تعمل على جهازك حتى بدون إنترنت، منها 22 أداة مجانية دائمًا، والباقي يُفتح بدفعة واحدة بلا اشتراك.

المشتريات الاختيارية
• حزمة الملصقات والرموز: 5 أدوات
• حزمة الخطط: 6 أدوات، منها خطة HACCP ومصفوفة الحساسية والاستدعاء
• Pro: كل ما سبق، مع شعار منشأتك على التقارير، والتقرير الشهري، ولوحة KPI، ومخطط الزيارات، ومصفوفة التدريب، ودراسة العمر التخزيني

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

The tools are the home screen: 37 tools that run on your device, even offline. 22 are always free; the rest unlock with a one-time payment, no subscription.

Optional purchases
• Labels & codes pack: 5 tools
• Plans pack: 6 tools, including the HACCP plan, allergen matrix and mock recall
• Pro: all of the above, plus your company logo on reports, the monthly report, KPI dashboard, visit planner, training matrix and shelf-life study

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

**الصور (في هذا الملف المضغوط):**
- أيقونة 512×512: `graphics/icon-512.png`
- صورة العرض 1024×500: `graphics/feature-graphic-1024x500.png`
- لقطات الهاتف 1080×1920: `screenshots/ar-*.png` للعربية و `screenshots/en-*.png` للإنجليزية (ارفع من 4 إلى 8 لكل لغة)

## 4) محتوى التطبيق (App content)

| القسم | الإجابة |
| :--- | :--- |
| Privacy policy | https://aladeen35.github.io/test/alaeldeen/privacy.html |
| Ads | No, my app does not contain ads |
| App access | لا يوجد تسجيل دخول، لكن بعض الأدوات مدفوعة: اختر أن جزءًا من التطبيق مقيّد، واكتب: "No login. Some tools unlock through Google Play one-time purchases: labels_pack, plans_pack, pro_all." |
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

## 5) ملاحظات الإصدار 2.1.0
```
<ar-SA>
22 أداة مجانية للجودة وسلامة الغذاء. جديد: حزمة الملصقات، وحزمة الخطط، وPro مع شعار منشأتك على التقارير وتقرير شهري مجمّع. دفعة واحدة بلا اشتراك.
</ar-SA>
<en-US>
22 free food quality & safety tools. New: a Labels pack, a Plans pack, and Pro with your company logo on reports and a combined monthly report. One payment, no subscription.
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
