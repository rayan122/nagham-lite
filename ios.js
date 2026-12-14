/* نَغَم لايت للآيفون · يقوم بدور التطبيق الأصلي داخل المتصفح: المكتبة والتشغيل والإضافة */
(() => {
  "use strict";
  const VERSION = "2.8";
  const DBN = "nagham-lite", ST = { items: "items", files: "files", covers: "covers" };
  const emit = (name, data) => setTimeout(() => window.nagham && window.nagham.event(name, data), 0);
  document.documentElement.classList.add("ios");

  // ---------- settings ----------
  const SKEY = "nagham.settings";
  const settings = Object.assign({ quality: "best", theme: "onyx", dedupe: true }, JSON.parse(localStorage.getItem(SKEY) || "{}"));
  const saveSettings = () => localStorage.setItem(SKEY, JSON.stringify(settings));

  // ---------- storage ----------
  let db = null;
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const openDb = () => new Promise((ok, no) => {
    const r = indexedDB.open(DBN, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore(ST.items, { keyPath: "id", autoIncrement: true }); d.createObjectStore(ST.files); d.createObjectStore(ST.covers); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const tx = (stores, mode = "readonly") => db.transaction(stores, mode);
  const done = (t) => new Promise((ok, no) => { t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error); });

  let items = [];               // metadata of every saved file
  const blobs = new Map(), urls = new Map(), coverUrls = new Map();
  const urlOf = (id) => {
    if (id < 0) return pcItemUrl(-id);
    if (!urls.has(id) && blobs.has(id)) urls.set(id, URL.createObjectURL(blobs.get(id))); return urls.get(id) || "";
  };
  const byId = (id) => id < 0 ? pcSynth(-id) : items.find((i) => i.id === id);
  let ready = false;

  async function loadAll() {
    db = await openDb();
    const t = tx([ST.items, ST.files, ST.covers]);
    const [its, keys, files, ckeys, covers] = await Promise.all([
      req(t.objectStore(ST.items).getAll()), req(t.objectStore(ST.files).getAllKeys()), req(t.objectStore(ST.files).getAll()),
      req(t.objectStore(ST.covers).getAllKeys()), req(t.objectStore(ST.covers).getAll()),
    ]);
    items = its;
    keys.forEach((k, i) => blobs.set(k, files[i]));
    ckeys.forEach((k, i) => coverUrls.set(k, URL.createObjectURL(covers[i])));
    items = items.filter((i) => blobs.has(i.id));
    ready = true;
    emit("library");
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {}
  }

  // ---------- names ----------
  const JUNK = /\s*[([](official|lyric|lyrics|audio|video|music video|hd|hq|4k|visualizer|كليب|فيديو|حصري)[^)\]]*[)\]]/gi;
  const JUNK_TAIL = /\s*[|｜]\s*(official|lyric|lyrics|audio|video|music video|hd|hq|4k|visualizer|كليب|فيديو|حصري)[^|｜]*$/i;
  const strip = (s, ch) => { let a = 0, b = s.length; while (a < b && ch.includes(s[a])) a++; while (b > a && ch.includes(s[b - 1])) b--; return s.slice(a, b); };
  const cleanTitle = (t) => strip(String(t || "").replace(JUNK, "").trim().replace(JUNK_TAIL, "").trim().replace(/\s{2,}/g, " "), " -|");
  const splitName = (name) => {
    name = cleanTitle(name.replace(/_/g, " "));
    for (const sep of [" - ", " – ", " — ", " | "]) { const i = name.indexOf(sep); if (i > 0) return [name.slice(0, i).trim(), cleanTitle(name.slice(i + sep.length))]; }
    return ["", name];
  };
  const CHANNEL = /(music|records|official|topic|\btv\b|channel|ميوزك|قناة|تسجيلات|روتانا|rotana)/i;
  const fromTitle = (title, artist) => {
    const [a, t] = splitName(title || "");
    if (a && t && a.split(/\s+/).length <= 4 && (!artist || CHANNEL.test(artist) || norm(a) === norm(artist))) return [a, t];
    return [artist || "", title || ""];
  };
  const norm = (s) => cleanTitle(String(s || "").normalize("NFKC").toLowerCase().replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")).replace(/\b(feat|ft)\.?\b.*/, "").replace(/[^\p{L}\p{N}]+/gu, "");
  const normKey = (a, t) => norm(a) + "|" + norm(t);
  // two song titles are the same song: equal once cleaned, or one is the other with a few words more
  const sameName = (a, b) => { const x = norm(a), y = norm(b); if (!x || !y) return false; if (x === y) return true; const [s1, l1] = x.length < y.length ? [x, y] : [y, x]; return s1.length >= 3 && l1.includes(s1) && s1.length / l1.length >= 0.6; };

  // ---------- quality ----------
  const score = (it) => it.kind === "video" ? (it.height || 0) * 10 + (it.bitrate || 0) / 1e5 : it.lossless ? 100000 + (it.sampleRate || 0) / 100 : (it.bitrate || 0) / 1000;
  function label(it) {
    if (it.kind === "video") return it.height ? `${it.height}p` : (it.ext || "فيديو").toUpperCase();
    if (it.lossless) return it.codec === "alac" ? "ALAC" : it.codec === "pcm" ? (it.ext === "wav" ? "WAV" : "AIFF") : "FLAC";
    let kbps = Math.round((it.bitrate || 0) / 1000);
    const std = [64, 96, 128, 160, 192, 224, 256, 320].find((b) => Math.abs(kbps - b) <= b * 0.04);
    if (std) kbps = std;
    const name = it.codec === "aac" ? "AAC" : it.codec === "mp3" ? "MP3" : (it.ext || it.codec || "").toUpperCase();
    return kbps ? `${name} ${kbps}` : name;
  }

  // ---------- reading a file ----------
  function probe(file, kind) {
    return new Promise((ok) => {
      const el = document.createElement(kind === "video" ? "video" : "audio");
      const u = URL.createObjectURL(file);
      let fin = false;
      const end = (r) => { if (fin) return; fin = true; clearTimeout(t); el.removeAttribute("src"); el.load(); URL.revokeObjectURL(u); ok(r); };
      const t = setTimeout(() => end({}), 12000);
      el.preload = "metadata"; el.muted = true;
      el.onloadedmetadata = () => end({ duration: isFinite(el.duration) ? el.duration : 0, width: el.videoWidth || 0, height: el.videoHeight || 0 });
      el.onerror = () => end({ error: true });
      el.src = u;
    });
  }

  async function shrinkCover(blob) {
    try {
      const bmp = await createImageBitmap(blob);
      const s = Math.min(1, 600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise((ok) => c.toBlob((b) => ok(b || blob), "image/jpeg", 0.86));
    } catch (_) { return blob; }
  }

  async function quickHash(file) {
    const n = 262144;
    const parts = [new TextEncoder().encode(String(file.size)), new Uint8Array(await file.slice(0, n).arrayBuffer())];
    if (file.size > n) parts.push(new Uint8Array(await file.slice(Math.max(n, file.size - n)).arrayBuffer()));
    const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", all));
    return [...h.slice(0, 16)].map((x) => x.toString(16).padStart(2, "0")).join("");
  }

  async function removeStored(id) {
    const t = tx([ST.items, ST.files, ST.covers], "readwrite");
    t.objectStore(ST.items).delete(id); t.objectStore(ST.files).delete(id); t.objectStore(ST.covers).delete(id);
    await done(t);
  }
  function forget(id) {
    items = items.filter((i) => i.id !== id);
    blobs.delete(id);
    if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
    if (coverUrls.has(id)) { URL.revokeObjectURL(coverUrls.get(id)); coverUrls.delete(id); }
  }

  async function importOne(file, hint) {
    const m = await window.NaghamMeta.readMeta(file);
    if (m.kind !== "audio" && m.kind !== "video") return "skipped";
    if (!m.duration || (m.kind === "video" && !m.height)) {
      const p = await probe(file, m.kind);
      if (p.error && !m.duration) return m.container ? "error" : "skipped";
      if (!m.duration) m.duration = p.duration || 0;
      if (m.kind === "video" && !m.height) { m.width = p.width; m.height = p.height; }
    }
    const stem = (file.name || "").replace(/\.[^.]+$/, "");
    let title = cleanTitle(m.title || ""), artist = m.artist || m.albumArtist || "";
    if (!title) { const [a, t] = splitName(stem); title = t || stem || "بدون عنوان"; if (!artist) artist = a; }
    else { const [a, t] = fromTitle(title, artist); artist = a; title = t; }
    // a song taken from the computer keeps the names the computer's library already has
    if (hint && hint.title) { title = hint.title; artist = hint.artist || ""; if (hint.album) m.album = hint.album; }
    if (hint && hint.cover && !m.cover) m.cover = hint.cover;
    const it = {
      kind: m.kind, title, artist: artist.trim(), album: m.kind === "audio" ? (m.album || "") : "", track: parseInt(m.track, 10) || 0,
      duration: m.duration || 0, ext: m.ext, codec: m.codec, lossless: !!m.lossless,
      bitrate: m.duration ? Math.round((file.size * 8) / m.duration) : 0, sampleRate: m.sampleRate || 0, width: m.width || 0, height: m.height || 0,
      size: file.size, mime: file.type || "", name: file.name || "", qhash: await quickHash(file), added: Date.now(), played: 0, plays: 0,
    };
    it.nkey = normKey(it.artist, it.title);
    if (hint && hint.pc) it.pc = hint.pc;
    // the phone already has it: link that copy to the computer's song instead of keeping two
    const link = async (x) => { if (hint && hint.pc && x && x.pc !== hint.pc) { x.pc = hint.pc; try { tx([ST.items], "readwrite").objectStore(ST.items).put(x); } catch (_) {} } return "duplicate"; };

    let replace = null;
    if (settings.dedupe !== false) {
      const twin = items.find((x) => x.qhash === it.qhash);
      if (twin) return link(twin);
      const same = items.find((x) => x.kind === it.kind && x.nkey === it.nkey && it.nkey !== "|" && Math.abs((x.duration || 0) - it.duration) <= 3);
      if (same) { if (score(it) > score(same) * 1.05) replace = same; else return link(same); }
    }
    const cover = m.cover ? await shrinkCover(m.cover) : null;
    const t = tx([ST.items, ST.files, ST.covers], "readwrite");
    const id = await req(t.objectStore(ST.items).add(it));
    it.id = id;
    t.objectStore(ST.files).put(file, id);
    if (cover) t.objectStore(ST.covers).put(cover, id);
    await done(t);
    const saved = await req(tx([ST.files]).objectStore(ST.files).get(id));
    items.push(it); blobs.set(id, saved || file);
    if (cover) coverUrls.set(id, URL.createObjectURL(cover));
    if (replace) {
      if (replace.id === P.id) { stopPlayer(); }
      await removeStored(replace.id); forget(replace.id);
      return "replaced";
    }
    return "added";
  }

  let chain = Promise.resolve();
  const importFiles = (list) => { const files = [...list]; if (files.length) chain = chain.then(() => importBatch(files)).catch(() => {}); };
  async function importBatch(files) {
    if (!ready) await readyP;
    const sum = { added: 0, replaced: 0, duplicate: 0, skipped: 0, error: 0 };
    emit("import", { started: true });
    let full = false;
    for (let i = 0; i < files.length; i++) {
      if (files.length > 1) emit("import", { progress: i + 1, total: files.length });
      try { sum[await importOne(files[i])]++; }
      catch (e) { sum.error++; if (e && (e.name === "QuotaExceededError" || /quota/i.test(e.message || ""))) { full = true; break; } }
    }
    emit("import", { done: true, summary: sum });
    emit("library");
    if (full) setTimeout(() => window.nagham && toastMsg("مساحة الجوال ما تكفي لباقي الملفات."), 5200);
  }
  const toastMsg = (t) => { const el = document.getElementById("toast"); if (!el) return; el.textContent = t; el.classList.add("on"); setTimeout(() => el.classList.remove("on"), 5000); };

  function pickFiles() {
    const inp = document.createElement("input");
    inp.type = "file"; inp.multiple = true;
    inp.accept = "audio/*,video/*,.mp3,.m4a,.aac,.flac,.wav,.aif,.aiff,.alac,.ogg,.opus,.caf,.mp4,.m4v,.mov,.webm,.mkv";
    inp.style.display = "none";
    inp.addEventListener("change", () => { importFiles(inp.files); inp.remove(); });
    document.body.appendChild(inp);
    inp.click();
  }

  function listing() {
    let audio = 0, video = 0, ll = 0;
    const out = items.map((it) => {
      if (it.kind === "video") video++; else audio++;
      if (it.lossless) ll++;
      return { id: it.id, kind: it.kind, title: it.title, artist: it.artist, album: it.album, duration: it.duration, quality: label(it),
        lossless: it.lossless, size: it.size, added: it.added, cover: coverUrls.get(it.id) || "" };
    });
    out.sort((a, b) => (a.artist || "￿").localeCompare(b.artist || "￿", "ar") || (byId(a.id).album || "").localeCompare(byId(b.id).album || "", "ar")
      || (byId(a.id).track || 0) - (byId(b.id).track || 0) || a.title.localeCompare(b.title, "ar"));
    if (pcHas("library") && pcLib.length) {
      const links = pcLinks(), onPhone = new Map([...links].map(([p, ph]) => [ph, p]));
      for (const o of out) if (onPhone.has(o.id)) { o.loc = "ok"; o.pcId = onPhone.get(o.id); }
      for (const p of pcLib) {
        if (links.has(p.id)) continue;
        const g = pcGetting.get(p.id);
        out.push({ id: -p.id, kind: p.kind, title: p.title, artist: p.artist, album: p.album, duration: p.duration, quality: p.quality,
          lossless: p.lossless, size: p.size, added: pcTime(p.added), cover: p.cover ? pcCoverUrl(p.id) : "", pcOnly: true,
          loc: g != null ? "ing" : "dl", prog: g || 0, pcId: p.id });
      }
    }
    return { items: out, stats: { total: audio + video, audio, video, lossless: ll } };
  }

  // ---------- player ----------
  const au = new Audio();
  au.preload = "auto"; au.setAttribute("playsinline", ""); au.setAttribute("webkit-playsinline", "");
  const P = { queue: [], index: -1, id: 0, qgen: 0, loading: false, error: "", sleepAt: 0, sleepEnd: false };
  let sleepT = 0;
  function sleep(min) {
    clearTimeout(sleepT); P.sleepAt = 0; P.sleepEnd = false;
    if (min > 0) { P.sleepAt = Date.now() + min * 60000; sleepT = setTimeout(() => { P.sleepAt = 0; au.pause(); emit("player"); }, min * 60000); }
    else if (min < 0) P.sleepEnd = true;
    emit("player");
  }
  const ms = navigator.mediaSession;

  function stopPlayer() { au.pause(); au.removeAttribute("src"); au.load(); P.id = 0; P.index = -1; P.loading = false; emit("player"); }

  let pendSeek = null;
  function load(i, autoplay = true) {
    if (i < 0 || i >= P.queue.length) return;
    const id = P.queue[i], it = byId(id);
    P.index = i; P.id = id; P.error = ""; pendSeek = null;
    if (!it || (id > 0 && !blobs.has(id)) || (id < 0 && !pc)) { P.error = "الملف مو موجود."; emit("player"); return; }
    P.loading = true;
    // the computer's link answers with permission to read the sound, so the studio still works on it
    if (id < 0) au.crossOrigin = "anonymous"; else au.removeAttribute("crossorigin");
    au.src = urlOf(id);
    if (autoplay) au.play().catch((e) => { P.loading = false; if (e && e.name === "NotAllowedError") { emit("player"); } });
    it.played = Date.now(); it.plays = (it.plays || 0) + 1;
    if (id > 0) { try { tx([ST.items], "readwrite").objectStore(ST.items).put(it); } catch (_) {} }
    setSession(it);
    emit("player");
  }

  function setSession(it) {
    if (!ms) return;
    try {
      const art = it.id < 0 ? (it.cover ? pcCoverUrl(-it.id) : "") : coverUrls.get(it.id);
      ms.metadata = new MediaMetadata({ title: it.title, artist: it.artist || "", album: it.album || "نَغَم", artwork: art ? [{ src: art, sizes: "600x600", type: "image/jpeg" }] : [{ src: "icon-512.png", sizes: "512x512", type: "image/png" }] });
    } catch (_) {}
  }
  if (ms) {
    const h = (a, f) => { try { ms.setActionHandler(a, f); } catch (_) {} };
    h("play", () => au.play().catch(() => {}));
    h("pause", () => au.pause());
    h("previoustrack", () => prev());
    h("nexttrack", () => next());
    h("seekbackward", (d) => skip(-(d.seekOffset || 10)));
    h("seekforward", (d) => skip(d.seekOffset || 10));
    h("seekto", (d) => { if (d.seekTime != null) au.currentTime = d.seekTime; });
  }
  let posT = 0;
  const posState = () => { if (!ms || !ms.setPositionState || !isFinite(au.duration)) return; try { ms.setPositionState({ duration: au.duration, position: Math.min(au.currentTime, au.duration), playbackRate: au.playbackRate || 1 }); } catch (_) {} };
  au.addEventListener("playing", () => { P.loading = false; if (ms) ms.playbackState = "playing"; posState(); emit("player"); });
  au.addEventListener("pause", () => { if (ms) ms.playbackState = "paused"; emit("player"); maybeReload(); });
  au.addEventListener("waiting", () => { P.loading = true; emit("player"); });
  au.addEventListener("loadedmetadata", () => { if (pendSeek != null) { try { au.currentTime = pendSeek; } catch (_) {} pendSeek = null; } P.loading = au.paused ? false : P.loading; posState(); emit("player"); });
  au.addEventListener("timeupdate", () => { const n = Date.now(); if (n - posT > 4000) { posT = n; posState(); } });
  au.addEventListener("ended", () => {
    if (P.sleepEnd) { P.sleepEnd = false; au.currentTime = 0; emit("player"); return; }
    if (P.index < P.queue.length - 1) load(P.index + 1); else { au.currentTime = 0; emit("player"); }
  });
  au.addEventListener("error", () => {
    if (!au.getAttribute("src")) return;
    P.loading = false; P.error = "ما قدرت أشغّل هالملف على الآيفون.";
    emit("player");
    if (P.index < P.queue.length - 1) setTimeout(() => load(P.index + 1), 1200);
  });

  const toggle = () => { if (!P.id) return; if (au.paused) au.play().catch(() => {}); else au.pause(); };
  const next = () => load(P.index + 1);
  const prev = () => { if (au.currentTime > 3) au.currentTime = 0; else load(P.index - 1); };
  const skip = (s) => { if (!P.id) return; const d = isFinite(au.duration) ? au.duration : 1e9; au.currentTime = Math.min(d, Math.max(0, au.currentTime + s)); posState(); };

  // ---------- studio: speed and linked pitch are the player's own (they keep going with the screen locked);
  // the other effects run through Web Audio, built only the first time one of them is asked for ----------
  let fx = { speed: 1, pitch: 0, bass: 0, treble: 0, reverb: 0, lofi: false, eightD: false };
  let ctx = null, G = null;
  const PS_CODE = `
class P extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: "ratio", defaultValue: 1, minValue: 0.25, maxValue: 4 }]; }
  constructor() { super(); this.b = [new Float32Array(65536), new Float32Array(65536)]; this.w = 0; this.ph = 0; this.W = Math.floor(sampleRate * 0.07); }
  rd(b, at) { const M = 65535; at += 262144; const i = Math.floor(at), f = at - i; return b[i & M] * (1 - f) + b[(i + 1) & M] * f; }
  process(ins, outs, prm) {
    const inp = ins[0] || [], out = outs[0], r = prm.ratio[0], W = this.W;
    const L = inp[0], R = inp[1] || inp[0], n = out[0].length;
    for (let i = 0; i < n; i++) {
      this.b[0][this.w] = L ? L[i] : 0; this.b[1][this.w] = R ? R[i] : 0;
      this.ph += (1 - r) / W; if (this.ph >= 1) this.ph -= 1; else if (this.ph < 0) this.ph += 1;
      const p1 = this.ph, p2 = (p1 + 0.5) % 1, g1 = Math.sin(Math.PI * p1), g2 = Math.sin(Math.PI * p2);
      for (let c = 0; c < out.length; c++) { const b = this.b[c & 1]; out[c][i] = g1 * this.rd(b, this.w - p1 * W - 1) + g2 * this.rd(b, this.w - p2 * W - 1); }
      this.w = (this.w + 1) & 65535;
    }
    return true;
  }
}
registerProcessor("nagham-pitch", P);`;
  const ROOM_IR = { room: [0.9, 0.012, 3.2], hall: [2.4, 0.022, 2.6], stage: [4.2, 0.035, 2.1] }, irCache = {};
  function roomIr(c, room) {
    if (irCache[room]) return irCache[room];
    const [sec, pre, curve] = ROOM_IR[room], n = Math.floor(c.sampleRate * sec), p0 = Math.floor(c.sampleRate * pre), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = p0; i < n; i++) { const x = (i - p0) / (n - p0), k = 0.35 + 0.6 * x; lp = lp * k + (Math.random() * 2 - 1) * (1 - k); d[i] = lp * Math.pow(1 - x, curve); }
    }
    return (irCache[room] = b);
  }
  const linked = () => Math.abs(fx.pitch - 12 * Math.log2(fx.speed || 1)) < 0.05;
  const needsGraph = () => !!(fx.bass || fx.treble || fx.reverb || fx.reverbPct || fx.lofi || fx.eightD || (!linked() && Math.abs(fx.pitch) > 0.05));
  function wake() { if (ctx && ctx.state !== "running") ctx.resume().then(graph, () => {}); }
  // the player is connected only once the context really runs, so a blocked context can never silence the song
  function graph() {
    if (!ctx || G || ctx.state !== "running") return;
    const mk = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; };
    G = { src: ctx.createMediaElementSource(au), pitch: null, bass: mk("lowshelf", 100), treble: mk("highshelf", 3000), lofi: mk("lowpass", 22000, 0.5),
      dry: ctx.createGain(), wet: ctx.createGain(), verb: ctx.createConvolver(), pan: ctx.createStereoPanner(), lfo: null, out: ctx.createGain(),
      pre: ctx.createGain(), lim: ctx.createDynamicsCompressor(), route: null, room: "" };
    G.bass.connect(G.treble); G.treble.connect(G.lofi);
    G.lofi.connect(G.dry); G.verb = null;
    G.dry.connect(G.pan); G.wet.connect(G.pan); G.pan.connect(G.out); G.out.connect(G.lim); G.lim.connect(ctx.destination); G.pre.connect(G.bass);
    G.lim.threshold.value = -1; G.lim.knee.value = 2; G.lim.ratio.value = 20; G.lim.attack.value = 0.002; G.lim.release.value = 0.12;
    if (ctx.audioWorklet) {
      const url = URL.createObjectURL(new Blob([PS_CODE], { type: "text/javascript" }));
      ctx.audioWorklet.addModule(url).then(() => { G.pitch = new AudioWorkletNode(ctx, "nagham-pitch", { outputChannelCount: [2] }); applyFx(); }).catch(() => {});
    }
    applyFx();
  }
  function applyFx() {
    const sp = Math.max(0.5, Math.min(2, +fx.speed || 1)), lk = linked();
    au.preservesPitch = !lk; au.webkitPreservesPitch = !lk;
    au.defaultPlaybackRate = sp; au.playbackRate = sp;
    if (!G) return;
    const t = ctx.currentTime, want = !lk && Math.abs(fx.pitch) > 0.05 && G.pitch;
    if (G.route !== !!want) {
      G.src.disconnect(); if (G.pitch) G.pitch.disconnect();
      if (want) { G.src.connect(G.pitch); G.pitch.connect(G.pre); } else G.src.connect(G.pre);
      G.route = !!want;
    }
    if (want) G.pitch.parameters.get("ratio").setTargetAtTime(Math.pow(2, fx.pitch / 12), t, 0.03);
    const bass = +fx.bass || 0, treb = +fx.treble || 0;
    G.pre.gain.setTargetAtTime(Math.pow(10, -(Math.max(0, bass) * 0.8 + Math.max(0, treb) * 0.4) / 20), t, 0.03);
    G.bass.gain.setTargetAtTime(bass, t, 0.03);
    G.treble.gain.setTargetAtTime(treb, t, 0.03);
    G.lofi.frequency.setTargetAtTime(fx.lofi ? 3600 : 22000, t, 0.05);
    const room = ROOM_IR[fx.room] ? fx.room : "hall";
    if (G.room !== room) {
      const v = ctx.createConvolver(); v.buffer = roomIr(ctx, room);
      G.lofi.connect(v); v.connect(G.wet);
      if (G.verb) { try { G.lofi.disconnect(G.verb); } catch (_) {} G.verb.disconnect(); }
      G.verb = v; G.room = room;
    }
    const pct = fx.reverbPct != null ? +fx.reverbPct || 0 : [0, 22, 45, 70][Math.max(0, Math.min(3, fx.reverb | 0))];
    const wet = Math.min(1, pct / 100) * 0.75;
    G.wet.gain.setTargetAtTime(wet, t, 0.03);
    G.dry.gain.setTargetAtTime(1 - wet * 0.3, t, 0.03);
    G.out.gain.setTargetAtTime(fx.lofi ? 0.9 : 1, t, 0.05);
    if (fx.eightD && !G.lfo) {
      G.lfo = ctx.createOscillator(); G.lfo.frequency.value = 0.125;
      G.lfoD = ctx.createGain(); G.lfoD.gain.value = 0.85; G.lfo.connect(G.lfoD); G.lfoD.connect(G.pan.pan); G.lfo.start();
    } else if (!fx.eightD && G.lfo) {
      G.lfo.stop(); G.lfo.disconnect(); G.lfoD.disconnect(); G.lfo = null; G.pan.pan.setValueAtTime(0, t);
    }
  }
  function setFx(json) {
    try { fx = { ...fx, ...JSON.parse(json) }; } catch (_) { return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ctx && AC && needsGraph()) {
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (_) {}
      ctx = new AC({ latencyHint: "playback" });
    }
    applyFx(); wake(); graph();
  }
  au.addEventListener("play", wake);
  document.addEventListener("pointerdown", wake, true);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !au.paused) wake(); });

  // ---------- updates ----------
  let reloadWanted = false, swReg = null;
  const nothingPlays = () => au.paused && (() => { const v = document.getElementById("media"); return !v || v.paused; })();
  function maybeReload() { if (reloadWanted && nothingPlays()) location.reload(); }
  function engineLabel(extra) { return `نسخة نَغَم ${VERSION}${extra ? " · " + extra : ""}`; }
  async function storageNote() {
    try {
      const e = await navigator.storage.estimate();
      const gb = (b) => b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} ج.ب` : `${Math.max(1, Math.round(b / 1048576))} م.ب`;
      return `مستخدم ${gb(e.usage || 0)} من المساحة`;
    } catch (_) { return ""; }
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").then((r) => { swReg = r; r.update().catch(() => {}); }).catch(() => {});
    let had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!had) { had = true; return; }
      reloadWanted = true;
      if (nothingPlays()) location.reload(); else toastMsg("نزل تحديث لنَغَم، ويتطبق أول ما توقف التشغيل.");
    });
    document.addEventListener("visibilitychange", () => { if (!document.hidden && swReg) swReg.update().catch(() => {}); if (document.hidden) maybeReload(); });
  }

  // ---------- downloads happen in a-Shell ----------
  const q = (t) => '"' + String(t).replace(/["\\$`]/g, "") + '"';
  function command(url, mode, height) {
    let f;
    if (mode === "video") { const h = height > 0 ? `[height<=${height}]` : ""; f = `-f "bv*[ext=mp4][vcodec^=avc]${h}+ba[ext=m4a]/b[ext=mp4]${h}/b" --merge-output-format mp4`; }
    else if (mode === "mp3") f = `-x --audio-format mp3 --audio-quality 320K`;
    else f = `-f "ba[ext=m4a]/ba" -x --audio-format m4a`;
    return `yt-dlp ${f} --no-playlist --embed-metadata --embed-thumbnail -P ~/Documents/Nagham -o "%(title)s.%(ext)s" ${q(url)}`;
  }
  function copy(text) {
    const fallback = () => {
      const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
      try { document.execCommand("copy"); } catch (_) {}
      ta.remove();
    };
    try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(fallback); else fallback(); } catch (_) { fallback(); }
  }
  const SAID = "نسخت أمر التحميل. افتح a-Shell والصقه، ولما يخلص ارجع هنا واضغط «أضف من الملفات».";
  function formats(url) {
    const s = url.startsWith("ytsearch1:") ? url.slice(10) : "";
    emit("formats", { url, title: s, artist: s ? "أول نتيجة في يوتيوب" : "", duration: 0, audio: [],
      video: [{ height: 1080, fps: 30, size: 0 }, { height: 720, fps: 30, size: 0 }, { height: 480, fps: 30, size: 0 }] });
  }

  // ---------- your computer does the downloading ----------
  // Nagham on Windows answers on a private Tailscale address; this phone keeps that address and a key.
  const PCK = "nagham.pc";
  let pc = (() => { try { return JSON.parse(localStorage.getItem(PCK) || "null"); } catch (_) { return null; } })();
  let pcOnline = null, pcJobs = [], pcT = 0, jobSeq = 0;
  const pcFetch = async (path, opt = {}, ms = 20000) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(pc.url + path, { ...opt, signal: ctl.signal, headers: { ...(opt.headers || {}), "X-Nagham-Key": pc.key } });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error("key"), { why: "الربط انتهى. اربط كمبيوترك من جديد من الإعدادات" });
      if (!r.ok) throw new Error("http " + r.status);
      return r;
    } catch (e) {
      if (!e.why) e.why = e.name === "AbortError" ? "الكمبيوتر ما رد. تأكد إنه شغال ونَغَم مفتوح فيه" : "ما وصلت لكمبيوترك. تأكد إنه شغال وإن Tailscale شغال في الجوال";
      throw e;
    } finally { clearTimeout(t); }
  };
  const pcJson = async (path, opt, ms) => (await pcFetch(path, opt, ms)).json();
  function parsePair(text) {
    const s = String(text || "").trim();
    const m = s.match(/(https:\/\/[^\s#?]+)[^\s#]*#nagham=([A-Za-z0-9_-]{16,})(?:&n=([^\s&]*))?/);
    if (!m) return null;
    return { url: m[1].replace(/\/+$/, ""), key: m[2], name: m[3] ? decodeURIComponent(m[3]) : "" };
  }
  function pcState() { return JSON.stringify(pc ? { on: true, name: pc.name || "كمبيوترك", online: pcOnline } : { on: false }); }
  async function pcCheck() {
    if (!pc) { pcOnline = null; emit("pc", JSON.parse(pcState())); return; }
    try { const h = await pcJson("/api/hello", {}, 8000); pcOnline = true; const caps = Array.isArray(h.caps) ? h.caps : []; if ((h.name && h.name !== pc.name) || String(caps) !== String(pc.caps || [])) { if (h.name) pc.name = h.name; pc.caps = caps; localStorage.setItem(PCK, JSON.stringify(pc)); plugPc(); } pcLibLoad(); }
    catch (e) { pcOnline = false; }
    emit("pc", JSON.parse(pcState()));
  }
  async function pcPair(text) {
    const p = parsePair(text);
    if (!p) { emit("pc", { on: !!pc, error: "هذا مو رابط ربط نَغَم. خذه من نَغَم في الكمبيوتر، من الإعدادات › ربط الآيفون" }); return; }
    const old = pc; pc = p;
    try { const h = await pcJson("/api/hello", {}, 10000); pc.name = h.name || p.name || "كمبيوترك"; pc.caps = Array.isArray(h.caps) ? h.caps : []; localStorage.setItem(PCK, JSON.stringify(pc)); pcOnline = true; plugPc(); emit("pc", { ...JSON.parse(pcState()), paired: true }); }
    catch (e) { pc = old; emit("pc", { on: !!pc, error: e.why }); }
  }
  function pcForget() { pc = null; pcOnline = null; localStorage.removeItem(PCK); pcLib = []; localStorage.removeItem(PCL); plugPc(); emit("pc", { on: false }); emit("library"); }

  function pcSearch(q, kind) {
    const k = kind === "video" || kind === "audio" ? kind : "";
    pcJson("/api/search?q=" + encodeURIComponent(q) + (k ? "&kind=" + k : ""), {}, 40000).then((d) => emit("search", { ...d, q, kind: k }))
      .catch((e) => emit("search", { q, kind: k, error: e.why }));
  }

  // the 30-second listen: the computer cuts it, the phone plays it
  const pv = new Audio();
  pv.preload = "auto";
  let pvTok = 0, pvUrl = "", pvT = 0, pvBlob = "";
  const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  function pvHalt() {
    clearTimeout(pvT); pv.onplaying = pv.onended = pv.onerror = null; pv.pause();
    if (pvBlob) { URL.revokeObjectURL(pvBlob); pvBlob = ""; }
  }
  function pcPreview(url, dur) {
    const my = ++pvTok;
    pvHalt(); pvUrl = url = String(url || "");
    // iPhone lets a sound start later only if it was started inside the tap, so start silence now
    try { pv.src = SILENT; pv.play().catch(() => {}); } catch (_) {}
    emit("preview", { url, state: "loading" });
    pcFetch("/api/preview?url=" + encodeURIComponent(url) + "&dur=" + (Math.round(+dur) || 0), {}, 90000)
      .then((r) => r.blob())
      .then((b) => {
        if (my !== pvTok) return;
        pvBlob = URL.createObjectURL(b);
        pv.onplaying = () => {
          if (my !== pvTok) return; pv.onplaying = null;
          au.pause();   // two songs never play over each other
          emit("preview", { url, state: "playing" });
          pvT = setTimeout(() => { if (my === pvTok) pcPreviewStop(); }, 30400);
        };
        pv.onended = () => { if (my === pvTok) pcPreviewStop(); };
        pv.onerror = () => { if (my !== pvTok) return; pvHalt(); pvUrl = ""; emit("preview", { url, state: "error", error: "ما قدرت أشغّل المقطع" }); };
        pv.src = pvBlob; pv.play().catch(() => { if (my === pvTok) { pvHalt(); pvUrl = ""; emit("preview", { url, state: "error", error: "اضغط تشغيل مرة ثانية" }); } });
      })
      .catch((e) => { if (my !== pvTok) return; pvHalt(); pvUrl = ""; emit("preview", { url, state: "error", error: e.why === undefined ? "ما قدرت أجيب المقطع الحين" : e.why }); });
  }
  function pcPreviewStop() { const was = pvUrl; pvTok++; pvHalt(); pvUrl = ""; if (was) emit("preview", { url: was, state: "ended" }); }
  function pcFormats(url) {
    pcJson("/api/formats?url=" + encodeURIComponent(url), {}, 40000).then((d) => emit("formats", { ...d, url }))
      .catch((e) => emit("formats", { url, error: e.why }));
  }
  function pcDownload(url, mode, fmt, height) {
    const j = { id: ++jobSeq, url, mode, title: "", state: "queued", progress: 0, speed: 0, finished: false, pcId: 0 };
    pcJobs.unshift(j);
    pcJson("/api/download", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, mode, fmt: fmt || "", height: +height || 0 }) })
      .then((d) => { j.pcId = d.id; pcPoll(); })
      .catch((e) => { j.state = "error"; j.error = e.why; j.finished = true; emit("jobs"); });
    return pcHas("library") ? "بدأ التحميل في كمبيوترك، وينحفظ في مكتبته. تنزله على جوالك من زر التحميل جنبه" : "بدأ التحميل في كمبيوترك، ويوصل المكتبة أول ما يخلص";
  }
  async function bringHome(j, r) {
    j.state = "organizing"; j.progress = 100; emit("jobs");
    try {
      const res = await pcFetch("/api/file/" + r.id, {}, 15 * 60000);
      const blob = await res.blob();
      const file = new File([blob], r.name || "song", { type: blob.type || "" });
      if (!ready) await readyP;
      const sum = { added: 0, replaced: 0, duplicate: 0, skipped: 0, error: 0 };
      sum[await importOne(file)]++;
      j.result = sum; j.state = "done"; emit("library");
      pcFetch("/api/file/" + r.id, { method: "DELETE" }).catch(() => {});
    } catch (e) { j.state = "error"; j.error = e.why || "ما قدرت أنقل الملف للآيفون"; }
    j.finished = true; emit("jobs");
  }
  async function pcPoll() {
    clearTimeout(pcT);
    const live = pcJobs.filter((j) => j.pcId && !j.finished && j.state !== "organizing");
    if (!live.length) return;
    try {
      const list = await pcJson("/api/jobs", {}, 10000);
      for (const j of live) {
        const r = list.find((x) => x.id === j.pcId);
        if (!r) { j.state = "error"; j.error = "الكمبيوتر ما عاد يعرف هالتحميل"; j.finished = true; continue; }
        Object.assign(j, { title: r.title || j.title, current: r.title || "", progress: r.progress || 0, speed: r.speed || 0, state: r.state === "ready" ? j.state : r.state });
        if (r.state === "error") { j.error = r.error || "ما اكتمل"; j.finished = true; }
        else if (r.lib && r.state === "done") { j.result = r.result || {}; j.where = "pc"; j.finished = true; pcLibLoad(); }
        else if (r.state === "ready") bringHome(j, r);
      }
    } catch (e) { /* the computer is busy or asleep; try again */ }
    emit("jobs");
    pcT = setTimeout(pcPoll, 1500);
  }
  function pcCancel(id) {
    const j = pcJobs.find((x) => x.id === id); if (!j || j.finished) return;
    if (j.pcId) pcFetch("/api/cancel/" + j.pcId, { method: "POST" }).catch(() => {});
    j.state = "error"; j.error = "أوقفت التحميل"; j.finished = true; emit("jobs");
  }
  async function scanQR(video) {
    if (!window.jsQR) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "jsqr.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    return new Promise((done) => {
      const tick = () => {
        if (!video.isConnected || video.paused) return done("");
        const w = video.videoWidth, h = video.videoHeight;
        if (w && h) {
          const k = Math.min(1, 640 / Math.max(w, h)); c.width = w * k; c.height = h * k;
          g.drawImage(video, 0, 0, c.width, c.height);
          const r = window.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
          if (r && r.data) return done(r.data);
        }
        setTimeout(tick, 180);
      };
      tick();
    });
  }
  // ---------- the computer's library on the phone ----------
  const PCL = "nagham.pclib";
  let pcLib = (() => { try { return JSON.parse(localStorage.getItem(PCL) || "[]"); } catch (_) { return []; } })();
  const pcGetting = new Map();                   // computer id -> percent while it comes to the phone
  const pcHas = (c) => !!(pc && Array.isArray(pc.caps) && pc.caps.includes(c));
  const pcTime = (t) => (t && t < 1e11 ? t * 1000 : t || 0);
  const pcItemUrl = (pid, dl) => pc ? `${pc.url}/api/item/${pid}?k=${encodeURIComponent(pc.key)}${dl ? "&dl=1" : ""}` : "";
  const pcCoverUrl = (pid) => pc ? `${pc.url}/api/cover/${pid}?k=${encodeURIComponent(pc.key)}` : "";
  const pcSynth = (pid) => {
    const p = pcLib.find((x) => x.id === pid); if (!p) return undefined;
    return { id: -pid, kind: p.kind, title: p.title, artist: p.artist, album: p.album, duration: p.duration, cover: p.cover, pcOnly: true };
  };
  // computer id -> phone id, for songs the phone already keeps (taken from the computer, or the same song added before)
  function pcLinks() {
    const m = new Map(), byKey = new Map();
    for (const it of items) { if (it.pc) m.set(it.pc, it.id); else byKey.set(it.kind + "|" + (it.nkey || normKey(it.artist, it.title)), it); }
    for (const p of pcLib) {
      if (m.has(p.id)) continue;
      const it = byKey.get(p.kind + "|" + normKey(p.artist, p.title));
      if (it && Math.abs((it.duration || 0) - (p.duration || 0)) <= 4) m.set(p.id, it.id);
    }
    return m;
  }
  async function pcLibLoad() {
    if (!pcHas("library")) return;
    try {
      const d = await pcJson("/api/library", {}, 20000);
      const next = Array.isArray(d.items) ? d.items : [], txt = JSON.stringify(next);
      if (txt === JSON.stringify(pcLib)) return;   // nothing new: keep the list on screen as it is
      pcLib = next;
      try { localStorage.setItem(PCL, txt); } catch (_) {}
      emit("library");
    } catch (_) { /* asleep or away: keep the list we had */ }
  }
  // keep a song from the computer on the phone, so it plays without the computer or the internet
  async function pcGet(pid) {
    pid = Math.abs(+pid);
    if (!pcHas("library") || pcGetting.has(pid)) return;
    const p = pcLib.find((x) => x.id === pid); if (!p) return;
    pcGetting.set(pid, 0); emit("pcget", { id: -pid, p: 0 });
    try {
      const r = await pcFetch(`/api/item/${pid}?dl=1`, {}, 30 * 60000);
      const total = +r.headers.get("Content-Length") || p.size || 0;
      let blob;
      if (r.body && r.body.getReader && total) {
        const rd = r.body.getReader(), parts = []; let got = 0, last = 0;
        for (;;) {
          const { done: end, value } = await rd.read(); if (end) break;
          parts.push(value); got += value.length;
          const pct = Math.min(99, Math.round(got * 100 / total));
          if (pct !== last) { last = pct; pcGetting.set(pid, pct); emit("pcget", { id: -pid, p: pct }); }
        }
        blob = new Blob(parts, { type: r.headers.get("Content-Type") || "" });
      } else blob = await r.blob();
      const cd = r.headers.get("Content-Disposition") || "", nm = /filename\*=UTF-8''([^;]+)/i.exec(cd);
      const name = nm ? decodeURIComponent(nm[1]) : `${p.title || "song"}.m4a`;
      let cover = null;
      if (p.cover) { try { cover = await (await pcFetch(`/api/cover/${pid}`, {}, 20000)).blob(); } catch (_) {} }
      if (!ready) await readyP;
      const res = await importOne(new File([blob], name, { type: blob.type }), { pc: pid, title: p.title, artist: p.artist, album: p.album, cover });
      pcGetting.delete(pid);
      const got = items.find((x) => x.pc === pid);
      emit("pcget", { id: -pid, done: true, ok: !!got, to: got ? got.id : 0, title: p.title, why: got ? "" : String(res || "") });
    } catch (e) {
      pcGetting.delete(pid);
      emit("pcget", { id: -pid, error: e.why || (e && (e.name === "QuotaExceededError" || /quota/i.test(e.message || "")) ? "مساحة الجوال ما تكفي" : "ما قدرت أنزلها على جوالك") });
    }
    emit("library");
  }
  function remoteState() {
    pcJson("/api/remote", {}, 8000).then((d) => emit("remote", d)).catch((e) => emit("remote", { ok: false, error: e.why }));
  }
  function remoteSend(json) {
    let body = {}; try { body = JSON.parse(json); } catch (_) {}
    pcJson("/api/remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 8000)
      .then((d) => emit("remote", d)).catch((e) => emit("remote", { ok: false, error: e.why }));
  }

  // app.js asks has("search") etc. at the moment of use, so these come and go with the connection
  function plugPc() {
    const N = window.NaghamNative; if (!N) return;
    const caps = pc && Array.isArray(pc.caps) ? pc.caps : [];
    if (pc) Object.assign(N, { search: pcSearch, formats: pcFormats, downloadWith: pcDownload, cancel: pcCancel,
      jobs: () => JSON.stringify(pcJobs), clearJobs: () => { pcJobs = pcJobs.filter((j) => !j.finished); } });
    else { delete N.search; Object.assign(N, { formats, downloadWith: aShellDownload, cancel: () => {}, jobs: () => "[]", clearJobs: () => {} }); }
    // a computer with the newer Nagham Lite splits songs from videos and cuts the 30-second listen
    if (caps.includes("kind")) N.searchKind = pcSearch; else delete N.searchKind;
    if (caps.includes("preview")) Object.assign(N, { preview: pcPreview, previewStop: pcPreviewStop });
    else { if (pvUrl) pcPreviewStop(); delete N.preview; delete N.previewStop; }
    // a computer with Nagham Lite 2.7 keeps every download in its own library and takes the remote
    if (caps.includes("library")) Object.assign(N, { pcGet, pcLibReload: pcLibLoad });
    else { delete N.pcGet; delete N.pcLibReload; }
    if (caps.includes("remote")) Object.assign(N, { remoteState, remote: remoteSend });
    else { delete N.remoteState; delete N.remote; }
  }
  const aShellDownload = (url, mode, fmt, height) => { copy(command(url, mode, +height || 0)); return SAID; };
  document.addEventListener("visibilitychange", () => { if (!document.hidden && pc) { pcCheck(); pcPoll(); } });

  // ---------- lyrics ----------
  const LK = (id) => "nagham.lyr." + id;
  const lyrSet = (o, text, source) => { text = String(text || "").replace(/\r/g, "").trim(); if (!text) return; if (/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(text)) o.synced = text; else o.plain = text; o.source = source; };
  async function lyrics(id) {
    const out = { id, synced: "", plain: "", source: "" };
    try { const c = localStorage.getItem(LK(id)); if (c) { emit("lyrics", { ...JSON.parse(c), id }); return; } } catch (_) {}
    const it = byId(id);
    // a studio copy (slowed or sped up) is left to the app's own search, which stretches the timing to fit
    const studio = it && /\([^()]*(×|معدّلة)[^()]*\)\s*$/.test(it.title || "");
    if (it && it.title && !studio) {
      const get = async (u) => { try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000); const r = await fetch(u, { signal: ctl.signal }); clearTimeout(t); return r.ok ? await r.json() : null; } catch (_) { return null; } };
      const take = (j) => { const sy = j && j.syncedLyrics || "", pl = j && j.plainLyrics || ""; if (!sy && !pl) return false; out.synced = sy; out.plain = pl; out.source = "lrclib"; return true; };
      const e = encodeURIComponent, [artist, t0] = fromTitle(it.title, it.artist || ""), title = cleanTitle(t0).replace(/\s*\.{2,}.*$/, "").trim() || cleanTitle(t0), dur = Math.round(it.duration || 0);
      let ok = false;
      if (artist && dur) ok = take(await get(`https://lrclib.net/api/get?track_name=${e(title)}&artist_name=${e(artist)}&duration=${dur}`));
      if (!ok) {
        const a = await get(`https://lrclib.net/api/search?track_name=${e(title)}${artist ? "&artist_name=" + e(artist) : ""}`);
        let best = null, gap = 1e9;
        // only the same song: its title has to match, not just its length
        for (const j of Array.isArray(a) ? a : []) { if (!sameName(j.trackName, title)) continue; let g = dur ? Math.abs((j.duration || 0) - dur) : 0; if (j.syncedLyrics) g -= 0.5; if (g < gap && (!dur || g < 8)) { best = j; gap = g; } }
        if (best) ok = take(best);
      }
      if (!ok && artist) {
        const a = await get(`https://lrclib.net/api/search?q=${e(title)}`);
        for (const j of Array.isArray(a) ? a : []) if (sameName(j.trackName, title) && (!dur || Math.abs((j.duration || 0) - dur) < 8)) { if (take(j)) { ok = true; break; } }
      }
      if (ok) try { localStorage.setItem(LK(id), JSON.stringify(out)); } catch (_) {}
    }
    emit("lyrics", out);
  }
  // a search he types himself: list LRCLIB's matches, synced ones and the ones close to the song's length first
  const LFOUND = new Map();
  async function lyricsSearch(id, q) {
    // q is the words he typed, or {"q","track","artist"} from the app: then LRCLIB's title and artist fields are tried both ways round too
    let words = q, track = "", artist = "";
    if (String(q).trim().startsWith("{")) { try { const o = JSON.parse(q); words = o.q || ""; track = o.track || ""; artist = o.artist || ""; } catch (_) {} }
    const e = encodeURIComponent, urls = [];
    if (track) { urls.push(`https://lrclib.net/api/search?track_name=${e(track)}${artist ? "&artist_name=" + e(artist) : ""}`); if (artist) urls.push(`https://lrclib.net/api/search?track_name=${e(artist)}&artist_name=${e(track)}`); }
    if (String(words).trim()) urls.push(`https://lrclib.net/api/search?q=${e(words)}`);
    const get = async (u) => { try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000); const r = await fetch(u, { signal: ctl.signal }); clearTimeout(t); return r.ok ? await r.json() : null; } catch (_) { return null; } };
    const got = await Promise.all(urls.map(get));
    if (!got.some(Array.isArray)) { emit("lyricsFound", { id, q, error: "ما قدرت أوصل لموقع الكلمات. تأكد من النت وجرب مرة ثانية" }); return; }
    const seen = new Set(), all = [];
    for (const a of got) for (const j of Array.isArray(a) ? a : []) { if (!(j.syncedLyrics || j.plainLyrics) || seen.has(j.id)) continue; seen.add(j.id); all.push(j); }
    const items = all.slice(0, 40).map((j) => {
      const key = "k" + j.id; LFOUND.set(key, j);
      const first = String(j.plainLyrics || String(j.syncedLyrics || "").replace(/\[[^\]]*\]/g, "")).split("\n").map((x) => x.trim()).find(Boolean) || "";
      return { key, title: j.trackName || "", artist: j.artistName || "", album: j.albumName || "", duration: +j.duration || 0, synced: !!j.syncedLyrics, first: first.slice(0, 60) };
    });
    emit("lyricsFound", { id, q, items });
  }
  function lyricsPick(id, key) {
    const j = LFOUND.get(key);
    if (!j) { emit("lyricsPicked", { id, error: "ابحث مرة ثانية" }); return; }
    const o = { id, synced: j.syncedLyrics || "", plain: j.plainLyrics || "", source: "lrclib" };
    try { localStorage.setItem(LK(id), JSON.stringify(o)); } catch (_) {}
    emit("lyricsPicked", { id, synced: !!o.synced }); emit("lyrics", o);
  }
  function saveLyrics(id, text) {
    if (!String(text || "").trim()) { localStorage.removeItem(LK(id)); return; }
    const o = { id, synced: "", plain: "", source: "pasted" }; lyrSet(o, text, "pasted");
    try { localStorage.setItem(LK(id), JSON.stringify(o)); } catch (_) {}
    emit("lyrics", o);
  }

  // ---------- where the strong beats fall, for the background to pulse with (one byte per 50 ms) ----------
  const BK = (id) => "nagham.beats." + id;
  function beatShape(e) {
    const n = e.length, s = new Float64Array(n), FPS = 20;
    let max = 1; for (const v of e) max = Math.max(max, v);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - FPS), b = Math.min(n - 1, i + FPS / 4);
      let m = 0; for (let k = a; k <= b; k++) m += e[k]; m /= (b - a + 1);
      const rise = i > 0 ? e[i] - e[i - 1] : 0;
      s[i] = (Math.max(0, e[i] - 1.25 * m) + Math.max(0, rise) * 0.6) * Math.sqrt(e[i] / max);
    }
    const sorted = Array.from(s).sort((x, y) => x - y);
    let top = sorted[Math.min(n - 1, Math.floor(n * 0.97))]; if (!(top > 0)) top = sorted[n - 1] > 0 ? sorted[n - 1] : 1;
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const peak = (i === 0 || s[i] >= s[i - 1]) && (i === n - 1 || s[i] >= s[i + 1]) && (i < 2 || s[i] >= s[i - 2]) && (i > n - 3 || s[i] >= s[i + 2]);
      let v = peak ? Math.min(1, s[i] / top) : 0; if (v < 0.25) v = 0;
      out[i] = Math.round(v * 255);
    }
    return out;
  }
  const BEATING = new Set();
  async function beats(id) {
    try {
      const c = localStorage.getItem(BK(id)); if (c) { emit("beats", { id, fps: 20, data: c }); return; }
      const b = blobs.get(id), it = byId(id);
      if (!b || !it || it.kind === "video" || b.size > 80e6 || BEATING.has(id)) { emit("beats", { id, error: true }); return; }
      BEATING.add(id);
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      let ctx = null, rate = 8000;
      for (const r of [8000, 22050]) { try { ctx = new OAC(1, r, r); rate = r; break; } catch (_) { ctx = null; } }
      if (!ctx) throw 0;
      const buf = await b.arrayBuffer();
      const ab = await new Promise((ok, no) => { const p = ctx.decodeAudioData(buf, ok, no); if (p && p.catch) p.catch(no); });
      const ch = [];
      for (let k = 0; k < ab.numberOfChannels; k++) ch.push(ab.getChannelData(k));
      const hop = Math.round(ab.sampleRate / 20), frames = Math.floor(ab.length / hop), e = new Float64Array(frames);
      // low end only (kick and bass): two simple filters at about 150 Hz
      const al = 1 - Math.exp(-2 * Math.PI * 150 / ab.sampleRate);
      let y1 = 0, y2 = 0;
      for (let f = 0; f < frames; f++) {
        let sum = 0;
        for (let k = f * hop, end = k + hop; k < end; k++) {
          let x = 0; for (const c of ch) x += c[k]; x /= ch.length;
          y1 += al * (x - y1); y2 += al * (y1 - y2); sum += y2 * y2;
        }
        e[f] = Math.sqrt(sum / hop) * 32768;
      }
      const env = beatShape(e);
      let bin = ""; for (let k = 0; k < env.length; k++) bin += String.fromCharCode(env[k]);
      const data = btoa(bin);
      try { localStorage.setItem(BK(id), data); } catch (_) {}
      emit("beats", { id, fps: 20, data });
    } catch (_) { emit("beats", { id, error: true }); }
    finally { BEATING.delete(id); }
  }

  // ---------- the bridge app.js talks to ----------
  let readyResolve; const readyP = new Promise((r) => (readyResolve = r));
  window.NaghamNative = {
    ios: true,
    boot: () => JSON.stringify({ settings, engine: { ready: true, label: engineLabel() }, version: VERSION }),
    library: () => JSON.stringify(listing()),
    jobs: () => "[]",
    formats,
    downloadWith: aShellDownload,
    pcState, pcPair, pcForget, pcCheck, scanQR,
    download: (url, mode) => { copy(command(url, mode, 0)); return SAID; },
    copyText: (t) => copy(String(t || "")),
    cancel: () => {}, clearJobs: () => {},
    play: (idsJson, index) => { P.queue = JSON.parse(idsJson); P.qgen++; load(index); },
    setQueue: (idsJson, index) => {
      const nq = JSON.parse(idsJson);
      if (P.id && nq[index] === P.id) { P.queue = nq; P.index = index; P.qgen++; emit("player"); }
      else { P.queue = nq; P.qgen++; load(index); }
    },
    toggle, pause: () => au.pause(), next, prev,
    seek: (sec) => { if (P.id) { if (au.readyState < 1) pendSeek = sec; else au.currentTime = sec; posState(); } },
    skip, jump: (i) => load(i),
    share: (id) => {
      const it = byId(id), b = blobs.get(id);
      if (!it || !b) return "الملف مو موجود.";
      const mimeOf = { m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", flac: "audio/flac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
      const ext = (it.ext || (it.name || "").split(".").pop() || (it.kind === "video" ? "mp4" : "m4a")).toLowerCase();
      const base = [it.artist, it.title].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 120) || "nagham";
      const f = new File([b], `${base}.${ext}`, { type: b.type || it.mime || mimeOf[ext] || "application/octet-stream" });
      if (!navigator.canShare || !navigator.canShare({ files: [f] })) return "جهازك ما يدعم المشاركة من هنا.";
      return navigator.share({ files: [f], title: it.title }).then(() => "ok", (e) => (e && e.name === "AbortError" ? "cancel" : "ما قدرت أفتح المشاركة"));
    },
    sleep, fx: setFx,
    player: () => JSON.stringify({ id: P.id, index: P.index, pos: au.currentTime || 0, dur: isFinite(au.duration) ? au.duration : (byId(P.id)?.duration || 0),
      playing: !!P.id && !au.paused, loading: P.loading, qgen: P.qgen, error: P.error, sleepAt: P.sleepAt, sleepEnd: P.sleepEnd }),
    queue: () => JSON.stringify(P.queue),
    mediaUrl: (id) => urlOf(id),
    remove: (id) => { if (id < 0) return false; if (P.id === id) stopPlayer(); forget(id); removeStored(id).catch(() => {}); localStorage.removeItem(LK(id)); localStorage.removeItem(BK(id)); return true; },
    pickFiles, pickFolder: pickFiles,
    paste: () => (navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText().catch(() => "") : ""),
    setSetting: (k, v) => { settings[k] = v === "true" ? true : v === "false" ? false : v; saveSettings(); },
    setVolume: (v) => { const m = +v < 0.01; au.muted = m; const vd = document.getElementById("media"); if (vd) vd.muted = m; },
    lyrics, saveLyrics, lyricsSearch, lyricsPick, beats,
    load: (k) => localStorage.getItem("nagham." + k),
    save: (k, v) => { try { localStorage.setItem("nagham." + k, v); } catch (_) {} },
    updateEngine: () => {
      emit("engine", { label: engineLabel("أدوّر على تحديث…") });
      if (!swReg) { emit("engine", { label: engineLabel("التحديث يشتغل لما تفتح نَغَم من الشاشة الرئيسية") }); return; }
      swReg.update().then(() => {
        const w = swReg.installing || swReg.waiting;
        emit("engine", { label: engineLabel(w ? "نزل تحديث، يتطبق الحين" : "عندك آخر نسخة") });
      }).catch(() => emit("engine", { label: engineLabel("ما قدرت أتأكد، تأكد من الإنترنت") }));
    },
    engineVersion: () => { storageNote().then((s) => emit("engine", { label: engineLabel(s) })); },
  };
  plugPc(); if (pc) setTimeout(pcCheck, 300);
  loadAll().then(readyResolve).catch(() => { ready = true; readyResolve(); toastMsg("ما قدرت أفتح مكتبة نَغَم في المتصفح."); });
})();
