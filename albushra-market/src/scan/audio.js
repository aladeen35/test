// MP3 audiobook check: skips the ID3 tag, validates MPEG audio frames, and reads the
// duration from the Xing/Info header (VBR) or from the bitrate (CBR).
const BR = { // kbps, [MPEG1 L3, MPEG2/2.5 L3]
  1: [32, 8], 2: [40, 16], 3: [48, 24], 4: [56, 32], 5: [64, 40], 6: [80, 48], 7: [96, 56], 8: [112, 64], 9: [128, 80], 10: [160, 96], 11: [192, 112], 12: [224, 128], 13: [256, 144], 14: [320, 160],
};
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export async function analyzeAudio(read, size) {
  const findings = [];
  const add = (level, code, ar) => findings.push({ level, code, ar });
  const head = await read(0, Math.min(size, 256 * 1024));
  let off = 0;
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) off = 10 + ((head[6] & 0x7f) << 21 | (head[7] & 0x7f) << 14 | (head[8] & 0x7f) << 7 | (head[9] & 0x7f));
  let frame = null, frames = 0, pos = off;
  const tail = off >= head.length ? await read(off, Math.min(size - off, 64 * 1024)) : null;
  const buf = tail || head, base = tail ? off : 0;
  for (let i = pos - base; i < buf.length - 4 && frames < 3; i++) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) continue;
    const ver = (buf[i + 1] >> 3) & 3, layer = (buf[i + 1] >> 1) & 3, bri = buf[i + 2] >> 4, sri = (buf[i + 2] >> 2) & 3, pad = (buf[i + 2] >> 1) & 1;
    if (ver === 1 || layer !== 1 || !BR[bri] || sri === 3) continue; // Layer III only
    const kbps = BR[bri][ver === 3 ? 0 : 1], hz = SR[ver][sri];
    const len = Math.floor(((ver === 3 ? 144 : 72) * kbps * 1000) / hz) + pad;
    if (!frame) frame = { at: i, ver, kbps, hz, len, mono: (buf[i + 3] >> 6) === 3 };
    if (frame && i !== frame.at && i !== frame.at + frame.len * frames) continue;
    frames++;
    i += len - 1;
  }
  if (!frame || frames < 2) {
    add("red", "not_audio", "الملف ليس MP3 صالحاً (لا توجد إطارات صوت)");
    return { kind: "audio", format: "mp3", findings };
  }
  let seconds = null;
  const sideInfo = frame.ver === 3 ? (frame.mono ? 17 : 32) : (frame.mono ? 9 : 17);
  const x = frame.at + 4 + sideInfo, tag = String.fromCharCode(...buf.subarray(x, x + 4));
  if ((tag === "Xing" || tag === "Info") && buf[x + 7] & 1) {
    const n = (buf[x + 8] << 24 | buf[x + 9] << 16 | buf[x + 10] << 8 | buf[x + 11]) >>> 0;
    seconds = (n * (frame.ver === 3 ? 1152 : 576)) / frame.hz;
  } else seconds = ((size - (base + frame.at)) * 8) / (frame.kbps * 1000);
  const minutes = Math.max(1, Math.round(seconds / 60));
  add("ok", "audio_ok", `ملف صوتي سليم: MP3 ‏${frame.kbps} ك.بت/ث، ${minutes} دقيقة تقريباً`);
  if (frame.kbps < 32) add("yellow", "low_quality", "جودة الصوت منخفضة جداً (أقل من 32 ك.بت/ث)");
  return { kind: "audio", format: "mp3", bitrate: frame.kbps, sampleRate: frame.hz, minutes, seconds: Math.round(seconds), findings };
}
