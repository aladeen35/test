# خطوات المالك: ربط القنوات الثلاث بالوكيل (من الجوال)

> كل الخطوات تعمل من متصفح الجوال. في وحدة تحكم Google، إن ضاقت الشاشة فافتح قائمة المتصفح (⋮) وفعّل **«إصدار سطح المكتب»**.
> لن يُطلب منك أي أمر في سطر الأوامر. وكل التشغيل يجري في GitHub Actions.
> هذه المرحلة **قراءة فقط**: لن يتغيّر شيء في قنواتك.

## أولًا: مشروع Google (مرة واحدة، نحو 15 دقيقة)

1. افتح `console.cloud.google.com` وسجّل الدخول بحساب Google الذي يملك القنوات الثلاث.
2. من أعلى الصفحة: **اختيار مشروع ← مشروع جديد**. الاسم: `asmar-network` ← **إنشاء**. تأكد أنه المشروع المختار.
3. من القائمة (☰): **APIs & Services ← Library**. ابحث عن **YouTube Data API v3** ← **Enable**.
4. من القائمة: **Google Auth Platform** (قد يظهر باسم **OAuth consent screen**) ← **Get started**:
   - **App name:** `Asmar Network`. **User support email:** بريدك.
   - **Audience:** اختر **External**.
   - **Contact information:** بريدك ← وافق على الشروط ← **Create**.
5. **Data access ← Add or remove scopes**: ابحث عن `youtube` وفعّل:
   - `.../auth/youtube`
   - `.../auth/youtube.upload`
   ثم **Update ← Save**.
6. **Audience ← Publish app ← Confirm**. تأكد أن الحالة صارت **In production**.
   > مهم: في وضع **Testing** تنتهي صلاحية الربط بعد 7 أيام. لا تحتاج توثيقًا من Google ما دمت المستخدم الوحيد.
7. **Clients ← Create client**:
   - **Application type:** اختر **Desktop app** (تطبيق سطح مكتب). الاسم: `asmar-tool` ← **Create**.
   - انسخ **Client ID** و**Client secret** واحفظهما مؤقتًا في مكان آمن.

## ثانيًا: إعدادات المستودع على GitHub (مرة واحدة)

افتح `github.com/aladeen35/test` ← **Settings ← Secrets and variables ← Actions**.

1. تبويب **Variables ← New repository variable**:
   - الاسم `YT_CLIENT_ID`، والقيمة: Client ID.
   > معرّف العميل ليس سرًا، فهو يظهر داخل رابط الموافقة نفسه. لو وُضع في Secrets لأخفاه GitHub في الرابط وتعطّل.
2. تبويب **Secrets ← New repository secret**:
   - الاسم `YT_CLIENT_SECRET`، والقيمة: Client secret.
3. **رمز إداري لحفظ الأسرار تلقائيًا** (حتى لا يمرّ رمز يوتيوب عليك أو على السجل أبدًا):
   - افتح `github.com/settings/personal-access-tokens/new`.
   - **Token name:** `asmar-secrets`. **Expiration:** 30 يومًا.
   - **Repository access:** Only select repositories ← `aladeen35/test` فقط.
   - **Permissions ← Repository permissions ← Secrets:** **Read and write**. لا شيء غيره.
   - **Generate token** ← انسخه، ثم أضفه سرًّا في المستودع باسم `ASMAR_ADMIN_TOKEN`.

## ثالثًا: ربط كل قناة (كرّرها 3 مرات: asmar ثم minbar ثم edu)

> تظهر هذه الأدوات في تبويب **Actions** بعد دمج طلب الدمج في `main`.

1. **Actions ← asmar-oauth-url ← Run workflow**. اختر القناة (مثلًا `asmar`) ← **Run workflow**.
2. افتح التشغيل بعد انتهائه (نحو دقيقة) ← انزل إلى **Summary** ← اضغط **«افتح هذا الرابط في المتصفح»**.
3. في Google:
   - اختر حسابك، ثم **اختر القناة المطلوبة** من قائمة القنوات (قناة العلامة التجارية):
     - `asmar` ← أسمر (`@-asmr249`)
     - `minbar` ← منبر الحكايات (`@منبرالحكايات`)
     - `edu` ← albushra (`@Albushrasd`)
   - ستظهر رسالة **«Google hasn't verified this app»** ← **Advanced** ← **Go to Asmar Network (unsafe)**. هذا طبيعي لأنه تطبيقك أنت.
   - وافق على الصلاحيات ← **Continue**.
4. سيفتح المتصفح صفحة **لا تعمل** عنوانها يبدأ بـ `http://127.0.0.1:8080/?...code=...`. **هذا هو المطلوب.** اضغط شريط العنوان وانسخ العنوان **كاملًا**.
5. **خلال 5 دقائق** (الرمز ينتهي بسرعة):
   - **Settings ← Secrets and variables ← Actions ← New repository secret**: الاسم `YT_AUTH_CODE`، والقيمة: العنوان الذي نسخته.
   - **Actions ← asmar-oauth-exchange ← Run workflow** ← اختر **القناة نفسها** ← **Run workflow**.
6. افتح التشغيل، يجب أن ترى:
   - `Approved channel: ... (@...)`
   - `Saved YT_REFRESH_ASMAR.` (أو MINBAR أو EDU)
   والسر المؤقت `YT_AUTH_CODE` يُحذف تلقائيًا.
   - إن ظهر **«This is not @...»** فقد اخترت قناة أخرى في شاشة Google. لم يُحفظ شيء، فكرّر الخطوات من 1.
   - إن ظهر **«no refresh token»**: افتح `myaccount.google.com/permissions`، واحذف وصول **Asmar Network**، ثم كرّر.

بعد القنوات الثلاث يجب أن ترى في Secrets: `YT_REFRESH_ASMAR` و`YT_REFRESH_MINBAR` و`YT_REFRESH_EDU`.

## رابعًا: تشغيل الجرد (قراءة فقط)

1. **Actions ← asmar-inventory ← Run workflow**. اترك خيار `include_non_public` **مطفأً** ← **Run workflow**.
   > المستودع **عام**. لذلك لا تُحفظ أوصاف الفيديوهات الخاصة وغير المدرجة ووسومها، وتُحفظ عناوينها فقط حتى نوزّعها.
2. بعد انتهائه ترى الملخص في **Summary**، والنتائج في فرع جديد اسمه `asmar-inventory/run-<رقم>`.
3. أخبر الوكيل في المحادثة: «انتهى الجرد، الفرع run-<رقم>». سيراجع النتائج، ويفتح طلب دمج فيه `mapping.csv` و`inventory/SUMMARY-AR.md`.

## خامسًا: الاعتماد

راجع `mapping.csv` (يفتح جدولًا في GitHub). لكل صف:
- `keep` يبقى · `move` يُنقل · `review` يحتاج قرارك · `pause` متوقف.

عدّل ما تريد أو اكتب ملاحظاتك في المحادثة، ثم اكتب **«معتمد»**. **لن يُنفَّذ أي تغيير قبل ذلك.**

## بعد الانتهاء من الربط
- يمكنك حذف `ASMAR_ADMIN_TOKEN` إن أردت (ستحتاجه فقط لإعادة الربط)، وهو ينتهي وحده بعد 30 يومًا.
- لإلغاء وصول الأداة إلى قنواتك في أي وقت: `myaccount.google.com/permissions` ← Asmar Network ← إزالة الوصول.
