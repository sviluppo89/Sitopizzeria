/* Collegamenti del gioco «Laura, pedala!» con il sito di Pizzeria Pallone.
   File separato da index.html: quando il gioco viene aggiornato basta rimettere
   le due righe che lo caricano (sito.css nel <head>, sito.js in fondo al <body>).
   - Gioco spento dall'admin: si torna al menù senza mostrare nulla del gioco.
   - A fine partita: «Ordina una pizza», che torna al menù (o al menù al tavolo). */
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

  // Il gioco è acceso? Lo decide l'admin (data/menu.json → info.gioco.attivo)
  window.SITO = { attivo: false, classifica: false };
  fetch('../data/menu.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => Object.assign(window.SITO, (d.info || {}).gioco || {}))
    .catch(() => {})
    .then(() => {
      if (window.SITO.attivo !== true) { location.replace(MENU); return; }
      root.classList.add('sito-ok');
      document.dispatchEvent(new Event('sito-pronto'));
    });
})();
