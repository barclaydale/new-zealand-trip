/* Fern & Fiord — itinerary drafts: data, trip math and the "add to which day?" picker.
   Shared state (see js/merge.js): a draft's settings live in `itins`, each day in `days` under "<draftId>|<index>",
   so two people editing different days of one draft merge cleanly. Which draft you're looking at is a per-device
   preference (localStorage), not shared, so each person can have their own draft open. */
(function () {
  const NZ = window.NZ, S = NZ.store, UI = NZ.ui, esc = NZ.esc;
  const IT = (NZ.plan = {});
  const ACTIVE = "fern-fiord.draft", MAIN = "main";
  IT.CAP = 720;   // minutes of usable day (12 h)
  // The booked trip: these override whatever a draft has saved, so every draft is on the real dates.
  IT.FIXED = { start: "2027-03-20", len: 15, arrive: "christchurch", depart: "christchurch" };
  IT.DEFAULTS = Object.assign({ name: "Our trip", travellers: 2, food: 70, car: 90, intl: 0 }, IT.FIXED);
  // Hours free for activities on the days travel eats into (other days: the pace's full day)
  IT.LIMITS = {
    "2027-03-20": { h: 0, note: "Arrival day: travelling, nothing planned" },
    "2027-03-21": { h: 6, note: "Free from about midday" },
    "2027-04-03": { h: 0, note: "Flying home from Christchurch" }
  };
  IT.PRESETS = [
    { name: "Downtime: sleep in, café, wander", hrs: 3, cost: 0 },
    { name: "Scenic drive with photo stops", hrs: 3, cost: 0 },
    { name: "Supermarket & laundry run", hrs: 1.5, cost: 60 },
    { name: "Long winery lunch", hrs: 2.5, cost: 180 },
    { name: "Hot pools / spa evening", hrs: 2, cost: 120 }
  ];

  /* ---------- drafts ---------- */
  // the default draft exists virtually until someone edits it, so two devices never create duplicate "Our trip"s
  IT.drafts = function () {
    const live = S.live("itins").map(([id, v]) => Object.assign({}, IT.DEFAULTS, v, IT.FIXED, { id }));
    // keep the default draft while it's untouched, or if it has days but its settings never got saved
    const mainGone = S.state.itins[MAIN] && S.state.itins[MAIN].v == null;
    const mainHasDays = Object.keys(S.state.days).some((k) => k.startsWith(MAIN + "|") && S.state.days[k].v);
    if (!live.some((d) => d.id === MAIN) && !mainGone && (!live.length || mainHasDays)) live.push(Object.assign({}, IT.DEFAULTS, { id: MAIN }));
    return live.sort((a, b) => (a.id === MAIN ? -1 : b.id === MAIN ? 1 : a.name.localeCompare(b.name)));
  };
  IT.activeId = function () {
    let id = ""; try { id = localStorage.getItem(ACTIVE) || ""; } catch (e) {}
    const ds = IT.drafts(); return ds.some((d) => d.id === id) ? id : ds[0].id;
  };
  IT.setActive = (id) => { try { localStorage.setItem(ACTIVE, id); } catch (e) {} IT.changed(); };
  IT.get = (id) => IT.drafts().find((d) => d.id === (id || IT.activeId())) || Object.assign({}, IT.DEFAULTS, { id: MAIN });
  IT.set = function (patch, id) {
    const d = IT.get(id), v = Object.assign({}, d, patch); delete v.id;
    S.set("itins", d.id, v); IT.changed();
  };
  /* A day is in a region; `base` stores that region's main town (NZ.REGION_BASE), which is where drive times between
     days and to activities are measured from. Older days may still hold another town; it reads as that town's region. */
  IT.blankDay = () => ({ base: null, items: [], stay: null, pref: "" });
  IT.regionBase = (region) => NZ.REGION_BASE[region] || null;
  IT.day = function (i, id) {
    const v = S.get("days", (id || IT.activeId()) + "|" + i);
    return Object.assign(IT.blankDay(), v ? JSON.parse(JSON.stringify(v)) : {});
  };
  const empty = (d) => !d.base && !d.items.length && !d.stay && !d.pref;
  IT.setDay = function (i, d, id) {
    const did = id || IT.activeId(), key = did + "|" + i;
    if (!S.state.itins[did]) { const v = Object.assign({}, IT.get(did)); delete v.id; S.set("itins", did, v); }   // the first edit makes a virtual draft real
    if (!empty(d)) S.set("days", key, d);
    else if (S.state.days[key]) S.set("days", key, null);   // tombstone, so the cleared day stays cleared everywhere
  };
  IT.days = (id) => { const n = IT.get(id).len; return Array.from({ length: n }, (_, i) => IT.day(i, id)); };
  IT.newDraft = function (name, copyFrom) {
    const id = "d-" + NZ.uid(), src = copyFrom ? IT.get(copyFrom) : IT.DEFAULTS;
    const v = Object.assign({}, src, { name: name, by: NZ.meId() }); delete v.id;
    S.set("itins", id, v);
    if (copyFrom) IT.days(copyFrom).forEach((d, i) => { if (!empty(d)) S.set("days", id + "|" + i, d); });
    IT.setActive(id); return id;
  };
  IT.deleteDraft = function (id) {
    const d = IT.get(id);
    for (let i = 0; i < Math.max(d.len, 60); i++) if (S.state.days[id + "|" + i]) S.set("days", id + "|" + i, null);
    S.set("itins", id, null); IT.changed();
  };
  IT.setLen = function (n) {
    const d = IT.get();
    for (let i = n; i < d.len; i++) if (S.state.days[d.id + "|" + i]) S.set("days", d.id + "|" + i, null);   // so a later "add a day" starts blank
    IT.set({ len: n });
  };
  IT.changed = () => { if (UI) UI.refreshNav(); document.dispatchEvent(new CustomEvent("nz:itin")); };

  /* ---------- dates ---------- */
  IT.date = function (i, id) {
    const s = IT.get(id).start; if (!s) return null;
    const d = new Date(s + "T12:00:00"); if (isNaN(d)) return null;
    d.setDate(d.getDate() + i); return d;
  };
  IT.dayLabel = (i, id) => { const d = IT.date(i, id); return d ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : ""; };
  IT.EASTER_2027 = { "2027-03-26": "Good Friday: most shops shut", "2027-03-28": "Easter Sunday: most shops shut", "2027-03-29": "Easter Monday (public holiday)", "2027-04-04": "Clocks go back an hour tonight" };
  IT.iso = (i, id) => { const d = IT.date(i, id); return d ? d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") : ""; };
  IT.dayNote = (i, id) => IT.EASTER_2027[IT.iso(i, id)] || "";
  IT.limit = (i, id) => IT.LIMITS[IT.iso(i, id)] || null;
  // minutes this day can hold: its travel-limited hours if it has them, else the full 12 h day
  IT.capMins = (i, id) => { const l = IT.limit(i, id); return l ? l.h * 60 : IT.CAP; };

  /* ---------- where is something planned? (active draft) ---------- */
  IT.placedDays = (itemId) => IT.days().map((d, i) => (d.items.some((x) => x.t === "a" && x.id === itemId) ? i + 1 : 0)).filter(Boolean);
  IT.placedLabel = (days) => (!days.length ? "" : "On Day " + (days.length > 3 ? days.slice(0, 3).join(", ") + " +" + (days.length - 3) : days.join(", ")));
  IT.nearestBase = function (a) {
    const c = NZ.coordOf(a);
    return NZ.BASE_ORDER.filter((b) => NZ.BASES[b].island === a.island).sort((x, y) => NZ.km(c, NZ.BASES[x].c) - NZ.km(c, NZ.BASES[y].c))[0];
  };
  IT.actMins = (a) => Math.round(Math.min(a.h, 12) * 60);
  // return drive from where you're sleeping to an activity, when it's more than a short hop away
  IT.roadKm = (a, base) => (base && NZ.BASES[base] ? Math.round(NZ.km(NZ.coordOf(a), NZ.BASES[base].c) * NZ.ROAD.factor) : 0);
  IT.driveMins = (a, base) => { const km = IT.roadKm(a, base); return km > 25 ? Math.round((km / NZ.ROAD.kmh) * 60) * 2 : 0; };

  /* ---------- trip math (NZ$) ---------- */
  IT.calc = function (id) {
    const st = IT.get(id), n = st.len, tv = Math.max(1, Number(st.travellers) || 1);
    const out = { days: [], totals: { act: 0, travel: 0, stay: 0, food: 0, car: 0, intl: 0, all: 0 }, route: [], nights: {}, settings: st };
    let prev = st.arrive || null;
    IT.days(st.id).forEach((d, idx) => {
      const day = { idx, base: d.base, raw: d, travel: null, depart: null, items: [], mins: 0, costs: { act: 0, travel: 0, stay: 0, food: 0, car: 0 } };
      if (d.base) {
        if (prev && prev !== d.base) day.travel = NZ.travel(prev, d.base, d.pref);
        if (out.route[out.route.length - 1] !== d.base) out.route.push(d.base);
        out.nights[d.base] = (out.nights[d.base] || 0) + 1;
      }
      const from = day.travel ? day.travel.legs[0].from : prev;
      if (idx === n - 1 && st.depart && (d.base || prev) && (d.base || prev) !== st.depart) day.depart = NZ.travel(d.base || prev, st.depart, "");
      [day.travel, day.depart].forEach((t) => { if (t) { day.mins += t.mins; day.costs.travel += t.pp * tv + t.car; } });
      d.items.forEach((x) => {
        if (x.t === "a") {
          const a = NZ.get(x.id);
          if (!a) { day.items.push({ uid: x.uid, t: "gone", mins: 0, cost: 0 }); return; }
          const drive = IT.driveMins(a, d.base), m = IT.actMins(a) + drive, c = a.nz * tv, here = NZ.coordOf(a);
          const near = [d.base, from].filter((b) => b && NZ.BASES[b]).map((b) => NZ.km(here, NZ.BASES[b].c));
          const far = near.length ? Math.round(Math.min(...near) * NZ.ROAD.factor) : 0;
          day.items.push({ uid: x.uid, t: "a", a, mins: m, drive, cost: c, far: far > 150 ? far : 0 }); day.mins += m; day.costs.act += c;
        } else {
          const m = Math.round((Number(x.hrs) || 0) * 60), c = Number(x.cost) || 0;
          day.items.push({ uid: x.uid, t: "c", name: x.name, hrs: x.hrs, mins: m, cost: c }); day.mins += m; day.costs.act += c;
        }
      });
      if (d.stay && Number(d.stay.cost)) day.costs.stay = Number(d.stay.cost);
      if (d.base) { day.costs.food = (Number(st.food) || 0) * tv; day.costs.car = Number(st.car) || 0; }
      day.cost = day.costs.act + day.costs.travel + day.costs.stay + day.costs.food + day.costs.car;
      Object.keys(day.costs).forEach((k) => (out.totals[k] += day.costs[k]));
      if (d.base) prev = d.base;
      out.days.push(day);
    });
    out.totals.intl = (Number(st.intl) || 0) * tv;
    out.totals.all = out.totals.act + out.totals.travel + out.totals.stay + out.totals.food + out.totals.car + out.totals.intl;
    return out;
  };

  /* ---------- auto-planner ----------
     Adds the group's favourites one at a time, only where they're plausible:
       · the group is net keen on it (group score > 0) and it isn't planned yet
       · it's in the region the day is based in (a base belongs to the region of its nearest main town),
         and no more than IT.MAX_KM of road from where you're sleeping
       · it fits what's left of the day at the chosen pace, after travel between bases and the return drive to it
       · it's not a multi-day trip (those need planning by hand) and not near-impossible on our dates (availability 1)
     Ties go to the higher must-do, then better availability. The day it lands on is the one in that region with
     the most time left, so a region's days fill evenly. */
  IT.PACES = { relaxed: { h: 7, label: "Relaxed (≈ 7 h a day)" }, full: { h: 9.5, label: "Full (≈ 9½ h a day)" }, packed: { h: 12, label: "Packed (12 h a day)" } };
  IT.MAX_KM = 250;   // measured from the region's main town, and some regions (West Coast, Fiordland) are long; the return drive still has to fit the day
  const PACE_KEY = "fern-fiord.pace";
  IT.pace = () => { let p = ""; try { p = localStorage.getItem(PACE_KEY) || ""; } catch (e) {} return IT.PACES[p] ? p : "full"; };
  IT.setPace = (p) => { try { localStorage.setItem(PACE_KEY, p); } catch (e) {} IT.changed(); };
  const regionCache = {};
  IT.baseRegion = function (b) {
    if (!b || !NZ.BASES[b]) return "";
    if (regionCache[b] == null) {
      const home = NZ.BASES[b], own = Object.keys(NZ.REGION_BASE).filter((r) => NZ.REGION_BASE[r] === b);
      regionCache[b] = own.length ? own[0] : Object.keys(NZ.REGION_BASE).filter((r) => NZ.BASES[NZ.REGION_BASE[r]] && NZ.BASES[NZ.REGION_BASE[r]].island === home.island)
        .sort((x, y) => NZ.km(home.c, NZ.BASES[NZ.REGION_BASE[x]].c) - NZ.km(home.c, NZ.BASES[NZ.REGION_BASE[y]].c))[0] || "";
    }
    return regionCache[b];
  };
  const rank = (a) => [NZ.groupScore(a.id), a.m, a.av];
  const better = (x, y) => { const p = rank(x), q = rank(y); for (let i = 0; i < 3; i++) if (p[i] !== q[i]) return q[i] - p[i]; return x.name.localeCompare(y.name); };
  // every group favourite not planned yet, best first
  IT.favourites = () => NZ.all().filter((a) => NZ.groupScore(a.id) > 0 && !IT.placedDays(a.id).length).sort(better);
  IT.freeMins = (day, pace) => Math.min(Math.round(IT.PACES[pace || IT.pace()].h * 60), IT.capMins(day.idx)) - day.mins;
  // why `a` can't go on this day (or "" if it can)
  IT.blocker = function (a, day, pace) {
    if (!day.base) return "nobase";
    if (a.region !== IT.baseRegion(day.base)) return "region";
    if (IT.roadKm(a, day.base) > IT.MAX_KM) return "far";
    if (IT.actMins(a) + IT.driveMins(a, day.base) > IT.freeMins(day, pace)) return "time";
    return "";
  };
  const hardNo = (a) => (a.h > 12 ? "multiday" : a.av <= 1 ? "season" : "");
  // the best activity for one day, or null
  IT.bestFor = function (idx, trip, pace) {
    trip = trip || IT.calc(); const day = trip.days[idx];
    return IT.favourites().find((a) => !hardNo(a) && !IT.blocker(a, day, pace)) || null;
  };
  // the best activity anywhere, and the day it goes on: { a, idx } or null
  IT.nextBest = function (trip, pace) {
    trip = trip || IT.calc();
    for (const a of IT.favourites()) {
      if (hardNo(a)) continue;
      const ok = trip.days.filter((d) => !IT.blocker(a, d, pace)).sort((x, y) => IT.freeMins(y, pace) - IT.freeMins(x, pace) || x.idx - y.idx);
      if (ok.length) return { a, idx: ok[0].idx };
    }
    return null;
  };
  IT.WHY = {
    multiday: "Multi-day trip: plan it by hand",
    season: "Very hard to do on our dates",
    region: "No days in this region",
    far: "Too far from the region's main town",
    time: "No day here has enough time left",
    nobase: "No days have a region yet"
  };
  // group favourites the planner can't place, with the most useful reason for each
  IT.leftovers = function (trip, pace) {
    trip = trip || IT.calc();
    return IT.favourites().map((a) => {
      const hard = hardNo(a); if (hard) return { a, why: hard };
      const reasons = trip.days.map((d) => IT.blocker(a, d, pace));
      if (reasons.includes("")) return null;
      const why = ["time", "far", "region", "nobase"].find((r) => reasons.includes(r));
      return { a, why };
    }).filter(Boolean);
  };

  /* ---------- actions ---------- */
  IT.addAct = function (i, itemId, at) {
    const a = NZ.get(itemId), st = IT.get(); if (!a || i < 0 || i >= st.len) return { ok: false, msg: "Day not found" };
    const d = IT.day(i); let msg = `Added to Day ${i + 1}`;
    if (!d.base) { d.base = NZ.REGION_BASE[a.region] || IT.nearestBase(a); msg += ` (now in ${IT.baseRegion(d.base)})`; }
    const other = IT.placedDays(itemId).filter((n) => n !== i + 1);
    if (other.length) msg += ` (heads up: it's also on Day ${other.join(", ")})`;
    d.items.splice(at == null ? d.items.length : at, 0, { uid: NZ.uid(), t: "a", id: itemId });
    IT.setDay(i, d); IT.changed(); return { ok: true, msg };
  };
  IT.addCustom = function (i, c, at) {
    const d = IT.day(i);
    d.items.splice(at == null ? d.items.length : at, 0, { uid: NZ.uid(), t: "c", name: String(c.name).slice(0, 80), hrs: Number(c.hrs) || 0, cost: Number(c.cost) || 0 });
    IT.setDay(i, d); IT.changed(); return { ok: true, msg: `Added to Day ${i + 1}` };
  };

  /* ---------- "which day?" picker (from any activity card or map popup) ---------- */
  UI.pickDay = function (itemId) {
    const a = NZ.get(itemId); if (!a) return;
    const trip = IT.calc(), st = trip.settings;
    let dlg = document.getElementById("day-dlg");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "day-dlg"; document.body.appendChild(dlg); }
    const here = NZ.coordOf(a);
    const rows = trip.days.map((d, i) => {
      const b = d.base && NZ.BASES[d.base], km = b ? Math.round(NZ.km(here, b.c) * NZ.ROAD.factor) : null;
      const meta = (b ? IT.baseRegion(d.base) + (IT.baseRegion(d.base) === a.region ? " · same region" : km > 30 ? ` · ≈ ${km} km away` : " · nearby") : "No region yet") + (d.mins ? " · " + NZ.hrs(d.mins) + " planned" : "");
      return `<label class="dayrow${km > 150 ? " far" : ""}"><input type="radio" name="d" value="${i}"><span><b>Day ${i + 1}</b> <em>${esc(IT.dayLabel(i))}</em></span><small>${esc(meta)}</small></label>`;
    }).join("");
    dlg.innerHTML = `<form method="dialog"><h3>Add to which day?</h3>
      <p class="sub">${esc(a.name)} · ${esc(a.region)} · ${NZ.durText(a.h)}${a.nz ? " · ≈ " + NZ.nzd(a.nz * (st.travellers || 1)) + " for " + (st.travellers || 1) : ""}<br><small>Draft: ${esc(st.name)}. Days with no region yet will be set to ${esc(a.region)}.</small></p>
      <div class="dayrows">${rows}</div>
      <div class="dlg-foot"><button class="btn ghost" value="cancel">Cancel</button><button class="btn primary" id="dlg-ok" value="ok" disabled>Add to day</button></div></form>`;
    const ok = dlg.querySelector("#dlg-ok");
    dlg.querySelectorAll("input").forEach((x) => x.addEventListener("change", () => (ok.disabled = false)));
    dlg.onclose = () => {
      if (dlg.returnValue !== "ok") return;
      const pick = dlg.querySelector("input:checked"); if (!pick) return;
      const r = IT.addAct(+pick.value, itemId);
      UI.toast(r.msg, r.ok ? "" : "err");
    };
    dlg.returnValue = ""; dlg.showModal();
  };
  NZ.hrs = (mins) => { mins = Math.round(mins); const h = Math.floor(mins / 60), m = mins % 60; return !h ? m + " min" : m ? h + "h " + String(m).padStart(2, "0") + "m" : h + "h"; };

  /* "✓ On Day 3" badges on cards, kept current as the plan changes */
  UI.placedBadge = (id) => { const days = IT.placedDays(id); return `<span class="placed" data-pid="${esc(id)}" ${days.length ? "" : "hidden"}>✓ <span class="pl-t">${esc(IT.placedLabel(days))}</span></span>`; };
  UI.refreshPlaced = function () {
    document.querySelectorAll(".placed[data-pid]").forEach((el) => {
      const days = IT.placedDays(el.dataset.pid);
      el.hidden = !days.length; el.querySelector(".pl-t").textContent = IT.placedLabel(days);
    });
  };
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-add]"); if (b) UI.pickDay(b.dataset.add); });
  document.addEventListener("nz:itin", () => UI.refreshPlaced());
  document.addEventListener("nz:data", () => UI.refreshPlaced());
})();
