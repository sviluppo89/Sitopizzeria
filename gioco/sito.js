/* Collegamenti del gioco «Laura, pedala!» con il sito di Pizzeria Pallone.
   File separato da index.html: quando il gioco viene aggiornato basta rimettere
   le due righe che lo caricano (sito.css nel <head>, sito.js in fondo al <body>).
   - Gioco spento dall'admin: si torna al menù senza mostrare nulla del gioco.
   - A fine partita: «Ordina una pizza», che torna al menù (o al menù al tavolo).
   - Percorso uguale per tutti e diverso ogni settimana.
   - Classifica (se accesa dall'admin): si salva solo con il tocco del giocatore. */
(() => {
  const root = document.documentElement;
  const TAVOLO = new URLSearchParams(location.search).has('tavolo');
  const MENU = TAVOLO ? '../?tavolo' : '../';
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const soldi = (v) => (v % 1 ? v.toFixed(2).replace('.', ',') : String(v)) + '\u00a0€';

  /* ---------- «Ordina una pizza» sotto «Rigioca» ---------- */
  const rigioca = el('bRi');
  if (rigioca && !el('bOrd')) {
    const a = document.createElement('a');
    a.className = 'btn alt'; a.id = 'bOrd'; a.href = MENU; a.textContent = 'Ordina una pizza';
    rigioca.after(a);
  }

  /* ---------- settimana (ora italiana): lunedì in formato 2026-12-28 ---------- */
  function settimana(d = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
      .formatToParts(d).map((x) => [x.type, x.value]));
    const gs = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
    return new Date(Date.UTC(+p.year, +p.month - 1, +p.day - gs)).toISOString().slice(0, 10);
  }

  /* ---------- percorso della settimana ----------
     Il gioco sceglie ostacoli, clienti e imprevisti con Math.random: solo mentre li sceglie
     gli passiamo una sequenza fissa, ricavata dalla settimana e dal numero dell'ostacolo.
     Grafica, difficoltà e tutto il resto restano casuali come prima. */
  const SEME = settimana();
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 2147483646 + 1; };
  const sequenza = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  function fisso(nome, chiave) {
    const f = window[nome];
    if (typeof f !== 'function') return;
    window[nome] = function (...a) {
      const r = Math.random;
      try { Math.random = sequenza(hash(SEME + '|' + chiave(...a))); } catch (e) { return f.apply(this, a); }
      try { return f.apply(this, a); } finally { Math.random = r; }
    };
  }
  try {
    fisso('genera', () => 'g' + G.n);
    fisso('imprevisti', () => 'e' + G.q + '.' + G.evN + '.' + (G.ev ? 1 : 0));
    fisso('arrivo', (o) => 'a' + (o && o.q));
  } catch (e) { /* gioco cambiato: si gioca come prima */ }

  /* ---------- configurazione dal sito ---------- */
  const SITO = (window.SITO = { attivo: false, classifica: false, liste: 'entrambe', url: '' });
  fetch('../data/menu.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => Object.assign(SITO, (d.info || {}).gioco || {}))
    .catch(() => {})
    .then(() => {
      if (SITO.attivo !== true) { location.replace(MENU); return; }
      root.classList.add('sito-ok');
      if (CLASSIFICA()) avviaClassifica();
    });
  const CLASSIFICA = () => SITO.classifica === true && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(SITO.url || '');
  const LISTE = () => (SITO.liste === 'settimana' ? ['settimana'] : SITO.liste === 'sempre' ? ['sempre'] : ['settimana', 'sempre']);
  const TITOLI = { settimana: 'Questa settimana', sempre: 'Di sempre' };

  /* ---------- nomi di gioco: gli stessi controllati dallo script (classifica/Codice.gs) ---------- */
  const NOMI = ['Cornicione', 'Mozzarella', 'Margherita', 'Basilico', 'Pomodoro', 'Panaro', 'Scrigno', 'Calzone', 'Crocchè', 'Frittatina',
    'Montanara', 'Cartone', 'Forno', 'Origano', 'Provola', 'Friariello', 'Rosmarino', 'Panuozzo', 'Bufala', 'Pallone'];
  const AGG = ['Volante', 'Ribelle', 'Veloce', 'Felice', 'Gigante', 'Fumante', 'Ruggente', 'Brillante', 'Elegante', 'Rombante',
    'Sfrecciante', 'Saltellante', 'Danzante', 'Croccante', 'Filante', 'Dorato', 'Galante', 'Instancabile', 'Imprendibile', 'Scattante'];
  const caso = (l) => l[crypto.getRandomValues(new Uint32Array(1))[0] % l.length];
  const nomeBuffo = () => `${caso(NOMI)} ${caso(AGG)} ${1 + crypto.getRandomValues(new Uint32Array(1))[0] % 99}`;
  const idPartita = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);

  /* ---------- chiamate allo script (nessun dato finché il giocatore non tocca un nome) ---------- */
  const NON_RISPONDE = 'La classifica non risponde: il gioco funziona lo stesso. Riprova più tardi.';
  async function chiama(dati) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = dati
        ? await fetch(SITO.url, { method: 'POST', body: JSON.stringify(dati), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal })
        : await fetch(SITO.url + '?azione=classifica', { signal: ctl.signal });
      const j = await r.json();
      return j;
    } finally { clearTimeout(t); }
  }

  /* ---------- la partita ---------- */
  let P = null; // { id, t0, esito, scelta: null|'salvata'|'no' }
  function avviaClassifica() {
    // pulsante «Classifica» sotto «Si parte»
    const go = el('bGo');
    if (go && !el('bClas')) {
      const b = document.createElement('button');
      b.className = 'btn alt'; b.id = 'bClas'; b.textContent = 'Classifica';
      b.onclick = () => mostra(null);
      go.after(b);
    }
    // nuova partita: nuova() parte da parti() (Si parte, Rigioca, Ricomincia)
    const nuova0 = window.nuova;
    window.nuova = function (...a) { const r = nuova0.apply(this, a); P = { id: idPartita(), t0: performance.now(), esito: null, scelta: null }; return r; };
    // fine partita: si ricorda solo l'esito del turno da 3 minuti (gli straordinari non contano)
    const finita0 = window.finita;
    window.finita = function (...a) {
      const r = finita0.apply(this, a);
      try { dopoFine(); } catch (e) { /* la classifica non deve mai fermare il gioco */ }
      return r;
    };
  }

  function dopoFine() {
    if (!P) return;
    const g = G;
    if (!g.extra && !P.esito) {
      const fatto = g.fin === 2;
      P.esito = {
        incasso: g.soldi,
        scrigni: fatto ? g.voto || 0 : 0,
        dove: fatto ? 'Pizzeria' : quale(g.q).n,
        t: Math.round((fatto && g.tFin ? g.tFin : g.t) * 10) / 10,
      };
    }
    box();
  }

  // riquadro dentro la schermata di fine partita
  function box() {
    let b = el('sClas');
    const e = P && P.esito;
    if (!e || e.incasso <= 0 || !CLASSIFICA()) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'sClas'; b.className = 'sclas'; el('bRi').before(b); }
    if (P.scelta === 'no') { b.remove(); return; }
    if (P.scelta === 'salvata') {
      b.innerHTML = `<p>${esc(P.frase || 'Punteggio salvato')}</p><button class="btn alt" id="sVedi">Vedi la classifica</button>`;
      el('sVedi').onclick = () => mostra(P.ris);
      return;
    }
    b.innerHTML = `<p class="sclas__t">Salva in classifica ${soldi(e.incasso)}?</p>
      <div class="sclas__due"><button class="btn" id="sSi">Salva in classifica</button><button class="btn alt" id="sNo">No, grazie</button></div>`;
    el('sSi').onclick = () => scegliNome();
    el('sNo').onclick = () => { P.scelta = 'no'; box(); };
  }

  function scegliNome() {
    const b = el('sClas');
    const nomi = new Set(); while (nomi.size < 3) nomi.add(nomeBuffo());
    b.innerHTML = `<p class="sclas__t">Scegli il tuo nome di gioco</p>
      <div class="sclas__nomi">${[...nomi].map((n) => `<button class="btn alt" data-nome="${esc(n)}">${esc(n)}</button>`).join('')}</div>
      <div class="sclas__due"><button class="link" id="sAltri">Altri nomi</button><button class="link" id="sNo2">No, grazie</button></div>
      <p class="sclas__n">Nessun dato personale: solo il nome di gioco e il punteggio.</p>`;
    b.querySelectorAll('[data-nome]').forEach((x) => (x.onclick = () => invia(x.dataset.nome)));
    el('sAltri').onclick = scegliNome;
    el('sNo2').onclick = () => { P.scelta = 'no'; box(); };
  }

  async function invia(nome) {
    const b = el('sClas'), e = P.esito;
    if (P.invio) return; P.invio = 1;
    b.innerHTML = '<p class="sclas__t">Salvo il punteggio…</p>';
    let j = null;
    try {
      j = await chiama({ azione: 'salva', id: P.id, nome, incasso: e.incasso, scrigni: e.scrigni, dove: e.dove, t: e.t, secondi: Math.round((performance.now() - P.t0) / 100) / 10 });
    } catch (x) { j = null; }
    P.invio = 0;
    if (!j || !j.ok) {
      const frase = j && j.errore === 'troppi' ? 'Troppi salvataggi in questo momento: riprova tra poco.' : j && j.errore ? 'Questo punteggio non si può salvare.' : NON_RISPONDE;
      b.innerHTML = `<p>${esc(frase)}</p>${j && j.errore && j.errore !== 'troppi' ? '' : '<button class="btn alt" id="sRiprova">Riprova</button>'}`;
      if (el('sRiprova')) el('sRiprova').onclick = () => invia(nome);
      return;
    }
    P.scelta = 'salvata'; P.ris = j;
    const ps = j.posizione || {}, l = LISTE();
    const pezzi = l.map((k) => (ps[k] ? `${ps[k]}° ${k === 'settimana' ? 'questa settimana' : 'di sempre'}` : '')).filter(Boolean);
    P.frase = pezzi.length ? `Salvato come «${nome}»: sei ${pezzi.join(' e ')}.` : `Salvato come «${nome}».`;
    box();
    mostra(j);
  }

  /* ---------- schermata classifica ---------- */
  let dati = null, scheda = null;
  async function mostra(ris) {
    let s = el('classifica');
    if (!s) {
      s = document.createElement('section');
      s.className = 'scr'; s.id = 'classifica'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', 'Classifica');
      document.body.append(s);
    }
    s.hidden = false;
    scheda = scheda && LISTE().includes(scheda) ? scheda : LISTE()[0];
    dati = ris || null;
    disegna(s, ris ? null : 'Carico la classifica…');
    if (!ris) {
      try { const j = await chiama(null); if (!j || !j.ok) throw 0; dati = j; disegna(s); }
      catch (x) { disegna(s, NON_RISPONDE); }
    }
  }
  function disegna(s, msg) {
    const l = LISTE(), mia = dati && dati.mia, pos = (dati && dati.posizione) || {};
    const righe = !msg && dati ? (dati.liste[scheda] || []) : [];
    const riga = (r0, p, io) => { const r = { ...r0, incasso: Number(r0.incasso) || 0, scrigni: Number(r0.scrigni) | 0 }; p = Number(p) | 0; return `<li class="${io ? 'io' : ''}"><b class="pos">${p}</b><span class="chi"><b>${esc(r.nome)}</b><small>${r.scrigni ? r.scrigni + (r.scrigni === 1 ? ' scrigno' : ' scrigni') + ' · ' : ''}${esc(r.dove)} · ${esc(r.data)}</small></span><b class="eu">${soldi(r.incasso)}</b></li>`; };
    const dentro = mia && righe.some((r) => r.id === mia.id);
    const fuori = mia && !dentro && pos[scheda] ? `<li class="sep" aria-hidden="true">…</li>${riga(mia, pos[scheda], true)}` : '';
    s.innerHTML = `<div class="foglio clas">
      <h2>Classifica</h2>
      ${l.length > 1 ? `<div class="clas__tab" role="tablist">${l.map((k) => `<button role="tab" aria-selected="${k === scheda}" data-k="${k}">${TITOLI[k]}</button>`).join('')}</div>` : `<p class="clas__sub">${TITOLI[l[0]]}</p>`}
      ${msg ? `<p>${esc(msg)}</p>` : righe.length ? `<ol class="clas__l">${righe.map((r) => riga(r, r.pos, mia && r.id === mia.id)).join('')}${fuori}</ol>` : `<p>${scheda === 'settimana' ? 'Nessun punteggio questa settimana: il primo posto è libero!' : 'Ancora nessun punteggio.'}</p>`}
      <button class="btn" id="cChiudi">Chiudi</button>
    </div>`;
    s.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { scheda = b.dataset.k; disegna(s, msg); }));
    el('cChiudi').onclick = () => { s.hidden = true; };
    const io = s.querySelector('li.io'); if (io) io.scrollIntoView({ block: 'nearest' });
  }
})();
