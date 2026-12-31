# Pizzeria Pallone – Sito menù e ordini

Sito statico pensato per lo smartphone, con pagina di gestione (`admin.html`).
Non serve un server né un abbonamento: il menù è il file `data/menu.json` nel repository
e la pagina admin lo aggiorna tramite GitHub.

## Il sito (`index.html`)
- Menù con categorie fisse in alto, ricerca e filtri
- Carosello "Le offerte" con validità per giorni della settimana o per periodo
- Formati e gusti, extra a pagamento (es. "Nel ruoto +2 €"), allergeni
- Riepilogo "Il tuo ordine" e **invio dell'ordine già scritto su WhatsApp**
- Stato "Aperto / Chiuso", avvisi in cima, pausa degli ordini online
- Modalità scura automatica, installabile come app

## La pagina admin (`admin.html`)
| Sezione | Cosa puoi fare |
|---|---|
| **Menù** | Aggiungere, modificare, duplicare, eliminare e riordinare prodotti e categorie. Segnare un prodotto come *esaurito* con un tocco. Nascondere senza cancellare. Foto, formati, etichette, allergeni, giorni |
| **Offerte** | Creare offerte e promo con giorni della settimana e periodo (dal/al), attivarle e spegnerle |
| **Negozio** | Pausa ordini online, avviso in cima al sito, orari, consegna (costo, minimo, zone), contatti, P.IVA |
| **Altro** | Pubblicare, anteprima, annullare le modifiche, QR code del menù, copia di sicurezza |

Le modifiche restano in **bozza** sul dispositivo finché non premi **Pubblica**.
Con l'occhio in alto vedi l'**anteprima** del sito con le modifiche.

### Primo accesso
1. Crea un codice di accesso su GitHub (la pagina admin spiega i passaggi in "Come ottengo il codice di accesso?").
   Serve il permesso **Contents: Read and write** solo sul repository *Sitopizzeria*.
2. Apri `admin.html`, incolla il codice e premi **Entra**. Resta salvato su quel dispositivo.

### Pubblicare il sito gratis
Il pannello pubblica sul ramo `main` (si cambia in "Impostazioni avanzate" all'accesso).
- **GitHub Pages**: Settings → Pages → Branch `main`. Con il piano gratuito il repository deve essere *pubblico*
  (il contenuto è comunque il menù del sito; il codice di accesso non è mai nel repository).
- In alternativa **Netlify** o **Cloudflare Pages** (gratuiti) funzionano anche con repository privato:
  si collegano a GitHub e si aggiornano da soli a ogni pubblicazione.

## Struttura
- `index.html`, `css/style.css`, `js/app.js` – il sito
- `admin.html`, `css/admin.css`, `js/admin.js` – la gestione
- `js/art.js` – i disegni automatici dei prodotti
- `data/menu.json` – menù, offerte e dati del negozio
- `img/uploads/` – foto caricate dalla pagina admin

Per provare in locale serve un piccolo server (il sito legge `data/menu.json`), ad esempio
`python3 -m http.server`, poi apri http://localhost:8000

## Gioco «Laura, pedala!»

Il gioco sta nella cartella `gioco/`: `index.html` e `img/` vengono dall'artefatto
https://claude.ai/artifact/JmdqLSzNTkuynQ87gesivP e **non si modificano**.
I collegamenti con il sito stanno in file separati:

- `gioco/sito.css` e `gioco/sito.js`: gioco acceso o spento (spento = si torna al menù), password per giocare
  (facoltativa, nel menù c'è solo la sua impronta SHA-256) e «Ordina una pizza» a fine partita.
- `gioco/classifica.js`: definisce `window.lauraClassifica` (`attiva`, `posizione(punti)`, `salva({nome,punti,pizze,livello,dove})`),
  il pulsante «Classifica» sotto «Si parte» e la schermata con i primi 10 (riga del giocatore evidenziata).

Nel gioco si aggiungono solo queste righe:

```html
<link rel="stylesheet" href="sito.css?v=AAAAMMGGx">      <!-- nel <head>, dopo il link ai font -->
<script src="classifica.js?v=AAAAMMGGx"></script>        <!-- in fondo, prima di </body> -->
<script src="sito.js?v=AAAAMMGGx"></script>
```

**«Aggiorna il gioco»**: riprendere `index.html` e tutta `img/` dal link (togliendo le immagini
che non ci sono più), rimettere le righe, provare tutto da telefono (gioco acceso e spento,
classifica accesa e spenta, salvataggio, evento, Foglio giù, password) e chiedere l'ok prima di pubblicare.
I punteggi stanno nel Foglio Google: aggiornare il gioco non li tocca.
A ogni aggiornamento cambiare la versione (`?v=…`) nelle tre righe, in `GIOCO_V` di `js/app.js` e in `index.html`/`admin.html`:
così i telefoni caricano subito il gioco nuovo e non quello rimasto in memoria.
Tutto si gestisce in Area riservata › scheda **Gioco** (interruttori, solo con il link, password, QR, gestisci classifica ed eventi).

### Classifica (Foglio Google)

- `classifica/Codice.gs` e `classifica/appsscript.json`: lo script dell'app web Google. Schede del Foglio:
  «Punteggi» (data, nickname, palleuro, pizze d'oro, livello, dove è arrivato, settimana, nascosto, codice partita,
  secondi di partita) ed «Eventi». Nessun segreto in questi file.
- Lo script controlla nickname (2–16 caratteri, parolacce, insulti, telefono, email), punteggi (1–1500, possibili
  nella durata della partita) e doppioni. Gli eventi si attivano e finiscono secondo l'ora di Google (ora italiana).
- Il codice di gestione (Togli/Rimetti ed eventi) è salvato nello script solo come impronta SHA-256,
  e sul telefono del titolare. Non è il codice GitHub.
- L'indirizzo dell'app web va in Area riservata › Gioco › Indirizzo della classifica.
- Quando cambia `Codice.gs`: in Apps Script incollare il nuovo codice, poi Esegui il deployment ›
  Gestisci deployment › modifica › Nuova versione (l'indirizzo resta lo stesso).

### Accesso all'Area riservata
La pagina di accesso mostra solo il campo del codice. La guida per creare un nuovo codice GitHub
e le impostazioni avanzate si vedono aprendo `admin.html?aiuto`.
