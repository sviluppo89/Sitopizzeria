/* =========================================================
   Pizzeria Pallone — pannello di gestione
   ---------------------------------------------------------
   Le modifiche restano in "bozza" su questo dispositivo finché
   non premi "Pubblica": allora vengono salvate nel repository
   GitHub (data/menu.json + foto in img/uploads) e il sito si
   aggiorna da solo.
   ========================================================= */
(function () {
  "use strict";

  /* ---------- Impostazioni predefinite ---------- */
  const DEFAULT_REPO = { owner: "sviluppo89", repo: "Sitopizzeria", branch: "main" };
  const DATA_PATH = "data/menu.json";
  const UPLOAD_DIR = "img/uploads";
  const K = { gh: "pallone-admin-gh", draft: "pallone-admin-draft", base: "pallone-admin-base", demo: "pallone-admin-demo", site: "pallone-admin-site" };

  /* ---------- Utilità ---------- */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
  const isPrice = (n) => typeof n === "number" && Number.isFinite(n); // NaN (es. "abc") non è un prezzo
  const fmt = (n) => (isPrice(n) ? euro.format(n) : "—");
  const parseMoney = (v) => {
    const t = String(v ?? "").trim().replace(/€/g, "").replace(/\s/g, "").replace(",", ".");
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
  };
  const moneyInput = (n) => (isPrice(n) ? String(n).replace(".", ",") : "");
  const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch { /* niente */ } }
  };
  const b64encode = (str) => btoa(unescape(encodeURIComponent(str)));
  const b64decode = (b64) => decodeURIComponent(escape(atob(b64.replace(/\s/g, ""))));
  const art = (p) => (window.pallonArt ? window.pallonArt(p) : "");

  const DAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Gio"], [5, "Ven"], [6, "Sab"], [0, "Dom"]];
  const DAY_FULL = { 0: "Domenica", 1: "Lunedì", 2: "Martedì", 3: "Mercoledì", 4: "Giovedì", 5: "Venerdì", 6: "Sabato" };
  const ic = (n, c) => (window.PallonIcons ? window.PallonIcons.svg(n, c) : "");
  const TAGS = [["piccante", "Piccante", "chili"], ["vegetariana", "Vegetariana", "leaf"], ["novita", "Novità", "sparkle"], ["consigliata", "Consigliata", "star"]];
  const ALLERGENI = ["Glutine", "Latte", "Uova", "Pesce", "Crostacei", "Molluschi", "Frutta a guscio", "Arachidi", "Soia", "Sedano", "Senape", "Sesamo", "Solfiti", "Lupini"];
  const TIPI = [["pizza", "Pizza"], ["calzone", "Calzone / ripieno"], ["fritto", "Fritto"], ["bevanda", "Bevanda"], ["dolce", "Dolce"], ["offerta", "Offerta / menù combo"]];

  const DEMO_OK = new URLSearchParams(location.search).has("prova");
  if (!DEMO_OK) store.del(K.demo);
  $("#demo-box").hidden = !DEMO_OK;
  // guida e impostazioni avanzate solo per il titolare, con admin.html?aiuto
  const AIUTO = new URLSearchParams(location.search).has("aiuto");
  $("#login-adv").hidden = !AIUTO; $("#login-guide").hidden = !AIUTO;

  /* ---------- Stato ---------- */
  const S = {
    gh: store.get(K.gh, null),          // { token, owner, repo, branch }
    // la modalità prova si apre solo con "?prova" nell'indirizzo (es. admin.html?prova)
    demo: DEMO_OK && store.get(K.demo, false),
    base: null,                         // { data, sha } = versione pubblicata
    draft: null,                        // bozza in modifica
    view: "menu",
    open: new Set(),
    reorder: null,
    q: ""
  };

  /* ---------- Messaggi ---------- */
  let toastTimer;
  function toast(msg, err) {
    const t = $("#toast");
    // dopo una modifica ricordo sempre di pubblicare
    if (!err && !S.demo && isDirty() && !/^Pubblicato|annullate/.test(msg)) msg = `${msg}. Ora tocca «Pubblica» per mandarlo sul sito.`;
    t.textContent = msg; t.hidden = false; t.classList.toggle("toast--err", !!err);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), err ? 5000 : 2600);
  }
  function ask(title, text, yes = "Elimina", danger = true, no = "Annulla") {
    const d = $("#confirm");
    $("#confirm-title").textContent = title;
    $("#confirm-text").textContent = text;
    const y = $("#confirm-yes");
    y.textContent = yes; y.className = "btn " + (danger ? "btn--danger" : "btn--primary");
    $('#confirm button[value="no"]').textContent = no;
    d.returnValue = "";
    d.showModal();
    return new Promise((res) => d.addEventListener("close", () => res(d.returnValue === "yes"), { once: true }));
  }

  /* ---------- GitHub ---------- */
  async function gh(path, opts = {}) {
    const { owner, repo, token } = S.gh;
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}${path}`, {
      ...opts,
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) }
    });
    if (!r.ok) { const e = new Error(`GitHub ${r.status}`); e.status = r.status; try { e.body = await r.json(); } catch { /* niente */ } throw e; }
    return r.status === 204 ? null : r.json();
  }
  async function getRemote() {
    try {
      const f = await gh(`/contents/${DATA_PATH}?ref=${encodeURIComponent(S.gh.branch)}`);
      return { data: JSON.parse(b64decode(f.content)), sha: f.sha };
    } catch (e) {
      if (e.status === 404) return null; // il file non c'è ancora: verrà creato alla prima pubblicazione
      throw e;
    }
  }
  const putFile = (path, contentB64, message, sha) =>
    gh(`/contents/${path}`, { method: "PUT", body: JSON.stringify({ message, content: contentB64, branch: S.gh.branch, ...(sha ? { sha } : {}) }) });

  async function loadLocalFile() {
    const r = await fetch(DATA_PATH + "?v=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("menu.json non trovato");
    return r.json();
  }

  /* ---------- Bozza ---------- */
  const strip = (d) => { const c = clone(d); delete c.aggiornato; return JSON.stringify(c); };
  const isDirty = () => S.base && S.draft && strip(S.draft) !== strip(S.base.data);
  function saveDraft() {
    const ok = store.set(K.draft, S.draft);
    store.set(K.base, { sha: S.base.sha, data: S.base.data });
    if (!ok) toast("Memoria del dispositivo piena: pubblica le modifiche o usa foto più piccole.", true);
    updateStatus();
  }
  // quante cose sono cambiate rispetto al sito pubblicato (prodotti, offerte, sconti, categorie, negozio)
  function countChanges() {
    if (!S.base || !S.draft) return 0;
    const a = S.base.data, b = S.draft; let n = 0;
    const cmp = (x, y) => { const m = new Map((x || []).map((o) => [o.id, JSON.stringify(o)])); let k = 0;
      (y || []).forEach((o) => { if (m.get(o.id) !== JSON.stringify(o)) k++; m.delete(o.id); }); return k + m.size; };
    n += cmp(a.categorie.flatMap((c) => c.prodotti), b.categorie.flatMap((c) => c.prodotti));
    const meta = (cats) => (cats || []).map((c) => ({ ...c, prodotti: c.prodotti.map((p) => p.id) }));
    n += cmp(meta(a.categorie), meta(b.categorie)) ? 1 : 0;
    n += cmp(a.promo, b.promo) + cmp(a.sconti, b.sconti);
    if (JSON.stringify(a.info) !== JSON.stringify(b.info)) n++;
    if (JSON.stringify(a.aggiunte || []) !== JSON.stringify(b.aggiunte || [])) n++;
    return Math.max(n, isDirty() ? 1 : 0);
  }
  function updateStatus() {
    const st = $("#sync-status");
    const dirty = isDirty();
    const n = dirty ? countChanges() : 0;
    $("#pubbar").hidden = !dirty || S.demo;
    $("#pubbar-title").textContent = n === 1 ? "1 modifica non pubblicata" : `${n} modifiche non pubblicate`;
    document.body.classList.toggle("has-pubbar", dirty && !S.demo);
    $("#publish").classList.toggle("is-due", dirty && !S.demo);
    st.classList.toggle("is-dirty", dirty);
    st.classList.toggle("is-demo", S.demo);
    st.innerHTML = S.demo ? (dirty ? "Prova · modifiche solo qui" : "Modalità prova") : (dirty ? `${ic("dot")} Modifiche da pubblicare` : `${ic("check")} Tutto pubblicato`);
    $("#publish").disabled = !dirty || S.demo;
    $("#publish-2").disabled = !dirty || S.demo;
    $("#discard").disabled = !dirty;
    $("#more-status").textContent = S.demo
      ? "Sei in modalità prova: puoi provare tutto e vedere l'anteprima, ma per pubblicare devi entrare con il codice di accesso."
      : dirty
        ? "Hai modifiche non ancora visibili sul sito. Controllale con l'anteprima e poi premi Pubblica."
        : `Il sito è aggiornato${S.draft && S.draft.aggiornato ? " (ultima pubblicazione: " + new Date(S.draft.aggiornato).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) + ")" : ""}.`;
  }

  /* ---------- Avvio ---------- */
  async function boot() {
    if (!S.gh && !S.demo) return showLogin();
    try {
      let base;
      if (S.demo) {
        const saved = store.get(K.base, null);
        base = saved && saved.data ? saved : { data: await loadLocalFile(), sha: null };
      } else {
        base = (await getRemote()) || { data: await loadLocalFile(), sha: null };
      }
      S.base = base;
      const draft = store.get(K.draft, null);
      const savedBase = store.get(K.base, null);
      if (draft && savedBase && savedBase.sha !== base.sha && strip(draft) !== strip(savedBase.data)) {
        const keep = await ask("Il menù online è cambiato",
          "Qualcuno ha pubblicato da un altro dispositivo. Vuoi tenere le modifiche non pubblicate di questo dispositivo?",
          "Tieni le mie", false, "Usa quelle online");
        S.draft = keep ? draft : clone(base.data);
      } else if (draft && (!savedBase || savedBase.sha === base.sha)) {
        S.draft = draft;
      } else {
        S.draft = clone(base.data);
      }
      normalize(S.draft);
      saveDraft();
      showApp();
    } catch (e) {
      console.error(e);
      if (e.status === 401) { store.del(K.gh); S.gh = null; showLogin("Il codice di accesso non è più valido. Inseriscine uno nuovo."); }
      else showLogin("Non riesco a caricare il menù. Controlla la connessione e riprova.");
    }
  }
  function normalize(d) {
    d.info = d.info || {};
    d.info.ordini = d.info.ordini || { attivi: true, messaggioPausa: "" };
    d.info.consegna = d.info.consegna || { attiva: true, costo: null, minimoOrdine: null, zone: "" };
    d.promo = d.promo || [];
    d.sconti = d.sconti || [];
    d.aggiunte = d.aggiunte || [];
    d.categorie = d.categorie || [];
    d.categorie.forEach((c) => { c.prodotti = c.prodotti || []; c.opzioni = c.opzioni || []; });
  }

  /* ---------- Accesso ---------- */
  function showLogin(err) {
    $("#app").hidden = true; $("#login").hidden = false;
    const g = S.gh || DEFAULT_REPO;
    $("#login-owner").value = g.owner; $("#login-repo").value = g.repo; $("#login-branch").value = g.branch;
    $("#login-error").textContent = err || ""; $("#login-error").hidden = !err;
  }
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const token = $("#login-token").value.trim();
    const owner = $("#login-owner").value.trim() || DEFAULT_REPO.owner;
    const repo = $("#login-repo").value.trim() || DEFAULT_REPO.repo;
    const branch = $("#login-branch").value.trim() || DEFAULT_REPO.branch;
    const err = $("#login-error");
    if (!token) { err.textContent = "Inserisci il codice di accesso."; err.hidden = false; return; }
    const btn = $("#login-submit"); btn.disabled = true; btn.textContent = "Controllo…";
    S.gh = { token, owner, repo, branch };
    try {
      const info = await gh("");
      if (info.permissions && !info.permissions.push) throw Object.assign(new Error("noperm"), { status: 403 });
      try { await gh(`/branches/${encodeURIComponent(branch)}`); }
      catch (x) { if (x.status === 404) throw Object.assign(new Error("nobranch"), { status: 4041 }); throw x; }
      store.set(K.gh, S.gh); store.del(K.demo); S.demo = false;
      store.del(K.base);
      $("#login-token").value = "";
      await boot();
    } catch (x) {
      S.gh = null;
      err.textContent = x.status === 401 ? "Codice non valido o scaduto."
        : x.status === 404 ? "Repository non trovato, oppure il codice non ha accesso a questo repository."
        : x.status === 403 ? "Il codice non ha il permesso di modificare (serve Contents: Read and write)."
        : x.status === 4041 ? `Il ramo "${branch}" non esiste nel repository.`
        : "Connessione non riuscita. Riprova.";
      err.hidden = false;
    } finally { btn.disabled = false; btn.textContent = "Entra"; }
  });
  $("#demo").addEventListener("click", () => { S.demo = true; store.set(K.demo, true); boot(); });

  function showApp() {
    $("#login").hidden = true; $("#app").hidden = false;
    $("#account-info").textContent = S.demo ? "Modalità prova (nessun account collegato)." : `Collegato a ${S.gh.owner}/${S.gh.repo} · ramo ${S.gh.branch}`;
    $("#logout").textContent = S.demo ? "Esci dalla prova" : "Esci da questo dispositivo";
    renderAll();
    updateStatus();
  }
  $("#logout").addEventListener("click", async () => {
    const msg = isDirty() ? "Hai modifiche non pubblicate: andranno perse." : "Dovrai inserire di nuovo il codice per entrare.";
    if (!(await ask("Vuoi uscire?", msg, "Esci"))) return;
    Object.values(K).forEach(store.del);
    S.gh = null; S.demo = false; S.base = S.draft = null;
    showLogin();
  });

  /* ---------- Navigazione ---------- */
  $$(".tab").forEach((t) => t.addEventListener("click", () => go(t.dataset.view)));
  function go(v) {
    S.view = v;
    $$(".tab").forEach((t) => { const on = t.dataset.view === v; t.classList.toggle("is-active", on); t.setAttribute("aria-current", on ? "page" : "false"); });
    $$(".view").forEach((s) => (s.hidden = s.id !== "view-" + v));
    $("#view-title").textContent = $("#view-" + v).dataset.title;
    scrollTo(0, 0);
    if (v === "more") renderQR();
    if (v === "gioco") renderQRGioco();
  }
  function renderAll() { renderMenu(); renderPromo(); renderSconti(); renderShop(); updateStatus(); }

  /* =========================================================
     MENÙ
     ========================================================= */
  const priceText = (p) => {
    if (p.varianti && p.varianti.length) {
      const ps = p.varianti.map((v) => v.prezzo).filter((x) => isPrice(x));
      const min = Math.min(...ps), max = Math.max(...ps);
      return ps.length ? (min === max ? fmt(min) : `${fmt(min)} – ${fmt(max)}`) : "—";
    }
    return fmt(p.prezzo);
  };
  const daysText = (g) => DAYS.filter(([d]) => g.includes(d)).map(([, n]) => n).join(" · ");

  function renderMenu() {
    const q = S.q.trim().toLowerCase();
    const cats = S.draft.categorie;
    $("#cat-list").innerHTML = cats.map((c, ci) => {
      const prods = c.prodotti.map((p, pi) => ({ p, pi })).filter(({ p }) => !q || (p.nome + " " + p.ingredienti).toLowerCase().includes(q));
      if (q && !prods.length) return "";
      const open = q || S.open.has(c.id);
      const hidden = c.prodotti.filter((p) => p.attivo === false).length;
      const out = c.prodotti.filter((p) => p.disponibile === false).length;
      const reordering = S.reorder === c.id;
      return `
      <section class="cat${open ? " is-open" : ""}${c.attiva === false ? " is-off" : ""}" data-ci="${ci}">
        <div class="cat__head">
          <button type="button" class="cat__toggle" data-act="toggle-cat" aria-expanded="${!!open}">
            ${ic("chev", "cat__chev")}
            <span style="min-width:0">
              <span class="cat__name">${esc(c.nome)}</span>
              <span class="cat__meta">${c.prodotti.length} prodotti${hidden ? ` · ${hidden} nascosti` : ""}${out ? ` · ${out} esauriti` : ""}${c.attiva === false ? " · categoria nascosta" : ""}</span>
            </span>
          </button>
          <button type="button" class="iconbtn" data-act="edit-cat" aria-label="Modifica categoria ${esc(c.nome)}" title="Modifica categoria">
            ${ic("pencil")}
          </button>
        </div>
        ${open ? `
        <div class="cat__body">
          ${prods.length ? prods.map(({ p, pi }) => `
            <div class="prod${p.attivo === false ? " is-hidden" : ""}" data-pi="${pi}">
              <button type="button" class="prod__open" data-act="edit-prod">
                <span class="thumb">${art({ ...p, tipo: c.tipo })}</span>
                <span class="prod__txt">
                  <span class="prod__name">${esc(p.nome)}</span>
                  <span class="prod__sub"><span class="prod__price">${priceText(p)}</span>
                    ${p.attivo === false ? '<span class="tag">Nascosto</span>' : ""}
                    ${p.disponibile === false ? '<span class="tag tag--off">Esaurito</span>' : ""}
                    ${p.giorni && p.giorni.length ? `<span class="tag">${daysText(p.giorni)}</span>` : ""}
                    ${p.evidenza ? `<span class="tag tag--warn">${ic("star")} In evidenza</span>` : ""}
                    ${p.foto && p.foto.startsWith("data:") ? '<span class="tag tag--warn">Foto nuova</span>' : ""}
                  </span>
                </span>
              </button>
              ${reordering ? `
                <div class="order">
                  <button type="button" class="iconbtn" data-act="up" aria-label="Sposta su ${esc(p.nome)}" ${pi === 0 ? "disabled" : ""}>↑</button>
                  <button type="button" class="iconbtn" data-act="down" aria-label="Sposta giù ${esc(p.nome)}" ${pi === c.prodotti.length - 1 ? "disabled" : ""}>↓</button>
                </div>` : `
                <label class="prod__side" title="Disponibile oggi">
                  <input type="checkbox" class="switch" data-act="avail" ${p.disponibile !== false ? "checked" : ""} aria-label="${esc(p.nome)} disponibile">
                  <span>${p.disponibile !== false ? "Disponibile" : "Esaurito"}</span>
                </label>`}
            </div>`).join("") : '<p class="empty-hint">Nessun prodotto in questa categoria.</p>'}
          ${q ? "" : `
          <div class="cat__foot">
            <button type="button" class="btn btn--light" data-act="add-prod">+ Aggiungi prodotto</button>
            ${c.prodotti.length > 1 ? `<button type="button" class="btn btn--ghost" data-act="reorder">${reordering ? "Fine" : "Cambia ordine"}</button>` : ""}
          </div>`}
        </div>` : ""}
      </section>`;
    }).join("") || '<p class="empty-hint">Nessun prodotto trovato.</p>';
    $("#add-cat").hidden = !!q;
  }

  $("#menu-search").addEventListener("input", (e) => { S.q = e.target.value; renderMenu(); });

  $("#cat-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const catEl = b.closest(".cat"); const ci = +catEl.dataset.ci; const c = S.draft.categorie[ci];
    const prodEl = b.closest(".prod"); const pi = prodEl ? +prodEl.dataset.pi : -1;
    switch (b.dataset.act) {
      case "toggle-cat": S.open.has(c.id) ? S.open.delete(c.id) : S.open.add(c.id); renderMenu(); break;
      case "edit-cat": editCategory(ci); break;
      case "edit-prod": editProduct(ci, pi); break;
      case "add-prod": editProduct(ci, -1); break;
      case "reorder": S.reorder = S.reorder === c.id ? null : c.id; renderMenu(); break;
      case "up": case "down": {
        const j = b.dataset.act === "up" ? pi - 1 : pi + 1;
        if (j < 0 || j >= c.prodotti.length) return;
        [c.prodotti[pi], c.prodotti[j]] = [c.prodotti[j], c.prodotti[pi]];
        saveDraft(); renderMenu();
        const again = $(`.cat[data-ci="${ci}"] .prod[data-pi="${j}"] [data-act="${b.dataset.act}"]`);
        if (again && !again.disabled) again.focus();
        break;
      }
    }
  });
  $("#cat-list").addEventListener("change", (e) => {
    if (e.target.dataset.act !== "avail") return;
    const c = S.draft.categorie[+e.target.closest(".cat").dataset.ci];
    const p = c.prodotti[+e.target.closest(".prod").dataset.pi];
    p.disponibile = e.target.checked;
    e.target.nextElementSibling.textContent = p.disponibile ? "Disponibile" : "Esaurito";
    saveDraft();
    toast(`${p.nome}: ${p.disponibile ? "di nuovo disponibile" : "segnato come esaurito"}`);
  });
  $("#add-cat").addEventListener("click", () => editCategory(-1));
  $("#edit-extras").addEventListener("click", () => editExtras());

  // Prodotti proposti al cliente in "Il tuo ordine" (bibite, fritture…) per aumentare le vendite
  const DEFAULT_SUGG = ["fritture-patatine-stick", "fritture-crocche", "fritture-frittatina-fatta-in-casa", "fritture-frittelle-alle-alghe",
    "fritture-nuggets-di-pollo", "bibite-coca-cola", "bibite-coca-cola-zero", "bibite-fanta", "bibite-peroni", "bibite-acqua"];
  $("#edit-sugg").addEventListener("click", () => {
    const sel = new Set(S.draft.info.suggeriti && S.draft.info.suggeriti.length ? S.draft.info.suggeriti : DEFAULT_SUGG);
    const html = panel("", `<p class="muted" style="font-size:.9rem">Prima di inviare l'ordine il cliente vede questi prodotti con il "+" per aggiungerli in un tocco. Scegli quelli che vuoi vendere di più: bibite, fritture, dolci. Ne vengono mostrati al massimo 8, prima quelli che mancano nell'ordine (es. la bibita se non ce n'è una).</p>`)
      + `<div class="picker">${S.draft.categorie.map((c) => `
        <details data-cat="${esc(c.id)}" ${["fritture", "bibite"].includes(c.id) ? "open" : ""}>
          <summary>${esc(c.nome)}<span class="cnt"></span></summary>
          ${c.prodotti.map((p) => `<label class="pick"><input type="checkbox" data-sugg="${esc(p.id)}" ${sel.has(p.id) ? "checked" : ""}><span>${esc(p.nome)}</span><small>${priceText(p)}</small></label>`).join("")}
        </details>`).join("")}</div>
      <p class="muted" id="sugg-count" style="text-align:center"></p>`;
    const count = (root) => { const n = $$("[data-sugg]:checked", root).length; $("#sugg-count", root).textContent = `${n} prodotti scelti`;
      $$("details[data-cat]", root).forEach((d) => { const k = $$("[data-sugg]:checked", d).length; $(".cnt", d).textContent = k ? `${k} scelti` : ""; }); };
    openEditor("Suggerimenti", html, (root) => {
      S.draft.info.suggeriti = $$("[data-sugg]:checked", root).map((i) => i.dataset.sugg);
      saveDraft(); toast("Suggerimenti salvati");
    }, (root) => { count(root); root.addEventListener("change", () => count(root)); });
  });

  // Aggiunte valide per tutto il menù (es. Mozzarella di bufala +2 €)
  function editExtras() {
    const cats = Array.isArray(S.draft.aggiunteCategorie) ? S.draft.aggiunteCategorie
      : S.draft.categorie.filter((c) => ["pizza", "calzone"].includes(c.tipo)).map((c) => c.id);
    const html = panel("", `<p class="muted" style="font-size:.9rem">Ingredienti che il cliente può aggiungere con il prezzo in più. Li spunta nella scheda della pizza e il prezzo si somma da solo.</p>${rowsHTML(S.draft.aggiunte || [], "Es. Mozzarella di bufala", "€")}`)
      + panel("Su quali prodotti", `<p class="muted" style="font-size:.86rem">Le aggiunte compaiono su tutti i prodotti di queste categorie.</p>${chipsHTML("xcat", S.draft.categorie.map((c) => [c.id, c.nome]), cats)}`)
      + `<p class="muted" style="font-size:.84rem;text-align:center">Per un'aggiunta di una sola categoria (es. "Nel ruoto") usa la matita della categoria.</p>`;
    openEditor("Aggiunte a pagamento", html, (root) => {
      const rows = readRows(root);
      if (rows.some((r) => !r.nome || !isPrice(r.prezzo))) { toast("Ogni aggiunta deve avere nome e prezzo.", true); return false; }
      S.draft.aggiunte = rows.map((r) => ({ nome: r.nome, prezzo: r.prezzo }));
      S.draft.aggiunteCategorie = checked(root, "xcat");
      saveDraft(); toast("Aggiunte salvate");
    }, (root) => bindRows(root));
  }

  /* =========================================================
     OFFERTE
     ========================================================= */
  const dayDate = (d) => new Date(d + "T00:00:00");
  function promoStatus(o) {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    if (o.attiva === false) return ["Spenta", ""];
    if (o.al && dayDate(o.al) < t) return ["Scaduta", "tag--off"];
    if (o.dal && dayDate(o.dal) > t) return [`Dal ${dayDate(o.dal).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}`, "tag--warn"];
    if (o.giorni && o.giorni.length && !o.giorni.includes(new Date().getDay())) return [`Solo ${daysText(o.giorni)}`, ""];
    return ["Attiva oggi", "tag--ok"];
  }
  $("#promo-today").addEventListener("change", (e) => {
    S.draft.info.offerteSoloOggi = e.target.checked; saveDraft(); renderPromo();
    toast(e.target.checked ? "Le offerte degli altri giorni non si vedranno sul sito" : "Tutte le offerte attive si vedranno sul sito");
  });
  function renderPromo() {
    const list = S.draft.promo;
    $("#promo-today").checked = S.draft.info.offerteSoloOggi === true;
    $("#promo-list").innerHTML = list.length ? list.map((o, i) => {
      let [st, cls] = promoStatus(o);
      if (S.draft.info.offerteSoloOggi && st.startsWith("Solo ")) { st = `Nascosta oggi · ${st.slice(5)}`; cls = "tag--off"; }
      return `
      <div class="pcard" data-i="${i}">
        <button type="button" class="prod__open" data-act="edit">
          <span class="thumb">${art({ nome: o.titolo, ingredienti: o.testo, dettagli: o.dettagli, prezzo: o.prezzo, foto: o.foto, tipo: "offerta" })}</span>
          <span class="prod__txt">
            <span class="prod__name">${esc(o.titolo)}</span>
            <span class="prod__sub"><span class="prod__price">${fmt(o.prezzo)}</span><span class="tag ${cls}">${esc(st)}</span>${(o.scelte || []).length ? `<span class="tag">${o.scelte.length} scelte</span>` : ""}</span>
          </span>
        </button>
        <label class="prod__side"><input type="checkbox" class="switch" data-act="on" ${o.attiva !== false ? "checked" : ""} aria-label="Offerta ${esc(o.titolo)} attiva"><span>${o.attiva !== false ? "Attiva" : "Spenta"}</span></label>
      </div>`;
    }).join("") : '<p class="empty-hint">Nessuna offerta. Creane una!</p>';
  }
  $("#promo-list").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="edit"]'); if (!b) return;
    editPromo(+b.closest(".pcard").dataset.i);
  });
  $("#promo-list").addEventListener("change", (e) => {
    if (e.target.dataset.act !== "on") return;
    const o = S.draft.promo[+e.target.closest(".pcard").dataset.i];
    o.attiva = e.target.checked; saveDraft(); renderPromo();
    toast(`Offerta "${o.titolo}" ${o.attiva ? "attivata" : "spenta"}`);
  });
  $("#add-promo").addEventListener("click", () => editPromo(-1));

  /* =========================================================
     SCONTI su prodotti e categorie
     ========================================================= */
  const scontoShort = (x) => x.tipo === "percentuale" ? `-${String(x.valore).replace(".", ",")}%` : x.tipo === "meno" ? `-${fmt(x.valore)}` : `a ${fmt(x.valore)}`;
  const applySconto = (x, price) => {
    const v = Number(x.valore) || 0;
    const r = x.tipo === "percentuale" ? price * (1 - v / 100) : x.tipo === "meno" ? price - v : Math.min(price, v);
    return Math.max(0, Math.round(r * 100) / 100);
  };
  // prodotti a cui si applica uno sconto
  const scontoTargets = (x) => S.draft.categorie.flatMap((c) => c.prodotti
    .filter((p) => (x.categorie || []).includes(c.id) || (x.prodotti || []).includes(p.id))
    .map((p) => ({ p, c })));
  function scontoTargetText(x) {
    const cats = S.draft.categorie.filter((c) => (x.categorie || []).includes(c.id)).map((c) => c.nome);
    const n = (x.prodotti || []).length;
    return [...cats, n ? `${n} prodott${n === 1 ? "o" : "i"}` : ""].filter(Boolean).join(" + ") || "Nessun prodotto";
  }
  function renderSconti() {
    const list = S.draft.sconti;
    $("#sconti-list").innerHTML = list.length ? list.map((x, i) => {
      const [st, cls] = promoStatus(x);
      return `
      <div class="pcard" data-i="${i}">
        <button type="button" class="prod__open" data-act="edit">
          <span class="thumb thumb--deal">${esc(scontoShort(x))}</span>
          <span class="prod__txt">
            <span class="prod__name">${esc(x.nome)}</span>
            <span class="prod__sub"><span>${esc(scontoTargetText(x))}</span><span class="tag ${cls}">${esc(st)}</span></span>
          </span>
        </button>
        <label class="prod__side"><input type="checkbox" class="switch" data-act="on" ${x.attiva !== false ? "checked" : ""} aria-label="Sconto ${esc(x.nome)} attivo"><span>${x.attiva !== false ? "Attivo" : "Spento"}</span></label>
      </div>`;
    }).join("") : '<p class="empty-hint">Nessuno sconto. Creane uno, ad esempio "Lunedì classiche a 5 €".</p>';
  }
  $("#sconti-list").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="edit"]'); if (!b) return;
    editSconto(+b.closest(".pcard").dataset.i);
  });
  $("#sconti-list").addEventListener("change", (e) => {
    if (e.target.dataset.act !== "on") return;
    const x = S.draft.sconti[+e.target.closest(".pcard").dataset.i];
    x.attiva = e.target.checked; saveDraft(); renderSconti();
    toast(`Sconto "${x.nome}" ${x.attiva ? "attivato" : "spento"}`);
  });
  $("#add-sconto").addEventListener("click", () => editSconto(-1));

  function editSconto(i) {
    const isNew = i < 0;
    const x = isNew
      ? { id: uid("sconto"), nome: "", testo: "", tipo: "prezzo", valore: null, categorie: [], prodotti: [], giorni: [], dal: "", al: "", attiva: true }
      : clone(S.draft.sconti[i]);
    const TIPO = [["prezzo", "Prezzo fisso", "Es. tutte a 5 €"], ["percentuale", "Sconto %", "Es. -20%"], ["meno", "Sconto €", "Es. -1 € su ognuna"]];
    const picker = S.draft.categorie.map((c) => {
      const allOn = (x.categorie || []).includes(c.id);
      const sel = c.prodotti.filter((p) => allOn || (x.prodotti || []).includes(p.id)).length;
      return `
      <details data-cat="${esc(c.id)}">
        <summary>${esc(c.nome)}<span class="cnt">${allOn ? "Tutta la categoria" : sel ? sel + " scelti" : ""}</span></summary>
        <label class="pick pick--all"><input type="checkbox" data-allcat="${esc(c.id)}" ${allOn ? "checked" : ""}><span>Tutta la categoria <small>(anche i prodotti aggiunti in futuro)</small></span></label>
        ${c.prodotti.map((p) => `
        <label class="pick"><input type="checkbox" data-prod="${esc(p.id)}" ${allOn || (x.prodotti || []).includes(p.id) ? "checked" : ""} ${allOn ? "disabled" : ""}>
          <span>${esc(p.nome)}</span><small>${priceText(p)}</small></label>`).join("")}
      </details>`;
    }).join("");
    const html = `
      ${panel("", `
        ${fieldHTML("Nome dello sconto *", `<input type="text" name="nome" value="${esc(x.nome)}" placeholder="Es. Lunedì classiche a 5 €" required>`, "Lo vedono i clienti, quindi scrivilo in modo chiaro.")}
        ${fieldHTML("Frase sotto il nome <small>(facoltativa)</small>", `<input type="text" name="testo" value="${esc(x.testo)}" placeholder="Es. Margherita, Marinara, Diavola e tante altre">`)}
        ${switchHTML("attiva", "Sconto attivo", "", x.attiva !== false)}
      `)}
      ${panel("Che sconto?", `
        <div class="seg" role="radiogroup" aria-label="Tipo di sconto">${TIPO.map(([v, l]) => `<label><input type="radio" name="tipo" value="${v}" ${x.tipo === v ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
        ${fieldHTML(`<span id="val-label">Valore</span> *`, `<input type="text" name="valore" inputmode="decimal" value="${moneyInput(x.valore)}">`, '<span id="val-hint"></span>')}
      `)}
      ${panel("Su quali prodotti?", `
        <p class="muted" style="font-size:.86rem">Scegli intere categorie o singoli prodotti.</p>
        <div class="picker">${picker}</div>
      `)}
      ${panel("Quando vale", `
        <div class="field"><span class="field__label">Giorni della settimana <small>(nessuno = tutti i giorni)</small></span>${chipsHTML("giorni", DAYS, x.giorni || [])}</div>
        <div class="grid2">
          ${fieldHTML("Dal <small>(facoltativo)</small>", `<input type="date" name="dal" value="${esc(x.dal)}">`)}
          ${fieldHTML("Al <small>(facoltativo)</small>", `<input type="date" name="al" value="${esc(x.al)}">`)}
        </div>
      `)}
      <div class="summary-box" id="sc-summary" aria-live="polite"></div>
      ${isNew ? "" : `<div class="danger-zone">
        <button type="button" class="btn btn--light" id="dup">Duplica</button>
        <button type="button" class="btn btn--danger-ghost" id="del">Elimina sconto</button>
      </div>`}`;

    const read = (root) => {
      const tipo = ($("input[name=tipo]:checked", root) || {}).value || "prezzo";
      const categorie = $$("[data-allcat]:checked", root).map((i) => i.dataset.allcat);
      const prodotti = $$("[data-prod]:checked:not(:disabled)", root).map((i) => i.dataset.prod);
      return { ...x, tipo, categorie, prodotti, valore: parseMoney($("[name=valore]", root).value), giorni: checked(root, "giorni").map(Number) };
    };
    const refresh = (root) => {
      const y = read(root);
      $("#val-label", root).textContent = y.tipo === "prezzo" ? "Nuovo prezzo (€)" : y.tipo === "percentuale" ? "Percentuale di sconto (%)" : "Euro di sconto (€)";
      $("#val-hint", root).textContent = y.tipo === "prezzo" ? "I prodotti che costano già meno restano al loro prezzo." : y.tipo === "percentuale" ? "Es. 20 = 20% in meno." : "Es. 1 = un euro in meno su ogni prodotto.";
      $("[name=valore]", root).placeholder = y.tipo === "prezzo" ? "Es. 5" : y.tipo === "percentuale" ? "Es. 20" : "Es. 1";
      $$("details[data-cat]", root).forEach((d) => {
        const all = $("[data-allcat]", d).checked;
        $$("[data-prod]", d).forEach((i) => { i.disabled = all; if (all) i.checked = true; });
        const n = $$("[data-prod]:checked", d).length;
        $(".cnt", d).textContent = all ? "Tutta la categoria" : n ? `${n} scelti` : "";
      });
      const t = scontoTargets(y);
      const ok = isPrice(y.valore);
      const ex = ok ? t.slice(0, 4).map(({ p }) => {
        const base = p.varianti && p.varianti.length ? p.varianti[0].prezzo : p.prezzo;
        if (!isPrice(base)) return "";
        const np = applySconto(y, base);
        return `<li>${esc(p.nome)}: ${np < base ? `<s>${fmt(base)}</s> → <b>${fmt(np)}</b>` : `${fmt(base)} (resta uguale: costa già così)`}</li>`;
      }).join("") : "";
      $("#sc-summary", root).innerHTML = !t.length ? "Scegli almeno una categoria o un prodotto."
        : `Si applica a <b>${t.length}</b> prodott${t.length === 1 ? "o" : "i"}${y.giorni.length ? ` ogni <b>${daysText(y.giorni)}</b>` : " tutti i giorni"}.${ex ? `<ul>${ex}${t.length > 4 ? "<li>…</li>" : ""}</ul>` : ""}`;
    };

    openEditor(isNew ? "Nuovo sconto" : x.nome, html, (root) => {
      const y = read(root);
      y.nome = $("[name=nome]", root).value.trim();
      y.testo = $("[name=testo]", root).value.trim();
      y.attiva = $("[name=attiva]", root).checked;
      y.dal = $("[name=dal]", root).value; y.al = $("[name=al]", root).value;
      if (!y.nome) { $("[name=nome]", root).setAttribute("aria-invalid", "true"); $("[name=nome]", root).focus(); toast("Scrivi il nome dello sconto.", true); return false; }
      if (!isPrice(y.valore) || (y.tipo === "percentuale" && y.valore > 100)) { $("[name=valore]", root).setAttribute("aria-invalid", "true"); $("[name=valore]", root).focus(); toast("Scrivi un valore valido.", true); return false; }
      if (!y.categorie.length && !y.prodotti.length) { toast("Scegli almeno una categoria o un prodotto.", true); return false; }
      if (y.dal && y.al && y.al < y.dal) { toast("La data di fine è prima di quella di inizio.", true); return false; }
      if (isNew) S.draft.sconti.push(y); else S.draft.sconti[i] = y;
      saveDraft(); renderSconti(); toast(isNew ? "Sconto creato" : "Modifiche salvate");
    }, (root) => {
      refresh(root);
      root.addEventListener("change", () => refresh(root));
      $("[name=valore]", root).addEventListener("input", (e) => { e.target.removeAttribute("aria-invalid"); refresh(root); });
      if (isNew) setTimeout(() => $("[name=nome]", root).focus(), 50);
      const dup = $("#dup", root), del = $("#del", root);
      if (dup) dup.addEventListener("click", () => {
        const copy = clone(S.draft.sconti[i]); copy.id = uid("sconto"); copy.nome += " (copia)"; copy.attiva = false;
        S.draft.sconti.splice(i + 1, 0, copy); saveDraft(); renderSconti(); ed.close(); toast("Sconto duplicato (spento)");
      });
      if (del) del.addEventListener("click", async () => {
        ed.close();
        if (await ask(`Eliminare "${x.nome}"?`, "Per toglierlo solo per un po', spegni l'interruttore \"Attivo\".")) {
          S.draft.sconti.splice(i, 1); saveDraft(); renderSconti(); toast("Sconto eliminato");
        } else editSconto(i);
      });
    });
  }

  /* =========================================================
     NEGOZIO
     ========================================================= */
  const getPath = (o, path) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, path, v) => { const ks = path.split("."); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] = a[k] || {}), o); t[last] = v; };

  function renderShop() {
    const info = S.draft.info;
    $$("#shop-form [data-k], #gioco-form [data-k]").forEach((el) => {
      const v = getPath(info, el.dataset.k);
      if (el.type === "checkbox") el.checked = "off" in el.dataset ? v === true : v !== false; // data-off: spento se manca
      else if (el.dataset.type === "money") el.value = moneyInput(v);
      else el.value = v ?? el.dataset.def ?? "";
    });
    renderPass();
    $("#hours-on").checked = !!info.orari;
    renderHours();
  }
  const onInfoInput = (e) => {
    const el = e.target; if (!el.dataset.k) return;
    let v;
    if (el.type === "checkbox") v = el.checked;
    else if (el.dataset.type === "money") {
      v = parseMoney(el.value);
      el.setAttribute("aria-invalid", Number.isNaN(v) ? "true" : "false");
      if (Number.isNaN(v)) return;
    } else if (el.dataset.type === "phone") v = el.value.replace(/\D/g, "");
    else v = el.value;
    setPath(S.draft.info, el.dataset.k, v);
    saveDraft();
  };
  ["#shop-form", "#gioco-form"].forEach((f) => {
    $(f).addEventListener("input", onInfoInput);
    $(f).addEventListener("change", (e) => { if (e.target.dataset.k) { e.target.dispatchEvent(new Event("input", { bubbles: true })); } });
  });

  // Orari
  const DEFAULT_HOURS = () => Object.fromEntries(DAYS.map(([d]) => [d, [["18:30", "23:30"]]]));
  $("#hours-on").addEventListener("change", (e) => {
    S.draft.info.orari = e.target.checked ? (S.lastHours || DEFAULT_HOURS()) : null;
    if (!e.target.checked) S.lastHours = getPath(S.base.data, "info.orari") || S.lastHours;
    saveDraft(); renderHours();
  });
  function renderHours() {
    const o = S.draft.info.orari;
    const box = $("#hours-editor");
    if (!o) { box.innerHTML = '<p class="muted">Gli orari non sono mostrati sul sito.</p>'; return; }
    box.innerHTML = DAYS.map(([d]) => {
      const slots = o[d] || [];
      return `
      <div class="day" data-d="${d}">
        <div class="day__head">
          <span class="day__name">${DAY_FULL[d]}</span>
          <label class="switchrow" style="padding:0"><small>${slots.length ? "Aperto" : "Chiuso"}</small><input type="checkbox" class="switch" data-h="open" ${slots.length ? "checked" : ""} aria-label="${DAY_FULL[d]} aperto"></label>
        </div>
        ${slots.length ? `<div class="slots">${slots.map(([a, b], i) => `
          <div class="slot" data-i="${i}">
            <input type="time" value="${a}" data-h="a" aria-label="${DAY_FULL[d]} apertura"><span>–</span>
            <input type="time" value="${b}" data-h="b" aria-label="${DAY_FULL[d]} chiusura">
            ${slots.length > 1 ? `<button type="button" class="iconbtn" data-h="del" aria-label="Togli fascia">×</button>` : ""}
          </div>`).join("")}</div>
          ${slots.length < 2 ? `<button type="button" class="linkbtn" data-h="add">+ Aggiungi fascia (es. pranzo)</button>` : ""}` : ""}
      </div>`;
    }).join("") + `<button type="button" class="btn btn--light btn--sm copyall" data-h="copy">Copia gli orari del lunedì su tutti i giorni aperti</button>`;
  }
  $("#hours-editor").addEventListener("change", (e) => {
    const el = e.target, dayEl = el.closest(".day"); if (!dayEl) return;
    const d = dayEl.dataset.d, o = S.draft.info.orari;
    if (el.dataset.h === "open") { o[d] = el.checked ? [["18:30", "23:30"]] : []; saveDraft(); renderHours(); return; }
    const i = +el.closest(".slot").dataset.i;
    if (el.dataset.h === "a") o[d][i][0] = el.value;
    if (el.dataset.h === "b") o[d][i][1] = el.value;
    saveDraft();
  });
  $("#hours-editor").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-h]"); if (!b) return;
    const o = S.draft.info.orari;
    if (b.dataset.h === "copy") {
      const mon = o[1] && o[1].length ? o[1] : [["18:30", "23:30"]];
      DAYS.forEach(([d]) => { if ((o[d] || []).length) o[d] = clone(mon); });
      saveDraft(); renderHours(); toast("Orari copiati"); return;
    }
    const d = b.closest(".day").dataset.d;
    if (b.dataset.h === "add") o[d].push(["12:00", "15:00"]);
    if (b.dataset.h === "del") o[d].splice(+b.closest(".slot").dataset.i, 1);
    o[d].sort((x, y) => x[0].localeCompare(y[0]));
    saveDraft(); renderHours();
  });

  /* =========================================================
     EDITOR (pannello)
     ========================================================= */
  const ed = $("#editor");
  let onSave = null;
  function openEditor(title, html, save, mount) {
    $("#editor-title").textContent = title;
    $("#editor-body").innerHTML = html;
    onSave = save;
    ed.showModal();
    $("#editor-body").scrollTop = 0;
    if (mount) mount($("#editor-body"));
  }
  $("#editor-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (onSave && onSave($("#editor-body")) !== false) ed.close();
  });
  ed.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) ed.close(); });

  // blocchi riutilizzabili
  const fieldHTML = (label, inner, hint) => `<label class="field"><span class="field__label">${label}</span>${inner}${hint ? `<span class="field__hint">${hint}</span>` : ""}</label>`;
  const switchHTML = (name, label, sub, on) => `<label class="switchrow"><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</span><input type="checkbox" class="switch" name="${name}" ${on ? "checked" : ""}></label>`;
  const chipsHTML = (name, items, sel) => `<div class="chips">${items.map(([v, l, i]) => `<label class="chip"><input type="checkbox" name="${name}" value="${esc(v)}" ${sel.map(String).includes(String(v)) ? "checked" : ""}><span>${i ? ic(i) : ""}${esc(l)}</span></label>`).join("")}</div>`;
  const panel = (title, inner) => `<div class="panel">${title ? `<div class="panel__head"><h2>${title}</h2></div>` : ""}${inner}</div>`;
  const rowsHTML = (list, phName, phPrice) => `
    <div class="variants" data-ph-name="${esc(phName)}" data-ph-price="${esc(phPrice)}">${list.map((v) => rowHTML(v, phName, phPrice)).join("")}</div>
    <button type="button" class="add-link" data-add-row>+ Aggiungi</button>`;
  const rowHTML = (v, phName, phPrice) => `
    <div class="variant">
      <input type="text" data-v="nome" value="${esc(v.nome || "")}" placeholder="${esc(phName)}" aria-label="Nome">
      <input type="text" inputmode="decimal" data-v="prezzo" value="${moneyInput(v.prezzo)}" placeholder="${esc(phPrice)}" aria-label="Prezzo in euro">
      <button type="button" class="iconbtn" data-del-row aria-label="Togli">×</button>
    </div>`;
  const readRows = (root) => $$(".variant", root).map((r) => ({ nome: $('[data-v="nome"]', r).value.trim(), prezzo: parseMoney($('[data-v="prezzo"]', r).value) })).filter((v) => v.nome || v.prezzo != null);
  const checked = (root, name) => $$(`input[name="${name}"]:checked`, root).map((i) => i.value);
  function bindRows(root) {
    root.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add-row]");
      if (add) {
        const list = add.previousElementSibling;
        list.insertAdjacentHTML("beforeend", rowHTML({}, list.dataset.phName, list.dataset.phPrice));
        $$('.variant [data-v="nome"]', list).pop().focus();
      }
      const del = e.target.closest("[data-del-row]");
      if (del) del.closest(".variant").remove();
    });
  }

  // Foto: ridimensiona e ritaglia 4:3 sul dispositivo, poi la tiene nella bozza
  function photoHTML(foto, preview) {
    return `
    <div class="photo">
      <div class="photo__box" id="ph-box">${foto ? `<img src="${esc(foto)}" alt="">` : preview}${foto ? "" : '<span class="photo__badge">Disegno automatico</span>'}</div>
      <div class="photo__btns">
        <label class="btn btn--light">${foto ? "Cambia foto" : "Aggiungi foto"}<input type="file" accept="image/*" id="ph-input" hidden></label>
        ${foto ? '<button type="button" class="btn btn--ghost" id="ph-del">Usa il disegno</button>' : ""}
      </div>
    </div>`;
  }
  function bindPhoto(root, getPreview, holder) {
    const refresh = () => {
      const wrap = $(".photo", root);
      wrap.outerHTML = photoHTML(holder.foto, getPreview());
      wire();
    };
    const wire = () => {
      $("#ph-input", root).addEventListener("change", async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { holder.foto = await processImage(f); refresh(); }
        catch { toast("Questa immagine non si può usare. Prova con una foto JPG o PNG.", true); }
      });
      const del = $("#ph-del", root);
      if (del) del.addEventListener("click", () => { holder.foto = ""; refresh(); });
    };
    wire();
  }
  function processImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const W = 960, H = 720, r = W / H;
        let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
        if (sw / sh > r) { sx = (sw - sh * r) / 2; sw = sh * r; } else { sy = (sh - sw / r) / 2; sh = sw / r; }
        const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        const ctx = cv.getContext("2d"); ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
        URL.revokeObjectURL(url);
        let out = cv.toDataURL("image/webp", 0.8);
        if (!out.startsWith("data:image/webp")) out = cv.toDataURL("image/jpeg", 0.82);
        res(out);
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("img")); };
      img.src = url;
    });
  }

  /* ---------- Prodotto ---------- */
  function editProduct(ci, pi) {
    const cat = S.draft.categorie[ci];
    const isNew = pi < 0;
    const p = isNew
      ? { id: uid(cat.id), nome: "", ingredienti: "", prezzo: null, varianti: [], tag: [], allergeni: [], foto: "", attivo: true, disponibile: true, giorni: [], dettagli: "", richiesta: "" }
      : clone(cat.prodotti[pi]);
    const holder = { foto: p.foto || "" };
    const multi = p.varianti && p.varianti.length > 0;
    const preview = () => art({ ...p, nome: $("[name=nome]", ed)?.value || p.nome, ingredienti: $("[name=ingredienti]", ed)?.value || p.ingredienti, tipo: S.draft.categorie[+($("[name=cat]", ed)?.value ?? ci)].tipo });

    const html = `
      ${photoHTML(holder.foto, art({ ...p, tipo: cat.tipo }))}
      ${panel("", `
        ${fieldHTML("Nome *", `<input type="text" name="nome" value="${esc(p.nome)}" placeholder="Es. Margherita" required>`)}
        ${fieldHTML("Ingredienti o descrizione", `<textarea name="ingredienti" rows="3" placeholder="Es. Pomodoro San Marzano, Fior di latte, Basilico">${esc(p.ingredienti)}</textarea>`)}
        ${fieldHTML("Categoria", `<select name="cat">${S.draft.categorie.map((c, i) => `<option value="${i}" ${i === ci ? "selected" : ""}>${esc(c.nome)}</option>`).join("")}</select>`)}
      `)}
      ${panel("Prezzo", `
        ${switchHTML("multi", "Più formati o gusti", "Es. 33 cl / 66 cl, 5 / 10 pezzi, piccola / grande", multi)}
        <div id="single" ${multi ? "hidden" : ""}>${fieldHTML("Prezzo (€) *", `<input type="text" name="prezzo" inputmode="decimal" value="${moneyInput(p.prezzo)}" placeholder="Es. 6,50">`)}</div>
        <div id="multi" ${multi ? "" : "hidden"}>${rowsHTML(multi ? p.varianti : [{}, {}], "Es. Grande", "€")}</div>
        ${cat.opzioni && cat.opzioni.length ? `<p class="muted" style="font-size:.86rem">Extra della categoria: ${cat.opzioni.map((o) => `${esc(o.nome)} +${fmt(o.prezzo)}`).join(", ")}</p>` : ""}
      `)}
      ${panel("Sul sito", `
        ${switchHTML("attivo", "Visibile sul sito", "Spegnilo per nasconderlo senza cancellarlo.", p.attivo !== false)}
        ${switchHTML("disponibile", "Disponibile", "Se è finito, spegnilo: resta visibile ma non si può ordinare.", p.disponibile !== false)}
        ${switchHTML("evidenza", `${ic("star")} In evidenza`, "Compare in cima al sito (massimo 3 pizze) e con il badge nel menù.", p.evidenza === true)}
        <div class="field"><span class="field__label">Etichette</span>${chipsHTML("tag", TAGS, p.tag || [])}</div>
        <div class="field"><span class="field__label">Ordinabile solo in questi giorni <small>(nessuno = tutti i giorni)</small></span>${chipsHTML("giorni", DAYS, p.giorni || [])}</div>
      `)}
      ${panel("Allergeni", `<p class="muted" style="font-size:.86rem">Obbligatori per legge: seleziona quelli presenti.</p>${chipsHTML("allergeni", ALLERGENI.map((a) => [a, a]), p.allergeni || [])}`)}
      ${panel("Altre informazioni", `
        ${fieldHTML("Chiedi al cliente di scrivere qualcosa <small>(facoltativo)</small>", `<input type="text" name="richiesta" value="${esc(p.richiesta)}" placeholder="Es. Scrivi gli ingredienti che vuoi">`, "Se compilato, il cliente deve scriverlo prima di aggiungere il prodotto.")}
        ${fieldHTML("Testo in evidenza nella scheda <small>(facoltativo)</small>", `<textarea name="dettagli" rows="2">${esc(p.dettagli)}</textarea>`)}
      `)}
      ${isNew ? "" : `<div class="danger-zone">
        <button type="button" class="btn btn--light" id="dup">Duplica</button>
        <button type="button" class="btn btn--danger-ghost" id="del">Elimina prodotto</button>
      </div>`}`;

    openEditor(isNew ? "Nuovo prodotto" : p.nome, html, (root) => {
      const nome = $("[name=nome]", root).value.trim();
      if (!nome) { $("[name=nome]", root).setAttribute("aria-invalid", "true"); $("[name=nome]", root).focus(); toast("Scrivi il nome del prodotto.", true); return false; }
      const isMulti = $("[name=multi]", root).checked;
      let prezzo = null, varianti = [];
      if (isMulti) {
        varianti = readRows(root);
        if (!varianti.length || varianti.some((v) => !v.nome || !isPrice(v.prezzo))) { toast("Ogni formato deve avere nome e prezzo.", true); return false; }
      } else {
        prezzo = parseMoney($("[name=prezzo]", root).value);
        if (!isPrice(prezzo)) { $("[name=prezzo]", root).setAttribute("aria-invalid", "true"); $("[name=prezzo]", root).focus(); toast("Scrivi un prezzo valido, es. 6,50", true); return false; }
      }
      Object.assign(p, {
        nome, ingredienti: $("[name=ingredienti]", root).value.trim(), prezzo, varianti,
        attivo: $("[name=attivo]", root).checked, disponibile: $("[name=disponibile]", root).checked,
        tag: checked(root, "tag"), giorni: checked(root, "giorni").map(Number), allergeni: checked(root, "allergeni"),
        richiesta: $("[name=richiesta]", root).value.trim(), dettagli: $("[name=dettagli]", root).value.trim(),
        foto: holder.foto, evidenza: $("[name=evidenza]", root).checked
      });
      const others = S.draft.categorie.flatMap((c) => c.prodotti).filter((x) => x.evidenza && x.id !== p.id).length;
      if (p.evidenza && others >= 3) { toast("Ci sono già 3 pizze in evidenza: togline una prima.", true); return false; }
      const newCi = +$("[name=cat]", root).value;
      if (isNew) S.draft.categorie[newCi].prodotti.push(p);
      else if (newCi !== ci) { cat.prodotti.splice(pi, 1); S.draft.categorie[newCi].prodotti.push(p); }
      else cat.prodotti[pi] = p;
      S.open.add(S.draft.categorie[newCi].id);
      saveDraft(); renderMenu();
      toast(isNew ? `"${nome}" aggiunto` : "Modifiche salvate");
    }, (root) => {
      bindRows(root);
      bindPhoto(root, preview, holder);
      $("[name=multi]", root).addEventListener("change", (e) => { $("#single", root).hidden = e.target.checked; $("#multi", root).hidden = !e.target.checked; });
      $("[name=nome]", root).addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));
      $("[name=prezzo]", root).addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));
      if (isNew) setTimeout(() => $("[name=nome]", root).focus(), 50);
      const dup = $("#dup", root), del = $("#del", root);
      if (dup) dup.addEventListener("click", () => {
        const copy = clone(cat.prodotti[pi]); copy.id = uid(cat.id); copy.nome += " (copia)";
        cat.prodotti.splice(pi + 1, 0, copy); saveDraft(); renderMenu(); ed.close();
        toast("Prodotto duplicato"); editProduct(ci, pi + 1);
      });
      if (del) del.addEventListener("click", async () => {
        ed.close();
        if (await ask(`Eliminare "${p.nome}"?`, "Se vuoi solo toglierlo per un po', usa \"Visibile sul sito\" invece di eliminarlo.")) {
          cat.prodotti.splice(pi, 1);
          S.draft.sconti.forEach((x) => { x.prodotti = (x.prodotti || []).filter((id) => id !== p.id); });
          saveDraft(); renderMenu(); renderSconti(); toast("Prodotto eliminato");
        } else editProduct(ci, pi);
      });
    });
  }

  /* ---------- Categoria ---------- */
  function editCategory(ci) {
    const isNew = ci < 0;
    const c = isNew ? { id: uid("cat"), nome: "", tipo: "pizza", nota: "", attiva: true, opzioni: [], prodotti: [] } : S.draft.categorie[ci];
    const n = S.draft.categorie.length;
    const html = `
      ${panel("", `
        ${fieldHTML("Nome categoria *", `<input type="text" name="nome" value="${esc(c.nome)}" placeholder="Es. Pizze bianche" required>`)}
        ${fieldHTML("Nota sotto il titolo <small>(facoltativa)</small>", `<input type="text" name="nota" value="${esc(c.nota)}" placeholder="Es. Tutte le pizze anche con impasto integrale">`)}
        ${fieldHTML("Disegno per i prodotti senza foto", `<select name="tipo">${TIPI.map(([v, l]) => `<option value="${v}" ${c.tipo === v ? "selected" : ""}>${l}</option>`).join("")}</select>`)}
        ${switchHTML("attiva", "Categoria visibile sul sito", "", c.attiva !== false)}
      `)}
      ${panel("Extra a pagamento", `<p class="muted" style="font-size:.86rem">Il cliente può aggiungerli a ogni prodotto di questa categoria. Es. "Nel ruoto" +2 €, "Impasto integrale" +1 €.</p>${rowsHTML(c.opzioni || [], "Es. Nel ruoto", "€")}`)}
      ${isNew ? "" : panel("Posizione nel menù", `<div class="btnrow" style="margin:0">
        <button type="button" class="btn btn--light" id="cat-up" ${ci === 0 ? "disabled" : ""}>↑ Sposta su</button>
        <button type="button" class="btn btn--light" id="cat-down" ${ci === n - 1 ? "disabled" : ""}>↓ Sposta giù</button></div>`)}
      ${isNew ? "" : `<div class="danger-zone"><button type="button" class="btn btn--danger-ghost" id="cat-del">Elimina categoria</button></div>`}`;
    const commit = (root) => {
      const nome = $("[name=nome]", root).value.trim();
      if (!nome) { $("[name=nome]", root).setAttribute("aria-invalid", "true"); toast("Scrivi il nome della categoria.", true); return false; }
      const opzioni = readRows(root);
      if (opzioni.some((o) => !o.nome || !isPrice(o.prezzo))) { toast("Ogni extra deve avere nome e prezzo.", true); return false; }
      Object.assign(c, { nome, nota: $("[name=nota]", root).value.trim(), tipo: $("[name=tipo]", root).value, attiva: $("[name=attiva]", root).checked, opzioni });
      if (isNew) { S.draft.categorie.push(c); S.open.add(c.id); }
      saveDraft(); renderMenu();
      return true;
    };
    openEditor(isNew ? "Nuova categoria" : c.nome, html, (root) => {
      if (commit(root) === false) return false;
      toast(isNew ? "Categoria creata" : "Modifiche salvate");
    }, (root) => {
      bindRows(root);
      if (isNew) setTimeout(() => $("[name=nome]", root).focus(), 50);
      const move = (d) => {
        if (commit(root) === false) return;
        const cats = S.draft.categorie; const j = ci + d;
        [cats[ci], cats[j]] = [cats[j], cats[ci]];
        saveDraft(); renderMenu(); ed.close(); toast("Categoria spostata");
      };
      const up = $("#cat-up", root), down = $("#cat-down", root), del = $("#cat-del", root);
      if (up) up.addEventListener("click", () => move(-1));
      if (down) down.addEventListener("click", () => move(1));
      if (del) del.addEventListener("click", async () => {
        ed.close();
        const cnt = c.prodotti.length;
        if (await ask(`Eliminare "${c.nome}"?`, cnt ? `Verranno eliminati anche i suoi ${cnt} prodotti. Per nasconderla e basta, spegni "Categoria visibile sul sito".` : "La categoria è vuota.")) {
          const gone = new Set(c.prodotti.map((p) => p.id));
          S.draft.categorie.splice(ci, 1);
          S.draft.sconti.forEach((x) => { x.categorie = (x.categorie || []).filter((id) => id !== c.id); x.prodotti = (x.prodotti || []).filter((id) => !gone.has(id)); });
          saveDraft(); renderMenu(); renderSconti(); toast("Categoria eliminata");
        } else editCategory(ci);
      });
    });
  }

  /* ---------- Offerta ---------- */
  // ---- Scelte delle offerte (es. 1 pizza + 1 frittura + 1 bibita) ----
  const allProds = () => S.draft.categorie.flatMap((c) => c.prodotti.map((p) => ({ p, c })));
  const prodById = (id) => allProds().find((x) => x.p.id === id);
  function renderSteps(root, steps) {
    $("#steps", root).innerHTML = steps.length ? steps.map((s, k) => {
      const items = s.prodotti.map(prodById).filter(Boolean);
      const shown = items.slice(0, items.length > 4 ? 3 : 4);
      return `<div class="stepc${items.length ? "" : " is-empty"}" data-k="${k}">
        <div class="stepc__head">
          <span class="stepc__n">${k + 1}</span>
          <input type="text" class="stepc__title" data-k-title value="${esc(s.titolo)}" placeholder="Nome della scelta (es. La bibita)" aria-label="Nome della scelta ${k + 1}">
          <div class="stepc__tools">
            ${k > 0 ? `<button type="button" class="iconbtn iconbtn--sm" data-k-up aria-label="Sposta su">↑</button>` : ""}
            <button type="button" class="iconbtn iconbtn--sm" data-k-del aria-label="Elimina scelta ${k + 1}">${ic("trash")}</button>
          </div>
        </div>
        <button type="button" class="stepc__pick" data-k-pick>
          ${items.length ? `<span class="stepc__thumbs">${shown.map(({ p, c }) => `<span class="mini" title="${esc(p.nome)}">${art({ ...p, tipo: c.tipo })}</span>`).join("")}${items.length > shown.length ? `<span class="mini mini--more">+${items.length - shown.length}</span>` : ""}</span>
            <span class="stepc__txt"><b>${items.length} ${items.length === 1 ? "prodotto" : "prodotti"}</b><small>${esc(items.slice(0, 3).map((x) => x.p.nome).join(", "))}${items.length > 3 ? "…" : ""}</small></span>`
          : `<span class="stepc__txt"><b>Scegli i prodotti</b><small>Nessun prodotto ancora</small></span>`}
          <span class="stepc__go">${ic("chev")}</span>
        </button>
      </div>`;
    }).join("") : `<p class="stepc-empty">Nessuna scelta: il cliente aggiunge l'offerta così com'è.</p>`;
  }
  function bindSteps(root, steps) {
    renderSteps(root, steps);
    root.addEventListener("input", (e) => {
      if (e.target.matches("[data-k-title]")) steps[+e.target.closest(".stepc").dataset.k].titolo = e.target.value;
    });
    root.addEventListener("click", (e) => {
      const add = e.target.closest("[data-step-add]");
      if (add) {
        steps.push({ titolo: add.dataset.stepAdd, prodotti: [] });
        renderSteps(root, steps);
        const k = steps.length - 1;
        if (add.dataset.stepAdd) openPicker(steps, k, add.dataset.guess, () => renderSteps(root, steps));
        else $(`.stepc[data-k="${k}"] [data-k-title]`, root).focus();
        return;
      }
      const card = e.target.closest(".stepc"); if (!card) return;
      const k = +card.dataset.k;
      if (e.target.closest("[data-k-pick]")) openPicker(steps, k, null, () => renderSteps(root, steps));
      if (e.target.closest("[data-k-del]")) { steps.splice(k, 1); renderSteps(root, steps); }
      if (e.target.closest("[data-k-up]")) { [steps[k - 1], steps[k]] = [steps[k], steps[k - 1]]; renderSteps(root, steps); }
    });
  }

  // Finestra per scegliere i prodotti di una voce
  const pk = $("#picker");
  let PK = null; // { steps, k, sel:Set, cat, q, done }
  function openPicker(steps, k, guess, done) {
    const first = steps[k].prodotti.map(prodById).find(Boolean);
    PK = { steps, k, sel: new Set(steps[k].prodotti), cat: guess || (first ? first.c.id : "all"), q: "", done };
    $("#pk-title").textContent = steps[k].titolo || `Scelta ${k + 1}`;
    $("#pk-q").value = "";
    renderPicker();
    pk.showModal();
    $("#pk-list").scrollTop = 0;
    const on = $(".pkcat.is-on"); if (on) on.scrollIntoView({ block: "nearest", inline: "center" });
  }
  const visible = () => {
    const q = PK.q.trim().toLowerCase();
    return allProds().filter(({ p, c }) => (PK.cat === "all" || c.id === PK.cat) && (!q || p.nome.toLowerCase().includes(q)));
  };
  function renderPicker() {
    const count = (cid) => S.draft.categorie.find((c) => c.id === cid).prodotti.filter((p) => PK.sel.has(p.id)).length;
    $("#pk-cats").innerHTML = [`<button type="button" role="tab" class="pkcat${PK.cat === "all" ? " is-on" : ""}" data-pk-cat="all" aria-selected="${PK.cat === "all"}">Tutti</button>`]
      .concat(S.draft.categorie.map((c) => { const n = count(c.id); return `<button type="button" role="tab" class="pkcat${PK.cat === c.id ? " is-on" : ""}" data-pk-cat="${esc(c.id)}" aria-selected="${PK.cat === c.id}">${esc(c.nome)}${n ? `<span class="pkcat__n">${n}</span>` : ""}</button>`; })).join("");
    const list = visible();
    let last = null;
    $("#pk-list").innerHTML = list.length ? list.map(({ p, c }) => {
      const head = PK.cat === "all" && c.id !== last ? `<h3 class="pk__group">${esc(c.nome)}</h3>` : "";
      last = c.id;
      const on = PK.sel.has(p.id);
      return `${head}<label class="pkrow${on ? " is-on" : ""}${p.disponibile === false ? " is-off" : ""}">
        <input type="checkbox" data-pk-id="${esc(p.id)}" ${on ? "checked" : ""}>
        <span class="pkrow__art">${art({ ...p, tipo: c.tipo })}</span>
        <span class="pkrow__txt"><b>${esc(p.nome)}</b><small>${p.disponibile === false ? "Esaurito · " : ""}${priceText(p)}</small></span>
        <span class="pkrow__check" aria-hidden="true">${ic("checkMini")}</span>
      </label>`;
    }).join("") : `<p class="stepc-empty">Nessun prodotto trovato.</p>`;
    const n = PK.sel.size;
    $("#pk-count").textContent = n ? `${n} ${n === 1 ? "selezionato" : "selezionati"}` : "Nessuno selezionato";
    const allOn = list.length && list.every(({ p }) => PK.sel.has(p.id));
    $("#pk-all").textContent = allOn ? "Togli tutti" : (PK.cat === "all" && !PK.q ? "Seleziona tutti" : "Seleziona questi");
    $("#pk-all").disabled = !list.length;
  }
  $("#pk-cats").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pk-cat]"); if (!b) return;
    PK.cat = b.dataset.pkCat; renderPicker(); $("#pk-list").scrollTop = 0;
    b.scrollIntoView({ block: "nearest", inline: "center" });
  });
  $("#pk-q").addEventListener("input", (e) => { PK.q = e.target.value; renderPicker(); });
  $("#pk-list").addEventListener("change", (e) => {
    const id = e.target.dataset.pkId; if (!id) return;
    e.target.checked ? PK.sel.add(id) : PK.sel.delete(id);
    const top = $("#pk-list").scrollTop; renderPicker(); $("#pk-list").scrollTop = top;
  });
  $("#pk-all").addEventListener("click", () => {
    const list = visible(); const allOn = list.every(({ p }) => PK.sel.has(p.id));
    list.forEach(({ p }) => (allOn ? PK.sel.delete(p.id) : PK.sel.add(p.id)));
    renderPicker();
  });
  pk.addEventListener("click", (e) => {
    if (e.target.closest("[data-pk-cancel]")) pk.close();
    if (e.target.closest("[data-pk-done]")) {
      const order = allProds().map((x) => x.p.id);
      PK.steps[PK.k].prodotti = order.filter((id) => PK.sel.has(id)); // nell'ordine del menù
      pk.close(); PK.done();
    }
  });

  function editPromo(i) {
    const isNew = i < 0;
    const o = isNew ? { id: uid("promo"), titolo: "", testo: "", prezzo: null, giorni: [], dal: "", al: "", attiva: true, dettagli: "", richiesta: "", foto: "" } : clone(S.draft.promo[i]);
    const holder = { foto: o.foto || "" };
    const steps = clone(o.scelte || []); // voci di scelta in modifica
    const html = `
      ${photoHTML(holder.foto, art({ nome: o.titolo, ingredienti: o.testo, dettagli: o.dettagli, prezzo: o.prezzo, tipo: "offerta" }))}
      ${panel("", `
        ${fieldHTML("Nome offerta *", `<input type="text" name="titolo" value="${esc(o.titolo)}" placeholder="Es. Menù famiglia" required>`)}
        ${fieldHTML("Cosa comprende", `<textarea name="testo" rows="2" placeholder="Es. 2 pizze classiche + patatine + bibita 1,5 L">${esc(o.testo)}</textarea>`)}
        ${fieldHTML("Prezzo (€) *", `<input type="text" name="prezzo" inputmode="decimal" value="${moneyInput(o.prezzo)}" placeholder="Es. 19,90">`)}
        ${switchHTML("attiva", "Offerta attiva", "", o.attiva !== false)}
      `)}
      ${panel("Quando vale", `
        <div class="field"><span class="field__label">Giorni della settimana <small>(nessuno = tutti i giorni)</small></span>${chipsHTML("giorni", DAYS, o.giorni || [])}</div>
        <div class="grid2">
          ${fieldHTML("Dal <small>(facoltativo)</small>", `<input type="date" name="dal" value="${esc(o.dal)}">`)}
          ${fieldHTML("Al <small>(facoltativo)</small>", `<input type="date" name="al" value="${esc(o.al)}">`)}
        </div>
        <p class="field__hint">Fuori da questo periodo l'offerta sparisce dal sito da sola.</p>
      `)}
      ${panel("Cosa sceglie il cliente", `
        <p class="muted" style="font-size:.88rem">Il cliente sceglie un prodotto per ogni voce, solo tra quelli che indichi tu.</p>
        <div id="steps" class="stepc-list"></div>
        <div class="quickadd">
          <span class="quickadd__label">Aggiungi una scelta</span>
          <div class="quickadd__row">
            <button type="button" class="qchip" data-step-add="La pizza" data-guess="pizze">${ic("pizza")}Pizza</button>
            <button type="button" class="qchip" data-step-add="La frittura" data-guess="fritture">${ic("fries")}Frittura</button>
            <button type="button" class="qchip" data-step-add="La bibita" data-guess="bibite">${ic("cup")}Bibita</button>
            <button type="button" class="qchip qchip--ghost" data-step-add="">${ic("plus")}Altro</button>
          </div>
        </div>
      `)}
      ${panel("Altre informazioni", `
        ${fieldHTML("Chiedi al cliente di scrivere <small>(facoltativo, se non usi le scelte)</small>", `<input type="text" name="richiesta" value="${esc(o.richiesta)}" placeholder="Es. Scrivi le pizze e la bibita">`)}
        ${fieldHTML("Dettagli in evidenza <small>(facoltativo)</small>", `<textarea name="dettagli" rows="3" placeholder="Es. Pizze a scelta tra: Margherita, Marinara, Diavola…">${esc(o.dettagli)}</textarea>`)}
      `)}
      ${isNew ? "" : `<div class="danger-zone">
        <button type="button" class="btn btn--light" id="dup">Duplica</button>
        <button type="button" class="btn btn--danger-ghost" id="del">Elimina offerta</button>
      </div>`}`;
    openEditor(isNew ? "Nuova offerta" : o.titolo, html, (root) => {
      const titolo = $("[name=titolo]", root).value.trim();
      const prezzo = parseMoney($("[name=prezzo]", root).value);
      if (!titolo) { $("[name=titolo]", root).setAttribute("aria-invalid", "true"); toast("Scrivi il nome dell'offerta.", true); return false; }
      if (!isPrice(prezzo)) { $("[name=prezzo]", root).setAttribute("aria-invalid", "true"); toast("Scrivi un prezzo valido.", true); return false; }
      const dal = $("[name=dal]", root).value, al = $("[name=al]", root).value;
      if (dal && al && al < dal) { toast("La data di fine è prima di quella di inizio.", true); return false; }
      const scelte = steps.map((s) => ({ titolo: s.titolo.trim(), prodotti: s.prodotti.slice() })).filter((s) => s.titolo || s.prodotti.length);
      const bad = scelte.findIndex((s) => !s.titolo || !s.prodotti.length);
      if (bad >= 0) { toast(scelte[bad].titolo ? `"${scelte[bad].titolo}": spunta almeno un prodotto.` : "Dai un nome a ogni scelta.", true); return false; }
      Object.assign(o, {
        titolo, prezzo, dal, al, testo: $("[name=testo]", root).value.trim(), attiva: $("[name=attiva]", root).checked,
        giorni: checked(root, "giorni").map(Number), richiesta: $("[name=richiesta]", root).value.trim(),
        dettagli: $("[name=dettagli]", root).value.trim(), foto: holder.foto, scelte
      });
      if (isNew) S.draft.promo.push(o); else S.draft.promo[i] = o;
      saveDraft(); renderPromo(); toast(isNew ? "Offerta creata" : "Modifiche salvate");
    }, (root) => {
      bindPhoto(root, () => art({ nome: $("[name=titolo]", root).value, ingredienti: $("[name=testo]", root).value, prezzo: parseMoney($("[name=prezzo]", root).value), tipo: "offerta" }), holder);
      bindSteps(root, steps);
      if (isNew) setTimeout(() => $("[name=titolo]", root).focus(), 50);
      const dup = $("#dup", root), del = $("#del", root);
      if (dup) dup.addEventListener("click", () => {
        const copy = clone(S.draft.promo[i]); copy.id = uid("promo"); copy.titolo += " (copia)"; copy.attiva = false;
        S.draft.promo.splice(i + 1, 0, copy); saveDraft(); renderPromo(); ed.close(); toast("Offerta duplicata (spenta)");
      });
      if (del) del.addEventListener("click", async () => {
        ed.close();
        if (await ask(`Eliminare "${o.titolo}"?`, "Per toglierla solo per un po', spegni l'interruttore \"Attiva\".")) {
          S.draft.promo.splice(i, 1); saveDraft(); renderPromo(); toast("Offerta eliminata");
        } else editPromo(i);
      });
    });
  }

  /* =========================================================
     PUBBLICAZIONE
     ========================================================= */
  let publishing = false;
  async function publish() {
    if (S.demo) return toast("In modalità prova non puoi pubblicare.", true);
    if (publishing || !isDirty()) return;
    publishing = true;
    const btns = [$("#publish"), $("#publish-2"), $("#publish-3")];
    btns.forEach((b) => { b.disabled = true; b.textContent = "Pubblico…"; });
    try {
      const data = clone(S.draft);
      // 1) carica le foto nuove
      const items = [...data.categorie.flatMap((c) => c.prodotti), ...data.promo].filter((x) => x.foto && x.foto.startsWith("data:"));
      for (const [n, x] of items.entries()) {
        btns.forEach((b) => (b.textContent = `Foto ${n + 1}/${items.length}…`));
        const ext = x.foto.startsWith("data:image/webp") ? "webp" : "jpg";
        const path = `${UPLOAD_DIR}/${x.id}-${Date.now().toString(36)}.${ext}`;
        await putFile(path, x.foto.split(",")[1], `Foto: ${x.nome || x.titolo}`);
        x.foto = path;
      }
      // 2) salva il menù
      btns.forEach((b) => (b.textContent = "Pubblico…"));
      data.aggiornato = new Date().toISOString();
      let sha = S.base.sha;
      const send = (s) => putFile(DATA_PATH, b64encode(JSON.stringify(data, null, 1)), "Aggiornamento menù dal pannello admin", s);
      let res;
      try { res = await send(sha); }
      catch (e) {
        if (e.status !== 409 && e.status !== 422) throw e;
        const remote = await getRemote();
        if (!(await ask("Il menù online è cambiato", "Qualcuno ha pubblicato da un altro dispositivo. Vuoi sostituirlo con la tua versione?", "Sostituisci", false))) throw Object.assign(new Error("annullato"), { quiet: true });
        res = await send(remote && remote.sha);
      }
      S.base = { data: clone(data), sha: res.content.sha };
      S.draft = clone(data);
      saveDraft(); renderAll();
      toast("Pubblicato! Il sito si aggiorna entro 1-2 minuti.");
    } catch (e) {
      console.error(e);
      if (!e.quiet) toast(e.status === 401 ? "Codice di accesso scaduto: esci ed entra di nuovo." : "Pubblicazione non riuscita. Le modifiche restano salvate qui: riprova.", true);
    } finally {
      publishing = false;
      btns.forEach((b) => (b.textContent = { publish: "Pubblica", "publish-2": "Pubblica modifiche", "publish-3": "Pubblica ora" }[b.id]));
      updateStatus();
    }
  }
  $("#publish").addEventListener("click", publish);
  $("#publish-3").addEventListener("click", publish);
  $("#publish-2").addEventListener("click", publish);
  $("#discard").addEventListener("click", async () => {
    if (!(await ask("Annullare le modifiche?", "Torni all'ultima versione pubblicata. Le modifiche non pubblicate andranno perse.", "Annulla modifiche", true, "No"))) return;
    S.draft = clone(S.base.data); saveDraft(); renderAll(); toast("Modifiche annullate");
  });

  /* ---------- Copia di sicurezza ---------- */
  $("#export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(S.draft, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `menu-pallone-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("#import").addEventListener("change", async (e) => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || !Array.isArray(d.categorie)) throw new Error("formato");
      if (!(await ask("Ripristinare questa copia?", "Sostituisce il menù in modifica. Dopo potrai controllare e pubblicare.", "Ripristina", false))) return;
      normalize(d); S.draft = d; saveDraft(); renderAll(); toast("Copia ripristinata: controlla e pubblica");
    } catch { toast("Questo file non è una copia valida del menù.", true); }
  });

  /* ---------- QR code ---------- */
  const siteUrl = () => store.get(K.site, "") || (S.gh ? `https://${S.gh.owner.toLowerCase()}.github.io/${S.gh.repo}/` : location.href.replace(/admin\.html.*$/, ""));
  function renderQR() {
    const input = $("#site-url");
    if (!input.value) input.value = siteUrl();
    const make = (box, text) => {
      box.innerHTML = "";
      if (!window.QRCode) { box.textContent = "QR non disponibile senza connessione."; return; }
      new window.QRCode(box, { text, width: 400, height: 400, colorDark: "#0b4d2c", colorLight: "#ffffff", correctLevel: window.QRCode.CorrectLevel.M });
    };
    const base = input.value.trim();
    make($("#qr"), base);
    make($("#qr-table"), base.replace(/[?#].*$/, "") + "?tavolo");
  }
  // QR solo del gioco (scheda Gioco)
  const giocoUrl = () => siteUrl().replace(/[?#].*$/, "").replace(/\/?$/, "/") + "gioca/"; // pagina d'invito con l'anteprima, porta al gioco
  function renderQRGioco() {
    const box = $("#qr-gioco"); box.innerHTML = "";
    if (!window.QRCode) { box.textContent = "QR non disponibile senza connessione."; return; }
    new window.QRCode(box, { text: giocoUrl(), width: 400, height: 400, colorDark: "#0b4d2c", colorLight: "#ffffff", correctLevel: window.QRCode.CorrectLevel.M });
  }
  $("#qr-gioco-download").addEventListener("click", () => {
    const cv = $("#qr-gioco canvas"); if (!cv) return;
    const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "qr-gioco-laura-pedala.png"; a.click();
  });
  $("#site-url").addEventListener("change", (e) => { store.set(K.site, e.target.value.trim()); renderQR(); });
  $("#qr-table-download").addEventListener("click", () => {
    const cv = $("#qr-table canvas"); if (!cv) return;
    const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "qr-tavoli-pizzeria-pallone.png"; a.click();
  });
  $("#qr-download").addEventListener("click", () => {
    const cv = $("#qr canvas"); if (!cv) return;
    const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "qr-menu-pizzeria-pallone.png"; a.click();
  });

  /* ---------- Classifica del gioco: Togli / Rimetti ----------
     Il codice di gestione è diverso dal codice GitHub, resta solo su questo telefono
     e va solo allo script della classifica, che lo controlla. Il codice GitHub non
     viene mai mandato allo script. */
  const K_CLAS = "pallone-classifica-codice";
  const CLAS_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  const clasUrl = () => String(getPath(S.draft || {}, "info.gioco.url") || getPath((S.base || {}).data || {}, "info.gioco.url") || "").trim();
  let clasRows = [], clasFoglio = "";
  async function clasCall(body) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(clasUrl(), { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "text/plain;charset=utf-8" }, signal: ctl.signal });
      return await r.json();
    } catch { return { ok: false, errore: "rete" }; } finally { clearTimeout(t); }
  }
  const CLAS_ERR = {
    rete: "La classifica non risponde. Controlla la connessione e riprova.",
    codice: "Codice di gestione sbagliato.",
    bloccato: "Troppi tentativi sbagliati: riprova tra 15 minuti.",
    "gia-impostato": "Il codice di gestione è già stato scelto. Inserisci quello.",
    "codice-corto": "Il codice deve avere almeno 8 caratteri.",
    "non-trovata": "Punteggio non trovato: aggiorna l'elenco.",
  };
  const clasErr = (j) => CLAS_ERR[j && j.errore] || "Qualcosa non va: riprova tra poco.";
  const clasBody = (html) => { $("#clas-body").innerHTML = html; };
  function clasLogin(msg, prima) {
    clasBody(`
      <div class="panel">
        <p class="muted">${prima
          ? "Prima volta: scegli un <b>codice di gestione</b> (almeno 8 caratteri) e scrivilo due volte. Serve solo per togliere e rimettere i punteggi. <b>Non usare il codice GitHub.</b>"
          : "Inserisci il tuo <b>codice di gestione</b>. Resta salvato solo su questo telefono. <b>Non è il codice GitHub.</b>"}</p>
        <form id="clas-login" class="stack" novalidate>
          <label class="field"><span class="field__label">Codice di gestione</span><input type="password" id="clas-code" autocomplete="off" minlength="8" required></label>
          ${prima ? `<label class="field"><span class="field__label">Ripeti il codice</span><input type="password" id="clas-code2" autocomplete="off" minlength="8" required></label>` : ""}
          ${msg ? `<p class="clas-msg" role="alert">${esc(msg)}</p>` : ""}
          <button class="btn btn--primary btn--block" type="submit">${prima ? "Salva il codice" : "Entra"}</button>
        </form>
      </div>`);
    $("#clas-login").addEventListener("submit", async (e) => {
      e.preventDefault();
      const c = $("#clas-code").value;
      if (prima) {
        if (c.length < 8) return clasLogin(CLAS_ERR["codice-corto"], true);
        if (c !== $("#clas-code2").value) return clasLogin("I due codici non sono uguali.", true);
        const j = await clasCall({ azione: "imposta", codice: c });
        if (!j.ok) return clasLogin(clasErr(j), j.errore !== "gia-impostato");
      }
      const v = await clasCall({ azione: "verifica", codice: c });
      if (v.ok) { store.set(K_CLAS, c); return clasLoad(); }
      if (v.errore === "nessun-codice") return clasLogin("", true);
      clasLogin(clasErr(v), false);
    });
    setTimeout(() => $("#clas-code") && $("#clas-code").focus(), 50);
  }
  async function clasLoad() {
    if (!CLAS_RE.test(clasUrl())) {
      clasBody(`<div class="panel"><p class="muted">La classifica non è ancora collegata. Quando è pronta, il suo indirizzo va in <b>Gioco › Indirizzo della classifica</b>.</p></div>`);
      return;
    }
    const codice = store.get(K_CLAS, "");
    if (!codice) {
      clasBody('<p class="muted">Controllo…</p>');
      const v = await clasCall({ azione: "verifica", codice: "" });
      return v.errore === "rete" ? clasBody(`<div class="panel"><p class="clas-msg">${esc(clasErr(v))}</p></div>`) : clasLogin("", v.errore === "nessun-codice");
    }
    clasBody('<p class="muted">Carico i punteggi…</p>');
    const j = await clasCall({ azione: "lista", codice });
    if (!j.ok) {
      if (j.errore === "codice" || j.errore === "nessun-codice") { store.del(K_CLAS); return clasLogin(j.errore === "codice" ? CLAS_ERR.codice : "", j.errore === "nessun-codice"); }
      return clasBody(`<div class="panel"><p class="clas-msg">${esc(clasErr(j))}</p></div>`);
    }
    clasRows = (j.righe || []).map((r) => ({ ...r, punti: Number(r.punti) | 0, pizze: Number(r.pizze) | 0 }));
    clasFoglio = /^https:\/\/docs\.google\.com\//.test(j.foglio || "") ? j.foglio : "";
    if (clasTab === "eventi") return eventiLoad();
    clasRender();
  }
  let clasTab = "punti", clasEv = null, clasEvEdit = null;
  const pal = (v) => `${Number(v) | 0} palleuro`;
  const stelle = (n) => (n ? "★".repeat(Math.min(3, n | 0)) + " · " : "");
  function clasRender() {
    const tabs = `<div class="clas-tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${clasTab === "punti"}" data-clas-tab="punti">Punteggi</button>
      <button type="button" role="tab" aria-selected="${clasTab === "eventi"}" data-clas-tab="eventi">Eventi</button></div>`;
    const piede = `${clasFoglio ? `<a class="btn btn--ghost btn--block" href="${esc(clasFoglio)}" target="_blank" rel="noopener">Apri il Foglio Google</a>` : ""}
      <button type="button" class="btn btn--ghost btn--block" id="clas-forget">Dimentica il codice su questo telefono</button>`;
    if (clasTab === "eventi") return clasBody(tabs + eventiHtml() + piede);
    clasBody(tabs + `
      <p class="muted">«Togli» nasconde il punteggio a tutti, senza cancellarlo dal Foglio: chi viene dopo sale di una posizione. «Rimetti» lo fa tornare. Vale anche per le classifiche degli eventi.</p>
      ${clasRows.length ? `<button type="button" class="btn btn--danger-ghost btn--block" id="clas-azzera">Azzera la classifica</button>` : ""}
      ${clasRows.length ? `<ul class="clas-list">${clasRows.map((r) => `
        <li class="clas-row${r.nascosto ? " is-off" : ""}">
          <span class="clas-row__txt"><b>${esc(r.nome)}</b>
            <small>${pal(r.punti)} · ${stelle(r.pizze)}${esc(r.dove)} · ${esc(r.data)}</small>
            ${r.nascosto ? '<span class="tag tag--off">Tolto</span>' : ""}</span>
          <button type="button" class="btn btn--sm ${r.nascosto ? "btn--light" : "btn--danger-ghost"}" data-clas-id="${esc(r.id)}" data-clas-do="${r.nascosto ? "rimetti" : "togli"}">${r.nascosto ? "Rimetti" : "Togli"}</button>
        </li>`).join("")}</ul>` : '<div class="panel"><p class="muted">Ancora nessun punteggio salvato.</p></div>'}
      ${piede}`);
  }

  /* ---------- Eventi: classifica a tempo, controllata dallo script (ora italiana) ---------- */
  const STATO = { futuro: "In programma", attivo: "In corso", finito: "Finito" };
  function eventiHtml() {
    if (!clasEv) return '<p class="muted">Carico gli eventi…</p>';
    if (clasEv.errore) return `<div class="panel"><p class="clas-msg">${esc(clasEv.errore)}</p></div>`;
    const e = clasEvEdit;
    const form = e ? `<form class="panel ev-form" id="ev-form" novalidate>
        <h3>${e.codice ? "Modifica evento" : "Nuovo evento"}</h3>
        <label class="field"><span class="field__label">Nome dell'evento <small>(massimo 24 caratteri)</small></span><input type="text" id="ev-nome" maxlength="24" value="${esc(e.nome || "")}" required></label>
        <label class="field"><span class="field__label">Inizio (ora italiana)</span><input type="datetime-local" id="ev-ini" value="${esc(e.inizio || "")}" required></label>
        <label class="field"><span class="field__label">Fine (ora italiana)</span><input type="datetime-local" id="ev-fin" value="${esc(e.fine || "")}" required></label>
        <p class="clas-msg" id="ev-err" role="alert" hidden></p>
        <div class="btnrow"><button type="button" class="btn btn--ghost" id="ev-annulla">Annulla</button><button class="btn btn--primary" type="submit">${e.codice ? "Salva modifiche" : "Crea"}</button></div>
      </form>` : `<button type="button" class="btn btn--primary btn--block" id="ev-nuovo">Crea un evento</button>`;
    const card = (v) => `<div class="ev-card">
        <div class="ev-card__head"><b>${esc(v.nome)}</b><span class="tag${v.stato === "attivo" ? "" : " tag--off"}">${STATO[v.stato] || ""}</span></div>
        <small>Dal ${esc(v.inizioTesto)} al ${esc(v.fineTesto)}</small>
        ${v.stato !== "finito" ? `<div class="btnrow">
          <button type="button" class="btn btn--light btn--sm" data-ev="modifica" data-ev-id="${esc(v.codice)}">Modifica</button>
          <button type="button" class="btn btn--light btn--sm" data-ev="termina" data-ev-id="${esc(v.codice)}">Termina ora</button>
          <button type="button" class="btn btn--danger-ghost btn--sm" data-ev="elimina" data-ev-id="${esc(v.codice)}">Elimina</button></div>` : ""}
      </div>`;
    const passato = (v) => `<div class="ev-card">
        <div class="ev-card__head"><b>${esc(v.nome)}</b><button type="button" class="btn btn--danger-ghost btn--sm" data-ev="elimina" data-ev-id="${esc(v.codice)}">Elimina</button></div>
        <small>Dal ${esc(v.inizioTesto)} al ${esc(v.fineTesto)}</small>
        ${(v.classifica || []).length ? `<ol>${v.classifica.map((r) => `<li><b>${esc(r.nome)}</b> · ${pal(r.punti)} · ${stelle(r.pizze)}${esc(r.data)}</li>`).join("")}</ol>` : '<small>Nessun punteggio salvato durante l’evento.</small>'}
      </div>`;
    return `<p class="muted"><b>Come funziona:</b> scegli nome, giorno e ora di inizio e di fine. L'evento parte e finisce da solo. Mentre è in corso, nel gioco e nel sito la classifica «Questa settimana» diventa la classifica dell'evento. Un solo evento alla volta.</p>
      ${form}
      ${clasEv.eventi.length ? clasEv.eventi.map(card).join("") : '<p class="muted">Nessun evento in corso o in programma.</p>'}
      <h3>Eventi passati: classifiche finali</h3>
      ${clasEv.passati.length ? clasEv.passati.map(passato).join("") : '<p class="muted">Ancora nessun evento finito.</p>'}`;
  }
  async function eventiCall(body) {
    const j = await clasCall({ ...body, codice: store.get(K_CLAS, "") });
    if (!j.ok && j.errore === "codice") { store.del(K_CLAS); clasLogin(CLAS_ERR.codice, false); return null; }
    return j;
  }
  async function eventiLoad() {
    clasEv = null; clasRender();
    const j = await eventiCall({ azione: "eventi" });
    if (!j) return;
    clasEv = j.ok ? { eventi: j.eventi || [], passati: j.passati || [] } : { errore: clasErr(j) };
    clasRender();
  }
  const evOk = (j) => { if (j && j.ok) { clasEv = { eventi: j.eventi || [], passati: j.passati || [] }; clasEvEdit = null; clasRender(); return true; } return false; };

  $("#clas-body").addEventListener("submit", async (e) => {
    if (e.target.id !== "ev-form") return;
    e.preventDefault();
    const nome = $("#ev-nome").value.trim(), ini = $("#ev-ini").value, fin = $("#ev-fin").value;
    const err = (t) => { $("#ev-err").textContent = t; $("#ev-err").hidden = false; };
    if (nome.length < 2) return err("Scrivi il nome dell'evento.");
    if (!ini || !fin) return err("Scegli data e ora di inizio e di fine.");
    if (fin <= ini) return err("La fine deve venire dopo l'inizio.");
    clasEvEdit = { ...clasEvEdit, nome, inizio: ini, fine: fin };
    const j = await eventiCall({ azione: "evento-salva", codiceEvento: clasEvEdit.codice || "", nome, inizio: ini.slice(0, 16), fine: fin.slice(0, 16) });
    if (!j) return;
    if (evOk(j)) return toast("Evento salvato");
    err(j.errore && j.errore.length > 12 ? j.errore : clasErr(j));
  });

  $("#clas-body").addEventListener("click", async (e) => {
    if (e.target.closest("#clas-azzera")) {
      $("#clas").close();
      const ok = await ask("Azzerare la classifica?", `Spariscono tutti i ${clasRows.length} punteggi, dalla classifica e dalla tabella. Per sicurezza lo script ne conserva una copia in una scheda «Archivio» del Foglio Google.`, "Azzera");
      const sicuro = ok && (prompt("Per confermare scrivi AZZERA") || "").trim().toUpperCase() === "AZZERA";
      $("#clas").showModal();
      if (!sicuro) { if (ok) toast("Classifica non azzerata"); return; }
      const j = await clasCall({ azione: "azzera", codice: store.get(K_CLAS, "") });
      if (!j.ok) { if (j.errore === "codice") { store.del(K_CLAS); return clasLogin(CLAS_ERR.codice, false); } return toast(clasErr(j), true); }
      toast(`Classifica azzerata: ${j.tolti} punteggi tolti`);
      return clasLoad();
    }
    if (e.target.closest("#clas-forget")) { store.del(K_CLAS); toast("Codice di gestione tolto da questo telefono"); return clasLoad(); }
    const t = e.target.closest("[data-clas-tab]");
    if (t) { clasTab = t.dataset.clasTab; $("#clas-title").textContent = clasTab === "eventi" ? "Eventi" : "Classifica"; if (clasTab === "eventi") return eventiLoad(); return clasRender(); }
    if (e.target.closest("#ev-nuovo")) { clasEvEdit = {}; return clasRender(); }
    if (e.target.closest("#ev-annulla")) { clasEvEdit = null; return clasRender(); }
    const ev = e.target.closest("[data-ev]");
    if (ev) {
      const tutti = [...clasEv.eventi, ...clasEv.passati], v = tutti.find((x) => x.codice === ev.dataset.evId); if (!v) return;
      const fai = ev.dataset.ev;
      if (fai === "modifica") { clasEvEdit = { codice: v.codice, nome: v.nome, inizio: v.inizio, fine: v.fine }; return clasRender(); }
      $("#clas").close();
      const ok = fai === "termina"
        ? await ask(`Terminare ora «${v.nome}»?`, "La classifica dell'evento si chiude adesso e finisce tra gli eventi passati.", "Termina ora")
        : await ask(`Eliminare «${v.nome}»?`, "L'evento sparisce dagli elenchi. I punteggi non si cancellano: restano nella classifica della settimana e di sempre.", "Elimina");
      $("#clas").showModal();
      if (!ok) return;
      ev.disabled = true;
      const j = await eventiCall({ azione: fai === "termina" ? "evento-termina" : "evento-elimina", codiceEvento: v.codice });
      if (!j) return;
      if (evOk(j)) return toast(fai === "termina" ? "Evento terminato" : "Evento eliminato");
      ev.disabled = false; return toast(j.errore && j.errore.length > 12 ? j.errore : clasErr(j), true);
    }
    const b = e.target.closest("[data-clas-id]"); if (!b) return;
    const r = clasRows.find((x) => x.id === b.dataset.clasId); if (!r) return;
    const fai = b.dataset.clasDo;
    if (fai === "togli") {
      $("#clas").close();
      const ok = await ask(`Togliere «${r.nome}» dalla classifica?`, `${pal(r.punti)} del ${r.data}. Il punteggio sparisce per tutti ma resta nel Foglio: puoi rimetterlo quando vuoi.`, "Togli");
      $("#clas").showModal();
      if (!ok) return;
    }
    b.disabled = true;
    const j = await clasCall({ azione: fai, id: r.id, codice: store.get(K_CLAS, "") });
    if (!j.ok) {
      b.disabled = false;
      if (j.errore === "codice") { store.del(K_CLAS); return clasLogin(CLAS_ERR.codice, false); }
      return toast(clasErr(j), true);
    }
    r.nascosto = fai === "togli"; clasRender();
    toast(fai === "togli" ? "Punteggio tolto dalla classifica" : "Punteggio rimesso in classifica");
  });
  const apriClas = (tab) => { clasTab = tab; clasEvEdit = null; $("#clas-title").textContent = tab === "eventi" ? "Eventi" : "Classifica"; $("#clas").showModal(); clasLoad(); };
  $("#clas-open").addEventListener("click", () => apriClas("punti"));
  $("#ev-open").addEventListener("click", () => apriClas("eventi"));
  $("#clas-reload").addEventListener("click", () => (clasTab === "eventi" && store.get(K_CLAS, "") ? eventiLoad() : clasLoad()));
  $("#clas").addEventListener("click", (e) => { if (e.target.closest("[data-clas-close]")) $("#clas").close(); });

  /* ---------- Gioco: password per giocare e link da condividere ---------- */
  const passHash = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("pallone-gioco|" + s.trim().toLowerCase())))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  function renderPass() {
    const on = !!getPath(S.draft.info, "gioco.password");
    $("#pass-state").textContent = on ? "Password attiva: per giocare bisogna inserirla." : "Nessuna password: chiunque apre il gioco può giocare.";
    $("#pass-off").hidden = !on;
    $("#pass-set").textContent = on ? "Cambia" : "Imposta";
  }
  $("#pass-set").addEventListener("click", async () => {
    const v = $("#pass-new").value.trim();
    if (v.length < 4) return toast("La password deve avere almeno 4 caratteri", true);
    setPath(S.draft.info, "gioco.password", await passHash(v));
    $("#pass-new").value = ""; saveDraft(); renderPass();
    toast(`Password impostata: «${v}»`);
  });
  $("#pass-off").addEventListener("click", () => { setPath(S.draft.info, "gioco.password", ""); saveDraft(); renderPass(); toast("Password tolta"); });
  $("#gioco-share").addEventListener("click", async () => {
    const url = giocoUrl();
    const data = { title: "Laura, pedala!", text: "Gioca a «Laura, pedala!» di Pizzeria Pallone", url };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); toast("Link del gioco copiato: " + url); }
    catch { toast("Link del gioco: " + url); }
  });

  // avvisa prima di chiudere con modifiche non pubblicate
  addEventListener("beforeunload", (e) => { if (!S.demo && isDirty()) { e.preventDefault(); e.returnValue = ""; } });

  boot();
})();
