/* نَغَم لايت · الأندرويد مع كمبيوترك: الربط، مكتبة الكمبيوتر، التنزيل للجوال، والريموت (نفس الآيفون) */
(() => {
  "use strict";
  const A = window.NaghamNative;
  // only the Android app: its bridge comes from Java, and the page is served by the app itself
  if (!A || A.ios || A.win || !/Android/i.test(navigator.userAgent) || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return;
  if (typeof A.pcItems !== "function") return;   // an older app without the native half

  const emit = (n, d) => { if (window.nagham && window.nagham.event) window.nagham.event(n, d == null ? {} : d); };
  const PCK = "nagham.pc", PCL = "nagham.pclib";
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (_) { return d; } };
  let pc = load(PCK, null), pcOnline = null, pcLib = load(PCL, []);
  const getting = new Map();   // computer id -> percent while it comes down

  const pcFetch = async (path, opt = {}, ms = 20000) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(pc.url + path, { ...opt, signal: ctl.signal, headers: { ...(opt.headers || {}), "X-Nagham-Key": pc.key } });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error("key"), { why: "الربط انتهى. اربط كمبيوترك من جديد من الإعدادات" });
      if (!r.ok) throw new Error("http " + r.status);
      return r;
    } catch (e) {
      if (!e.why) e.why = e.name === "AbortError" ? "الكمبيوتر ما رد. تأكد إنه شغال ونَغَم لايت مفتوح فيه" : "ما وصلت لكمبيوترك. تأكد إنه شغال وإن Tailscale شغال في الجوال";
      throw e;
    } finally { clearTimeout(t); }
  };
  const pcJson = async (path, opt, ms) => (await pcFetch(path, opt, ms)).json();
  function parsePair(text) {
    const m = String(text || "").trim().match(/(https?:\/\/[^\s#?]+)[^\s#]*#nagham=([A-Za-z0-9_-]{16,})(?:&n=([^\s&]*))?/);
    if (!m) return null;
    let name = ""; try { name = m[3] ? decodeURIComponent(m[3]) : ""; } catch (_) {}
    return { url: m[1].replace(/\/+$/, ""), key: m[2], name };
  }
  const caps = () => (pc && Array.isArray(pc.caps) ? pc.caps : []);
  const pcHas = (c) => caps().includes(c);
  function pcState() { return JSON.stringify(pc ? { on: true, name: pc.name || "كمبيوترك", online: pcOnline } : { on: false }); }
  async function pcCheck() {
    if (!pc) { pcOnline = null; emit("pc", JSON.parse(pcState())); return; }
    try {
      const h = await pcJson("/api/hello", {}, 8000); pcOnline = true;
      const c = Array.isArray(h.caps) ? h.caps : [];
      if ((h.name && h.name !== pc.name) || String(c) !== String(pc.caps || [])) { if (h.name) pc.name = h.name; pc.caps = c; save(); }
      pcLibLoad();
    } catch (e) { pcOnline = false; }
    emit("pc", JSON.parse(pcState()));
  }
  const save = () => { try { localStorage.setItem(PCK, JSON.stringify(pc)); } catch (_) {} };
  async function pcPair(text) {
    const p = parsePair(text);
    if (!p) { emit("pc", { on: !!pc, error: "هذا مو رابط ربط نَغَم. خذه من نَغَم لايت في الكمبيوتر، من الإعدادات › ربط الجوال" }); return; }
    const old = pc; pc = p;
    try {
      const h = await pcJson("/api/hello", {}, 10000);
      pc.name = h.name || p.name || "كمبيوترك"; pc.caps = Array.isArray(h.caps) ? h.caps : [];
      save(); pcOnline = true;
      emit("pc", { ...JSON.parse(pcState()), paired: true });
      pcLibLoad();
    } catch (e) { pc = old; emit("pc", { on: !!pc, error: e.why }); }
  }
  function pcForget() {
    pc = null; pcOnline = null; pcLib = []; getting.clear();
    try { localStorage.removeItem(PCK); localStorage.removeItem(PCL); } catch (_) {}
    try { A.pcItems("[]"); } catch (_) {}
    emit("pc", { on: false }); emit("library");
  }

  // ---------- the computer's library ----------
  const pcTime = (t) => (t && t < 1e11 ? t * 1000 : t || 0);
  const pcItemUrl = (pid, dl) => (pc ? `${pc.url}/api/item/${pid}?k=${encodeURIComponent(pc.key)}${dl ? "&dl=1" : ""}` : "");
  const pcCoverUrl = (pid) => (pc ? `${pc.url}/api/cover/${pid}?k=${encodeURIComponent(pc.key)}` : "");
  const norm = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/\b(feat|ft)\.?\b.*/, "").replace(/[^\p{L}\p{N}]+/gu, "");
  const key = (kind, a, t) => (kind === "video" ? "v" : "a") + "|" + norm(a) + "|" + norm(t);
  async function pcLibLoad() {
    if (!pcHas("library")) return;
    try {
      const d = await pcJson("/api/library", {}, 20000);
      const next = Array.isArray(d.items) ? d.items : [], txt = JSON.stringify(next);
      if (txt === JSON.stringify(pcLib)) return;
      pcLib = next;
      try { localStorage.setItem(PCL, txt); } catch (_) {}
      emit("library");
    } catch (_) { /* asleep or away: keep the list we had */ }
  }
  let regSig = "";
  function library() {
    const raw = A.library();
    if (!pc || !pcHas("library") || !pcLib.length) { if (regSig) { regSig = ""; A.pcItems("[]"); } return raw; }
    let d; try { d = JSON.parse(raw); } catch (_) { return raw; }
    const items = Array.isArray(d.items) ? d.items : [];
    const links = new Map(), byKey = new Map();
    for (const it of items) {
      const m = /^pc:(\d+)$/.exec(it.source || "");
      if (m) links.set(+m[1], it.id); else byKey.set(key(it.kind, it.artist, it.title), it);
    }
    for (const p of pcLib) {
      if (links.has(p.id)) continue;
      const it = byKey.get(key(p.kind, p.artist, p.title));
      if (it && Math.abs((it.duration || 0) - (p.duration || 0)) <= 4) links.set(p.id, it.id);
    }
    const onPhone = new Map([...links].map(([p, ph]) => [ph, p]));
    for (const o of items) if (onPhone.has(o.id)) { o.loc = "ok"; o.pcId = onPhone.get(o.id); }
    const reg = [];
    for (const p of pcLib) {
      if (links.has(p.id)) continue;
      const g = getting.get(p.id), cover = p.cover ? pcCoverUrl(p.id) : "";
      items.push({ id: -p.id, kind: p.kind, title: p.title, artist: p.artist, album: p.album, duration: p.duration, quality: p.quality,
        lossless: p.lossless, size: p.size, added: pcTime(p.added), cover, pcOnly: true, loc: g != null ? "ing" : "dl", prog: g || 0, pcId: p.id, plays: 0, played: 0 });
      reg.push({ id: -p.id, url: pcItemUrl(p.id), cover, kind: p.kind, title: p.title, artist: p.artist, album: p.album, duration: p.duration, quality: p.quality || "" });
    }
    const sig = JSON.stringify(reg);
    if (sig !== regSig) { regSig = sig; A.pcItems(sig); }
    d.items = items;
    return JSON.stringify(d);
  }
  function pcGet(id) {
    const pid = Math.abs(+id);
    if (!pcHas("library") || getting.has(pid)) return;
    const p = pcLib.find((x) => x.id === pid); if (!p) return;
    getting.set(pid, 0);
    A.pcFetch(pid, pcItemUrl(pid, true), p.cover ? pcCoverUrl(pid) : "", p.title || "", p.artist || "", p.album || "");
  }
  function remoteState() {
    pcJson("/api/remote", {}, 8000).then((d) => emit("remote", d)).catch((e) => emit("remote", { ok: false, error: e.why }));
  }
  function remote(json) {
    let body = {}; try { body = JSON.parse(json); } catch (_) {}
    pcJson("/api/remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, 8000)
      .then((d) => emit("remote", d)).catch((e) => emit("remote", { ok: false, error: e.why }));
  }

  // what the app asks for: the phone's own methods, plus these. has("remote") etc. follow the computer's abilities.
  const always = { pcState, pcCheck, pcPair, pcForget, library, android: true,
    mediaUrl: (id) => (+id < 0 ? pcItemUrl(-id) : A.mediaUrl(id)) };
  const extra = (k) => {
    if (k in always) return always[k];
    if (k === "pcGet" || k === "pcLibReload") return pcHas("library") ? (k === "pcGet" ? pcGet : pcLibLoad) : undefined;
    if (k === "remoteState" || k === "remote") return pcHas("remote") ? (k === "remote" ? remote : remoteState) : undefined;
    return null;
  };
  window.NaghamWrap = new Proxy({}, {
    get(_, k) {
      if (typeof k !== "string") return undefined;
      const x = extra(k);
      if (x !== null) return x;
      const v = A[k];
      return typeof v === "function" ? v.bind(A) : v;
    },
    has(_, k) { const x = extra(k); return x !== null ? x !== undefined : k in A; },
  });

  // follow the native download's progress, and take a pairing link handed over from the computer's page
  function hook() {
    const n = window.nagham; if (!n || n.__andpc || typeof n.event !== "function") return;
    const ev = n.event.bind(n);
    n.event = (name, d) => {
      if (name === "pcget" && d) { const pid = Math.abs(+d.id); if (d.done || d.error) getting.delete(pid); else if (d.p != null) getting.set(pid, d.p); }
      if (name === "pairlink") { takePair(); return; }
      return ev(name, d);
    };
    n.__andpc = true;
    takePair();
    if (pc) pcCheck();
  }
  function takePair() { let s = ""; try { s = A.takePair(); } catch (_) {} if (s) pcPair(s); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hook); else setTimeout(hook, 0);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && pc) pcCheck(); });
})();
