/* فول مارك — خدمات ألعاب Google Play (PGS v2)
   كل المعرّفات والعتبات هنا. الغلاف آمن: إن لم يوجد window.AndroidPGS (نسخة الويب)
   فكل الدوال لا تفعل شيئاً ولا تطبع أي خطأ.
   ما يُكتسب قبل تسجيل الدخول يُحفظ على الجهاز ويُزامَن تلقائياً عند تسجيل الدخول. */
(function(){
  'use strict';

  const IDS = {
    leaderboard: 'CgkIwfjiiugVEAIQAA',            // «أعلى نقاط»: مجموع الجولة من 100
    achievements: {
      firstCorrect: 'CgkIwfjiiugVEAIQAQ',         // أول إجابة صحيحة
      goldenStreak: 'CgkIwfjiiugVEAIQAg',         // سلسلة ذهبية
      fullMark:     'CgkIwfjiiugVEAIQAw',         // علامة كاملة
      familyStar:   'CgkIwfjiiugVEAIQBA',         // نجم العائلة
      champion:     'CgkIwfjiiugVEAIQBQ',         // بطل فول مارك
    },
  };
  const THRESHOLDS = {
    goldenStreak: 5,      // 5 إجابات صحيحة متتالية في جولة واحدة
    fullMark: 100,        // جولة كاملة بلا خطأ = 100 من 100
    champion: 1000,       // مجموع تراكمي 1000 نقطة عبر كل الجولات
  };

  const KEY = 'fullmark_pgs';
  let store = {earned:[], best:0, lifetime:0};
  try{ store = Object.assign(store, JSON.parse(localStorage.getItem(KEY) || '{}')); }catch(e){}
  const save = () => { try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){} };

  /* الجسر الأصلي داخل تطبيق أندرويد (إضافة Capacitor باسم AndroidPGS) */
  (function attach(){
    const C = window.Capacitor;
    if(window.AndroidPGS || !C || !C.isNativePlatform || !C.isNativePlatform()) return;
    if(C.isPluginAvailable && !C.isPluginAvailable('AndroidPGS')) return;
    const p = (C.Plugins && C.Plugins.AndroidPGS) || (C.registerPlugin && C.registerPlugin('AndroidPGS'));
    if(p) window.AndroidPGS = p;
  })();

  const native = () => window.AndroidPGS || null;
  /* كل استدعاء يبتلع الأخطاء: لا رسائل مزعجة إن لم يكن اللاعب مسجّلاً أو فشلت الخدمة */
  function call(method, args){
    const n = native();
    if(!n || typeof n[method] !== 'function') return Promise.resolve(null);
    try{ return Promise.resolve(n[method](args || {})).catch(() => null); }
    catch(e){ return Promise.resolve(null); }
  }

  let streak = 0;

  const PGS = {
    IDS, THRESHOLDS,
    available: () => !!native(),

    score(n){
      n = Math.max(0, Math.floor(Number(n) || 0));
      if(n > store.best){ store.best = n; save(); }
      return call('submitScore', {leaderboardId: IDS.leaderboard, score: n});
    },
    unlock(key){
      const id = IDS.achievements[key];
      if(!id) return Promise.resolve(null);
      if(!store.earned.includes(key)){ store.earned.push(key); save(); }
      return call('unlock', {id});
    },
    board(){ return call('showLeaderboard', {leaderboardId: IDS.leaderboard}); },
    achievements(){ return call('showAchievements'); },

    /* ---- أحداث اللعبة (من منظور اللاعب على هذا الجهاز) ---- */
    roundStart(){ streak = 0; },
    answer(correct){
      if(!correct){ streak = 0; return; }
      streak++;
      PGS.unlock('firstCorrect');
      if(streak >= THRESHOLDS.goldenStreak) PGS.unlock('goldenStreak');
    },
    roundEnd(total){
      total = Math.max(0, Math.floor(Number(total) || 0));
      store.lifetime += total; save();
      PGS.score(total);
      if(total >= THRESHOLDS.fullMark) PGS.unlock('fullMark');
      if(store.lifetime >= THRESHOLDS.champion) PGS.unlock('champion');
    },
    familyStar(){ PGS.unlock('familyStar'); },
    lifetime: () => store.lifetime,

    /* مزامنة ما اكتُسب قبل تسجيل الدخول */
    sync(){
      return call('isAuthenticated').then(r => {
        if(!r || !r.authenticated) return false;
        store.earned.forEach(k => { const id = IDS.achievements[k]; if(id) call('unlock', {id}); });
        if(store.best > 0) call('submitScore', {leaderboardId: IDS.leaderboard, score: store.best});
        return true;
      });
    },
  };

  window.PGS = PGS;
  /* تسجيل الدخول في v2 تلقائي عند الإقلاع؛ نزامن بعده بقليل دون إزعاج اللاعب */
  if(native()) setTimeout(() => PGS.sync(), 2500);
})();
