// Albushra HQ — the 3D office of ameer.albushra.app/hq.html. A small game: every
// product and every connected agent has a private office with its own logo, a
// realistic character in a branded T-shirt with a random daily routine, and the
// owner can walk around in third person, sit down with an agent to chat, call a
// meeting and dress the characters. Live data from /api/state and /api/agents
// (owner-only, worker/ameer.js). Building: world.js, people: avatars.js + people.js.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DESKS } from "./desks.js";
import { Person, Nav } from "./people.js";
import { buildAvatar, logoTexture, monogram, LOOKS, SKINS } from "./avatars.js";
import { buildWorld, chairMesh, DESK } from "./world.js";
import { radial } from "./textures.js";

const $ = (id) => document.getElementById(id);
const lin = (h) => new THREE.Color(h);
const root = document.documentElement;
let lang = "ar";
try { if (localStorage.getItem("ameer-lang") === "en") lang = "en"; } catch (e) {}
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- text ---------- */
const T = {
  look: ["المظهر", "Look"], light: ["الإضاءة", "Lighting"], auto: ["تلقائي", "Auto"], evening: ["مساء دافئ", "Warm evening"], quality: ["الجودة", "Quality"], high: ["عالية", "High"], lightQ: ["خفيفة", "Light"],
  person: ["الشخصية", "Character"], skin: ["درجة البشرة", "Skin tone"], glasses: ["نظارة", "Glasses"], logo: ["شعار المكتب والتيشيرت", "Office and T-shirt logo"], upload: ["اختر صورة", "Choose image"], resetLogo: ["الشعار الأصلي", "Original logo"],
  change: ["غيّر الشكل", "Change look"], myLook: ["شخصيتي", "My character"], coffee: ["ركن القهوة", "Coffee corner"], all: ["المقر كاملًا", "Whole HQ"], saving: ["يُحفظ…", "Saving…"], tooBig: ["الصورة كبيرة جدًا", "Image too large"],
  ask: ["اسأل الوكلاء جميعًا", "Ask all agents"], askPh: ["مثال: ما أهم شيء نعمل عليه هذا الأسبوع؟", "e.g. What matters most this week?"], send: ["اطرح السؤال", "Ask"], waiting: ["بانتظار رأي", "Waiting for"], meetHint: ["يرد كل وكيل من زاوية قسمه. الردود تصل عند فحص Claude القادم للوحة (كل ساعتين).", "Each agent answers for its department. Answers arrive when Claude next checks the dashboard (every two hours)."],
  noMeet: ["لا اجتماعات بعد. اطرح أول سؤال.", "No meetings yet. Ask the first question."], bTodo: ["جديدة", "New"], bDoing: ["قيد التنفيذ", "In progress"], bYou: ["تنتظرك", "Waiting for you"], bDone: ["منجزة", "Done"], board: ["لوحة المهام", "Task board"], failed: ["تعذّر الحفظ، حاول مرة أخرى", "Could not save, try again"],
  company: ["البشرى للتكنولوجيا", "Albushra Technology"], hq: ["المقر", "HQ"],
  appsUp: ["تطبيقات تعمل", "Apps up"], today: ["إيداعات اليوم", "Commits today"], claude7: ["Claude ٧ أيام", "Claude 7d"],
  prs: ["طلبات دمج مفتوحة", "Open PRs"], devices: ["أجهزة متصلة", "Devices online"], activity: ["آخر حركة في الشركة", "Latest activity"],
  menu: ["القائمة", "Menu"], system: ["نظام الشركة", "Company system"], meeting: ["اجتماع", "Meeting"], manager: ["مكتب المدير", "Manager's office"],
  products: ["المنتجات", "Products"], claude: ["أعمال Claude", "Claude's work"], tasks: ["المهام", "Tasks"], devicesTab: ["الأجهزة", "Devices"],
  platforms: ["المنصات", "Platforms"], orders: ["الطلبات", "Orders"], payments: ["المدفوعات", "Payments"], customers: ["العملاء", "Customers"],
  support: ["الدعم والشكاوى", "Support"], social: ["استوديو السوشيال", "Social studio"], hire: ["وظّف", "Hire"], team: ["الفريق", "Team"],
  reports: ["تقارير", "Reports"], skills: ["المهارات", "Skills"], calls: ["مكالمات", "Calls"], soon: ["قريبًا", "Soon"],
  dashboard: ["اللوحة", "Dashboard"], day: ["نهار", "Day"], night: ["ليل", "Night"], logout: ["تسجيل الخروج", "Log out"],
  loading: ["جارٍ تجهيز المقر…", "Preparing the HQ…"], hireDesk: ["+ وظّف", "+ Hire"], up: ["يعمل", "Up"], down: ["متوقف", "Down"],
  site: ["الموقع", "Site"], repo: ["المستودع", "Repository"], lastPush: ["آخر دفع", "Last push"], ci: ["آخر نشر", "Last deploy"],
  claudeCommits: ["إيداعات Claude (٣٠ يومًا)", "Claude commits (30d)"], open: ["فتح", "Open"], close: ["إغلاق", "Close"],
  sessions: ["جلسات", "sessions"], commits: ["إيداعات", "commits"], passing: ["ناجح", "Passing"], failing: ["فاشل", "Failing"], running: ["يعمل الآن", "Running"],
  noData: ["لا توجد بيانات بعد", "No data yet"], meetingSoon: ["اجتماع الوكلاء الأذكياء يأتي في المرحلة الخامسة: تكتب سؤالًا فيرد كل وكيل من زاوية قسمه.", "The AI agents meeting comes in phase 5: ask a question and each agent answers for its department."],
  soonMsg: ["هذا القسم يحتاج قاعدة بيانات الطلبات والمدفوعات (المرحلة الرابعة).", "This needs the orders/payments database (phase 4)."],
  hireMsg: ["مكتب فارغ. أضف وكيلًا من تبويب «الوكلاء» فيأخذه.", "Empty office. Add an agent in the Agents tab and it moves in."],
  summary: ["الملخص", "Summary"], needsYou: ["يحتاج قرارك", "Needs you"], allGood: ["كل شيء يعمل", "All good"], router: ["الموجّه", "Router"],
  lastSync: ["آخر مزامنة", "Last sync"], online: ["متصل", "Online"],
  sit: ["اجلس وتحدّث مع الوكيل", "Sit and talk to the agent"], walk: ["تجوّل في المقر", "Walk around"], walkEnd: ["إنهاء التجوّل", "Stop walking"],
  hello: ["أهلًا!", "Hi!"], seen: ["آخر اتصال", "seen"], notYet: ["لم يتصل بعد", "not connected yet"], needsKey: ["ينتظر مفتاحه", "needs its key"],
  openai: ["ChatGPT جاهز", "ChatGPT ready"], gemini: ["Gemini جاهز", "Gemini ready"], manus: ["Manus جاهز", "Manus ready"], extAgent: ["وكيل من الخارج", "External agent"],
  via: ["عبر", "via"], role: ["مهمته", "Responsibility"], noRole: ["لم تُحدَّد بعد", "Not set yet"], manageExt: ["إدارة الوكلاء والمفاتيح", "Manage agents & keys"], provider: ["الربط", "Connection"], model: ["النموذج", "Model"], waveE: ["لوّح", "Wave"], clapE: ["صفّق", "Clap"], walkHint: ["حرّك العصا أو المس الأرض. المس موظفًا لتجلس معه.", "Use the stick or tap the floor. Tap an employee to sit with them."], you: ["أنت", "You"], workOrders: ["أوامر العمل", "Work orders"],
};
const t = (k) => (T[k] ? T[k][lang === "en" ? 1 : 0] : k);
const tx = (o) => (o && typeof o === "object" ? o[lang] || o.ar || o.en : o || "");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nf = (x) => (x == null || isNaN(x) ? "–" : Number(x).toLocaleString(lang === "en" ? "en-US" : "ar-EG"));
function ago(iso) {
  if (!iso) return "–";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang === "en" ? "en" : "ar", { numeric: "auto" });
  if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}
const within = (iso, days) => iso && Date.now() - new Date(iso).getTime() < days * 864e5;

/* ---------- renderer / scene / camera ---------- */
const stage = $("stage");
const prefs = { light: "auto", quality: "auto", me: { look: "m7", skin: 0, glasses: 0 }, agents: {} };
try { Object.assign(prefs, JSON.parse(localStorage.getItem("hq-scene") || "{}")); } catch (e) {}
const weak = (navigator.hardwareConcurrency || 4) <= 4 || Math.min(screen.width, screen.height) < 350;
let light = prefs.quality === "light" || (prefs.quality === "auto" && weak);
const renderer = new THREE.WebGLRenderer({ antialias: !light, powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
stage.prepend(renderer.domElement);
const labels = new CSS2DRenderer();
labels.domElement.className = "labels";
renderer.domElement.after(labels.domElement);
function applyQuality() {
  light = prefs.quality === "light" || (prefs.quality === "auto" && (weak || autoLight));
  renderer.setPixelRatio(Math.min(devicePixelRatio, light ? 1.25 : 2));
  renderer.shadowMap.enabled = !light;
  scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
}
let autoLight = false;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(32, 1, 0.3, 260);
const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.09, minPolarAngle: 0.3, maxPolarAngle: 1.42, minDistance: 2.6, maxDistance: 90, screenSpacePanning: false, zoomToCursor: false });
const isPhone = () => window.innerWidth <= 820;
const isTall = () => stage.clientWidth / Math.max(1, stage.clientHeight) < 0.85;

const hemi = new THREE.HemisphereLight(0xfff6e6, 0x4a4560, 0.9);
const sun = new THREE.DirectionalLight(0xfff0d8, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
const spot = new THREE.SpotLight(0xffdfb0, 0, 9, 0.75, 0.8, 1.4); // follows the office you look at
scene.add(hemi, sun, sun.target, spot, spot.target);
const SUN = V3(9, 17, 12);

const LIGHTS = {
  day: { bg: "#DDE3EA", hemi: 0.6, sun: 1.55, sunC: 0xfff0d8, env: 0.38, led: 1.5, pool: 0.13, sky: "day", exp: 0.92, spot: 14 },
  evening: { bg: "#3A2E3F", hemi: 0.42, sun: 1.05, sunC: 0xffb877, env: 0.3, led: 2.6, pool: 0.34, sky: "night", exp: 1.02, spot: 22 },
  night: { bg: "#0D1020", hemi: 0.3, sun: 0.42, sunC: 0x9fb4ff, env: 0.2, led: 3, pool: 0.42, sky: "night", exp: 1.08, spot: 30 },
};
let world = null;
function setLight(name = prefs.light) {
  const h = new Date().getHours();
  const k = LIGHTS[name] ? name : h >= 6 && h < 16 ? "day" : h >= 16 && h < 20 ? "evening" : "night";
  const L = LIGHTS[k];
  root.dataset.mode = k;
  scene.background = lin(L.bg);
  hemi.intensity = L.hemi; sun.intensity = L.sun; sun.color.set(L.sunC);
  scene.environmentIntensity = L.env; renderer.toneMappingExposure = L.exp; spot.userData.max = L.spot;
  if (!world) return;
  world.M.led.emissiveIntensity = L.led; world.M.pool.opacity = L.pool;
  world.skyMat.map = world.sky[L.sky]; world.skyMat.needsUpdate = true;
  for (const id in world.offices) world.offices[id].wall.material.emissiveIntensity = k === "day" ? 0.3 : 0.62;
}

/* ---------- camera moves ---------- */
let fly = null, focused = null;
function flyTo(target, pos, secs = 1.1) {
  fly = { t: 0, secs: RM ? 0.01 : secs, a: controls.target.clone(), b: target, p: camera.position.clone(), q: pos };
}
// Panels cover part of the screen: move the projection so the subject stays in view.
let shift = { x: 0, y: 0 }, shiftTo = { x: 0, y: 0 };
function shiftView() {
  const w = stage.clientWidth, h = stage.clientHeight;
  shiftTo = { x: 0, y: 0 };
  const chat = window.AmeerChat && window.AmeerChat.isOpen(), pan = !$("panel").hidden;
  if (isPhone()) {
    const r = stage.getBoundingClientRect();
    if (chat) shiftTo.y = (r.bottom - window.innerHeight * 0.36) / 2;
    else if (pan) shiftTo.y = Math.max(0, r.bottom - $("panel").getBoundingClientRect().top) / 2;
    shiftTo.y = Math.min(shiftTo.y, h * 0.4);
  } else if (chat || pan) shiftTo.x = (root.dir === "rtl" ? -1 : 1) * Math.min(w * 0.13, 150);
}
function applyShift(dt) {
  const k = 1 - Math.exp(-dt * 6);
  shift.x += (shiftTo.x - shift.x) * k; shift.y += (shiftTo.y - shift.y) * k;
  const w = stage.clientWidth, h = stage.clientHeight;
  if (Math.abs(shift.x) + Math.abs(shift.y) > 0.5) camera.setViewOffset(w, h, shift.x, shift.y, w, h); else if (camera.view?.enabled) camera.clearViewOffset();
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  camera.aspect = w / h;
  camera.fov = isTall() ? 46 : 32;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  labels.setSize(w, h);
  shiftView();
}
function homeView() {
  const tall = isTall(), t2 = Math.tan((camera.fov * Math.PI) / 360);
  if (tall) { const d = (world.W / 2 + 0.6) / (t2 * camera.aspect); return { target: V3(0, 0, world.Z0 + 11.5), dir: V3(0.12, 0.98, 0.95), d: Math.min(d, 48) }; }
  const d = Math.max((world.W / 2 + 1.5) / (t2 * camera.aspect), (world.D / 2 + 1) / (t2 * 1.25));
  return { target: V3(0.6, 0, 0.6), dir: V3(0.42, 0.92, 1), d };
}
function home() {
  if (walkMode) return setWalk(false);
  if (seated && window.AmeerChat) window.AmeerChat.close();
  closePanel(); markOffice(null);
  const v = homeView();
  flyTo(v.target, v.target.clone().addScaledVector(v.dir.normalize(), v.d));
}
function focusRoom(r, wide = 1) {
  // high enough to look over the wall of the row in front (2.7 m, 7.6 m away)
  const tall = isTall(), target = V3(r.x, 1.0, r.z + 2);
  flyTo(target, target.clone().add(V3(tall ? 0.35 : 1.5, (tall ? 3 : 2.75) * wide, (tall ? 7.2 : 6.7) * wide)));
  focused = r;
}
const focusOffice = (id) => { const d = deskById[id]; if (d) focusRoom(d.office); };

/* ---------- people ---------- */
const employees = [], pickables = [], deskById = {};
const blobTex = new THREE.CanvasTexture(radial("rgba(0,0,0,0.5)", "rgba(0,0,0,0)"));
const EXT_LOOKS = { man: ["m5", "m1", "m7", "m2", "m3"], woman: ["f3", "f4", "f6", "f5", "f1"] };
function decorate(p, height) {
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.renderOrder = 1; p.holder.add(blob); p.blob = blob;
  const el = document.createElement("span"); el.className = "bub"; el.hidden = true;
  const o = new CSS2DObject(el); o.position.set(0, height + 0.12, 0); p.holder.add(o); p.bubble = el;
}
const lookOf = (dep, n = 0) => {
  const s = prefs.agents[dep.id] || {}, l = EXT_LOOKS[dep.kind === "woman" ? "woman" : "man"];
  return { look: LOOKS[s.look] ? s.look : dep.look || l[n % l.length], skin: s.skin ?? dep.skin ?? n % 3, glasses: s.glasses ?? dep.glasses ?? (n % 3 === 1 ? 1 : 0) };
};
const logoUrlOf = (dep) => prefs.agents[dep.id]?.logo || (dep.icon ? `/hq-assets/icons/${dep.icon}.webp` : null);
async function logoOf(dep) {
  const u = logoUrlOf(dep);
  return (u && (await logoTexture(u))) || monogram(tx(dep.name).replace(/^ال/, "").charAt(0).toUpperCase(), dep.color);
}
let extCount = 0;
async function makePerson(d) {
  const dep = d.dep, L = lookOf(dep, d.n);
  const a = await buildAvatar({ ...L, color: dep.color, logo: await logoOf(dep), seed: d.i * 13 + 5 });
  const e = new Person({ ...a, seat: d.seat, seed: d.i * 7 + 3, rm: RM });
  e.dep = dep; e.home = d.seat; e.office = d.office; e.status = d.st || "idle";
  const old = d.emp;
  if (old) { sendHome(old); scene.remove(old.holder); old.bubble.remove(); employees.splice(employees.indexOf(old), 1); pickables.splice(pickables.indexOf(old.holder), 1); }
  scene.add(e.holder); decorate(e, a.height); e.holder.userData.dep = dep.id;
  employees.push(e); pickables.push(e.holder); d.emp = e;
  if (seated === dep.id) { e.talk = "idle"; e.look = owner?.pos; }
  return e;
}
function tag(dep, o) {
  const el = document.createElement("button");
  el.type = "button"; el.className = "tag"; el.style.setProperty("--c", dep.color);
  el.innerHTML = `<b>${esc(tx(dep.name))}</b><span class="st">…</span>`;
  el.addEventListener("click", (ev) => { ev.stopPropagation(); openDesk(dep.id); });
  const c = new CSS2DObject(el); c.position.set(o.x, 2.95, o.z + 0.2); scene.add(c);
  return el;
}

/* ---------- walking: floor plan and daily trips ---------- */
let nav = null;
const taken = new Set();
let owner = null, walkMode = false, seated = null, gathering = null;
const maxWalkers = () => (RM ? 0 : light ? 1 : 3);
function startTrip(p) {
  if (gathering || employees.filter((e) => e.trip).length >= maxWalkers()) return;
  const others = employees.filter((e) => e !== p && !e.away && !e.talk && e.status !== "sleeping");
  let s;
  if (others.length && p.rng() < 0.4) {
    const c = others[Math.floor(p.rng() * others.length)];
    s = { id: "visit:" + c.dep.id, x: c.office.x + 0.95, z: c.office.z + DESK.z + 1.05, face: Math.PI + 0.55, acts: ["talk", "crossed", "talk"], host: c };
  } else {
    const free = world.spots.filter((k) => !taken.has(k.id)).sort((a, b) => Math.hypot(a.x - p.pos.x, a.z - p.pos.z) - Math.hypot(b.x - p.pos.x, b.z - p.pos.z)).slice(0, 5);
    if (!free.length) return;
    s = free[Math.floor(p.rng() * free.length)];
  }
  if (taken.has(s.id)) return;
  taken.add(s.id); p.trip = s;
  p.walkTo(s.x, s.z, nav, () => {
    p.faceYaw = s.face; p.standAct = s.acts[Math.floor(p.rng() * s.acts.length)];
    p.tripEnd = time + 8 + p.rng() * 12;
    if (s.host) { s.host.look = p.pos; s.host.setAct("neighbour", 12); s.host.side = 0.6; }
  });
}
function dropTrip(p) { if (p.trip) { if (p.trip.host) p.trip.host.look = null; taken.delete(p.trip.id); p.trip = null; } p.tripEnd = 0; p.faceYaw = null; p.standAct = "idle"; }
function goBack(p) { dropTrip(p); p.walkTo(p.home.stand.x, p.home.stand.z, nav, () => p.sitDown(p.home)); }
function sendHome(p) { dropTrip(p); p.seat = p.home; p.placeSeated(); }

const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), ball = new THREE.Sphere(V3(0, 0, 0), 1.3);
let tick2 = 0, time = 0;
function updatePeople(dt) {
  frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  tick2++;
  employees.forEach((p, i) => {
    if (p.mode === "seated" && p.wantsTrip && !p.talk && !gathering) { p.wantsTrip = false; startTrip(p); }
    if (p.trip && p.mode === "stand" && p.tripEnd && time > p.tripEnd) goBack(p);
    if (owner && owner.holder.visible && !p.trip?.host && !gathering) {
      const d = owner.pos.distanceTo(p.pos);
      if (p.talk) p.look = owner.pos;
      else if (d < 3.6) {
        p.look = owner.pos;
        if (d < 2.6 && time > (p.greeted || 0) && p.status !== "sleeping") { p.greeted = time + 45; p.gesture("wave", 2.2, 0.2 + p.rng() * 0.5); say(p, t("hello"), 2.4); }
      } else if (p.look === owner.pos) p.look = null;
    }
    // people out of view or far away are animated less often
    ball.center.set(p.pos.x, 0.9, p.pos.z);
    const seen = frustum.intersectsSphere(ball), far = camera.position.distanceToSquared(p.pos) > 900;
    p.skip = (p.skip || 0) + dt;
    p.holder.visible = seen || p.away;
    if (!seen ? (tick2 + i) % 12 : far && (tick2 + i) % 2) return;
    p.update(Math.min(p.skip, 0.25), time); p.skip = 0;
    p.blob.position.y = 0.03 - p.pos.y;
  });
  if (owner && owner.holder.visible) {
    stickMove();
    owner.update(dt, time);
    owner.blob.position.y = 0.03 - owner.pos.y;
    if (walkMode && !seated) follow(dt);
  }
}
function say(p, text, secs) {
  if (!p.bubble) return;
  p.bubble.textContent = text; p.bubble.hidden = false; p.bubble.dataset.v = "say";
  clearTimeout(p.sayT);
  p.sayT = setTimeout(() => { p.bubble.hidden = true; p.bubble.dataset.v = ""; }, secs * 1000);
}

/* ---------- the owner ---------- */
async function ownerAvatar(rebuild = false) {
  if (owner && !rebuild) return owner;
  const L = prefs.me, logo = await logoTexture("/brand/mark.png");
  const a = await buildAvatar({ look: LOOKS[L.look] ? L.look : "m7", skin: L.skin || 0, glasses: !!L.glasses, color: "#13294B", logo, seed: 77 });
  const o = new Person({ ...a, seed: 99, rm: RM });
  o.maxSpeed = 1.9; o.status = "guest"; o.holder.visible = false;
  o.pos.copy(owner ? owner.pos : V3(world.spawn.x, 0, world.spawn.z)); o.yaw = owner ? owner.yaw : Math.PI;
  scene.add(o.holder); decorate(o, a.height);
  const el = document.createElement("span"); el.className = "place you"; el.style.setProperty("--c", "#C9A24B"); el.textContent = t("you");
  const lab = new CSS2DObject(el); lab.position.set(0, 1.98, 0); o.holder.add(lab); o.label = el;
  if (owner) { o.holder.visible = owner.holder.visible; if (owner.mode === "seated") { o.seat = owner.seat; o.placeSeated(); } scene.remove(owner.holder); owner.bubble.remove(); owner.label.remove(); }
  owner = o;
  return owner;
}
async function sit(id) {
  const d = deskById[id];
  if (!d || !window.AmeerChat) return;
  if (gathering) endGathering();
  if (seated && seated !== id) standUp(false);
  closePanel(); markOffice(id);
  const o = await ownerAvatar(), e = d.emp;
  if (e && e.away) sendHome(e);
  if (e) { e.talk = "idle"; e.look = o.pos; }
  seated = id;
  const open = () => {
    if (seated !== id) return;
    // over the owner's shoulder, looking at the agent
    const tall = isTall(), target = V3(d.x, 1.0, d.z + 2.35);
    flyTo(target, target.clone().add(tall ? V3(0.75, 1.05, 4) : V3(1.35, 0.85, 3.9)));
    focused = d.office;
    window.AmeerChat.open(id, { seated: true, logo: d.logoUrl, onClose: () => standUp(true) });
    shiftView();
  };
  if (walkMode && o.holder.visible) { o.onSeated = open; o.walkTo(d.guest.stand.x, d.guest.stand.z, nav, () => o.sitDown(d.guest)); }
  else { o.seat = d.guest; o.holder.visible = true; o.placeSeated(); open(); }
}
function standUp(goHome) {
  const d = seated && deskById[seated];
  if (d && d.emp) { d.emp.talk = null; d.emp.look = null; }
  const id = seated;
  seated = null;
  if (owner) {
    if (walkMode && owner.seat) owner.walkTo(owner.seat.stand.x, owner.seat.stand.z + 0.4, nav);
    else { owner.holder.visible = false; owner.mode = "stand"; owner.path = []; }
  }
  shiftView();
  if (goHome && !walkMode && id) openDesk(id);
}
window.addEventListener("ameer-chat", (ev) => {
  const d = deskById[ev.detail.id];
  if (!d || !d.emp || seated !== ev.detail.id) return;
  if (ev.detail.type === "thinking") d.emp.talk = "thinking";
  if (ev.detail.type === "reply") { d.emp.talk = "reply"; d.emp.gestureUntil = time + 2.5; load(); }
});

/* ---------- walk mode: third person, stick, keys, tap to walk ---------- */
const marker = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 36), new THREE.MeshBasicMaterial({ color: lin("#F2C75C"), transparent: true, depthWrite: false }));
marker.rotation.x = -Math.PI / 2; marker.visible = false; scene.add(marker);
async function setWalk(on) {
  if (on === walkMode) return;
  walkMode = on;
  root.classList.toggle("walking", on);
  $("walk-btn").setAttribute("aria-pressed", String(on));
  $("walk-btn").querySelector("span").textContent = t(on ? "walkEnd" : "walk");
  closePanel(); markOffice(null);
  controls.touches = on ? { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.enablePan = !on; controls.maxDistance = on ? 9 : 90;
  if (on) {
    const o = await ownerAvatar();
    if (!o.holder.visible) { o.pos.set(world.spawn.x, 0, world.spawn.z); o.yaw = Math.PI; o.mode = "stand"; o.holder.visible = true; }
    const target = V3(o.pos.x, 1.35, o.pos.z);
    flyTo(target, target.clone().add(V3(0.5, 1.5, isTall() ? 5.4 : 4.6)), 1.4);
    spot.intensity = 0; focused = null;
  } else {
    if (seated && window.AmeerChat) window.AmeerChat.close();
    if (owner) owner.holder.visible = false;
    marker.visible = false;
    home();
  }
}
function walkOwnerTo(x, z, then) {
  if (!owner) return;
  if (seated) window.AmeerChat && window.AmeerChat.close();
  const [fx, fz] = nav.nearest(x, z);
  marker.position.set(fx, 0.035, fz); marker.visible = true;
  owner.standAct = "idle"; owner.faceYaw = null;
  owner.walkTo(fx, fz, nav, () => { marker.visible = false; if (then) then(); });
}
const off = V3(0, 0, 0);
function follow(dt) {
  if (fly) return;
  const k = 1 - Math.exp(-dt * 7);
  off.set(owner.pos.x, 1.35, owner.pos.z).sub(controls.target).multiplyScalar(k);
  controls.target.add(off); camera.position.add(off);
  // swing slowly behind the walker while the stick is used
  if (stick.active && !dragging && owner.vel > 0.3) {
    const back = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    let d = owner.yaw + Math.PI - back; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 2.4) { const a = d * (1 - Math.exp(-dt * 0.9)), rel = camera.position.clone().sub(controls.target).applyAxisAngle(V3(0, 1, 0), a); camera.position.copy(controls.target).add(rel); }
  }
}
const keys = new Set(), stick = { x: 0, y: 0, active: false };
let dragging = false;
addEventListener("keydown", (e) => { if (walkMode && /^(Arrow|Key[WASD])/.test(e.code) && !e.target.closest("input,textarea,select")) { keys.add(e.code); e.preventDefault(); } });
addEventListener("keyup", (e) => keys.delete(e.code));
{
  const el = $("stick"), knob = el.firstElementChild;
  const move = (e) => { const r = el.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * R * 0.6}px, ${y * R * 0.6}px)`; };
  const end = () => { stick.active = false; stick.x = stick.y = 0; knob.style.transform = ""; };
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); stick.active = true; move(e); e.preventDefault(); });
  el.addEventListener("pointermove", (e) => stick.active && move(e));
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
}
function stickMove() {
  if (!walkMode || seated || ["sit", "seated", "rise"].includes(owner.mode)) return;
  let sx = stick.x, sy = stick.y;
  if (keys.has("ArrowUp") || keys.has("KeyW")) sy -= 1;
  if (keys.has("ArrowDown") || keys.has("KeyS")) sy += 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) sx += 1;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) sx -= 1;
  const l = Math.min(1, Math.hypot(sx, sy));
  if (l < 0.15) { if (owner.byStick) { owner.byStick = false; owner.path = []; owner.maxSpeed = 1.9; } return; }
  const f = controls.target.clone().sub(camera.position).setY(0).normalize();
  const v = f.clone().multiplyScalar(-sy).add(V3(-f.z, 0, f.x).multiplyScalar(sx)).normalize();
  // slide along furniture instead of stopping dead
  let hit = null;
  for (const a of [0, 0.5, -0.5, 1, -1, 1.4, -1.4]) { const w = v.clone().applyAxisAngle(V3(0, 1, 0), a); if (nav.free(owner.pos.x + w.x * 0.45, owner.pos.z + w.z * 0.45)) { hit = w; break; } }
  if (!hit) { owner.path = []; return; }
  owner.byStick = true; owner.maxSpeed = 0.7 + 1.5 * l;
  owner.path = [V3(owner.pos.x + hit.x * 1.6, 0, owner.pos.z + hit.z * 1.6)];
  owner.then = null; owner.faceYaw = null; marker.visible = false;
  if (owner.mode === "stand") owner.mode = "walk";
}
function emote(name) {
  if (!owner || !owner.holder.visible) return;
  owner.gesture(name, 2.6);
  for (const p of employees) if (p.pos.distanceTo(owner.pos) < 7) { p.gesture(name, 2.4, 0.3 + p.rng() * 0.6); p.look = owner.pos; }
}

/* ---------- offices ---------- */
async function build() {
  let ext = [];
  try {
    const r = await fetch("/api/agents", { cache: "no-store", credentials: "same-origin" });
    if (r.ok) { const j = await r.json(); ext = (j.agents || []).filter((a) => a.ext); orders = j.orders || []; }
  } catch (e) { /* the office still opens without them */ }
  try { const r = await fetch("/api/look", { cache: "no-store" }); if (r.ok) { const j = await r.json(); prefs.agents = j.look.agents || {}; if (j.look.me) prefs.me = j.look.me; } } catch (e) {}
  const deps = [...DESKS.filter(Boolean), ...ext];
  await Promise.race([document.fonts.load("800 60px Alexandria", "أمير Aa"), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  const logos = await Promise.all(deps.map(logoOf));
  const cols = isTall() ? 3 : deps.length > 11 ? 5 : 5;
  world = buildWorld(scene, deps.map((dep, i) => ({ dep, name: tx(dep.name), logo: logos[i].userData.canvas })), cols, { hire: lang === "en" ? "Free office" : "مكتب فارغ", coffee: lang === "en" ? "Coffee" : "القهوة", manager: lang === "en" ? "Manager" : "مكتب المدير" });
  logoTexture("/brand/mark.png").then((x) => x && world.manager.panel(x.userData.canvas));
  world.spawn = { x: world.meeting.x, z: Math.min(world.meeting.z + 6.2, -world.Z0 - 0.7) };
  nav = new Nav(world.X0 + 0.3, world.Z0 + 0.2, world.X0 + world.W - 0.25, world.Z0 + world.D - 0.25, 0.2);
  world.rects.forEach((r) => nav.rect(...r, 0.2)); world.circles.forEach((c) => nav.circle(...c, 0.2));
  const m = world.meeting;
  m.seats = m.seats.map((s) => { const c = chairMesh(world.M, "#2B2F52"); c.position.set(s.x, 0, s.z); c.rotation.y = s.yaw; scene.add(c); const bx = -Math.sin(s.yaw), bz = -Math.cos(s.yaw); return { pos: V3(s.x, DESK.seatY, s.z), yaw: s.yaw, stand: V3(s.x + bx * 0.75, 0, s.z + bz * 0.75), chair: c, chairPos: c.position.clone(), chairYaw: s.yaw, chairSlide: V3(bx, 0, bz) }; });
  world.boardMesh && pickables.push(world.boardMesh);
  let n = 0;
  deps.forEach((dep, i) => {
    const o = world.offices[dep.id];
    const chair = chairMesh(world.M, dep.color); chair.position.set(o.x, 0, o.z + DESK.seatZ); scene.add(chair);
    const gc = chairMesh(world.M, "#D9C08A"); const gx = o.x + DESK.guestX, gy = Math.PI - 0.42; gc.position.set(gx, 0, o.z + DESK.guestZ); gc.rotation.y = gy; scene.add(gc);
    gc.userData.sit = dep.id; pickables.push(gc);
    const d = (deskById[dep.id] = { dep, i, n: dep.ext ? n++ : 0, x: o.x, z: o.z, office: o, logoUrl: logoUrlOf(dep), label: tag(dep, o) });
    d.seat = { pos: V3(o.x, DESK.seatY, o.z + DESK.seatZ), yaw: 0, stand: V3(o.x + 0.95, 0, o.z + DESK.seatZ - 0.25), chair, chairPos: chair.position.clone(), chairYaw: 0, chairSlide: V3(0, 0, -1) };
    d.guest = { pos: V3(gx, DESK.seatY, o.z + DESK.guestZ), yaw: gy, stand: V3(gx + 0.8, 0, o.z + DESK.guestZ + 0.3), chair: gc, chairPos: gc.position.clone(), chairYaw: gy, chairSlide: V3(0, 0, 1) };
    const hit = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(o.x, 0.45, o.z + DESK.z); hit.userData.dep = dep.id; scene.add(hit); pickables.push(hit);
    o.wall.userData.dep = dep.id; pickables.push(o.wall);
  });
  strip();
  setLight(); applyQuality(); resize();
  const v = homeView(); controls.target.copy(v.target); camera.position.copy(v.target).addScaledVector(v.dir.normalize(), v.d); controls.update();
  apply(); load(); drawBoard();
  $("loader").classList.add("done");
  // characters arrive one after the other, nearest offices first
  for (const id in deskById) { try { await makePerson(deskById[id]); } catch (e) { console.error("character", id, e); } }
  apply();
  if (/[?&]office=([\w-]+)/.test(location.search) && deskById[RegExp.$1]) openDesk(RegExp.$1);
}
function strip() {
  $("offices").innerHTML = `<button type="button" class="ochip all" data-home="1" aria-label="${esc(t("all"))}">${icon("grid")}</button><button type="button" class="ochip room" data-room="meeting" aria-label="${esc(t("meeting"))}">${icon("video")}</button>` +
    Object.values(deskById).map((d) => `<button type="button" class="ochip" data-office="${esc(d.dep.id)}" style="--c:${esc(d.dep.color)}" title="${esc(tx(d.dep.name))}">${d.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="">` : `<i>${esc(tx(d.dep.name).charAt(0))}</i>`}<span>${esc(tx(d.dep.name).split(" — ")[0])}</span></button>`).join("");
}
function markOffice(id) {
  document.querySelectorAll("[data-office]").forEach((b) => { const on = b.dataset.office === id; b.classList.toggle("on", on); if (on) b.scrollIntoView({ block: "nearest", inline: "center", behavior: RM ? "auto" : "smooth" }); });
}

/* ---------- look: characters, logos, light ---------- */
const choice = (attr, items, cur) => `<div class="choices">${items.map(([v, label, extra = ""]) => `<button type="button" ${attr}="${esc(v)}" class="${String(v) === String(cur) ? "on" : ""}" ${extra}>${label}</button>`).join("")}</div>`;
let editing = null;
function lookForm(cur) {
  return `<h4>${esc(t("person"))}</h4>` + choice("data-l", Object.entries(LOOKS).map(([k, v]) => [k, esc(v.name[lang] || v.name.ar)]), cur.look) +
    `<h4>${esc(t("skin"))}</h4>` + choice("data-sk", SKINS.map((c, i) => [i, "", `style="background:${["#F0CDB2", "#CFA07C", "#9C6B48", "#6A4329"][i]}" aria-label="${i + 1}"`]), cur.skin || 0).replace("choices", "choices sw") +
    `<label class="chk"><input type="checkbox" id="lk-glasses" ${cur.glasses ? "checked" : ""}> ${esc(t("glasses"))}</label>`;
}
function openChange(id) {
  editing = id;
  if (id === "me") { info(t("myLook"), lookForm(prefs.me), "#C9A24B"); return; }
  const d = deskById[id];
  info(tx(d.dep.name), lookForm(lookOf(d.dep, d.n)) + `<h4>${esc(t("logo"))}</h4><div class="pbtns"><label class="pbtn">${esc(t("upload"))}<input type="file" id="lk-logo" accept="image/*" hidden></label>${prefs.agents[id]?.logo ? `<button type="button" class="pbtn ghost" data-nologo="1">${esc(t("resetLogo"))}</button>` : ""}</div>`, d.dep.color, d.logoUrl);
}
function openLook() {
  markOffice(null);
  info(t("look"), `<h4>${esc(t("light"))}</h4>` + choice("data-light", [["auto", t("auto")], ["day", t("day")], ["evening", t("evening")], ["night", t("night")]], prefs.light) +
    `<h4>${esc(t("quality"))}</h4>` + choice("data-q", [["auto", t("auto")], ["high", t("high")], ["light", t("lightQ")]], prefs.quality) +
    `<button type="button" class="pbtn wide" data-change="me">${icon("users")} ${esc(t("myLook"))}</button>`, "#C9A24B");
}
const keep = () => { try { localStorage.setItem("hq-scene", JSON.stringify({ light: prefs.light, quality: prefs.quality })); } catch (e) {} };
async function saveLook(patch) {
  const id = editing;
  if (!id) return;
  try {
    const r = await fetch("/api/look", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-ameer": "1" }, body: JSON.stringify({ id, ...patch }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    prefs.agents = j.look.agents || {}; if (j.look.me) prefs.me = j.look.me;
  } catch (e) { alert(t("failed")); return; }
  if (id === "me") { await ownerAvatar(true); openChange("me"); return; }
  const d = deskById[id];
  if ("logo" in patch) { location.reload(); return; } // the logo is painted on the wall, desk, shirt and strip
  await makePerson(d);
  if (editing === id) openChange(id);
}
function readLogo(file) {
  const im = new Image(); im.onload = () => {
    const c = document.createElement("canvas"); c.width = c.height = 192; const g = c.getContext("2d"), k = Math.min(192 / im.width, 192 / im.height);
    g.drawImage(im, (192 - im.width * k) / 2, (192 - im.height * k) / 2, im.width * k, im.height * k);
    URL.revokeObjectURL(im.src);
    let u = c.toDataURL("image/webp", 0.9); if (!u.startsWith("data:image/webp")) u = c.toDataURL("image/png");
    saveLook({ logo: u });
  };
  im.onerror = () => alert(t("failed")); im.src = URL.createObjectURL(file);
}

/* ---------- meeting ---------- */
let meetings = [];
function gather() {
  if (gathering) return;
  gathering = true;
  const seats = world.meeting.seats;
  const inn = employees.filter((e) => !e.talk).slice(0, seats.length);
  inn.forEach((e, i) => {
    dropTrip(e);
    const s = seats[Math.floor((i * seats.length) / inn.length)];
    e.meet = true;
    if (RM) { e.seat = s; e.placeSeated(); return; }
    e.maxSpeed = 1.9 + e.rng() * 0.5;
    setTimeout(() => gathering && e.meet && e.walkTo(s.stand.x, s.stand.z, nav, () => gathering && e.meet && e.sitDown(s)), i * 260);
    e.table = V3(world.meeting.x, 1, world.meeting.z + 2.7);
  });
  employees.forEach((e) => { if (e.meet) { e.status0 = e.status; e.meetStatus = true; e.look = e.table; } });
}
function endGathering() {
  gathering = null;
  employees.forEach((e) => { if (!e.meet) return; e.meet = false; e.look = null; e.maxSpeed = 1.15; if (RM) sendHome(e); else goBack(e); });
}
async function openMeeting() {
  if (!walkMode) { focusRoom(world.meeting, isTall() ? 1.5 : 1.75); } markOffice(null);
  gather();
  info(t("meeting"), `<form id="meet-form"><textarea id="meet-q" rows="2" maxlength="1000" required placeholder="${esc(t("askPh"))}"></textarea><button class="pbtn sit" type="submit">${esc(t("send"))}</button></form><p class="muted">${esc(t("meetHint"))}</p><div id="meet-list"></div>`, "#7B2FF0");
  $("meet-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = $("meet-q").value.trim(); if (!q) return;
    e.submitter.disabled = true;
    const j = await fetch("/api/meetings", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-ameer": "1" }, body: JSON.stringify({ question: q }) }).then((r) => r.json()).catch(() => ({}));
    if (j.ok) { meetings = j.meetings; $("meet-q").value = ""; drawMeetings(); } else alert(t("failed"));
    e.submitter.disabled = false;
  });
  drawMeetings();
  const j = await fetch("/api/meetings", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
  if (j.ok) { meetings = j.meetings; drawMeetings(); }
}
function drawMeetings() {
  const box = $("meet-list"); if (!box) return;
  box.innerHTML = meetings.length ? meetings.slice(0, 8).map((m, i) => {
    const miss = m.agents.filter((a) => !m.answers[a]).map((a) => tx(deskById[a]?.dep.name || a));
    return `<details class="meet" ${i ? "" : "open"}><summary>${esc(m.question)}<small>${esc(ago(m.at))}</small></summary>` +
      m.agents.filter((a) => m.answers[a]).map((a) => { const d = deskById[a]; return `<div class="ans" style="--c:${esc(d?.dep.color || "#C9A24B")}">${d?.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="">` : ""}<div><b>${esc(tx(d?.dep.name || a))}</b><p>${esc(m.answers[a].text).replace(/\n/g, "<br>")}</p></div></div>`; }).join("") +
      (miss.length ? `<p class="muted">${esc(t("waiting"))}: ${esc(miss.join("، "))}</p>` : "") + "</details>";
  }).join("") : `<p class="muted">${esc(t("noMeet"))}</p>`;
}
// the big screen in the meeting room: the same columns as the task board
let orders = [];
function drawBoard() {
  if (!world?.board) return;
  const { canvas: c, tex: tx2 } = world.board, g = c.getContext("2d"), W = c.width, H = c.height;
  g.fillStyle = "#0D1326"; g.fillRect(0, 0, W, H);
  const list = orders.filter((o) => o.kind !== "meeting");
  const colsB = [[t("bTodo"), "#F2C75C", list.filter((o) => o.status === "open")], [t("bDoing"), "#9B7BFF", list.filter((o) => o.status === "working")], [t("bDone"), "#3DDC84", list.filter((o) => o.status === "done")]];
  g.textAlign = "right"; g.direction = "rtl"; g.fillStyle = "#fff"; g.font = "800 40px Alexandria, sans-serif"; g.fillText(t("board"), W - 36, 58);
  colsB.forEach(([name, color, items], i) => {
    const w = (W - 72 - 40) / 3, x = W - 36 - (i + 1) * w - i * 20;
    g.fillStyle = "rgba(255,255,255,0.06)"; g.beginPath(); g.roundRect(x, 84, w, H - 110, 18); g.fill();
    g.fillStyle = color; g.beginPath(); g.roundRect(x, 84, w, 8, 4); g.fill();
    g.font = "800 32px Alexandria, sans-serif"; g.fillText(`${name}  ${nf(items.length)}`, x + w - 20, 136);
    g.font = "500 25px 'IBM Plex Sans Arabic', sans-serif"; g.fillStyle = "#D6DBF2";
    items.slice(0, 5).forEach((o, k) => { let s = o.title; while (g.measureText(s).width > w - 44 && s.length > 4) s = s.slice(0, -2); g.fillText(s + (s !== o.title ? "…" : ""), x + w - 20, 184 + k * 40); });
  });
  tx2.needsUpdate = true;
}

/* ---------- data ---------- */
let state = null;
const snap = () => (state && state.snapshot) || {};
const gh = () => snap().github || {};
function runState(r) {
  if (!r) return null;
  if (r.status && r.status !== "completed") return "running";
  if (r.conclusion === "success") return "passing";
  if (["failure", "timed_out", "startup_failure"].includes(r.conclusion)) return "failing";
  return null;
}
function deskData(dep) {
  const site = dep.app ? (snap().sites || []).find((s) => s.id === dep.app) : null;
  const repo = dep.repo ? (gh().repos || []).find((r) => r.name === dep.repo) : null;
  const ci = repo ? runState((repo.runs || [])[0]) : null;
  return { site, repo, ci };
}
function claudeNumbers() {
  const c = gh().commits || [];
  return { c7: c.filter((x) => x.claude && within(x.at, 7)).length, today: c.filter((x) => x.claude && new Date(x.at).toDateString() === new Date().toDateString()).length, sessions: (gh().sessions || []).filter((s) => within(s.last, 7)).length, last: (gh().sessions || [])[0] };
}

async function load() {
  // fresh status of the external agents' desks
  fetch("/api/agents", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((j) => {
    (j?.agents || []).filter((a) => a.ext && deskById[a.id]).forEach((a) => Object.assign(deskById[a.id].dep, a));
    if (!j) return;
    orders = j.orders || [];
    const names = Object.fromEntries((j?.agents || []).map((a) => [a.id, tx(a.name)]));
    for (const id in deskById) deskById[id].job = null;
    (j?.orders || []).filter((o) => o.status === "working" && deskById[o.agent]).forEach((o) => (deskById[o.agent].job = `${o.title}${names[o.assignee] ? ` · ${t("via")} ${names[o.assignee]}` : ""}`));
    apply();
    drawBoard();
  }).catch(() => {});
  try {
    const r = await fetch("/api/state", { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) throw new Error(r.status);
    state = await r.json();
  } catch (e) {
    state = state || null;
  }
  apply();
}

// Status per employee: waving = needs you (site down or CI failing), sleeping = quiet for 14 days.
function apply() {
  kpis();
  activity();
  for (const id in deskById) {
    const d = deskById[id], dep = d.dep;
    let st = "typing", line = "", alert = false, ok = true;
    if (dep.ext) {
      // external agent: what it last reported, or how it is connected
      const s = dep.status, fresh = s && within(s.at, 1 / 12);
      line = fresh ? s.text : dep.provider === "key" ? (dep.lastSeen ? `${t("seen")} ${ago(dep.lastSeen)}` : t("notYet")) : dep.ready ? t(dep.provider) : t("needsKey");
      st = fresh ? (s.state === "blocked" ? "waving" : s.state === "idle" ? "idle" : "typing") : dep.provider === "key" && !dep.lastSeen ? "sleeping" : "idle";
      alert = fresh && s.state === "blocked";
    } else if (dep.ai) {
      const n = claudeNumbers();
      line = `${nf(n.c7)} ${t("commits")} · ${nf(n.sessions)} ${t("sessions")}`;
      st = n.today ? "typing" : n.c7 ? "idle" : "sleeping";
    } else {
      const { site, repo, ci } = deskData(dep);
      const parts = [];
      if (site) { parts.push(site.ok ? `● ${t("up")}` : `● ${t("down")}`); ok = site.ok; }
      if (ci === "failing") parts.push(`${t("ci")}: ${t("failing")}`);
      else if (repo && repo.claudeCommits30) parts.push(`Claude ${nf(repo.claudeCommits30)}`);
      line = parts.join(" · ") || (state ? "–" : t("noData"));
      alert = (site && !site.ok) || ci === "failing";
      if (alert) st = "waving";
      else if (repo && !within(repo.pushedAt, 14)) st = "sleeping";
      else if (repo && within(repo.pushedAt, 2)) st = "typing";
      else st = "idle";
    }
    // someone is working on this product right now, in its agent's name
    if (d.job && !alert) { st = "typing"; line = d.job.length > 42 ? d.job.slice(0, 41) + "…" : d.job; }
    d.line = line; d.alert = alert; d.st = st;
    d.label.querySelector(".st").textContent = line;
    const chip = document.querySelector(`[data-office="${id}"]`);
    if (chip) chip.dataset.s = alert ? "alert" : st;
    d.label.classList.toggle("alert", alert);
    d.label.classList.toggle("down", !ok);
    if (d.emp) d.emp.status = st;
    d.office.screen.emissiveIntensity = st === "sleeping" ? 0.15 : 1;
  }
}

function kpis() {
  const sites = snap().sites || [];
  const up = sites.filter((s) => s.ok).length;
  const c = gh().commits || [];
  const today = c.filter((x) => new Date(x.at).toDateString() === new Date().toDateString()).length;
  const n = claudeNumbers();
  const prs = (gh().prs || []).filter((p) => p.state === "open").length;
  const devs = ((state && state.devices) || []).filter((d) => Date.now() - new Date(d.seen).getTime() < (d.every || 5) * 3 * 60e3).length;
  const k = (ic, label, v, cls = "") => `<div class="kpi ${cls}">${icon(ic)}<div><small>${esc(label)}</small><b class="num">${esc(v)}</b></div></div>`;
  $("kpis").innerHTML =
    k("globe", t("appsUp"), sites.length ? `${nf(up)}/${nf(sites.length)}` : "–", sites.length && up < sites.length ? "warn" : "") +
    k("commit", t("today"), nf(today)) +
    k("spark", t("claude7"), nf(n.c7)) +
    k("pr", t("prs"), nf(prs)) +
    k("pc", t("devices"), nf(devs));
}

function activity() {
  const ev = [];
  (gh().commits || []).slice(0, 30).forEach((c) => ev.push({ at: c.at, kind: c.claude ? "agent" : "info", text: `${c.repo}: ${c.msg}`, url: c.url }));
  (gh().prs || []).slice(0, 10).forEach((p) => ev.push({ at: p.at, kind: p.merged ? "success" : "pending", text: `#${p.number} ${p.title}`, url: p.url }));
  ((state && state.log) || []).slice(0, 10).forEach((l) => ev.push({ at: l.at, kind: "agent", text: l.title, url: l.url }));
  (snap().sites || []).filter((s) => !s.ok).forEach((s) => ev.push({ at: snap().generatedAt, kind: "urgent", text: `${tx(s.name)} — ${t("down")}`, url: s.url }));
  ev.sort((a, b) => new Date(b.at) - new Date(a.at));
  const list = ev.slice(0, 6);
  $("feed").innerHTML = list.length
    ? list.map((e) => `<li><span class="dot ${e.kind}"></span><a ${e.url ? `href="${esc(e.url)}" target="_blank" rel="noopener"` : ""}>${esc(e.text)}</a><time>${esc(ago(e.at))}</time></li>`).join("")
    : `<li class="muted">${esc(t("noData"))}</li>`;
}

/* ---------- panels ---------- */
function info(title, html, color, logo) {
  $("panel").hidden = false;
  $("panel-logo").hidden = !logo;
  if (logo) $("panel-logo").src = logo;
  root.classList.add("panel-open");
  requestAnimationFrame(shiftView);
  $("panel").style.setProperty("--c", color || "#C9A24B");
  $("panel-title").textContent = title;
  $("panel-body").innerHTML = html;
}
function closePanel() {
  $("panel").hidden = true;
  root.classList.remove("panel-open");
  if (gathering) endGathering();
  shiftView();
}
const row = (k, v, cls = "") => `<div class="prow"><span>${esc(k)}</span><b class="${cls}">${v}</b></div>`;

function openDesk(id) {
  const d = deskById[id];
  if (!d) return;
  const dep = d.dep;
  if (!walkMode) focusOffice(id);
  let html = d.line ? `<p class="stline ${d.alert ? "alert" : ""}">${esc(d.line)}</p>` : "";
  if (dep.ext) {
    html += row(t("provider"), esc(dep.provider === "key" ? t("extAgent") : dep.provider === "openai" ? "ChatGPT" : dep.provider === "gemini" ? "Gemini" : "Manus"));
    html += `<p><b>${esc(t("role"))}:</b> ${esc(dep.role || t("noRole"))}</p>`;
    if (dep.model) html += row(t("model"), `<span dir="ltr">${esc(dep.model)}</span>`);
    if (dep.lastSeen) html += row(t("seen"), esc(ago(dep.lastSeen)));
    if (dep.status?.text) html += `<p class="last">${esc(dep.status.text)}<br><small>${esc(ago(dep.status.at))}</small></p>`;
    html += `<a class="pbtn ghost" href="/#agents">${esc(t("manageExt"))}</a>`;
  } else if (dep.ai) {
    const n = claudeNumbers();
    html += row(t("claude7"), nf(n.c7)) + row(t("today"), nf(n.today)) + row(t("sessions"), nf(n.sessions));
    if (n.last) html += `<p class="last">${esc(n.last.title)}<br><small>${esc(n.last.repos.join(" · "))} · ${esc(ago(n.last.last))}</small></p>`;
    html += `<a class="pbtn" href="/#claude">${esc(t("claude"))}</a>`;
  } else {
    const { site, repo, ci } = deskData(dep);
    if (site) html += row(t("site"), site.ok ? `${esc(t("up"))}${site.ms ? ` · <span class="num">${nf(site.ms)}ms</span>` : ""}` : esc(t("down")), site.ok ? "ok" : "bad");
    if (repo) {
      html += row(t("repo"), `<span dir="ltr">${esc(repo.name)}</span>`);
      html += row(t("lastPush"), esc(ago(repo.pushedAt)));
      html += row(t("claudeCommits"), nf(repo.claudeCommits30));
      if (ci) html += row(t("ci"), esc(t(ci)), ci === "failing" ? "bad" : ci === "passing" ? "ok" : "");
      if (repo.lastCommit) html += `<p class="last">${esc(repo.lastCommit.msg)}<br><small>${esc(ago(repo.lastCommit.at))}</small></p>`;
    }
    if (!site && !repo) html += `<p class="muted">${esc(t("noData"))}</p>`;
    html += `<div class="pbtns">${site ? `<a class="pbtn" href="${esc(site.url)}" target="_blank" rel="noopener">${esc(t("open"))} ↗</a>` : ""}${repo ? `<a class="pbtn ghost" href="${esc(repo.url)}" target="_blank" rel="noopener">GitHub ↗</a>` : ""}</div>`;
  }
  if (d.job) html += `<p class="last">${esc(d.job)}</p>`;
  const mine = orders.filter((o) => o.agent === id && o.kind !== "meeting" && o.status !== "done").slice(0, 4);
  if (mine.length) html += `<h4>${esc(t("tasks"))}</h4><ul class="plist">${mine.map((o) => `<li><span class="dot ${o.status === "working" ? "agent" : "pending"}"></span><a href="/#tasks">${esc(o.title)}</a></li>`).join("")}</ul>`;
  html = `<button type="button" class="pbtn sit" data-sit="${esc(id)}">${esc(t("sit"))}</button>` + html + `<button type="button" class="pbtn ghost wide" data-change="${esc(id)}">${icon("spark")} ${esc(t("change"))}</button>`;
  info(tx(dep.name), html, dep.color, d.logoUrl);
  markOffice(id);
}

function openManager() {
  if (!walkMode) focusRoom(world.manager);
  markOffice(null);
  const sites = snap().sites || [];
  const down = sites.filter((s) => !s.ok);
  const failing = [];
  (gh().repos || []).forEach((r) => { if (runState((r.runs || [])[0]) === "failing") failing.push(r.name); });
  const needs = [...down.map((s) => `${tx(s.name)} — ${t("down")}`), ...failing.map((n) => `${n} — ${t("ci")}: ${t("failing")}`)];
  const n = claudeNumbers();
  let html = row(t("appsUp"), `${nf(sites.length - down.length)}/${nf(sites.length)}`, down.length ? "bad" : "ok");
  html += row(t("claude7"), nf(n.c7)) + row(t("prs"), nf((gh().prs || []).filter((p) => p.state === "open").length));
  html += row(t("router"), snap().cloud?.router ? (snap().cloud.router.ok ? t("up") : t("down")) : "–", snap().cloud?.router?.ok ? "ok" : "");
  html += row(t("lastSync"), esc(ago(snap().receivedAt)));
  html += `<h4>${esc(t("needsYou"))}</h4>` + (needs.length ? `<ul class="needs">${needs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="ok">${esc(t("allGood"))} ✓</p>`);
  info(t("manager"), html, "#C9A24B");
}

function openProducts() {
  const sites = snap().sites || [];
  info(t("products"), sites.length ? `<ul class="plist">${sites.map((s) => `<li><span class="dot ${s.ok ? "success" : "urgent"}"></span><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(tx(s.name) || s.id)}</a><small class="num">${s.ms ? nf(s.ms) + "ms" : ""}</small></li>`).join("")}</ul>` : `<p>${esc(t("noData"))}</p>`, "#3B4FE0");
}
function openPlatforms() {
  const r = snap().cloud?.router;
  let html = row("albushra.app · Cloudflare", r ? (r.ok ? t("up") : t("down")) : "–", r?.ok ? "ok" : "bad");
  html += row("GitHub API", gh().rate != null ? nf(gh().rate) : "–");
  html += row(t("lastSync"), esc(ago(snap().receivedAt)));
  html += `<ul class="plist">${(gh().repos || []).map((x) => { const c = runState((x.runs || [])[0]); return `<li><span class="dot ${c === "failing" ? "urgent" : c === "passing" ? "success" : "info"}"></span><a href="${esc(x.url)}" target="_blank" rel="noopener" dir="ltr">${esc(x.name)}</a><small>${esc(ago(x.pushedAt))}</small></li>`; }).join("")}</ul>`;
  info(t("platforms"), html, "#14A3A3");
}

/* ---------- menu ---------- */
const ICONS = {
  network: "M12 2a3 3 0 0 1 1 5.83V10h5a2 2 0 0 1 2 2v2.17a3 3 0 1 1-2 0V12h-5v2.17a3 3 0 1 1-2 0V12H6v2.17a3 3 0 1 1-2 0V12a2 2 0 0 1 2-2h5V7.83A3 3 0 0 1 12 2z",
  video: "M3 6h12a1 1 0 0 1 1 1v3l5-3v10l-5-3v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z",
  door: "M5 3h10v2H7v14h8v2H5zm12 0 4 2v14l-4 2zm-1 8h-2v2h2z",
  grid: "M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z",
  spark: "M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z",
  list: "M4 5h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zm-4 6h2v2H4zm4 0h12v2H8z",
  pc: "M3 4h18v12H3zm6 14h6v2H9z", globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2c1 1.3 1.8 3 2.2 5H9.8c.4-2 1.2-3.7 2.2-5zM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4zm5.4 0a14 14 0 0 1 0-4h4.6a14 14 0 0 1 0 4zm6.6 0a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4zM12 20c-1-1.3-1.8-3-2.2-5h4.4c-.4 2-1.2 3.7-2.2 5z",
  inbox: "M3 4h18v16H3zm2 2v7h4l1 2h4l1-2h4V6z", wallet: "M3 6a2 2 0 0 1 2-2h13v3h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm13 7a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM1 20c0-3.3 3.6-6 8-6s8 2.7 8 6zm16.5-6c3 .3 5.5 2.4 5.5 6h-4.5c0-2.4-.4-4.3-1-6z",
  chat: "M4 4h16v12H8l-4 4z", clap: "M4 9h16v11H4zm0-5 16 0-2 4H2z", plus: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM1 20c0-3.3 3.6-6 8-6s8 2.7 8 6zm18-9V8h-2v3h-3v2h3v3h2v-3h3v-2z",
  card: "M3 5h18v14H3zm3 4v2h5V9zm0 4v2h8v-2z", file: "M5 2h10l4 4v16H5zm9 1.5V7h3.5zM8 12h8v2H8zm0 4h8v2H8z",
  cap: "M12 3 1 9l11 6 9-4.9V17h2V9zM5 13.2V17c0 1.7 3.1 3 7 3s7-1.3 7-3v-3.8L12 17z", phone: "M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z",
  home: "M12 3 2 12h3v9h6v-6h2v6h6v-9h3z", lang: "M4 5h7v2H9c-.4 2-1.3 3.7-2.6 5.1 1 .8 2.1 1.4 3.3 1.8l-.6 1.9c-1.5-.5-2.8-1.2-4-2.2-1.1.9-2.4 1.6-3.8 2.1L.7 13.9c1.2-.4 2.2-1 3.1-1.7C2.9 11 2.2 9.7 1.8 8.3h2.1c.3.9.8 1.7 1.4 2.4.9-1 1.5-2.2 1.8-3.7H0V5zm11 3h2l5 13h-2.1l-1.2-3.2h-5.4L12.1 21H10zm-1 7.8h3.8L15 10.6z",
  sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0-5 1.5 3h-3zm0 20-1.5-3h3zM2 12l3-1.5v3zm20 0-3 1.5v-3z", moon: "M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z",
  out: "M10 3H4v18h6v-2H6V5h4zm6 4-1.4 1.4 2.6 2.6H9v2h8.2l-2.6 2.6L16 17l5-5z",
  commit: "M12 7a5 5 0 0 1 4.9 4H22v2h-5.1a5 5 0 0 1-9.8 0H2v-2h5.1A5 5 0 0 1 12 7zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  pr: "M6 3a3 3 0 0 1 1 5.8v6.4A3 3 0 1 1 5 15.2V8.8A3 3 0 0 1 6 3zm12 12.2V9a2 2 0 0 0-2-2h-2v3L9 6l5-4v3h2a4 4 0 0 1 4 4v6.2a3 3 0 1 1-2 0z",
  menu: "M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z", x: "M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z",
};
function icon(n) { return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n] || ICONS.grid}"/></svg>`; }
const MENU = [
  ["system", "network", () => home()],
  ["tasks", "list", "/#tasks"],
  ["meeting", "video", openMeeting],
  ["manager", "door", openManager],
  ["products", "grid", openProducts],
  ["platforms", "globe", openPlatforms],
  ["look", "sun", openLook],
  ["extAgent", "users", "/#agents"],
  ["devicesTab", "pc", "/#devices"],
];
let active = "system";
function menu() {
  $("nav").innerHTML = MENU.map(([k, ic, act]) => (typeof act === "string" ? `<a class="nav-btn" href="${act}">${icon(ic)}<span>${esc(t(k))}</span></a>` : `<button type="button" class="nav-btn${active === k ? " active" : ""}" data-k="${k}">${icon(ic)}<span>${esc(t(k))}</span></button>`)).join("") +
    `<hr><a class="nav-btn" href="/">${icon("home")}<span>${esc(t("dashboard"))}</span></a>` +
    `<button type="button" class="nav-btn" id="langbtn">${icon("lang")}<span>${lang === "en" ? "العربية" : "English"}</span></button>` +
    `<a class="nav-btn danger" href="/logout">${icon("out")}<span>${esc(t("logout"))}</span></a>`;
}
document.addEventListener("click", (e) => {
  const c = (s) => e.target.closest(s);
  let b;
  if ((b = c("[data-k]"))) { active = b.dataset.k; menu(); MENU.find((m) => m[0] === active)[2](); root.classList.remove("nav-open"); return; }
  if (c("#langbtn")) { try { localStorage.setItem("ameer-lang", lang === "en" ? "ar" : "en"); } catch (err) {} location.reload(); return; }
  if (c("#panel-close")) { closePanel(); editing = null; return; }
  if ((b = c("[data-office]"))) return walkMode ? visit(b.dataset.office) : openDesk(b.dataset.office);
  if (c("[data-home]")) return home();
  if (c("[data-room]")) return openMeeting();
  if ((b = c("[data-sit]"))) return sit(b.dataset.sit);
  if ((b = c("[data-change]"))) return openChange(b.dataset.change);
  if ((b = c("[data-l]"))) return saveLook({ look: b.dataset.l });
  if ((b = c("[data-sk]"))) return saveLook({ skin: +b.dataset.sk });
  if (c("[data-nologo]")) return saveLook({ logo: "" });
  if ((b = c("[data-light]"))) { prefs.light = b.dataset.light; keep(); setLight(); return openLook(); }
  if ((b = c("[data-q]"))) { prefs.quality = b.dataset.q; autoLight = false; keep(); applyQuality(); return openLook(); }
  if (c("#menu-btn")) return void root.classList.toggle("nav-open");
  if (c("#walk-btn")) return void setWalk(!walkMode);
  if ((b = c("[data-emote]"))) return emote(b.dataset.emote);
  if (!c(".nav")) root.classList.remove("nav-open");
});
document.addEventListener("change", (e) => {
  if (e.target.id === "lk-glasses") saveLook({ glasses: e.target.checked ? 1 : 0 });
  if (e.target.id === "lk-logo" && e.target.files[0]) readLogo(e.target.files[0]);
});
function applyLang() {
  root.lang = lang; root.dir = lang === "en" ? "ltr" : "rtl";
  document.querySelectorAll("[data-t]").forEach((el) => (el.textContent = t(el.dataset.t)));
  menu(); tick();
}
function tick() {
  $("clock").textContent = new Date().toLocaleString(lang === "en" ? "en-GB" : "ar-EG", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

/* ---------- picking ---------- */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), floorPlane = new THREE.Plane(V3(0, 1, 0), 0);
let down = null;
function visit(id) { const d = deskById[id]; walkOwnerTo(d.guest.stand.x, d.guest.stand.z, () => sit(id)); }
renderer.domElement.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; dragging = true; if (fly && !seated) fly = null; });
addEventListener("pointerup", () => (dragging = false));
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || !world || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return;
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  let o = ray.intersectObjects(pickables, true)[0]?.object;
  while (o && !o.userData.dep && !o.userData.place && !o.userData.sit) o = o.parent;
  if (o?.userData.place === "meeting") return void openMeeting();
  const id = o && (o.userData.dep || o.userData.sit);
  if (walkMode && owner) {
    if (id) return visit(id);
    const p = ray.ray.intersectPlane(floorPlane, V3(0, 0, 0));
    if (p && Math.abs(p.x) < world.W / 2 && Math.abs(p.z) < world.D / 2) walkOwnerTo(p.x, p.z);
    return;
  }
  if (o?.userData.sit && focused === deskById[id].office) return void sit(id);
  if (id) openDesk(id);
});

/* ---------- loop ---------- */
let running = true, slow = 0, last = performance.now(), frames = 0;
function frame(now) {
  if (!running) return;
  const dt = Math.min((now - last) / 1000, 0.1); last = now; time += dt; frames++;
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / fly.secs);
    const k = fly.t * fly.t * (3 - 2 * fly.t);
    controls.target.lerpVectors(fly.a, fly.b, k); camera.position.lerpVectors(fly.p, fly.q, k);
    if (fly.t >= 1) fly = null;
  }
  if (world) {
    // stay inside the building
    const c = controls.target, cx = THREE.MathUtils.clamp(c.x, world.X0, -world.X0) - c.x, cz = THREE.MathUtils.clamp(c.z, world.Z0, -world.Z0) - c.z;
    if (cx || cz) { c.x += cx; c.z += cz; camera.position.x += cx; camera.position.z += cz; }
    const dist = camera.position.distanceTo(c), s = THREE.MathUtils.clamp(dist * 0.62, 7, 26);
    controls.panSpeed = 1.1;
    sun.position.copy(c).add(SUN); sun.target.position.copy(c);
    const sc = sun.shadow.camera;
    if (Math.abs(sc.right - s) > s * 0.12) { sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s; sc.near = 1; sc.far = 60; sc.updateProjectionMatrix(); }
    root.classList.toggle("near", dist < 17);
    const on = focused && !walkMode ? spot.userData.max : 0;
    spot.intensity += (on - spot.intensity) * (1 - Math.exp(-dt * 4));
    if (focused) { spot.position.set(focused.x + 0.4, 3.6, focused.z + 4.3); spot.target.position.set(focused.x, 0.95, focused.z + 1.9); }
  }
  controls.update();
  applyShift(dt);
  camera.updateMatrixWorld();
  if (world) updatePeople(dt);
  if (marker.visible) marker.material.opacity = 0.6 + Math.sin(time * 5) * 0.35;
  if (renderer.shadowMap.enabled && frames % 2 === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  labels.render(scene, camera);
  // drop to the light mode by itself when the phone can't keep ~26 fps
  if (dt > 1 / 26) slow++; else slow = Math.max(0, slow - 2);
  if (slow > 150 && prefs.quality === "auto" && !light) { autoLight = true; applyQuality(); }
}
document.addEventListener("visibilitychange", () => {
  running = !document.hidden; last = performance.now();
  renderer.setAnimationLoop(running ? frame : null);
});

/* ---------- start ---------- */
addEventListener("resize", resize);
applyLang();
setLight();
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
resize();
renderer.setAnimationLoop(frame);
setInterval(tick, 30000);
setInterval(() => !document.hidden && load(), 5 * 60000);
build().catch((e) => { console.error("hq", e); $("loader").classList.add("done"); });
// diagnostics hook for the preview tests (owner-only page; exposes nothing secret)
window.__hq = { employees, deskById, sit, startTrip: (i) => startTrip(employees[i]), setWalk, walkOwnerTo, openMeeting, openDesk, home, emote, stick, flyTo, THREE, controls, camera, scene, renderer, get owner() { return owner; }, get world() { return world; }, setLight, get frames() { return frames; }, step(n) { for (let i = 0; i < n; i++) { time += 0.05; updatePeople(0.05); } } };
