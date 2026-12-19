// Android permissions explained in plain Arabic, with a risk level.
// critical: can steal money/credentials or take over the phone.
// high: personal data or sensors. normal: harmless.
export const PERMS = {
  SEND_SMS: ["critical", "إرسال رسائل SMS (قد يكلّفك مالاً)"],
  RECEIVE_SMS: ["critical", "استقبال رسائل SMS (يمكنه قراءة رموز التحقق)"],
  READ_SMS: ["critical", "قراءة رسائلك القصيرة ورموز التحقق"],
  RECEIVE_MMS: ["high", "استقبال رسائل الوسائط"],
  READ_CALL_LOG: ["critical", "قراءة سجل مكالماتك"],
  WRITE_CALL_LOG: ["critical", "تعديل سجل مكالماتك"],
  PROCESS_OUTGOING_CALLS: ["critical", "مراقبة المكالمات الصادرة وتحويلها"],
  CALL_PHONE: ["high", "إجراء مكالمات دون فتح تطبيق الهاتف"],
  ANSWER_PHONE_CALLS: ["high", "الرد على المكالمات"],
  BIND_ACCESSIBILITY_SERVICE: ["critical", "خدمة إمكانية الوصول: قراءة الشاشة والتحكم بالتطبيقات الأخرى"],
  BIND_DEVICE_ADMIN: ["critical", "صلاحيات مدير الجهاز (قفل/مسح الهاتف)"],
  BIND_NOTIFICATION_LISTENER_SERVICE: ["critical", "قراءة كل إشعاراتك بما فيها رموز التحقق"],
  REQUEST_INSTALL_PACKAGES: ["critical", "تثبيت تطبيقات أخرى"],
  REQUEST_DELETE_PACKAGES: ["high", "طلب حذف تطبيقات"],
  SYSTEM_ALERT_WINDOW: ["critical", "الظهور فوق التطبيقات الأخرى (يُستغل في التصيّد)"],
  MANAGE_EXTERNAL_STORAGE: ["critical", "الوصول لكل الملفات في الهاتف"],
  QUERY_ALL_PACKAGES: ["high", "معرفة كل التطبيقات المثبتة"],
  ACCESS_BACKGROUND_LOCATION: ["critical", "تتبّع موقعك والتطبيق مغلق"],
  ACCESS_FINE_LOCATION: ["high", "موقعك الدقيق"],
  ACCESS_COARSE_LOCATION: ["high", "موقعك التقريبي"],
  CAMERA: ["high", "الكاميرا"],
  RECORD_AUDIO: ["high", "الميكروفون وتسجيل الصوت"],
  READ_CONTACTS: ["high", "قراءة جهات الاتصال"],
  WRITE_CONTACTS: ["high", "تعديل جهات الاتصال"],
  GET_ACCOUNTS: ["high", "معرفة الحسابات المسجّلة على الهاتف"],
  READ_PHONE_STATE: ["high", "رقم الهاتف وحالة المكالمات ومعرّف الجهاز"],
  READ_PHONE_NUMBERS: ["high", "رقم هاتفك"],
  READ_CALENDAR: ["high", "قراءة التقويم"],
  WRITE_CALENDAR: ["high", "تعديل التقويم"],
  BODY_SENSORS: ["high", "حساسات الجسم (النبض...)"],
  ACTIVITY_RECOGNITION: ["high", "التعرف على نشاطك البدني"],
  READ_EXTERNAL_STORAGE: ["high", "قراءة الصور والملفات"],
  WRITE_EXTERNAL_STORAGE: ["high", "الكتابة على ذاكرة الهاتف"],
  READ_MEDIA_IMAGES: ["high", "قراءة الصور"],
  READ_MEDIA_VIDEO: ["high", "قراءة الفيديو"],
  READ_MEDIA_AUDIO: ["normal", "قراءة الملفات الصوتية"],
  USE_BIOMETRIC: ["normal", "استخدام البصمة لتأكيد هويتك"],
  USE_FINGERPRINT: ["normal", "استخدام البصمة"],
  INTERNET: ["normal", "الاتصال بالإنترنت"],
  ACCESS_NETWORK_STATE: ["normal", "معرفة حالة الاتصال"],
  ACCESS_WIFI_STATE: ["normal", "معرفة حالة الواي فاي"],
  CHANGE_WIFI_STATE: ["normal", "تشغيل/إيقاف الواي فاي"],
  VIBRATE: ["normal", "الاهتزاز"],
  WAKE_LOCK: ["normal", "منع الهاتف من السكون"],
  FOREGROUND_SERVICE: ["normal", "العمل في الخلفية بإشعار ظاهر"],
  FOREGROUND_SERVICE_MEDIA_PLAYBACK: ["normal", "تشغيل الصوت في الخلفية"],
  RECEIVE_BOOT_COMPLETED: ["normal", "العمل عند تشغيل الهاتف"],
  POST_NOTIFICATIONS: ["normal", "إرسال إشعارات"],
  SCHEDULE_EXACT_ALARM: ["normal", "منبّهات في أوقات دقيقة"],
  USE_EXACT_ALARM: ["normal", "منبّهات في أوقات دقيقة"],
  BLUETOOTH: ["normal", "البلوتوث"],
  BLUETOOTH_CONNECT: ["normal", "الاتصال بأجهزة بلوتوث"],
  BLUETOOTH_SCAN: ["high", "البحث عن أجهزة بلوتوث قريبة"],
  NFC: ["normal", "NFC"],
  "com.android.vending.BILLING": ["normal", "مشتريات داخل التطبيق عبر Google Play"],
  "com.google.android.gms.permission.AD_ID": ["high", "معرّف الإعلانات (تتبّع إعلاني)"],
  "com.google.android.c2dm.permission.RECEIVE": ["normal", "استقبال الإشعارات"],
};

export function describePermission(full) {
  const short = full.replace(/^android\.permission\./, "");
  const hit = PERMS[short] || PERMS[full];
  if (hit) return { name: full, short, level: hit[0], ar: hit[1] };
  const own = /\.permission\.C2D_MESSAGE$|DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION$/.test(full);
  return { name: full, short, level: "normal", ar: own ? "صلاحية داخلية للتطبيق" : "صلاحية غير مصنّفة — يراجعها المراجع" , unknown: !own };
}

// Combinations that are classic banking-trojan / stalkerware patterns.
export const DANGEROUS_COMBOS = [
  { all: ["READ_SMS|RECEIVE_SMS", "BIND_ACCESSIBILITY_SERVICE"], why: "قراءة الرسائل + التحكم بالشاشة (نمط سرقة حسابات بنكية)" },
  { all: ["REQUEST_INSTALL_PACKAGES", "SYSTEM_ALERT_WINDOW"], why: "تثبيت تطبيقات + الظهور فوق التطبيقات (نمط تطبيقات التحميل الخبيثة)" },
  { all: ["BIND_NOTIFICATION_LISTENER_SERVICE", "INTERNET", "RECEIVE_BOOT_COMPLETED", "READ_CONTACTS"], why: "قراءة الإشعارات وجهات الاتصال والعمل الدائم (نمط تطبيقات التجسس)" },
  { all: ["SEND_SMS", "RECEIVE_BOOT_COMPLETED"], why: "إرسال رسائل مدفوعة تلقائياً عند تشغيل الهاتف" },
  { all: ["ACCESS_BACKGROUND_LOCATION", "RECORD_AUDIO"], why: "تتبع الموقع في الخلفية + الميكروفون (نمط التجسس)" },
];
