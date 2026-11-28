/* Group picks: every activity ranked by the group's votes, one column per person. */
(function () {
  const NZ = window.NZ, UI = NZ.ui, esc = NZ.esc;
  UI.header("picks");
  const F = { show: "voted", cat: "", view: location.hash === "#places" ? "places" : "acts" };
  const VIEWS = [["acts", "Activity"], ["places", "Place"]];
  const viewEl = document.getElementById("f-view");
  const drawView = () => {
    viewEl.innerHTML = VIEWS.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${F.view === v}">${l}</button>`).join("");
    document.getElementById("show-wrap").hidden = F.view === "places";
  };
  viewEl.onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; F.view = b.dataset.v; history.replaceState(null, "", F.view === "places" ? "#places" : location.pathname); drawView(); render(); };
  drawView();
  const SHOW = [["voted", "Anyone voted"], ["loved", "Someone loves"], ["mine", "I haven't voted"], ["all", "Everything"]];
  const showEl = document.getElementById("f-show");
  showEl.innerHTML = SHOW.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${F.show === v}">${l}</button>`).join("");
  showEl.onclick = (e) => { const b = e.target.closest("[data-v]"); if (!b) return; F.show = b.dataset.v; showEl.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); render(); };
  const catEl = document.getElementById("f-cat");
  catEl.innerHTML = `<option value="">All categories</option>` + NZ.CATS.map((c) => `<option value="${c.k}">${esc(c.label)}</option>`).join("");
  catEl.onchange = () => { F.cat = catEl.value; render(); };

  const icon = { love: "heart", like: "up", pass: "down" };
  function render() {
    const people = NZ.people(), me = NZ.meId();
    const pool = NZ.all().filter((a) => NZ.onIsland(a) && (!F.cat || a.cats.includes(F.cat)));

    document.getElementById("people").innerHTML = people.length ? people.map((p) => {
      const n = pool.filter((a) => NZ.vote(a.id, p.id)).length, loves = pool.filter((a) => NZ.vote(a.id, p.id) === "love").length;
      return `<div class="pcard"><span class="av" style="background:${esc(p.color)}">${esc(NZ.initials(p.name))}</span><div><b>${esc(p.name)}${p.id === me ? " (you)" : ""}</b><small>${n} of ${pool.length} voted · ${loves} loved</small></div><button type="button" class="pcard-x" data-remove="${esc(p.id)}" title="Remove ${esc(p.name)}" aria-label="Remove ${esc(p.name)}">×</button></div>`;
    }).join("") : `<p class="sub">No-one has joined yet. <button class="linkbtn" type="button" onclick="NZ.ui.who()">Add your name</button> to start voting.</p>`;

    if (F.view === "places") return renderPlaces(pool, people);
    const rows = pool.filter((a) => {
      const v = NZ.votesFor(a.id);
      if (F.show === "voted") return v.love.length + v.like.length + v.pass.length > 0;
      if (F.show === "loved") return v.love.length > 0;
      if (F.show === "mine") return me && !NZ.vote(a.id, me);
      return true;
    }).sort((a, b) => NZ.groupScore(b.id) - NZ.groupScore(a.id) || b.m - a.m || a.name.localeCompare(b.name));

    const board = document.getElementById("board");
    if (!rows.length) { board.innerHTML = UI.empty(F.show === "mine" ? "You've voted on everything here 🎉" : "No votes yet", F.show === "mine" ? "Nice work." : `Vote on cards in <a href="category.html?c=all">Explore</a> and they'll show up here, ranked.`); return; }
    board.innerHTML = `<table><thead><tr><th>#</th><th>Activity</th>${people.map((p) => `<th class="p" title="${esc(p.name)}"><span class="av sm" style="background:${esc(p.color)}">${esc(NZ.initials(p.name))}</span></th>`).join("")}<th>Must do</th><th>Price</th><th>Time</th><th class="p">Score</th></tr></thead><tbody>${rows.map((a, i) => {
      const s = NZ.groupScore(a.id), pl = NZ.priceLevel(a.nz), notes = NZ.notesFor(a.id).length;
      return `<tr><td>${i + 1}</td><td class="name"><button type="button" class="openbtn" data-open="${esc(a.id)}"><b>${esc(a.name)}</b><small>${esc(a.region)} · ${esc(a.cats.map((k) => NZ.CAT[k].short).join(", "))}${notes ? ` · ${notes} note${notes > 1 ? "s" : ""}` : ""}${a.custom ? " · added" : ""}</small></button></td>
        ${people.map((p) => { const v = NZ.vote(a.id, p.id); return `<td class="p"><span class="vdot ${v || ""}" title="${esc(p.name)}: ${v ? (v === "like" ? "keen" : v) : "not voted"}">${v ? UI.icons[icon[v]] : "·"}</span></td>`; }).join("")}
        <td><span class="mini" title="${esc(NZ.MUST_LABEL[a.m])}">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= a.m ? "on" : ""}"></i>`).join("")}</span></td>
        <td><span class="dollars">${pl ? "$".repeat(pl) : "Free"}</span></td><td>${NZ.durText(a.h)}</td><td class="score${s < 0 ? " neg" : ""}">${s > 0 ? "+" + s : s}</td></tr>`;
    }).join("")}</tbody></table>`;
  }

  /* ---------- by place: which regions hold the most of what the group is keen on? ----------
     A region's score adds up the group score of every activity there that the group is net keen on
     (score > 0), so one pass doesn't sink a region, it just drops that activity. "Days" is a rough
     estimate of how long it takes to do all of them: about 7 hours of activities a day, multi-day trips
     count their own days. */
  const HRS_PER_DAY = 7;
  const daysFor = (acts) => acts.reduce((s, a) => s + (a.h >= 24 ? a.h / 24 : a.h / HRS_PER_DAY), 0);
  const halfDays = (d) => { const r = Math.max(0.5, Math.round(d * 2) / 2); return (r % 1 ? r : r.toFixed(0)) + (r === 1 ? " day" : " days"); };
  function renderPlaces(pool, people) {
    const board = document.getElementById("board");
    const byRegion = new Map();
    pool.forEach((a) => { const r = a.region || "Other"; if (!byRegion.has(r)) byRegion.set(r, []); byRegion.get(r).push(a); });
    const regions = [...byRegion.entries()].map(([name, acts]) => {
      const keen = acts.map((a) => ({ a, s: NZ.groupScore(a.id), v: NZ.votesFor(a.id) })).filter((x) => x.s > 0)
        .sort((x, y) => y.s - x.s || y.a.m - x.a.m || x.a.name.localeCompare(y.a.name));
      const score = keen.reduce((t, x) => t + x.s, 0);
      const everyone = people.length > 1 ? keen.filter((x) => x.v.love.length + x.v.like.length === people.length).length : 0;
      const per = people.map((p) => ({ p, love: acts.filter((a) => NZ.vote(a.id, p.id) === "love").length, like: acts.filter((a) => NZ.vote(a.id, p.id) === "like").length }));
      return { name, acts, keen, score, everyone, per, days: daysFor(keen.map((x) => x.a)) };
    }).filter((r) => r.score > 0).sort((x, y) => y.score - x.score || y.keen.length - x.keen.length || x.name.localeCompare(y.name));

    if (!regions.length) { board.innerHTML = UI.empty("No votes yet", `Vote on cards in <a href="category.html?c=all">Explore</a> and the places with the most of what you're keen on will rank here.`); return; }
    const total = regions.reduce((t, r) => t + r.score, 0), top = regions[0].score;
    let run = 0;
    const islandOf = (r) => (NZ.REGIONS.S.includes(r) ? "South Island" : NZ.REGIONS.N.includes(r) ? "North Island" : "");
    board.innerHTML = `<div class="places">
      <p class="pl-intro">Each place's score adds up the group score of every activity there you're keen on overall (love = 2, keen = 1, pass = −1; activities that net out at zero or below don't count). <b>Running total</b> is how much of everything the group is keen on you'd cover by going to that place and every place above it, a quick way to see where the list stops being worth the drive.</p>
      ${regions.map((r, i) => {
        run += r.score; const cover = Math.round((run / total) * 100);
        return `<details class="place"${i === 0 ? " open" : ""}><summary>
          <span class="pl-rank">${i + 1}</span>
          <span class="pl-name"><b>${esc(r.name)}</b><small>${NZ.island() === "all" && islandOf(r.name) ? esc(islandOf(r.name)) + " · " : ""}${r.keen.length} keen activit${r.keen.length === 1 ? "y" : "ies"} of ${r.acts.length}${r.everyone ? ` · ${r.everyone} everyone's keen on` : ""} · ≈ ${halfDays(r.days)} to do them all</small>
            <span class="pl-bar" role="img" aria-label="Score ${r.score}"><i style="width:${(r.score / top) * 100}%"></i></span></span>
          <span class="pl-people">${r.per.map((x) => `<span class="pl-p" title="${esc(x.p.name)}: ${x.love} loved, ${x.like} keen here"><span class="av sm" style="background:${esc(x.p.color)}">${esc(NZ.initials(x.p.name))}</span>${x.love + x.like}</span>`).join("")}</span>
          <span class="pl-score"><b>+${r.score}</b><small>${cover}% running total</small></span>
        </summary>
        <ol class="pl-acts">${r.keen.map((x) => `<li><button type="button" class="openbtn" data-open="${esc(x.a.id)}"><b>${esc(x.a.name)}</b></button><span class="pl-v">${people.map((p) => { const v = NZ.vote(x.a.id, p.id); return `<span class="vdot ${v || ""}" title="${esc(p.name)}: ${v ? (v === "like" ? "keen" : v) : "not voted"}">${v ? UI.icons[icon[v]] : "·"}</span>`; }).join("")}</span><small>${NZ.durText(x.a.h)} · must-do ${x.a.m}/5</small><span class="score">+${x.s}</span></li>`).join("")}</ol>
      </details>`;
      }).join("")}</div>`;
  }

  // open the full card in a dialog (vote / notes work there too)
  document.addEventListener("click", (e) => {
    const x = e.target.closest("[data-remove]");
    if (x) {
      const p = NZ.person(x.dataset.remove); if (!p) return;
      const n = NZ.store.live("votes").filter(([k]) => k.split("|")[1] === p.id).length;
      if (!confirm(`Remove ${p.name}${p.id === NZ.meId() ? " (you)" : ""} for everyone? Their ${n} vote${n === 1 ? "" : "s"} will be deleted. Notes and drafts they wrote stay.`)) return;
      NZ.removePerson(p.id); UI.toast(`Removed ${p.name}`); UI.changed(); return;
    }
    const b = e.target.closest("[data-open]"); if (!b) return;
    const a = NZ.get(b.dataset.open); if (!a) return;
    let dlg = document.getElementById("card-dlg");
    if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "card-dlg"; dlg.className = "wide"; document.body.appendChild(dlg); }
    dlg.innerHTML = `<div class="dlg-card">${UI.card(a)}<div class="dlg-foot" style="margin-top:10px"><button class="btn" type="button" onclick="this.closest('dialog').close()">Close</button></div></div>`;
    dlg.onclose = render;
    dlg.showModal();
  });

  render();
  document.addEventListener("nz:data", render);
  document.addEventListener("nz:island", render);
  document.addEventListener("nz:vote", () => { if (!document.getElementById("card-dlg") || !document.getElementById("card-dlg").open) render(); });
})();
