/* Classifica del gioco «Laura, pedala!» (Foglio Google tramite un'app web Apps Script).
   File separato da index.html. Il gioco usa:
     window.lauraClassifica = { attiva, posizione(punti), salva({nome,punti,pizze,livello,dove}) }
   - «attiva» la accende sito.js quando l'admin ha acceso la classifica (data/menu.json).
   - posizione() calcola il posto e non salva niente; salva() parte solo se il giocatore preme Salva.
   - Durante un evento la risposta ha anche «evento»: il nome dell'evento.
   Qui ci sono anche il pulsante «Classifica» nella schermata iniziale e la schermata con i primi 10. */
(() => {
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  const CFG = { url: '', liste: 'entrambe' };
  let ultimo = null; // ultima risposta di salva(): serve per evidenziare la riga del giocatore
  try { ultimo = JSON.parse(sessionStorage.lauraUltimo || 'null'); } catch (e) { ultimo = null; }

  // ogni partita ha un codice (contro i doppioni) e la sua durata (contro i punteggi impossibili)
  let partita = { id: nuovoId(), t0: performance.now() };
  function nuovoId() { return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24); }
  if (typeof window.nuova === 'function') {
    const nuova0 = window.nuova;
    window.nuova = function (...a) { partita = { id: nuovoId(), t0: performance.now() }; return nuova0.apply(this, a); };
  }

  async function chiama(dati, query) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 11000);
    try {
      const r = dati
        ? await fetch(CFG.url, { method: 'POST', body: JSON.stringify(dati), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal })
        : await fetch(CFG.url + '?' + query, { signal: ctl.signal });
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const NON_RISPONDE = 'La classifica non risponde: il gioco funziona lo stesso. Riprova più tardi.';

  // al gioco si mandano solo le posizioni delle classifiche scelte dall'admin (0 = il gioco non mostra il riquadro).
  // Durante un evento la sua posizione si manda sempre.
  const perGioco = (j) => {
    const vuoleSett = CFG.liste !== 'sempre' || !!j.evento, vuoleSempre = CFG.liste !== 'settimana';
    const r = { settimana: vuoleSett ? j.settimana : 0, sempre: vuoleSempre ? j.sempre : 0 };
    if (j.evento) r.evento = j.evento;
    return r;
  };
  const api = (window.lauraClassifica = {
    attiva: false,
    async posizione(punti) {
      const j = await chiama(null, 'azione=posizione&punti=' + encodeURIComponent(punti));
      if (!j || !j.ok) throw new Error('classifica');
      return perGioco(j);
    },
    async salva(d) {
      let j;
      try {
        j = await chiama({ azione: 'salva', id: partita.id, nome: d.nome, punti: d.punti, pizze: d.pizze, livello: d.livello, dove: d.dove,
          secondi: Math.round((performance.now() - partita.t0) / 100) / 10 });
      } catch (e) { return { errore: NON_RISPONDE }; }
      if (!j || !j.ok) return { errore: (j && j.errore && j.errore.length > 12 ? j.errore : 'Non sono riuscito a salvare: riprova.') };
      ultimo = { id: j.id, risposta: j };
      ultimaLista = { ok: true, liste: j.liste, evento: j.evInfo || null };
      try { localStorage[MEM] = JSON.stringify(ultimaLista); } catch (e) { /* niente */ }
      try { sessionStorage.lauraUltimo = JSON.stringify({ id: j.id }); } catch (e) { /* niente */ }
      setTimeout(mostraVedi, 0);
      return perGioco(j);
    },
  });

  /* ---------- classifica in memoria: si mostra subito, poi si aggiorna ---------- */
  const MEM = 'lauraClasMem';
  let ultimaLista = null, inCorso = null;
  try { ultimaLista = JSON.parse(localStorage[MEM] || 'null'); } catch (e) { ultimaLista = null; }
  function scarica() {
    if (inCorso) return inCorso;
    inCorso = chiama(null, 'azione=classifica').then((j) => {
      if (!j || !j.ok) throw new Error('classifica');
      ultimaLista = j; try { localStorage[MEM] = JSON.stringify(j); } catch (e) { /* niente */ }
      return j;
    }).finally(() => { setTimeout(() => { inCorso = null; }, 0); });
    return inCorso;
  }

  /* ---------- accensione (la chiama sito.js con la configurazione dell'admin) ---------- */
  window.lauraClassificaAccendi = (g) => {
    if (!g || g.classifica !== true || !URL_OK.test(g.url || '')) { api.attiva = false; return; }
    CFG.url = g.url; CFG.liste = g.liste || 'entrambe';
    api.attiva = true;
    scarica().catch(() => {}); // si prepara mentre il giocatore guarda la schermata iniziale
    const go = el('bGo');
    if (go && !el('bClas')) {
      const b = document.createElement('button');
      b.className = 'btn alt'; b.id = 'bClas'; b.type = 'button'; b.textContent = 'Classifica';
      b.addEventListener('click', () => apri(null));
      go.after(b);
    }
  };

  // dopo il salvataggio: «Vedi la classifica» nella schermata di fine partita
  function mostraVedi() {
    const s = el('fSal'); if (!s || el('bVedi')) { if (el('bVedi')) el('bVedi').hidden = false; return; }
    const b = document.createElement('button');
    b.className = 'btn alt'; b.id = 'bVedi'; b.type = 'button'; b.textContent = 'Vedi la classifica';
    b.addEventListener('click', () => apri(ultimo && ultimo.risposta));
    s.after(b);
  }
  // i riquadri «1° questa settimana» / «1° di sempre» del gioco aprono la classifica giusta
  document.addEventListener('click', (e) => {
    const p = e.target.closest && e.target.closest('#fPos p');
    if (!p || !api.attiva) return;
    apri(ultimo && ultimo.risposta, /di sempre/i.test(p.textContent) ? 'sempre' : 'settimana');
  });
  // una nuova partita nasconde «Vedi la classifica»
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#bRi,#bGo') && el('bVedi')) el('bVedi').hidden = true; }, true);

  /* ---------- schermata classifica ---------- */
  // le classifiche scelte dall'admin; durante un evento la sua classifica («settimana») c'è sempre
  const LISTE = () => (CFG.liste === 'settimana' ? ['settimana'] : CFG.liste === 'sempre' ? (dati && dati.evento ? ['settimana', 'sempre'] : ['sempre']) : ['settimana', 'sempre']);
  const PRIMA = () => LISTE()[0];
  let dati = null, scheda = 'settimana';
  async function apri(ris, quale) {
    let s = el('classifica');
    if (!s) {
      s = document.createElement('section');
      s.className = 'scr'; s.id = 'classifica'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-label', 'Classifica');
      document.body.append(s);
    }
    s.hidden = false;
    dati = ultimaLista && ultimaLista.liste ? ultimaLista : null;
    scheda = quale || PRIMA();
    if (ris && ris.liste) dati = { ...(dati || {}), liste: ris.liste, evento: ris.evInfo || (dati && dati.evento) || null }; // appena salvato: subito la classifica aggiornata
    disegna(s, dati ? '' : 'Carico la classifica…');
    if (ris && ris.liste) return; // dopo il salvataggio la risposta ha già la classifica aggiornata
    try {
      const j = await scarica();
      if (s.hidden) return;
      dati = j;
      disegna(s);
    } catch (x) {
      if (!dati) disegna(s, NON_RISPONDE); // se c'è l'ultima classifica vista, resta quella
    }
  }
  function disegna(s, msg) {
    if (!LISTE().includes(scheda)) scheda = LISTE()[0];
    const ev = dati && dati.evento;
    const tit = { settimana: ev ? ev.nome : 'Questa settimana', sempre: 'Di sempre' };
    const l = LISTE();
    const lista = !dati ? [] : scheda === 'settimana' ? (ev ? dati.liste.evento : dati.liste.settimana) || [] : dati.liste.sempre || [];
    const mioId = ultimo && ultimo.id;
    const mia = ultimo && ultimo.risposta;
    const pos = mia ? (scheda === 'settimana' ? mia.settimana : mia.sempre) : 0;
    const dentro = mioId && lista.some((r) => r.id === mioId);
    const riga = (r0, p, io) => {
      const r = { ...r0, punti: Number(r0.punti) | 0, pizze: Number(r0.pizze) | 0 };
      return `<li class="${io ? 'io' : ''}"><b class="pos">${Number(p) | 0}</b><span class="chi"><b>${esc(r.nome)}</b><small>${r.pizze ? '★'.repeat(Math.min(3, r.pizze)) + ' · ' : ''}${esc(r.dove)} · ${esc(r.data)}</small></span><b class="eu">${r.punti}</b></li>`;
    };
    const fuori = mia && mia.mia && !dentro && pos > 0 ? `<li class="sep" aria-hidden="true">…</li>${riga(mia.mia, pos, true)}` : '';
    s.innerHTML = `<div class="foglio clas">
      <h2>Classifica</h2>
      ${l.length > 1 ? `<div class="clas__tab" role="tablist">${l.map((k) => `<button type="button" role="tab" aria-selected="${k === scheda}" data-k="${k}">${esc(tit[k])}</button>`).join('')}</div>` : `<p class="clas__sub">${esc(tit[l[0]])}</p>`}
      ${ev && scheda === 'settimana' ? `<p class="clas__ev">Evento: finisce il ${esc(ev.fineTesto || '')}</p>` : ''}
      ${msg ? `<p>${esc(msg)}</p>` : lista.length ? `<ol class="clas__l">${lista.map((r) => riga(r, r.pos, mioId && r.id === mioId)).join('')}${fuori}</ol>`
        : `<p>${scheda === 'settimana' ? (ev ? 'Nessun punteggio nell’evento: il primo posto è libero!' : 'Nessun punteggio questa settimana: il primo posto è libero!') : 'Ancora nessun punteggio.'}</p>`}
      <p class="clas__nota">Punti in palleuro · ★ pizze d’oro</p>
      <button type="button" class="btn" id="cChiudi">Chiudi</button>
    </div>`;
    s.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { scheda = b.dataset.k; disegna(s, msg); }));
    el('cChiudi').addEventListener('click', () => { s.hidden = true; });
    const io = s.querySelector('li.io'); if (io) io.scrollIntoView({ block: 'nearest' });
  }
})();
