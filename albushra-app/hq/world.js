// The HQ building: a tidy grid of private offices, one per agent, each with its
// own lit logo wall, branded desk and lamp, plus a meeting room, a coffee corner
// and the manager's office. Everything static is merged per material, so the whole
// building is a handful of draw calls and stays smooth on a phone.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { floorTexture, wallTexture, radial, skyline } from "./textures.js";

export const CELL = { w: 5.6, d: 5.2, aisle: 2.4 }; // one office and the corridor in front of it
export const DESK = { z: 2.75, seatZ: 1.82, guestZ: 4.05, guestX: -0.95, seatY: -0.35 };
const WALL_H = 2.7, ROOM_H = 4.4;

const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; };
const col = (c) => new THREE.Color(c);
const mixc = (a, b, k) => col(a).lerp(col(b), k);

// Collects pieces and merges them into one mesh per material.
class Batch {
  constructor() { this.m = new Map(); this.o = new THREE.Matrix4(); }
  at(x, z, ry = 0) { this.o.makeRotationY(ry).setPosition(x, 0, z); return this; }
  add(geo, mat, x, y, z, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)).setPosition(x, y, z);
    g.applyMatrix4(m).applyMatrix4(this.o);
    if (mat.vertexColors) {
      const c = col(o.color || "#fff"), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    }
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
  }
  build(parent) {
    for (const [mat, gs] of this.m) {
      const me = new THREE.Mesh(mergeGeometries(gs), mat);
      const flat = mat.userData.flat;
      me.castShadow = !flat && !mat.transparent; me.receiveShadow = !flat;
      me.renderOrder = mat.userData.order || 0;
      parent.add(me);
    }
  }
}
const box = (w, h, d, r = 0.02) => (r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : new THREE.BoxGeometry(w, h, d));
const cyl = (a, b, h, s = 18) => new THREE.CylinderGeometry(a, b, h, s);

export function materials() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  const flat = (m, order = 1) => { m.userData.flat = true; m.userData.order = order; return m; };
  const glow = tex(radial("rgba(255,255,255,1)", "rgba(255,255,255,0)"));
  return {
    paint: S({ vertexColors: true, roughness: 0.62 }),                       // painted / fabric pieces, any colour
    gloss: S({ vertexColors: true, roughness: 0.22, metalness: 0.05 }),      // lacquer, screens, porcelain
    gold: S({ color: "#D9B25F", roughness: 0.24, metalness: 1 }),
    steel: S({ color: "#AEB4C2", roughness: 0.3, metalness: 1 }),
    wood: S({ map: tex(woodTexture()), roughness: 0.48 }),
    glass: flat(S({ color: "#CFE2FF", roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.17, depthWrite: false }), 3),
    led: S({ vertexColors: true, color: "#000", emissive: "#fff", emissiveIntensity: 1 }),
    pool: flat(new THREE.MeshBasicMaterial({ map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2 }), 2),
    contact: flat(new THREE.MeshBasicMaterial({ map: tex(radial("rgba(0,0,0,0.55)", "rgba(0,0,0,0)")), transparent: true, depthWrite: false }), 1),
    leaf: S({ color: "#3C7A48", roughness: 0.7, flatShading: true }),
  };
}
function woodTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d");
  g.fillStyle = "#8A5E3C"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {
    const y = Math.random() * 512; g.strokeStyle = `rgba(${Math.random() < 0.5 ? "52,30,16" : "190,140,96"},${0.05 + Math.random() * 0.12})`; g.lineWidth = 0.5 + Math.random() * 2;
    g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 64) g.lineTo(x, y + Math.sin(x / 90 + i) * 4); g.stroke();
  }
  return c;
}
// LED needs its own colour per piece: emissive = vertex colour
function ledFix(m) { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= vColor.rgb;"); }; }

const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
// Logo wall: dark brand panel, warm downlights, the logo in a lit badge and the name.
function wallCanvas(color, logo, name) {
  const W = 1024, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, `#${mixc(color, "#0E1A30", 0.62).getHexString()}`); base.addColorStop(1, `#${mixc(color, "#0B1424", 0.82).getHexString()}`);
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  g.fillStyle = "rgba(0,0,0,0.16)"; for (let x = 0; x < W; x += 32) g.fillRect(x, 0, 3, H); // slats
  g.fillStyle = "rgba(255,255,255,0.05)"; for (let x = 3; x < W; x += 32) g.fillRect(x, 0, 2, H);
  g.globalCompositeOperation = "screen"; g.filter = "blur(16px)";
  [170, 512, 854].forEach((x) => { // wall washers
    const r = g.createRadialGradient(x, -30, 10, x, 40, 400); r.addColorStop(0, "rgba(255,226,170,0.85)"); r.addColorStop(0.35, "rgba(255,206,140,0.28)"); r.addColorStop(1, "rgba(255,190,110,0)");
    g.fillStyle = r; g.beginPath(); g.moveTo(x - 30, 0); g.lineTo(x + 30, 0); g.lineTo(x + 190, H); g.lineTo(x - 190, H); g.fill();
  });
  g.filter = "none";
  // logo and name side by side, above the employee's head
  g.font = "800 92px Alexandria, system-ui, sans-serif"; g.direction = "rtl";
  const [a, b2] = name.split(" — "), s = 214, cy = 168;
  let f = 92; while (g.measureText(a).width > 560 && f > 30) { f -= 4; g.font = `800 ${f}px Alexandria, system-ui, sans-serif`; }
  const tw = Math.max(g.measureText(a).width, 60), total = s + 34 + tw, rx = 512 + total / 2; // logo on the right (RTL)
  const x = rx - s, y = cy - s / 2;
  const halo = g.createRadialGradient(x + s / 2, cy, 60, x + s / 2, cy, 260); halo.addColorStop(0, color); halo.addColorStop(1, "rgba(0,0,0,0)");
  g.globalAlpha = 0.75; g.fillStyle = halo; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.shadowColor = "rgba(255,255,255,0.6)"; g.shadowBlur = 36; g.fillStyle = "#fff"; round(g, x - 7, y - 7, s + 14, s + 14, 52); g.fill(); g.shadowBlur = 0;
  if (logo) { g.save(); round(g, x, y, s, s, 46); g.clip(); g.drawImage(logo, x, y, s, s); g.restore(); }
  g.fillStyle = "#fff"; g.textAlign = "right"; g.textBaseline = "middle"; g.shadowColor = "rgba(0,0,0,0.55)"; g.shadowBlur = 12;
  g.fillText(a, x - 34, cy + (b2 ? -22 : 6));
  if (b2) { g.font = `600 ${Math.round(f * 0.55)}px Alexandria, system-ui, sans-serif`; g.fillStyle = "#FFE7B8"; g.fillText(b2, x - 34, cy + f * 0.62); }
  return c;
}
function deskCanvas(color, logo) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 288; const g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, 288); gr.addColorStop(0, `#${mixc(color, "#fff", 0.12).getHexString()}`); gr.addColorStop(1, `#${mixc(color, "#101B33", 0.35).getHexString()}`);
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 288);
  g.fillStyle = "rgba(255,240,205,0.35)"; g.fillRect(0, 0, 1024, 10);
  g.shadowColor = "rgba(0,0,0,0.4)"; g.shadowBlur = 18; g.fillStyle = "#fff"; round(g, 512 - 104, 40, 208, 208, 46); g.fill(); g.shadowBlur = 0;
  if (logo) { g.save(); round(g, 512 - 98, 46, 196, 196, 42); g.clip(); g.drawImage(logo, 512 - 98, 46, 196, 196); g.restore(); }
  return c;
}

let chairGeo = null;
export function chairMesh(M, color) {
  // executive chair: one merged mesh so it can swivel and slide
  if (!chairGeo) chairGeo = {};
  if (!chairGeo[color]) {
    const b = new Batch(), h = new THREE.Group(), dark = "#1B2233";
    b.add(box(0.54, 0.09, 0.52, 0.04), M.paint, 0, 0.46, 0.02, { color });
    b.add(box(0.5, 0.62, 0.08, 0.035), M.paint, 0, 0.86, -0.26, { color, rx: -0.12 });
    b.add(box(0.3, 0.13, 0.07, 0.03), M.paint, 0, 1.24, -0.315, { color, rx: -0.12 });
    [-0.3, 0.3].forEach((x) => { b.add(box(0.05, 0.03, 0.28, 0.012), M.paint, x, 0.66, 0.0, { color: dark }); b.add(box(0.03, 0.19, 0.04, 0.01), M.paint, x, 0.56, -0.04, { color: dark }); });
    b.add(cyl(0.028, 0.028, 0.3), M.paint, 0, 0.27, 0, { color: "#8A90A0" });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.add(box(0.29, 0.03, 0.045, 0.012), M.paint, Math.cos(a) * 0.15, 0.1, Math.sin(a) * 0.15, { color: "#3A4152", ry: -a }); b.add(cyl(0.032, 0.032, 0.03, 10), M.paint, Math.cos(a) * 0.28, 0.035, Math.sin(a) * 0.28, { color: "#111", rx: Math.PI / 2 }); }
    b.build(h); chairGeo[color] = h.children[0].geometry;
  }
  const m = new THREE.Mesh(chairGeo[color], M.paint); m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); return g;
}

function plant(b, M, x, z, k = 1) {
  b.add(cyl(0.2 * k, 0.15 * k, 0.4 * k), M.gloss, x, 0.2 * k, z, { color: "#F4F1EA" });
  b.add(new THREE.TorusGeometry(0.2 * k, 0.014, 6, 24), M.gold, x, 0.4 * k, z, { rx: Math.PI / 2 });
  for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.05 + (i % 4) * 0.045; b.add(new THREE.ConeGeometry(0.055 * k, (0.62 + (i % 3) * 0.16) * k, 5), M.leaf, x + Math.cos(a) * r * k, (0.72 + (i % 3) * 0.07) * k, z + Math.sin(a) * r * k, { rx: Math.sin(a) * 0.42, rz: -Math.cos(a) * 0.42 }); }
  b.add(new THREE.PlaneGeometry(0.9 * k, 0.9 * k), M.contact, x, 0.016, z, { rx: -Math.PI / 2 });
}
function lampBar(b, M, z, w = 1.9, y = 2.86) {
  b.add(box(w, 0.05, 0.11, 0.02), M.paint, 0, y, z, { color: "#151B2A" });
  b.add(box(w - 0.06, 0.012, 0.085, 0), M.led, 0, y - 0.03, z, { color: "#FFE9C4" });
  [-w / 2 + 0.15, w / 2 - 0.15].forEach((x) => b.add(cyl(0.005, 0.005, 0.8, 4), M.steel, x, y + 0.42, z));
}
const POOL = "#FFD9A0";
const flatPlane = (b, m, w, d, x, y, z, color) => b.add(new THREE.PlaneGeometry(w, d), m, x, y, z, { rx: -Math.PI / 2, color });

// cells: [{dep, name, logo(canvas)}] for agents, {hire:true}. cols: offices per row.
export function buildWorld(scene, agents, cols, words) {
  const M = materials(); ledFix(M.led);
  const root = new THREE.Group(); scene.add(root);
  const grid = [];
  agents.forEach((a) => grid.push({ type: "agent", a }));
  grid.push({ type: "hire" });
  const rowsA = Math.ceil(grid.length / cols);
  while (grid.length < rowsA * cols) grid.push({ type: "lounge" });
  // common rooms start a new row: the meeting room takes two cells
  if (cols >= 4) { grid.push({ type: "meeting" }, null, { type: "coffee" }, { type: "manager" }); while (grid.length % cols) grid.push({ type: "lounge" }); } else grid.push({ type: "meeting" }, null, { type: "coffee" }, { type: "manager" }, { type: "lounge" }, { type: "lounge" });
  const rows = Math.ceil(grid.length / cols);
  const W = cols * CELL.w + 1.6, D = rows * (CELL.d + CELL.aisle) + 0.8, X0 = -W / 2, Z0 = -D / 2;
  const b = new Batch(), out = { M, root, W, D, X0, Z0, rows, cols, offices: {}, spots: [], rects: [], circles: [], windows: [], M_led: M.led };
  const cellPos = (i) => ({ x: X0 + 0.8 + CELL.w * ((i % cols) + 0.5), z: Z0 + 0.4 + Math.floor(i / cols) * (CELL.d + CELL.aisle) });

  // floor and outer shell
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, D), new THREE.MeshStandardMaterial({ map: tex(floorTexture(), [W / 4, D / 4]), roughness: 0.2, metalness: 0.02 }));
  floor.position.y = -0.15; floor.receiveShadow = true; root.add(floor);
  b.at(0, 0);
  b.add(box(W + 0.3, 0.5, D + 0.3, 0.05), M.paint, 0, -0.56, 0, { color: "#13294B" });
  b.add(box(W + 0.34, 0.05, D + 0.34, 0.01), M.gold, 0, -0.32, 0);
  const wallM = new THREE.MeshStandardMaterial({ map: tex(wallTexture("#EDE8DF"), [6, 1]), roughness: 0.9 });
  const wall = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, ROOM_H, d), wallM); m.position.set(x, ROOM_H / 2, z); m.receiveShadow = true; root.add(m); };
  wall(W + 0.3, 0.3, 0, Z0 - 0.15); wall(0.3, D, X0 - 0.15, 0);
  b.add(box(W, 0.3, 0.05, 0.01), M.paint, 0, 0.15, Z0 + 0.03, { color: "#13294B" }); b.add(box(0.05, 0.3, D, 0.01), M.paint, X0 + 0.03, 0.15, 0, { color: "#13294B" });
  b.add(box(W + 0.4, 0.16, 0.44, 0.02), M.paint, 0, ROOM_H, Z0 - 0.1, { color: "#13294B" }); b.add(box(0.44, 0.16, D + 0.4, 0.02), M.paint, X0 - 0.1, ROOM_H, 0, { color: "#13294B" });
  b.add(box(W + 0.4, 0.03, 0.02, 0), M.led, 0, ROOM_H - 0.11, Z0 + 0.1, { color: "#FFDDA0" }); b.add(box(0.02, 0.03, D, 0), M.led, X0 + 0.1, ROOM_H - 0.11, 0, { color: "#FFDDA0" });
  // windows on the left wall
  out.sky = { day: tex(skyline(false)), night: tex(skyline(true)) };
  out.skyMat = new THREE.MeshBasicMaterial({ map: out.sky.day, toneMapped: false });
  for (let r = 0; r < rows; r++) {
    const z = Z0 + 0.4 + r * (CELL.d + CELL.aisle) + CELL.d * 0.5;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.3), out.skyMat); p.position.set(X0 + 0.02, 2.55, z); p.rotation.y = Math.PI / 2; root.add(p);
    [[3.36, 0.07, 1.42], [3.36, 0.07, 3.72]].forEach(([w, h, y]) => b.add(box(0.09, h, w, 0.01), M.gold, X0 + 0.05, y, z));
    [-1.65, 0, 1.65].forEach((k) => b.add(box(0.07, 2.3, 0.05, 0.01), M.gold, X0 + 0.05, 2.55, z + k));
  }

  const panel = (x, z, canvas, ow = 5.2) => { // free-standing logo wall
    const t = tex(canvas);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ow, WALL_H - 0.1), new THREE.MeshStandardMaterial({ map: t, emissive: "#fff", emissiveMap: t, emissiveIntensity: 0.3, roughness: 0.55 }));
    m.position.set(x, WALL_H / 2, z + 0.085); m.receiveShadow = true; root.add(m); return m;
  };
  const shell = (cw, brand, i) => { // back wall, low glass sides
    b.add(box(cw - 0.3, WALL_H, 0.14, 0.02), M.paint, 0, WALL_H / 2, 0, { color: "#13294B" });
    b.add(box(cw - 0.26, 0.05, 0.2, 0.01), M.gold, 0, WALL_H, 0);
    b.add(box(cw - 0.5, 0.02, 0.03, 0), M.led, 0, WALL_H - 0.06, 0.1, { color: "#FFE2B0" });
    [-1, 1].forEach((s) => {
      const x = s * (cw / 2 - 0.12);
      b.add(new THREE.BoxGeometry(0.03, 1.15, 3.1), M.glass, x, 0.72, 1.65);
      b.add(box(0.06, 0.05, 3.2, 0.01), M.gold, x, 1.32, 1.65); b.add(box(0.07, 0.14, 3.2, 0.01), M.paint, x, 0.07, 1.65, { color: "#13294B" });
      b.add(box(0.07, 1.34, 0.07, 0.01), M.gold, x, 0.67, 3.24);
    });
  };
  const block = (p, x0, z0, x1, z1) => out.rects.push([p.x + x0, p.z + z0, p.x + x1, p.z + z1]);

  grid.forEach((cell, i) => {
    if (!cell) return;
    const p = cellPos(i);
    b.at(p.x, p.z);
    if (cell.type === "agent" || cell.type === "hire") {
      const a = cell.a, brand = a ? a.dep.color : "#5A6480", deep = `#${mixc(brand, "#101E38", 0.72).getHexString()}`, rug = `#${mixc(brand, "#16223C", 0.86).getHexString()}`;
      shell(CELL.w, brand, i);
      block(p, -CELL.w / 2 + 0.1, -0.1, CELL.w / 2 - 0.1, 0.55); block(p, -CELL.w / 2, 0, -CELL.w / 2 + 0.2, 3.3); block(p, CELL.w / 2 - 0.2, 0, CELL.w / 2, 3.3);
      // carpet with a brand border
      b.add(box(4.7, 0.016, 4.3, 0), M.paint, 0, 0.006, 2.55, { color: `#${mixc(brand, "#C9A24B", 0.35).getHexString()}` });
      b.add(box(4.54, 0.02, 4.14, 0), M.paint, 0, 0.008, 2.55, { color: rug });
      // credenza under the logo, books and a trophy
      b.add(box(4.3, 0.6, 0.4, 0.03), M.wood, 0, 0.36, 0.3); b.add(box(4.34, 0.035, 0.44, 0.012), M.gloss, 0, 0.68, 0.3, { color: "#F7F4EC" });
      b.add(box(4.2, 0.02, 0.02, 0), M.led, 0, 0.055, 0.47, { color: brand });
      for (let k = 0; k < 9; k++) b.add(box(0.05, 0.24 + (k * 37 % 5) * 0.018, 0.17, 0.006), M.paint, -1.95 + k * 0.062, 0.82, 0.26, { color: [brand, "#F3F0EA", "#C9A24B", "#1E3D6E", deep][k % 5] });
      b.add(cyl(0.05, 0.075, 0.05), M.paint, 1.55, 0.72, 0.28, { color: "#15161C" }); b.add(cyl(0.02, 0.035, 0.12), M.gold, 1.55, 0.8, 0.28); b.add(new THREE.SphereGeometry(0.065, 16, 12), M.gold, 1.55, 0.92, 0.28);
      plant(b, M, 2.25, 0.95, 1.15); plant(b, M, 2.25, 4.3, 0.8);
      // desk: walnut top, branded front, light strip under the edge
      const dz = DESK.z;
      flatPlane(b, M.contact, 3.3, 2.1, 0, 0.024, dz, null);
      b.add(box(2.3, 0.055, 0.95, 0.02), M.wood, 0, 0.735, dz); b.add(box(2.32, 0.012, 0.97, 0.004), M.gold, 0, 0.702, dz);
      b.add(box(2.2, 0.66, 0.05, 0.015), M.gloss, 0, 0.36, dz + 0.4, { color: deep });
      [-1.08, 1.08].forEach((x) => b.add(box(0.05, 0.68, 0.84, 0.015), M.gloss, x, 0.35, dz, { color: deep }));
      b.add(box(0.44, 0.5, 0.6, 0.02), M.gloss, 0.8, 0.42, dz - 0.06, { color: "#F4F1EA" });
      b.add(box(2.16, 0.014, 0.014, 0), M.led, 0, 0.69, dz + 0.44, { color: "#FFE0A8" }); b.add(box(2.16, 0.014, 0.014, 0), M.led, 0, 0.025, dz + 0.43, { color: brand });
      if (a) {
        // monitor turned aside so the face stays visible
        const mx = 0.72, mz = dz - 0.02, ry = -0.75;
        b.add(cyl(0.11, 0.12, 0.015), M.steel, mx, 0.77, mz); b.add(box(0.04, 0.3, 0.03, 0.01), M.steel, mx, 0.92, mz);
        b.add(box(0.7, 0.42, 0.028, 0.012), M.gloss, mx, 1.12, mz, { ry, color: "#0F1118" });
        b.add(box(0.44, 0.018, 0.15, 0.006), M.gloss, 0, 0.772, dz - 0.3, { color: "#E9EBF2" }); b.add(box(0.42, 0.006, 0.13, 0), M.paint, 0, 0.782, dz - 0.3, { color: "#BFC5D6" });
        b.add(box(0.06, 0.025, 0.1, 0.012), M.gloss, -0.36, 0.774, dz - 0.29, { color: "#22283A" });
        b.add(cyl(0.04, 0.034, 0.095), M.gloss, -0.62, 0.81, dz - 0.12, { color: brand }); b.add(new THREE.TorusGeometry(0.026, 0.006, 6, 14), M.gloss, -0.665, 0.81, dz - 0.12, { color: brand });
        b.add(box(0.21, 0.02, 0.297, 0.004), M.paint, -0.84, 0.774, dz - 0.05, { color: "#FFFFFF", ry: 0.2 }); b.add(box(0.21, 0.02, 0.297, 0.004), M.paint, -0.86, 0.79, dz - 0.03, { color: "#F1E7CF", ry: 0.32 });
        // lamp
        b.add(cyl(0.06, 0.07, 0.02), M.gold, -1.0, 0.775, dz + 0.24); b.add(cyl(0.007, 0.007, 0.36, 6), M.gold, -1.0, 0.95, dz + 0.24); b.add(cyl(0.05, 0.11, 0.13, 20), M.led, -1.0, 1.15, dz + 0.24, { color: "#FFE3B0" });
        const front = new THREE.Mesh(new THREE.PlaneGeometry(2.18, 0.61), new THREE.MeshStandardMaterial({ map: tex(deskCanvas(brand, a.logo)), roughness: 0.35, emissive: "#fff", emissiveIntensity: 0.16 }));
        front.material.emissiveMap = front.material.map; front.position.set(p.x, 0.37, p.z + dz + 0.429); root.add(front);
        const scr = new THREE.MeshStandardMaterial({ color: "#000", emissive: brand, emissiveIntensity: 1 });
        const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.38), scr); sm.position.set(p.x + mx - Math.sin(ry) * -0.016, 1.12, p.z + mz - Math.cos(ry) * 0.016); sm.rotation.y = ry + Math.PI; root.add(sm);
        const wallMesh = panel(p.x, p.z, wallCanvas(brand, a.logo, a.name));
        out.offices[a.dep.id] = { x: p.x, z: p.z, screen: scr, wall: wallMesh, front };
      } else {
        const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); g.fillStyle = "#F4F6FC"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#5A6480"; g.fillRect(112, 56, 32, 144); g.fillRect(56, 112, 144, 32);
        panel(p.x, p.z, wallCanvas("#5A6480", c, words.hire)); out.hire = { x: p.x, z: p.z };
      }
      block(p, -1.16, dz - 0.48, 1.16, dz + 0.48); block(p, -0.32, DESK.seatZ - 0.3, 0.32, DESK.seatZ + 0.3);
      if (a) block(p, DESK.guestX - 0.3, DESK.guestZ - 0.28, DESK.guestX + 0.3, DESK.guestZ + 0.28);
      out.circles.push([p.x + 2.25, p.z + 0.95, 0.25], [p.x + 2.25, p.z + 4.3, 0.18]);
      lampBar(b, M, dz);
      flatPlane(b, M.pool, 5.2, 4.8, 0, 0.03, dz, POOL); flatPlane(b, M.pool, 2.6, 1.5, 0, 0.767, dz, POOL);
      out.windows.push([p.x, p.z]);
    } else if (cell.type === "meeting") {
      const cw = CELL.w * 2, cx = p.x + CELL.w / 2; b.at(cx, p.z);
      shell(cw, "#7B2FF0", i);
      const q = { x: cx, z: p.z };
      block(q, -cw / 2 + 0.1, -0.1, cw / 2 - 0.1, 0.2); block(q, -cw / 2, 0, -cw / 2 + 0.2, 3.3); block(q, cw / 2 - 0.2, 0, cw / 2, 3.3);
      b.add(box(9.6, 0.02, 4.4, 0), M.paint, 0, 0.008, 2.6, { color: "#23204A" }); b.add(box(9.8, 0.014, 4.6, 0), M.paint, 0, 0.006, 2.6, { color: "#C9A24B" });
      const top = new THREE.Shape(); const rx = 3.1, rz = 0.78; top.absellipse(0, 0, rx, rz, 0, Math.PI * 2);
      b.add(new THREE.ExtrudeGeometry(top, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, curveSegments: 40 }), M.wood, 0, 0.76, 2.7, { rx: Math.PI / 2 });
      [-1.6, 1.6].forEach((x) => { b.add(cyl(0.14, 0.42, 0.68), M.gloss, x, 0.35, 2.7, { color: "#13294B" }); }); b.add(box(2.6, 0.012, 0.18, 0), M.led, 0, 0.782, 2.7, { color: "#CDB6FF" });
      flatPlane(b, M.contact, 8, 3, 0, 0.024, 2.7, null);
      out.meeting = { x: cx, z: p.z, seats: [] };
      const N = 14;
      for (let k = 0; k < N; k++) { // chairs around the oval; both long sides and the ends
        const t = (k + 0.5) / N * Math.PI * 2, x = Math.cos(t) * (rx + 0.42), z = 2.7 + Math.sin(t) * (rz + 0.52), yaw = Math.atan2(-Math.cos(t) * 0.55, -Math.sin(t));
        out.meeting.seats.push({ x: cx + x, z: p.z + z, yaw });
        out.circles.push([cx + x, p.z + z, 0.12]);
      }
      out.rects.push([cx - rx * 0.86, p.z + 2.7 - rz * 0.8, cx + rx * 0.86, p.z + 2.7 + rz * 0.8]);
      const c = document.createElement("canvas"); c.width = 1536; c.height = 400; out.board = { canvas: c, tex: tex(c) };
      const s = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 2.24), new THREE.MeshBasicMaterial({ map: out.board.tex, toneMapped: false })); s.position.set(cx, 1.42, p.z + 0.1); s.userData.place = "meeting"; root.add(s); out.boardMesh = s;
      lampBar(b, M, 2.7, 4.6, 2.9); flatPlane(b, M.pool, 10, 5, 0, 0.03, 2.7, "#D9C8FF"); flatPlane(b, M.pool, 7, 2, 0, 0.792, 2.7, POOL);
    } else if (cell.type === "coffee") {
      shell(CELL.w, "#A8832F", i); block(p, -CELL.w / 2 + 0.1, -0.1, CELL.w / 2 - 0.1, 0.8);
      const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); g.fillStyle = "#FBF6EA"; g.fillRect(0, 0, 256, 256); g.strokeStyle = "#7A5523"; g.lineWidth = 15; g.lineCap = "round"; g.strokeRect(66, 110, 98, 80); g.beginPath(); g.arc(172, 146, 24, -1.4, 1.4); g.stroke(); [90, 115, 140].forEach((x) => { g.beginPath(); g.moveTo(x, 88); g.quadraticCurveTo(x + 14, 72, x, 54); g.stroke(); });
      panel(p.x, p.z, wallCanvas("#A8832F", c, words.coffee));
      b.add(box(4.6, 0.92, 0.62, 0.03), M.wood, 0, 0.46, 0.5); b.add(box(4.7, 0.05, 0.7, 0.015), M.gloss, 0, 0.94, 0.5, { color: "#F7F4EC" }); b.add(box(4.5, 0.014, 0.014, 0), M.led, 0, 0.9, 0.86, { color: "#FFE0A8" });
      b.add(box(0.5, 0.44, 0.4, 0.03), M.gloss, -1.2, 1.18, 0.45, { color: "#1A1B22" }); b.add(box(0.34, 0.05, 0.2, 0.01), M.steel, -1.2, 1.16, 0.7); b.add(cyl(0.05, 0.05, 0.02), M.led, -1.02, 1.3, 0.655, { color: "#7CF2A6", rx: Math.PI / 2 });
      for (let k = 0; k < 6; k++) b.add(cyl(0.042, 0.034, 0.09), M.gloss, -0.5 + (k % 3) * 0.12, 1.01, 0.4 + Math.floor(k / 3) * 0.13, { color: k % 2 ? "#FFFFFF" : "#C9A24B" });
      b.add(cyl(0.14, 0.14, 0.42, 22), M.glass, 0.6, 1.2, 0.45); b.add(cyl(0.16, 0.18, 0.07), M.steel, 0.6, 0.99, 0.45);
      b.add(cyl(0.2, 0.13, 0.1, 22), M.gloss, 1.4, 1.02, 0.45, { color: "#13294B" }); [[1.34, "#E2502E"], [1.46, "#F2B632"], [1.4, "#7BB441"]].forEach(([x, c2], k) => b.add(new THREE.SphereGeometry(0.055, 12, 10), M.gloss, x, 1.09 + (k === 2 ? 0.05 : 0), 0.45, { color: c2 }));
      [[-1.3, 3.3], [1.2, 3.5]].forEach(([x, z]) => { b.add(cyl(0.42, 0.42, 0.035, 30), M.gloss, x, 1.04, z, { color: "#F7F4EC" }); b.add(cyl(0.03, 0.03, 1), M.gold, x, 0.52, z); b.add(cyl(0.26, 0.28, 0.025), M.gold, x, 0.015, z); out.circles.push([p.x + x, p.z + z, 0.36]); });
      plant(b, M, 2.3, 1.6, 1.3); out.circles.push([p.x + 2.3, p.z + 1.6, 0.28]);
      out.spots.push({ id: "c1", x: p.x - 1.2, z: p.z + 1.35, face: Math.PI, acts: ["drink", "idle"] }, { id: "c2", x: p.x + 0.3, z: p.z + 1.4, face: Math.PI, acts: ["drink", "phone"] }, { id: "c3", x: p.x - 0.6, z: p.z + 3.4, face: -Math.PI / 2, acts: ["talk", "drink"] }, { id: "c4", x: p.x - 2.05, z: p.z + 3.35, face: Math.PI / 2, acts: ["talk", "idle"] }, { id: "c5", x: p.x + 1.95, z: p.z + 3.5, face: -Math.PI / 2, acts: ["phone", "drink"] });
      lampBar(b, M, 2.2, 2.2); flatPlane(b, M.pool, 5.4, 5, 0, 0.02, 2.4, POOL);
      out.coffee = { x: p.x, z: p.z };
    } else if (cell.type === "manager") {
      shell(CELL.w, "#C9A24B", i); block(p, -CELL.w / 2 + 0.1, -0.1, CELL.w / 2 - 0.1, 0.55); block(p, -CELL.w / 2, 0, -CELL.w / 2 + 0.2, 3.3); block(p, CELL.w / 2 - 0.2, 0, CELL.w / 2, 3.3);
      out.manager = { x: p.x, z: p.z, panel: (canvas) => panel(p.x, p.z, wallCanvas("#C9A24B", canvas, words.manager)) };
      b.add(box(4.8, 0.02, 4.4, 0), M.paint, 0, 0.008, 2.6, { color: "#13294B" }); b.add(box(4.95, 0.014, 4.55, 0), M.paint, 0, 0.006, 2.6, { color: "#C9A24B" });
      b.add(box(4.3, 0.6, 0.4, 0.03), M.wood, 0, 0.36, 0.3); b.add(box(4.34, 0.035, 0.44, 0.012), M.gloss, 0, 0.68, 0.3, { color: "#F7F4EC" });
      b.add(box(2.7, 0.07, 1.1, 0.02), M.gloss, 0, 0.75, 2.6, { color: "#F7F4EC" }); b.add(box(2.74, 0.02, 1.14, 0.006), M.gold, 0, 0.705, 2.6); b.add(box(2.5, 0.66, 0.06, 0.02), M.wood, 0, 0.36, 3.05); [-1.2, 1.2].forEach((x) => b.add(box(0.07, 0.68, 0.95, 0.02), M.wood, x, 0.35, 2.6));
      b.add(box(0.62, 0.38, 0.026, 0.01), M.gloss, 0.75, 1.02, 2.6, { ry: -0.7, color: "#0F1118" }); b.add(cyl(0.1, 0.11, 0.014), M.steel, 0.75, 0.79, 2.6); b.add(box(0.03, 0.2, 0.03, 0), M.steel, 0.75, 0.86, 2.6);
      const ch = chairMesh(M, "#1B2233"); ch.position.set(p.x, 0, p.z + 1.7); root.add(ch);
      flatPlane(b, M.contact, 3.6, 2.2, 0, 0.024, 2.6, null); plant(b, M, 2.25, 0.95, 1.3); plant(b, M, -2.25, 0.95, 1.3);
      block(p, -1.35, 2.05, 1.35, 3.15); block(p, -0.3, 1.4, 0.3, 2);
      lampBar(b, M, 2.6); flatPlane(b, M.pool, 5.2, 4.8, 0, 0.03, 2.6, POOL);
    } else { // lounge: sofa, low table, greenery
      b.add(box(4.2, 0.016, 3, 0), M.paint, 0, 0.007, 2.3, { color: "#C9A24B" }); b.add(box(4.06, 0.02, 2.86, 0), M.paint, 0, 0.009, 2.3, { color: "#223A63" });
      b.add(box(2.5, 0.26, 0.85, 0.08), M.paint, 0, 0.3, 1.3, { color: "#EFE6D2" }); b.add(box(2.5, 0.5, 0.22, 0.08), M.paint, 0, 0.6, 0.98, { color: "#E6DBC4" }); [-1.2, 1.2].forEach((x) => b.add(box(0.2, 0.42, 0.85, 0.07), M.paint, x, 0.42, 1.3, { color: "#E6DBC4" }));
      [-0.7, 0.1, 0.8].forEach((x, k) => b.add(box(0.36, 0.34, 0.12, 0.05), M.paint, x, 0.58, 1.18, { rx: -0.25, color: ["#C9A24B", "#13294B", "#C9A24B"][k] }));
      b.add(cyl(0.5, 0.5, 0.04, 34), M.gloss, 0, 0.38, 2.5, { color: "#F7F4EC" }); b.add(cyl(0.05, 0.3, 0.36), M.gold, 0, 0.19, 2.5);
      plant(b, M, -2.1, 0.9, 1.5); plant(b, M, 2.1, 0.9, 1.5); block(p, -1.4, 0.8, 1.4, 1.75); out.circles.push([p.x, p.z + 2.5, 0.42], [p.x - 2.1, p.z + 0.9, 0.3], [p.x + 2.1, p.z + 0.9, 0.3]);
      flatPlane(b, M.contact, 3.6, 1.9, 0, 0.024, 1.35, null); flatPlane(b, M.pool, 5, 4.4, 0, 0.03, 2.2, POOL);
      out.spots.push({ id: "l" + i, x: p.x + 1.1, z: p.z + 2.7, face: -Math.PI / 2, acts: ["phone", "crossed"] });
    }
  });
  for (let r = 0; r < rows; r++) out.spots.push({ id: "w" + r, x: X0 + 0.75, z: Z0 + 0.4 + r * (CELL.d + CELL.aisle) + CELL.d + 0.9, face: -Math.PI / 2, acts: ["behind", "phone"] });
  b.at(0, 0); b.build(root);
  return out;
}
