// Albushra HQ — the 3D office of ameer.albushra.app/hq.
// Same look as the Ameer Gift museum hall (white marble, navy + gold trim,
// crystal chandeliers, navy/gold feature wall with the logo), seen from an
// isometric camera. Every product is an employee at a desk; the sign above
// their head shows live data from /api/state (owner-only, worker/ameer.js).
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DESKS } from "./desks.js";
import { makeRig, Person, Nav } from "./people.js";
import { floorTexture, wallTexture, radial, skyline, rugTexture } from "./textures.js";

const $ = (id) => document.getElementById(id);
const lin = (h) => new THREE.Color(h);
const root = document.documentElement;
let lang = "ar";
try { if (localStorage.getItem("ameer-lang") === "en") lang = "en"; } catch (e) {}
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- text ---------- */
const T = {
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
  hireMsg: ["مكتب فارغ: أضف منتجًا أو وكيلًا جديدًا هنا لاحقًا.", "Empty desk: a new product or agent can sit here."],
  summary: ["الملخص", "Summary"], needsYou: ["يحتاج قرارك", "Needs you"], allGood: ["كل شيء يعمل", "All good"], router: ["الموجّه", "Router"],
  lastSync: ["آخر مزامنة", "Last sync"], online: ["متصل", "Online"],
  sit: ["اجلس وتحدّث مع الوكيل", "Sit and talk to the agent"], walk: ["تجوّل في المقر", "Walk around"], walkEnd: ["إنهاء التجوّل", "Stop walking"],
  hello: ["أهلًا!", "Hi!"], seen: ["آخر اتصال", "seen"], notYet: ["لم يتصل بعد", "not connected yet"], needsKey: ["ينتظر مفتاحه", "needs its key"],
  openai: ["ChatGPT جاهز", "ChatGPT ready"], gemini: ["Gemini جاهز", "Gemini ready"], manus: ["Manus جاهز", "Manus ready"], extAgent: ["وكيل من الخارج", "External agent"],
  via: ["عبر", "via"], role: ["مهمته", "Responsibility"], noRole: ["لم تُحدَّد بعد", "Not set yet"], manageExt: ["إدارة الوكلاء والمفاتيح", "Manage agents & keys"], provider: ["الربط", "Connection"], model: ["النموذج", "Model"], waveE: ["لوّح", "Wave"], clapE: ["صفّق", "Clap"], walkHint: ["المس الأرض للمشي، والمس كرسيًا ذهبيًا للجلوس مع وكيل.", "Tap the floor to walk; tap a gold chair to sit with an agent."], you: ["أنت", "You"], workOrders: ["أوامر العمل", "Work orders"],
  sitHint: ["اجلس في الكرسي الذهبي بجانب أي وكيل لتعطيه تعليمات وأوامر جديدة.", "Sit in the gold chair next to any agent to give it new instructions and commands."],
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
const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || Math.min(screen.width, screen.height) < 380;
const renderer = new THREE.WebGLRenderer({ antialias: !lowEnd, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, lowEnd ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);
const labels = new CSS2DRenderer();
labels.domElement.className = "labels";
stage.appendChild(labels.domElement);

const scene = new THREE.Scene();
const D = 13;
const camera = new THREE.OrthographicCamera(-D, D, D, -D, 0.1, 400);
// Landscape: classic isometric corner view. Portrait phones: look from the side so the
// long side of the office runs down the screen and everything fits.
const HOME_WIDE = { pos: new THREE.Vector3(26, 24, 26), target: new THREE.Vector3(-0.8, 0.6, -0.6), zoom: 1.12 };
const HOME_TALL = { pos: new THREE.Vector3(36, 19, 2), target: new THREE.Vector3(-1.2, 0.4, -0.2), zoom: 1.2 };
let HOME = HOME_WIDE;
camera.position.copy(HOME.pos);
camera.zoom = HOME.zoom;
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(HOME.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minPolarAngle = Math.PI / 6;
controls.maxPolarAngle = Math.PI / 2.8;
controls.minAzimuthAngle = -0.15;
controls.maxAzimuthAngle = Math.PI / 2 + 0.15;
controls.minZoom = 0.7;
controls.maxZoom = 3.2;
controls.screenSpacePanning = true;
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
let touched = false;
controls.addEventListener("start", () => (touched = true));

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight, a = w / h;
  // Portrait phones: keep the whole office in view by widening the frustum.
  const tall = a < 0.85;
  const d = tall ? 11.4 / Math.max(a, 0.4) : D;
  const next = tall ? HOME_TALL : HOME_WIDE;
  if (next !== HOME) {
    HOME = next;
    if (!touched) { camera.position.copy(HOME.pos); controls.target.copy(HOME.target); camera.zoom = HOME.zoom; }
  }
  camera.left = -d * a; camera.right = d * a; camera.top = d; camera.bottom = -d;
  chatFrame();
  renderer.setSize(w, h);
  labels.setSize(w, h);
}
// On phones the chat sheet covers the bottom of the screen: while seated, shift
// the projection so the two chairs sit in the middle of the strip above it.
function chatFrame() {
  const w = stage.clientWidth, h = stage.clientHeight;
  const sheet = seated && window.innerWidth <= 820;
  if (sheet) {
    const top = stage.getBoundingClientRect().top;
    const visible = Math.max(80, window.innerHeight * 0.36 - top);
    camera.setViewOffset(w, h, 0, h / 2 - visible / 2, w, h);
  } else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

/* ---------- lights (day / night) ---------- */
const hemi = new THREE.HemisphereLight(0xfff4e0, 0x2a2440, 0.9);
const sun = new THREE.DirectionalLight(0xfff1dc, 1.6);
sun.position.set(14, 24, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(lowEnd ? 1024 : 2048, lowEnd ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 14, bottom: -14, near: 1, far: 70 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
const fill = new THREE.DirectionalLight(0xb8c8ff, 0.35);
fill.position.set(-12, 10, 16);
scene.add(hemi, sun, fill);

/* ---------- materials (Ameer Gift "classic" template) ---------- */
const C = { wall: "#F3F0EA", trim: "#13294B", trim2: "#1E3D6E", gold: "#D4AF5C", navy: "#13294B", rugA: "#1B2F5B" };
const gold = new THREE.MeshStandardMaterial({ color: lin(C.gold), roughness: 0.3, metalness: 1 });
const std = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: lin(hex), roughness: 0.8, metalness: 0, ...o });
const navy = std(C.navy, { roughness: 0.6 });
const white = std("#F7F5F0", { roughness: 0.35 });
const cream = std("#EFE6D2", { roughness: 0.7 });
const GUEST = { x: 1.62, z: 0.62 }; // guest chair, relative to its desk
const black = std("#1A1B22", { roughness: 0.5 });
function canvasTex(c, repeat) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat[0], repeat[1]); }
  return tex;
}
function add(parent, geo, mat, x, y, z, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.ry) m.rotation.y = o.ry;
  if (o.rx) m.rotation.x = o.rx;
  m.castShadow = o.cast !== false;
  m.receiveShadow = o.receive !== false;
  parent.add(m);
  return m;
}

/* ---------- the room ---------- */
const W = 26, DP = 18, H = 4.6; // x: -13..13, z: -9..9
const X0 = -W / 2, Z0 = -DP / 2;
const office = new THREE.Group();
scene.add(office);
const dyn = { windows: null, lampsOn: [], bulbs: [], halos: [], screens: [] };

function buildRoom() {
  // marble floor + raised base
  const floorTex = canvasTex(floorTexture(), [W / 2.4, DP / 2.4]);
  const floor = add(office, new THREE.BoxGeometry(W, 0.3, DP), std("#ffffff", { map: floorTex, roughness: 0.22 }), 0, -0.15, 0, { cast: false });
  floor.material.map = floorTex;
  // base plinth in navy with a gold line (like the museum baseboards)
  add(office, new THREE.BoxGeometry(W + 0.2, 0.5, DP + 0.2), navy, 0, -0.55, 0, { cast: false });
  add(office, new THREE.BoxGeometry(W + 0.24, 0.04, DP + 0.24), gold, 0, -0.32, 0, { cast: false });
  // navy rug with gold border under the desks
  const rug = add(office, new THREE.PlaneGeometry(17.4, 11.6), std("#ffffff", { map: canvasTex(rugTexture()), roughness: 0.95 }), -3.3, 0.012, -0.2, { rx: -Math.PI / 2, cast: false });
  rug.receiveShadow = true;

  // back wall (z = Z0) and left wall (x = X0)
  const wallTex = canvasTex(wallTexture(C.wall), [6, 1]);
  const wallM = std("#ffffff", { map: wallTex, roughness: 0.9 });
  add(office, new THREE.BoxGeometry(W, H, 0.3), wallM, 0, H / 2, Z0 - 0.15);
  add(office, new THREE.BoxGeometry(0.3, H, DP), wallM, X0 - 0.15, H / 2, 0);
  // baseboards + gold lines + top cornice
  add(office, new THREE.BoxGeometry(W, 0.34, 0.06), navy, 0, 0.17, Z0 + 0.03);
  add(office, new THREE.BoxGeometry(0.06, 0.34, DP), navy, X0 + 0.03, 0.17, 0);
  add(office, new THREE.BoxGeometry(W, 0.035, 0.08), gold, 0, 0.36, Z0 + 0.04);
  add(office, new THREE.BoxGeometry(0.08, 0.035, DP), gold, X0 + 0.04, 0.36, 0);
  add(office, new THREE.BoxGeometry(W + 0.3, 0.14, 0.42), navy, 0, H + 0.02, Z0 - 0.06);
  add(office, new THREE.BoxGeometry(0.42, 0.14, DP + 0.3), navy, X0 - 0.06, H + 0.02, 0);
  add(office, new THREE.BoxGeometry(W + 0.3, 0.04, 0.46), gold, 0, H - 0.07, Z0 - 0.04);
  add(office, new THREE.BoxGeometry(0.46, 0.04, DP + 0.3), gold, X0 - 0.04, H - 0.07, 0);

  featureWall();
  windows();
  bookshelf(X0 + 0.45, -5.6);
  planter(X0 + 0.9, 7.6); planter(-1.6, Z0 + 0.9); planter(12.1, Z0 + 0.9); planter(X0 + 0.9, -1.6);
  managerRoom();
  meetingRoom();
  coffeeBar();
  [[-8.5, -1.3], [-1.6, -1.3]].forEach(([x, z]) => chandelier(x, 4.1, z));
}

// Navy / gold vertical cladding with the Albushra logo panel (the museum's feature wall).
function featureWall() {
  const z = Z0 + 0.02, x0 = -8.6, w = 9.2, n = 22, pw = w / n, h = H - 0.5;
  const box = new THREE.BoxGeometry(pw - 0.03, h, 0.08);
  const a = new THREE.InstancedMesh(box, std(C.trim, { roughness: 0.55 }), n / 2);
  const b = new THREE.InstancedMesh(box, std(C.trim2, { roughness: 0.55 }), n / 2);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { m.makeTranslation(x0 + pw * (i + 0.5), h / 2 + 0.38, z + 0.04); (i % 2 ? a : b).setMatrixAt(Math.floor(i / 2), m); }
  a.receiveShadow = b.receiveShadow = true;
  office.add(a, b);
  const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, h, 0.1), gold, n - 1);
  for (let i = 1; i < n; i++) { m.makeTranslation(x0 + pw * i, h / 2 + 0.38, z + 0.05); lines.setMatrixAt(i - 1, m); }
  office.add(lines);
  // logo panel: gold frame, white face, the Albushra mark
  const cx = x0 + w / 2, cy = 2.3, PW = 2.9, PH = 2.9;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(PW + 2.6, PH + 2.6), new THREE.MeshBasicMaterial({ map: canvasTex(radial("rgba(255,224,160,0.9)", "rgba(255,224,160,0)")), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.position.set(cx, cy, z + 0.11);
  office.add(halo);
  dyn.halos.push(halo);
  add(office, new THREE.BoxGeometry(PW + 0.24, PH + 0.24, 0.1), gold, cx, cy, z + 0.14);
  add(office, new THREE.BoxGeometry(PW, PH, 0.06), white, cx, cy, z + 0.2);
  new THREE.TextureLoader().load("/brand/mark.png", (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(PW * 0.86, PH * 0.86), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    logo.position.set(cx, cy, z + 0.235);
    office.add(logo);
  });
  [cx - 1, cx + 1].forEach((x) => add(office, new THREE.CylinderGeometry(0.06, 0.1, 0.24, 12), gold, x, cy + PH / 2 + 0.34, z + 0.3, { rx: Math.PI / 2.4 }));
}

// Three tall windows on the left wall onto the city (day sky / night skyline).
function windows() {
  const tex = { day: canvasTex(skyline(false)), night: canvasTex(skyline(true)) };
  const mat = new THREE.MeshBasicMaterial({ map: tex.night });
  dyn.windows = { mat, tex };
  [-0.2, 2.9, 6].forEach((z) => {
    const g = new THREE.Group();
    g.position.set(X0 + 0.02, 0, z);
    add(g, new THREE.BoxGeometry(0.1, 2.9, 2.1), gold, 0, 2.25, 0);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.7), mat);
    pane.rotation.y = Math.PI / 2;
    pane.position.set(0.06, 2.25, 0);
    g.add(pane);
    add(g, new THREE.BoxGeometry(0.08, 2.7, 0.04), gold, 0.08, 2.25, 0);
    add(g, new THREE.BoxGeometry(0.08, 0.04, 1.9), gold, 0.08, 2.6, 0);
    add(g, new THREE.BoxGeometry(0.3, 0.06, 2.2), white, 0.12, 0.82, 0);
    office.add(g);
  });
}

function bookshelf(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  add(g, new THREE.BoxGeometry(0.6, 3.4, 3.4), navy, 0, 1.7, 0);
  const shelves = [0.55, 1.35, 2.15, 2.95];
  const bookGeos = [];
  const cols = ["#C9A24B", "#7B2FF0", "#D6268F", "#3B4FE0", "#F3F0EA", "#2FA36B", "#FF8A1E", "#13294B"];
  const books = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  shelves.forEach((y) => {
    add(g, new THREE.BoxGeometry(0.62, 0.05, 3.3), gold, 0.02, y - 0.03, 0);
    let zz = -1.55;
    while (zz < 1.45) {
      const w = 0.07 + rnd() * 0.07, h = 0.45 + rnd() * 0.25;
      books.push({ geo: new THREE.BoxGeometry(0.4, h, w).translate(0.06, y + h / 2, zz + w / 2), c: cols[Math.floor(rnd() * cols.length)] });
      zz += w + 0.01;
    }
  });
  cols.forEach((c) => {
    const gs = books.filter((b) => b.c === c).map((b) => b.geo);
    if (gs.length) g.add(Object.assign(new THREE.Mesh(mergeGeometries(gs), std(c, { roughness: 0.7 })), { castShadow: true }));
  });
  office.add(g);
}

function planter(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  add(g, new THREE.CylinderGeometry(0.34, 0.26, 0.62, 20), white, 0, 0.31, 0);
  add(g, new THREE.TorusGeometry(0.34, 0.025, 8, 28), gold, 0, 0.62, 0, { rx: Math.PI / 2 });
  const leaf = std("#3E7B47", { roughness: 0.75, flatShading: true });
  [[0, 1.05, 0, 0.42], [0.18, 1.45, 0.08, 0.32], [-0.15, 1.35, -0.1, 0.3], [0, 1.75, 0, 0.24]].forEach(([a, b, c, r]) => add(g, new THREE.IcosahedronGeometry(r, 1), leaf, a, b, c));
  office.add(g);
}

function chandelier(x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const bulbM = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: lin("#FFE6A8"), emissiveIntensity: 2.6 });
  add(g, new THREE.CylinderGeometry(0.015, 0.015, H + 1 - y, 6), gold, 0, (H + 1 - y) / 2, 0, { cast: false });
  const body = add(g, new THREE.SphereGeometry(0.12, 16, 12), gold, 0, 0, 0, { cast: false });
  body.scale.y = 1.4;
  [[0.62, 0], [0.4, 0.3]].forEach(([r, yy]) => add(g, new THREE.TorusGeometry(r, 0.02, 8, 48), gold, 0, yy, 0, { rx: Math.PI / 2, cast: false }));
  const bulbs = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    bulbs.push(new THREE.SphereGeometry(0.04, 8, 6).scale(1, 1.5, 1).translate(Math.cos(a) * 0.62, 0.1, Math.sin(a) * 0.62));
  }
  const b = new THREE.Mesh(mergeGeometries(bulbs), bulbM);
  g.add(b);
  dyn.bulbs.push(bulbM);
  const crystalM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.2, emissive: lin("#FFF2D0"), emissiveIntensity: 0.35, transparent: true, opacity: 0.9 });
  const drops = [];
  [[0.62, 30, 2], [0.4, 18, 2], [0.18, 8, 3]].forEach(([r, n, len], ri) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ri * 0.2;
      for (let k = 0; k < len; k++) drops.push([Math.cos(a) * r, -0.06 - k * 0.07 - (i % 2) * 0.04 + (ri === 1 ? 0.3 : 0) - (ri === 2 ? 0.18 : 0), Math.sin(a) * r]);
    }
  });
  const inst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.02, 0), crystalM, drops.length);
  const m = new THREE.Matrix4();
  drops.forEach((d, i) => { m.makeScale(1, 1.6, 1); m.setPosition(d[0], d[1], d[2]); inst.setMatrixAt(i, m); });
  g.add(inst);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(radial("rgba(255,236,196,0.9)", "rgba(255,236,196,0)")), color: lin("#FFE3A0"), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(2.6, 2.6, 1);
  g.add(halo);
  dyn.halos.push(halo);
  const pl = new THREE.PointLight(0xffe2b0, 0, 9, 1.6);
  pl.position.y = -0.3;
  g.add(pl);
  dyn.lampsOn.push(pl);
  // warm light pool on the floor below
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), new THREE.MeshBasicMaterial({ map: halo.material.map, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x, 0.02, z);
  office.add(pool);
  dyn.halos.push(pool);
  office.add(g);
}

/* ---------- furniture ---------- */
const deskGroups = [];
const pickables = [];
function deskMesh(color, guest = false) {
  const g = new THREE.Group();
  add(g, new THREE.BoxGeometry(2.3, 0.08, 1.15), white, 0, 1.02, 0);           // marble-white top
  add(g, new THREE.BoxGeometry(2.32, 0.03, 1.17), gold, 0, 0.97, 0, { cast: false }); // gold edge
  add(g, new THREE.BoxGeometry(0.55, 0.95, 1.0), navy, 0.82, 0.48, 0);        // drawer
  add(g, new THREE.BoxGeometry(0.06, 0.95, 1.0), navy, -1.08, 0.48, 0);       // leg panel
  add(g, new THREE.BoxGeometry(1.5, 0.5, 0.04), navy, -0.15, 0.62, -0.5);    // modesty panel
  // monitor facing +z (towards the employee and the camera)
  add(g, new THREE.BoxGeometry(0.05, 0.3, 0.05), black, 0, 1.2, -0.32);
  add(g, new THREE.BoxGeometry(0.34, 0.03, 0.22), black, 0, 1.07, -0.32);
  add(g, new THREE.BoxGeometry(1.0, 0.6, 0.05), black, 0, 1.55, -0.36);
  const screenM = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: lin(color), emissiveIntensity: 1.1 });
  const screen = add(g, new THREE.PlaneGeometry(0.92, 0.52), screenM, 0, 1.55, -0.333, { cast: false });
  dyn.screens.push(screenM);
  add(g, new THREE.BoxGeometry(0.6, 0.02, 0.2), black, 0, 1.07, 0.05);      // keyboard
  // desk lamp (emissive shade; a real light only on strong devices at night)
  add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), gold, -0.85, 1.25, -0.3);
  const shadeM = new THREE.MeshStandardMaterial({ color: lin("#FFE8B0"), emissive: lin("#FFCC66"), emissiveIntensity: 0.8 });
  add(g, new THREE.ConeGeometry(0.12, 0.14, 16, 1, true), shadeM, -0.85, 1.46, -0.3, { cast: false });
  dyn.bulbs.push(shadeM);
  // chair (navy with gold base)
  const ch = new THREE.Group();
  ch.position.set(0, 0, 0.95);
  add(ch, new THREE.BoxGeometry(0.62, 0.1, 0.58), navy, 0, 0.62, 0);
  add(ch, new THREE.BoxGeometry(0.62, 0.7, 0.08), navy, 0, 1.0, 0.28);
  add(ch, new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), gold, 0, 0.33, 0);
  add(ch, new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), gold, 0, 0.06, 0);
  g.add(ch);
  // guest chair beside the desk, facing the employee: the owner sits here to chat
  let gc = null;
  if (guest) {
    gc = new THREE.Group();
    gc.position.set(GUEST.x, 0, GUEST.z);
    gc.rotation.y = Math.PI / 2;
    add(gc, new THREE.BoxGeometry(0.6, 0.1, 0.56), cream, 0, 0.6, 0);
    add(gc, new THREE.BoxGeometry(0.6, 0.62, 0.08), cream, 0, 0.95, 0.27);
    add(gc, new THREE.BoxGeometry(0.64, 0.05, 0.1), gold, 0, 1.28, 0.27, { cast: false });
    [[-0.26, -0.24], [0.26, -0.24], [-0.26, 0.24], [0.26, 0.24]].forEach(([a, b]) => add(gc, new THREE.CylinderGeometry(0.025, 0.025, 0.56, 6), gold, a, 0.28, b));
    g.add(gc);
  }
  return { g, screen, screenM, gc, ch };
}

function managerRoom() {
  // glass office with gold frames in the back-right corner
  const x0 = 6.6, x1 = 12.8, z0 = Z0, z1 = -3.3, h = 3.1;
  const glass = new THREE.MeshStandardMaterial({ color: lin("#CFE3FF"), roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false });
  const front = add(office, new THREE.BoxGeometry(x1 - x0, h, 0.04), glass, (x0 + x1) / 2, h / 2, z1, { cast: false, receive: false });
  const side = add(office, new THREE.BoxGeometry(0.04, h, z1 - z0), glass, x0, h / 2, (z0 + z1) / 2, { cast: false, receive: false });
  front.renderOrder = side.renderOrder = 2;
  [[x0, z1], [x1, z1], [x0, z0]].forEach(([x, z]) => add(office, new THREE.BoxGeometry(0.08, h, 0.08), gold, x, h / 2, z));
  add(office, new THREE.BoxGeometry(x1 - x0, 0.06, 0.08), gold, (x0 + x1) / 2, h, z1);
  add(office, new THREE.BoxGeometry(0.08, 0.06, z1 - z0), gold, x0, h, (z0 + z1) / 2);
  // big desk + chair + sofa
  const d = deskMesh("#C9A24B");
  d.g.scale.setScalar(1.15);
  d.g.position.set(9.9, 0, -6.9);
  office.add(d.g);
  d.g.userData.place = "manager";
  pickables.push(d.g);
  add(office, new THREE.BoxGeometry(2.4, 0.42, 0.85), std("#F3F0EA", { roughness: 0.9 }), 9.6, 0.25, -4.4);
  add(office, new THREE.BoxGeometry(2.4, 0.55, 0.2), std("#E8E2D6", { roughness: 0.9 }), 9.6, 0.6, -4.05);
  sign(office, t("manager"), 9.7, h + 0.45, z1 + 0.05, "#C9A24B");
  managerRoom.spot = new THREE.Vector3(9.7, 1, -6);
}

function meetingRoom() {
  const cx = 9.4, cz = 3.4;
  const table = add(office, new THREE.CylinderGeometry(1.5, 1.5, 0.08, 40), white, cx, 1.0, cz);
  table.userData.place = "meeting";
  add(office, new THREE.TorusGeometry(1.5, 0.03, 8, 64), gold, cx, 0.97, cz, { rx: Math.PI / 2, cast: false });
  add(office, new THREE.CylinderGeometry(0.12, 0.35, 0.95, 16), navy, cx, 0.48, cz);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = cx + Math.cos(a) * 2.1, z = cz + Math.sin(a) * 2.1;
    const c = new THREE.Group();
    c.position.set(x, 0, z);
    c.rotation.y = -a + Math.PI / 2;
    add(c, new THREE.BoxGeometry(0.58, 0.1, 0.55), std("#F3F0EA"), 0, 0.6, 0);
    add(c, new THREE.BoxGeometry(0.58, 0.62, 0.08), navy, 0, 0.95, -0.27);
    add(c, new THREE.CylinderGeometry(0.035, 0.035, 0.55, 8), gold, 0, 0.3, 0);
    office.add(c);
  }
  // white light ring above the table (as in the reference)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.05, 10, 64), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: lin("#FFF6E6"), emissiveIntensity: 2 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.set(cx, 3.5, cz);
  office.add(ring);
  dyn.bulbs.push(ring.material);
  add(office, new THREE.CylinderGeometry(0.01, 0.01, 1.2, 4), gold, cx + 1.3, 4.1, cz, { cast: false });
  add(office, new THREE.CylinderGeometry(0.01, 0.01, 1.2, 4), gold, cx - 1.3, 4.1, cz, { cast: false });
  pickables.push(table);
  sign(office, t("meeting"), cx, 4.4, cz, "#7B2FF0");
  meetingRoom.spot = new THREE.Vector3(cx, 1, cz);
}

function sign(parent, text, x, y, z, color) {
  const el = document.createElement("div");
  el.className = "place";
  el.style.setProperty("--c", color);
  el.textContent = text;
  const o = new CSS2DObject(el);
  o.position.set(x, y, z);
  parent.add(o);
  return el;
}

/* ---------- employees ---------- */
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const models = {};
const loadModel = (k) => (models[k] ||= loader.loadAsync(`/models/${k}.glb`));
const SKIN = ["#C68A5B", "#A86B45", "#8D5A3B", "#B37A52"];
const employees = [];

/* ---------- people ---------- */
const blobTex = new THREE.CanvasTexture(radial("rgba(0,0,0,0.42)", "rgba(0,0,0,0)"));
function dress(obj, skin, suit) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.frustumCulled = false; // skinned bounds don't follow the procedural pose
    const n = o.material.name;
    o.material = o.material.clone();
    if (/^Skin/.test(n)) o.material.color.set(skin);
    else if (/^(Suit|Black)$/.test(n)) o.material.color.set(suit);
    else if (/Hair|Eyebrows/.test(n)) o.material.color.set("#1B1410");
    else if (n === "Tie") o.material.color.set("#C9A24B");
    o.material.roughness = Math.max(0.5, o.material.roughness ?? 0.8);
  });
}
// soft contact shadow + a small speech bubble above the head
function decorate(p, height) {
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  blob.renderOrder = 1;
  p.holder.add(blob);
  p.blob = blob;
  const el = document.createElement("span");
  el.className = "bub";
  el.hidden = true;
  const o = new CSS2DObject(el);
  o.position.set(0, height + 0.25, 0);
  p.holder.add(o);
  p.bubble = el;
}
async function spawn(dep, i, x, z, chair) {
  const gltf = await loadModel(dep.kind);
  const obj = SkeletonUtils.clone(gltf.scene);
  dress(obj, SKIN[i % SKIN.length], dep.color);
  // the light characters are 1.86 m tall natively (as in the museum)
  const h = dep.kind === "woman" ? 1.66 : 1.76;
  obj.scale.setScalar(h / 1.86);
  const seat = {
    pos: new THREE.Vector3(x, 0.12, z + 0.98), yaw: Math.PI, stand: new THREE.Vector3(x - 0.72, 0, z + 1.25),
    chair, chairPos: chair.position.clone(), chairYaw: chair.rotation.y, chairSlide: new THREE.Vector3(0, 0, 1),
  };
  const e = new Person({ obj, rig: makeRig(obj), height: h, seat, seed: i * 7 + 3, rm: RM });
  e.dep = dep;
  e.desk = { x, z };
  office.add(e.holder);
  decorate(e, h);
  employees.push(e);
  return e;
}

/* ---------- walking: the floor plan, trips and the owner's avatar ---------- */
const nav = new Nav(X0 + 0.3, Z0 + 0.3, W / 2 - 0.3, DP / 2 - 0.3, 0.2);
function buildNav(list) {
  list.forEach((dep, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    const x = -10.2 + col * 3.45, z = -4.3 + row * 5.3;
    nav.rect(x - 1.16, z - 0.6, x + 1.16, z + 0.6);           // desk
    nav.rect(x - 0.34, z + 0.62, x + 0.34, z + 1.32, 0.2);     // its chair
    if (dep) nav.rect(x + GUEST.x - 0.32, z + GUEST.z - 0.3, x + GUEST.x + 0.32, z + GUEST.z + 0.3, 0.2); // guest chair
  });
  nav.rect(6.5, Z0, 13, -3.2, 0.2);                           // manager's glass office
  nav.circle(9.4, 3.4, 2.45, 0.1);                            // meeting table and chairs
  nav.rect(X0, -7.4, X0 + 0.8, -3.8);                         // bookshelf
  nav.rect(-8.7, Z0, 0.7, Z0 + 0.45, 0.2);                    // feature wall
  nav.rect(COFFEE.x - 0.95, Z0, COFFEE.x + 0.95, Z0 + 0.65);  // coffee bar
  [[X0 + 0.9, 7.6], [-1.6, Z0 + 0.9], [12.1, Z0 + 0.9], [X0 + 0.9, -1.6]].forEach(([a, b]) => nav.circle(a, b, 0.4));
}
// Coffee corner between the feature wall and the manager's office
const COFFEE = { x: 3.3 };
function coffeeBar() {
  const g = new THREE.Group();
  g.position.set(COFFEE.x, 0, Z0 + 0.32);
  add(g, new THREE.BoxGeometry(1.8, 0.95, 0.6), navy, 0, 0.475, 0);
  add(g, new THREE.BoxGeometry(1.86, 0.05, 0.66), white, 0, 0.97, 0);
  add(g, new THREE.BoxGeometry(1.86, 0.03, 0.03), gold, 0, 0.94, 0.33, { cast: false });
  add(g, new THREE.BoxGeometry(0.42, 0.5, 0.38), black, -0.45, 1.24, -0.04);           // espresso machine
  add(g, new THREE.BoxGeometry(0.3, 0.06, 0.2), gold, -0.45, 1.3, 0.17, { cast: false });
  add(g, new THREE.CylinderGeometry(0.16, 0.16, 0.55, 20), std("#BFE3F2", { roughness: 0.1, transparent: true, opacity: 0.6 }), 0.55, 1.27, -0.05); // water
  const cup = std("#FFFFFF", { roughness: 0.4 });
  [[0.05, 0.1], [0.17, 0.14], [0.11, -0.05]].forEach(([a, b]) => add(g, new THREE.CylinderGeometry(0.045, 0.038, 0.1, 12), cup, a, 1.045, b));
  sign(g, lang === "en" ? "Coffee" : "القهوة", 0, 2.05, 0, "#A8832F");
  office.add(g);
}
// Where employees go on a break. `face` = direction they look at when there.
const SPOTS = [
  { id: "coffee1", x: COFFEE.x - 0.4, z: Z0 + 1.25, face: Math.PI, acts: ["drink", "talk", "idle"] },
  { id: "coffee2", x: COFFEE.x + 0.45, z: Z0 + 1.3, face: Math.PI, acts: ["drink", "phone", "idle"] },
  { id: "books1", x: X0 + 1.35, z: -6.3, face: -Math.PI / 2, acts: ["browse"] },
  { id: "books2", x: X0 + 1.35, z: -4.9, face: -Math.PI / 2, acts: ["browse", "crossed"] },
  { id: "window", x: X0 + 1.25, z: 2.6, face: -Math.PI / 2, acts: ["behind", "phone"] },
  { id: "meet", x: 6.55, z: 3.0, face: Math.PI / 2, acts: ["phone", "crossed", "idle"] },
];
const taken = new Set();
let owner = null, walkMode = false, seated = null;
const maxWalkers = () => (RM ? 0 : lowEnd ? 1 : 2);
function startTrip(p, tm) {
  if (employees.filter((e) => e.trip).length >= maxWalkers()) return;
  const others = employees.filter((e) => e !== p && !e.away && !e.talk && e.status !== "sleeping");
  let spot;
  if (others.length && p.rng() < 0.35) {
    // visit a colleague: stand behind their shoulder and talk about their screen
    const c = others[Math.floor(p.rng() * others.length)];
    spot = { id: "visit:" + c.dep.id, x: c.desk.x + 0.75, z: c.desk.z + 1.85, face: Math.PI + 0.35, acts: ["talk", "crossed", "talk"], host: c };
  } else {
    const free = SPOTS.filter((s) => !taken.has(s.id));
    if (!free.length) return;
    spot = free[Math.floor(p.rng() * free.length)];
  }
  if (taken.has(spot.id)) return;
  taken.add(spot.id);
  p.trip = spot;
  p.walkTo(spot.x, spot.z, nav, () => {
    p.faceYaw = spot.face;
    p.standAct = spot.acts[Math.floor(p.rng() * spot.acts.length)];
    p.tripEnd = clock.elapsedTime + 7 + p.rng() * 10;
    if (spot.host) { spot.host.look = p.headPos(); spot.host.setAct("neighbour", 12); spot.host.side = 1; }
  });
}
function endTrip(p) {
  const spot = p.trip;
  if (spot?.host) spot.host.look = null;
  taken.delete(spot?.id);
  p.faceYaw = null;
  p.trip = null;
  p.tripEnd = 0;
  p.walkTo(p.seat.stand.x, p.seat.stand.z, nav, () => p.sitDown(p.seat));
}
function sendHome(p) {
  if (p.trip) { if (p.trip.host) p.trip.host.look = null; taken.delete(p.trip.id); p.trip = null; }
  p.faceYaw = null;
  p.placeSeated();
}
Person.prototype.headPos = function () { return this.pos; };

function updatePeople(dt, tm) {
  for (const p of employees) {
    if (p.mode === "seated" && p.wantsTrip && !p.talk) { p.wantsTrip = false; startTrip(p, tm); }
    if (p.trip && p.mode === "stand" && p.tripEnd && tm > p.tripEnd) endTrip(p);
    // employees notice the owner walking around the office
    if (owner && owner.holder.visible && !p.trip?.host) {
      const d = owner.pos.distanceTo(p.pos);
      if (p.talk) p.look = owner.pos;
      else if (d < 3.4) {
        p.look = owner.pos;
        if (d < 2.3 && tm > (p.greeted || 0)) { p.greeted = tm + 40; p.gesture("wave", 2.2, 0.2 + p.rng() * 0.5); say(p, t("hello"), 2.4); }
      } else if (p.look === owner.pos) p.look = null;
    } else if (p.talk && owner) p.look = owner.pos;
    p.update(dt, tm);
    p.blob.position.y = 0.012 - p.pos.y;
  }
  if (owner && owner.holder.visible) {
    keysMove(dt);
    owner.update(dt, tm);
    owner.blob.position.y = 0.012 - owner.pos.y;
    if (walkMode && !seated) follow(dt);
  }
}
function say(p, text, secs) {
  if (!p.bubble) return;
  p.say = text;
  p.bubble.textContent = text;
  p.bubble.hidden = false;
  p.bubble.dataset.v = "say";
  clearTimeout(p.sayT);
  p.sayT = setTimeout(() => { p.bubble.hidden = true; p.bubble.dataset.v = ""; }, secs * 1000);
}

async function ownerAvatar() {
  if (owner) return owner;
  const gltf = await loadModel("man");
  const obj = SkeletonUtils.clone(gltf.scene);
  dress(obj, SKIN[1], "#13294B");
  obj.scale.setScalar(1.76 / 1.86);
  owner = new Person({ obj, rig: makeRig(obj), height: 1.76, seed: 99, rm: RM });
  owner.maxSpeed = 1.75;
  owner.status = "guest";
  owner.holder.visible = false;
  owner.pos.set(5.7, 0, 8.3);
  owner.yaw = Math.PI;
  office.add(owner.holder);
  decorate(owner, 1.76);
  const el = document.createElement("span");
  el.className = "place you";
  el.style.setProperty("--c", "#C9A24B");
  el.textContent = t("you");
  const lab = new CSS2DObject(el);
  lab.position.set(0, 2.05, 0);
  owner.holder.add(lab);
  owner.label = el;
  return owner;
}
// Seat of the guest chair next to a desk (the owner sits here to chat).
function guestSeat(d) {
  const gc = d.gc;
  return {
    pos: new THREE.Vector3(d.x + GUEST.x + 0.03, 0.12, d.z + GUEST.z), yaw: -Math.PI / 2, stand: new THREE.Vector3(d.x + GUEST.x, 0, d.z + GUEST.z + 0.8),
    chair: gc, chairPos: gc.position.clone(), chairYaw: gc.rotation.y, chairSlide: new THREE.Vector3(1, 0, 0),
  };
}
async function sit(id) {
  const d = deskById[id];
  if (!d || !window.AmeerChat) return;
  if (seated && seated !== id) standUp(false);
  closePanel();
  const o = await ownerAvatar();
  const e = d.emp;
  if (e && e.away) sendHome(e);
  if (e) { e.talk = "idle"; e.look = o.pos; }
  seated = id;
  o.label.textContent = t("you");
  const seat = guestSeat(d);
  const open = () => {
    if (seated !== id) return;
    const phone = window.innerWidth <= 820;
    chatFrame();
    // look from the front-right corner (as on desktop) so both chairs are visible
    const iso = HOME_WIDE.pos.clone().sub(HOME_WIDE.target);
    flyTo(new THREE.Vector3(d.x + 0.8, 1.15, d.z + 0.8), phone ? (HOME === HOME_TALL ? 4.2 : 3.4) : 3.1, true, iso);
    window.AmeerChat.open(id, { seated: true, onClose: () => standUp(true) });
  };
  if (walkMode && o.holder.visible) {
    // walk over, pull out the chair and sit down, then talk
    o.onSeated = open;
    o.walkTo(seat.stand.x, seat.stand.z, nav, () => o.sitDown(seat));
  } else {
    o.seat = seat;
    o.holder.visible = true;
    o.placeSeated();
    open();
  }
}
function standUp(goHome) {
  const d = seated && deskById[seated];
  if (d && d.emp) { d.emp.talk = null; d.emp.look = null; }
  seated = null;
  chatFrame();
  if (owner) {
    if (walkMode && owner.seat) owner.walkTo(owner.seat.stand.x, owner.seat.stand.z + 0.3, nav);
    else { owner.holder.visible = false; owner.mode = "stand"; owner.path = []; }
  }
  if (goHome && !walkMode) home();
}
window.addEventListener("ameer-chat", (ev) => {
  const d = deskById[ev.detail.id];
  if (!d || !d.emp || seated !== ev.detail.id) return;
  if (ev.detail.type === "thinking") d.emp.talk = "thinking";
  if (ev.detail.type === "reply") { d.emp.talk = "reply"; d.emp.gestureUntil = clock.elapsedTime + 2.5; apply(); load(); }
});

/* ---------- walk mode: tap to walk, arrow keys, emotes ---------- */
const marker = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.26, 32), new THREE.MeshBasicMaterial({ color: lin("#C9A24B"), transparent: true, depthWrite: false }));
marker.rotation.x = -Math.PI / 2;
marker.position.y = 0.02;
marker.visible = false;
scene.add(marker);
async function setWalk(on) {
  walkMode = on;
  root.classList.toggle("walking", on);
  $("walk-btn").setAttribute("aria-pressed", String(on));
  $("walk-btn").querySelector("span").textContent = t(on ? "walkEnd" : "walk");
  closePanel();
  if (on) {
    const o = await ownerAvatar();
    if (!o.holder.visible) { o.pos.set(5.7, 0, 8.3); o.yaw = Math.PI; o.mode = "stand"; o.holder.visible = true; }
    const iso = HOME_WIDE.pos.clone().sub(HOME_WIDE.target);
    flyTo(new THREE.Vector3(o.pos.x, 0.9, o.pos.z), window.innerWidth <= 820 ? 2.6 : 2.2, true, iso);
    o.walkTo(5.6, 6.6, nav);
  } else {
    if (seated && window.AmeerChat) window.AmeerChat.close();
    if (owner) owner.holder.visible = false;
    marker.visible = false;
    home();
  }
}
function walkOwnerTo(x, z, then) {
  if (!owner) return;
  if (seated) { window.AmeerChat && window.AmeerChat.close(); }
  const [fx, fz] = nav.nearest(x, z);
  marker.position.set(fx, 0.02, fz);
  marker.visible = true;
  marker.scale.setScalar(1);
  owner.standAct = "idle";
  owner.walkTo(fx, fz, nav, () => { marker.visible = false; if (then) then(); });
}
// camera keeps the owner in view (the player can still orbit and zoom)
function follow(dt) {
  if (fly) return;
  const k = 1 - Math.exp(-dt * 3);
  const dx = (owner.pos.x - controls.target.x) * k, dz = (owner.pos.z - controls.target.z) * k;
  controls.target.x += dx; controls.target.z += dz;
  camera.position.x += dx; camera.position.z += dz;
}
const keys = new Set();
addEventListener("keydown", (e) => { if (walkMode && /^(Arrow|Key[WASD])/.test(e.code) && !e.target.closest("input,textarea")) { keys.add(e.code); e.preventDefault(); } });
addEventListener("keyup", (e) => keys.delete(e.code));
function keysMove(dt) {
  if (!walkMode || !keys.size || seated || owner.mode === "sit" || owner.mode === "seated" || owner.mode === "rise") return;
  // move relative to the camera: up = away from the camera
  const f = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize();
  const r = new THREE.Vector3(-f.z, 0, f.x);
  const v = new THREE.Vector3();
  if (keys.has("ArrowUp") || keys.has("KeyW")) v.add(f);
  if (keys.has("ArrowDown") || keys.has("KeyS")) v.sub(f);
  if (keys.has("ArrowRight") || keys.has("KeyD")) v.add(r);
  if (keys.has("ArrowLeft") || keys.has("KeyA")) v.sub(r);
  if (!v.lengthSq()) return;
  v.normalize();
  const x = owner.pos.x + v.x * 0.6, z = owner.pos.z + v.z * 0.6;
  if (!nav.free(x, z)) return;
  owner.path = [new THREE.Vector3(x, 0, z)];
  owner.then = null;
  marker.visible = false;
  if (owner.mode === "stand") owner.mode = "walk";
}
function emote(name) {
  if (!owner || !owner.holder.visible) return;
  owner.gesture(name, 2.6);
  // colleagues nearby answer: wave back, or join the applause
  for (const p of employees) {
    const d = p.pos.distanceTo(owner.pos);
    if (d < 6) { p.gesture(name, 2.4, 0.3 + p.rng() * 0.6); p.look = owner.pos; }
  }
}

function openOrders() {
  info(t("workOrders"), `<p class="muted">${esc(t("sitHint"))}</p><div id="orders-box"></div>`, "#C9A24B");
  if (window.AmeerChat) window.AmeerChat.orders($("orders-box"));
}

function tag(dep, x, z) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "tag" + (dep ? "" : " hire");
  el.style.setProperty("--c", dep ? dep.color : "#8d93b5");
  el.innerHTML = dep ? `<b>${esc(tx(dep.name))}</b><span class="st">…</span>` : `<b>${esc(t("hireDesk"))}</b>`;
  el.addEventListener("click", (ev) => { ev.stopPropagation(); dep ? openDesk(dep.id) : info(t("hire"), `<p>${esc(t("hireMsg"))}</p>`); });
  const o = new CSS2DObject(el);
  o.position.set(x, 2.75, z + 0.7);
  office.add(o);
  return el;
}

const deskById = {};
// Product desks first, then the external agents (Manus, ChatGPT, Gemini, ...),
// then one empty "+ hire" desk. Up to three rows of five.
let deskList = DESKS;
async function buildDesks() {
  let ext = [];
  try {
    const r = await fetch("/api/agents", { cache: "no-store", credentials: "same-origin" });
    if (r.ok) ext = ((await r.json()).agents || []).filter((a) => a.ext).slice(0, 15 - DESKS.filter(Boolean).length - 1);
  } catch (e) { /* the office still opens without them */ }
  deskList = [...DESKS.filter(Boolean), ...ext, null];
  buildNav(deskList);
  const jobs = [];
  deskList.forEach((dep, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    const x = -10.2 + col * 3.45, z = -4.3 + row * 5.3;
    const d = deskMesh(dep ? dep.color : "#2a2f45", !!dep);
    d.g.position.set(x, 0, z);
    d.g.userData.dep = dep ? dep.id : "hire";
    office.add(d.g);
    pickables.push(d.g);
    const label = tag(dep, x, z);
    if (dep) {
      deskById[dep.id] = { dep, x, z, label, screenM: d.screenM, gc: d.gc };
      d.gc.userData.sit = dep.id;
      pickables.push(d.gc);
      jobs.push(spawn(dep, i, x, z, d.ch).then((e) => { deskById[dep.id].emp = e; e.holder.userData.dep = dep.id; pickables.push(e.holder); }));
    } else d.screenM.emissiveIntensity = 0.15;
  });
  await Promise.all(jobs);
}

/* ---------- day / night ---------- */
let isDay = true;
function setDay(day) {
  isDay = day;
  root.dataset.mode = day ? "day" : "night";
  scene.background = lin(day ? "#E9E4DA" : "#0E1020");
  hemi.intensity = day ? 1.0 : 0.5;
  hemi.color.set(day ? 0xfff4e0 : 0x8899ff);
  sun.intensity = day ? 1.7 : 0.35;
  sun.color.set(day ? 0xfff1dc : 0x9fb0ff);
  fill.intensity = day ? 0.35 : 0.15;
  dyn.windows.mat.map = day ? dyn.windows.tex.day : dyn.windows.tex.night;
  dyn.windows.mat.needsUpdate = true;
  dyn.lampsOn.forEach((l) => (l.intensity = day ? 0 : lowEnd ? 0 : 7));
  dyn.halos.forEach((h) => (h.material.opacity = day ? 0.18 : 0.55));
  dyn.bulbs.forEach((m) => (m.emissiveIntensity = day ? 1.2 : 2.8));
  renderer.toneMappingExposure = day ? 1.05 : 1.2;
  $("daynight").innerHTML = icon(day ? "moon" : "sun") + `<span>${esc(t(day ? "night" : "day"))}</span>`;
}

/* ---------- camera moves ---------- */
let fly = null;
function flyTo(target, zoom = 2.1, raw = false, dir = null) {
  if (HOME === HOME_TALL && !raw) { zoom *= 0.8; target = target.clone().add(new THREE.Vector3(0, -1.6, 0)); }
  const off = camera.position.clone().sub(controls.target);
  if (dir) off.copy(dir).setLength(off.length());
  fly = { t: 0, from: controls.target.clone(), fromPos: camera.position.clone(), to: target.clone(), toPos: target.clone().add(off), z0: camera.zoom, z1: zoom };
}
function home() {
  if (walkMode) return setWalk(false);
  if (seated && window.AmeerChat) window.AmeerChat.close();
  fly = { t: 0, from: controls.target.clone(), fromPos: camera.position.clone(), to: HOME.target.clone(), toPos: HOME.pos.clone(), z0: camera.zoom, z1: HOME.zoom };
  closePanel();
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
    const names = Object.fromEntries((j?.agents || []).map((a) => [a.id, tx(a.name)]));
    for (const id in deskById) deskById[id].job = null;
    (j?.orders || []).filter((o) => o.status === "working" && deskById[o.agent]).forEach((o) => (deskById[o.agent].job = `${o.title}${names[o.assignee] ? ` · ${t("via")} ${names[o.assignee]}` : ""}`));
    apply();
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
    d.label.querySelector(".st").textContent = line;
    d.label.classList.toggle("alert", alert);
    d.label.classList.toggle("down", !ok);
    if (d.emp) d.emp.status = st;
    d.screenM.emissiveIntensity = st === "sleeping" ? 0.25 : 1.1;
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
function info(title, html, color) {
  $("panel").hidden = false;
  $("panel").style.setProperty("--c", color || "#C9A24B");
  $("panel-title").textContent = title;
  $("panel-body").innerHTML = html;
}
function closePanel() { $("panel").hidden = true; }
const row = (k, v, cls = "") => `<div class="prow"><span>${esc(k)}</span><b class="${cls}">${v}</b></div>`;

function openDesk(id) {
  const d = deskById[id];
  if (!d) return;
  const dep = d.dep;
  if (!walkMode) flyTo(new THREE.Vector3(d.x, 1, d.z + 0.5), 2.2);
  let html = "";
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
  html += `<button type="button" class="pbtn sit" data-sit="${esc(id)}">${esc(t("sit"))}</button>`;
  info(tx(dep.name), html, dep.color);
}

function openManager() {
  flyTo(managerRoom.spot, 2);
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
  ["system", "network", () => { home(); }],
  ["meeting", "video", () => { flyTo(meetingRoom.spot, 2.1); info(t("meeting"), `<p>${esc(t("meetingSoon"))}</p>`, "#7B2FF0"); }],
  ["manager", "door", openManager],
  ["products", "grid", openProducts],
  ["claude", "spark", () => openDesk("claude")],
  ["workOrders", "list", openOrders],
  ["tasks", "list", "/#notes"],
  ["devicesTab", "pc", "/#devices"],
  ["platforms", "globe", openPlatforms],
  ["orders", "inbox", null], ["payments", "wallet", null], ["customers", "users", null], ["support", "chat", null],
  ["social", "clap", null], ["hire", "plus", null], ["team", "card", null], ["reports", "file", null], ["skills", "cap", null], ["calls", "phone", null],
];
let active = "system";
function menu() {
  $("nav").innerHTML =
    MENU.map(([k, ic, act]) => {
      const soon = act === null;
      return typeof act === "string"
        ? `<a class="nav-btn" href="${act}">${icon(ic)}<span>${esc(t(k))}</span></a>`
        : `<button type="button" class="nav-btn${active === k ? " active" : ""}" data-k="${k}">${icon(ic)}<span>${esc(t(k))}</span>${soon ? `<em class="soon">${esc(t("soon"))}</em>` : ""}</button>`;
    }).join("") +
    `<hr><a class="nav-btn" href="/">${icon("home")}<span>${esc(t("dashboard"))}</span></a>` +
    `<button type="button" class="nav-btn" id="langbtn">${icon("lang")}<span>${lang === "en" ? "العربية" : "English"}</span></button>` +
    `<button type="button" class="nav-btn" id="daynight"></button>` +
    `<a class="nav-btn danger" href="/cdn-cgi/access/logout">${icon("out")}<span>${esc(t("logout"))}</span></a>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-k]");
  if (b) {
    const it = MENU.find((m) => m[0] === b.dataset.k);
    active = it[0];
    menu(); setDay(isDay);
    if (it[2]) it[2]();
    else info(t(it[0]), `<p>${esc(t("soonMsg"))}</p>`, "#8d93b5");
    root.classList.remove("nav-open");
    return;
  }
  if (e.target.closest("#langbtn")) {
    lang = lang === "en" ? "ar" : "en";
    try { localStorage.setItem("ameer-lang", lang); } catch (err) {}
    applyLang();
    return;
  }
  if (e.target.closest("#daynight")) { setDay(!isDay); return; }
  if (e.target.closest("#panel-close")) { closePanel(); return; }
  const st = e.target.closest("[data-sit]");
  if (st) { sit(st.dataset.sit); return; }
  if (e.target.closest("#menu-btn")) { root.classList.toggle("nav-open"); return; }
  if (e.target.closest("#walk-btn")) { setWalk(!walkMode); return; }
  const em = e.target.closest("[data-emote]");
  if (em) { emote(em.dataset.emote); return; }
});

function applyLang() {
  root.lang = lang;
  root.dir = lang === "en" ? "ltr" : "rtl";
  document.querySelectorAll("[data-t]").forEach((el) => (el.textContent = t(el.dataset.t)));
  menu();
  setDay(isDay);
  for (const id in deskById) deskById[id].label.querySelector("b").textContent = tx(deskById[id].dep.name);
  tick();
  apply();
}
function tick() {
  const d = new Date();
  $("clock").textContent = d.toLocaleString(lang === "en" ? "en-GB" : "ar-EG", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

/* ---------- picking ---------- */
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
let down = null;
renderer.domElement.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(pickables, true)[0];
  let o = hit && hit.object;
  while (o && !o.userData.dep && !o.userData.place && !o.userData.sit) o = o.parent;
  if (walkMode && owner) {
    // game controls: tap a chair to sit, a colleague to visit, anywhere else to walk
    if (o && o.userData.sit) return sit(o.userData.sit);
    const d = o && deskById[o.userData.dep];
    if (d) return walkOwnerTo(d.x + 0.75, d.z + 1.85, () => { owner.faceYaw = Math.PI + 0.35; openDesk(d.dep.id); });
    if (o && o.userData.place === "meeting") return walkOwnerTo(6.55, 3.4, () => (owner.faceYaw = Math.PI / 2));
    if (o && o.userData.place === "manager") return walkOwnerTo(9.7, -2.7, openManager);
    const pt = ray.ray.intersectPlane(floorPlane, new THREE.Vector3());
    if (pt && Math.abs(pt.x) < W / 2 && Math.abs(pt.z) < DP / 2) { owner.faceYaw = null; walkOwnerTo(pt.x, pt.z); }
    return;
  }
  if (!o) return;
  if (o.userData.sit) sit(o.userData.sit);
  else if (o.userData.place === "manager") openManager();
  else if (o.userData.place === "meeting") MENU[1][2]();
  else if (o.userData.dep === "hire") info(t("hire"), `<p>${esc(t("hireMsg"))}</p>`);
  else openDesk(o.userData.dep);
});

/* ---------- loop ---------- */
const clock = new THREE.Clock();
let running = true;
let slow = 0;
function frame() {
  if (!running) return;
  const dt = Math.min(clock.getDelta(), 0.1), tm = clock.elapsedTime;
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 0.7);
    const k = 1 - Math.pow(1 - fly.t, 3);
    controls.target.lerpVectors(fly.from, fly.to, k);
    camera.position.lerpVectors(fly.fromPos, fly.toPos, k);
    camera.zoom = fly.z0 + (fly.z1 - fly.z0) * k;
    camera.updateProjectionMatrix();
    if (fly.t >= 1) fly = null;
  }
  controls.update();
  updatePeople(dt, tm);
  if (marker.visible) marker.material.opacity = 0.55 + Math.sin(tm * 5) * 0.35;
  renderer.render(scene, camera);
  labels.render(scene, camera);
  // automatic "light mode": drop shadows if the phone can't keep ~30 fps
  if (dt > 1 / 28) slow++; else slow = Math.max(0, slow - 1);
  if (slow > 90 && renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; scene.traverse((o) => o.material && (o.material.needsUpdate = true)); }
}
document.addEventListener("visibilitychange", () => {
  running = !document.hidden;
  if (running) { clock.getDelta(); renderer.setAnimationLoop(frame); } else renderer.setAnimationLoop(null);
});

/* ---------- start ---------- */
window.addEventListener("resize", resize);
menu();
buildRoom();
setDay((() => { const h = new Date().getHours(); return h >= 6 && h < 18; })());
resize();
applyLang();
renderer.setAnimationLoop(frame);
setInterval(tick, 30000);
setInterval(load, 5 * 60000);
load();
buildDesks().then(() => { apply(); load(); /* desks exist now: show running work */ $("loader").classList.add("done"); }).catch((e) => { console.error("hq desks", e); $("loader").classList.add("done"); });
// diagnostics hook for the preview tests (owner-only page; exposes nothing secret)
window.__hq = { employees, sit, startTrip: (i) => startTrip(employees[i], clock.elapsedTime), setWalk, walkOwnerTo, emote, get owner() { return owner; }, flyTo, THREE, controls };
