/* نَغَم لايت ٢ · الواجهة (أندرويد، ويندوز، آيفون) */
(() => {
  "use strict";
  const N = window.NaghamWrap || window.NaghamNative;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const has = (k) => typeof N[k] === "function";

  // ---------- helpers ----------
  const J = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (_) { return d; } };
  const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const AR = (x) => String(x).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
  const TINTS = ["#7A4B2A", "#5A2230", "#2F4A44", "#3A3F55", "#6B5A2E", "#4B3523", "#45503A", "#3B3340"];
  const hash = (t) => { let h = 0; for (const c of t || "") h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  const tint = (t) => TINTS[hash(t) % TINTS.length];
  const letter = (t) => (t || "؟").trim().charAt(0) || "؟";
  const artStyle = (it) => it && it.cover ? `background-image:url('${it.cover}')` : `background-color:${tint(it ? (it.artist || it.title) : "")}`;
  const artInner = (it) => it && it.cover ? "" : esc(letter(it && it.title));
  const icon = (id) => `<svg><use href="#i-${id}"/></svg>`;
  const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (_) {} };
  const songs = (n) => n === 1 ? "أغنية وحدة" : n === 2 ? "أغنيتين" : `${AR(n)} ${n >= 3 && n <= 10 ? "أغاني" : "أغنية"}`;
  let toastT;
  const toast = (msg, ms = 3200) => { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms); };
  const summaryText = (r) => {
    const p = [];
    if (r.added) p.push(`انضاف ${AR(r.added)}`);
    if (r.replaced) p.push(`${AR(r.replaced)} بجودة أعلى حلّت محل القديم`);
    if (r.duplicate) p.push(`تجاهلت ${AR(r.duplicate)} مكررة`);
    if (r.skipped) p.push(`${AR(r.skipped)} مو ملف صوت أو فيديو`);
    if (r.error) p.push(`${AR(r.error)} ما قدرت أقراها`);
    return p.join("، ") || "ما فيه شي جديد";
  };

  // ---------- state ----------
  const S = { items: [], byId: new Map(), settings: {}, engine: {}, folders: {}, tab: "lib", chip: 0, ps: {}, queue: [], qi: -1, cur: null,
    mode: "audio", from: "كل الأغاني", jobs: [], seenDone: new Set(), list: null, overlays: [], pal: new Map(), q: "" };
  let DESK = false;   // wide screens (iPad): sidebar, song columns, bottom bar
  const byId = (id) => S.byId.get(id);

  // his own things: favourites, playlists, studio settings, presets, choices
  const D = { fav: [], lists: [], fx: {}, presets: [], prefs: { shuffle: false, repeat: 0, lOff: 0, lSize: 28, bgMove: true, bgPulse: true }, resume: {}, lyrRate: {} };
  const loadData = () => {
    let raw = has("load") ? N.load("data") : null;
    if (!raw) { try { raw = localStorage.getItem("nagham.data"); } catch (_) {} }
    const d = J(raw, {});
    for (const k of Object.keys(D)) if (d[k] != null) D[k] = k === "prefs" ? { ...D.prefs, ...d[k] } : d[k];
  };
  let saveT = 0;
  const saveData = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const s = JSON.stringify(D);
      if (has("save")) N.save("data", s); else { try { localStorage.setItem("nagham.data", s); } catch (_) {} }
    }, 250);
  };
  const isFav = (id) => D.fav.includes(id);
  const setFav = (id, on) => { D.fav = D.fav.filter((x) => x !== id); if (on) D.fav.unshift(id); saveData(); };

  // ---------- smart shuffle: never the same artist twice in a row ----------
  function smartShuffle(ids, keepFirst) {
    const pool = ids.slice();
    const out = [];
    if (keepFirst != null && pool.includes(keepFirst)) { out.push(keepFirst); pool.splice(pool.indexOf(keepFirst), 1); }
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const art = (id) => (byId(id)?.artist || "").trim();
    while (pool.length) {
      const last = out.length ? art(out[out.length - 1]) : null;
      let k = pool.findIndex((id) => !last || art(id) !== last);
      if (k < 0) k = 0;
      out.push(pool.splice(k, 1)[0]);
    }
    return out;
  }

  // ---------- smart lists ----------
  const DAY = 86400;
  function smartLists() {
    const now = Date.now() / 1000, audio = S.items.filter((i) => i.kind === "audio");
    const L = [];
    const most = audio.filter((i) => i.plays > 0).sort((a, b) => b.plays - a.plays || b.played - a.played).slice(0, 50);
    L.push({ id: "s:most", name: "الأكثر تشغيلًا", icon: "fire", items: most.map((i) => i.id), note: most.length ? "تتحدث كل ما تسمع" : "تتعبى أول ما تسمع" });
    const recent = audio.slice().sort((a, b) => b.added - a.added).slice(0, 50);
    L.push({ id: "s:new", name: "أضيفت مؤخرًا", icon: "new", items: recent.map((i) => i.id), note: "آخر ٥٠ أغنية" });
    const old = audio.filter((i) => !i.played || now - i.played > 14 * DAY).sort((a, b) => (a.played || 0) - (b.played || 0) || a.added - b.added).slice(0, 50);
    L.push({ id: "s:old", name: "ما سمعتها من زمان", icon: "clock", items: old.map((i) => i.id), note: "ما تشغّلت من أسبوعين أو أكثر" });
    const fxIds = Object.keys(D.fx).map(Number).filter((id) => byId(id) && !isPlain(D.fx[id]));
    L.push({ id: "s:fx", name: "بإعدادات الاستوديو", icon: "studio", items: fxIds, note: "الأغاني اللي عدّلتها" });
    const arts = new Map();
    for (const i of audio) { const a = (i.artist || "").trim(); if (!a) continue; arts.set(a, (arts.get(a) || 0) + 1); }
    [...arts.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .forEach(([a]) => L.push(artistList(a)));
    return L;
  }
  const artistList = (a) => ({ id: "a:" + a, name: a, icon: "user", artist: true, items: S.items.filter((i) => i.kind === "audio" && (i.artist || "").trim() === a).map((i) => i.id) });
  const listById = (id) => {
    if (id === "fav") return { id, name: "المفضلة", icon: "heart", items: D.fav.filter((x) => byId(x)) };
    if (id.startsWith("a:")) return artistList(id.slice(2));
    if (id.startsWith("s:")) return smartLists().find((l) => l.id === id);
    const l = D.lists.find((x) => x.id === id);
    return l ? { ...l, items: l.items.filter((x) => byId(x)), custom: true } : null;
  };

  // ---------- library ----------
  function loadLibrary() {
    const d = J(N.library(), {});
    S.items = (d.items || []).map((i) => ({ plays: 0, played: 0, ...i }));
    S.byId = new Map(S.items.map((i) => [i.id, i]));
    movePcIds();
    renderLib();
    if (S.list) renderList();
    if ($("#o-search").classList.contains("on")) renderSearch();
  }

  // a computer song that came down to the phone gets the phone's id: its heart, lists and studio setting go with it
  function movePcIds() {
    const to = new Map();
    for (const it of S.items) if (it.id > 0 && it.pcId) to.set(-it.pcId, it.id);
    if (!to.size) return;
    let moved = false;
    const mv = (x) => { if (x < 0 && !S.byId.has(x) && to.has(x)) { moved = true; return to.get(x); } return x; };
    D.fav = [...new Set(D.fav.map(mv))];
    D.lists.forEach((l) => { l.items = [...new Set(l.items.map(mv))]; });
    for (const k of Object.keys(D.fx)) { const n = +k, m = mv(n); if (m !== n) { if (!D.fx[m]) D.fx[m] = D.fx[k]; delete D.fx[k]; } }
    if (moved) saveData();
  }
  const pcLibOn = () => S.items.some((i) => i.loc);
  // ✓ on the phone, a download button for a song that is only on the computer, a ring while it comes down
  const locHtml = (it) => !it.loc ? ""
    : it.loc === "ok" ? `<span class="loc ok" aria-label="على جوالك">${icon("check")}</span>`
    : it.loc === "ing" ? `<span class="loc ing" style="--p:${Math.round(it.prog || 0)}%" aria-label="ينزل لجوالك"><i></i></span>`
    : `<button class="loc dl pr" data-get="${it.id}" aria-label="نزّلها على جوالك">${icon("dl")}</button>`;
  function getToPhone(id) {
    const it = byId(id); if (!it || !it.pcOnly || !has("pcGet")) return;
    it.loc = "ing"; it.prog = 0; setLoc(id, 0);
    buzz(); N.pcGet(id);
  }
  function setLoc(id, p) {
    $$(`.row[data-id="${id}"] .loc`).forEach((el) => { el.outerHTML = locHtml({ loc: "ing", prog: p, id }); });
  }
  function onPcGet(d) {
    const it = byId(d.id);
    if (d.p != null && !d.done && !d.error) { if (it) { it.loc = "ing"; it.prog = d.p; } setLoc(d.id, d.p); return; }
    if (d.done) toast(d.ok ? `نزلت «${d.title || "الأغنية"}» على جوالك، وتشتغل بدون نت` : d.why === "duplicate" ? "هذي موجودة في جوالك من قبل" : "ما قدرت أضيفها لجوالك", 4200);
    else if (d.error) toast(d.error, 5000);
  }
  function lpcHtml() {
    const pc = has("pcState") ? J(N.pcState(), {}) : {};
    const ph = !!D.prefs.onPhone;
    return `<div class="lpc"><span class="dot${pc.online === false ? " off" : ""}"></span><span class="t">مكتبة <b>${esc(pc.name || "الكمبيوتر")}</b></span>
      ${has("remoteState") ? `<button class="rmb pr" id="rmOpen" aria-label="تحكم باللي يشتغل على الكمبيوتر">${icon("play")}</button>` : ""}
      <span class="seg" role="tablist"><button class="pr${ph ? "" : " on"}" role="tab" aria-selected="${!ph}" data-lpc="0">الكل</button><button class="pr${ph ? " on" : ""}" role="tab" aria-selected="${ph}" data-lpc="1">على جوالي</button></span></div>`;
  }

  const CHIPS = ["الكل", "أغاني", "فيديو", "المفضلة", "القوائم"];
  function renderChips() {
    $("#chips").innerHTML = CHIPS.map((t, i) => `<button class="chip pr${S.chip === i ? " on" : ""}" role="tab" aria-selected="${S.chip === i}" data-chip="${i}">${t}</button>`).join("");
  }
  $("#libBody").addEventListener("click", (e) => {
    const b = e.target.closest("[data-lpc]");
    if (b) { D.prefs.onPhone = b.dataset.lpc === "1"; saveData(); renderLib(); return; }
    if (e.target.closest("#rmOpen")) { openRemote(); return; }
    if (e.target.closest("#lnOk")) { D.prefs.lpcSeen = true; saveData(); const n = $(".lnote"); if (n) n.remove(); }
  });
  $("#chips").addEventListener("click", (e) => { const b = e.target.closest("[data-chip]"); if (!b) return; S.chip = +b.dataset.chip; renderChips(); renderLib(); $("#p-lib").scrollTop = 0; });

  const rowHtml = (it, opts = {}) => DESK && !opts.handle ? deskRow(it) : rowPhone(it, opts);
  const rowPhone = (it, opts = {}) => `
    <div class="row${S.cur && S.cur.id === it.id ? " cur" : ""}" data-id="${it.id}" role="button" tabindex="0">
      <div class="art" style="${artStyle(it)}">${artInner(it)}<span class="eqw" aria-hidden="true"><i></i><i></i><i></i></span></div>
      <div class="tx"><div class="ti t" dir="auto">${esc(it.title)}</div><div class="su t" dir="auto">${esc(it.artist || "غير معروف")}${it.album ? " · " + esc(it.album) : ""}</div></div>
      <button class="fav pr${isFav(it.id) ? " on" : ""}" data-fav="${it.id}" aria-label="${isFav(it.id) ? "شيل من المفضلة" : "أضف للمفضلة"}"><span>${icon("heart")}</span></button>
      ${locHtml(it)}${opts.handle ? `<span class="handle" data-handle aria-label="اسحب للترتيب">${icon("grip")}</span>` : `<div class="meta"><span>${fmt(it.duration)}</span><b>${it.kind === "video" ? esc(it.quality || "فيديو") : esc(it.quality)}</b></div>`}
    </div>`;

  let renderTok = 0;
  function renderRows(box, list, opts) {
    const tok = ++renderTok;
    box.innerHTML = "";
    let i = 0;
    const chunk = () => {
      if (tok !== renderTok) return;
      box.insertAdjacentHTML("beforeend", list.slice(i, i + 120).map((it) => rowHtml(it, opts)).join(""));
      i += 120;
      if (i < list.length) setTimeout(chunk, 16);
    };
    chunk();
  }

  let viewList = [];
  function renderLib() {
    const body = $("#libBody");
    if (S.chip === 4) { renderPlaylists(body); return; }
    const lpc = pcLibOn(), bar = lpc ? lpcHtml() : "";
    document.body.classList.toggle("hasloc", lpc);
    let all = S.items.slice().sort((a, b) => b.added - a.added);
    if (lpc && D.prefs.onPhone) all = all.filter((i) => !i.pcOnly);
    const sets = [all, all.filter((i) => i.kind === "audio"), all.filter((i) => i.kind === "video"), D.fav.map(byId).filter(Boolean)];
    const titles = ["كل الأغاني", "الأغاني", "الفيديوهات", "المفضلة"];
    viewList = sets[S.chip];
    S.viewName = titles[S.chip];
    if (!S.items.length) {
      body.innerHTML = bar + `<div class="empty"><b>مكتبتك فاضية</b>حمّل من تبويب التنزيل، أو أضف ملفات من الجوال من الإعدادات.</div>`;
      return;
    }
    if (!viewList.length) {
      body.innerHTML = bar + (lpc && D.prefs.onPhone && S.chip !== 3 ? `<div class="empty"><b>ما فيه شي على جوالك بعد</b>اضغط زر التحميل جنب أي أغنية في «الكل» وتنزل على جوالك.</div>` : "") + (lpc && D.prefs.onPhone && S.chip !== 3 ? "" : S.chip === 3 ? `<div class="empty"><b>ما فيه مفضلة بعد</b>اضغط القلب جنب أي أغنية وتجي هنا.</div>` : `<div class="empty">ما فيه شي هنا بعد.</div>`);
      return;
    }
    const cnt = S.chip === 2 ? `${AR(viewList.length)} مقطع` : songs(viewList.length);
    const note = lpc && !D.prefs.onPhone && viewList.some((i) => i.loc) && !D.prefs.lpcSeen
      ? `<p class="lnote">أغانيك كلها محفوظة في كمبيوترك. اللي عليها ✓ موجودة في جوالك وتشتغل بدون نت، والباقي تشتغل من الكمبيوتر أو تنزلها بزر التحميل.<button class="pr" id="lnOk">فهمت</button></p>` : "";
    body.innerHTML = `${bar}<div class="sec"><h2>${titles[S.chip]}</h2><span>${cnt}</span></div>${DESK ? deskHead() : ""}<div class="rows" id="libRows"></div>${note}`;
    renderRows($("#libRows"), viewList);
  }

  // playlists page
  const mosaic = (ids, cls = "") => {
    const its = ids.map(byId).filter(Boolean).slice(0, 4);
    if (!its.length) return `<div class="mosaic none ${cls}">${icon("music")}</div>`;
    if (its.length < 4) return `<div class="mosaic one ${cls}"><i style="${artStyle(its[0])}">${artInner(its[0])}</i></div>`;
    return `<div class="mosaic ${cls}">${its.map((it) => `<i style="${artStyle(it)}">${artInner(it)}</i>`).join("")}</div>`;
  };
  let newListId = null;
  function renderPlaylists(body) {
    const fav = D.fav.filter((x) => byId(x));
    const smart = smartLists();
    body.innerHTML = `
      <button class="favcard pr" data-list="fav"><span class="hic">${icon("heart").replace("<svg>", '<svg style="width:26px;height:26px;fill:currentColor">')}</span><span class="tx"><b>المفضلة</b><span>${songs(fav.length)}</span></span></button>
      <div class="sec"><h2>قوائمي</h2><span>${AR(D.lists.length)}</span></div>
      <div class="grid">
        <button class="newbtn pr" id="newList">${icon("plus").replace("<svg>", '<svg style="width:28px;height:28px">')}قائمة جديدة</button>
        ${D.lists.map((l) => `<button class="pcard pr${l.id === newListId ? " new" : ""}" data-list="${l.id}">${mosaic(l.items)}<b class="t">${esc(l.name)}</b><span>${songs(l.items.filter((x) => byId(x)).length)}</span></button>`).join("")}
      </div>
      <div class="sec"><h2>قوائم ذكية</h2><span>تترتب لحالها</span></div>
      <div class="smart">${smart.map((l) => `<button class="srow pr" data-list="${esc(l.id)}"><span class="sic">${icon(l.icon)}</span><span class="tx"><b class="t">${esc(l.name)}</b><span>${songs(l.items.length)}${l.note ? " · " + l.note : ""}</span></span><span class="badge-auto">تلقائي</span></button>`).join("")}</div>`;
    newListId = null;
  }
  document.addEventListener("click", (e) => {
    const l = e.target.closest("[data-list]"); if (l) { openList(l.dataset.list); return; }
    if (e.target.closest("#newList")) newListSheet();
  });

  function newListSheet(addId) {
    openSheet(`<h3>قائمة جديدة</h3><input class="field" id="nlName" maxlength="40" placeholder="اسم القائمة، مثل سهرة الخميس"><button class="solid pr" id="nlOk">أنشئ</button><button class="soft pr" data-x>إلغاء</button>`);
    setTimeout(() => { const f = $("#nlName"); f && f.focus(); }, 300);
    const ok = () => {
      const name = $("#nlName").value.trim(); if (!name) { $("#nlName").focus(); return; }
      const l = { id: "l" + Date.now().toString(36), name, items: addId != null ? [addId] : [], created: Date.now() };
      D.lists.unshift(l); newListId = l.id; saveData(); closeSheet();
      toast(addId != null ? `انضافت لـ«${name}»` : `انعملت «${name}». أضف لها من زر القائمة في المشغل أو بالضغط المطوّل على أي أغنية`, 4200);
      if (S.tab === "lib" && S.chip === 4) renderLib();
    };
    $("#nlOk").onclick = ok;
    $("#nlName").onkeydown = (e) => { if (e.key === "Enter") ok(); };
  }

  // ---------- list page ----------
  function openList(id) {
    S.list = id;
    pushOv("o-list");
    renderList();
    $("#o-list").scrollTop = 0;
  }
  function renderList() {
    const L = listById(S.list);
    if (!L) { closeOv(); return; }
    const its = L.items.map(byId).filter(Boolean);
    const total = its.reduce((s, i) => s + (i.duration || 0), 0);
    const first = its.find((i) => i.cover) || its[0];
    $("#o-list").style.setProperty("--plc", first ? (S.pal.get(first.id)?.[0] || tint(first.artist || first.title)) : "#3A2A14");
    $("#listBody").innerHTML = `
      <div class="plhead">${mosaic(L.items)}<h2 class="t" style="max-width:100%">${esc(L.name)}</h2><p>${songs(its.length)}${total ? " · " + AR(Math.round(total / 60)) + " دقيقة" : ""}${L.custom ? "" : " · تتحدث تلقائي"}</p>
        <div class="plbtns"><button class="a pr" id="lpPlay">${icon("play").replace("<svg>", '<svg style="width:18px;height:18px">')}تشغيل</button><button class="b pr${D.prefs.shuffle ? " on" : ""}" id="lpShuf">${icon("shuffle").replace("<svg>", '<svg style="width:18px;height:18px">')}عشوائي ذكي</button></div></div>
      ${D.prefs.shuffle ? `<p class="note">العشوائي الذكي ما يحط نفس الفنان ورا بعض</p>` : ""}
      ${its.length ? `${DESK && !L.custom ? deskHead() : ""}<div class="rows" id="listRows"></div>` : `<div class="empty">${L.custom ? "القائمة فاضية. أضف لها من زر القائمة في المشغل أو بالضغط المطوّل على أي أغنية." : "ما فيه أغاني هنا بعد."}</div>`}`;
    if (its.length) renderRows($("#listRows"), its, { handle: L.custom });
    $("#lpPlay").onclick = () => { if (its.length) startQueue(its.map((i) => i.id), D.prefs.shuffle ? null : its[0].id, L.name); };
    $("#lpShuf").onclick = () => { D.prefs.shuffle = !D.prefs.shuffle; saveData(); renderList(); syncShuf(); if (D.prefs.shuffle && its.length) startQueue(its.map((i) => i.id), null, L.name); };
  }
  $("#listMore").addEventListener("click", () => {
    const L = listById(S.list); if (!L) return;
    const ids = L.items.filter((x) => byId(x));
    const custom = D.lists.find((x) => x.id === S.list);
    openSheet(`<h3>${esc(L.name)}</h3>
      ${ids.length ? `<button class="opt" data-a="shuf">${icon("shuffle")}<span class="flex">شغّلها عشوائي ذكي</span></button>
      <button class="opt" data-a="next">${icon("queue")}<span class="flex">شغّلها بعد الأغنية الحالية</span></button>` : ""}
      ${custom ? `<button class="opt" data-a="ren">${icon("pen")}<span class="flex">غيّر الاسم</span></button>
      <button class="opt danger" data-a="del">${icon("trash")}<span class="flex">احذف القائمة</span></button><p>حذف القائمة ما يحذف الأغاني من جهازك.</p>`
      : ids.length ? `<button class="opt" data-a="copy">${icon("plus")}<span class="flex">احفظها كقائمة خاصة فيني</span></button><p>القوائم الذكية تتحدث لحالها. النسخة الخاصة تثبت مثل ما هي وتقدر ترتبها.</p>` : ""}`);
    $("#sheet").onclick = (e) => {
      const a = e.target.closest("[data-a]"); if (!a) return;
      const act = a.dataset.a;
      if (act === "shuf") { closeSheet(); startQueue(smartShuffle(ids.slice()), null, L.name); return; }
      if (act === "next") { closeSheet(); playNext(ids, L.name); return; }
      if (act === "copy") {
        const nl = { id: "l" + Date.now().toString(36), name: L.name, items: ids.slice(), created: Date.now() };
        D.lists.unshift(nl); saveData(); closeSheet(); toast(`انحفظت «${L.name}» في قوائمك`); renderLib(); return;
      }
      if (act === "ren") {
        openSheet(`<h3>اسم جديد</h3><input class="field" id="rnName" maxlength="40" value="${esc(custom.name)}"><button class="solid pr" id="rnOk">احفظ</button>`);
        $("#rnOk").onclick = () => { const v = $("#rnName").value.trim(); if (v) { custom.name = v; saveData(); } closeSheet(); renderList(); };
      } else if (act === "del") {
        openSheet(`<h3>أحذف «${esc(custom.name)}»؟</h3><p>الأغاني تبقى في مكتبتك.</p><button class="solid pr" id="dlOk">احذف القائمة</button><button class="soft pr" data-x>لا، خلّها</button>`);
        $("#dlOk").onclick = () => { D.lists = D.lists.filter((x) => x.id !== custom.id); saveData(); closeSheet(); closeOv(); renderLib(); toast("انحذفت القائمة"); };
      }
    };
  });
  function playNext(ids, from) {
    if (!S.cur || S.mode !== "audio" || !S.queue.length) { startQueue(ids, ids[0], from); return; }
    const add = ids.filter((x) => x !== S.cur.id);
    const q = S.queue.filter((x) => !add.includes(x));
    const at = q.indexOf(S.cur.id);
    q.splice(at + 1, 0, ...add);
    S.queue = q; S.qi = at;
    if (has("setQueue")) N.setQueue(JSON.stringify(q), at);
    toast(`بتشتغل بعد هذي الأغنية (${AR(add.length)})`);
  }

  // drag to reorder inside a custom list
  let rd = null;
  document.addEventListener("pointerdown", (e) => {
    const h = e.target.closest("[data-handle]"); if (!h) return;
    const row = h.closest(".row"), box = row.parentElement;
    e.preventDefault();
    h.setPointerCapture(e.pointerId);
    rd = { row, box, h, y0: e.clientY, rh: row.offsetHeight, start: [...box.children].indexOf(row) };
    row.classList.add("dragging"); buzz();
  });
  document.addEventListener("pointermove", (e) => {
    if (!rd) return;
    const dy = e.clientY - rd.y0;
    rd.row.style.transform = `translateY(${dy}px)`;
    const kids = [...rd.box.children], idx = kids.indexOf(rd.row);
    const want = Math.max(0, Math.min(kids.length - 1, rd.start + Math.round(dy / rd.rh)));
    if (want !== idx) {
      const ref = want > idx ? kids[want].nextSibling : kids[want];
      rd.box.insertBefore(rd.row, ref);
      rd.y0 += (want - idx) * rd.rh; rd.start = want;
      rd.row.style.transform = `translateY(${e.clientY - rd.y0}px)`;
      buzz();
    }
  });
  const endReorder = () => {
    if (!rd) return;
    rd.row.style.transform = ""; rd.row.classList.remove("dragging");
    const L = D.lists.find((x) => x.id === S.list);
    if (L) { const order = $$(".row", rd.box).map((r) => +r.dataset.id); L.items = order.concat(L.items.filter((x) => !order.includes(x))); saveData(); }
    rd = null;
  };
  document.addEventListener("pointerup", endReorder);
  document.addEventListener("pointercancel", endReorder);

  // ---------- search ----------
  $("#openSearch").addEventListener("click", () => { pushOv("o-search"); renderSearch(); setTimeout(() => $("#q").focus(), 250); });
  $("#q").addEventListener("input", (e) => { S.q = e.target.value; renderSearch(); });
  const norm = (s) => String(s || "").toLowerCase().normalize("NFKC").replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
  function renderSearch() {
    const q = norm(S.q.trim());
    const box = $("#sres");
    if (!q) { box.innerHTML = `<div class="empty">دوّر على أغنية أو فنان أو قائمة، بالعربي أو الإنجليزي.</div>`; return; }
    const hits = S.items.filter((i) => norm(`${i.title} ${i.artist} ${i.album}`).includes(q));
    const arts = new Map();
    for (const i of S.items) { const a = (i.artist || "").trim(); if (a && norm(a).includes(q) && !arts.has(a)) arts.set(a, i); }
    const lists = [...D.lists.map((l) => ({ id: l.id, name: l.name, items: l.items })), ...smartLists().filter((l) => !l.artist)].filter((l) => norm(l.name).includes(q));
    let h = "";
    if (arts.size) h += `<div class="sec"><h2>الفنانين</h2></div><div class="achips">${[...arts.entries()].slice(0, 20).map(([a, it]) => `<button class="achip pr" data-list="a:${esc(a)}"><span class="art" style="${artStyle(it)}">${it.cover ? "" : esc(letter(a))}</span><span>${esc(a)}</span></button>`).join("")}</div>`;
    if (lists.length) h += `<div class="sec"><h2>القوائم</h2></div><div class="smart">${lists.map((l) => `<button class="srow pr" data-list="${esc(l.id)}"><span class="sic">${icon("music")}</span><span class="tx"><b class="t">${esc(l.name)}</b><span>${songs(l.items.filter((x) => byId(x)).length)}</span></span></button>`).join("")}</div>`;
    if (hits.length) h += `<div class="sec"><h2>الأغاني والفيديوهات</h2><span>${AR(hits.length)}</span></div><div class="rows" id="sRows"></div>`;
    if (!h) h = `<div class="empty">ما لقيت شي بهالاسم.</div>`;
    box.innerHTML = h;
    S.searchHits = hits;
    if (hits.length) renderRows($("#sRows"), hits.slice(0, 200));
  }

  // ---------- rows: tap plays, heart toggles, long press opens options ----------
  let pressT = 0, pressed = null, longFired = false;
  document.addEventListener("pointerdown", (e) => {
    const r = e.target.closest(".row"); if (!r || e.button > 0 || e.target.closest("[data-fav],[data-handle]")) return;
    longFired = false; pressed = { x: e.clientX, y: e.clientY };
    clearTimeout(pressT);
    pressT = setTimeout(() => { longFired = true; buzz(); itemSheet(+r.dataset.id); }, 500);
  });
  const cancelPress = (e) => { if (!pressed) return; if (e.type === "pointermove" && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 10) return; clearTimeout(pressT); pressed = null; };
  document.addEventListener("pointermove", cancelPress, { passive: true });
  document.addEventListener("pointerup", cancelPress);
  document.addEventListener("pointercancel", cancelPress);
  document.addEventListener("contextmenu", (e) => {
    const r = e.target.closest(".row"); if (!r) return;
    e.preventDefault();
    if (N.win && r.dataset.id) { clearTimeout(pressT); pressed = null; longFired = true; itemSheet(+r.dataset.id); }
  });
  document.addEventListener("click", (e) => {
    const f = e.target.closest("[data-fav]");
    if (f) {
      e.stopPropagation();
      const id = +f.dataset.fav, on = !isFav(id);
      setFav(id, on);
      f.classList.toggle("on", on); f.classList.remove("hit"); void f.offsetWidth; f.classList.add("hit");
      f.setAttribute("aria-label", on ? "شيل من المفضلة" : "أضف للمفضلة");
      if (on) buzz();
      if (S.cur && S.cur.id === id) syncFav();
      if (S.chip === 3 && S.tab === "lib" && !on) setTimeout(renderLib, 400);
      return;
    }
    const g = e.target.closest("[data-get]");
    if (g) { e.stopPropagation(); getToPhone(+g.dataset.get); return; }
    const r = e.target.closest(".row"); if (!r) return;
    if (longFired) { longFired = false; return; }
    const id = +r.dataset.id;
    const box = r.parentElement;
    const ids = $$(".row", box).map((x) => +x.dataset.id);
    let src = S.viewName || "كل الأغاني", queue = ids;
    if (box.id === "libRows") queue = viewList.map((i) => i.id);
    else if (box.id === "listRows") { const L = listById(S.list); src = L ? L.name : src; queue = L ? L.items : ids; }
    else if (box.id === "sRows") { src = "البحث"; queue = (S.searchHits || []).map((i) => i.id); }
    const it = byId(id);
    if (it && it.kind === "video") queue = queue.filter((x) => byId(x)?.kind === "video");
    else queue = queue.filter((x) => byId(x)?.kind !== "video");
    startQueue(queue, id, src);
  });

  // options sheet for one item
  function itemSheet(id) {
    const it = byId(id); if (!it) return;
    const lists = D.lists;
    openSheet(`<div class="shead"><div class="art" style="${artStyle(it)}">${artInner(it)}</div><div class="tx"><h3 class="t">${esc(it.title)}</h3><span class="su t">${esc(it.artist || "غير معروف")} · ${esc(it.quality)}</span></div></div>
      <button class="opt" data-a="play">${icon("play")}<span class="flex">شغّل</span></button>
      <button class="opt${isFav(id) ? " on" : ""}" data-a="fav"><span class="heart">${icon("heart")}</span><span class="flex">${isFav(id) ? "في المفضلة" : "أضف للمفضلة"}</span></button>
      ${it.artist ? `<button class="opt" data-a="art">${icon("user")}<span class="flex">كل أغاني ${esc(it.artist)}</span></button>` : ""}
      ${it.pcOnly && has("pcGet") ? `<button class="opt" data-a="get">${icon("dl")}<span class="flex">نزّلها على جوالي</span></button>` : ""}
      ${(it.pcOnly || it.pcId) && it.kind !== "video" && has("remote") ? `<button class="opt" data-a="pcplay">${icon("pc")}<span class="flex">شغّلها على الكمبيوتر</span></button>` : ""}
      ${has("share") && !it.pcOnly ? `<button class="opt" data-a="share">${icon("share")}<span class="flex">${it.kind === "video" ? "شارك أو احفظ الفيديو" : "شارك أو احفظ الأغنية"}</span></button>` : ""}
      <h3 style="margin-top:12px">أضف إلى قائمة</h3>
      ${lists.map((l) => `<button class="opt${l.items.includes(id) ? " on" : ""}" data-l="${l.id}"><span class="chk">${icon("check")}</span><span class="flex t">${esc(l.name)}</span></button>`).join("")}
      <button class="opt" data-a="new">${icon("plus")}<span class="flex">قائمة جديدة</span></button>
      ${it.pcOnly ? `<p>محفوظة في كمبيوترك. تشتغل منه، أو نزّلها على جوالك عشان تشتغل بدون نت.</p>` : `<button class="opt danger" data-a="del">${icon("trash")}<span class="flex">${it.loc === "ok" ? "احذفها من جوالي" : "احذف من الجهاز"}</span></button>`}`);
    $("#sheet").onclick = (e) => {
      const l = e.target.closest("[data-l]");
      if (l) { toggleInList(l.dataset.l, id); l.classList.toggle("on"); return; }
      const a = e.target.closest("[data-a]"); if (!a) return;
      const act = a.dataset.a;
      if (act === "play") { closeSheet(); const q = it.kind === "video" ? [id] : viewList.filter((x) => x.kind !== "video").map((x) => x.id); startQueue(q.includes(id) ? q : [id], id, S.viewName); }
      else if (act === "fav") { setFav(id, !isFav(id)); a.classList.toggle("on"); a.querySelector(".flex").textContent = isFav(id) ? "في المفضلة" : "أضف للمفضلة"; refreshHearts(); }
      else if (act === "art") { closeSheet(); openList("a:" + it.artist.trim()); }
      else if (act === "new") { closeSheet(); setTimeout(() => newListSheet(id), 340); }
      else if (act === "share") { Promise.resolve(N.share(id)).then((r) => { if (r && r !== "ok" && r !== "cancel") toast(r); else if (r === "ok") closeSheet(); }).catch(() => toast("ما قدرت أفتح المشاركة")); }
      else if (act === "del") deleteSheet(it);
      else if (act === "get") { closeSheet(); getToPhone(id); }
      else if (act === "pcplay") { closeSheet(); N.remote(JSON.stringify({ cmd: "playId", id: it.pcId || -id })); toast("بدأت تشتغل على الكمبيوتر"); }
    };
  }
  function toggleInList(lid, id) {
    const L = D.lists.find((x) => x.id === lid); if (!L) return;
    if (L.items.includes(id)) L.items = L.items.filter((x) => x !== id); else { L.items.push(id); buzz(); }
    saveData();
  }
  function deleteSheet(it) {
    openSheet(`<h3>أحذف «${esc(it.title)}»؟</h3><p>${it.loc === "ok" ? "تنحذف من جوالك وتبقى في كمبيوترك، وتقدر تنزلها مرة ثانية متى ما بغيت." : "ينحذف الملف من الجهاز، وما يرجع إلا لو حمّلته مرة ثانية."}</p><button class="solid pr" id="delOk">احذف</button><button class="soft pr" data-x>لا، خلّه</button>`);
    $("#delOk").onclick = () => {
      closeSheet();
      if (S.mode === "video" && S.cur && S.cur.id === it.id) stopVideo();
      if (N.remove(it.id)) {
        setFav(it.id, false);
        D.lists.forEach((l) => { l.items = l.items.filter((x) => x !== it.id); });
        delete D.fx[it.id]; saveData();
        toast("انحذف"); loadLibrary();
      }
    };
  }
  const refreshHearts = () => { $$("[data-fav]").forEach((f) => { const on = isFav(+f.dataset.fav); f.classList.toggle("on", on); }); syncFav(); };

  // ---------- sheets and overlays ----------
  let sheetOn = false;
  let sheetAt = 0;
  function openSheet(html) { sheetAt = Date.now(); const s = $("#sheet"); s.classList.remove("rmfull"); s.innerHTML = `<div class="grab"></div>${html}`; s.onclick = null; s.scrollTop = 0; s.classList.add("on"); $("#scrim").classList.add("on"); sheetOn = true; }
  let camStop = null;
  function closeSheet() { if (camStop) camStop(); $("#sheet").classList.remove("on"); $("#scrim").classList.remove("on"); sheetOn = false; const a = document.activeElement; if (a && a.blur) a.blur(); }
  // the finger that held a long press lifts over the new scrim: that lift is not a tap to close
  $("#scrim").addEventListener("click", () => { if (Date.now() - sheetAt > 450) closeSheet(); });
  $("#sheet").addEventListener("click", (e) => { if (e.target.closest("[data-x]")) closeSheet(); }, true);
  function pushOv(id) { const el = $("#" + id); if (!S.overlays.includes(id)) S.overlays.push(id); el.classList.add("on"); document.body.classList.add("ovl"); }
  function closeOv() {
    const id = S.overlays.pop(); if (!id) return;
    $("#" + id).classList.remove("on");
    if (id === "o-list") S.list = null;
    if (!S.overlays.length) document.body.classList.remove("ovl");
  }
  $$("[data-close]").forEach((b) => b.addEventListener("click", closeOv));

  // ---------- tabs ----------
  function showTab(t) {
    while (S.overlays.length) closeOv();
    if (t !== "dl" && typeof stopPreview === "function") stopPreview();
    S.tab = t;
    $$(".page").forEach((p) => p.classList.toggle("on", p.id === "p-" + t));
    const i = ["lib", "dl", "set"].indexOf(t);
    $$("#dock button").forEach((b) => { const on = b.dataset.tab === t; b.classList.toggle("on", on); b.setAttribute("aria-current", on ? "page" : "false"); });
    $("#dock .ind").style.right = `calc(6px + ${i} * (100% - 12px) / 3)`;
    if (t === "dl") loadJobs();
    if (t === "set") { renderSettings(); if (has("engineVersion")) N.engineVersion(); }
  }
  $("#dock").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) showTab(b.dataset.tab); });

  // ---------- playing ----------
  const video = document.createElement("video");
  video.playsInline = true; video.preload = "auto";
  function startQueue(ids, startId, from) {
    if (!ids.length) return;
    let q = ids.slice();
    if (D.prefs.shuffle) q = smartShuffle(q, startId);
    const id = startId != null ? startId : q[0];
    S.from = from || "كل الأغاني";
    play(id, q);
  }
  function play(id, queue) {
    const it = byId(id); if (!it) return;
    if (queue && queue.length) S.queue = queue;
    if (!S.queue.includes(id)) S.queue = [id];
    S.qi = S.queue.indexOf(id);
    S.auto = false;
    if (it.kind === "video") {
      if (S.ps.playing) N.pause();
      S.mode = "video";
      video.src = N.mediaUrl(id);
      video.play().catch(() => {});
      setNow(it);
      openPlayer();
    } else {
      if (S.mode === "video") stopVideo(true);
      S.mode = "audio";
      N.play(JSON.stringify(S.queue), S.qi);
      S.ps = { ...S.ps, id, playing: true, pos: 0, loading: true };
      setNow(it);
      startPoll();
    }
  }
  function stopVideo(keep) {
    video.pause(); video.removeAttribute("src"); video.load();
    if (!keep) { S.cur = null; S.mode = "audio"; closePlayer(); $("#mini").hidden = true; }
  }
  const isPaused = () => S.mode === "video" ? video.paused : !S.ps.playing;
  const pos = () => S.mode === "video" ? video.currentTime || 0 : (S.ps.pos || 0);
  const dur = () => S.mode === "video" ? (isFinite(video.duration) ? video.duration : S.cur?.duration || 0) : (S.ps.dur || S.cur?.duration || 0);
  const toggle = () => {
    if (!S.cur) return;
    S.tapAt = Date.now();
    if (S.mode === "video") { video.paused ? video.play().catch(() => {}) : video.pause(); }
    else { if (S.ps.playing) { CLK.pos = clockAt(performance.now()); CLK.playing = false; } N.toggle(); S.ps.playing = !S.ps.playing; sync(); }
  };
  const step = (d) => {
    const i = S.qi + d;
    if (d < 0 && pos() > 4) { seekTo(0); return; }
    if (i < 0 || i >= S.queue.length) { if (d > 0 && D.prefs.repeat === 1 && S.queue.length) jumpTo(0); return; }
    jumpTo(i);
  };
  const jumpTo = (i) => { if (S.queue[i] == null) return; const it = byId(S.queue[i]); if (S.mode === "video" || (it && it.kind === "video")) play(S.queue[i]); else { S.qi = i; N.jump(i); S.ps.pos = 0; setNow(it); } };
  const seekTo = (sec) => { if (S.mode === "video") video.currentTime = sec; else { N.seek(sec); S.ps.pos = sec; CLK.pos = sec; CLK.at = performance.now(); CLK.err = 0; } placeKnob(); };
  // a smooth clock for the words and the background: the native player is read every 300 ms, this runs on in between
  const CLK = { id: null, pos: 0, at: 0, err: 0, rate: 1, playing: false, rp: 0, rt: 0 };
  function clockAt(now) {
    if (!CLK.playing) return CLK.pos;
    const dt = Math.max(0, (now - CLK.at) / 1000);
    return CLK.pos + Math.min(dt, 0.9) * CLK.rate + CLK.err * (1 - Math.exp(-dt / 0.4));
  }
  function clockFeed(st) {
    const now = performance.now(), at = +st.pos || 0, playing = !!st.playing && !st.loading;
    if (st.id !== CLK.id || !playing || !CLK.playing) { Object.assign(CLK, { id: st.id, pos: at, at: now, err: 0, playing, rp: at, rt: now }); return; }
    // how fast the song really moves (the studio can slow it down), measured between reads
    const dr = (now - CLK.rt) / 1000;
    if (dr > 0.25) { const m = (at - CLK.rp) / dr; if (m > 0.3 && m < 2.5) CLK.rate += (m - CLK.rate) * 0.3; CLK.rp = at; CLK.rt = now; }
    const pred = clockAt(now), e = at - pred;
    if (Math.abs(e) > 0.6) { Object.assign(CLK, { pos: at, at: now, err: 0, rp: at, rt: now }); return; }
    CLK.pos = pred; CLK.at = now; CLK.err = Math.max(-0.35, Math.min(0.35, e));
  }
  const spos = () => S.mode === "video" ? (video.currentTime || 0) : (S.cur && CLK.id === S.cur.id ? clockAt(performance.now()) : pos());

  video.addEventListener("ended", () => { if (D.prefs.repeat === 2) { video.currentTime = 0; video.play(); } else step(1); });
  video.addEventListener("error", () => { if (video.getAttribute("src") && S.mode === "video") toast("ما قدرت أشغّل هالفيديو هنا."); });
  ["play", "pause", "loadedmetadata", "seeked"].forEach((ev) => video.addEventListener(ev, sync));
  video.addEventListener("timeupdate", () => { if (S.mode === "video") { placeKnob(); miniRing(); } });

  function setNow(it) {
    const changed = !S.cur || S.cur.id !== it.id;
    S.cur = it;
    $("#mini").hidden = false;
    $("#miniArt").setAttribute("style", artStyle(it)); $("#miniArt").innerHTML = artInner(it);
    $("#miniT").textContent = it.title;
    $$(".row.cur").forEach((r) => r.classList.remove("cur"));
    $$(`.row[data-id="${it.id}"]`).forEach((r) => r.classList.add("cur"));
    $("#pT").textContent = it.title; $("#pA").textContent = [it.artist || "غير معروف", it.album].filter(Boolean).join(" · ");
    $("#pFrom").textContent = S.from; syncCast();
    const cov = $("#pCover");
    if (it.kind === "video") {
      cov.className = "cover vid"; cov.removeAttribute("style"); cov.innerHTML = "";
      cov.appendChild(video);
      cov.insertAdjacentHTML("beforeend", `<button class="fs pr" id="vFull" aria-label="ملء الشاشة">${icon("full").replace("<svg>", '<svg style="width:20px;height:20px">')}</button>`);
      $("#vFull").onclick = () => { (video.requestFullscreen || video.webkitEnterFullscreen || (() => {})).call(video); };
    } else {
      if (video.parentNode === cov) cov.removeChild(video);
      cov.className = "cover"; cov.setAttribute("style", artStyle(it)); cov.innerHTML = artInner(it) + `<span class="fxb" id="fxb" hidden></span>`;
    }
    syncFav();
    if (changed) { applyPalette(it); applySongFx(it); if (lyrOn) loadLyrics(); resumeCheck(it); needBeats(); }
    updateFxBadge();
    sync();
  }

  let rafOn = false, stillT = 0;
  function frame() {
    const go = !document.hidden && (lyrOn || playerOn) && S.cur && (!isPaused() || PK > 0.01);
    if (!go) { rafOn = false; return; }
    if (lyrOn) tickLyrics();
    pulseStep();
    requestAnimationFrame(frame);
  }
  function wake() { if (!rafOn && !document.hidden && (lyrOn || playerOn) && S.cur && !isPaused()) { rafOn = true; requestAnimationFrame(frame); } }
  function sync() {
    const p = isPaused();
    // the cover shrinks only on a real pause: while one song hands over to the next, Android reports "stopped" for a moment,
    // and that used to make the big player shrink and grow back in a blink
    const still = (p && !(S.mode === "audio" && S.ps.loading)) || document.hidden;
    if (!still || document.hidden || Date.now() - (S.tapAt || 0) < 400) { clearTimeout(stillT); stillT = 0; document.body.classList.toggle("still", still); }
    else if (!document.body.classList.contains("still") && !stillT) stillT = setTimeout(() => { stillT = 0; if (isPaused() && !(S.mode === "audio" && S.ps.loading)) document.body.classList.add("still"); }, 700);
    const use = `#i-${p ? "play" : "pause"}`;
    $("#miniPlay use").setAttribute("href", use); $("#pPlay use").setAttribute("href", use); $("#lPlay use").setAttribute("href", use);
    const lab = p ? "تشغيل" : "إيقاف مؤقت";
    $("#miniPlay").setAttribute("aria-label", lab); $("#pPlay").setAttribute("aria-label", lab); $("#lPlay").setAttribute("aria-label", lab);
    $("#mini").classList.toggle("loading", !!(S.mode === "audio" && S.ps.loading));
    placeKnob(); miniRing(); wake();
  }
  function miniRing() { const d = dur(); $("#miniRing").style.strokeDashoffset = String(125.66 * (1 - (d ? Math.min(1, pos() / d) : 0))); }

  $("#miniPlay").addEventListener("click", toggle);
  $("#miniNext").addEventListener("click", () => step(1));
  $("#miniArt").addEventListener("click", openPlayer);
  $("#miniTx").addEventListener("click", openPlayer);
  $("#pPlay").addEventListener("click", toggle);
  $("#lPlay").addEventListener("click", toggle);
  $("#pPrev").addEventListener("click", () => step(-1));
  $("#pNext").addEventListener("click", () => step(1));
  const skipBy = (s) => {
    if (!S.cur) return;
    if (S.mode === "video") { const d = dur(); video.currentTime = Math.max(0, Math.min(d || 1e9, (video.currentTime || 0) + s)); placeKnob(); }
    else if (has("skip")) { N.skip(s); const d = dur(); S.ps.pos = Math.max(0, Math.min(d || 1e9, (S.ps.pos || 0) + s)); placeKnob(); }
    else seekTo(Math.max(0, pos() + s));
    buzz();
  };
  $("#pBack").addEventListener("click", () => skipBy(-10));
  $("#pFwd").addEventListener("click", () => skipBy(10));
  $("#pClose").addEventListener("click", closePlayer);

  let playerOn = false;
  function openPlayer() { if (!S.cur) return; playerOn = true; needBeats(); $("#player").classList.add("on"); $("#player").setAttribute("aria-hidden", "false"); document.body.classList.add("full"); sync(); }
  function closePlayer() { playerOn = false; $("#player").classList.remove("on"); $("#player").setAttribute("aria-hidden", "true"); document.body.classList.remove("full"); }
  // ---------- swipes: down closes the player, sideways goes back from a list, sideways on the cover changes song ----------
  (() => {
    let g = null;
    const layer = (t) => {
      if (sheetOn) return t.closest("#sheet") && !t.closest("input,textarea,video,.chips,.hscroll") ? { el: $("#sheet"), dir: "down", close: closeSheet } : null;
      if ($("#studio").classList.contains("on")) return t.closest(".st-hd") ? { el: $("#studio"), dir: "down", close: () => $("#studio").classList.remove("on") } : null;
      if (lyrOn) return t.closest(".lhd") ? { el: $("#lyr"), dir: "down", close: () => { lyrOn = false; $("#lyr").classList.remove("on"); } } : null;
      if (playerOn) {
        if (t.closest(".seek,.tools,.trans,.fs,video")) return null;
        if (t.closest("#pCover") && S.queue.length > 1) return { el: $("#player"), dir: "any", cover: true, close: closePlayer };
        return { el: $("#player"), dir: "down", close: closePlayer };
      }
      if (S.overlays.length) {
        if (t.closest("input,textarea,[data-handle],.chips,.hscroll")) return null;
        return { el: $("#" + S.overlays[S.overlays.length - 1]), dir: "side", close: closeOv };
      }
      return null;
    };
    document.addEventListener("touchstart", (e) => {
      g = null;
      if (e.touches.length !== 1) return;
      const L = layer(e.target); if (!L) return;
      const t = e.touches[0];
      g = { ...L, x0: t.clientX, y0: t.clientY, t0: Date.now(), lock: null, dx: 0, dy: 0 };
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (!g) return;
      const t = e.touches[0]; g.dx = t.clientX - g.x0; g.dy = t.clientY - g.y0;
      if (!g.lock) {
        if (Math.hypot(g.dx, g.dy) < 12) return;
        const side = Math.abs(g.dx) > Math.abs(g.dy) * 1.3;
        if (g.cover) g.lock = side ? "cover" : g.dy > 0 ? "down" : "none";
        else if (g.dir === "down") g.lock = !side && g.dy > 0 ? "down" : "none";
        else g.lock = side ? "side" : "none";
        if (g.lock === "down" && g.el.scrollTop > 0) g.lock = "none";
        if (g.lock === "none") { g = null; return; }
        g.el.classList.add("swiping");
      }
      if (g.lock === "down") g.el.style.transform = `translateY(${Math.max(0, g.dy)}px)`;
      else if (g.lock === "side") { g.el.style.transform = `translateX(${g.dx}px)`; g.el.style.opacity = String(Math.max(0.3, 1 - Math.abs(g.dx) / 500)); }
      else if (g.lock === "cover") { const c = $("#pCover"); c.style.transition = "none"; c.style.transform = `translateX(${g.dx * 0.6}px) rotate(${g.dx / 60}deg)`; }
    }, { passive: true });
    const end = () => {
      if (!g || !g.lock) { g = null; return; }
      const G = g; g = null;
      const fast = Date.now() - G.t0 < 260;
      G.el.classList.remove("swiping");
      if (G.lock === "cover") {
        const c = $("#pCover"); c.style.transition = ""; c.style.transform = "";
        if (Math.abs(G.dx) > 70 || (fast && Math.abs(G.dx) > 35)) { buzz(); switchTo(S.qi + (G.dx < 0 ? 1 : -1)); }
        return;
      }
      const far = G.lock === "down" ? G.dy > 110 || (fast && G.dy > 50) : Math.abs(G.dx) > 90 || (fast && Math.abs(G.dx) > 45);
      if (far) {
        G.el.style.transition = "transform 200ms ease, opacity 200ms ease";
        G.el.style.transform = G.lock === "down" ? "translateY(100%)" : `translateX(${G.dx > 0 ? 100 : -100}%)`;
        G.el.style.opacity = G.lock === "side" ? "0" : "";
        setTimeout(() => { G.close(); G.el.style.transition = ""; G.el.style.transform = ""; G.el.style.opacity = ""; }, 190);
      } else { G.el.style.transform = ""; G.el.style.opacity = ""; }
    };
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", end);
  })();

  // favourites + add to list in the player
  // the heart's sparks: eight small gold dots that fly out once when a song is added
  const addSparks = (b) => { if (b && !b.querySelector(".sp8")) b.insertAdjacentHTML("beforeend", `<i class="ring"></i><i class="sp8">${"<i></i>".repeat(8)}</i>`); };
  addSparks($("#pFav"));
  function syncFav() {
    const b = $("#pFav"); if (!S.cur) return;
    const on = isFav(S.cur.id);
    b.classList.toggle("on", on); b.setAttribute("aria-label", on ? "شيل من المفضلة" : "أضف للمفضلة");
  }
  $("#pFav").addEventListener("click", () => {
    if (!S.cur) return;
    const on = !isFav(S.cur.id); setFav(S.cur.id, on);
    for (const b of [$("#pFav"), $("#bFav")]) { if (!b) continue; b.classList.remove("hit", "burst"); void b.offsetWidth; b.classList.add(on ? "burst" : "hit"); }
    if (on) buzz();
    refreshHearts();
  });
  $("#pAdd").addEventListener("click", () => { if (S.cur) addSheet(S.cur.id); });
  // two quick taps on the cover add the song to the favourites, with a big heart over the cover
  (() => {
    const c = $("#pCover"); let t0 = 0, x0 = 0, y0 = 0, dn = { x: 0, y: 0 };
    c.addEventListener("pointerdown", (e) => { dn = { x: e.clientX, y: e.clientY }; });
    c.addEventListener("pointerup", (e) => {
      if (!S.cur || S.cur.kind === "video" || Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 10) { t0 = 0; return; }
      const now = performance.now();
      if (now - t0 < 320 && Math.hypot(e.clientX - x0, e.clientY - y0) < 50) {
        t0 = 0;
        if (!isFav(S.cur.id)) $("#pFav").click(); else buzz();
        const h = document.createElement("span"); h.className = "bigheart"; h.innerHTML = icon("heart");
        c.appendChild(h); h.addEventListener("animationend", () => h.remove()); setTimeout(() => h.remove(), 4000);
      } else { t0 = now; x0 = e.clientX; y0 = e.clientY; }
    });
  })();
  function addSheet(id) {
    const it = byId(id);
    openSheet(`<h3>أضف «${esc(it.title)}» إلى</h3>
      ${D.lists.map((l) => `<button class="opt${l.items.includes(id) ? " on" : ""}" data-l="${l.id}"><span class="chk">${icon("check")}</span><span class="flex t">${esc(l.name)}</span></button>`).join("") || `<p>ما عندك قوائم بعد.</p>`}
      <button class="opt" data-a="new">${icon("plus")}<span class="flex">قائمة جديدة</span></button>
      <button class="solid pr" data-x>تم</button>`);
    $("#sheet").onclick = (e) => {
      const l = e.target.closest("[data-l]"); if (l) { toggleInList(l.dataset.l, id); l.classList.toggle("on"); return; }
      if (e.target.closest('[data-a="new"]')) { closeSheet(); setTimeout(() => newListSheet(id), 340); }
    };
  }
  $("#pMore").addEventListener("click", () => { if (S.cur) itemSheet(S.cur.id); });
  // play the song on the computer from the same second, with the same sound, and turn this screen into its remote
  const pcIdOf = (it) => it ? (it.pcId || (it.id < 0 ? -it.id : 0)) : 0;
  function castToPc() {
    const it = S.cur; if (!it || !has("remote")) return;
    const pid = pcIdOf(it);
    if (!pid) { toast("هذي الأغنية على جوالك بس، مو في مكتبة الكمبيوتر"); return; }
    const at = pos(), v = it.kind === "audio" ? { ...stu.v } : null;
    if (!isPaused()) toggle();
    closePlayer();
    openRemote(true);
    rmSend("playId", { id: pid, pos: at, fx: v, name: v ? fxName(v) : "" });
    buzz(); toast("انتقلت للكمبيوتر");
  }
  // the button is only the computer's icon; pressed, it opens to say where the song goes, then moves it
  $("#pCast").addEventListener("click", () => {
    const b = $("#pCast"); if (b.classList.contains("pop")) return;
    if (!pcIdOf(S.cur)) { castToPc(); return; }
    b.classList.add("pop"); buzz();
    setTimeout(() => { castToPc(); setTimeout(() => b.classList.remove("pop"), 500); }, 650);
  });
  function syncCast() {
    const ok = has("remote") && !N.win && !!pcIdOf(S.cur);
    $("#pCast").hidden = !ok; const b = $("#bCast"); if (b) b.hidden = !ok;
    const mini = typeof window.naghamMini === "function";
    $("#tMini").hidden = !mini; $(".tools").style.setProperty("--tc", mini ? 5 : 4); const m = $("#bMini"); if (m) m.hidden = !mini;
  }
  $("#tMini").addEventListener("click", () => { if (typeof window.naghamMini === "function") window.naghamMini(); });

  // shuffle + repeat
  function syncShuf() { $("#pShuf").classList.toggle("on", !!D.prefs.shuffle); }
  $("#pShuf").addEventListener("click", () => {
    D.prefs.shuffle = !D.prefs.shuffle; saveData(); syncShuf();
    if (S.cur && S.queue.length > 1 && S.mode === "audio") {
      const rest = S.queue.slice();
      const q = D.prefs.shuffle ? smartShuffle(rest, S.cur.id) : (S.orig || rest);
      if (D.prefs.shuffle) S.orig = rest;
      const at = Math.max(0, q.indexOf(S.cur.id));
      S.queue = q; S.qi = at;
      if (has("setQueue")) N.setQueue(JSON.stringify(q), at);   // same song keeps playing from where it is
      else { const keep = pos(); N.play(JSON.stringify(q), at); setTimeout(() => { if (keep > 2) N.seek(keep); }, 900); }
    }
    toast(D.prefs.shuffle ? "خلط ذكي: ما يكرر نفس الفنان ورا بعض" : "رجع الترتيب العادي", 2200);
  });
  function syncRep() { const r = D.prefs.repeat; $("#pRep").classList.toggle("on", r > 0); $("#repOne").textContent = r === 2 ? "١" : ""; $("#pRep").setAttribute("aria-label", ["تكرار مطفي", "تكرار القائمة", "تكرار الأغنية"][r]); }
  $("#pRep").addEventListener("click", () => { D.prefs.repeat = (D.prefs.repeat + 1) % 3; saveData(); syncRep(); toast(["التكرار مطفي", "يكرر القائمة", "يكرر هذي الأغنية"][D.prefs.repeat], 1800); });

  // ---------- seek bar (moves inside the song) ----------
  const seekEl = $("#seek"), trk = $("#trk");
  let drag = null;
  const W = () => trk.clientWidth || 1;
  const setKnob = (x) => { $("#knob").style.left = x + "px"; };
  function placeKnob() {
    if (drag) return;
    const d = dur(), p = d ? Math.min(1, pos() / d) : 0;
    setKnob(p * W()); $("#fill").style.width = p * 100 + "%";
    $("#tCur").textContent = fmt(pos()); $("#tLeft").textContent = "-" + fmt(Math.max(0, d - pos()));
    $("#tHint").textContent = "";
    if (lyrOn) tickLyrics();
  }
  const xOf = (e) => { const r = trk.getBoundingClientRect(); return Math.min(r.width, Math.max(0, e.clientX - r.left)); };
  seekEl.addEventListener("pointerdown", (e) => {
    if (!S.cur) return;
    seekEl.setPointerCapture(e.pointerId);
    drag = {}; seekEl.classList.add("drag"); moveTo(e);
  });
  seekEl.addEventListener("pointermove", (e) => { if (drag) moveTo(e); });
  function moveTo(e) {
    const x = xOf(e), p = x / W(), t = p * dur();
    setKnob(x);
    $("#fill").style.width = p * 100 + "%";
    $("#bubble").style.left = x + "px"; $("#bubble").textContent = fmt(t);
    $("#tCur").textContent = fmt(t); $("#tHint").textContent = "افلت عشان يكمل من هنا";
  }
  seekEl.addEventListener("pointerup", (e) => {
    if (!drag) return;
    drag = null; seekEl.classList.remove("drag");
    if (dur()) seekTo((xOf(e) / W()) * dur());
    placeKnob();
  });
  seekEl.addEventListener("pointercancel", () => { drag = null; seekEl.classList.remove("drag"); placeKnob(); });

  function switchTo(i) {
    if (S.queue[i] == null) return;
    jumpTo(i);
    if (S.mode === "audio") { S.ps.playing = true; sync(); }
  }
  new ResizeObserver(placeKnob).observe(trk);

  // ---------- reading the native player ----------
  let pollT = 0;
  function readPlayer() {
    const st = J(N.player(), {});
    const prev = S.ps;
    S.ps = st;
    clockFeed(st);
    if (S.mode !== "audio") return;
    if (!st.id) {
      if (S.cur && S.cur.kind === "audio" && !st.loading) { S.cur = null; $("#mini").hidden = true; closePlayer(); }
      return;
    }
    if (st.qgen !== S.qgen) { S.qgen = st.qgen; const q = J(N.queue(), []); if (q.length) S.queue = q; }
    // repeat: one song again, or the whole list from the top
    if (prev.id && prev.id !== st.id && D.prefs.repeat === 2 && prev.dur && prev.pos > prev.dur - 2.5) { const i = S.queue.indexOf(prev.id); if (i >= 0) { N.jump(i); return; } }
    if (D.prefs.repeat === 1 && prev.playing && !st.playing && st.index === S.queue.length - 1 && prev.dur && prev.pos > prev.dur - 2.5 && st.pos < 1) { N.jump(0); return; }
    if (st.sleepEnd === false && prev.sleepEnd && !st.playing) toast("وقّفت مع نهاية الأغنية مثل ما طلبت", 3500);
    if (!S.cur || S.cur.id !== st.id) {
      const it = byId(st.id);
      if (it) { S.qi = st.index >= 0 && S.queue[st.index] === st.id ? st.index : S.queue.indexOf(st.id); setNow(it); }
    } else if (S.queue[st.index] === st.id && S.qi !== st.index) { S.qi = st.index; }
    if (st.error && st.error !== S.lastErr) toast(st.error);
    S.lastErr = st.error;
    sleepLabel();
    updateFxBadge();
    if (S.cur && dur() > 480 && st.playing) { D.resume[S.cur.id] = Math.floor(st.pos); if (Math.floor(st.pos) % 10 === 0) saveData(); }
    sync();
  }
  function startPoll() {
    clearInterval(pollT);
    pollT = setInterval(() => { if (document.hidden || !S.cur || S.mode !== "audio") return; if (!drag) readPlayer(); }, 300);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { readPlayer(); loadJobs(); } sync(); });

  // long songs carry on from where he stopped
  function resumeCheck(it) {
    const at = D.resume[it.id];
    if (!at || !(it.duration > 480) || at < 20 || at > it.duration - 30) return;
    setTimeout(() => { if (S.cur && S.cur.id === it.id && pos() < 5) { seekTo(at); toast(`كملت من ${fmt(at)} حيث وقفت`, 2600); } }, 900);
  }

  // ---------- colour from the cover, like Apple Music ----------
  function palFromImage(url, done) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = c.height = 28;
        const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 28, 28);
        const d = x.getImageData(0, 0, 28, 28).data, buckets = new Map();
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          const [h, s, l] = hsl(r, g, b);
          if (l < 0.08 || l > 0.95) continue;
          const k = Math.round(h / 24) + "-" + Math.round(s * 3);
          const B = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0, s: 0 };
          B.n++; B.r += r; B.g += g; B.b += b; B.s += s; buckets.set(k, B);
        }
        const arr = [...buckets.values()].map((B) => ({ c: [B.r / B.n, B.g / B.n, B.b / B.n], w: B.n * (0.35 + B.s / B.n) })).sort((a, b) => b.w - a.w);
        if (!arr.length) { done(null); return; }
        const pick = [arr[0]];
        for (const a of arr) { if (pick.length >= 3) break; if (pick.every((p) => dist(p.c, a.c) > 60)) pick.push(a); }
        while (pick.length < 3) pick.push(pick[pick.length - 1]);
        const tone = (rgb, L, S0) => { let [h, s] = hsl(...rgb); s = Math.min(0.85, Math.max(S0, s * 1.15)); return hslStr(h, s, L); };
        const [h0, s0] = hsl(...pick[0].c);
        done([tone(pick[0].c, 0.42, 0.35), tone(pick[1].c, 0.26, 0.3), tone(pick[2].c, 0.5, 0.35), hslStr(h0, Math.min(0.6, s0), 0.07)]);
      } catch (_) { done(null); }
    };
    img.onerror = () => done(null);
    img.src = url;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
  const hslStr = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
  function fallbackPal(it) { const base = tint(it.artist || it.title); const rgb = [1, 3, 5].map((i) => parseInt(base.substr(i, 2), 16)); const [h, s] = hsl(...rgb);
    return [hslStr(h, Math.max(0.45, s), 0.4), hslStr((h + 20) % 360, Math.max(0.4, s), 0.24), hslStr((h + 340) % 360, Math.max(0.45, s), 0.5), hslStr(h, 0.5, 0.07)]; }
  // the background pulses with the song's strong beats (worked out once per song on the device)
  const BEAT = { id: null, want: null, fps: 20, data: null };
  let PK = 0, pkT = 0, pkI = -1, pkShown = -1;
  function needBeats() {
    if (!D.prefs.bgPulse || !S.cur || S.cur.kind !== "audio" || !has("beats")) return;
    if (BEAT.id === S.cur.id || BEAT.want === S.cur.id) return;
    BEAT.want = S.cur.id; BEAT.id = null; BEAT.data = null; pkI = -1;
    N.beats(S.cur.id);
  }
  function onBeats(d) {
    if (!d || d.id !== BEAT.want) return;
    BEAT.want = null; BEAT.id = d.id; BEAT.fps = d.fps || 20;
    try { BEAT.data = d.error || !d.data ? null : Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0)); } catch (_) { BEAT.data = null; }
  }
  function pulseStep() {
    const now = performance.now(), dt = pkT ? Math.min(0.1, (now - pkT) / 1000) : 0; pkT = now;
    PK *= Math.exp(-dt / 0.2);
    if (D.prefs.bgPulse && BEAT.data && S.cur && BEAT.id === S.cur.id && S.mode === "audio" && !isPaused()) {
      const i = Math.floor(spos() * BEAT.fps);
      if (pkI < 0 || i < pkI || i - pkI > 8) pkI = i - 1;
      for (let k = pkI + 1; k <= i && k < BEAT.data.length; k++) PK = Math.max(PK, BEAT.data[k] / 255);
      pkI = i;
    }
    if (PK < 0.004) PK = 0;
    if (Math.abs(PK - pkShown) < 0.004) return;
    pkShown = PK;
    for (const el of BG) { el.w.style.transform = PK ? `scale(${(1 + 0.09 * PK).toFixed(4)})` : ""; el.f.style.opacity = (0.7 * PK).toFixed(3); }
  }
  const BG = ["#pbg", "#lbg"].map((q) => ({ w: $(q + " .bgw"), f: $(q + " .bgf") }));
  function applyLook() {
    document.body.classList.toggle("nomove", !D.prefs.bgMove);
    if (!D.prefs.bgPulse) { PK = 0; pulseStep(); } else needBeats();
  }
  function setPal(p) { for (const el of [$("#pbg"), $("#lbg")]) { el.style.setProperty("--b1", p[0]); el.style.setProperty("--b2", p[1]); el.style.setProperty("--b3", p[2]); el.style.setProperty("--base", p[3]); } }
  function applyPalette(it) {
    const cached = S.pal.get(it.id);
    if (cached) { setPal(cached); return; }
    setPal(fallbackPal(it));
    if (it.cover) palFromImage(it.cover, (p) => { if (!p) return; S.pal.set(it.id, p); if (S.cur && S.cur.id === it.id) setPal(p); });
  }

  // ---------- queue ----------
  $("#tQue").addEventListener("click", () => {
    if (!S.cur) return;
    const rows = S.queue.map((id, i) => { const it = byId(id); if (!it) return ""; return `<button class="qrow${i === S.qi ? " cur" : ""}${i < S.qi ? " past" : ""}" data-qi="${i}"><span class="art" style="${artStyle(it)}">${artInner(it)}</span><span class="tx"><span class="ti t" dir="auto">${esc(it.title)}</span><span class="su t" dir="auto">${esc(it.artist || "")}</span></span><span class="su" style="direction:ltr">${fmt(it.duration)}</span></button>`; }).join("");
    openSheet(`<h3>الطابور · ${songs(S.queue.length)}</h3><p style="margin-top:0">يعزف من ${esc(S.from)}${D.prefs.shuffle ? " · خلط ذكي" : ""}</p>${rows}`);
    const cur = $(".qrow.cur", $("#sheet")); if (cur) setTimeout(() => cur.scrollIntoView({ block: "center" }), 50);
    $("#sheet").onclick = (e) => { const r = e.target.closest("[data-qi]"); if (!r) return; closeSheet(); jumpTo(+r.dataset.qi); };
  });

  // ---------- sleep timer ----------
  $("#tSlp").addEventListener("click", () => {
    const on = S.ps.sleepAt > 0 || S.ps.sleepEnd;
    openSheet(`<h3>مؤقت النوم</h3><p style="margin-top:0">${on ? sleepText() : "يوقف التشغيل لحاله بعد الوقت اللي تختاره"}</p>
      ${[15, 30, 45, 60, 90].map((m) => `<button class="opt" data-m="${m}">${icon("moon")}<span class="flex">بعد ${AR(m)} دقيقة</span></button>`).join("")}
      <button class="opt" data-m="-1">${icon("music")}<span class="flex">مع نهاية هذي الأغنية</span></button>
      ${on ? `<button class="opt danger" data-m="0">${icon("x")}<span class="flex">ألغِ المؤقت</span></button>` : ""}`);
    $("#sheet").onclick = (e) => {
      const b = e.target.closest("[data-m]"); if (!b) return;
      const m = +b.dataset.m; closeSheet();
      if (has("sleep") && S.mode === "audio") N.sleep(m);
      else if (S.mode === "video") { clearTimeout(S.vSleep); if (m > 0) S.vSleep = setTimeout(() => video.pause(), m * 60000); }
      S.ps.sleepAt = m > 0 ? Date.now() + m * 60000 : 0; S.ps.sleepEnd = m < 0;
      toast(m === 0 ? "انلغى المؤقت" : m < 0 ? "بيوقف مع نهاية الأغنية" : `بيوقف بعد ${AR(m)} دقيقة`);
      sleepLabel();
    };
  });
  const sleepText = () => S.ps.sleepEnd ? "بيوقف مع نهاية الأغنية" : `باقي ${AR(Math.max(1, Math.ceil((S.ps.sleepAt - Date.now()) / 60000)))} دقيقة ويوقف`;
  function sleepLabel() {
    const on = S.ps.sleepAt > Date.now() || S.ps.sleepEnd;
    $("#tSlp").classList.toggle("on", !!on);
    $("#slpTxt").textContent = !on ? "مؤقت النوم" : S.ps.sleepEnd ? "نهاية الأغنية" : `${AR(Math.max(1, Math.ceil((S.ps.sleepAt - Date.now()) / 60000)))} د`;
  }

  // ---------- studio ----------
  const PLAIN = { speed: 1, pitch: 0, reverb: 0, bass: 0, treble: 0, eightD: 0, lofi: 0, linked: false, room: "hall" };
  const BUILT = [
    { id: "orig", name: "الأصلي", v: { ...PLAIN } },
    { id: "slow", name: "بطيء وصدى", v: { speed: 0.85, pitch: -2.8, reverb: 40, bass: 3, treble: -2, eightD: 0, lofi: 0, linked: true } },
    { id: "night", name: "سهرة", v: { speed: 0.92, pitch: -1.4, reverb: 25, bass: 4, treble: 0, eightD: 0, lofi: 0, linked: true } },
    { id: "fast", name: "سريع", v: { speed: 1.25, pitch: 3.9, reverb: 0, bass: 0, treble: 2, eightD: 0, lofi: 0, linked: true } },
    { id: "d8", name: "دوران 8D", v: { speed: 1, pitch: 0, reverb: 20, bass: 1, treble: 0, eightD: 60, lofi: 0, linked: false } },
    { id: "lofi", name: "لو-فاي", v: { speed: 0.95, pitch: -0.9, reverb: 15, bass: 2, treble: -6, eightD: 0, lofi: 60, linked: true } },
  ];
  const isPlain = (v) => !v || ["speed", "pitch", "reverb", "bass", "treble", "eightD", "lofi"].every((k) => Math.abs((v[k] ?? PLAIN[k]) - PLAIN[k]) < 0.001);
  const toNative = (v) => ({ speed: v.speed, pitch: v.linked ? 12 * Math.log2(v.speed) : v.pitch, bass: v.bass, treble: v.treble,
    reverb: v.reverb <= 0 ? 0 : v.reverb < 34 ? 1 : v.reverb < 67 ? 2 : 3, reverbPct: Math.max(0, v.reverb || 0), room: v.room || "hall",
    lofi: v.lofi > 0, lofiPct: Math.max(0, v.lofi || 0), eightD: v.eightD > 0 });
  // base: the user's own setting this song's sound started from, so it can be updated, renamed or deleted from here
  let stu = { v: { ...PLAIN }, ab: false, preset: "orig", base: "" };
  const mineP = (id) => D.presets.find((x) => x.id === id);
  // the lock: one setting that goes with every song until it is undone
  const curFx = (it) => it && it.kind === "audio" ? (D.prefs.lockFx || D.fx[it.id] || null) : null;
  function setLock(on) {
    if (on) D.prefs.lockFx = { ...stu.v, preset: stu.preset, base: stu.base };
    else { D.prefs.lockFx = null; if (S.cur) applySongFx(S.cur); }
    saveData(); renderStudio(); updateFxBadge();
    toast(on ? "ثبّتّ التعديل، بيكمل معك على كل الأغاني" : "فكّيت القفل، وكل أغنية رجعت لتعديلها");
    buzz();
  }
  function applySongFx(it) {
    const v = curFx(it);
    stu = { v: { ...PLAIN, ...(v || {}) }, ab: false, preset: v ? (v.preset || "") : "orig", base: v && mineP(v.base || v.preset) ? (v.base || v.preset) : "" };
    pushFx(true);
  }
  // the slider's mark follows the finger at once; the sound glides after it, quick when the drag is quick and gentle when it is slow
  const GL = { snd: null, raf: 0, t: 0, sent: 0, tau: 70 };
  const GLK = ["speed", "pitch", "reverb", "bass", "treble", "eightD", "lofi"];
  function sendFx(v) {
    if (S.mode === "video") { video.playbackRate = v.speed; video.preservesPitch = !v.linked; return; }
    if (has("fx")) N.fx(JSON.stringify(toNative(v)));
  }
  function glideStep(ts) {
    GL.raf = 0;
    const tgt = stu.ab ? PLAIN : stu.v, dt = Math.min(80, ts - (GL.t || ts)); GL.t = ts;
    const a = 1 - Math.exp(-dt / GL.tau);
    let moving = false;
    for (const k of GLK) {
      const to = +(tgt[k] ?? PLAIN[k]), d = to - GL.snd[k];
      if (Math.abs(d) < (k === "speed" ? 0.0005 : 0.01)) GL.snd[k] = to; else { GL.snd[k] += d * a; moving = true; }
    }
    GL.snd.linked = !!tgt.linked; GL.snd.room = tgt.room || "hall";
    // the phone's player takes a new setting about 30 times a second at most; the web players every frame
    if (N.ios || N.win || ts - GL.sent > 32 || !moving) { GL.sent = ts; sendFx(GL.snd); }
    if (moving) GL.raf = requestAnimationFrame(glideStep); else GL.t = 0;
  }
  function pushFx(now) {
    const tgt = stu.ab ? PLAIN : stu.v;
    if (!GL.snd || now === true) { GL.snd = { ...PLAIN, ...tgt }; cancelAnimationFrame(GL.raf); GL.raf = 0; GL.t = 0; sendFx(GL.snd); }
    else if (!GL.raf) GL.raf = requestAnimationFrame(glideStep);
    updateFxBadge();
  }
  // a studio copy's title ends with its label, like "(بطيء ٠٫٨٩×)": read it back to get the original title and how much it was slowed
  const numAr = (t) => +String(t).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace("٫", ".");
  function fxLabel(p) {
    p = String(p).trim();
    const m = p.match(/^(?:بطيء|سريع)\s*([٠-٩0-9]+(?:[٫.][٠-٩0-9]+)?)\s*×$/);
    if (m) return numAr(m[1]) || 1;
    if (p === "معدّلة" || p === "معدلة") return 1;
    const pr = [...BUILT, ...D.presets].find((x) => x.name === p && x.id !== "orig");
    return pr ? ((pr.v && pr.v.speed) || 1) : null;
  }
  function studioOf(title) {
    let base = String(title || ""), rate = 1, m;
    const labels = [];
    while ((m = base.match(/\s*\(([^()]*)\)\s*$/))) {
      const parts = m[1].split(" + "), sp = parts.map(fxLabel);
      if (sp.some((x) => x == null)) break;
      sp.forEach((x) => { rate *= x; }); labels.unshift(...parts.map((x) => x.trim()));
      base = base.slice(0, m.index);
    }
    return { base: base.trim() || String(title || ""), rate, labels };
  }
  function fxName(v) {
    if (isPlain(v)) return "";
    const p = [...BUILT, ...D.presets].find((x) => x.id === v.preset);
    if (p) return p.name;
    return v.speed !== 1 ? `${v.speed < 1 ? "بطيء" : "سريع"} ${AR(v.speed.toFixed(2).replace(".", "٫"))}×` : "معدّلة";
  }
  function updateFxBadge() {
    if (!S.cur) return;
    const v = curFx(S.cur), n = v && !stu.ab ? fxName(v) : "", lk = !!D.prefs.lockFx && S.cur.kind === "audio";
    const b = $("#fxb"); if (b) { b.hidden = !n && !lk; b.innerHTML = (lk ? icon("lock") : "") + esc(n || (lk ? "الأصلي" : "")); b.classList.toggle("lk", lk); }
    $("#miniS").innerHTML = esc(S.cur.artist || "غير معروف") + (n ? ` · <span class="sp">${esc(n)}</span>` : "");
    $("#tStu").classList.toggle("on", !!n);
  }
  const ROWS = [
    ["speed", "السرعة", 0.5, 1.5, 0.01, 1, (x) => x.toFixed(2) + "×"],
    ["pitch", "الطبقة", -12, 12, 0.1, 0, (x) => (x > 0 ? "+" : "") + x.toFixed(1) + " st"],
    ["reverb", "الريڤيرب", 0, 100, 1, 0, (x) => x ? Math.round(x) + "%" : "مطفي"],
    ["bass", "الجهير", -12, 12, 1, 0, (x) => (x > 0 ? "+" : "") + Math.round(x) + " dB"],
    ["treble", "الحدة", -12, 12, 1, 0, (x) => (x > 0 ? "+" : "") + Math.round(x) + " dB"],
    ["eightD", "الدوران 8D", 0, 100, 1, 0, (x) => x ? Math.round(x) + "%" : "مطفي"],
    ["lofi", "لو-فاي", 0, 100, 1, 0, (x) => x ? Math.round(x) + "%" : "مطفي"],
  ];
  function renderStudio() {
    const it = S.cur; if (!it) return;
    $("#sSong").textContent = `${it.title} · ${it.artist || "غير معروف"}`;
    const v = stu.ab ? PLAIN : stu.v;
    $("#sAB").textContent = stu.ab ? "تسمع: الأصلي" : "تسمع: المعدّل"; $("#sAB").classList.toggle("on", stu.ab);
    const lk = !!D.prefs.lockFx; $("#sLock").classList.toggle("on", lk); $("#sLock").setAttribute("aria-pressed", lk); $("#sLock span").textContent = lk ? "مثبّت" : "ثبّته";
    $("#sNote").textContent = lk ? "التعديل مثبّت: يكمل معك على كل أغنية تشغّلها لين تفك القفل. اضغط مرتين على أي بار يرجع لوضعه الطبيعي"
      : "التعديل يتحفظ لكل أغنية لحالها، والقفل يخليه يكمل معك على كل الأغاني. اضغط مرتين على أي بار يرجع لوضعه الطبيعي";
    const all = [...BUILT, ...D.presets.map((p) => ({ ...p, mine: true }))];
    $("#sPresets").innerHTML = all.map((p) => `<button class="pr${p.mine ? " mine" : ""}${stu.preset === p.id ? " on" : ""}" data-p="${p.id}">${p.mine ? "★ " : ""}${esc(p.name)}</button>`).join("")
      + `<button class="pr add" id="sSave">${icon("plus")}احفظ كإعداد</button>`;
    renderMineBar();
    $("#sLink").classList.toggle("on", !!stu.v.linked);
    $("#sRows").innerHTML = ROWS.map(([k, label, a, b, st, z, f]) => {
      let x = k === "pitch" && v.linked ? 12 * Math.log2(v.speed) : v[k];
      const pc = (y) => ((y - a) / (b - a)) * 100, p = pc(x), zp = pc(z), on = Math.abs(x - z) > 0.001, lock = k === "pitch" && v.linked;
      const rooms = k === "reverb" ? `<div class="rooms${on ? " on" : ""}">${ROOMS.map(([r, n]) => `<button class="pr${(v.room || "hall") === r ? " on" : ""}" data-room="${r}">${n}</button>`).join("")}</div>` : "";
      return `<div class="slr${on ? " on" : ""}${lock ? " lock" : ""}" data-row="${k}"><div class="sl-h"><span>${lock ? "الطبقة (مربوطة بالسرعة)" : label}</span><b>${f(x)}</b></div>
        <div class="rng"><span class="tk"></span><span class="fl" style="left:${Math.min(p, zp)}%;width:${Math.abs(p - zp)}%"></span><span class="z" style="left:${zp}%"></span><span class="mk" style="left:${p}%"></span>
        <input type="range" min="${a}" max="${b}" step="${st}" value="${x}" data-k="${k}" aria-label="${label}"${lock ? " disabled" : ""}></div>${rooms}</div>`;
    }).join("");
  }
  const ROOMS = [["room", "غرفة"], ["hall", "قاعة"], ["stage", "مسرح كبير"]];
  let fxT = 0;
  function setRow(k, x, snap) {
    const row = $(`#sRows .slr[data-row="${k}"]`), def = ROWS.find((r) => r[0] === k); if (!row || !def) return;
    x = Math.max(def[2], Math.min(def[3], Math.round(x / def[4]) * def[4]));
    // a small pull toward the normal value, so it is easy to land on
    if (snap !== false) { if (k === "speed" && Math.abs(x - 1) < 0.02) x = 1; if (k !== "speed" && Math.abs(x) < (k === "pitch" ? 0.2 : 1.2)) x = 0; }
    if (stu.v[k] === x && !stu.ab) return;
    stu.v[k] = x; stu.ab = false; stu.preset = ""; renderMineBar();
    $("#sAB").textContent = "تسمع: المعدّل"; $("#sAB").classList.remove("on");
    const pc = (y) => ((y - def[2]) / (def[3] - def[2])) * 100, p = pc(x), zp = pc(def[5]);
    $(".mk", row).style.left = p + "%"; $(".fl", row).style.left = Math.min(p, zp) + "%"; $(".fl", row).style.width = Math.abs(p - zp) + "%";
    $(".sl-h b", row).textContent = def[6](x); row.classList.toggle("on", Math.abs(x - def[5]) > 0.001);
    const rm = $(".rooms", row); if (rm) rm.classList.toggle("on", x > 0);
    $("input", row).value = x;
    if (k === "speed" && stu.v.linked) {
      const pr = $('#sRows .slr[data-row="pitch"]'), pd = ROWS.find((r) => r[0] === "pitch"), y = 12 * Math.log2(x);
      if (pr) { const q = ((y - pd[2]) / (pd[3] - pd[2])) * 100, qz = ((0 - pd[2]) / (pd[3] - pd[2])) * 100;
        $(".mk", pr).style.left = q + "%"; $(".fl", pr).style.left = Math.min(q, qz) + "%"; $(".fl", pr).style.width = Math.abs(q - qz) + "%";
        $(".sl-h b", pr).textContent = pd[6](y); pr.classList.toggle("on", Math.abs(y) > 0.001); }
    }
    pushFx();
    clearTimeout(fxT); fxT = setTimeout(saveSongFx, 250);
  }
  $("#sRows").addEventListener("input", (e) => { const k = e.target.dataset.k; if (k) setRow(k, +e.target.value); });
  $("#sRows").addEventListener("click", (e) => {
    const b = e.target.closest("[data-room]"); if (!b) return;
    stu.v.room = b.dataset.room; stu.ab = false; stu.preset = ""; renderMineBar();
    $$("#sRows [data-room]").forEach((x) => x.classList.toggle("on", x === b));
    if (!stu.v.reverb) setRow("reverb", 30); else { pushFx(); saveSongFx(); }
  });
  // the finger moves the value by how far it slides (it never jumps to where it lands), and two quick taps put it back to normal
  (() => {
    let d = null, lastUp = { k: "", t: 0, x: 0 };
    const box = $("#sRows");
    box.addEventListener("pointerdown", (e) => {
      const rng = e.target.closest(".rng"); if (!rng || e.button > 0) return;
      const row = rng.closest(".slr"), k = row.dataset.row, def = ROWS.find((r) => r[0] === k);
      if (!def || row.classList.contains("lock")) return;
      const now = performance.now();
      if (lastUp.k === k && now - lastUp.t < 330 && Math.abs(e.clientX - lastUp.x) < 40) {
        lastUp = { k: "", t: 0, x: 0 };
        row.classList.remove("reset"); void row.offsetWidth; row.classList.add("reset");
        GL.tau = 140; setRow(k, def[5], false); setTimeout(() => { GL.tau = 70; }, 500); buzz();
        d = null; return;
      }
      d = { k, def, row, rng, id: e.pointerId, x0: e.clientX, y0: e.clientY, v0: +(stu.v[k] ?? def[5]), w: rng.getBoundingClientRect().width, go: e.pointerType !== "touch", moved: false };
      if (d.go) { try { rng.setPointerCapture(e.pointerId); } catch (_) {} row.classList.add("drag"); }
    });
    box.addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.go) {
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { d = null; return; }
        if (Math.abs(dx) < 4) return;
        d.go = true; d.x0 = e.clientX; d.row.classList.add("drag"); try { d.rng.setPointerCapture(e.pointerId); } catch (_) {}
        return;
      }
      e.preventDefault(); d.moved = true;
      setRow(d.k, d.v0 + ((e.clientX - d.x0) / d.w) * (d.def[3] - d.def[2]));
    });
    const up = (e) => {
      if (!d || e.pointerId !== d.id) return;
      d.row.classList.remove("drag");
      lastUp = d.moved ? { k: "", t: 0, x: 0 } : { k: d.k, t: performance.now(), x: e.clientX };
      if (d.moved) saveSongFx();
      d = null;
    };
    box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  })();
  let rsT = 0; const renderStudioSoon = () => { clearTimeout(rsT); rsT = setTimeout(renderStudio, 250); };
  $("#sRows").addEventListener("change", () => { $$("#sPresets button.on").forEach((b) => b.classList.remove("on")); });
  function saveSongFx() {
    if (!S.cur || S.cur.kind !== "audio") return;
    if (D.prefs.lockFx) { D.prefs.lockFx = { ...stu.v, preset: stu.preset, base: stu.base }; saveData(); return; }
    if (isPlain(stu.v)) delete D.fx[S.cur.id]; else D.fx[S.cur.id] = { ...stu.v, preset: stu.preset, base: stu.base };
    saveData();
  }
  const KEYS = ["speed", "pitch", "reverb", "bass", "treble", "eightD", "lofi"];
  const sameFx = (a, b) => KEYS.every((k) => Math.abs((a[k] ?? PLAIN[k]) - (b[k] ?? PLAIN[k])) < 0.001) && !!a.linked === !!b.linked;
  // a short read of what a setting does, like "0.89× · صدى 40% · جهير +3"
  function fxSummary(v) {
    const o = [];
    if (Math.abs(v.speed - 1) > 0.001) o.push(AR(v.speed.toFixed(2).replace(".", "٫")) + "×");
    if (!v.linked && Math.abs(v.pitch) > 0.05) o.push("طبقة " + (v.pitch > 0 ? "+" : "") + AR(v.pitch.toFixed(1).replace(".", "٫")));
    if (v.reverb) o.push("ريڤيرب " + AR(Math.round(v.reverb)) + "٪");
    if (v.bass) o.push("جهير " + (v.bass > 0 ? "+" : "") + AR(Math.round(v.bass)));
    if (v.treble) o.push("حدة " + (v.treble > 0 ? "+" : "") + AR(Math.round(v.treble)));
    if (v.eightD) o.push("8D " + AR(Math.round(v.eightD)) + "٪");
    if (v.lofi) o.push("لو-فاي " + AR(Math.round(v.lofi)) + "٪");
    return o.join(" · ") || "بدون تعديل";
  }
  // the bar under the settings: shows while the sound comes from one of his own settings
  function renderMineBar() {
    const bar = $("#sMine"), p = mineP(stu.base);
    if (!p) { bar.hidden = true; bar.innerHTML = ""; return; }
    const changed = !sameFx(stu.v, p.v);
    bar.hidden = false;
    bar.innerHTML = `<div class="mh"><b>★ ${esc(p.name)}</b><span>${changed ? "عدّلت عليه، والتعديل ما انحفظ فيه" : fxSummary(p.v)}</span></div>
      <div class="ma">${changed ? `<button class="pr g" data-m="update">${icon("check")}احفظ التعديل</button>` : ""}<button class="pr" data-m="rename">${icon("pen")}غيّر الاسم</button><button class="pr d" data-m="del">${icon("trash")}احذف</button><button class="pr ic2" data-m="more" aria-label="خيارات أكثر">${icon("more")}</button></div>`;
  }
  function usePreset(p) {
    stu = { v: { ...PLAIN, ...p.v }, ab: false, preset: p.id, base: mineP(p.id) ? p.id : "" };
    saveSongFx(); pushFx(); renderStudio(); buzz();
  }
  function namePreset(title, value, done) {
    openSheet(`<h3>${title}</h3><input class="field" id="psName" maxlength="24" placeholder="اكتب اسم الإعداد" value="${esc(value || "")}"><button class="solid pr" id="psOk">احفظ</button><button class="soft pr" data-x>إلغاء</button>`);
    setTimeout(() => { const f = $("#psName"); if (f) { f.focus(); f.select(); } }, 300);
    const go = () => { const n = $("#psName").value.trim(); if (!n) { toast("اكتب اسم للإعداد"); return; } closeSheet(); done(n); };
    $("#psOk").onclick = go; $("#psName").onkeydown = (e) => { if (e.key === "Enter") go(); };
  }
  function presetAct(id, a) {
    const p = mineP(id); if (!p) return;
    if (a === "apply") usePreset(p);
    else if (a === "update") {
      p.v = { ...stu.v }; stu.preset = p.id; stu.base = p.id;
      // songs that were set to this setting follow the new version
      for (const k in D.fx) if (D.fx[k].preset === p.id) D.fx[k] = { ...p.v, preset: p.id, base: p.id };
      saveSongFx(); saveData(); renderStudio(); toast(`انحفظ التعديل في «${p.name}»`);
    } else if (a === "rename") namePreset("غيّر اسم الإعداد", p.name, (n) => { p.name = n; saveData(); renderStudio(); updateFxBadge(); toast(`صار اسمه «${n}»`); });
    else if (a === "copy") {
      const c = { id: "u" + Date.now().toString(36), name: (p.name + " ٢").slice(0, 24), v: { ...p.v } };
      D.presets.splice(D.presets.indexOf(p) + 1, 0, c); saveData(); renderStudio(); toast(`انضافت نسخة «${c.name}»`);
    } else if (a === "first") { D.presets.splice(D.presets.indexOf(p), 1); D.presets.unshift(p); saveData(); renderStudio(); }
    else if (a === "del") {
      openSheet(`<h3>تحذف «${esc(p.name)}»؟</h3><p>الأغاني اللي عليها هالإعداد تبقى بنفس صوتها، بس الإعداد يختفي من القائمة.</p><button class="solid pr danger" id="psDel">احذف</button><button class="soft pr" data-x>إلغاء</button>`);
      $("#psDel").onclick = () => {
        D.presets.splice(D.presets.indexOf(p), 1);
        for (const k in D.fx) { if (D.fx[k].preset === id) D.fx[k].preset = ""; if (D.fx[k].base === id) D.fx[k].base = ""; }
        if (stu.preset === id) stu.preset = ""; if (stu.base === id) stu.base = "";
        saveSongFx(); closeSheet(); renderStudio(); updateFxBadge(); toast(`انحذف «${p.name}»`);
      };
    } else if (a === "more") presetSheet(id);
  }
  // long press on a setting: everything you can do with it
  function presetSheet(id) {
    const mine = mineP(id), p = mine || BUILT.find((x) => x.id === id); if (!p) return;
    const changed = mine && stu.base === id && !sameFx(stu.v, mine.v);
    openSheet(`<div class="pshead"><b>${mine ? "★ " : ""}${esc(p.name)}</b><span>${fxSummary({ ...PLAIN, ...p.v })}</span></div>
      <button class="opt" data-pa="apply">${icon("play")}<span class="flex">طبّقه على الأغنية</span></button>
      ${mine ? `${changed ? `<button class="opt" data-pa="update">${icon("check")}<span class="flex">احفظ تعديلك الحالي فيه</span></button>` : ""}
      <button class="opt" data-pa="rename">${icon("pen")}<span class="flex">غيّر الاسم</span></button>
      <button class="opt" data-pa="copy">${icon("plus")}<span class="flex">سوّ نسخة منه</span></button>
      ${D.presets[0] !== mine ? `<button class="opt" data-pa="first">${icon("fire")}<span class="flex">قدّمه أول إعداداتك</span></button>` : ""}
      <button class="opt danger" data-pa="del">${icon("trash")}<span class="flex">احذف الإعداد</span></button>`
      : `<button class="opt" data-pa="mine">${icon("plus")}<span class="flex">احفظ نسخة منه في إعداداتك</span></button>`}`);
    $("#sheet").onclick = (e) => {
      const b = e.target.closest("[data-pa]"); if (!b) return;
      const a = b.dataset.pa;
      if (a === "mine") { closeSheet(); namePreset("احفظ نسخة منه", p.name, (n) => { const c = { id: "u" + Date.now().toString(36), name: n, v: { ...PLAIN, ...p.v } }; D.presets.push(c); saveData(); renderStudio(); toast(`انحفظ «${n}»`); }); return; }
      if (a === "apply" && !mine) { closeSheet(); usePreset(p); return; }
      if (a !== "rename" && a !== "del") closeSheet();
      presetAct(id, a);
    };
  }
  let pTimer = 0, pLong = false, pAt = null;
  $("#sPresets").addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-p]"); if (!b || e.button > 0) return;
    pLong = false; pAt = { x: e.clientX, y: e.clientY };
    clearTimeout(pTimer); pTimer = setTimeout(() => { pLong = true; buzz(); presetSheet(b.dataset.p); }, 480);
  });
  const pCancel = (e) => { if (!pAt) return; if (e.type === "pointermove" && Math.hypot(e.clientX - pAt.x, e.clientY - pAt.y) < 10) return; clearTimeout(pTimer); pAt = null; };
  ["pointermove", "pointerup", "pointercancel"].forEach((t) => $("#sPresets").addEventListener(t, pCancel, { passive: true }));
  $("#sPresets").addEventListener("contextmenu", (e) => { const b = e.target.closest("[data-p]"); if (!b) return; e.preventDefault(); if (!pLong) { clearTimeout(pTimer); pLong = true; presetSheet(b.dataset.p); } });
  $("#sPresets").addEventListener("click", (e) => {
    if (pLong) { pLong = false; return; }
    if (e.target.closest("#sSave")) { saveNew(); return; }
    const b = e.target.closest("[data-p]"); if (!b) return;
    const p = [...BUILT, ...D.presets].find((x) => x.id === b.dataset.p); if (!p) return;
    usePreset(p);
  });
  $("#sMine").addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (b && stu.base) presetAct(stu.base, b.dataset.m); });
  $("#sAB").addEventListener("click", () => { stu.ab = !stu.ab; pushFx(); renderStudio(); });
  $("#sLink").addEventListener("click", () => { stu.v.linked = !stu.v.linked; if (!stu.v.linked) stu.v.pitch = 0; saveSongFx(); pushFx(); renderStudio(); });
  function saveNew() {
    if (isPlain(stu.v)) { toast("عدّل شي أول، بعدين احفظه"); return; }
    namePreset("احفظ الإعداد", "", (n) => { const p = { id: "u" + Date.now().toString(36), name: n, v: { ...stu.v } }; D.presets.push(p); stu.preset = p.id; stu.base = p.id; saveSongFx(); saveData(); renderStudio(); toast(`انحفظ «${n}»`); });
  }
  $("#sExport").addEventListener("click", () => {
    if (!S.cur || isPlain(stu.v)) { toast("عدّل شي أول، بعدين صدّر"); return; }
    if (!has("exportFx")) { toast("التصدير يشتغل في نسخة الجوال والكمبيوتر"); return; }
    if (S.cur && S.cur.id < 0) { toast("نزّلها على جوالك أول، وبعدها تقدر تصدّر نسخة معدّلة", 4500); return; }
    // a copy of a copy: one label for the total, not "(بطيء ٠٫٨٩×) (بطيء ٠٫٨٩×)"
    const st = studioOf(S.cur.title), nm = fxName(stu.v) || "معدّلة";
    let name = nm, base = "";
    if (st.labels.length) {
      base = st.base;
      const speedOnly = (l) => /×$/.test(l);
      name = st.labels.every(speedOnly) && speedOnly(nm) ? (fxName({ ...PLAIN, speed: +(st.rate * stu.v.speed).toFixed(2) }) || "معدّلة") : [...st.labels, nm].join(" + ");
    }
    N.exportFx(S.cur.id, JSON.stringify({ ...toNative(stu.v), reverbPct: stu.v.reverb, eightDPct: stu.v.eightD, lofiPct: stu.v.lofi, name, base }));
    toast("أجهّز النسخة المعدّلة… تنضاف لمكتبتك لما تخلص", 4000);
  });
  $("#tStu").addEventListener("click", () => { if (!S.cur) return; if (S.cur.kind === "video") { toast("الاستوديو للأغاني بس"); return; } renderStudio(); $("#studio").classList.add("on"); });
  $("#sClose").addEventListener("click", () => $("#studio").classList.remove("on"));
  $("#sLock").addEventListener("click", () => setLock(!D.prefs.lockFx));

  // ---------- lyrics ----------
  // each line reads in its own language's direction: Arabic right to left, English left to right
  const lineDir = (t) => { const m = String(t || "").match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]|[A-Za-z\u00C0-\u024F\u0400-\u04FF]/); return m && /[A-Za-z\u00C0-\u024F\u0400-\u04FF]/.test(m[0]) ? "ltr" : "rtl"; };
  let lyrOn = false, LY = null, lyrIdx = -2;
  $("#tLyr").addEventListener("click", () => { if (!S.cur) return; lyrOn = true; $("#lyr").classList.add("on"); loadLyrics(); wake(); });
  $("#lClose").addEventListener("click", () => { lyrOn = false; $("#lyr").classList.remove("on"); });
  function loadLyrics() {
    const it = S.cur; if (!it) return;
    $("#lArt").setAttribute("style", artStyle(it)); $("#lArt").innerHTML = artInner(it);
    $("#lT").textContent = it.title; $("#lA").textContent = it.artist || "";
    LY = { id: it.id, loading: true }; lyrIdx = -2;
    $("#llist").style.transform = ""; $("#lbody").classList.add("free");
    $("#llist").innerHTML = `<div class="plain" style="opacity:.6">أدوّر على الكلمات…</div>`; $("#lSrc").textContent = "";
    if (has("lyrics")) N.lyrics(it.id); else showLyrics({ id: it.id });
  }
  const SRC = { file: "من ملف بجانب الأغنية", tags: "من داخل الملف", lrclib: "من LRCLIB", pasted: "انت لصقتها" };
  function parseLrc(t, k) {
    k = k || 1;
    const out = [];
    for (const line of t.split("\n")) {
      const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
      if (!stamps.length) continue;
      const text = line.replace(/\[[^\]]*\]/g, "").trim();
      for (const m of stamps) out.push({ t: (+m[1] * 60 + +m[2] + (m[3] ? +("0." + m[3]) : 0)) * k, text });
    }
    out.sort((a, b) => a.t - b.t);
    const res = [];
    out.forEach((l, i) => {
      const next = out[i + 1] ? out[i + 1].t : l.t + 6;
      if (!l.text) { if (next - l.t > 5) res.push({ t: l.t, end: next, dots: true }); return; }
      // each word's share of the line goes by its length, so long words take longer to fill
      const ws = l.text.split(/\s+/), wt = ws.map((w) => w.length + 1), sum = wt.reduce((a, b) => a + b, 0);
      let acc = 0; const cum = wt.map((x) => (acc += x) / sum);
      res.push({ t: l.t, end: next, text: l.text, cum, sing: Math.min(Math.max(0.6, (next - l.t) * 0.92), Math.max(2.4, l.text.length * 0.17)) });
    });
    if (res.length && res[0].t > 6) res.unshift({ t: 0, end: res[0].t, dots: true });
    return res;
  }
  function showLyrics(d) {
    if (!S.cur || d.id !== S.cur.id) return;
    const box = $("#llist");
    $("#lSrc").textContent = SRC[d.source] || "";
    document.documentElement.style.setProperty("--lsz", D.prefs.lSize + "px");
    if (d.synced) {
      const k = d.source === "lrclib" && D.lyrRate[d.id] ? 1 / D.lyrRate[d.id] : 1;
      LY = { id: d.id, lines: parseLrc(d.synced, k) }; lyrIdx = -2; litI = -1;
      $("#lbody").classList.remove("free");
      // the dots between verses follow the song's language, so an English song fills them left to right
      const ltr = LY.lines.filter((l) => l.text && lineDir(l.text) === "ltr").length, rtl = LY.lines.filter((l) => l.text && lineDir(l.text) === "rtl").length;
      const songDir = ltr > rtl ? "ltr" : "rtl";
      box.innerHTML = LY.lines.map((l, i) => l.dots ? `<div class="ln dots" data-li="${i}" dir="${songDir}"><i></i><i></i><i></i></div>`
        : `<button class="ln" data-li="${i}" dir="${lineDir(l.text)}">${l.text.split(/\s+/).map((w) => `<span class="w">${esc(w)}</span>`).join(" ")}</button>`).join("");
      tickLyrics(true);
    } else if (d.plain) {
      LY = { id: d.id, plain: true };
      $("#lbody").classList.add("free"); box.style.transform = "";
      box.innerHTML = `<div class="plain">${String(d.plain).split(/\r?\n/).map((t) => `<span class="pl" dir="${lineDir(t)}">${esc(t)}</span>`).join("")}</div>`;
    } else {
      LY = { id: d.id, none: true };
      $("#lbody").classList.add("free"); box.style.transform = "";
      const can = has("lyricsSearch");
      // first time for this song: look for the words by itself, and only hand him the search list if it can't settle on one
      if (can && !AUTO.has(d.id)) {
        AUTO.add(d.id);
        box.innerHTML = `<div class="empty lnone"><span class="lic">${icon("lyrics")}</span><b>أدوّر على الكلمات…</b><span class="ls">لحظات وتطلع لك</span><div class="lwait"><i></i></div></div>`;
        LF = { ...lyrQuery(S.cur), id: d.id, loading: true, auto: true };
        N.lyricsSearch(d.id, LF.qs);
        return;
      }
      box.innerHTML = `<div class="empty lnone"><span class="lic">${icon("lyrics")}</span><b>ما لقيت كلمات لهذي الأغنية</b><span class="ls">${can ? "دوّر عليها واختر الصحيحة، وتنطبق على الأغنية على طول" : "تقدر تلصقها بنفسك، وإذا فيها توقيت تمشي مع الصوت"}</span>
        <div class="lbtns">${can ? `<button class="lbt g pr" id="lFind2">${icon("search")}حمّل الكلمات</button>` : ""}<button class="lbt${can ? "" : " g"} pr" id="lPaste">${icon("paste")}${can ? "الصقها بنفسك" : "الصق الكلمات"}</button></div></div>`;
      $("#lPaste").onclick = pasteLyrics;
      if (can) $("#lFind2").onclick = () => findLyrics();
    }
  }
  // search LRCLIB by any words he types, list what comes back, and the one he taps becomes this song's words
  let LF = null;
  const AUTO = new Set();
  // the song as LRCLIB knows it: no studio label, no "Official Video", the singer's name with it
  const JUNKW = /\s*[([](official|lyric|lyrics|audio|video|music video|hd|hq|4k|visualizer|remastered|كليب|فيديو|حصري)[^)\]]*[)\]]/gi;
  function songRef(it) {
    const st = studioOf(it.title);
    let t = st.base.replace(JUNKW, "").replace(/\s*[|｜].*$/, "").trim(), a = String(it.artist || "").replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "").trim();
    if (/^(unknown|غير معروف|<unknown>)$/i.test(a)) a = "";
    const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (m) { if (!a) { a = m[1].trim(); t = m[2].trim(); } else if (sim(m[1], a) >= 0.6) t = m[2].trim(); }
    t = t.replace(/\s*[([]\s*(?:feat|ft)\.?\s[^)\]]*[)\]]/i, "").trim();
    return { t, a, rate: st.rate, dur: +it.duration || 0 };
  }
  function lyrQuery(it) {
    const ref = songRef(it), q = (ref.t + (ref.a ? " " + ref.a : "")).trim();
    return { q, qs: JSON.stringify({ q, track: ref.t, artist: ref.a }), ref };
  }
  // how alike two names are, from 0 to 1: the words they share, or one written inside the other
  const NORM = (x) => String(x || "").normalize("NFKC").toLowerCase().replace(/[ً-ٰٟـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/[’'`]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const STOPW = new Set(["the", "a", "an", "ft", "feat", "featuring", "and", "x", "with"]);
  const toks = (x) => NORM(x).split(" ").filter((w) => w && !STOPW.has(w));
  function sim(a, b) {
    const A = toks(a), B = toks(b);
    if (!A.length || !B.length) return 0;
    const sb = new Set(B); let n = 0; for (const w of A) if (sb.has(w)) n++;
    let d = 2 * n / (A.length + B.length);
    const ca = A.join(""), cb = B.join("");
    if (ca === cb) d = 1;
    else if (Math.min(ca.length, cb.length) > 3 && (ca.includes(cb) || cb.includes(ca))) d = Math.max(d, 0.2 + 0.8 * Math.min(ca.length, cb.length) / Math.max(ca.length, cb.length));
    return d;
  }
  // how one result fits his song: title and singer (either way round, some files have them swapped), and length
  function judge(r, ref) {
    let ts, as;
    if (ref.free) { const q = toks(ref.free), have = new Set(toks(r.title + " " + r.artist)); ts = q.length ? q.filter((w) => have.has(w)).length / q.length : 0; as = ts; }
    else {
      const t1 = sim(r.title, ref.t), a1 = ref.a ? sim(r.artist, ref.a) : 0, t2 = ref.a ? sim(r.title, ref.a) : 0, a2 = ref.a ? sim(r.artist, ref.t) : 0;
      [ts, as] = t2 + a2 > t1 + a1 + 0.2 ? [t2, a2] : [t1, a1];
    }
    // the original's length: a slowed copy is longer, so compare against what the original would be
    let gap = Infinity, rate = 1;
    if (ref.dur && r.duration) for (const k of ref.rate !== 1 ? [ref.rate, 1] : [1]) { const g = Math.abs(r.duration - ref.dur * k); if (g < gap) { gap = g; rate = k; } }
    const noArtist = !ref.free && !ref.a;
    const fits = gap <= 3, close = gap <= 2;
    const keep = ref.free ? ts >= 0.6 : ts >= 0.5 && (noArtist || as >= 0.34 || (fits && ts >= 0.6));
    const loose = !ref.free && ts >= 0.75;
    const exact = !ref.free && r.synced && close && ts >= 0.85 && (as >= 0.6 || (noArtist && gap <= 1.5));
    // the singer's name may be written in the other alphabet (عبدالمجيد / Abdul Majeed): then a close length and title are enough
    const AR_ = /[\u0600-\u06FF]/, otherScript = !!ref.a && AR_.test(r.artist || "") !== AR_.test(ref.a);
    const sure = exact || (!ref.free && r.synced && gap <= 1.5 && ts >= 0.85 && (as >= 0.34 || otherScript));
    return { ts, as, gap, rate, keep, loose, exact, sure, tag: exact ? "exact" : r.synced ? (fits ? "sync" : ref.dur && r.duration ? "other" : "timed") : "plain" };
  }
  function ranked(items, ref) {
    const all = items.map((r) => ({ ...r, j: judge(r, ref) }));
    const order = { exact: 0, sync: 1, timed: 2, other: 3, plain: 4 };
    const sort = (x) => x.sort((p, q) => order[p.j.tag] - order[q.j.tag] || (q.j.ts * 0.65 + q.j.as * 0.35) - (p.j.ts * 0.65 + p.j.as * 0.35) || p.j.gap - q.j.gap);
    const keep = sort(all.filter((r) => r.j.keep));
    if (keep.length) return { list: keep.slice(0, 12), near: false };
    return { list: sort(all.filter((r) => r.j.loose)).slice(0, 6), near: true };
  }
  function findLyrics(q, have) {
    const it = S.cur; if (!it || !has("lyricsSearch")) return;
    const def = lyrQuery(it);
    LF = have || { ...def, id: it.id, loading: true };
    const shown = have ? have.q : def.q;
    openSheet(`<h3>حمّل الكلمات</h3><form id="lfF" class="lfF"><input class="field" id="lfQ" dir="auto" value="${esc(shown)}" placeholder="اسم الأغنية واسم المغني" enterkeyhint="search"><button class="pr" aria-label="ابحث">${icon("search")}</button></form><div id="lfR"></div>`);
    $("#lfF").onsubmit = (e) => {
      e.preventDefault(); const v = $("#lfQ").value.trim(); if (!v) return; $("#lfQ").blur();
      const d2 = lyrQuery(it);
      LF = v === d2.q ? { ...d2, id: it.id, loading: true } : { id: it.id, q: v, qs: v, ref: { free: v, rate: d2.ref.rate, dur: d2.ref.dur }, loading: true };
      renderFound(); N.lyricsSearch(it.id, LF.qs);
    };
    $("#sheet").onclick = (e) => {
      const b = e.target.closest("[data-lf]"); if (!b || !LF || !LF.shown) return;
      const r = LF.shown[+b.dataset.lf]; if (!r) return;
      b.classList.add("busy"); LF.picked = r; keepRate(LF.id, r); N.lyricsPick(LF.id, r.key);
    };
    renderFound();
    if (!have) N.lyricsSearch(it.id, LF.qs);
    else if (!(have.shown || []).length) setTimeout(() => { const f = $("#lfQ"); if (f) { f.focus(); f.select(); } }, 350);
  }
  // timed words from the original, on a slowed copy: stretch the timing by the same amount
  function keepRate(id, r) {
    if (r.synced && r.j && Math.abs(r.j.rate - 1) > 0.001 && r.j.gap <= 3) D.lyrRate[id] = r.j.rate; else if (r.synced && r.j && r.j.tag === "other" && LF && LF.ref && LF.ref.rate !== 1) D.lyrRate[id] = LF.ref.rate; else delete D.lyrRate[id];
    saveData();
  }
  const BADGE = { exact: ["ok", "مطابقة"], sync: ["on", "تمشي مع الأغنية"], timed: ["", "فيها توقيت"], other: ["warn", "توقيتها لنسخة ثانية"], plain: ["", "كلمات بس"] };
  function renderFound() {
    const el = $("#lfR"); if (!el || !LF) return;
    if (LF.loading) { el.innerHTML = `<div class="wait"><i></i>أدوّر على الكلمات…</div>`; return; }
    if (LF.error) { el.innerHTML = `<div class="bad">${esc(LF.error)}</div>`; return; }
    const its = LF.shown || [];
    if (!its.length) { el.innerHTML = `<div class="bad">${LF.ref && LF.ref.free ? "ما لقيت أغنية بهالكلمات. جرّب اسم الأغنية واسم المغني، أو اكتبهم بالإنجليزي" : "ما لقيت هالأغنية عند موقع الكلمات. جرّب تكتب اسمها واسم المغني بالإنجليزي أو بالعربي وابحث"}</div>`; return; }
    const rate = LF.ref && LF.ref.rate !== 1 ? LF.ref.rate : 0;
    el.innerHTML = (LF.near ? `<p class="lfn">ما لقيت نفس الأغنية بنفس المغني. هذي بنفس الاسم، تأكد قبل تختار</p>` : "")
      + (rate ? `<p class="lfn">أغنيتك نسخة ${rate < 1 ? "مبطّأة" : "مسرّعة"} ${AR(rate.toFixed(2).replace(".", "٫"))}×، فأقارن بطول الأغنية الأصلية وأضبط توقيت الكلمات عليها</p>` : "")
      + its.map((r, i) => {
        const [cls, label] = BADGE[r.j.tag];
        return `<button class="lfr pr${r.j.tag === "exact" ? " ex" : ""}" data-lf="${i}"><span class="tx"><b class="t">${esc(r.title)}</b><span class="t">${esc(r.artist)}${r.duration ? ` · ${AR(fmt(r.duration))}` : ""}</span>${r.first ? `<i class="t" dir="${lineDir(r.first)}">${esc(r.first)}</i>` : ""}</span><span class="bd ${cls}">${label}</span></button>`;
      }).join("");
  }
  function onLyricsFound(d) {
    if (!LF || d.id !== LF.id || d.q !== LF.qs) return;
    const rk = ranked(d.items || [], LF.ref || { free: LF.q, rate: 1, dur: 0 });
    LF = { ...LF, loading: false, items: d.items || [], shown: rk.list, near: rk.near, error: d.error || "" };
    if (LF.auto) { autoSettle(); return; }
    renderFound();
  }
  // put the words on by itself only when it's surely the same song: same title and singer, same length, with timing
  function autoSettle() {
    const best = !LF.error && !LF.near ? (LF.shown || []).find((r) => r.j.sure) : null;
    if (best) { LF.picked = best; keepRate(LF.id, best); N.lyricsPick(LF.id, best.key); return; }
    const id = LF.id, have = { ...LF, auto: false, fromAuto: true };
    LF = null;
    if (S.cur && S.cur.id === id) showLyrics({ id });
    if (lyrOn && S.cur && S.cur.id === id && !sheetOn) findLyrics(have.q, have);
  }
  function onLyricsPicked(d) {
    if (!LF || d.id !== LF.id) return;
    if (LF.auto) {
      const have = { ...LF, auto: false, fromAuto: true }; LF = null;
      if (d.error) { delete D.lyrRate[d.id]; if (S.cur && S.cur.id === d.id) { showLyrics({ id: d.id }); if (lyrOn && !sheetOn) findLyrics(have.q, have); } return; }
      toast(have.picked && have.picked.j.tag === "exact" ? "لقيت الكلمات المطابقة ونزّلتها، وتمشي مع الأغنية" : "لقيت الكلمات ونزّلتها، وتمشي مع الأغنية"); return;
    }
    if (d.error) { delete D.lyrRate[d.id]; toast(d.error); $$(".lfr.busy").forEach((b) => b.classList.remove("busy")); return; }
    const tag = LF.picked && LF.picked.j ? LF.picked.j.tag : d.synced ? "sync" : "plain";
    closeSheet(); LF = null;
    toast(!d.synced ? "نزلت الكلمات" : tag === "exact" || tag === "sync" ? "نزلت الكلمات، وتمشي مع الأغنية"
      : "نزلت الكلمات. توقيتها لنسخة ثانية، فإذا تقدمت أو تأخرت اضبطها بأزرار التوقيت", 4500);
  }
  function pasteLyrics() {
    openSheet(`<h3>الصق الكلمات</h3><textarea class="field" id="lyTx" placeholder="الصق كلمات الأغنية هنا"></textarea><button class="solid pr" id="lyOk">احفظ</button>`);
    $("#lyOk").onclick = () => { const t = $("#lyTx").value; closeSheet(); delete D.lyrRate[S.cur.id]; saveData(); if (has("saveLyrics")) N.saveLyrics(S.cur.id, t); };
  }
  $("#llist").addEventListener("click", (e) => { const b = e.target.closest("[data-li]"); if (!b || !LY || !LY.lines) return; seekTo(Math.max(0, LY.lines[+b.dataset.li].t - D.prefs.lOff)); });
  $("#lMinus").addEventListener("click", () => { D.prefs.lOff = +(D.prefs.lOff - 0.5).toFixed(1); saveData(); toast(`توقيت الكلمات ${D.prefs.lOff > 0 ? "+" : ""}${D.prefs.lOff} ث`, 1500); tickLyrics(true); });
  $("#lPlus").addEventListener("click", () => { D.prefs.lOff = +(D.prefs.lOff + 0.5).toFixed(1); saveData(); toast(`توقيت الكلمات ${D.prefs.lOff > 0 ? "+" : ""}${D.prefs.lOff} ث`, 1500); tickLyrics(true); });
  $("#lFind").addEventListener("click", () => { if (has("lyricsSearch")) findLyrics(); else pasteLyrics(); });
  $("#lSize").addEventListener("click", () => { const z = [24, 28, 34]; D.prefs.lSize = z[(z.indexOf(D.prefs.lSize) + 1) % z.length] || 28; saveData(); document.documentElement.style.setProperty("--lsz", D.prefs.lSize + "px"); tickLyrics(true); });
  let litI = -1; const lyWave = { i: -1 };
  function tickLyrics(force) {
    const d = dur(), now = spos(); $("#lpb").style.width = (d ? Math.min(1, now / d) * 100 : 0) + "%";
    if (!LY || !LY.lines) return;
    const t = now + D.prefs.lOff;
    let i = -1; for (let k = 0; k < LY.lines.length; k++) { if (LY.lines[k].t <= t) i = k; else break; }
    const els = $("#llist").children;
    if (i !== lyrIdx || force) {
      // the line before is done: full colour, and the lift comes off its words
      if (lyrIdx >= 0 && els[lyrIdx] && lyrIdx !== i) els[lyrIdx].querySelectorAll(".w").forEach((w) => { w.style.setProperty("--p", "114%"); w.classList.remove("lit"); });
      lyrIdx = i;
      for (let k = 0; k < els.length; k++) { els[k].classList.toggle("on", k === i); els[k].classList.toggle("near", Math.abs(k - i) === 1); }
      const el = els[Math.max(0, i)];
      if (el) {
        const box = $("#lbody"), y = -(el.offsetTop - box.clientHeight * 0.32), prev = lyWave.i, jump = force || prev < 0 || Math.abs(i - prev) > 2;
        lyWave.i = i;
        for (let k = 0; k < els.length; k++) {
          // the line that starts moves first, the ones under it a moment later, so the words roll up like a wave
          const d = jump ? 0 : Math.max(0, Math.min(9, k - i + 1)) * 55;
          const s = els[k].style;
          s.transitionDelay = `0ms,0ms,${d}ms`;
          if (jump) { s.transition = "none"; s.setProperty("--ty", y + "px"); void els[k].offsetWidth; s.transition = ""; }
          else s.setProperty("--ty", y + "px");
        }
      }
      for (let k = 0; k < els.length; k++) if (k !== i) els[k].querySelectorAll(".w").forEach((w) => { w.style.setProperty("--p", k < i ? "114%" : "-14%"); w.classList.remove("lit"); });
    }
    const cur = els[i], L = LY.lines[i];
    if (cur && L && !L.dots) {
      // a soft edge sweeps through each word, at the speed the line is sung
      const ws = cur.querySelectorAll(".w"), p = Math.max(0, Math.min(1, (t - L.t) / L.sing)), cum = L.cum || [];
      ws.forEach((w, k) => {
        const a = k ? cum[k - 1] : 0, b = cum[k] || 1, x = Math.max(0, Math.min(1, (p - a) / Math.max(0.001, b - a)));
        const v = (x * 128 - 14).toFixed(1) + "%";
        if (w._p !== v) { w._p = v; w.style.setProperty("--p", v); }
        const lit = x > 0;
        if (w._l !== lit) { w._l = lit; w.classList.toggle("lit", lit); }
      });
    } else if (cur && L && L.dots) {
      const p = (t - L.t) / Math.max(1, L.end - L.t);
      cur.querySelectorAll("i").forEach((dt, k) => { const x = Math.max(0, Math.min(1, p * 3 - k)); dt.style.opacity = (0.3 + 0.7 * x).toFixed(2); dt.style.transform = `scale(${(0.8 + 0.25 * x).toFixed(3)})`; });
    }
  }

  // ---------- downloads ----------
  // search by name or paste a link; pick صوت or فيديو; then pick from the qualities the link really has
  let kind = "audio", pane = null, pending = null;
  const isUrl = (t) => /^https?:\/\/\S+$/i.test(t);
  const MB = (b) => b > 0 ? (b >= 1073741824 ? `${AR((b / 1073741824).toFixed(1))} ج.ب` : `${AR(b >= 104857600 ? Math.round(b / 1048576) : (b / 1048576).toFixed(1))} م.ب`) : "";
  const CODEC = { opus: "OPUS", mp4a: "AAC", vorbis: "Vorbis", mp3: "MP3", flac: "FLAC", alac: "ALAC", ac: "AC-3" };
  const codecName = (c) => CODEC[c] || String(c || "").toUpperCase();
  function setKind(k) {
    kind = k;
    $$("#kseg button").forEach((b) => { const on = b.dataset.k === k; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); });
    $("#kseg .k").style.right = k === "video" ? "calc(4px + (100% - 8px) / 2)" : "4px";
    if (pane && pane.type === "q") renderQ();
    if (pane && pane.type === "s" && pane.kind !== k && has("searchKind")) runSearch(pane.q);
  }
  $("#kseg").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) setKind(b.dataset.k); });
  const goLabel = () => { $("#goBtn").textContent = isUrl($("#url").value.trim()) ? "اعرض الجودات" : "ابحث"; };
  $("#url").addEventListener("input", goLabel);
  $("#pasteBtn").addEventListener("click", () => {
    Promise.resolve(N.paste()).then((r) => { const m = String(r || "").match(/https?:\/\/\S+/); if (m) { $("#url").value = m[0]; goLabel(); openFormats(m[0]); } else toast("ما فيه رابط منسوخ"); });
  });
  $("#grabf").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#url").value.trim();
    if (!v) { toast("اكتب اسم أغنية أو الصق رابط"); return; }
    $("#url").blur();
    if (isUrl(v)) openFormats(v);
    else if (N.ios && !has("search")) openFormats("ytsearch1:" + v, { title: v, artist: "أول نتيجة في يوتيوب" });
    else if (has("search") || has("searchKind")) runSearch(v);
    else toast("الصق رابط يبدأ بـ http أو https");
  });
  // songs mode lists songs, video mode lists videos
  function runSearch(v) {
    stopPreview();
    const mix = kind === "audio" && has("searchKind");
    pane = { type: "s", q: v, kind, loading: true, shown: mix ? 5 : 6, mix, vids: null, vLoading: mix, vShown: 5 }; renderPane();
    if (has("searchKind")) { N.searchKind(v, kind); if (mix) setTimeout(() => { if (pane && pane.q === v && pane.mix) N.searchKind(v, "video"); }, 50); }
    else N.search(v);
  }
  // a 30-second taste of a result before downloading it
  var PV = null;
  function stopPreview() { if (PV) { PV = null; if (has("previewStop")) N.previewStop(); paintPreview(); } }
  function paintPreview() {
    $$("#dlPane [data-pv]").forEach((b) => {
      const r = b.closest(".rs"), on = PV && PV.url === b.dataset.pv;
      const st = on ? PV.state : "";
      r.classList.toggle("pvon", !!on);
      b.className = "pv pr" + (st ? " " + st : "");
      b.setAttribute("aria-label", st === "playing" ? "وقّف المقطع" : "اسمع ٣٠ ثانية");
      b.innerHTML = st === "loading" ? "<i></i>" : icon(st === "playing" ? "pause" : "play");
      const bar = r.querySelector(".pvbar");
      if (bar) bar.remove();
      if (on && st === "playing") { const x = document.createElement("span"); x.className = "pvbar"; x.innerHTML = "<i></i>"; r.appendChild(x); }
    });
  }
  function onPreview(d) {
    if (!PV || d.url !== PV.url) return;
    if (d.state === "ended") { PV = null; paintPreview(); return; }
    if (d.state === "error") { PV = null; paintPreview(); toast(d.error || "ما قدرت أشغّل المقطع"); return; }
    PV.state = d.state; paintPreview();
  }
  function openFormats(url, item) {
    stopPreview();
    if (!has("formats")) { begin(url, { mode: kind === "video" ? "video" : "best", fmt: "", height: 0 }); return; }
    pane = { type: "q", url, item: item || null, back: pane && pane.type === "s" ? pane : null, loading: true, pick: 0 };
    renderPane(); N.formats(url);
    setTimeout(() => $("#dlPane").scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }
  const wait = (t) => `<div class="wait"><i></i>${t}</div>`;
  const closeBtn = `<button class="x pr" data-pclose aria-label="سكّر">${icon("x")}</button>`;
  function renderPane() {
    const el = $("#dlPane");
    if (!pane) { el.className = ""; el.innerHTML = ""; return; }
    el.className = "dpane";
    if (pane.type === "s") {
      const its = pane.items || [], vid = pane.kind === "video", canPv = has("preview");
      const row = (r, i, at, v) => `<div class="rs pr${v ? " v" : ""}" ${at}="${i}" role="button" tabindex="0"><span class="th" style="${r.thumb ? `background-image:url('${esc(r.thumb)}')` : ""}">${r.duration ? `<i>${AR(fmt(r.duration))}</i>` : ""}</span><span class="tx"><b>${esc(r.title)}</b><span>${esc(r.artist || "")}</span></span>${canPv ? `<button class="pv pr" data-pv="${esc(r.url)}" data-pd="${r.duration || 0}" aria-label="اسمع ٣٠ ثانية">${icon("play")}</button>` : `<span class="chev">‹</span>`}</div>`;
      if (!pane.loading && !pane.error && (its.length || (pane.vids && pane.vids.length))) el.className = "dpane rsl";
      const songs = pane.loading ? wait(vid ? "أدوّر على فيديوهات في يوتيوب…" : "أدوّر على أغاني في يوتيوب ميوزك…") : pane.error ? `<div class="bad">${esc(pane.error)}</div>`
        : !its.length ? `<div class="bad">${pane.mix ? "ما لقيت أغنية بهالاسم في يوتيوب ميوزك، شوف الفيديوهات تحت" : "ما لقيت شي بهالاسم. جرّب كلمات ثانية"}</div>`
        : its.slice(0, pane.shown).map((r, i) => row(r, i, "data-ri", vid)).join("")
          + (its.length > pane.shown ? `<button class="more pr" data-pmore>${pane.mix ? "أغاني أكثر" : "نتايج أكثر"}</button>` : "");
      const vs = pane.vids || [];
      const vids = !pane.mix ? "" : `<div class="ph2"><b>فيديوهات قريبة</b><span>يتحمّل منها الصوت بس</span></div>` + (pane.vLoading ? wait("أدوّر على فيديوهات قريبة…")
        : !vs.length ? `<div class="bad">ما فيه فيديوهات قريبة</div>`
        : vs.slice(0, pane.vShown).map((r, i) => row(r, i, "data-vi", true)).join("") + (vs.length > pane.vShown ? `<button class="more pr" data-vmore>فيديوهات أكثر</button>` : ""));
      el.innerHTML = `<div class="ph"><b>${pane.loading ? "" : pane.error ? "" : `${has("searchKind") ? (vid ? "فيديوهات" : "أغاني") : "نتايج"} «${esc(pane.q)}»`}</b>${closeBtn}</div>` + songs + vids
        + (canPv && (its.length || vs.length) && !pane.loading ? `<div class="pvnote">${icon("play")}اضغط على التشغيل تسمع ٣٠ ثانية قبل التحميل</div>` : "");
      paintPreview();
      return;
    }
    renderQ();
  }
  function qOptions() {
    const f = pane.f || {};
    if (f.playlist) return [{ mode: kind === "video" ? "video" : "best", fmt: "", height: 0, t: "أعلى جودة", s: `كل المقاطع (${AR(f.count || 0)}) بأعلى جودة متوفرة لكل واحد` }];
    if (kind === "video") {
      const v = f.video || [];
      if (!v.length) return [{ mode: "video", fmt: "", height: 0, t: "أعلى جودة", s: "أعلى دقة متوفرة" }];
      return v.map((x, i) => ({ mode: "video", fmt: "", height: x.height, t: i ? `<bdi dir="ltr">${x.height}p</bdi>` : "أعلى جودة", s: i ? (x.height >= 720 ? "ملف أصغر" : "للجوال وتوفير المساحة") : `<bdi dir="ltr">${x.height}p${x.fps > 30 ? ` ${x.fps}fps` : ""}</bdi> · كما هو من المصدر`, z: x.size }));
    }
    const a = f.audio || [];
    const o = [{ mode: "best", fmt: "", height: 0, t: "أعلى جودة", s: a.length ? `الصوت الأصلي بدون تحويل · <bdi dir="ltr">${codecName(a[0].codec)} ${a[0].kbps} kbps</bdi>` : "الصوت الأصلي بدون تحويل", z: a.length ? a[0].size : 0 }];
    a.slice(1).forEach((x) => o.push({ mode: "best", fmt: x.id, height: 0, t: `<bdi dir="ltr">${codecName(x.codec)} ${x.kbps} kbps</bdi>`, s: "أصلي بدون تحويل، ملف أصغر", z: x.size }));
    o.push({ mode: "mp3", fmt: "", height: 0, t: `<bdi dir="ltr">MP3 320 kbps</bdi>`, s: "يشتغل على أي جهاز، محوّل من الأصلي", z: f.duration ? f.duration * 40000 : 0 });
    return o;
  }
  function renderQ() {
    const el = $("#dlPane"), it = pane.f && !pane.f.error ? pane.f : pane.item || {};
    const sub = [it.artist, it.duration ? AR(fmt(it.duration)) : ""].filter(Boolean).join(" · ");
    const head = `<div class="qh"><span class="th" style="${it.thumb ? `background-image:url('${esc(it.thumb)}')` : ""}"></span><span class="tx"><b>${esc(it.title || pane.url)}</b><span>${esc(sub)}</span></span>${closeBtn}</div>`;
    if (pane.loading) { el.innerHTML = head + wait("أشوف الجودات المتوفرة…"); return; }
    if (pane.f && pane.f.error) { el.innerHTML = head + `<div class="bad">${esc(pane.f.error)}</div>` + (pane.back ? `<button class="more pr" data-pback>ارجع للنتايج</button>` : ""); return; }
    const o = qOptions(); if (pane.pick >= o.length) pane.pick = 0;
    el.innerHTML = head + `<div class="qlist" role="radiogroup" aria-label="الجودة">${o.map((x, i) => `<button class="qo pr${i === pane.pick ? " on" : ""}" data-qi="${i}" role="radio" aria-checked="${i === pane.pick}"><span class="rd"></span><span class="tx"><b>${x.t}</b><span>${x.s}</span></span><span class="sz">${MB(x.z)}</span></button>`).join("")}</div>
      <button class="go qgo pr" data-qgo>${N.ios && !has("search") ? "انسخ أمر التحميل" : `تحميل ${kind === "video" ? "الفيديو" : "الصوت"}`}</button>` + (pane.back ? `<button class="more pr" data-pback>ارجع للنتايج</button>` : "");
  }
  $("#dlPane").addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("[data-pclose]")) { stopPreview(); pane = null; renderPane(); return; }
    const pv = t.closest("[data-pv]");
    if (pv) {
      if (PV && PV.url === pv.dataset.pv) { stopPreview(); return; }
      PV = { url: pv.dataset.pv, state: "loading" }; paintPreview(); N.preview(pv.dataset.pv, +pv.dataset.pd || 0); return;
    }
    if (t.closest("[data-pmore]")) { pane.shown += pane.mix ? 5 : 6; renderPane(); return; }
    if (t.closest("[data-vmore]")) { pane.vShown += 5; renderPane(); return; }
    const vr = t.closest("[data-vi]"); if (vr) { const it = pane.vids[+vr.dataset.vi]; openFormats(it.url, it); return; }
    if (t.closest("[data-pback]")) { pane = pane.back; renderPane(); return; }
    if (t.closest("[data-pmore]")) return;
    const r = t.closest("[data-ri]"); if (r) { const it = pane.items[+r.dataset.ri]; openFormats(it.url, it); return; }
    const q = t.closest("[data-qi]"); if (q) { pane.pick = +q.dataset.qi; renderQ(); return; }
    if (t.closest("[data-qgo]")) { const o = qOptions()[pane.pick]; begin(pane.url, o, (pane.f && pane.f.title) || (pane.item && pane.item.title)); }
  });
  function onSearch(d) {
    if (!pane || pane.type !== "s" || d.q !== pane.q) return;
    if (pane.mix && d.kind === "video") { pane.vLoading = false; pane.vids = d.error ? [] : (d.items || []); renderPane(); return; }
    if (d.kind && d.kind !== pane.kind) return;
    pane.loading = false; pane.error = d.error || null; pane.items = d.items || []; renderPane();
  }
  function onFormats(d) { if (!pane || pane.type !== "q" || d.url !== pane.url) return; pane.loading = false; pane.f = d; renderQ(); }
  function begin(url, o, title) {
    if (S.settings.askEach && has("pickSaveFolder") && (has("downloadWith") || has("downloadTo"))) { pending = { url, o, title }; N.pickSaveFolder("once"); return; }
    stopPreview();
    startDownload({ url, o, title });
  }
  function startDownload(p, dir) {
    const o = p.o;
    const said = has("downloadWith") ? N.downloadWith(p.url, o.mode, o.fmt || "", o.height || 0, dir || "")
      : dir && has("downloadTo") ? N.downloadTo(p.url, o.mode, dir) : N.download(p.url, o.mode);
    $("#url").value = ""; goLabel(); pane = null; renderPane();
    toast(said || (p.title ? `بدأ تحميل «${p.title}»` : "بدأ التحميل"), said ? 6000 : 2600);
    loadJobs();
  }
  const STATE_TXT = { queued: "في الانتظار", preparing: "أجهّز المحرك… أول مرة تاخذ دقيقة", updating: "أحدّث محرك التحميل…", reading: "أقرأ الرابط…", downloading: "أحمّل", converting: "أحوّل الصيغة…", organizing: "أرتّب في المكتبة…", done: "تم", error: "ما اكتمل" };
  const speed = (b) => b > 1048576 ? `${(b / 1048576).toFixed(1)} م.ب/ث` : b > 1024 ? `${Math.round(b / 1024)} ك.ب/ث` : "";
  let jobT = 0, firstJobs = true;
  function loadJobs() {
    clearTimeout(jobT);
    S.jobs = J(N.jobs(), []);
    let fresh = false;
    for (const j of S.jobs) {
      if (j.finished && !S.seenDone.has(j.id)) {
        S.seenDone.add(j.id);
        if (!firstJobs) { fresh = true; if (j.state === "done") toast(`«${j.title || "التحميل"}»: ${summaryText(j.result || {})}`, 4500); else if (j.error !== "أوقفت التحميل") toast(`ما اكتمل تحميل «${j.title || j.url}»`, 4500); }
      }
    }
    firstJobs = false;
    if (fresh) loadLibrary();
    renderJobs();
    if (S.jobs.some((j) => !j.finished)) jobT = setTimeout(loadJobs, 1500);
  }
  function renderJobs() {
    const active = S.jobs.filter((j) => !j.finished).length;
    const b = $("#jobBadge"); b.hidden = !active; b.textContent = AR(active);
    $("#noJobs").hidden = !!S.jobs.length;
    $("#clearJobs").hidden = !S.jobs.some((j) => j.finished);
    $("#jobs").innerHTML = S.jobs.map((j) => {
      let st = STATE_TXT[j.state] || j.state, cls = "";
      if (j.state === "downloading") st += ` ${AR(Math.round(j.progress))}٪ ${speed(j.speed)}`;
      if (j.count > 1 && !j.finished) st += ` · ${AR(j.index || 1)} من ${AR(j.count)}`;
      if (j.state === "done") { st = summaryText(j.result || {}); cls = " ok"; }
      if (j.state === "error") { st = "ما اكتمل: " + (j.error || ""); cls = " err"; }
      const cp = j.state === "error" && j.log && has("copyText") ? `<button class="cp pr" data-copy="${j.id}">انسخ التفاصيل</button>` : "";
      const x = j.finished ? "" : `<button class="x pr" data-cancel="${j.id}" aria-label="إيقاف">${icon("x")}</button>`;
      return `<div class="job"><div class="r1"><b>${esc(j.current || j.title || j.url)}</b>${x}</div><span class="st${cls}">${esc(st)}</span>${j.finished ? "" : `<div class="pbar"><i style="transform:scaleX(${(j.progress || 0) / 100})"></i></div>`}${cp}</div>`;
    }).join("");
  }
  $("#jobs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cancel]"); if (b) { N.cancel(+b.dataset.cancel); loadJobs(); return; }
    const c = e.target.closest("[data-copy]");
    if (c) { const j = S.jobs.find((x) => String(x.id) === c.dataset.copy); if (j) { N.copyText(`نغم لايت ${S.version || ""}\n${j.url}\n${j.error || ""}\n\n${j.log || ""}`); toast("نسخت التفاصيل، أرسلها لي وأشوفها"); } }
  });
  $("#clearJobs").addEventListener("click", () => { N.clearJobs(); loadJobs(); });

  // ---------- iPhone: your computer downloads ----------
  function renderPcBar() {
    const el = $("#pcBar"); if (!el || !has("pcState")) return;
    if (N.android) { el.hidden = true; return; }
    const pc = J(N.pcState(), {});
    document.documentElement.classList.toggle("pcon", !!pc.on);
    el.hidden = false;
    el.className = pc.on ? "pcbar" : "pcbar card0";
    el.innerHTML = pc.on
      ? `<span class="dot${pc.online === false ? " off" : ""}"></span><span class="t">${pc.online === false ? `${esc(pc.name)} مو متصل الحين` : `التحميل عن طريق ${esc(pc.name)}`}</span>${pc.online === false ? `<button class="pill pr" id="pcRetry">جرّب</button>` : ""}`
      : `<span class="fi">${icon("pc")}</span><span class="tx"><b>حمّل من داخل نَغَم</b><span>اربط كمبيوترك مرة وحدة، وبعدها تبحث وتختار الجودة وتنزل الأغنية في مكتبتك</span></span><button class="pill pr" id="pcLink2">اربط</button>`;
  }
  $("#pcBar").addEventListener("click", (e) => {
    if (e.target.closest("#pcLink2")) pcSheet();
    else if (e.target.closest("#pcRetry")) { N.pcCheck(); toast("أتأكد من كمبيوترك…"); }
  });
  function pcSheet() {
    if (!has("scanQR")) {
      openSheet(`<h2 class="sh">اربط كمبيوترك</h2>
        <ol class="steps"><li>في الكمبيوتر افتح نَغَم لايت، وروح الإعدادات › ربط الجوال.</li><li>امسح الكود بكاميرا جوالك، واضغط «افتح في نَغَم لايت».</li></ol>
        <button class="go pr" id="pcPaste">أو الصق رابط الربط</button>
        <p class="note">لازم تطبيق Tailscale يكون شغال في الجوال والكمبيوتر، وبنفس الحساب.</p>`);
      $("#pcPaste").onclick = () => Promise.resolve(N.paste()).then((t) => { if (t) { toast("أربط…"); N.pcPair(t); } else toast("ما فيه شي منسوخ"); });
      return;
    }
    openSheet(`<h2 class="sh">اربط كمبيوترك</h2>
      <ol class="steps"><li>في الكمبيوتر افتح نَغَم، وروح الإعدادات › ربط الآيفون.</li><li>وجّه الكاميرا على الكود اللي يطلع لك.</li></ol>
      <div class="scan"><video playsinline muted autoplay></video><i></i><span class="ph" id="camMsg">أشغّل الكاميرا…</span></div>
      <button class="go pr" id="pcPaste">أو الصق رابط الربط</button>
      <p class="note">لازم تطبيق Tailscale يكون شغال في الآيفون والكمبيوتر، وبنفس الحساب.</p>`);
    $("#pcPaste").onclick = () => Promise.resolve(N.paste()).then((t) => { if (t) N.pcPair(t); else toast("ما فيه شي منسوخ"); });
    const v = $("#sheet video"), msg = $("#camMsg");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = "الكاميرا ما تشتغل هنا، الصق الرابط بدالها"; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then((st) => {
      camStop = () => { st.getTracks().forEach((t) => t.stop()); camStop = null; };
      v.srcObject = st; v.play().catch(() => {}); msg.textContent = "";
      N.scanQR(v).then((t) => { if (t) { if (camStop) camStop(); toast("لقيت الكود، أربط…"); N.pcPair(t); } });
    }).catch(() => { msg.textContent = "ما سمحت للكاميرا، الصق الرابط بدالها"; });
  }
  function onPc(d) {
    if (d.error) toast(d.error, 6000);
    if (d.paired) { closeSheet(); toast(N.android ? `انربط ${d.name}. مكتبته تطلع في مكتبتك، وتقدر تتحكم فيه من هنا` : `انربط ${d.name}. الحين ابحث وحمّل من هنا`, 5000); }
    renderPcBar();
    if (S.tab === "set") renderSettings();
  }

  // ---------- remote for the computer ----------
  const RM = { st: null, at: 0, poll: 0, tick: 0, pane: "", busy: 0, volDrag: false, fxDrag: false, fxAt: 0, fxLast: 0, fxT: 0, qsig: "", cast: false };
  function openRemote(cast) {
    if (!has("remoteState")) return;
    RM.st = null; RM.pane = ""; RM.qsig = ""; RM.cast = !!cast;
    openSheet(`<div class="rm" id="rmBox"><div class="rmhd"><button class="ic pr" data-x aria-label="رجوع">${icon("down")}</button><div class="tx"><b>${icon("pc")}يشتغل على الكمبيوتر</b><span class="sub t" id="rmSub">أتأكد من كمبيوترك…</span></div></div><div id="rmBody"><div class="rmwait"></div></div></div>`);
    $("#sheet").classList.add("rmfull");
    $("#sheet").onclick = rmClick;
    N.remoteState();
    clearInterval(RM.poll); clearInterval(RM.tick);
    RM.poll = setInterval(() => { if (!rmOpen()) return rmStop(); if (!document.hidden && Date.now() - RM.busy > 900) N.remoteState(); }, 1000);
    RM.tick = setInterval(() => { if (!rmOpen()) return rmStop(); rmTime(); }, 250);
  }
  const rmOpen = () => sheetOn && !!$("#rmBox");
  function rmStop() { clearInterval(RM.poll); clearInterval(RM.tick); RM.poll = RM.tick = 0; }
  const rmPos = () => { const st = RM.st; if (!st) return 0; const p = st.pos + (st.playing ? (Date.now() - RM.at) / 1000 * ((st.fx && st.fx.speed) || 1) : 0); return Math.min(st.dur || p, p); };
  function rmSend(cmd, extra) {
    RM.busy = Date.now();
    N.remote(JSON.stringify({ cmd, ...(extra || {}) }));
  }
  function onRemoteState(d) {
    if (!rmOpen()) return;
    if (d.ok === false && d.error) { $("#rmSub").textContent = d.error; return; }
    const st = d.state;
    const pc = has("pcState") ? J(N.pcState(), {}) : {};
    if (!st || st.id == null) {
      RM.st = null;
      $("#rmSub").textContent = pc.name || "كمبيوترك";
      $("#rmBody").innerHTML = `<div class="empty"><b>ما فيه شي يشتغل</b>${d.state === null || !d.ok ? "افتح نَغَم لايت في الكمبيوتر وشغّل أغنية، وتقدر تتحكم فيها من هنا." : "شغّل أغنية في الكمبيوتر وتطلع هنا."}</div>`;
      return;
    }
    const prev = RM.st;
    RM.st = st; RM.at = Date.now();
    $("#rmSub").textContent = `${pc.name || "كمبيوترك"} · نَغَم لايت`;
    if (!prev || prev.id !== st.id || !$("#rmNp")) rmRender(); else rmUpdate();
  }
  // a song the phone knows, so the cover and the hand-off can find it
  const rmItem = (pid) => S.items.find((i) => i.id === -pid || i.pcId === pid);
  function rmRender() {
    const st = RM.st, it = rmItem(st.id) || { title: st.title, artist: st.artist };
    $("#rmBody").innerHTML = `
      <div class="np" id="rmNp"><span class="cv" style="${artStyle(it)}">${artInner(it)}</span><span class="tx"><b class="t" dir="auto">${esc(st.title || "")}</b><span class="t" dir="auto">${esc(st.artist || "غير معروف")}</span><em id="rmFx"${st.fxName ? "" : " hidden"}>${esc(st.fxName || "")}</em></span></div>
      <div class="sk" id="rmSk" dir="ltr"><i id="rmFill"></i></div><div class="tm" dir="ltr"><span id="rmCur">0:00</span><span id="rmLeft">0:00</span></div>
      <div class="ct" dir="ltr"><button class="pr" data-r="prev" aria-label="السابق">${icon("prev")}</button><button class="pr" data-r="b10" aria-label="رجّع ١٠ ثواني">${icon("back10")}</button>
        <button class="pp pr" data-r="toggle" id="rmPP" aria-label="تشغيل">${icon("play")}</button><button class="pr" data-r="f10" aria-label="قدّم ١٠ ثواني">${icon("fwd10")}</button><button class="pr" data-r="next" aria-label="التالي">${icon("next")}</button></div>
      <div class="vol" dir="ltr"><span>${icon("music")}</span><input type="range" id="rmVol" min="0" max="100" step="1" aria-label="مستوى الصوت في الكمبيوتر"><span id="rmVolT"></span></div>
      <div class="acts"><button class="pr" data-r="q">${icon("queue")}الطابور</button><button class="pr" data-r="stu">${icon("studio")}الاستوديو</button></div>
      <div id="rmPane"></div>
      ${rmItem(st.id) ? `<button class="rmhere pr" data-r="here">${icon("phone")}${DESK ? "كمّلها على هذا الجهاز" : "كمّلها على الجوال"}</button>` : ""}`;
    const v = $("#rmVol");
    v.addEventListener("pointerdown", () => { RM.volDrag = true; });
    v.addEventListener("input", () => { rmVolPaint(+v.value); });
    v.addEventListener("change", () => { RM.volDrag = false; RM.st.vol = +v.value / 100; rmSend("vol", { v: +v.value / 100 }); });
    rmUpdate();
    if (!RM.pane && RM.cast) RM.pane = "stu";
    if (RM.pane) rmPane(RM.pane, true);
  }
  function rmVolPaint(p) { const v = $("#rmVol"); if (!v) return; v.style.setProperty("--v", p + "%"); $("#rmVolT").textContent = AR(Math.round(p)) + "٪"; }
  function rmUpdate() {
    const st = RM.st; if (!st) return;
    const pp = $("#rmPP"); if (pp) { pp.innerHTML = icon(st.playing ? "pause" : "play"); pp.setAttribute("aria-label", st.playing ? "إيقاف مؤقت" : "تشغيل"); }
    const fx = $("#rmFx"); if (fx) { fx.hidden = !st.fxName; fx.textContent = st.fxName || ""; }
    const v = $("#rmVol"); if (v && !RM.volDrag) { const p = Math.round((st.vol ?? 1) * 100); v.value = p; rmVolPaint(p); }
    rmTime();
    if (RM.pane === "q") rmQueue();
    else if (RM.pane === "stu" && !RM.fxDrag && Date.now() - RM.fxAt > 1500) rmStudioSync();
  }
  function rmTime() {
    const st = RM.st; if (!st || !$("#rmFill")) return;
    const p = rmPos(), d = st.dur || 0;
    $("#rmFill").style.width = (d ? Math.min(100, p / d * 100) : 0) + "%";
    $("#rmCur").textContent = fmt(p); $("#rmLeft").textContent = "-" + fmt(Math.max(0, d - p));
  }
  function rmPane(k, keep) {
    const box = $("#rmPane"); if (!box) return;
    if (!keep && RM.pane === k) { RM.pane = ""; box.innerHTML = ""; $$("#rmBox .acts button").forEach((b) => b.classList.remove("on")); return; }
    RM.pane = k;
    $$("#rmBox .acts button").forEach((b) => b.classList.toggle("on", b.dataset.r === k));
    const st = RM.st;
    if (k === "q") { RM.qsig = ""; rmQueue(); }
    else if (k === "stu") rmStudio();
  }
  // the queue is drawn again only when it really changed, and keeps the place you scrolled to
  function rmQueue() {
    const box = $("#rmPane"), st = RM.st; if (!box || !st) return;
    const q = (st.queue || []).filter((x) => x.i >= st.index);
    const sig = q.map((x) => x.id).join(",");
    if (sig === RM.qsig && $(".rq", box)) { $$(".rq [data-jump]", box).forEach((b) => b.classList.toggle("cur", +b.dataset.jump === st.index)); return; }
    const old = $(".rq", box), top = old ? old.scrollTop : 0, sheetTop = $("#sheet").scrollTop;
    RM.qsig = sig;
    box.innerHTML = q.length ? `<div class="rq">${q.map((x) => `<button class="pr${x.i === st.index ? " cur" : ""}" data-jump="${x.i}"><b class="t" dir="auto">${esc(x.title)}</b><span class="t" dir="auto">${esc(x.artist || "")}</span></button>`).join("")}</div>` : `<p class="rmn">الطابور فاضي.</p>`;
    const nw = $(".rq", box); if (nw && old) nw.scrollTop = top;
    $("#sheet").scrollTop = sheetTop;
  }
  // the studio of the computer: presets, the lock and every bar, each one moves the computer's sound as you drag
  function rmFxNow() { const f = RM.st && RM.st.fxv; return { ...PLAIN, ...((f && f.v) || {}) }; }
  function rmStudio() {
    const box = $("#rmPane"), st = RM.st; if (!box || !st) return;
    if (!st.fxv) { box.innerHTML = `<p class="rmn">الاستوديو للأغاني بس. شغّل أغنية في الكمبيوتر وتطلع بارات التعديل هنا.</p>`; return; }
    const v = rmFxNow(), all = [...BUILT, ...D.presets];
    box.innerHTML = `<div class="rp">${all.map((p) => `<button class="pr" data-pre="${esc(p.id)}">${esc(p.name)}</button>`).join("")}</div>
      <button class="rlk pr" id="rmLock">${icon("lock")}<span class="tx"><b></b><span></span></span><span class="sw"></span></button>
      <div class="rsl">${ROWS.map(([k, label, a, b, s]) => `<div class="rs" data-rk="${k}"><span class="l">${label}</span><input type="range" min="${a}" max="${b}" step="${s}" dir="ltr" aria-label="${label}"><span class="v"></span></div>`).join("")}</div>
      <p class="rmn">يتطبق على الكمبيوتر وأنت تسحب. اضغط مرتين على أي بار يرجع لوضعه الطبيعي.</p>`;
    rmStudioSync(v);
  }
  function rmStudioSync(v0) {
    const st = RM.st, box = $("#rmPane"); if (!st || !box || !$(".rsl", box)) { if (RM.pane === "stu") rmStudio(); return; }
    if (!st.fxv) { rmStudio(); return; }
    const v = v0 || rmFxNow(), lk = !!st.fxv.lock;
    for (const [k, , a, b, , z, f] of ROWS) {
      const row = $(`.rs[data-rk="${k}"]`, box); if (!row) continue;
      const x = k === "pitch" && v.linked ? 12 * Math.log2(v.speed) : +(v[k] ?? z);
      const inp = $("input", row); inp.value = x; inp.disabled = k === "pitch" && !!v.linked;
      inp.style.setProperty("--v", ((x - a) / (b - a) * 100) + "%"); inp.style.setProperty("--z", ((z - a) / (b - a) * 100) + "%");
      $(".v", row).textContent = f(x); row.classList.toggle("on", Math.abs(x - z) > 0.001);
    }
    const pre = st.fxv.preset || (isPlain(v) ? "orig" : "");
    $$("[data-pre]", box).forEach((b) => b.classList.toggle("on", b.dataset.pre === pre));
    const L = $("#rmLock"); L.classList.toggle("on", lk); $("b", L).textContent = lk ? "التعديل مثبّت على كل الأغاني" : "ثبّت التعديل على كل الأغاني"; $(".tx>span", L).textContent = lk ? "يكمل في الكمبيوتر مع كل أغنية لين تفكه" : "بدل ما كل أغنية ترجع لتعديلها";
  }
  // a bar in the remote sends its value about ten times a second while it moves; the computer glides to it
  function rmFxSend(v, name) {
    RM.fxAt = Date.now();
    if (RM.st && RM.st.fxv) RM.st.fxv.v = { ...v };
    const now = Date.now();
    clearTimeout(RM.fxT);
    const go = () => { RM.fxLast = Date.now(); rmSend("fx", { fx: v, name: name || "" }); };
    if (now - (RM.fxLast || 0) > 100) go(); else RM.fxT = setTimeout(go, 100 - (now - RM.fxLast));
  }
  function rmBar(e, final) {
    const inp = e.target.closest(".rs input"); if (!inp || !RM.st || !RM.st.fxv) return;
    const k = inp.closest(".rs").dataset.rk, v = rmFxNow();
    v[k] = +inp.value;
    if (k === "speed" && v.linked) v.pitch = +(12 * Math.log2(v.speed)).toFixed(2);
    rmStudioSync(v); rmFxSend(v);
    if (final) RM.fxDrag = false;
  }
  $("#sheet").addEventListener("pointerdown", (e) => { if (e.target.closest(".rs input")) RM.fxDrag = true; });
  $("#sheet").addEventListener("input", (e) => { if (rmOpen()) rmBar(e); });
  $("#sheet").addEventListener("change", (e) => { if (rmOpen()) rmBar(e, true); });
  $("#sheet").addEventListener("pointerup", () => { RM.fxDrag = false; });
  $("#sheet").addEventListener("dblclick", (e) => {
    const inp = e.target.closest(".rs input"); if (!inp || !rmOpen() || !RM.st || !RM.st.fxv) return;
    const k = inp.closest(".rs").dataset.rk, def = ROWS.find((r) => r[0] === k); if (!def) return;
    inp.value = def[5]; rmBar({ target: inp }, true); buzz();
  });
  function rmClick(e) {
    const st = RM.st;
    if (e.target.closest("#rmLock") && st && st.fxv) { st.fxv.lock = !st.fxv.lock; RM.fxAt = Date.now(); rmStudioSync(); rmSend("lock", { on: st.fxv.lock }); buzz(); return; }
    const j = e.target.closest("[data-jump]");
    if (j && st) { rmSend("jump", { i: +j.dataset.jump }); buzz(); return; }
    const pre = e.target.closest("[data-pre]");
    if (pre && st) {
      const p = [...BUILT, ...D.presets].find((x) => x.id === pre.dataset.pre); if (!p) return;
      const v = { ...PLAIN, ...(p.v || {}) };
      if (st.fxv) { st.fxv.preset = p.id; } rmFxSend(v, p.id === "orig" ? "" : p.name); rmStudioSync(v);
      $$("#rmPane [data-pre]").forEach((b) => b.classList.toggle("on", b === pre)); buzz(); return;
    }
    const sk = e.target.closest("#rmSk");
    if (sk && st && st.dur) {
      const r = sk.getBoundingClientRect(), t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * st.dur;
      st.pos = t; RM.at = Date.now(); rmTime(); rmSend("seek", { t }); return;
    }
    const b = e.target.closest("[data-r]"); if (!b || !st) return;
    const r = b.dataset.r;
    if (r === "toggle") { st.pos = rmPos(); RM.at = Date.now(); st.playing = !st.playing; rmUpdate(); rmSend("toggle"); }
    else if (r === "prev" || r === "next") rmSend(r);
    else if (r === "b10" || r === "f10") { const d = r === "b10" ? -10 : 10; st.pos = Math.max(0, rmPos() + d); RM.at = Date.now(); rmTime(); rmSend("skip", { d }); }
    else if (r === "q" || r === "stu") rmPane(r);
    else if (r === "here") {
      const it = rmItem(st.id); if (!it) return;
      const at = rmPos();
      rmSend("pause"); closeSheet(); rmStop();
      const q = it.kind === "video" ? [it.id] : [it.id];
      startQueue(q, it.id, "من الكمبيوتر");
      N.seek(at);
      if (st.fxName && D.fx[it.id] == null) toast("كمّلتها على جوالك. التعديل الصوتي اللي في الكمبيوتر ما ينتقل، تقدر تختاره من الاستوديو", 4500);
      else toast("كمّلتها على جوالك");
    }
    buzz();
  }
  // the computer side: the phone asked for a song from this library, or a studio setting for the song playing
  function onRemoteCmd(d) {
    if (d.cmd === "playId") {
      const id = d.id | 0, it = byId(id); if (!it) return;
      const q = it.kind === "video" ? [id] : S.items.filter((x) => x.kind !== "video").sort((a, b) => b.added - a.added).map((x) => x.id);
      startQueue(q, id, "من الجوال");
      const at = +d.pos || 0;
      if (at > 0.5) { N.seek(at); setTimeout(() => { if (S.cur && S.cur.id === id && pos() < at - 1) N.seek(at); }, 400); }
      if (d.fx && it.kind === "audio") { stu = { v: { ...PLAIN, ...d.fx }, ab: false, preset: "", base: "" }; const p = d.name ? [...BUILT, ...D.presets].find((x) => x.name === d.name) : null; if (p) { stu.preset = p.id; stu.base = mineP(p.id) ? p.id : ""; } saveSongFx(); pushFx(true); }
    } else if (d.cmd === "lock") {
      if (!!D.prefs.lockFx !== !!d.on) setLock(!!d.on);
    } else if (d.cmd === "fx" && S.cur && S.cur.kind === "audio" && S.mode === "audio") {
      const v = { ...PLAIN, ...(d.fx || {}) };
      const p = d.name ? [...BUILT, ...D.presets].find((x) => x.name === d.name) : null;
      stu = { v, ab: false, preset: p ? p.id : isPlain(v) ? "orig" : "", base: p && mineP(p.id) ? p.id : "" };
      saveSongFx(); pushFx();
      if ($("#studio").classList.contains("on")) renderStudio();
    }
  }

  // ---------- settings ----------
  const psw = (key, on, t, d) => `<button class="it" data-pref="${key}" role="switch" aria-checked="${!!on}"><span class="tx"><b>${t}</b><span>${d}</span></span><span class="sw${on ? " on" : ""}"></span></button>`;
  const sw = (key, on, t, d) => `<button class="it" data-sw="${key}" role="switch" aria-checked="${!!on}"><span class="tx"><b>${t}</b><span>${d}</span></span><span class="sw${on ? " on" : ""}"></span></button>`;
  function renderSettings() {
    const s = S.settings, f = S.folders || {};
    const shown = (p, kind) => p || (kind === "song" ? f.songNow : f.videoNow) || "داخل التطبيق";
    const can = f.canWrite !== false;
    let h = "";
    if (has("pickSaveFolder")) {
      h += `<div class="grp"><h3>مكان الحفظ</h3><div class="card">
        <div class="it"><span class="fi">${icon("music")}</span><span class="tx"><b>الأغاني</b><span class="path">${esc(shown(s.songDir, "song"))}</span></span><button class="pill pr" data-pick="song">${s.songDir ? "تغيير" : "اختر"}</button></div>
        <div class="it"><span class="fi">${icon("video")}</span><span class="tx"><b>الفيديوهات</b><span class="path">${esc(shown(s.videoDir, "video"))}</span></span><button class="pill pr" data-pick="video">${s.videoDir ? "تغيير" : "اختر"}</button></div>
        ${!can && (s.songDir || s.videoDir) ? `<div class="it"><span class="tx"><b>اسمح لنَغَم يحفظ في مجلداتك</b><span>بدون الإذن أحفظ داخل التطبيق</span></span><button class="pill pr" id="askPerm">اسمح</button></div>` : ""}
      </div>
      <h3>الترتيب</h3><div class="card">
        ${sw("artistFolders", s.artistFolders !== false, "مجلد لكل فنان", "الأغاني تنحفظ داخل مجلد باسم الفنان")}
        ${sw("askEach", !!s.askEach, "اسألني كل مرة", "يطلع لك اختيار المكان قبل كل تنزيل")}
        ${sw("cleanNames", s.cleanNames !== false, "اسم الملف نظيف", "يشيل كلمات مثل Official Audio و Lyrics")}
        <button class="it" id="moveAll"><span class="tx"><b>انقل ملفاتي الحالية للمكان الجديد</b><span>يرتبها بنفس الطريقة اللي اخترتها</span></span></button>
      </div>
      <div class="warn">${icon("info")}<span>${s.songDir || s.videoDir ? "التنزيلات الجديدة تروح للمجلدات اللي اخترتها وتطلع في تطبيقات الجوال الثانية." : "إذا ما اخترت مجلد، أحفظ داخل التطبيق. اختر مجلد عشان تشوف ملفاتك في مدير الملفات."}</span></div></div>`;
    }
    if (has("pcState")) {
      const pc = J(N.pcState(), {});
      h += `<div class="grp"><h3>كمبيوترك</h3><div class="card">` + (pc.on
        ? `<div class="it"><span class="fi">${icon("pc")}</span><span class="tx"><b>${esc(pc.name)}</b><span class="pcst${pc.online === false ? " off" : ""}">${pc.online === false ? "مو متصل الحين" : pc.online ? (N.android ? "متصل، ومكتبته في مكتبتك" : "متصل، والتحميل يصير عن طريقه") : "أتأكد من الاتصال…"}</span></span><button class="pill pr" id="pcOff">افصل</button></div>${has("remoteState") ? `<button class="it" id="rmOpen2"><span class="fi">${icon("play")}</span><span class="tx"><b>تحكم باللي يشتغل على الكمبيوتر</b><span>شغّل ووقّف، قدّم، غيّر الصوت والتعديل من جوالك</span></span></button>` : ""}`
        : `<button class="it" id="pcLink"><span class="fi">${icon("pc")}</span><span class="tx"><b>اربط كمبيوترك</b><span>${N.android ? "تشوف مكتبة الكمبيوتر، تنزل منها لجوالك، وتتحكم باللي يشتغل عليه" : "تبحث وتحمّل من داخل نَغَم، وكمبيوترك يسوي التحميل"}</span></span></button>`)
        + `</div></div>`;
    }
    h += `<div class="grp"><h3>الشكل</h3><div class="card">
        ${psw("bgMove", D.prefs.bgMove !== false, "حركة الخلفية", "ألوان الغلاف تتحرك ببطء ورا الأغنية والكلمات")}
        ${has("beats") ? psw("bgPulse", D.prefs.bgPulse !== false, "نبض مع الإيقاع", "الخلفية تنبض مع الضربات القوية. إذا حسيت الجوال ثقل طفّها") : ""}
      </div></div>`;
    h += `<div class="grp"><h3>التنزيل</h3><div class="card">
        ${sw("dedupe", s.dedupe !== false, "تجاهل المكرر", "إذا الأغنية موجودة أخلي الأعلى جودة بس")}
      </div>
      <h3>أضف من الجهاز</h3><div class="card">
        <button class="it" id="addFiles"><span class="fi">${icon("plus")}</span><span class="tx"><b>اختر أغاني أو فيديوهات</b><span>أرتبها والمكرر أتجاهله</span></span></button>
        ${N.ios ? "" : `<button class="it" id="addFolder"><span class="fi">${icon("folder")}</span><span class="tx"><b>أضف مجلد كامل</b><span>كل الأغاني والفيديوهات اللي فيه</span></span></button>`}
      </div>
      <h3>${N.ios ? "التحديثات" : "محرك التحميل"}</h3><div class="card">
        <button class="it" id="updEngine"><span class="tx"><b>${N.ios ? "دوّر على تحديث لنَغَم" : "تحديث المحرك"}</b><span id="engTxt">${esc(engineText())}</span></span></button>
      </div></div>
      <div class="credit">RAYAN</div><div class="ver">نَغَم لايت ${esc(S.version || "2.2")}</div>`;
    $("#setBody").innerHTML = h;
  }
  $("#setBody").addEventListener("click", (e) => {
    if (e.target.closest("#pcLink")) { pcSheet(); return; }
    if (e.target.closest("#rmOpen2")) { openRemote(); return; }
    if (e.target.closest("#pcOff")) { N.pcForget(); toast("فصلت كمبيوترك"); return; }
    const pf = e.target.closest("[data-pref]");
    if (pf) {
      const k = pf.dataset.pref, on = D.prefs[k] === false;
      D.prefs[k] = on; saveData(); applyLook();
      pf.setAttribute("aria-checked", String(on)); $(".sw", pf).classList.toggle("on", on);
      return;
    }
    const s = e.target.closest("[data-sw]");
    if (s) {
      const k = s.dataset.sw, def = k === "askEach" ? false : true, on = !(S.settings[k] == null ? def : S.settings[k]);
      S.settings[k] = on; N.setSetting(k, String(on));
      s.setAttribute("aria-checked", String(on)); $(".sw", s).classList.toggle("on", on);
      return;
    }
    const p = e.target.closest("[data-pick]"); if (p) { N.pickSaveFolder(p.dataset.pick); return; }
    if (e.target.closest("#askPerm")) { N.askStorage(); return; }
    if (e.target.closest("#moveAll")) {
      openSheet(`<h3>أنقل ملفاتك؟</h3><p>أنقل كل الأغاني والفيديوهات اللي في مكتبتك للمجلدات اللي اخترتها، وأرتبها. ممكن ياخذ شوي إذا مكتبتك كبيرة.</p><button class="solid pr" id="mvOk">انقلها</button><button class="soft pr" data-x>بعدين</button>`);
      $("#mvOk").onclick = () => { closeSheet(); N.moveAll(); toast("أنقل الملفات…", 60000); };
      return;
    }
    if (e.target.closest("#addFiles")) { N.pickFiles(); return; }
    if (e.target.closest("#addFolder")) { N.pickFolder(); return; }
    if (e.target.closest("#updEngine")) { const t = $("#engTxt"); if (t) t.textContent = N.ios ? "أدوّر على تحديث…" : "أحدّث محرك التحميل…"; N.updateEngine(); }
  });
  function engineText() {
    const e = S.engine;
    if (e.label) return e.label;
    if (!e.ready) return e.error ? "محرك التحميل ما اشتغل على هذا الجهاز" : "أجهّز محرك التحميل…";
    return e.version ? `جاهز · إصداره ${e.version}` : "جاهز";
  }

  // ---------- messages from the app ----------
  let importing = false;
  window.nagham = {
    // what the computer tells the phone's remote about the song's sound, like "بطيء ٠٫٨٩×"
    fxLabel() { const v = S.cur && S.mode === "audio" ? curFx(S.cur) : null; return v ? fxName({ ...PLAIN, ...v }) : ""; },
    // the sound settings in full, so the phone's remote can show and move every bar
    fxState() { return S.cur && S.cur.kind === "audio" && S.mode === "audio" ? { v: { ...stu.v }, lock: !!D.prefs.lockFx, preset: stu.preset } : null; },
    back() {
      if (sheetOn) { closeSheet(); return true; }
      if ($("#studio").classList.contains("on")) { $("#studio").classList.remove("on"); return true; }
      if (lyrOn) { lyrOn = false; $("#lyr").classList.remove("on"); return true; }
      if (playerOn) { closePlayer(); return true; }
      if (S.overlays.length) { closeOv(); return true; }
      if (S.tab !== "lib") { showTab("lib"); return true; }
      if (S.chip !== 0) { S.chip = 0; renderChips(); renderLib(); return true; }
      return false;
    },
    event(name, data) {
      data = data || {};
      if (name === "library") loadLibrary();
      else if (name === "player") { if (!drag) readPlayer(); }
      else if (name === "jobs") { if (!jobT || !S.jobs.some((j) => !j.finished)) loadJobs(); }
      else if (name === "tab") showTab(data === "jobs" ? "dl" : "lib");
      else if (name === "shared") { toast("بدأ تحميل الرابط اللي شاركته"); showTab("dl"); }
      else if (name === "resume") { if (data.storage) { S.folders = data.storage; if (S.tab === "set") renderSettings(); } readPlayer(); loadJobs(); }
      else if (name === "lyrics") showLyrics(data);
      else if (name === "lyricsFound") onLyricsFound(data);
      else if (name === "lyricsPicked") onLyricsPicked(data);
      else if (name === "beats") onBeats(data);
      else if (name === "search") onSearch(data);
      else if (name === "preview") onPreview(data);
      else if (name === "pc") onPc(data);
      else if (name === "pcget") onPcGet(data);
      else if (name === "remote") { if (data.cmd) onRemoteCmd(data); else onRemoteState(data); }
      else if (name === "formats") onFormats(data);
      else if (name === "folder") {
        if (data.storage) S.folders = data.storage;
        if (data.cancelled) { pending = null; return; }
        if (data.kind === "once") { if (pending) { startDownload(pending, data.path); pending = null; } return; }
        S.settings[data.kind === "song" ? "songDir" : "videoDir"] = data.path;
        renderSettings();
        if (S.folders.canWrite === false) {
          openSheet(`<h3>باقي خطوة وحدة</h3><p>عشان أحفظ في «${esc(data.path)}» لازم تسمح لنَغَم يوصل للملفات. بيفتح لك الجوال صفحة الإذن، فعّل الخيار وارجع.</p><button class="solid pr" id="permOk">افتح صفحة الإذن</button><button class="soft pr" data-x>بعدين</button>`);
          $("#permOk").onclick = () => { closeSheet(); N.askStorage(); };
        } else toast("تمام، التنزيلات الجديدة بتروح هناك");
      }
      else if (name === "moved") toast(data.count ? `نقلت ${AR(data.count)} ملف للمكان الجديد` : "ملفاتك أصلًا في مكانها", 4000);
      else if (name === "exported") { toast(data.ok ? "انضافت النسخة المعدّلة لمكتبتك" : "ما قدرت أصدّر النسخة المعدّلة", 4000); if (data.ok) loadLibrary(); }
      else if (name === "engine") {
        S.engine = { ...S.engine, ...data };
        let t = engineText();
        if (data.updated === true) t = `تحدّث · إصداره ${data.version}`;
        else if (data.updated === false) t = "ما قدرت أحدّث الحين. تأكد من الإنترنت وجرّب بعدين";
        const el = $("#engTxt"); if (el) el.textContent = t;
      } else if (name === "import") {
        if (data.started) { importing = true; toast("أضيف الملفات…", 60000); }
        else if (data.progress) toast(`أضيف ${AR(data.progress)} من ${AR(data.total)}…`, 60000);
        else if (data.done) { importing = false; toast(summaryText(data.summary || {}), 5000); loadLibrary(); }
        else if (data.cancelled && importing) { importing = false; $("#toast").classList.remove("on"); }
      }
    },
  };


  // ---------- wide screens (iPad): right sidebar that folds to icons, songs in columns, player bar at the bottom ----------
  function deskRow(it) {
    const q = it.kind === "video" ? it.quality || "فيديو" : it.quality || "";
    return `<div class="row trow${S.cur && S.cur.id === it.id ? " cur" : ""}" data-id="${it.id}" role="button" tabindex="0">
      <div class="c-t"><div class="art" style="${artStyle(it)}">${artInner(it)}<span class="eqw" aria-hidden="true"><i></i><i></i><i></i></span></div><div class="ti t" dir="auto">${esc(it.title)}</div></div>
      <div class="c-a t" dir="auto">${esc(it.artist || "غير معروف")}</div>
      <div class="c-al t" dir="auto">${esc(it.album || "")}</div>
      <div class="c-q"><b${it.lossless ? ' class="ll"' : ""}>${esc(q)}</b></div>
      <div class="c-d">${locHtml(it)}<span>${fmt(it.duration)}</span></div>
      <button class="fav pr${isFav(it.id) ? " on" : ""}" data-fav="${it.id}" aria-label="${isFav(it.id) ? "شيل من المفضلة" : "أضف للمفضلة"}"><span>${icon("heart")}</span></button>
    </div>`;
  }
  const deskHead = () => `<div class="thead"><span>العنوان</span><span>الفنان</span><span>الألبوم</span><span>الجودة</span><span>المدة</span><span></span></div>`;
  const SIDE_LIB = [["الكل", "music", 0], ["الأغاني", "lyrics", 1], ["الفيديو", "video", 2], ["المفضلة", "heart", 3], ["القوائم", "queue", 4]];
  function deskSide() {
    const sd = $("#side"); if (!sd) return;
    const at = (tab, chip) => !S.overlays.length && S.tab === tab && (chip == null || S.chip === chip);
    const item = (cls, attrs, ic, label, on) => `<button class="si pr${on ? " on" : ""} ${cls}" ${attrs} title="${esc(label)}">${ic}<span class="t">${esc(label)}</span></button>`;
    sd.innerHTML = `
      <div class="sbrand"><span class="logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 12c2.2 0 2.2-5 4.4-5s2.2 10 4.4 10 2.2-10 4.4-10 2.2 5 4.8 5"/></svg></span><b class="t">نَغَم <span>لايت</span></b>
        <button class="fold pr" id="sFold" aria-label="${D.prefs.sideC ? "افتح الشريط" : "صغّر الشريط"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M15 4v16"/></svg></button></div>
      <div class="sgrp"><small>المكتبة</small>${SIDE_LIB.map(([t, ic, c]) => item("", `data-schip="${c}"`, icon(ic), t, at("lib", c))).join("")}</div>
      <div class="sgrp">${item("", 'data-stab="dl"', icon("dl") + `<b class="bdg"${S.jobs.some((j) => !j.finished) ? "" : " hidden"}>${AR(S.jobs.filter((j) => !j.finished).length)}</b>`, "التنزيل", at("dl"))}${item("", 'data-stab="set"', icon("set"), "الإعدادات", at("set"))}</div>
      <div class="sgrp lists"><small>قوائمي</small>${D.lists.map((l) => item("", `data-list="${esc(l.id)}"`, `<span class="mini-m">${mosaic(l.items, "xs")}</span>`, l.name, S.overlays.includes("o-list") && S.list === l.id)).join("")}
        ${item("add", 'id="sNew"', icon("plus"), "قائمة جديدة", false)}</div>`;
  }
  function deskBar() {
    const b = document.createElement("footer"); b.id = "dbar"; b.className = "dbar";
    b.innerHTML = `
      <div class="b-now"><button class="art pr" id="bArt" aria-label="افتح المشغل"></button><div class="tx"><div class="ti t" id="bT">ما فيه شي يشتغل</div><div class="su t" id="bA"></div></div>
        <button class="fav pr" id="bFav" aria-label="أضف للمفضلة"><span>${icon("heart")}</span></button></div>
      <div class="b-mid">
        <div class="b-ctl" dir="ltr"><button class="sm pr" id="bShuf" aria-label="خلط ذكي">${icon("shuffle")}</button><button class="md pr" id="bPrev" aria-label="السابق">${icon("prev")}</button>
          <button class="pp pr" id="bPlay" aria-label="تشغيل">${icon("play")}</button><button class="md pr" id="bNext" aria-label="التالي">${icon("next")}</button><button class="sm pr" id="bRep" aria-label="تكرار">${icon("repeat")}</button></div>
        <div class="b-seek" dir="ltr"><span id="bCur">0:00</span><div class="b-trk" id="bTrk"><i id="bFill"></i></div><span id="bLeft">0:00</span></div>
      </div>
      <div class="b-side"><button class="ib pr" id="bCast" aria-label="شغّلها على الكمبيوتر" hidden>${icon("pc")}</button><button class="ib pr" id="bStu" aria-label="الاستوديو">${icon("studio")}</button><button class="ib pr" id="bLyr" aria-label="الكلمات">${icon("lyrics")}</button><button class="ib pr" id="bQue" aria-label="الطابور">${icon("queue")}</button><button class="ib pr" id="bMini" aria-label="المشغل الصغير" hidden>${icon("mini")}</button>
        <button class="ib pr" id="bMute" aria-label="الصوت"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/><path id="bVolW" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg></button>
        <input type="range" id="bVol" min="0" max="100" value="${D.prefs.vol ?? 100}" aria-label="مستوى الصوت" dir="ltr"></div>`;
    document.body.appendChild(b);
    $("#bPlay").onclick = toggle; $("#bPrev").onclick = () => step(-1); $("#bNext").onclick = () => step(1);
    $("#bShuf").onclick = () => $("#pShuf").click(); $("#bRep").onclick = () => $("#pRep").click();
    $("#bArt").onclick = openPlayer; b.querySelector(".b-now .tx").onclick = openPlayer;
    $("#bFav").onclick = () => $("#pFav").click(); addSparks($("#bFav"));
    $("#bStu").onclick = () => $("#tStu").click(); $("#bCast").onclick = castToPc; $("#bMini").onclick = () => $("#tMini").click();
    $("#bLyr").onclick = () => $("#tLyr").click(); $("#bQue").onclick = () => $("#tQue").click();
    $("#bTrk").onclick = (e) => { const r = $("#bTrk").getBoundingClientRect(); if (dur()) seekTo(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * dur()); };
    const vol = (v) => { D.prefs.vol = v; saveData(); if (has("setVolume")) N.setVolume(v / 100); video.volume = v / 100; $("#bVol").style.setProperty("--v", v + "%"); $("#bVolW").style.opacity = v ? 1 : 0.15; };
    $("#bVol").oninput = (e) => vol(+e.target.value);
    $("#bMute").onclick = () => { const v = D.prefs.vol ?? 100; if (v) { D.prefs.volWas = v; vol(0); } else vol(D.prefs.volWas || 80); $("#bVol").value = D.prefs.vol; };
    vol(D.prefs.vol ?? 100);
  }
  function deskSync() {
    if (!DESK) return;
    const it = S.cur;
    if (it) {
      $("#bArt").setAttribute("style", artStyle(it)); $("#bArt").innerHTML = artInner(it);
      $("#bT").textContent = it.title; $("#bA").textContent = it.artist || "غير معروف";
      $("#bFav").classList.toggle("on", isFav(it.id));
      $("#bStu").classList.toggle("on", !!curFx(it) && !isPlain(curFx(it)));
    }
    $("#dbar").classList.toggle("idle", !it);
    $("#bPlay use").setAttribute("href", `#i-${isPaused() ? "play" : "pause"}`);
    $("#bShuf").classList.toggle("on", !!D.prefs.shuffle); $("#bRep").classList.toggle("on", D.prefs.repeat > 0);
    deskTime();
  }
  function deskTime() {
    if (!DESK) return;
    const d = dur(), p = Math.min(pos(), d || 0);
    $("#bFill").style.transform = `scaleX(${d ? p / d : 0})`;
    $("#bCur").textContent = fmt(p); $("#bLeft").textContent = "-" + fmt(Math.max(0, d - p));
  }
  function deskSetup() {
    const wide = () => innerWidth >= 900 || (N.ios && innerWidth >= 740 && navigator.maxTouchPoints > 1);
    const want = /[?&]desk=1/.test(location.search) || ((N.ios || N.tablet || N.win) && wide());
    if (!want) return;
    DESK = true;
    document.body.classList.add("desk");
    document.body.classList.toggle("sidec", !!D.prefs.sideC);
    const sd = document.createElement("aside"); sd.id = "side"; sd.setAttribute("aria-label", "الأقسام");
    document.body.appendChild(sd);
    sd.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("#sFold")) { D.prefs.sideC = !D.prefs.sideC; saveData(); document.body.classList.toggle("sidec", D.prefs.sideC); deskSide(); return; }
      if (t.closest("#sNew")) { newListSheet(); return; }
      const c = t.closest("[data-schip]"); if (c) { showTab("lib"); S.chip = +c.dataset.schip; renderChips(); renderLib(); $("#p-lib").scrollTop = 0; deskSide(); return; }
      const b = t.closest("[data-stab]"); if (b) { showTab(b.dataset.stab); deskSide(); }
    });
    deskBar();
    // keep the bar and the sidebar in step with what the rest of the app already does
    const _sync = sync, _ring = miniRing, _tab = showTab, _lib = renderLib, _jobs = renderJobs, _ov = closeOv, _push = pushOv;
    sync = function () { _sync(); deskSync(); };
    miniRing = function () { _ring(); deskTime(); };
    showTab = function (t) { _tab(t); deskSide(); };
    renderLib = function () { _lib(); deskSide(); };
    renderJobs = function () { _jobs(); deskSide(); };
    closeOv = function () { _ov(); deskSide(); };
    pushOv = function (id) { _push(id); deskSide(); };
    $("#openSearch").innerHTML = `${icon("search")}<span>ابحث في مكتبتك</span>`;
    deskSide(); deskSync();
  }
  // ---------- start ----------
  loadData();
  const boot = J(N.boot(), {});
  S.settings = boot.settings || {};
  S.engine = boot.engine || {};
  S.folders = boot.folders || {};
  S.version = boot.version || "2.2";
  setKind("audio");
  renderPcBar();
  deskSetup();
  renderChips();
  syncShuf(); syncRep();
  document.documentElement.style.setProperty("--lsz", D.prefs.lSize + "px");
  loadLibrary();
  loadJobs();
  readPlayer();
  startPoll();
  applyLook();
  setInterval(() => { if (!document.hidden && S.mode === "audio" && (S.ps.sleepAt || S.ps.sleepEnd)) sleepLabel(); }, 15000);
})();
