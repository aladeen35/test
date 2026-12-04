// Procedural canvas textures (no downloads), adapted from the Ameer Gift museum:
// polished white marble, wall plaster, light pools, the rug and the city windows.
function cv(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) | 0) >>> 0) % 100000 / 100000; }

export function floorTexture(size = 1024) {
  const [c, g] = cv(size, size);
  const r = rng(991);
  g.fillStyle = "#EEEAE3";
  g.fillRect(0, 0, size, size);
  for (let tIdx = 0; tIdx < 4; tIdx++) {
    const x0 = (tIdx % 2) * size / 2, y0 = Math.floor(tIdx / 2) * size / 2;
    g.save(); g.beginPath(); g.rect(x0, y0, size / 2, size / 2); g.clip();
    g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.08})`; g.fillRect(x0, y0, size / 2, size / 2);
    for (let k = 0; k < 7; k++) {
      g.strokeStyle = `rgba(150,140,128,${0.05 + r() * 0.16})`; g.lineWidth = 0.6 + r() * 2.2; g.beginPath();
      let x = x0 + r() * size / 2, y = y0 + r() * size / 2; g.moveTo(x, y);
      for (let s = 0; s < 12; s++) { x += (r() - 0.3) * 60; y += (r() - 0.45) * 60; g.lineTo(x, y); }
      g.stroke();
    }
    g.restore();
  }
  // gold inlay diamond at the tile corners (the museum's patterned floor)
  g.fillStyle = "#C9A24B";
  [[0, 0], [size / 2, 0], [0, size / 2], [size / 2, size / 2], [size, 0], [0, size], [size, size], [size, size / 2], [size / 2, size]].forEach(([x, y]) => {
    g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + 14, y); g.lineTo(x, y + 14); g.lineTo(x - 14, y); g.closePath(); g.fill();
  });
  g.strokeStyle = "#D6CFC3"; g.lineWidth = 3;
  for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * size / 2, 0); g.lineTo(i * size / 2, size); g.moveTo(0, i * size / 2); g.lineTo(size, i * size / 2); g.stroke(); }
  return c;
}

export function wallTexture(hex, size = 256) {
  const [c, g] = cv(size, size);
  g.fillStyle = hex; g.fillRect(0, 0, size, size);
  const r = rng(7);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${0.012 + r() * 0.02})`; g.fillRect(r() * size, r() * size, 2, 2); }
  return c;
}

export function radial(inner, outer, size = 128) {
  const [c, g] = cv(size, size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return c;
}

// Navy rug with a gold border and a soft eight-point star pattern.
export function rugTexture(w = 1024, h = 680) {
  const [c, g] = cv(w, h);
  g.fillStyle = "#1B2F5B"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "#C9A24B"; g.lineWidth = 10; g.strokeRect(22, 22, w - 44, h - 44);
  g.lineWidth = 3; g.strokeRect(44, 44, w - 88, h - 88);
  g.strokeStyle = "rgba(201,162,75,0.22)"; g.lineWidth = 2;
  for (let y = 110; y < h - 60; y += 120) for (let x = 110; x < w - 60; x += 120) {
    g.save(); g.translate(x, y);
    for (let k = 0; k < 2; k++) { g.rotate(Math.PI / 4); g.strokeRect(-22, -22, 44, 44); }
    g.restore();
  }
  return c;
}

// City seen through the windows: day sky or night skyline with lit windows.
export function skyline(night, w = 256, h = 360) {
  const [c, g] = cv(w, h);
  const r = rng(night ? 31 : 17);
  const sky = g.createLinearGradient(0, 0, 0, h);
  if (night) { sky.addColorStop(0, "#0B1033"); sky.addColorStop(1, "#2A1B5E"); } else { sky.addColorStop(0, "#7EC3F0"); sky.addColorStop(1, "#DDEFFB"); }
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  let x = 0;
  while (x < w) {
    const bw = 22 + r() * 40, bh = 90 + r() * 170;
    g.fillStyle = night ? "#141A3E" : `rgb(${150 + r() * 40},${165 + r() * 30},${190 + r() * 30})`;
    g.fillRect(x, h - bh, bw, bh);
    for (let yy = h - bh + 8; yy < h - 8; yy += 12) for (let xx = x + 5; xx < x + bw - 6; xx += 9) {
      if (r() < (night ? 0.45 : 0.25)) { g.fillStyle = night ? `rgba(255,${200 + r() * 40},120,${0.6 + r() * 0.4})` : "rgba(255,255,255,0.5)"; g.fillRect(xx, yy, 4, 6); }
    }
    x += bw + 2;
  }
  return c;
}
