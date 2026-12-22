// Realistic people of the HQ: Microsoft Rocketbox avatars (MIT, the same ones as
// the Ameer Gift museum) with motion-captured walk/idle clips. Every employee
// gets their own look: head + body combination, skin tone, small facial
// proportions, glasses, and a T-shirt in the product colour with its logo printed
// on the chest and back (painted in the shader from the rest pose, so the print
// follows the cloth).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { makeRig } from "./people.js";

const BASE = "/hq-assets/hq/";
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const cache = {};
const glb = (f) => (cache[f] ||= loader.loadAsync(BASE + f));

// The looks the owner can pick from. body/head: avatar files; print: height of the
// chest logo (m); belt: where the shirt ends; lum: mean brightness of the cloth;
// bare: short sleeves with bare forearms.
const SHIRT = { print: 1.3, belt: 0.9, sleeve: 0.62, bare: true };
export const LOOKS = {
  m1: { g: "m", name: { ar: "شاب بقميص", en: "Young man" }, head: "m-shirt-blue", body: "m-shirt-blue", lum: 0.42, ...SHIRT, belt: 0.78, min: 0.13, skin: "#D3A184" },
  m2: { g: "m", name: { ar: "رجل بشعر خفيف", en: "Balding man" }, head: "m-shirt-khaki", body: "m-shirt-khaki", lum: 0.14, ...SHIRT, belt: 0.99, skin: "#DDB196" },
  m3: { g: "m", name: { ar: "ملتحٍ بطاقية", en: "Bearded, kufi cap" }, head: "m-thobe-kufi", body: "m-shirt-blue", lum: 0.42, ...SHIRT, belt: 0.78, min: 0.13, skin: "#B98A63" },
  m4: { g: "m", name: { ar: "أسمر بطاقية", en: "Dark skin, kufi cap" }, head: "m-sudan-jalabiya", body: "m-shirt-khaki", lum: 0.14, ...SHIRT, belt: 0.99, skin: "#6B4329" },
  m5: { g: "m", name: { ar: "بثوب وشماغ", en: "Thobe and shemagh" }, head: "m-thobe-shemagh", body: "m-thobe-shemagh", lum: 0.7, print: 1.27, thobe: true },
  m6: { g: "m", name: { ar: "بثوب وغترة", en: "Thobe and ghutra" }, head: "m-thobe-ghutra", body: "m-thobe-ghutra", lum: 0.7, print: 1.27, thobe: true },
  m7: { g: "m", name: { ar: "جلابية سودانية", en: "Sudanese jalabiya" }, head: "m-sudan-jalabiya", body: "m-sudan-jalabiya", lum: 0.7, print: 1.27, thobe: true, imma: true },
  f1: { g: "f", name: { ar: "بحجاب أبيض", en: "White hijab" }, head: "f-hijab-white", body: "f-hijab-white", lum: 0.2, print: 1.25, badge: 0.135, belt: 0.36, sleeve: 3 },
  f2: { g: "f", name: { ar: "ثوب سوداني برتقالي", en: "Orange Sudanese toub" }, head: "f-sudan-toub-orange", body: "f-sudan-toub-orange", lum: 0.3, print: 1.25, badge: 0.135, plain: true },
  f3: { g: "f", name: { ar: "ثوب سوداني أخضر", en: "Teal Sudanese toub" }, head: "f-sudan-toub-teal", body: "f-sudan-toub-teal", lum: 0.3, print: 1.25, badge: 0.135, plain: true },
  f4: { g: "f", name: { ar: "بعباءة", en: "Abaya" }, head: "f-abaya-black", body: "f-abaya-black", lum: 0.1, print: 1.24, plain: true },
  f5: { g: "f", name: { ar: "بسترة، شعر قصير", en: "Jacket, short hair" }, head: "f-coat-grey", body: "f-coat-grey", lum: 0.12, print: 1.24, belt: 0.7, sleeve: 3, min: 0.035 },
  f6: { g: "f", name: { ar: "بسترة فاتحة", en: "Light jacket" }, head: "f-coat-beige", body: "f-coat-beige", lum: 0.35, print: 1.24, belt: 0.7, sleeve: 3, min: 0.14 },
};
export const SKINS = ["#FFFFFF", "#E8C9AE", "#C99A78", "#9A6C4E"]; // multiplied with the photo texture

const BONES = {
  Abdomen: "Bip01_Spine", Torso: "Bip01_Spine1", Chest: "Bip01_Spine2", Neck: "Bip01_Neck", Head: "Bip01_Head",
  UpperLegL: "Bip01_L_Thigh", UpperLegR: "Bip01_R_Thigh", LowerLegL: "Bip01_L_Calf", LowerLegR: "Bip01_R_Calf", FootL: "Bip01_L_Foot", FootR: "Bip01_R_Foot",
  UpperArmL: "Bip01_L_UpperArm", UpperArmR: "Bip01_R_UpperArm", LowerArmL: "Bip01_L_Forearm", LowerArmR: "Bip01_R_Forearm", HandL: "Bip01_L_Hand", HandR: "Bip01_R_Hand",
};

// rest-pose position of every vertex (metres, feet at 0), used to paint the shirt
function addBind(scene) {
  if (scene.userData.bound) return;
  scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const n = o.geometry.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).toArray(a, i * 3); }
    o.geometry.setAttribute("bindPos", new THREE.BufferAttribute(a, 3));
  });
  const p = {};
  for (const k in BONES) { const b = scene.getObjectByName(BONES[k]); if (b) p[k] = b.getWorldPosition(new THREE.Vector3()); }
  scene.userData.joints = p;
  scene.userData.bound = true;
}

function uniformMaterial(mat, look, joints, color, logo, skin) {
  const m = mat.clone();
  const J = joints;
  const u = {
    uBrand: { value: new THREE.Color(color) }, uSkin: { value: new THREE.Color(look.skin || "#D9A47E").multiply(new THREE.Color(skin || "#fff")) },
    uLogo: { value: logo || null }, uHasLogo: { value: logo && !look.badge ? 1 : 0 },
    uS: { value: J.UpperArmL.clone() }, uE: { value: J.LowerArmL.clone() }, uW: { value: J.HandL.clone() },
    uP: { value: new THREE.Vector4(look.belt ?? 0, look.sleeve ?? 0, look.print, 1 / (look.lum || 0.4)) },
    uMode: { value: look.plain ? 0 : look.thobe ? 2 : 1 }, uBare: { value: look.bare ? 1 : 0 }, uK: { value: new THREE.Vector2(look.min || 0, look.size || 0.17) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 bindPos; varying vec3 vBind;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBind = bindPos;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vBind; uniform vec3 uBrand, uSkin, uS, uE, uW; uniform vec4 uP; uniform vec2 uK; uniform float uMode, uBare, uHasLogo; uniform sampler2D uLogo;`)
      .replace("#include <map_fragment>", `#include <map_fragment>
{
  vec3 p = vBind; float ax = abs(p.x); vec3 q = vec3(ax, p.y, p.z);
  float Y = dot(diffuseColor.rgb, vec3(.3, .59, .11)), L = clamp(Y * uP.w, .45, 1.5);
  float t = dot(q - uS, uE - uS) / dot(uE - uS, uE - uS), f = dot(q - uE, uW - uE) / dot(uW - uE, uW - uE);
  float d1 = distance(q, uS + (uE - uS) * clamp(t, 0., 1.)), d2 = distance(q, uE + (uW - uE) * clamp(f, 0., 2.2));
  float arm = step(uS.x - .015, ax) * step(min(d1, d2), .15);
  float shirt = mix(step(uP.x, p.y), step(t, uP.y) * step(f, .985), arm) * step(uK.x, Y);
  if (uMode > .5 && uMode < 1.5) {
    if (uBare > .5 && arm > .5 && t > uP.y) diffuseColor.rgb = uSkin * (f > .97 ? clamp(Y / .33, .35, 1.25) : mix(1., L, .3));
    if (shirt > .5) {
      diffuseColor.rgb = uBrand * L;
      if (uBare > .5 && arm > .5) diffuseColor.rgb *= 1. - .3 * smoothstep(uP.y - .09, uP.y - .08, t);
    }
  } else if (uMode > 1.5) { // thobe: brand piping at the placket
    if (p.z > 0. && ax < .012 && p.y > 1.12) diffuseColor.rgb = uBrand * .9;
  }
  if (uHasLogo > .5 && ax < uS.x) {
    float w = p.z > 0. ? uK.y : .27, cy = p.z > 0. ? uP.z : 1.27;
    vec2 k = vec2(p.z > 0. ? p.x : -p.x, p.y - cy) / w;
    float r = max(abs(k.x), abs(k.y));
    if (r < .5) {
      vec4 g = texture2D(uLogo, k + .5);
      vec2 c = abs(k) - .36; float d = length(max(c, 0.)) - .12;      // rounded badge
      float a = 1. - smoothstep(0., .015, d);
      vec3 col = mix(vec3(.96), g.rgb, g.a) * mix(1., L, .4);
      diffuseColor.rgb = mix(diffuseColor.rgb, col, a);
    }
  }
}`);
  };
  m.customProgramCacheKey = () => "hq-uniform";
  m.userData.uniforms = u;
  return m;
}

function glasses() {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x15161c, roughness: 0.35, metalness: 0.3 });
  [-1, 1].forEach((s) => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.0022, 6, 22), mat); r.scale.set(1.12, 0.86, 1); r.position.x = s * 0.032; g.add(r);
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.004, 0.09), mat); a.position.set(s * 0.066, 0.004, -0.043); g.add(a);
  });
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.003, 0.003), mat); b.position.y = 0.005; g.add(b);
  return g;
}
function imma() {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xf7f6f1, roughness: 0.92 });
  [[0.098, 0.028, 0, 0], [0.101, 0.03, 0.035, 0.18], [0.096, 0.028, 0.065, -0.16], [0.08, 0.026, 0.09, 0.1]].forEach(([R, r, y, tilt]) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(R, r, 10, 36), mat); t.rotation.set(Math.PI / 2, tilt * 0.4, 0); t.position.y = y; g.add(t);
  });
  const d = new THREE.Mesh(new THREE.SphereGeometry(0.093, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat); d.scale.set(1, 0.62, 1.05); d.position.y = 0.075; g.add(d);
  return g;
}

// opts: {look, color, logo (Texture), skin (index), glasses, seed}
export async function buildAvatar(opts) {
  const look = LOOKS[opts.look] || LOOKS.m1;
  const [hg, bg, an] = await Promise.all([glb(`avatars/${look.head}.glb`), glb(`avatars/${look.body}.glb`), glb(`anims-${look.g}.glb`)]);
  addBind(hg.scene); addBind(bg.scene);
  const obj = SkeletonUtils.clone(hg.scene);
  const joints = bg.scene.userData.joints;
  const skin = SKINS[opts.skin || 0];
  const bones = {};
  obj.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const same = look.head === look.body;
  const drop = [];
  const finish = (o) => { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; };
  obj.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const n = o.material.name;
    if (/_body$/.test(n)) {
      if (!same) { drop.push(o); return; }
      o.material = uniformMaterial(o.material, look, joints, opts.color, opts.logo, skin);
    } else {
      o.material = o.material.clone();
      if (/_head$/.test(n)) o.material.color.set(skin);
      if (/_opacity$/.test(n)) { o.material.transparent = true; o.material.alphaTest = 0.04; o.material.depthWrite = true; }
    }
    o.material.envMapIntensity = 0.55;
    finish(o);
  });
  drop.forEach((o) => o.parent.remove(o));
  if (!same) {
    // another avatar's body on this head: rebind its cloth to our bones by name
    bg.scene.traverse((o) => {
      if (!o.isSkinnedMesh || !/_body$/.test(o.material.name)) return;
      const sk = new THREE.Skeleton(o.skeleton.bones.map((b) => bones[b.name] || bones.Bip01_Head), o.skeleton.boneInverses.map((x) => x.clone()));
      const m = new THREE.SkinnedMesh(o.geometry, uniformMaterial(o.material, look, joints, opts.color, opts.logo, skin));
      m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      m.material.envMapIntensity = 0.55;
      m.bind(sk, o.bindMatrix);
      obj.add(m);
      finish(m);
    });
  }
  // small, stable differences between faces
  let s = (opts.seed || 1) * 7919 % 2147483647;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const sc = (n, x, y, z) => bones[n] && bones[n].scale.set(1 + x, 1 + y, 1 + z);
  for (let i = 0; i < 5; i++) rnd();
  sc("Bip01_MNose", rnd() * 0.16, rnd() * 0.16, rnd() * 0.16);
  sc("Bip01_MJaw", rnd() * 0.05, rnd() * 0.05, rnd() * 0.07);
  const ck = rnd() * 0.12; sc("Bip01_LCheek", ck, ck, ck); sc("Bip01_RCheek", ck, ck, ck);
  const height = 1 + rnd() * 0.035;
  obj.updateMatrixWorld(true);
  const rig = makeRig(obj, BONES);
  const head = bones.Bip01_Head, hp = head.getWorldPosition(new THREE.Vector3());
  const attach = (o, x, y, z) => { obj.add(o); o.position.set(hp.x + x, hp.y + y, hp.z + z); o.updateMatrixWorld(true); head.attach(o); o.traverse((k) => { k.castShadow = true; }); };
  if (look.badge && opts.logo) {
    // scarves hide the shirt print: a soft patch sewn on the scarf instead, bent to its shape
    const g = new THREE.PlaneGeometry(look.badge, look.badge, 6, 6), P = g.attributes.position, zAt = (x, y) => {
      let z = -1;
      hg.scene.traverse((o) => { if (!o.isSkinnedMesh) return; const b = o.geometry.attributes.bindPos.array; for (let i = 0; i < b.length; i += 3) if (Math.abs(b[i] - x) < 0.045 && Math.abs(b[i + 1] - y) < 0.045 && b[i + 2] > z) z = b[i + 2]; });
      return z;
    };
    const cx = 0.015, z0 = zAt(cx, look.print), rows = [-1, 0, 1].map((k) => zAt(cx, look.print + k * look.badge / 2)), sides = [-1, 1].map((k) => zAt(cx + k * look.badge / 2, look.print));
    for (let i = 0; i < P.count; i++) {
      const u = P.getX(i) / (look.badge / 2), v = P.getY(i) / (look.badge / 2);
      const dv = v < 0 ? (rows[0] - rows[1]) * v * v : (rows[2] - rows[1]) * v * v, du = (sides[u < 0 ? 0 : 1] - z0) * u * u;
      P.setZ(i, dv + Math.min(0, du));
    }
    g.computeVertexNormals();
    const c = document.createElement("canvas"); c.width = c.height = 256; const q = c.getContext("2d");
    q.fillStyle = "#fff"; q.beginPath(); q.roundRect(4, 4, 248, 248, 52); q.fill(); q.save(); q.beginPath(); q.roundRect(14, 14, 228, 228, 44); q.clip(); q.drawImage(opts.logo.userData.canvas, 14, 14, 228, 228); q.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.8, side: THREE.DoubleSide }));
    obj.add(m); m.position.set(cx, look.print, z0 + 0.008); m.updateMatrixWorld(true); bones.Bip01_Spine2.attach(m);
  }
  if (opts.glasses) attach(glasses(), 0, 0.092, look.g === "m" ? 0.108 : 0.1);
  if (look.imma) attach(imma(), 0, 0.135, -0.018);
  const mixer = new THREE.AnimationMixer(obj), actions = {};
  for (const c of an.animations) { const a = mixer.clipAction(c); a.play(); a.setEffectiveWeight(c.name === "idle" ? 1 : 0); a.time = Math.random() * c.duration; actions[c.name] = a; }
  obj.scale.setScalar(height);
  return { obj, rig, mixer, actions, bones, height: 1.74 * height, walkSpeed: (look.g === "m" ? 1.402 : 1.295) * height };
}

const texCache = {};
export function logoTexture(url) {
  return (texCache[url] ||= new Promise((ok) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      const c = document.createElement("canvas"); c.width = c.height = 256;
      const g = c.getContext("2d"), k = Math.min(256 / im.width, 256 / im.height), w = im.width * k, h = im.height * k;
      g.drawImage(im, (256 - w) / 2, (256 - h) / 2, w, h);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { canvas: c };
      ok(t);
    };
    im.onerror = () => ok(null);
    im.src = url;
  }));
}
// Agents without a logo file get a clean monogram in their colour.
export function monogram(letter, color) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, color); gr.addColorStop(1, "#13294B");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#fff"; g.font = "800 150px Alexandria, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(letter, 128, 138);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData = { canvas: c };
  return t;
}
