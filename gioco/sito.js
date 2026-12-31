/* Collegamenti del gioco «Laura, pedala!» con il sito di Pizzeria Pallone.
   File separato da index.html: quando il gioco viene aggiornato si rimettono solo
   le righe che caricano sito.css, classifica.js e sito.js.
   - Gioco spento dall'admin: si torna al menù senza mostrare nulla del gioco.
   - Password per giocare (se l'admin la imposta): si chiede prima di mostrare il gioco.
   - A fine partita: «Ordina una pizza», che torna al menù (o al menù al tavolo).
   - Classifica: la accende qui, se l'admin l'ha accesa. */
(() => {
  const root = document.documentElement;
  const TAVOLO = new URLSearchParams(location.search).has('tavolo');
  const MENU = TAVOLO ? '../?tavolo' : '../';
  const el = (id) => document.getElementById(id);

  // «Ordina una pizza» sotto «Rigioca»
  const rigioca = el('bRi');
  if (rigioca && !el('bOrd')) {
    const a = document.createElement('a');
    a.className = 'btn alt'; a.id = 'bOrd'; a.href = MENU; a.textContent = 'Ordina una pizza';
    rigioca.after(a);
  }

  // «Torna al menù» in pausa e nella schermata iniziale
  const torna = (dopo, id) => {
    if (!dopo || el(id)) return;
    const a = document.createElement('a');
    a.className = 'btn alt'; a.id = id; a.href = MENU; a.textContent = 'Torna al menù';
    dopo.after(a);
  };
  torna(el('bEsci'), 'bMenuPausa');
  torna(el('rec') || el('bGo'), 'bMenuHome');

  const SITO = (window.SITO = { attivo: false, classifica: false });
  fetch('../data/menu.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => Object.assign(SITO, (d.info || {}).gioco || {}))
    .catch(() => {})
    .then(async () => {
      if (SITO.attivo !== true) { location.replace(MENU); return; }
      if (window.lauraClassificaAccendi) window.lauraClassificaAccendi(SITO);
      if (SITO.password && !(await giaEntrato(SITO.password))) return chiediPassword(SITO.password);
      root.classList.add('sito-ok');
    });

  /* ---------- password per giocare ----------
     Nel menù c'è solo l'impronta della password (SHA-256), mai la password. È un lucchetto leggero:
     tiene fuori chi non ha la password, non è una cassaforte. */
  const impronta = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pallone-gioco|' + s.trim().toLowerCase())))]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  async function giaEntrato(h) { try { return localStorage.lauraPass === h; } catch (e) { return false; } }
  function chiediPassword(h) {
    const s = document.createElement('section');
    s.id = 'pass'; s.className = 'pass';
    s.innerHTML = `<form class="foglio" autocomplete="off">
      <h2>Laura, pedala!</h2>
      <p>Per giocare serve la password. Chiedila in pizzeria.</p>
      <label for="pIn">Password</label>
      <input id="pIn" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
      <p id="pErr" role="alert"></p>
      <button class="btn" type="submit">Gioca</button>
      <a class="btn alt" href="${MENU}">Torna al menù</a>
    </form>`;
    document.body.append(s);
    root.classList.add('sito-pass');
    s.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = el('pIn').value;
      if (v && (await impronta(v)) === h) {
        try { localStorage.lauraPass = h; } catch (x) { /* niente */ }
        s.remove(); root.classList.remove('sito-pass'); root.classList.add('sito-ok');
      } else { el('pErr').textContent = 'Password sbagliata.'; el('pIn').select(); }
    });
    setTimeout(() => el('pIn').focus(), 50);
  }
})();
