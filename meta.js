/* نَغَم لايت · قراءة بيانات الملفات (العنوان والفنان والغلاف والمدة) بدون أي مكتبة خارجية */
(() => {
  "use strict";
  const td = (enc) => { try { return new TextDecoder(enc); } catch (_) { return new TextDecoder("utf-8"); } };
  const U8 = td("utf-8"), L1 = td("windows-1252"), U16LE = td("utf-16le"), U16BE = td("utf-16be");
  const read = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
  const s4 = (u, o) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
  const be32 = (u, o) => ((u[o] << 24) >>> 0) + (u[o + 1] << 16) + (u[o + 2] << 8) + u[o + 3];
  const be16 = (u, o) => (u[o] << 8) | u[o + 1];
  const le32 = (u, o) => (u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24)) >>> 0;
  const be64 = (u, o) => be32(u, o) * 4294967296 + be32(u, o + 4);
  const clean = (t) => String(t || "").replace(/\u0000+$/g, "").replace(/\u0000/g, ", ").trim();
  const imgType = (u) => (u[0] === 0x89 && u[1] === 0x50 ? "image/png" : "image/jpeg");

  // ---------- ID3v2 (mp3) ----------
  function id3Text(enc, b) {
    if (!b.length) return "";
    if (enc === 0) return clean(L1.decode(b));
    if (enc === 3) return clean(U8.decode(b));
    if (enc === 2) return clean(U16BE.decode(b));
    if (b[0] === 0xFE && b[1] === 0xFF) return clean(U16BE.decode(b.subarray(2)));
    if (b[0] === 0xFF && b[1] === 0xFE) return clean(U16LE.decode(b.subarray(2)));
    return clean(U16LE.decode(b));
  }
  function skipStr(b, o, enc) { // index just past a terminated string
    if (enc === 1 || enc === 2) { for (let i = o; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return i + 2; return b.length; }
    for (let i = o; i < b.length; i++) if (b[i] === 0) return i + 1; return b.length;
  }
  async function id3(file, m) {
    const h = await read(file, 0, 10);
    const ver = h[3], flags = h[5];
    const size = ((h[6] & 127) << 21) | ((h[7] & 127) << 14) | ((h[8] & 127) << 7) | (h[9] & 127);
    m.audioStart = 10 + size + (flags & 0x10 ? 10 : 0);
    let t = await read(file, 10, 10 + size);
    if (flags & 0x80 && ver < 4) { const o = []; for (let i = 0; i < t.length; i++) { o.push(t[i]); if (t[i] === 0xFF && t[i + 1] === 0) i++; } t = Uint8Array.from(o); }
    let p = 0;
    if (flags & 0x40) p = ver === 4 ? (((t[0] & 127) << 21) | ((t[1] & 127) << 14) | ((t[2] & 127) << 7) | (t[3] & 127)) : be32(t, 0) + 4;
    const v2 = ver === 2, hl = v2 ? 6 : 10, MAP = v2 ? { TT2: "title", TP1: "artist", TAL: "album", TP2: "albumArtist", TRK: "track" } : { TIT2: "title", TPE1: "artist", TALB: "album", TPE2: "albumArtist", TRCK: "track" };
    let cover = null, coverType = 99;
    while (p + hl <= t.length) {
      const id = v2 ? String.fromCharCode(t[p], t[p + 1], t[p + 2]) : s4(t, p);
      if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
      const fs = v2 ? (t[p + 3] << 16) | (t[p + 4] << 8) | t[p + 5] : ver === 4 ? ((t[p + 4] & 127) << 21) | ((t[p + 5] & 127) << 14) | ((t[p + 6] & 127) << 7) | (t[p + 7] & 127) : be32(t, p + 4);
      const b = t.subarray(p + hl, p + hl + fs);
      p += hl + fs;
      if (!fs) continue;
      if (MAP[id]) { const v = id3Text(b[0], b.subarray(1)); if (v && !m[MAP[id]]) m[MAP[id]] = v; }
      else if (id === "APIC" || id === "PIC") {
        const enc = b[0];
        let o, mime;
        if (id === "PIC") { mime = String.fromCharCode(b[1], b[2], b[3]).toLowerCase() === "png" ? "image/png" : "image/jpeg"; o = 4; }
        else { const e = skipStr(b, 1, 0); mime = L1.decode(b.subarray(1, e - 1)).toLowerCase(); o = e; }
        const pt = b[o]; o = skipStr(b, o + 1, enc);
        const data = b.subarray(o);
        const rank = pt === 3 ? 0 : pt === 0 ? 1 : 2;
        if (data.length > 64 && rank < coverType) { coverType = rank; cover = new Blob([data], { type: mime.includes("png") ? "image/png" : imgType(data) }); }
      }
    }
    if (cover) m.cover = cover;
  }

  // ---------- MP4 / M4A / MOV ----------
  function atoms(u, a, b) {
    const out = [];
    while (a + 8 <= b) {
      let size = be32(u, a), hdr = 8;
      const type = s4(u, a + 4);
      if (size === 1) { size = be64(u, a + 8); hdr = 16; } else if (size === 0) size = b - a;
      if (size < hdr || a + size > b) break;
      out.push({ type, s: a + hdr, e: a + size });
      a += size;
    }
    return out;
  }
  const child = (u, at, type) => atoms(u, at.s, at.e).find((x) => x.type === type);
  async function mp4(file, m) {
    let off = 0, moov = null;
    for (let n = 0; n < 64 && off + 8 <= file.size; n++) {
      const h = await read(file, off, off + 16);
      let size = be32(h, 0); const type = s4(h, 4);
      if (size === 1) size = be64(h, 8); else if (size === 0) size = file.size - off;
      if (size < 8) break;
      if (type === "moov") { if (size > 96 * 1048576) break; moov = await read(file, off, off + size); break; }
      off += size;
    }
    if (!moov) return;
    const root = { s: 8, e: moov.length };
    const mvhd = child(moov, root, "mvhd");
    if (mvhd) {
      const v = moov[mvhd.s];
      const ts = v === 1 ? be32(moov, mvhd.s + 20) : be32(moov, mvhd.s + 12);
      const du = v === 1 ? be64(moov, mvhd.s + 24) : be32(moov, mvhd.s + 16);
      if (ts) m.duration = du / ts;
    }
    for (const trak of atoms(moov, root.s, root.e).filter((x) => x.type === "trak")) {
      const mdia = child(moov, trak, "mdia"); if (!mdia) continue;
      const hdlr = child(moov, mdia, "hdlr"); if (!hdlr) continue;
      const ht = s4(moov, hdlr.s + 8);
      const stbl = (() => { const minf = child(moov, mdia, "minf"); return minf && child(moov, minf, "stbl"); })();
      const stsd = stbl && child(moov, stbl, "stsd");
      const codec = stsd ? s4(moov, stsd.s + 12) : "";
      if (ht === "vide") {
        m.hasVideo = true; m.vcodec = m.vcodec || codec;
        const tkhd = child(moov, trak, "tkhd");
        if (tkhd) { const w = be32(moov, tkhd.e - 8) / 65536, hh = be32(moov, tkhd.e - 4) / 65536; if (hh > (m.height || 0)) { m.width = Math.round(w); m.height = Math.round(hh); } }
      } else if (ht === "soun") {
        m.acodec = m.acodec || codec;
        if (stsd && !m.sampleRate) m.sampleRate = be16(moov, stsd.s + 8 + 8 + 24);
      }
    }
    const udta = child(moov, root, "udta");
    let meta = udta && child(moov, udta, "meta");
    meta = meta || child(moov, root, "meta");
    if (!meta) return;
    const ilst = atoms(moov, meta.s + 4, meta.e).find((x) => x.type === "ilst") || atoms(moov, meta.s, meta.e).find((x) => x.type === "ilst");
    if (!ilst) return;
    const KEYS = { "©nam": "title", "©ART": "artist", "aART": "albumArtist", "©alb": "album" };
    for (const it of atoms(moov, ilst.s, ilst.e)) {
      const data = child(moov, it, "data"); if (!data) continue;
      const payload = moov.subarray(data.s + 8, data.e);
      const key = it.type;
      if (KEYS[key]) { const v = clean(U8.decode(payload)); if (v && !m[KEYS[key]]) m[KEYS[key]] = v; }
      else if (key === "trkn" && payload.length >= 4) m.track = String(be16(payload, 2));
      else if (key === "covr" && payload.length > 64 && !m.cover) m.cover = new Blob([payload], { type: imgType(payload) });
    }
  }

  // ---------- FLAC ----------
  async function flac(file, m) {
    let off = 4;
    for (let n = 0; n < 64; n++) {
      const h = await read(file, off, off + 4);
      if (h.length < 4) break;
      const last = h[0] & 0x80, type = h[0] & 0x7F, len = (h[1] << 16) | (h[2] << 8) | h[3];
      const b = (type === 0 || type === 4 || (type === 6 && !m.cover)) ? await read(file, off + 4, off + 4 + len) : null;
      if (type === 0 && b) {
        const sr = (b[10] << 12) | (b[11] << 4) | (b[12] >> 4);
        const total = (b[13] & 0x0F) * 4294967296 + be32(b, 14);
        m.sampleRate = sr; m.bits = ((b[12] & 1) << 4 | (b[13] >> 4)) + 1;
        if (sr) m.duration = total / sr;
      } else if (type === 4 && b) {
        let p = 4 + le32(b, 0); const cnt = le32(b, p); p += 4;
        for (let i = 0; i < cnt && p + 4 <= b.length; i++) {
          const l = le32(b, p); const kv = U8.decode(b.subarray(p + 4, p + 4 + l)); p += 4 + l;
          const eq = kv.indexOf("="); if (eq < 0) continue;
          const k = kv.slice(0, eq).toUpperCase(), v = clean(kv.slice(eq + 1));
          const f = { TITLE: "title", ARTIST: "artist", ALBUM: "album", ALBUMARTIST: "albumArtist", TRACKNUMBER: "track" }[k];
          if (f && v && !m[f]) m[f] = v;
        }
      } else if (type === 6 && b) {
        let p = 4; const ml = be32(b, p); const mime = L1.decode(b.subarray(p + 4, p + 4 + ml)); p += 4 + ml;
        const dl = be32(b, p); p += 4 + dl + 16; const len2 = be32(b, p); p += 4;
        const data = b.subarray(p, p + len2);
        if (data.length > 64) m.cover = new Blob([data], { type: mime || imgType(data) });
      }
      off += 4 + len;
      if (last) break;
    }
  }

  // ---------- WAV ----------
  async function wav(file, m) {
    const u = await read(file, 0, Math.min(file.size, 1 << 16));
    let p = 12;
    let rate = 0, byteRate = 0;
    while (p + 8 <= u.length) {
      const id = s4(u, p), len = le32(u, p + 4);
      if (id === "fmt ") { rate = le32(u, p + 12); byteRate = le32(u, p + 16); m.bits = u[p + 22] | (u[p + 23] << 8); }
      if (id === "data") { if (byteRate) m.duration = len / byteRate; break; }
      p += 8 + len + (len & 1);
    }
    m.sampleRate = rate;
  }

  const EXT_KIND = { mp3: "audio", m4a: "audio", aac: "audio", flac: "audio", wav: "audio", aif: "audio", aiff: "audio", alac: "audio", ogg: "audio", oga: "audio", opus: "audio", caf: "audio", mp4: "video", m4v: "video", mov: "video", webm: "video", mkv: "video", "3gp": "video" };

  /** Everything we can tell about a file before saving it. */
  async function readMeta(file) {
    const name = file.name || "";
    const ext = (name.match(/\.([^.]+)$/) || [, ""])[1].toLowerCase();
    const m = { ext, size: file.size };
    const h = await read(file, 0, 16);
    try {
      if (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) { m.container = "mp3"; await id3(file, m); if (ext === "aac") m.container = "aac"; }
      else if (s4(h, 0) === "fLaC") { m.container = "flac"; await flac(file, m); }
      else if (s4(h, 4) === "ftyp") { m.container = "mp4"; await mp4(file, m); }
      else if (s4(h, 0) === "RIFF" && s4(h, 8) === "WAVE") { m.container = "wav"; await wav(file, m); }
      else if (s4(h, 0) === "FORM") m.container = "aiff";
      else if (s4(h, 0) === "OggS") m.container = "ogg";
      else if (h[0] === 0x1A && h[1] === 0x45 && h[2] === 0xDF && h[3] === 0xA3) m.container = "webm";
      else if (h[0] === 0xFF && (h[1] & 0xE0) === 0xE0) m.container = (h[1] & 0x06) === 0 ? "aac" : "mp3";
    } catch (_) { /* a damaged tag still leaves the file playable */ }

    const mime = file.type || "";
    if (m.container === "mp4") m.kind = m.hasVideo ? "video" : "audio";
    else if (m.container === "webm") m.kind = mime.startsWith("audio") || ext === "weba" ? "audio" : "video";
    else if (m.container) m.kind = "audio";
    else m.kind = mime.startsWith("video") ? "video" : mime.startsWith("audio") ? "audio" : EXT_KIND[ext] || "";

    const ac = m.acodec || "";
    m.codec = m.kind === "video" ? (m.vcodec || m.container || ext)
      : m.container === "flac" ? "flac" : ac === "alac" ? "alac" : m.container === "wav" ? "pcm" : m.container === "aiff" ? "pcm"
      : m.container === "mp3" ? "mp3" : ac === "mp4a" || m.container === "aac" ? "aac" : ac.toLowerCase() || m.container || ext;
    m.lossless = m.kind === "audio" && ["flac", "alac", "pcm"].includes(m.codec);
    return m;
  }

  window.NaghamMeta = { readMeta };
})();
