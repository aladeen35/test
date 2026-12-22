// People of the 3D HQ: procedural rig, pose blending, a random daily routine for
// every employee (typing bursts, mouse, reading, thinking, phone, stretching,
// leaning back, swivelling, looking at colleagues), walking trips with a grid
// path finder (coffee, bookshelf, window, a colleague's desk), and the owner's
// own walkable avatar. Built on the procedural gait of the Ameer Gift museum
// (src/museum/avatars.js): speed-matched cadence so feet don't slide.
import * as THREE from "three";

const TAU = Math.PI * 2;
const JOINTS = ["Abdomen", "Torso", "Chest", "Neck", "Head", "UpperLegL", "UpperLegR", "LowerLegL", "LowerLegR", "FootL", "FootR"];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = THREE.MathUtils.clamp;
const ease = (k) => k * k * (3 - 2 * k);

/* ---------- rig ---------- */
// `names` maps our joint names to the skeleton's own (Rocketbox: Bip01_...).
// weight.legs / .body / .arms: how much of the procedural pose covers the
// motion-captured clip underneath (1 = all of it).
export function makeRig(obj, names = null) {
  obj.updateMatrixWorld(true);
  const inv = obj.getWorldQuaternion(new THREE.Quaternion()).invert();
  const B = {};
  if (names) { for (const k in names) { const b = obj.getObjectByName(names[k]); if (b) B[k] = b; } }
  else obj.traverse((o) => { if (o.isBone) B[o.name.replace(/[.:]/g, "")] = o; });
  const rest = {}, pm = {}, pmi = {}, weight = { legs: 1, body: 1, arms: 1 };
  const part = (k) => (/Leg|Foot/.test(k) ? "legs" : /Arm|Hand/.test(k) ? "arms" : "body");
  const at = (k) => B[k].getWorldPosition(new THREE.Vector3()).applyQuaternion(inv);
  const dir = (a, b, d) => (B[a] && B[b] ? at(b).sub(at(a)).normalize() : d);
  // direction of the upper arm and forearm in the rest pose
  const restU = { L: dir("UpperArmL", "LowerArmL", new THREE.Vector3(1, 0, 0)), R: dir("UpperArmR", "LowerArmR", new THREE.Vector3(-1, 0, 0)) };
  const restF = { L: dir("LowerArmL", "HandL", new THREE.Vector3(1, 0, 0)), R: dir("LowerArmR", "HandR", new THREE.Vector3(-1, 0, 0)) };
  const tq = new THREE.Quaternion();
  const put = (k, b) => { const w = weight[part(k)]; if (w >= 0.999) b.quaternion.copy(tq); else if (w > 0.001) b.quaternion.slerp(tq, w); };
  for (const k in B) {
    const b = B[k];
    rest[k] = b.quaternion.clone();
    const m = inv.clone().multiply(b.parent.getWorldQuaternion(new THREE.Quaternion()));
    pm[k] = m;
    pmi[k] = m.clone().invert();
  }
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  // rotation in model space (x: pitch forward/back, y: twist, z: roll)
  function set(k, rx = 0, ry = 0, rz = 0) {
    const b = B[k];
    if (!b) return;
    qa.setFromAxisAngle(Z, rz);
    qb.setFromAxisAngle(X, rx).multiply(qa);
    if (ry) { qa.setFromAxisAngle(Y, ry); qb.premultiply(qa); }
    tq.copy(pmi[k]).multiply(qb).multiply(pm[k]).multiply(rest[k]); put(k, b);
  }
  // rotation given as a model-space quaternion (relative to the parent's rest frame)
  function setQ(k, q) {
    const b = B[k];
    if (b) { tq.copy(pmi[k]).multiply(q).multiply(pm[k]).multiply(rest[k]); put(k, b); }
  }
  return { B, set, setQ, weight, restU, restF };
}

// Arms are posed by direction (chest frame: x = the person's left, y = up,
// z = forward), given as [out, up, forward] and mirrored for the left arm.
const ARM_DEF = { u: [0.12, -1, 0], f: [0.1, -1, 0.12] };
class Pose {
  constructor() {
    this.v = {};
    for (const j of JOINTS) this.v[j] = [0, 0, 0];
    this.a = { L: [0, 0, 0, 0, 0, 0], R: [0, 0, 0, 0, 0, 0] };
    this.arm("L", ARM_DEF.u, ARM_DEF.f); this.arm("R", ARM_DEF.u, ARM_DEF.f);
  }
  arm(side, u, f) {
    const a = this.a[side], m = side === "L" ? 1 : -1;
    a[0] = u[0] * m; a[1] = u[1]; a[2] = u[2]; a[3] = f[0] * m; a[4] = f[1]; a[5] = f[2];
  }
  arms(u, f) { this.arm("L", u, f); this.arm("R", u, f); }
  s(j, x = 0, y = 0, z = 0) { const a = this.v[j]; a[0] = x; a[1] = y; a[2] = z; }
  add(j, x = 0, y = 0, z = 0) { const a = this.v[j]; a[0] += x; a[1] += y; a[2] += z; }
  clear() { for (const j of JOINTS) { const a = this.v[j]; a[0] = a[1] = a[2] = 0; } this.arms(ARM_DEF.u, ARM_DEF.f); }
}

// Point the upper arm and the forearm along directions given in the chest frame.
const _u = new THREE.Vector3(), _f = new THREE.Vector3(), _qU = new THREE.Quaternion(), _qF = new THREE.Quaternion();
function aimArm(rig, side, a) {
  _u.set(a[0], a[1], a[2]).normalize();
  _f.set(a[3], a[4], a[5]).normalize();
  _qU.setFromUnitVectors(rig.restU[side], _u);
  rig.setQ("UpperArm" + side, _qU);
  _qF.setFromUnitVectors(rig.restF[side], _f);
  _qF.premultiply(_qU.invert());
  rig.setQ("LowerArm" + side, _qF);
}

/* ---------- path finding (grid A* + string pulling) ---------- */
export class Nav {
  constructor(x0, z0, x1, z1, cell = 0.2) {
    Object.assign(this, { x0, z0, cell });
    this.w = Math.ceil((x1 - x0) / cell);
    this.h = Math.ceil((z1 - z0) / cell);
    this.g = new Uint8Array(this.w * this.h);
  }
  idx(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  rect(ax, az, bx, bz, pad = 0.28) {
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + (i + 0.5) * this.cell, z = this.z0 + (j + 0.5) * this.cell;
      if (x > ax - pad && x < bx + pad && z > az - pad && z < bz + pad) this.g[j * this.w + i] = 1;
    }
  }
  circle(cx, cz, r, pad = 0.28) {
    const rr = (r + pad) ** 2;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + (i + 0.5) * this.cell - cx, z = this.z0 + (j + 0.5) * this.cell - cz;
      if (x * x + z * z < rr) this.g[j * this.w + i] = 1;
    }
  }
  free(x, z) { const k = this.idx(x, z); return k >= 0 && !this.g[k]; }
  nearest(x, z) {
    if (this.free(x, z)) return [x, z];
    for (let r = this.cell; r < 3; r += this.cell) for (let a = 0; a < TAU; a += 0.35) {
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (this.free(px, pz)) return [px, pz];
    }
    return [x, z];
  }
  sight(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (this.cell * 0.5));
    for (let k = 1; k < n; k++) if (!this.free(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  }
  find(ax, az, bx, bz) {
    [ax, az] = this.nearest(ax, az);
    [bx, bz] = this.nearest(bx, bz);
    if (this.sight(ax, az, bx, bz)) return [[bx, bz]];
    const W = this.w, N = W * this.h, s = this.idx(ax, az), e = this.idx(bx, bz);
    if (s < 0 || e < 0) return [[bx, bz]];
    const gS = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = [];
    const ex = e % W, ez = (e / W) | 0;
    const hfun = (k) => { const dx = Math.abs((k % W) - ex), dz = Math.abs(((k / W) | 0) - ez); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    gS[s] = 0; push(s, hfun(s));
    let found = false, steps = 0;
    while (heap.length && steps++ < 60000) {
      const [, k] = pop();
      if (closed[k]) continue;
      if (k === e) { found = true; break; }
      closed[k] = 1;
      const ki = k % W, kj = (k / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ki + di, nj = kj + dj;
        if (ni < 0 || nj < 0 || ni >= W || nj >= this.h) continue;
        const nk = nj * W + ni;
        if (this.g[nk] || closed[nk]) continue;
        if (di && dj && (this.g[kj * W + ni] || this.g[nj * W + ki])) continue; // no corner cutting
        const ng = gS[k] + (di && dj ? 1.414 : 1);
        if (ng < gS[nk]) { gS[nk] = ng; from[nk] = k; push(nk, ng + hfun(nk)); }
      }
    }
    if (!found) return [[bx, bz]];
    const cells = [];
    for (let k = e; k !== -1; k = from[k]) cells.push([this.x0 + ((k % W) + 0.5) * this.cell, this.z0 + (((k / W) | 0) + 0.5) * this.cell]);
    cells.reverse();
    cells[0] = [ax, az];
    cells[cells.length - 1] = [bx, bz];
    // string pulling: keep only the corners that are needed
    const out = [];
    let a = cells[0];
    for (let i = 2; i < cells.length; i++) {
      if (!this.sight(a[0], a[1], cells[i][0], cells[i][1])) { a = cells[i - 1]; out.push(a); }
    }
    out.push(cells[cells.length - 1]);
    return out;
  }
}

/* ---------- activities ---------- */
// Each writes a target pose. `p` is the person, `tm` seconds, `P` the pose.
const osc = (p, tm, f, a, o = 0) => (p.rm ? 0 : Math.sin(tm * f + p.ph + o) * a);
// bursts of typing with natural pauses
const burst = (p, tm) => (p.rm ? 0 : Math.sin(tm * 0.9 + p.ph) + Math.sin(tm * 2.3 + p.ph * 2) * 0.6 > -0.2 ? 1 : 0);
const DESK_U = [0.2, -0.62, 0.72], DESK_F = [-0.18, -0.18, 1];

function seatedBase(p, tm, P) {
  const br = osc(p, tm, 1.6, 0.02);
  P.s("UpperLegL", -1.5, 0, -0.05); P.s("UpperLegR", -1.5, 0, 0.05);
  P.s("LowerLegL", 1.5); P.s("LowerLegR", 1.5);
  P.s("Torso", 0.14 + br); P.s("Chest", br);
  P.arms(DESK_U, DESK_F); // forearms resting on the desk
  P.s("Head", 0.1 + br * 2);
}
function standBase(p, tm, P) {
  const br = osc(p, tm, 1.5, 0.02);
  const sway = osc(p, tm, 0.37, 0.035); // weight shift from one leg to the other
  P.s("UpperLegL", sway * 0.6, 0, -0.02 - sway); P.s("UpperLegR", -sway * 0.6, 0, 0.02 - sway);
  P.s("LowerLegL", Math.max(0, sway) * 0.4); P.s("LowerLegR", Math.max(0, -sway) * 0.4);
  P.s("Abdomen", 0, 0, sway * 0.8); P.s("Chest", br, 0, -sway * 0.5);
  P.arms([0.12 + br, -1, 0.02], [0.1, -1, 0.14]);
  P.s("Head", -0.02 + br, osc(p, tm, 0.23, 0.25));
}

const SEATED = {
  type(p, tm, P) {
    seatedBase(p, tm, P);
    const k = burst(p, tm);
    p.typing = k;
    P.s("Torso", 0.18);
    P.arm("L", [0.16, -0.6, 0.78], [-0.12, -0.12 + osc(p, tm, 15, 0.06) * k, 1]);
    P.arm("R", [0.16, -0.6, 0.78], [-0.12, -0.12 + osc(p, tm, 13, 0.06, 2) * k, 1]);
    // eyes move across the screen, a quick glance at the keyboard now and then
    const glance = Math.sin(tm * 0.31 + p.ph * 3) > 0.92 ? 0.25 : 0;
    P.s("Head", 0.1 + glance, osc(p, tm, 0.7, 0.12));
    return 14;
  },
  mouse(p, tm, P) {
    seatedBase(p, tm, P);
    P.s("Torso", 0.16); P.s("Chest", 0, -0.1);
    P.arm("R", [0.38, -0.55, 0.74], [0.22 + osc(p, tm, 1.3, 0.08), -0.15, 1]);
    P.s("Head", 0.08, osc(p, tm, 0.5, 0.18));
    return 10;
  },
  read(p, tm, P) {
    seatedBase(p, tm, P);
    P.s("Torso", 0.2); P.s("Chest", 0.05);
    // reading lines: a slow sweep, then a quick return
    const line = p.rm ? 0.5 : (tm * 0.35 + p.ph) % 1;
    P.s("Head", 0.06, (line < 0.85 ? line / 0.85 : 1 - (line - 0.85) / 0.15) * 0.36 - 0.18);
    return 8;
  },
  think(p, tm, P) {
    seatedBase(p, tm, P);
    P.s("Torso", 0.06);
    P.arm("R", [0.08, -0.72, 0.68], [-0.25, 0.93, 0.25]); // chin on the hand
    P.arm("L", [0.1, -0.9, 0.4], [-0.9, -0.05, 0.4]);    // arm across the body
    P.s("Head", -0.02 + osc(p, tm, 0.4, 0.03), osc(p, tm, 0.25, 0.25), 0.12);
    return 6;
  },
  phone(p, tm, P) {
    seatedBase(p, tm, P);
    P.s("Torso", 0.08);
    const scroll = Math.sin(tm * 1.7 + p.ph) > 0.6 ? osc(p, tm, 12, 0.05) : 0;
    P.arm("L", [0.1, -0.9, 0.35], [-0.35, 0.35, 0.9]);
    P.arm("R", [0.1, -0.9, 0.35], [-0.35, 0.35 + scroll, 0.9]);
    P.s("Head", 0.45 + osc(p, tm, 0.6, 0.03));
    p.prop = "phone";
    return 7;
  },
  stretch(p, tm, P) {
    seatedBase(p, tm, P);
    const k = clamp(Math.sin(Math.min(1, p.actT / Math.max(1, p.actDur)) * Math.PI) * 1.6, 0, 1);
    P.s("Torso", 0.14 - 0.32 * k); P.s("Chest", -0.12 * k);
    const mix = (a, b) => a.map((v, i) => v * (1 - k) + b[i] * k);
    P.arms(mix(DESK_U, [0.3, 0.95, -0.05]), mix(DESK_F, [0.05, 1, 0]));
    P.s("Head", 0.1 - 0.35 * k);
    return 5;
  },
  leanBack(p, tm, P) {
    seatedBase(p, tm, P);
    P.s("Torso", -0.16); P.s("Chest", -0.06);
    P.arms([0.75, 0.62, -0.12], [-0.62, 0.3, -0.72]); // hands behind the head
    P.s("Head", -0.12, osc(p, tm, 0.3, 0.3));
    p.swivel = osc(p, tm, 0.45, 0.32);
    return 4;
  },
  neighbour(p, tm, P) {
    seatedBase(p, tm, P);
    const side = p.side || 1;
    P.s("Chest", 0.02, 0.25 * side); P.s("Head", 0.02, 0.75 * side);
    if (Math.sin(tm * 1.1 + p.ph) > 0.2) P.arm("R", [0.3, -0.8, 0.5], [0.3 + osc(p, tm, 3, 0.2), 0.25, 1]); // talks with the hands
    p.bubbleWant = "…";
    return 6;
  },
  nap(p, tm, P) {
    seatedBase(p, tm, P);
    const br = osc(p, tm, 0.9, 0.03);
    P.arms([0.3, -0.45, 0.85], [-0.85, 0, 0.55]); // arms folded on the desk
    P.s("Torso", 0.5 + br); P.s("Chest", 0.25); P.s("Head", 0.55 + br, 0, 0.25);
    p.bubbleWant = "z";
    return 3;
  },
  wave(p, tm, P) {
    seatedBase(p, tm, P);
    P.arm("R", [0.85, 0.45, 0.2], [0.15 + osc(p, tm, 7, 0.35), 1, 0.15]);
    P.s("Head", -0.08, osc(p, tm, 1.2, 0.2));
    return 9;
  },
  clap(p, tm, P) {
    seatedBase(p, tm, P);
    const c = p.rm ? 0.5 : Math.abs(Math.sin(tm * 7));
    P.arms([0.3, -0.55, 0.78], [-0.75 + c * 0.55, 0.25, 0.6]);
    P.s("Head", -0.05);
    return 14;
  },
  guest(p, tm, P) {
    seatedBase(p, tm, P);
    P.s("Torso", 0.04);
    P.arms([0.1, -0.85, 0.5], [-0.35, -0.45, 0.85]); // hands on the lap
    P.s("Head", 0.03);
    return 6;
  },
};
const STANDING = {
  idle(p, tm, P) { standBase(p, tm, P); return 6; },
  crossed(p, tm, P) {
    standBase(p, tm, P);
    P.arm("L", [0.14, -0.95, 0.28], [-0.95, 0.12, 0.25]);
    P.arm("R", [0.14, -0.95, 0.24], [-0.95, 0.02, 0.3]);
    return 6;
  },
  behind(p, tm, P) {
    standBase(p, tm, P);
    P.arms([0.12, -0.92, -0.4], [-0.9, -0.1, -0.35]);
    return 6;
  },
  drink(p, tm, P) {
    standBase(p, tm, P);
    const sip = !p.rm && Math.sin(tm * 0.9 + p.ph) > 0.55;
    P.arm("R", sip ? [0.1, -0.8, 0.55] : [0.12, -0.95, 0.25], sip ? [-0.25, 0.95, 0.15] : [-0.35, 0.5, 0.6]);
    P.s("Head", sip ? -0.15 : 0.02);
    p.prop = "cup";
    return 7;
  },
  talk(p, tm, P) {
    standBase(p, tm, P);
    P.arm("R", [0.25, -0.95, 0.2], [0.25 + osc(p, tm, 2.1, 0.25), 0.35 + osc(p, tm, 1.7, 0.2), 0.9]);
    if (Math.sin(tm * 0.7 + p.ph) > 0) P.arm("L", [0.22, -0.95, 0.18], [0.2 + osc(p, tm, 1.9, 0.2, 1), 0.25, 0.9]);
    P.s("Head", 0.05 + osc(p, tm, 2.5, 0.05), osc(p, tm, 0.6, 0.1));
    p.bubbleWant = "…";
    return 8;
  },
  browse(p, tm, P) {
    standBase(p, tm, P);
    if (Math.sin(tm * 0.5 + p.ph) > 0.4) P.arm("R", [0.15, 0.5, 0.85], [0.05, 0.55, 0.85]); // reaches for a book
    P.s("Head", Math.sin(tm * 0.3 + p.ph) * 0.25 - 0.1, Math.sin(tm * 0.21 + p.ph) * 0.45);
    return 6;
  },
  phone(p, tm, P) {
    standBase(p, tm, P);
    P.arms([0.1, -0.95, 0.2], [-0.4, 0.6, 0.7]);
    P.s("Head", 0.5);
    p.prop = "phone";
    return 7;
  },
  wave(p, tm, P) {
    standBase(p, tm, P);
    P.arm("R", [0.85, 0.48, 0.15], [0.15 + osc(p, tm, 7, 0.35), 1, 0.1]);
    return 10;
  },
  clap(p, tm, P) {
    standBase(p, tm, P);
    const c = p.rm ? 0.5 : Math.abs(Math.sin(tm * 7));
    P.arms([0.28, -0.6, 0.75], [-0.75 + c * 0.55, 0.3, 0.6]);
    return 14;
  },
};
// Gait from the museum's light avatars: returns the vertical bob.
function gait(P, t, w, br, lean, bank, leg) {
  const s = Math.sin(t), c = Math.cos(t), A = 0.44 * w, K = 1.0 * w;
  const kL = K * Math.max(0, c) * 0.95 + 0.05 * w, kR = K * Math.max(0, -c) * 0.95 + 0.05 * w;
  P.s("UpperLegL", -A * s - kL * 0.18); P.s("UpperLegR", A * s - kR * 0.18); P.s("LowerLegL", kL); P.s("LowerLegR", kR);
  P.s("FootL", (A * s - kL * 0.82) * 0.6); P.s("FootR", (-A * s - kR * 0.82) * 0.6);
  // arms swing opposite to the legs, elbows a little bent
  const aL = 0.4 * w * s, aR = -0.4 * w * s;
  P.arm("L", [0.12 + bank * 0.2, -Math.cos(aL), Math.sin(aL) + br], [0.08, -Math.cos(aL + 0.35 * w), Math.sin(aL + 0.35 * w) + 0.1]);
  P.arm("R", [0.12 - bank * 0.2, -Math.cos(aR), Math.sin(aR) + br], [0.08, -Math.cos(aR + 0.35 * w), Math.sin(aR + 0.35 * w) + 0.1]);
  P.s("Abdomen", lean * 0.5, -0.04 * w * s, bank * 0.5); P.s("Chest", 0.02 * w + lean * 0.5 - br * 0.4, 0.08 * w * s, bank * 0.5);
  P.s("Head", -0.03 + br * 0.3 - lean * 0.6, -0.06 * w * s, -bank * 0.6);
  return -leg * (1 - Math.cos(A * s)) + 0.012 * w * Math.abs(c);
}

// How each live status weighs the seated activities.
const ROUTINES = {
  typing: { type: 6, mouse: 3, read: 2, think: 1.2, phone: 0.6, stretch: 0.5, leanBack: 0.4, neighbour: 0.6 },
  idle: { type: 2, mouse: 2, read: 2.5, think: 1.5, phone: 1.5, stretch: 0.8, leanBack: 1.4, neighbour: 1 },
  sleeping: { nap: 6, phone: 1, leanBack: 1, stretch: 0.5 },
  waving: { wave: 3, type: 2, think: 1, phone: 1 },
  guest: { guest: 4, think: 0.6, phone: 0.6 },
  meeting: { guest: 4, think: 2, neighbour: 3, phone: 0.4 },
};
const pick = (rng, w) => { let s = 0; for (const k in w) s += w[k]; let r = rng() * s; for (const k in w) if ((r -= w[k]) <= 0) return k; return Object.keys(w)[0]; };

/* ---------- a person ---------- */
export class Person {
  constructor({ obj, rig, height, seat = null, seed = 1, rm = false, mixer = null, actions = null, bones = null, walkSpeed = 1.3 }) {
    Object.assign(this, { mixer, actions, bones, walkSpeed });
    this.w = { walk: 0, legs: seat ? 1 : 0, body: seat ? 1 : 0, arms: seat ? 1 : 0 };
    this.obj = obj;
    this.rig = rig;
    this.holder = new THREE.Group();
    this.holder.add(obj);
    obj.rotation.y = 0;
    this.leg = height * 0.5;
    this.rm = rm;
    let s = (seed * 9301 + 49297) % 233280 || 7;
    this.rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.ph = this.rng() * 10;
    this.cur = new Pose();
    this.tgt = new Pose();
    this.seat = seat;
    this.status = "idle";
    this.mode = seat ? "seated" : "stand";
    this.act = seat ? "type" : "idle";
    this.actT = 0;
    this.actDur = 2 + this.rng() * 6;
    this.blendT = 1;
    this.vel = 0;
    this.gaitT = 0;
    this.path = [];
    this.swivel = 0;
    this.swivelCur = 0;
    this.look = null; // world point to look at
    this.lookW = 0;
    this.bubble = null;
    this.bubbleWant = "";
    this.override = null; // {act, until}
    if (seat) this.placeSeated();
  }
  get pos() { return this.holder.position; }
  get yaw() { return this.holder.rotation.y; }
  set yaw(v) { this.holder.rotation.y = v; }
  get away() { return this.mode !== "seated"; }

  placeSeated() {
    const s = this.seat;
    this.pos.copy(s.pos);
    this.yaw = s.yaw;
    this.mode = "seated";
    this.path = [];
    this.vel = 0;
    if (s.chair) s.chair.position.copy(s.chairPos);
  }
  setAct(name, dur) { if (this.act !== name) { this.act = name; this.blendT = 0; } this.actT = 0; this.actDur = dur; }
  // a short gesture on top of the routine (wave back, clap, greet)
  gesture(name, secs = 2.4, delay = 0) { this.override = { act: name, from: this.clock + delay, until: this.clock + delay + secs }; }

  walkTo(x, z, nav, then = null) {
    const p = nav.find(this.pos.x, this.pos.z, x, z);
    this.path = p.map(([a, b]) => new THREE.Vector3(a, 0, b));
    this.then = then;
    if (this.mode === "seated") { this.mode = "rise"; this.trans = 0; this.blendT = 0; }
    else if (this.mode !== "rise") this.mode = "walk";
  }
  sitDown(seat) { this.seat = seat; this.mode = "sit"; this.trans = 0; this.blendT = 0; this.sitFrom = this.pos.clone(); this.sitYaw = this.yaw; }

  update(dt, tm) {
    this.clock = tm;
    const P = this.tgt;
    P.clear();
    let rate = 8, bob = 0;
    this.bubbleWant = "";
    this.swivel = 0;
    const ov = this.override && tm >= this.override.from && tm < this.override.until ? this.override.act : null;
    if (this.override && tm >= this.override.until) this.override = null;

    if (this.mode === "seated") {
      this.actT += dt;
      if (this.actT > this.actDur && !this.talk) {
        const w = ROUTINES[this.meet ? "meeting" : this.status] || ROUTINES.idle;
        let a = pick(this.rng, w);
        if (a === this.act && this.rng() < 0.6) a = pick(this.rng, w);
        if (a === "neighbour") this.side = this.rng() < 0.5 ? -1 : 1;
        this.setAct(a, a === "stretch" ? 3.5 : a === "nap" ? 20 + this.rng() * 20 : 4 + this.rng() * 9);
        this.wantsTrip = this.status !== "sleeping" && this.rng() < 0.16;
      }
      const name = ov || (this.talk ? null : this.act);
      if (this.talk) rate = this.talkPose(tm, P);
      else rate = (SEATED[name] || SEATED.type)(this, tm, P);
      this.swivelCur += (this.swivel - this.swivelCur) * (1 - Math.exp(-dt * 2));
      this.yaw = this.seat.yaw + this.swivelCur;
      if (this.seat.chair) this.seat.chair.rotation.y = this.seat.chairYaw + this.swivelCur;
    } else if (this.mode === "rise" || this.mode === "sit") {
      // stand up from / sit down on the chair: pose and position blend together
      this.trans = Math.min(1, this.trans + dt / (this.mode === "rise" ? 0.9 : 1.0));
      const k = ease(this.trans), s = this.seat;
      const up = this.mode === "rise" ? k : 1 - k;
      const seatedP = new Pose(), standP = new Pose();
      seatedBase(this, tm, seatedP); standBase(this, tm, standP);
      for (const j of JOINTS) for (let i = 0; i < 3; i++) P.v[j][i] = seatedP.v[j][i] * (1 - up) + standP.v[j][i] * up;
      for (const sd of ["L", "R"]) for (let i = 0; i < 6; i++) P.a[sd][i] = seatedP.a[sd][i] * (1 - up) + standP.a[sd][i] * up;
      // lean forward while getting up or sitting down
      P.add("Torso", Math.sin(up * Math.PI) * 0.45);
      rate = 18;
      if (this.mode === "rise") {
        this.pos.lerpVectors(s.pos, s.stand, k);
        this.pos.y = s.pos.y * (1 - k);
        if (s.chair) s.chair.position.copy(s.chairPos).addScaledVector(s.chairSlide, Math.sin(k * Math.PI) * 0.22);
        const nx = this.path[0];
        if (nx && k > 0.5) this.turnTo(Math.atan2(nx.x - this.pos.x, nx.z - this.pos.z), dt, 5);
        if (this.trans >= 1) { this.mode = this.path.length ? "walk" : "stand"; this.yawVel = 0; }
      } else {
        // first turn to face the desk, then lower into the chair
        this.turnTo(s.yaw, dt, 6);
        this.pos.lerpVectors(this.sitFrom, s.pos, k);
        this.pos.y = s.pos.y * k;
        if (s.chair) s.chair.position.copy(s.chairPos).addScaledVector(s.chairSlide, Math.sin(k * Math.PI) * 0.22);
        if (this.trans >= 1) { this.placeSeated(); this.setAct(this.talk ? "type" : "read", 3 + this.rng() * 4); if (this.onSeated) { const f = this.onSeated; this.onSeated = null; f(); } }
      }
    } else if (this.mode === "walk") {
      const nx = this.path[0];
      if (!nx) { this.mode = "stand"; }
      else {
        const dx = nx.x - this.pos.x, dz = nx.z - this.pos.z, d = Math.hypot(dx, dz);
        const last = this.path.length === 1;
        const turn = Math.abs(wrap(Math.atan2(dx, dz) - this.yaw));
        const want = (last ? Math.min(this.maxSpeed || 1.15, d * 1.6 + 0.15) : this.maxSpeed || 1.15) * (turn > 1.3 ? 0.25 : 1);
        const prev = this.vel;
        this.vel += (want - this.vel) * (1 - Math.exp(-dt * 4));
        this.turnTo(Math.atan2(dx, dz), dt, 7);
        const step = Math.min(d, this.vel * dt);
        if (d > 1e-4) { this.pos.x += (dx / d) * step; this.pos.z += (dz / d) * step; }
        if (d < 0.08 || (last && d < 0.05)) this.path.shift();
        this.lean = clamp((this.vel - prev) / Math.max(dt, 1e-3) * 0.05, -0.12, 0.12);
        if (!this.path.length) { this.mode = "stand"; this.vel = 0; const f = this.then; this.then = null; if (f) f(); }
      }
      const w = clamp(this.vel / 1.15, 0, 1.25);
      const A = Math.max(0.12, 0.44 * Math.min(1, w)), stride = 2 * this.leg * Math.sin(A);
      this.gaitT += dt * (this.vel > 0.03 ? (Math.PI * this.vel) / stride : 0);
      bob = gait(P, this.gaitT, Math.min(1, w), this.rm ? 0 : Math.sin(tm * 1.5) * 0.02, this.lean || 0, clamp(-(this.yawVel || 0) * 0.08, -0.15, 0.15), this.leg);
      rate = 22;
    }
    if (this.mode === "stand") {
      if (this.faceYaw != null) this.turnTo(this.faceYaw, dt, 4);
      this.actT += dt;
      const name = ov || this.standAct || "idle";
      rate = (STANDING[name] || STANDING.idle)(this, tm, P);
    }

    // look at someone (owner nearby, a colleague talking to us)
    const lookOK = this.look && (this.mode === "seated" || this.mode === "stand") && !["nap", "phone"].includes(this.act);
    this.lookW += ((lookOK ? 1 : 0) - this.lookW) * (1 - Math.exp(-dt * 3));
    if (this.lookW > 0.01 && this.look) {
      const a = clamp(wrap(Math.atan2(this.look.x - this.pos.x, this.look.z - this.pos.z) - this.yaw), -1.2, 1.2) * this.lookW;
      const v = P.v.Head;
      v[1] = v[1] * (1 - this.lookW) + a * 0.65;
      v[0] = v[0] * (1 - this.lookW * 0.7);
      P.add("Neck", 0, a * 0.2);
      P.add("Chest", 0, a * 0.15);
    }

    if (this.mixer) this.mocap(dt, ov);
    // blend: slow into a new activity, crisp once there
    this.blendT += dt;
    const r = Math.min(rate, 3 + this.blendT * 10);
    const k = 1 - Math.exp(-dt * r);
    for (const j of JOINTS) {
      const c = this.cur.v[j], t = P.v[j];
      c[0] += (t[0] - c[0]) * k; c[1] += (t[1] - c[1]) * k; c[2] += (t[2] - c[2]) * k;
      this.rig.set(j, c[0], c[1], c[2]);
    }
    for (const sd of ["L", "R"]) {
      const c = this.cur.a[sd], t = P.a[sd];
      for (let i = 0; i < 6; i++) c[i] += (t[i] - c[i]) * k;
      aimArm(this.rig, sd, c);
    }
    if (this.mixer) { bob = 0; this.fingers(tm); }
    this.obj.position.y += (bob - this.obj.position.y) * (this.mode === "walk" ? 1 : 1 - Math.exp(-dt * 8));
    if (this.bubble) {
      const want = this.bubbleWant;
      if (this.bubble.dataset.v !== want) { this.bubble.dataset.v = want; this.bubble.textContent = want === "z" ? "z z" : want; this.bubble.hidden = !want; }
    }
  }
  // Motion-captured idle and walk under the procedural pose. Seated work is
  // procedural (typing, mouse, phone...), walking is all mocap, standing is mocap
  // with the arms taking over for gestures.
  mocap(dt, ov) {
    const W = this.w, m = this.mode, tr = m === "rise" ? 1 - ease(this.trans) : m === "sit" ? ease(this.trans) : null;
    const gesture = m === "stand" && (ov || (this.standAct && this.standAct !== "idle"));
    const go = (k, to, r) => (W[k] += (to - W[k]) * (1 - Math.exp(-dt * r)));
    if (tr != null) { W.legs = tr; W.body = Math.max(tr, 0.35); go("arms", tr, 12); } else {
      go("legs", m === "seated" ? 1 : 0, 14); go("body", m === "seated" ? 1 : gesture ? 0.7 : this.lookW * 0.8, 8); go("arms", m === "seated" || gesture ? 1 : 0, 7);
    }
    Object.assign(this.rig.weight, { legs: W.legs, body: W.body, arms: W.arms });
    go("walk", m === "walk" ? clamp(this.vel / (this.walkSpeed * 0.7), 0, 1) : 0, 9);
    const A = this.actions;
    A.walk.setEffectiveWeight(W.walk);
    A.idle.setEffectiveWeight(1 - W.walk);
    A.walk.timeScale = clamp(this.vel / this.walkSpeed, 0.5, 1.6); // feet stay planted
    this.mixer.update(dt);
  }
  fingers(tm) {
    if (this.mode !== "seated" || !this.bones || !["type", "mouse"].includes(this.talk === "thinking" ? "type" : this.act)) return;
    for (const s of ["L", "R"]) for (let i = 1; i <= 4; i++) {
      const b = this.bones[`Bip01_${s}_Finger${i}`];
      if (b) b.rotateZ(-0.25 + (this.rm || !this.typing ? 0 : Math.max(0, Math.sin(tm * (11 + i * 2.3) + i * 2 + (s === "L" ? 1.5 : 0))) * -0.3));
    }
  }
  turnTo(target, dt, rate) {
    const d = wrap(target - this.yaw);
    const step = d * (1 - Math.exp(-dt * rate));
    this.yawVel = step / Math.max(dt, 1e-3);
    this.yaw = this.yaw + step;
  }
  talkPose(tm, P) {
    seatedBase(this, tm, P);
    const thinking = this.talk === "thinking";
    if (thinking) return SEATED.type(this, tm, P);
    if (this.talk === "reply" && tm < (this.gestureUntil || 0)) {
      P.arm("R", [0.3, -0.75, 0.6], [0.3 + osc(this, tm, 3, 0.2), 0.3, 1]);
    }
    return 8;
  }
}

export { STANDING, SEATED };
