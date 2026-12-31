/**
 * Classifica del gioco «Laura, pedala!» — Pizzeria Pallone
 * App web di Google Apps Script collegata a un Foglio Google.
 *
 * Questo file è pubblico (sta nel repository del sito) e NON contiene segreti:
 * il codice di gestione del titolare è salvato solo come impronta (SHA-256)
 * nelle «Proprietà dello script», mai qui.
 *
 * Nessun dato personale: niente nome vero, telefono, email o IP (Apps Script
 * non passa l'IP allo script). Si salva solo il nickname scelto dal giocatore,
 * dopo aver controllato lunghezza, parolacce e numeri di telefono.
 *
 * Schede del Foglio:
 *  - «Punteggi»: data, nickname, palleuro, pizze d'oro, livello, dove è arrivato, settimana, nascosto,
 *                codice partita, secondi di partita
 *  - «Eventi»:   codice, nome, inizio, fine, creato, eliminato
 * Le date si confrontano con l'orario di Google, mai con quello del telefono.
 */

var FOGLIO = 'Punteggi';
var FOGLIO_EVENTI = 'Eventi';
var INTESTAZIONE = ['data', 'nickname', 'palleuro', "pizze d'oro", 'livello', 'dove è arrivato', 'settimana', 'nascosto', 'codice partita', 'secondi di partita'];
var C = { data: 0, nome: 1, punti: 2, pizze: 3, livello: 4, dove: 5, settimana: 6, nascosto: 7, id: 8, secondi: 9 };
var INTESTAZIONE_EVENTI = ['codice', 'nome', 'inizio', 'fine', 'creato', 'eliminato'];
var DOVE = ['Centro', 'Mercato', 'Periferia', 'Camion', 'Pizzeria'];
var FUSO = 'Europe/Rome';
var MAX_PUNTI = 1500;

/* ------------------------------------------------------------------ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    preparaFoglio_();
    if (p.azione === 'classifica') return json_(classifica_());
    if (p.azione === 'posizione') return json_(posizione_(Number(p.punti)));
    return json_({ ok: true, servizio: 'classifica Laura, pedala!' });
  } catch (err) {
    return json_({ ok: false, errore: 'interno' });
  }
}

function doPost(e) {
  var b;
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return json_({ ok: false, errore: 'richiesta' }); }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: false, errore: 'occupato' });
  try {
    switch (b.azione) {
      case 'salva': return json_(salva_(b));
      case 'verifica': return json_(verifica_(b));
      case 'imposta': return json_(imposta_(b));
      case 'lista': return json_(gestione_(b, function () { return { ok: true, righe: lista_(), foglio: foglio_().getParent().getUrl() }; }));
      case 'togli': return json_(gestione_(b, function () { return nascondi_(b.id, true); }));
      case 'rimetti': return json_(gestione_(b, function () { return nascondi_(b.id, false); }));
      case 'azzera': return json_(gestione_(b, function () { return azzera_(); }));
      case 'eventi': return json_(gestione_(b, function () { return eventiAdmin_(); }));
      case 'evento-salva': return json_(gestione_(b, function () { return eventoSalva_(b); }));
      case 'evento-termina': return json_(gestione_(b, function () { return eventoTermina_(b.codiceEvento); }));
      case 'evento-elimina': return json_(gestione_(b, function () { return eventoElimina_(b.codiceEvento); }));
      default: return json_({ ok: false, errore: 'azione' });
    }
  } catch (err) {
    return json_({ ok: false, errore: 'interno' });
  } finally {
    lock.releaseLock();
  }
}

/* ---------------------------- punteggi ---------------------------- */

function salva_(b) {
  var v = controlla_(b);
  if (v) return { ok: false, errore: v };
  var sh = foglio_();
  var righe = righe_(sh);
  var ora = new Date();
  // doppione: la stessa partita (o lo stesso nickname con gli stessi punti da poco) non si salva due volte
  for (var i = 0; i < righe.length; i++) {
    var r = righe[i];
    if (r.id === b.id || (r.nome.toLowerCase() === b.nome.toLowerCase() && r.punti === b.punti && ora - r.data < 10 * 60 * 1000)) return risposta_(righe, r, true);
  }
  // freno contro gli invii a raffica
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('invii') || 0);
  if (n >= 60) return { ok: false, errore: 'Troppi salvataggi in questo momento: riprova tra qualche minuto.' };
  cache.put('invii', String(n + 1), 600);

  var riga = { data: ora, nome: b.nome, punti: b.punti, pizze: b.pizze, livello: b.livello, dove: b.dove, settimana: settimana_(ora), nascosto: false, id: b.id, secondi: Math.round(b.secondi || 0) };
  // l'apostrofo davanti fa restare testo il valore: il Foglio non lo trasforma in data, numero o formula
  sh.appendRow([ora, "'" + riga.nome, riga.punti, riga.pizze, "'" + riga.livello, riga.dove, "'" + riga.settimana, '', "'" + riga.id, riga.secondi]);
  cache.remove('classifica');
  righe.push(riga);
  return risposta_(righe, riga, false);
}

// Le frasi di errore le vede il giocatore: semplici e senza dettagli tecnici.
function controlla_(b) {
  if (typeof b.id !== 'string' || !/^[a-z0-9]{12,40}$/.test(b.id)) return 'Non sono riuscito a salvare: riprova.';
  var nv = nicknameNonValido_(b.nome);
  if (nv) return nv;
  b.nome = pulisci_(b.nome);
  if (typeof b.punti !== 'number' || !isFinite(b.punti) || b.punti !== Math.floor(b.punti) || b.punti < 1 || b.punti > MAX_PUNTI) return 'Questo punteggio non si può salvare.';
  if (b.pizze !== 0 && b.pizze !== 1 && b.pizze !== 2 && b.pizze !== 3) return 'Questo punteggio non si può salvare.';
  if (DOVE.indexOf(b.dove) < 0) return 'Questo punteggio non si può salvare.';
  if (b.pizze > 0 && b.dove !== 'Pizzeria') return 'Questo punteggio non si può salvare.';
  if (typeof b.livello !== 'string' || !/^[\p{L}' ’]{2,40}$/u.test(b.livello)) return 'Questo punteggio non si può salvare.';
  // durata della partita (misurata dal telefono): se c'è, i punti devono essere possibili in quel tempo
  if (b.secondi != null) {
    if (typeof b.secondi !== 'number' || !isFinite(b.secondi) || b.secondi < 0 || b.secondi > 3 * 3600) return 'Questo punteggio non si può salvare.';
    if (b.punti > 12 * b.secondi + 40) return 'Questo punteggio non si può salvare.';
    // la durata del turno non è fissa (circa 3 minuti, a volte meno o di più): si scarta solo l'impossibile
    if (b.dove === 'Pizzeria' && b.secondi < 90) return 'Questo punteggio non si può salvare.';
  }
  return '';
}

function pulisci_(s) {
  return String(s).normalize('NFC').replace(/[^\p{L}\p{N} '’._-]/gu, '').replace(/\s+/g, ' ').trim();
}

// Nickname: 2–16 caratteri, niente telefono/email/link, niente parolacce, bestemmie o insulti razzisti.
function nicknameNonValido_(s) {
  if (typeof s !== 'string') return 'Scrivi un nickname.';
  var n = pulisci_(s);
  if (n.length < 2) return 'Scrivi almeno due lettere.';
  if (n.length > 16) return 'Massimo 16 caratteri.';
  if (n !== String(s).normalize('NFC').replace(/\s+/g, ' ').trim()) return 'Usa solo lettere, numeri e spazi.';
  if ((n.match(/\d/g) || []).length > 4) return 'Niente numeri di telefono, basta un soprannome.';
  if (/(www|http|\.com|\.it|@)/i.test(String(s))) return 'Niente link o email, basta un soprannome.';
  if (volgare_(n)) return 'Questo nickname non va bene: scegline un altro.';
  return '';
}

// Confronta il nickname «ripulito» (accenti, numeri al posto delle lettere, lettere ripetute, spazi)
var RADICI = ['cazz', 'cazzo', 'minchi', 'fancul', 'vaffanc', 'stronz', 'puttan', 'troia', 'troie', 'merd', 'coglion', 'frocio', 'froci', 'frocett',
  'ricchion', 'culatton', 'bocchin', 'pompin', 'sborr', 'zoccol', 'mignott', 'inculat', 'segaiol', 'porcodio', 'porcoddio', 'diocan',
  'dioporc', 'diobo', 'porcamadon', 'madonnaputt', 'diomerd', 'cristodi', 'porcogiuda', 'bastard', 'handicappat', 'mongoloid', 'ritardat',
  'terron', 'zingar', 'nigg', 'negher', 'negrett', 'hitler', 'nazist', 'mussolin', 'fascist',
  'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'pussy', 'whore', 'slut', 'faggot', 'retard', 'porn', 'stupr', 'pedofil',
  'figadi', 'leccaculo', 'rottinculo', 'ciucciam', 'succhiam', 'sucamelo', 'sucami', 'kkk', 'isis', 'allahakbar'];
var PAROLE = ['culo', 'figa', 'fica', 'pene', 'ano', 'sesso', 'sex', 'tette', 'nazi', 'ss', 'pirla', 'cesso', 'deficiente', 'idiota', 'scemo',
  'negro', 'negra', 'negri', 'negre', 'muso', 'crucco', 'giudeo', 'sega', 'seghe', 'gnocca', 'dick', 'cock', 'rape', 'nigga'];
function semplifica_(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't')
    .replace(/[@]/g, 'a').replace(/[$]/g, 's').replace(/j/g, 'i').replace(/y/g, 'i');
}
function volgare_(n) {
  var t = semplifica_(n);
  var tutto = t.replace(/[^a-z]/g, '');
  var corto = tutto.replace(/(.)\1+/g, '$1');
  for (var i = 0; i < RADICI.length; i++) {
    var r = semplifica_(RADICI[i]), rc = r.replace(/(.)\1+/g, '$1');
    // le radici corte (es. «kkk», «nigg») si cercano solo così come sono: accorciate («k», «nig») bloccherebbero nomi innocui
    if (tutto.indexOf(r) >= 0 || (rc.length >= 4 && corto.indexOf(rc) >= 0)) return true;
  }
  var parole = t.split(/[^a-z]+/);
  for (var j = 0; j < parole.length; j++) {
    var w = parole[j].replace(/(.)\1+/g, '$1');
    if (!w) continue;
    for (var k = 0; k < PAROLE.length; k++) { var pw = semplifica_(PAROLE[k]).replace(/(.)\1+/g, '$1'); if (w === pw || w === pw + 'i' || w === pw + 'e') return true; }
  }
  return false;
}

/* --------------------------- classifica --------------------------- */

function classifica_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('classifica');
  if (c) return JSON.parse(c);
  var righe = righe_(foglio_());
  var ora = new Date();
  var sett = settimana_(ora);
  var ev = eventoAttivo_(ora);
  var out = {
    ok: true, settimana: sett,
    evento: ev ? { nome: ev.nome, inizio: iso_(ev.inizio), fine: iso_(ev.fine), fineTesto: testoData_(ev.fine) } : null,
    liste: {
      settimana: primi_(ordina_(visibili_(righe, sett))),
      sempre: primi_(ordina_(visibili_(righe, ''))),
      evento: ev ? primi_(ordina_(nelPeriodo_(righe, ev))) : []
    }
  };
  cache.put('classifica', JSON.stringify(out), 30);
  return out;
}

// Il posto che avrebbe questo punteggio: non salva niente.
function posizione_(punti) {
  if (!isFinite(punti) || punti < 1 || punti > MAX_PUNTI) return { ok: true, settimana: 0, sempre: 0 };
  var righe = righe_(foglio_());
  var ora = new Date();
  var ev = eventoAttivo_(ora);
  var prima = function (l) { var n = 1; for (var i = 0; i < l.length; i++) if (l[i].punti >= punti) n++; return n; };
  var out = { ok: true, sempre: prima(visibili_(righe, '')) };
  if (ev) { out.settimana = prima(nelPeriodo_(righe, ev)); out.evento = ev.nome; }
  else out.settimana = prima(visibili_(righe, settimana_(ora)));
  return out;
}

function risposta_(righe, mia, gia) {
  var ora = new Date();
  var sett = settimana_(ora);
  var ev = eventoAttivo_(ora);
  var ls = ordina_(visibili_(righe, sett)), la = ordina_(visibili_(righe, ''));
  var le = ev ? ordina_(nelPeriodo_(righe, ev)) : [];
  var out = {
    ok: true, gia: gia, id: mia.id,
    settimana: ev ? posizione2_(le, mia) : (mia.settimana === sett ? posizione2_(ls, mia) : 0),
    sempre: posizione2_(la, mia),
    mia: pubblica_(mia),
    liste: { settimana: primi_(ls), sempre: primi_(la), evento: primi_(le) },
    evInfo: ev ? { nome: ev.nome, fine: iso_(ev.fine), fineTesto: testoData_(ev.fine) } : null
  };
  if (ev) out.evento = ev.nome;
  return out;
}

function visibili_(righe, sett) { return righe.filter(function (r) { return !r.nascosto && (!sett || r.settimana === sett); }); }
function nelPeriodo_(righe, ev) { return righe.filter(function (r) { return !r.nascosto && r.data >= ev.inizio && r.data < ev.fine; }); }
function ordina_(l) { return l.slice().sort(function (a, b) { return b.punti - a.punti || a.data - b.data; }); }
function posizione2_(l, r) { for (var i = 0; i < l.length; i++) if (l[i].id === r.id) return i + 1; return 0; }
function primi_(l) { return l.slice(0, 10).map(function (r, i) { var o = pubblica_(r); o.pos = i + 1; return o; }); }
function pubblica_(r) {
  return { id: r.id, nome: r.nome, punti: r.punti, pizze: r.pizze, livello: r.livello, dove: r.dove, data: Utilities.formatDate(new Date(r.data), FUSO, 'dd/MM/yyyy') };
}

/* ----------------------------- eventi ----------------------------- */

function eventi_() {
  var sh = foglioEventi_();
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, INTESTAZIONE_EVENTI.length).getValues().map(function (v, i) {
    return { riga: i + 2, codice: String(v[0]), nome: String(v[1]), inizio: new Date(v[2]), fine: new Date(v[3]), eliminato: String(v[5]).trim() !== '' };
  }).filter(function (e) { return e.codice && !e.eliminato && !isNaN(e.inizio) && !isNaN(e.fine); });
}
function eventoAttivo_(ora) {
  var l = eventi_();
  for (var i = 0; i < l.length; i++) if (l[i].inizio <= ora && ora < l[i].fine) return l[i];
  return null;
}

function eventiAdmin_() {
  var ora = new Date();
  var righe = righe_(foglio_());
  var l = eventi_().sort(function (a, b) { return b.inizio - a.inizio; });
  var view = function (e) {
    return { codice: e.codice, nome: e.nome, inizio: locale_(e.inizio), fine: locale_(e.fine), inizioTesto: testoData_(e.inizio), fineTesto: testoData_(e.fine),
      stato: ora < e.inizio ? 'futuro' : ora < e.fine ? 'attivo' : 'finito' };
  };
  return {
    ok: true,
    eventi: l.filter(function (e) { return ora < e.fine; }).map(view),
    passati: l.filter(function (e) { return ora >= e.fine; }).map(function (e) { var o = view(e); o.classifica = primi_(ordina_(nelPeriodo_(righe, e))); return o; })
  };
}

// b: { codiceEvento (vuoto = nuovo), nome, inizio: 'yyyy-MM-ddTHH:mm', fine: 'yyyy-MM-ddTHH:mm' } in ora italiana
function eventoSalva_(b) {
  var nome = pulisci_(b.nome || '');
  if (nome.length < 2 || nome.length > 24) return { ok: false, errore: 'Il nome dell’evento deve avere da 2 a 24 caratteri.' };
  if (volgare_(nome)) return { ok: false, errore: 'Scegli un altro nome per l’evento.' };
  var ini = leggiData_(b.inizio), fin = leggiData_(b.fine);
  if (!ini || !fin) return { ok: false, errore: 'Controlla data e ora di inizio e di fine.' };
  if (fin <= ini) return { ok: false, errore: 'La fine deve venire dopo l’inizio.' };
  var ora = new Date();
  var l = eventi_();
  var vecchio = null;
  for (var i = 0; i < l.length; i++) if (l[i].codice === b.codiceEvento) vecchio = l[i];
  if (b.codiceEvento && !vecchio) return { ok: false, errore: 'Evento non trovato: aggiorna l’elenco.' };
  if (vecchio && vecchio.fine <= ora) return { ok: false, errore: 'Un evento finito non si può modificare.' };
  if (!vecchio && fin <= ora) return { ok: false, errore: 'La fine è già passata.' };
  for (var j = 0; j < l.length; j++) {
    var e = l[j];
    if (vecchio && e.codice === vecchio.codice) continue;
    if (ini < e.fine && e.inizio < fin) return { ok: false, errore: 'Si sovrappone a «' + e.nome + '» (' + testoData_(e.inizio) + ' – ' + testoData_(e.fine) + '). Un solo evento alla volta: cambia le date.' };
  }
  var sh = foglioEventi_();
  if (vecchio) sh.getRange(vecchio.riga, 2, 1, 3).setValues([["'" + nome, ini, fin]]);
  else sh.appendRow(["'" + codice_(), "'" + nome, ini, fin, ora, '']);
  CacheService.getScriptCache().remove('classifica');
  return eventiAdmin_();
}
function eventoTermina_(cod) {
  var ora = new Date(), l = eventi_();
  for (var i = 0; i < l.length; i++) if (l[i].codice === cod) {
    if (l[i].fine <= ora) return { ok: false, errore: 'L’evento è già finito.' };
    var sh = foglioEventi_();
    if (l[i].inizio > ora) sh.getRange(l[i].riga, 3, 1, 2).setValues([[ora, ora]]); // non ancora iniziato: si chiude subito, vuoto
    else sh.getRange(l[i].riga, 4).setValue(ora);
    CacheService.getScriptCache().remove('classifica');
    return eventiAdmin_();
  }
  return { ok: false, errore: 'Evento non trovato: aggiorna l’elenco.' };
}
// Eliminare toglie l'evento dagli elenchi; i punteggi restano (valgono per settimana e sempre).
function eventoElimina_(cod) {
  var l = eventi_();
  for (var i = 0; i < l.length; i++) if (l[i].codice === cod) {
    foglioEventi_().getRange(l[i].riga, 6).setValue(new Date());
    CacheService.getScriptCache().remove('classifica');
    return eventiAdmin_();
  }
  return { ok: false, errore: 'Evento non trovato: aggiorna l’elenco.' };
}

function leggiData_(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return null;
  try { var d = Utilities.parseDate(s, FUSO, "yyyy-MM-dd'T'HH:mm"); return isNaN(d) ? null : d; } catch (x) { return null; }
}
function locale_(d) { return Utilities.formatDate(d, FUSO, "yyyy-MM-dd'T'HH:mm"); }
function iso_(d) { return new Date(d).toISOString(); }
function testoData_(d) { return Utilities.formatDate(d, FUSO, "dd/MM 'alle' HH:mm"); }
function codice_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 16); }

/* ---------------------------- gestione ---------------------------- */

function gestione_(b, fai) {
  var p = PropertiesService.getScriptProperties();
  var h = p.getProperty('CODICE_HASH');
  if (!h) return { ok: false, errore: 'nessun-codice' };
  var cache = CacheService.getScriptCache();
  var errori = Number(cache.get('errori') || 0);
  if (errori >= 10) return { ok: false, errore: 'bloccato' };
  if (typeof b.codice !== 'string' || impronta_(b.codice) !== h) {
    cache.put('errori', String(errori + 1), 900);
    return { ok: false, errore: 'codice' };
  }
  return fai();
}

function verifica_(b) {
  var h = PropertiesService.getScriptProperties().getProperty('CODICE_HASH');
  if (!h) return { ok: false, errore: 'nessun-codice' };
  return gestione_(b, function () { return { ok: true }; });
}

// Il codice di gestione si imposta una volta sola, dall'Area riservata.
// Per azzerarlo: Apps Script › Impostazioni progetto › Proprietà dello script › elimina CODICE_HASH.
function imposta_(b) {
  var p = PropertiesService.getScriptProperties();
  if (p.getProperty('CODICE_HASH')) return { ok: false, errore: 'gia-impostato' };
  if (typeof b.codice !== 'string' || b.codice.length < 8 || b.codice.length > 100) return { ok: false, errore: 'codice-corto' };
  p.setProperty('CODICE_HASH', impronta_(b.codice));
  return { ok: true };
}

function lista_() {
  return righe_(foglio_()).sort(function (a, b) { return b.data - a.data; }).slice(0, 300).map(function (r) {
    var o = pubblica_(r); o.nascosto = r.nascosto; o.settimana = r.settimana; return o;
  });
}

// Togli e Rimetti non cancellano mai: cambiano solo la colonna «nascosto».
function nascondi_(id, si) {
  if (typeof id !== 'string') return { ok: false, errore: 'non-trovata' };
  var sh = foglio_();
  var ids = sh.getRange(2, C.id + 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === id) {
      sh.getRange(i + 2, C.nascosto + 1).setValue(si ? 'sì' : '');
      CacheService.getScriptCache().remove('classifica');
      return { ok: true, id: id, nascosto: si };
    }
  }
  return { ok: false, errore: 'non-trovata' };
}

// Azzera: svuota la tabella dei punteggi. Prima ne mette una copia in una scheda «Archivio …»
// dello stesso Foglio (la si può eliminare a mano quando non serve più).
function azzera_() {
  var sh = foglio_();
  var n = sh.getLastRow() - 1;
  if (n < 1) return { ok: true, tolti: 0 };
  var valori = sh.getRange(1, 1, n + 1, INTESTAZIONE.length).getValues();
  var nome = 'Archivio ' + Utilities.formatDate(new Date(), FUSO, 'dd-MM-yyyy HH.mm');
  var ss = libro_();
  var arch = ss.getSheetByName(nome) || ss.insertSheet(nome);
  arch.getRange(1, 1, valori.length, INTESTAZIONE.length).setValues(valori);
  sh.deleteRows(2, n);
  CacheService.getScriptCache().remove('classifica');
  return { ok: true, tolti: n, archivio: nome };
}

/* ----------------------------- foglio ----------------------------- */

function preparaFoglio_() {
  if (PropertiesService.getScriptProperties().getProperty('FOGLIO_ID')) return;
  var lock = LockService.getScriptLock(); // il Foglio si crea una volta sola
  if (!lock.tryLock(10000)) return;
  try { foglio_(); } finally { lock.releaseLock(); }
}

function libro_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('FOGLIO_ID');
  var ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Classifica «Laura, pedala!»');
    ss.setSpreadsheetTimeZone(FUSO);
    p.setProperty('FOGLIO_ID', ss.getId());
  }
  return ss;
}

function foglio_() {
  var ss = libro_();
  var sh = ss.getSheetByName(FOGLIO);
  if (!sh) { sh = ss.getSheets()[0]; sh.setName(FOGLIO); }
  // intestazione: si scrive (o si aggiorna) solo se il foglio non ha ancora punteggi
  var testa = sh.getRange(1, 1, 1, INTESTAZIONE.length).getValues()[0].join('|');
  if (testa !== INTESTAZIONE.join('|') && sh.getLastRow() <= 1) {
    sh.getRange(1, 1, 1, INTESTAZIONE.length).setValues([INTESTAZIONE]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function foglioEventi_() {
  var ss = libro_();
  var sh = ss.getSheetByName(FOGLIO_EVENTI);
  if (!sh) {
    sh = ss.insertSheet(FOGLIO_EVENTI);
    sh.getRange(1, 1, 1, INTESTAZIONE_EVENTI.length).setValues([INTESTAZIONE_EVENTI]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function righe_(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, INTESTAZIONE.length).getValues().map(function (v) {
    return { data: new Date(v[C.data]), nome: String(v[C.nome]), punti: Number(v[C.punti]), pizze: Number(v[C.pizze]) || 0, livello: String(v[C.livello]),
      dove: String(v[C.dove]), settimana: settimana_(new Date(v[C.data])), nascosto: String(v[C.nascosto]).trim() !== '', id: String(v[C.id]), secondi: Number(v[C.secondi]) };
  }).filter(function (r) { return r.id; });
}

// Settimana: data del lunedì (ora italiana), es. «2026-12-28». La classifica settimanale riparte il lunedì.
function settimana_(d) {
  var ymd = Utilities.formatDate(d, FUSO, 'yyyy-MM-dd').split('-').map(Number);
  var gs = Number(Utilities.formatDate(d, FUSO, 'u')); // 1 = lunedì … 7 = domenica
  var lun = new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2] - (gs - 1)));
  return Utilities.formatDate(lun, 'UTC', 'yyyy-MM-dd');
}

function impronta_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'pallone|' + s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Da eseguire una volta dall'editor (▶ Esegui) se serve: crea il Foglio e chiede i permessi.
function prepara() { foglio_(); foglioEventi_(); }
