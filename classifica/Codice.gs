/**
 * Classifica del gioco «Laura, pedala!» — Pizzeria Pallone
 * App web di Google Apps Script collegata a un Foglio Google.
 *
 * Questo file è pubblico (sta nel repository del sito) e NON contiene segreti:
 * il codice di gestione del titolare è salvato solo come impronta (SHA-256)
 * nelle «Proprietà dello script», mai qui.
 *
 * Nessun dato personale: niente nome vero, telefono, email o IP (Apps Script
 * non passa l'IP allo script). Si salva solo il nome di gioco scelto da una lista.
 */

var FOGLIO = 'Punteggi';
var INTESTAZIONE = ['data', 'nome di gioco', 'incasso', 'scrigni', 'dove è arrivato', 'settimana', 'nascosto', 'codice partita', 'secondi di partita'];
var C = { data: 0, nome: 1, incasso: 2, scrigni: 3, dove: 4, settimana: 5, nascosto: 6, id: 7, secondi: 8 };
var DOVE = ['Centro', 'Mercato', 'Periferia', 'Pizzeria'];
var FUSO = 'Europe/Rome';

// Nomi di gioco: gli stessi della lista nel gioco (gioco/sito.js). Niente testo libero.
var NOMI = ['Cornicione', 'Mozzarella', 'Margherita', 'Basilico', 'Pomodoro', 'Panaro', 'Scrigno', 'Calzone', 'Crocchè', 'Frittatina',
  'Montanara', 'Cartone', 'Forno', 'Origano', 'Provola', 'Friariello', 'Rosmarino', 'Panuozzo', 'Bufala', 'Pallone'];
var AGGETTIVI = ['Volante', 'Ribelle', 'Veloce', 'Felice', 'Gigante', 'Fumante', 'Ruggente', 'Brillante', 'Elegante', 'Rombante',
  'Sfrecciante', 'Saltellante', 'Danzante', 'Croccante', 'Filante', 'Dorato', 'Galante', 'Instancabile', 'Imprendibile', 'Scattante'];

/* ------------------------------------------------------------------ */

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.azione === 'classifica') {
      if (!PropertiesService.getScriptProperties().getProperty('FOGLIO_ID')) {
        var lock = LockService.getScriptLock(); // il Foglio si crea una volta sola
        if (!lock.tryLock(10000)) return json_({ ok: false, errore: 'occupato' });
        try { foglio_(); } finally { lock.releaseLock(); }
      }
      return json_(classifica_());
    }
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
  // doppione: la stessa partita non si salva due volte (si risponde con la posizione già salvata)
  for (var i = 0; i < righe.length; i++) if (righe[i].id === b.id) return risposta_(righe, righe[i], true);
  // freno contro gli invii a raffica
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('invii') || 0);
  if (n >= 60) return { ok: false, errore: 'troppi' };
  cache.put('invii', String(n + 1), 600);
  if (cache.get('nome:' + b.nome)) return { ok: false, errore: 'troppi' };
  cache.put('nome:' + b.nome, '1', 20);

  var ora = new Date();
  var riga = { data: ora, nome: b.nome, incasso: b.incasso, scrigni: b.scrigni, dove: b.dove, settimana: settimana_(ora), nascosto: false, id: b.id, secondi: Math.round(b.secondi) };
  sh.appendRow([ora, riga.nome, riga.incasso, riga.scrigni, riga.dove, riga.settimana, '', riga.id, riga.secondi]);
  cache.remove('classifica');
  righe.push(riga);
  return risposta_(righe, riga, false);
}

// Regole: niente punteggi impossibili, anche in base alla durata della partita.
// t = secondi di gioco del turno (al massimo ~180), secondi = durata reale dall'avvio
function controlla_(b) {
  if (typeof b.id !== 'string' || !/^[a-z0-9]{16,40}$/.test(b.id)) return 'partita';
  if (!nomeValido_(b.nome)) return 'nome';
  if (typeof b.incasso !== 'number' || !isFinite(b.incasso) || b.incasso < 0.5 || b.incasso > 1500 || Math.round(b.incasso * 2) !== b.incasso * 2) return 'incasso';
  if (DOVE.indexOf(b.dove) < 0) return 'dove';
  if (typeof b.t !== 'number' || !isFinite(b.t) || b.t < 3 || b.t > 182) return 'tempo';
  if (typeof b.secondi !== 'number' || !isFinite(b.secondi) || b.secondi < b.t - 2 || b.secondi > 3 * 3600) return 'tempo';
  if (b.scrigni !== Math.floor(b.scrigni)) return 'scrigni';
  if (b.dove === 'Pizzeria') { if (b.scrigni < 1 || b.scrigni > 3 || b.t < 168) return 'scrigni'; }
  else if (b.scrigni !== 0) return 'scrigni';
  if (b.dove === 'Mercato' && b.t < 45) return 'tempo';
  if (b.dove === 'Periferia' && b.t < 95) return 'tempo';
  // al massimo una consegna piena ogni secondo e mezzo, più le pizze avanzate a fine turno
  if (b.incasso > 8 * b.t + 20) return 'incasso';
  return '';
}

function nomeValido_(s) {
  if (typeof s !== 'string') return false;
  var m = /^(\S+) (\S+) ([1-9][0-9]?)$/.exec(s);
  return !!m && NOMI.indexOf(m[1]) >= 0 && AGGETTIVI.indexOf(m[2]) >= 0;
}

/* --------------------------- classifica --------------------------- */

function classifica_() {
  var cache = CacheService.getScriptCache();
  var c = cache.get('classifica');
  if (c) return JSON.parse(c);
  var righe = righe_(foglio_());
  var sett = settimana_(new Date());
  var out = { ok: true, settimana: sett, liste: { settimana: primi_(ordina_(visibili_(righe, sett))), sempre: primi_(ordina_(visibili_(righe, ''))) } };
  cache.put('classifica', JSON.stringify(out), 30);
  return out;
}

function risposta_(righe, mia, gia) {
  var sett = settimana_(new Date());
  var ls = ordina_(visibili_(righe, sett)), la = ordina_(visibili_(righe, ''));
  var ps = mia.settimana === sett ? posizione_(ls, mia) : 0, pa = posizione_(la, mia);
  return {
    ok: true, gia: gia, settimana: sett, id: mia.id,
    posizione: { settimana: ps, sempre: pa },
    mia: pubblica_(mia),
    liste: { settimana: primi_(ls), sempre: primi_(la) }
  };
}

function visibili_(righe, sett) { return righe.filter(function (r) { return !r.nascosto && (!sett || r.settimana === sett); }); }
function ordina_(l) { return l.slice().sort(function (a, b) { return b.incasso - a.incasso || a.data - b.data; }); }
function posizione_(l, r) { for (var i = 0; i < l.length; i++) if (l[i].id === r.id) return i + 1; return 0; }
function primi_(l) { return l.slice(0, 10).map(function (r, i) { var o = pubblica_(r); o.pos = i + 1; return o; }); }
// solo quello che serve alla classifica: il codice partita serve al giocatore per riconoscere la sua riga
function pubblica_(r) {
  return { id: r.id, nome: r.nome, incasso: r.incasso, scrigni: r.scrigni, dove: r.dove, data: Utilities.formatDate(new Date(r.data), FUSO, 'dd/MM/yyyy') };
}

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

// Il codice di gestione si imposta una volta sola, dall'Area riservata, subito dopo il collegamento.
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
  if (typeof id !== 'string') return { ok: false, errore: 'partita' };
  var sh = foglio_();
  var ids = sh.getRange(2, C.id + 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (ids[i][0] === id) {
      sh.getRange(i + 2, C.nascosto + 1).setValue(si ? 'sì' : '');
      CacheService.getScriptCache().remove('classifica');
      return { ok: true, id: id, nascosto: si };
    }
  }
  return { ok: false, errore: 'non-trovata' };
}

/* ----------------------------- foglio ----------------------------- */

function foglio_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('FOGLIO_ID');
  var ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (x) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('Classifica «Laura, pedala!»');
    ss.setSpreadsheetTimeZone(FUSO);
    p.setProperty('FOGLIO_ID', ss.getId());
  }
  var sh = ss.getSheetByName(FOGLIO);
  if (!sh) {
    sh = ss.getSheets()[0];
    sh.setName(FOGLIO);
    sh.getRange(1, 1, 1, INTESTAZIONE.length).setValues([INTESTAZIONE]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function righe_(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, INTESTAZIONE.length).getValues().map(function (v) {
    return { data: new Date(v[C.data]), nome: String(v[C.nome]), incasso: Number(v[C.incasso]), scrigni: Number(v[C.scrigni]), dove: String(v[C.dove]),
      settimana: String(v[C.settimana]), nascosto: String(v[C.nascosto]).trim() !== '', id: String(v[C.id]), secondi: Number(v[C.secondi]) };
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
function prepara() { foglio_(); }
