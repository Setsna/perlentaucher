/* ==========================================================
   Kleiner Test für den Lehrerbereich (js/lehrer.js), ohne Browser
   und ohne Anmeldung:

     node tools/test/lehrer-test.js

   lehrer.js ist ein geschlossener Block ohne Ausgänge. Der Test
   schneidet deshalb einzelne Funktionen als Text heraus und lässt
   sie gegen eine nachgebaute Datenbank laufen. Die echte Datenbank
   wird nie berührt.

   Geprüft wird nur, was mit den Ständen der anderen Plattformen
   (zs_stand Zahlenschwarm, fp_stand Flaschenpost, ra_stand Riff-Akten, sw_stand Seesternwerkstatt, kr_stand KI-Korallenriff, cb_stand Chancenbucht, lu_stand Leuchtturmuhr, kw_stand Kieselwaage, wg_stand Walgesang, ze_stand Zeitenstrom, sa_stand Satzwerft, an_stand Abyss of Numbers) zu tun hat:
   Sicherung, Auskunft, Kind löschen, Zurücksetzen.
   Dazu der erzeugte Text der Kinderzeile (vier Knöpfe) und des Felds
   „Zurücksetzen“ (Plattform-Knöpfe).
   Seit v72 auch die Navigation in zwei Ebenen (BEREICHE): Startzustand,
   Bereich und Reiter wählen, jeder alte Reiter erreichbar.
   Seit v73 der Bereich Abyss of Numbers: Einträge, Zeichnen mit esc(),
   Sortieren, Ansicht „Kind“, Download ohne Namen ab drei Kindern je
   Klassenstufe, dazu ein Lauf mit dem echten Berichtsmodul aus dem
   Nachbarordner „Abyss of Numbers“ (fehlt er, wird das übersprungen).
   Seit v76 das Protokoll (Einträge bei jeder Aktion, Auskunft, Sicherung,
   Zurückspielen ohne protokoll), die Reiter Datenpanne und Löschroutine
   und ein Textvergleich mit firebase/firestore.rules.beispiel (Aktionen,
   Sperre in den zwölf Ständen).
   NICHT geprüft: die Seite selbst, Klicks, Nachfragen, Anmeldung,
   die echten Firestore-Regeln (dafür der Regelsimulator der Konsole).
   ========================================================== */
'use strict';
var fs = require('fs');
var path = require('path');
var quelle = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'lehrer.js'), 'utf8');

// Schneidet "function name(...) { ... }" heraus (Klammern gezählt).
function funktion(name) {
  var start = quelle.indexOf('  function ' + name + '(');
  if (start < 0) throw new Error('Funktion fehlt in lehrer.js: ' + name);
  var i = quelle.indexOf('{', start), tiefe = 0;
  for (; i < quelle.length; i++) {
    if (quelle[i] === '{') tiefe++;
    if (quelle[i] === '}') { tiefe--; if (tiefe === 0) return quelle.slice(start, i + 1); }
  }
  throw new Error('Ende nicht gefunden: ' + name);
}
var sammlungenZeile = (quelle.match(/^\s*var SAMMLUNGEN = \[.*\];$/m) || [])[0];
if (!sammlungenZeile) throw new Error('SAMMLUNGEN fehlt in lehrer.js');
var plattformenZeile = (quelle.match(/^\s*var PLATTFORMEN = \[.*\];$/m) || [])[0];
if (!plattformenZeile) throw new Error('PLATTFORMEN fehlt in lehrer.js (muss eine Zeile sein)');
// Nur-Freigabe-Plattformen (ohne Sammlung, z. B. Seepferdchen-Schach) samt freigabeListe().
var nurFreigabeZeile = (quelle.match(/^\s*var NUR_FREIGABE = \[.*\];$/m) || [])[0];
if (!nurFreigabeZeile) throw new Error('NUR_FREIGABE fehlt in lehrer.js (muss eine Zeile sein)');
nurFreigabeZeile += '\n' + funktion('freigabeListe');

// ---------- nachgebaute Datenbank ----------
function attrappe(inhalt) {
  var log = [];
  function dok(c, id) {
    return {
      c: c, id: id,
      get: function () {
        var d = (inhalt[c] || {})[id];
        return Promise.resolve({ exists: d !== undefined, id: id, data: function () { return d; } });
      },
      delete: function () {
        log.push('delete ' + c + '/' + id);
        if (inhalt[c]) delete inhalt[c][id];
        return Promise.resolve();
      }
    };
  }
  function schnappschuss(c, filter) {
    var ids = Object.keys(inhalt[c] || {}).filter(filter || function () { return true; });
    return { forEach: function (f) {
      ids.forEach(function (id) {
        f({ id: id, ref: dok(c, id), data: function () { return inhalt[c][id]; } });
      });
    } };
  }
  return {
    log: log,
    collection: function (c) {
      return {
        doc: function (id) { return dok(c, id); },
        get: function () {
          if (inhalt.__gesperrt && inhalt.__gesperrt.indexOf(c) >= 0) return Promise.reject({ code: 'permission-denied', message: 'nein' });
          return Promise.resolve(schnappschuss(c));
        },
        add: function (d) {
          if (inhalt.__gesperrt && inhalt.__gesperrt.indexOf(c) >= 0) return Promise.reject({ code: 'permission-denied', message: 'nein' });
          inhalt[c] = inhalt[c] || {};
          var id = 'auto' + (Object.keys(inhalt[c]).length + 1);
          inhalt[c][id] = d;
          log.push('add ' + c + '/' + id);
          return Promise.resolve({ id: id });
        },
        where: function (feld, op, wert) {
          return { get: function () {
            if (inhalt.__gesperrt && inhalt.__gesperrt.indexOf(c) >= 0) return Promise.reject({ code: 'permission-denied', message: 'nein' });
            return Promise.resolve(schnappschuss(c, function (id) {
              var v = inhalt[c][id][feld];
              return op === 'array-contains' ? Array.isArray(v) && v.indexOf(wert) >= 0 : v === wert;
            }));
          } };
        }
      };
    },
    batch: function () {
      var vor = [];
      var setzen = [];
      return {
        delete: function (ref) { vor.push(ref); },
        set: function (ref, d) { setzen.push({ ref: ref, d: d }); },
        commit: function () {
          if (vor.length) log.push('paket ' + vor.map(function (r) { return r.c + '/' + r.id; }).join(' '));
          if (setzen.length) log.push('schreibe ' + setzen.map(function (s) { return s.ref.c + '/' + s.ref.id; }).join(' '));
          vor.forEach(function (r) { if (inhalt[r.c]) delete inhalt[r.c][r.id]; });
          setzen.forEach(function (s) { inhalt[s.ref.c] = inhalt[s.ref.c] || {}; inhalt[s.ref.c][s.ref.id] = s.d; });
          return Promise.resolve();
        }
      };
    }
  };
}

// Baut die herausgeschnittenen Funktionen mit eigener Umgebung zusammen.
function bauen(db, kinder, um) {
  var koerper = sammlungenZeile + '\n' + plattformenZeile + '\n' +
    'var protokoll = { stand: "neu" }, nutzer = { email: "lehrkraft@example.com" };\n' +
    'var firebase = { firestore: { FieldValue: { serverTimestamp: function () { return "SERVERZEIT"; } } } };\n' +
    'function zeichnen() {}\nfunction meldeJetzt(t, a) { melde(t, a); zeichnen(); }\n' +
    ['plattformNamen', 'sicherungPruefen', 'alleHolen', 'auskunft', 'kindLoeschen', 'standLoeschen',
     'zahl', 'protokollDaten', 'protokolliere', 'protokollWarnung', 'meldeMitProtokoll', 'zeitMs'].map(funktion).join('\n') +
    '\nreturn { SAMMLUNGEN: SAMMLUNGEN, PLATTFORMEN: PLATTFORMEN, sicherungPruefen: sicherungPruefen, alleHolen: alleHolen,' +
    ' auskunft: auskunft, kindLoeschen: kindLoeschen, standLoeschen: standLoeschen, protokolliere: protokolliere,' +
    ' zsStandLoeschen: function (id) { return standLoeschen(\'zs_stand\', id); } };';
  return new Function('db', 'kinder', 'melde', 'esc', 'alsDateiSichern', 'heuteFuerDateiname', koerper)(
    db, kinder, um.melde, function (s) { return String(s); }, um.alsDateiSichern,
    function () { return '2026-01-01'; });
}

var gut = 0, schlecht = 0;
function pruefe(name, ok) {
  if (ok) gut++; else schlecht++;
  console.log((ok ? 'ok     ' : 'FEHLER ') + name);
}
function warte() { return new Promise(function (r) { setTimeout(r, 20); }); }

function frisch() {
  return {
    kinder: { aaaa1111: { vorname: 'Mila' }, bbbb2222: { vorname: 'Tom' } },
    fortschritt: { aaaa1111: { xp: 5 }, bbbb2222: { xp: 7 } },
    bilder: { aaaa1111_1: { code: 'aaaa1111' }, bbbb2222_1: { code: 'bbbb2222' } },
    zs_stand: { aaaa1111: { klasse: 3, aufgaben: {}, schwarm: {}, stempel: {}, zeit: {}, geaendert: 1 },
                bbbb2222: { klasse: 4, aufgaben: {}, schwarm: {}, stempel: {}, zeit: {}, geaendert: 2 } },
    fp_stand: { aaaa1111: { stationen: { 'wer-1': { fertig: 5 } }, stempel: { 'wer-1': 5 }, zeit: {}, kannIch: {}, angelegt: 1, geaendert: 5 },
                bbbb2222: { stationen: {}, stempel: {}, zeit: {}, kannIch: {}, angelegt: 2, geaendert: 2 } },
    ra_stand: { aaaa1111: { erledigt: { demo: 7 }, stempel: { demo: 7 }, zeit: { demo: 60 }, eintraege: {}, abzeichen: 'qualle', angelegt: 1, geaendert: 7 },
                bbbb2222: { erledigt: {}, stempel: {}, zeit: {}, eintraege: {}, abzeichen: '', angelegt: 2, geaendert: 2 } },
    sw_stand: { aaaa1111: { tangram: { geloest: { 'wal:knifflig': 9 } }, spiegeln: { runden: { leicht: 1 } }, band: { runden: {} }, stempel: { 'spiegeln:leicht': 9 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { tangram: { geloest: {} }, spiegeln: { runden: {} }, band: { runden: {} }, stempel: {}, angelegt: 2, geaendert: 2 } },
    kr_stand: { aaaa1111: { done: { a1: 2 }, stempel: { a1: 9 }, zeit: { a1: 300 }, ziele: { 'm1-0': 'kann' }, angelegt: 1, geaendert: 9 },
                bbbb2222: { done: {}, stempel: {}, zeit: {}, ziele: {}, angelegt: 2, geaendert: 2 } },
    cb_stand: { aaaa1111: { stempel: { 'muenze:leicht': 9 }, runden: { 'muenze:leicht': 6 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { stempel: {}, runden: {}, angelegt: 2, geaendert: 2 } },
    lu_stand: { aaaa1111: { stempel: { 'uhr:leicht': 9 }, runden: { 'uhr:leicht': 4 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { stempel: {}, runden: {}, angelegt: 2, geaendert: 2 } },
    kw_stand: { aaaa1111: { stempel: { 'gramm:leicht': 9 }, runden: { 'gramm:leicht': 5 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { stempel: {}, runden: {}, angelegt: 2, geaendert: 2 } },
    wg_stand: { aaaa1111: { stempel: { 'vorne:leicht': 9 }, runden: { 'vorne:leicht': 7 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { stempel: {}, runden: {}, angelegt: 2, geaendert: 2 } },
    ze_stand: { aaaa1111: { stempel: { 'erkennen:leicht': 9 }, runden: { 'erkennen:leicht': 8 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { stempel: {}, runden: {}, angelegt: 2, geaendert: 2 } },
    sa_stand: { aaaa1111: { stempel: { 'umstellen:leicht': 9 }, runden: { 'umstellen:leicht': 6 }, angelegt: 1, geaendert: 9 },
                bbbb2222: { stempel: {}, runden: {}, angelegt: 2, geaendert: 2 } },
    an_stand: { aaaa1111: { spielstand: '{"stufe":4}', angelegt: 1, geaendert: 9 },
                bbbb2222: { spielstand: '', angelegt: 2, geaendert: 2 } },
    ra_faelle: { demo: { titel: 'Akte', nr: 1 } },
    ra_loesungen: { demo: { aufgaben: {} } }
  };
}
var kinderListe = [{ id: 'aaaa1111', vorname: 'Mila' }, { id: 'bbbb2222', vorname: 'Tom' }];

(async function () {
  var inhalt, db, datei, meldungen, L;
  function neu() {
    inhalt = frisch(); db = attrappe(inhalt); datei = null; meldungen = [];
    L = bauen(db, kinderListe, {
      melde: function (t) { meldungen.push(t); },
      alsDateiSichern: function (name, text) { datei = { name: name, daten: JSON.parse(text) }; return true; }
    });
  }

  // ---- Sicherung ----
  neu();
  pruefe('SAMMLUNGEN enthält zs_stand', L.SAMMLUNGEN.indexOf('zs_stand') >= 0);
  pruefe('SAMMLUNGEN enthält fp_stand', L.SAMMLUNGEN.indexOf('fp_stand') >= 0);
  pruefe('SAMMLUNGEN enthält ra_stand, ra_faelle und ra_loesungen',
    ['ra_stand', 'ra_faelle', 'ra_loesungen'].every(function (c) { return L.SAMMLUNGEN.indexOf(c) >= 0; }));
  pruefe('PLATTFORMEN enthält ra_stand, aber nicht die Akten',
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'ra_stand' && pf.name === 'Riff-Akten'; }) &&
    !L.PLATTFORMEN.some(function (pf) { return /^ra_(faelle|loesungen)$/.test(pf.sammlung); }));
  pruefe('jede Plattform steht auch in SAMMLUNGEN (Sicherung)',
    L.PLATTFORMEN.every(function (pf) { return L.SAMMLUNGEN.indexOf(pf.sammlung) >= 0; }));
  var alles = await L.alleHolen(true);
  pruefe('Sicherung holt zs_stand mit beiden Kindern',
    alles.zs_stand && Object.keys(alles.zs_stand).length === 2 && alles.zs_stand.aaaa1111.klasse === 3);
  var ohneBilder = await L.alleHolen(false);
  pruefe('Sicherung ohne Bilder enthält zs_stand trotzdem', !!ohneBilder.zs_stand && ohneBilder.bilder === undefined);
  pruefe('Sicherung holt ra_stand und die Akten',
    alles.ra_stand && alles.ra_stand.aaaa1111.stempel.demo === 7 && alles.ra_faelle && alles.ra_faelle.demo && alles.ra_loesungen && alles.ra_loesungen.demo);
  pruefe('Sicherung holt fp_stand mit beiden Kindern',
    alles.fp_stand && Object.keys(alles.fp_stand).length === 2 && alles.fp_stand.aaaa1111.stempel['wer-1'] === 5);

  var paket = { format: 'perlentaucher-sicherung', version: 1, daten: alles };
  pruefe('Sicherung mit zs_stand wird angenommen', L.sicherungPruefen(paket) === null);
  var alt = { format: 'perlentaucher-sicherung', version: 1,
              daten: { kinder: inhalt.kinder, fortschritt: inhalt.fortschritt } };
  pruefe('alte Sicherung ohne zs_stand wird angenommen', L.sicherungPruefen(alt) === null);
  pruefe('fp_stand als Liste wird abgelehnt',
    /Fehlerhafter Eintrag/.test(L.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { fp_stand: [] } }) || ''));
  pruefe('fremder Bereich wird abgelehnt',
    /Unbekannter Bereich/.test(L.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { zs_fremd: {} } }) || ''));
  pruefe('zs_stand als Liste wird abgelehnt',
    /Fehlerhafter Eintrag/.test(L.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { zs_stand: [] } }) || ''));
  pruefe('zs_stand-Eintrag, der kein Datensatz ist, wird abgelehnt',
    /Fehlerhafter Eintrag/.test(L.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { zs_stand: { aaaa1111: 'x' } } }) || ''));
  pruefe('zs_stand-Kennung mit Schrägstrich wird abgelehnt',
    /Fehlerhafter Eintrag/.test(L.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { zs_stand: { 'a/b': {} } } }) || ''));

  // ---- Auskunft ----
  neu();
  L.auskunft('aaaa1111'); await warte();
  pruefe('Auskunft enthält den Abschnitt zahlenschwarm',
    datei && datei.daten.zahlenschwarm && datei.daten.zahlenschwarm.klasse === 3);
  pruefe('Auskunft enthält weiter Kind, Fortschritt, Bilder',
    datei && datei.daten.kind.vorname === 'Mila' && datei.daten.fortschritt.xp === 5 && datei.daten.bilder.length === 1);
  pruefe('Hinweis nennt beide Plattformen',
    datei && /Perlentaucher/.test(datei.daten.hinweis) && /Zahlenschwarm/.test(datei.daten.hinweis));
  pruefe('Auskunft enthält den Abschnitt flaschenpost',
    datei && datei.daten.flaschenpost && datei.daten.flaschenpost.stempel['wer-1'] === 5);
  pruefe('Hinweis nennt die Flaschenpost und dass Einträge nur auf dem Gerät liegen',
    datei && /Flaschenpost/.test(datei.daten.hinweis) && /nur auf den Geräten/.test(datei.daten.hinweis));
  pruefe('Meldung nennt beide Stände', /, Zahlenschwarm-Stand, Flaschenpost-Stand, Riff-Akten-Stand, Seesternwerkstatt-Stand, KI-Korallenriff-Stand, Chancenbucht-Stand, Leuchtturmuhr-Stand, Kieselwaage-Stand, Walgesang-Stand, Zeitenstrom-Stand, Satzwerft-Stand, Abyss of Numbers-Stand\.$/.test(meldungen[meldungen.length - 1]));
  pruefe('Auskunft enthält den Chancenbucht-Stand', datei && datei.daten.chancenbucht && datei.daten.chancenbucht.runden['muenze:leicht'] === 6);
  pruefe('Auskunft enthält den Leuchtturmuhr-Stand', datei && datei.daten.leuchtturmuhr && datei.daten.leuchtturmuhr.runden['uhr:leicht'] === 4);
  pruefe('Auskunft enthält den Kieselwaage-Stand', datei && datei.daten.kieselwaage && datei.daten.kieselwaage.runden['gramm:leicht'] === 5);
  pruefe('Auskunft enthält den Walgesang-Stand', datei && datei.daten.walgesang && datei.daten.walgesang.runden['vorne:leicht'] === 7);
  pruefe('Auskunft enthält den Zeitenstrom-Stand', datei && datei.daten.zeitenstrom && datei.daten.zeitenstrom.runden['erkennen:leicht'] === 8);
  pruefe('Auskunft enthält den Satzwerft-Stand', datei && datei.daten.satzwerft && datei.daten.satzwerft.runden['umstellen:leicht'] === 6);
  pruefe('Auskunft enthält den Abyss-Spielstand als Text', datei && datei.daten.abyss && datei.daten.abyss.spielstand === '{"stufe":4}');
  pruefe('Auskunft enthält den Korallenriff-Stand ohne Einträge, Hinweis nennt das Riff',
    datei && datei.daten.korallenriff && datei.daten.korallenriff.done.a1 === 2 && !('eintraege' in datei.daten.korallenriff) &&
    /KI-Korallenriff liegen nur auf den Geräten/.test(datei.daten.hinweis));
  pruefe('Auskunft hat nichts gelöscht (nur den Protokolleintrag angelegt)', db.log.join() === 'add protokoll/auto1');

  neu(); delete inhalt.zs_stand.aaaa1111;
  L.auskunft('aaaa1111'); await warte();
  pruefe('ohne Stand: zahlenschwarm ist null',
    datei && datei.daten.zahlenschwarm === null && 'zahlenschwarm' in datei.daten);
  pruefe('ohne Stand: Meldung sagt kein Zahlenschwarm-Stand',
    /kein Zahlenschwarm-Stand, Flaschenpost-Stand, Riff-Akten-Stand, Seesternwerkstatt-Stand, KI-Korallenriff-Stand, Chancenbucht-Stand, Leuchtturmuhr-Stand, Kieselwaage-Stand, Walgesang-Stand, Zeitenstrom-Stand, Satzwerft-Stand, Abyss of Numbers-Stand\.$/.test(meldungen[meldungen.length - 1]));
  neu(); delete inhalt.fp_stand.aaaa1111;
  L.auskunft('aaaa1111'); await warte();
  pruefe('ohne Flaschenpost-Stand: flaschenpost ist null',
    datei && datei.daten.flaschenpost === null && 'flaschenpost' in datei.daten);

  // ---- Kind löschen ----
  neu();
  var n = await L.kindLoeschen('aaaa1111');
  pruefe('Löschen entfernt kinder, fortschritt, bilder, zs_stand und fp_stand des Kindes',
    n.bilder === 1 && n.dokumente === 15 && !inhalt.kinder.aaaa1111 && !inhalt.fortschritt.aaaa1111 &&
    !inhalt.bilder.aaaa1111_1 && !inhalt.zs_stand.aaaa1111 && !inhalt.fp_stand.aaaa1111 && !inhalt.ra_stand.aaaa1111 && !inhalt.sw_stand.aaaa1111 && !!inhalt.sw_stand.bbbb2222 && !inhalt.kr_stand.aaaa1111 && !!inhalt.kr_stand.bbbb2222 && !inhalt.cb_stand.aaaa1111 && !!inhalt.cb_stand.bbbb2222 && !inhalt.lu_stand.aaaa1111 && !!inhalt.lu_stand.bbbb2222 && !inhalt.kw_stand.aaaa1111 && !!inhalt.kw_stand.bbbb2222 && !inhalt.wg_stand.aaaa1111 && !!inhalt.wg_stand.bbbb2222 && !inhalt.ze_stand.aaaa1111 && !!inhalt.ze_stand.bbbb2222 && !inhalt.sa_stand.aaaa1111 && !!inhalt.sa_stand.bbbb2222 && !inhalt.an_stand.aaaa1111 && !!inhalt.an_stand.bbbb2222 &&
    !!inhalt.ra_faelle.demo && !!inhalt.ra_loesungen.demo);
  pruefe('Löschen lässt das andere Kind unberührt',
    !!inhalt.kinder.bbbb2222 && !!inhalt.fortschritt.bbbb2222 && !!inhalt.bilder.bbbb2222_1 &&
    !!inhalt.zs_stand.bbbb2222 && !!inhalt.fp_stand.bbbb2222);
  pruefe('zs_stand und fp_stand gehen im letzten Paket mit fortschritt und kinder weg',
    db.log[db.log.length - 1] === 'paket fortschritt/aaaa1111 zs_stand/aaaa1111 fp_stand/aaaa1111 ra_stand/aaaa1111 sw_stand/aaaa1111 kr_stand/aaaa1111 cb_stand/aaaa1111 lu_stand/aaaa1111 kw_stand/aaaa1111 wg_stand/aaaa1111 ze_stand/aaaa1111 sa_stand/aaaa1111 an_stand/aaaa1111 kinder/aaaa1111');

  // ---- Zahlenschwarm zurücksetzen ----
  neu();
  var gab = await L.zsStandLoeschen('aaaa1111');
  pruefe('Zurücksetzen löscht zs_stand des Kindes', gab === true && !inhalt.zs_stand.aaaa1111);
  pruefe('Zurücksetzen löscht sonst nichts',
    db.log.length === 1 && db.log[0] === 'delete zs_stand/aaaa1111' &&
    !!inhalt.kinder.aaaa1111 && !!inhalt.fortschritt.aaaa1111 && !!inhalt.bilder.aaaa1111_1 && !!inhalt.zs_stand.bbbb2222);
  var nochmal = await L.zsStandLoeschen('aaaa1111');
  pruefe('Zurücksetzen ohne Stand meldet false und löscht nichts', nochmal === false && db.log.length === 1);

  // ---- Flaschenpost zurücksetzen ----
  neu();
  var fp = await L.standLoeschen('fp_stand', 'aaaa1111');
  pruefe('Flaschenpost zurücksetzen löscht nur fp_stand des Kindes',
    fp === true && db.log.length === 1 && db.log[0] === 'delete fp_stand/aaaa1111' &&
    !!inhalt.zs_stand.aaaa1111 && !!inhalt.fortschritt.aaaa1111 && !!inhalt.fp_stand.bbbb2222);
  neu();
  var ra = await L.standLoeschen('ra_stand', 'aaaa1111');
  pruefe('Riff-Akten zurücksetzen löscht nur ra_stand des Kindes, die Akten bleiben',
    ra === true && db.log.length === 1 && db.log[0] === 'delete ra_stand/aaaa1111' &&
    !!inhalt.ra_stand.bbbb2222 && !!inhalt.ra_faelle.demo && !!inhalt.fp_stand.aaaa1111);
  neu();
  var sw = await L.standLoeschen('sw_stand', 'aaaa1111');
  pruefe('Seesternwerkstatt zurücksetzen löscht nur sw_stand des Kindes',
    sw === true && db.log.length === 1 && db.log[0] === 'delete sw_stand/aaaa1111' && !!inhalt.sw_stand.bbbb2222 && !!inhalt.ra_stand.aaaa1111);
  pruefe('Sicherung holt sw_stand mit beiden Kindern', L.SAMMLUNGEN.indexOf('sw_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'sw_stand' && pf.name === 'Seesternwerkstatt' && pf.schluessel === 'seesternwerkstatt'; }));
  neu();
  var kr = await L.standLoeschen('kr_stand', 'aaaa1111');
  pruefe('KI-Korallenriff zurücksetzen löscht nur kr_stand des Kindes',
    kr === true && db.log.length === 1 && db.log[0] === 'delete kr_stand/aaaa1111' && !!inhalt.kr_stand.bbbb2222 && !!inhalt.sw_stand.aaaa1111);
  neu();
  var cbz = await L.standLoeschen('cb_stand', 'aaaa1111');
  pruefe('Chancenbucht zurücksetzen löscht nur cb_stand des Kindes',
    cbz === true && db.log.length === 1 && db.log[0] === 'delete cb_stand/aaaa1111' && !!inhalt.cb_stand.bbbb2222 && !!inhalt.kr_stand.aaaa1111);
  pruefe('Sicherung holt cb_stand, Plattform heißt Chancenbucht', L.SAMMLUNGEN.indexOf('cb_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'cb_stand' && pf.name === 'Chancenbucht' && pf.schluessel === 'chancenbucht'; }));
  neu();
  var luz = await L.standLoeschen('lu_stand', 'aaaa1111');
  pruefe('Leuchtturmuhr zurücksetzen löscht nur lu_stand des Kindes',
    luz === true && db.log.length === 1 && db.log[0] === 'delete lu_stand/aaaa1111' && !!inhalt.lu_stand.bbbb2222 && !!inhalt.cb_stand.aaaa1111);
  pruefe('Sicherung holt lu_stand, Plattform heißt Leuchtturmuhr', L.SAMMLUNGEN.indexOf('lu_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'lu_stand' && pf.name === 'Leuchtturmuhr' && pf.schluessel === 'leuchtturmuhr'; }));
  neu();
  var kwz = await L.standLoeschen('kw_stand', 'aaaa1111');
  pruefe('Kieselwaage zurücksetzen löscht nur kw_stand des Kindes',
    kwz === true && db.log.length === 1 && db.log[0] === 'delete kw_stand/aaaa1111' && !!inhalt.kw_stand.bbbb2222 && !!inhalt.lu_stand.aaaa1111);
  pruefe('Sicherung holt kw_stand, Plattform heißt Kieselwaage', L.SAMMLUNGEN.indexOf('kw_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'kw_stand' && pf.name === 'Kieselwaage' && pf.schluessel === 'kieselwaage'; }));
  neu();
  var wgz = await L.standLoeschen('wg_stand', 'aaaa1111');
  pruefe('Walgesang zurücksetzen löscht nur wg_stand des Kindes',
    wgz === true && db.log.length === 1 && db.log[0] === 'delete wg_stand/aaaa1111' && !!inhalt.wg_stand.bbbb2222 && !!inhalt.kw_stand.aaaa1111);
  pruefe('Sicherung holt wg_stand, Plattform heißt Walgesang', L.SAMMLUNGEN.indexOf('wg_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'wg_stand' && pf.name === 'Walgesang' && pf.schluessel === 'walgesang'; }));
  neu();
  var zez = await L.standLoeschen('ze_stand', 'aaaa1111');
  pruefe('Zeitenstrom zurücksetzen löscht nur ze_stand des Kindes',
    zez === true && db.log.length === 1 && db.log[0] === 'delete ze_stand/aaaa1111' && !!inhalt.ze_stand.bbbb2222 && !!inhalt.wg_stand.aaaa1111);
  pruefe('Sicherung holt ze_stand, Plattform heißt Zeitenstrom', L.SAMMLUNGEN.indexOf('ze_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'ze_stand' && pf.name === 'Zeitenstrom' && pf.schluessel === 'zeitenstrom'; }));
  neu();
  var saz = await L.standLoeschen('sa_stand', 'aaaa1111');
  pruefe('Satzwerft zurücksetzen löscht nur sa_stand des Kindes',
    saz === true && db.log.length === 1 && db.log[0] === 'delete sa_stand/aaaa1111' && !!inhalt.sa_stand.bbbb2222 && !!inhalt.ze_stand.aaaa1111);
  pruefe('Sicherung holt sa_stand, Plattform heißt Satzwerft', L.SAMMLUNGEN.indexOf('sa_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'sa_stand' && pf.name === 'Satzwerft' && pf.schluessel === 'satzwerft'; }));
  neu();
  var anz = await L.standLoeschen('an_stand', 'aaaa1111');
  pruefe('Abyss of Numbers zurücksetzen löscht nur an_stand des Kindes',
    anz === true && db.log.length === 1 && db.log[0] === 'delete an_stand/aaaa1111' && !!inhalt.an_stand.bbbb2222 && !!inhalt.sa_stand.aaaa1111);
  pruefe('Sicherung holt an_stand, Plattform heißt Abyss of Numbers', L.SAMMLUNGEN.indexOf('an_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'an_stand' && pf.name === 'Abyss of Numbers' && pf.schluessel === 'abyss'; }));
  pruefe('Sicherung holt kr_stand, Plattform heißt KI-Korallenriff', L.SAMMLUNGEN.indexOf('kr_stand') >= 0 &&
    L.PLATTFORMEN.some(function (pf) { return pf.sammlung === 'kr_stand' && pf.name === 'KI-Korallenriff' && pf.schluessel === 'korallenriff'; }));
  var akteWeg = await L.standLoeschen('ra_faelle', 'demo').then(function () { return 'gelöscht'; }, function () { return 'abgelehnt'; });
  pruefe('Zurücksetzen lehnt ra_faelle ab', akteWeg === 'abgelehnt' && !!inhalt.ra_faelle.demo);
  var fremd = await L.standLoeschen('fortschritt', 'aaaa1111').then(function () { return 'gelöscht'; }, function () { return 'abgelehnt'; });
  pruefe('Zurücksetzen lehnt Sammlungen ab, die keine Plattform sind', fremd === 'abgelehnt' && !!inhalt.fortschritt.aaaa1111);

  // ---- Kinderliste: vier Knöpfe je Zeile, Plattform-Knöpfe im Feld ----
  // Geprüft wird nur der erzeugte Text, nicht die Seite und nicht die Klicks.
  var S = new Function('staende', 'esc', 'zahl', 'fmtCode', 'aktivText', 'wochenBeitrag',
    'var staendeFehler = { cccc3333: true };\n' + plattformenZeile + '\n' + ['kinderZeile', 'resetFeldHtml'].map(funktion).join('\n') +
    '\nreturn { PLATTFORMEN: PLATTFORMEN, kinderZeile: kinderZeile, resetFeldHtml: resetFeldHtml };')(
    { aaaa1111: { xp: 5 } },
    function (s) { return String(s).replace(/[&<>"]/g, '?'); },
    function (x) { return typeof x === 'number' ? x : 0; },
    function (c) { return c.toUpperCase(); }, function () { return 'heute'; }, function () { return 0; });
  function knoepfe(html) { return (html.match(/<button[^>]*>[^<]*<\/button>/g) || []).map(function (b) { return b.replace(/<[^>]+>/g, ''); }); }
  var mitStand = S.kinderZeile({ id: 'aaaa1111', vorname: 'Mila' });
  var ohneStand = S.kinderZeile({ id: 'bbbb2222', vorname: 'Tom' });
  pruefe('nicht ladbarer Stand: „nicht geladen“ statt „noch nie angemeldet“, auch im Feld Zurücksetzen',
    /nicht geladen/.test(S.kinderZeile({ id: 'cccc3333', vorname: 'Ada' })) && !/noch nie/.test(S.kinderZeile({ id: 'cccc3333', vorname: 'Ada' })) &&
    /konnte nicht geladen werden/.test(S.resetFeldHtml({ id: 'cccc3333', vorname: 'Ada' }, null)));
  pruefe('Zeile hat genau vier Knöpfe: Auskunft, Zurücksetzen, Sperren, Löschen',
    knoepfe(mitStand).join('|') === 'Auskunft|Zurücksetzen|Sperren|Löschen');
  pruefe('Zeile ohne Perlentaucher-Stand hat dieselben vier Knöpfe',
    knoepfe(ohneStand).join('|') === 'Auskunft|Zurücksetzen|Sperren|Löschen' && /data-reset="bbbb2222"/.test(ohneStand));
  pruefe('in der Zeile steht kein Plattform-Knopf mehr', !/data-pfreset/.test(mitStand + ohneStand));
  var feldMit = S.resetFeldHtml({ id: 'aaaa1111', vorname: 'Mila' }, { xp: 5 });
  var erwartet = ['Nur die Perlen zurücksetzen', 'Alles zurücksetzen']
    .concat(S.PLATTFORMEN.map(function (pf) { return pf.name + ' zurücksetzen'; })).concat(['Abbrechen']);
  pruefe('Feld mit Stand: Perlentaucher-Knöpfe, je ein Knopf pro Plattform, Abbrechen',
    knoepfe(feldMit).join('|') === erwartet.join('|') && S.PLATTFORMEN.length === 12);
  pruefe('Feld: jeder Plattform-Knopf trägt Kind und Sammlung',
    S.PLATTFORMEN.every(function (pf) { return feldMit.indexOf('data-pfreset="aaaa1111" data-sammlung="' + pf.sammlung + '"') >= 0; }));
  pruefe('Feld hat die Überschriften Perlentaucher und Andere Plattformen',
    /<h2[^>]*>Mila zurücksetzen<\/h2>/.test(feldMit) && /<h3[^>]*>Perlentaucher<\/h3>/.test(feldMit) && /<h3[^>]*>Andere Plattformen<\/h3>/.test(feldMit));
  var feldOhne = S.resetFeldHtml({ id: 'bbbb2222', vorname: 'Tom' }, undefined);
  pruefe('Feld ohne Perlentaucher-Stand: Satz statt der zwei Knöpfe, Plattform-Knöpfe bleiben',
    !/data-tun/.test(feldOhne) && /nichts zurückzusetzen/.test(feldOhne) &&
    knoepfe(feldOhne).join('|') === erwartet.slice(2).join('|'));
  pruefe('Feld setzt den Vornamen nur über esc() ein',
    S.resetFeldHtml({ id: 'bbbb2222', vorname: '<b>x' }, undefined).indexOf('<b>x') < 0);

  // ---- Inhalte aus zs_stand landen nie als HTML in der Seite ----
  var treffer = quelle.split('\n').filter(function (z) {
    return /zs_stand|fp_stand|ra_stand|sw_stand|kr_stand|cb_stand|lu_stand|kw_stand|wg_stand|ze_stand|sa_stand|an_stand|zahlenschwarm|flaschenpost|riffakten|seesternwerkstatt|korallenriff|chancenbucht|leuchtturmuhr|kieselwaage|walgesang|zeitenstrom|satzwerft|abyss|PLATTFORMEN/.test(z) && /innerHTML/.test(z);
  });
  pruefe('keine Zeile setzt zs_stand oder fp_stand in innerHTML ein', treffer.length === 0);

  // ---- „Lange inaktive Kinder löschen“ zählt alle Plattformen ----
  var TAG = 86400000, jetzt = Date.now();
  function tagText(vorTagen) { return new Date(jetzt - vorTagen * TAG).toISOString().slice(0, 10); }
  function aufraeumer(dbA, kinderA, staendeA) {
    var koerper = plattformenZeile + '\n' +
      ['letzterTag', 'letzterTagText', 'tageHer', 'plattformAktiv', 'perlentaucherStaende', 'inaktiveKinder'].map(funktion).join('\n') +
      '\nreturn { plattformAktiv: plattformAktiv, staende: perlentaucherStaende, tagText: letzterTagText, inaktiveKinder: function (g, z) { return inaktiveKinder(g, z, staende); } };';
    return new Function('db', 'kinder', 'staende', koerper)(dbA, kinderA, staendeA);
  }
  var kinderA = [{ id: 'aaaa1111', vorname: 'Mila' }, { id: 'bbbb2222', vorname: 'Tom' },
                 { id: 'cccc3333', vorname: 'Ada' }, { id: 'dddd4444', vorname: 'Ben' }, { id: 'eeee5555', vorname: 'Kai' }];
  // Mila: Perlentaucher vor 300 Tagen, Zahlenschwarm vor 3 Tagen  -> bleibt
  // Tom:  nie im Perlentaucher, Riff-Akten vor 10 Tagen           -> bleibt
  // Ada:  Perlentaucher vor 300 Tagen, Flaschenpost vor 250 Tagen -> inaktiv (250)
  // Ben:  nirgends ein Stand                                      -> inaktiv (nie)
  // Kai:  nie im Perlentaucher, Stand ohne Zeitstempel            -> bleibt (im Zweifel nicht löschen)
  var staendeA = { aaaa1111: { lastDay: tagText(300) }, bbbb2222: null, cccc3333: { lastDay: tagText(300) }, dddd4444: null, eeee5555: null };
  var inhaltA = {
    zs_stand: { aaaa1111: { geaendert: jetzt - 3 * TAG } },
    fp_stand: { cccc3333: { geaendert: jetzt - 250 * TAG, angelegt: jetzt - 280 * TAG } },
    ra_stand: { bbbb2222: { geaendert: 0, angelegt: jetzt - 10 * TAG } },
    sw_stand: { eeee5555: { geaendert: 'kaputt' } },
    kr_stand: {},
    cb_stand: {},
    lu_stand: {},
    kw_stand: {},
    wg_stand: {},
    ze_stand: {},
    sa_stand: {},
    an_stand: {}
  };
  var dbA = attrappe(inhaltA);
  var A = aufraeumer(dbA, kinderA, staendeA);
  var zuletztA = await A.plattformAktiv();
  var listeA = A.inaktiveKinder(200, zuletztA);
  var namenA = listeA.map(function (x) { return x.kind.vorname; }).sort().join(',');
  pruefe('Aufräumen: Kind mit frischem Zahlenschwarm-Stand bleibt, obwohl der Perlentaucher alt ist', namenA.indexOf('Mila') < 0);
  pruefe('Aufräumen: Kind nur in den Riff-Akten aktiv bleibt (Zeitstempel aus angelegt)', namenA.indexOf('Tom') < 0);
  pruefe('Aufräumen: Kind mit Stand ohne Zeitstempel bleibt', namenA.indexOf('Kai') < 0);
  pruefe('Aufräumen: überall alt und nie aktiv werden gefunden, sonst niemand', namenA === 'Ada,Ben');
  var adaA = listeA.filter(function (x) { return x.kind.vorname === 'Ada'; })[0];
  var benA = listeA.filter(function (x) { return x.kind.vorname === 'Ben'; })[0];
  pruefe('Aufräumen: es zählt die jüngste Aktivität (250 statt 300 Tage), nie aktiv ist null',
    adaA && adaA.tage >= 249 && adaA.tage <= 250 && benA && benA.tage === null);
  pruefe('Aufräumen: Grenze 0 trifft alle außer niemandem (alle fünf)', A.inaktiveKinder(0, zuletztA).length === 5);
  pruefe('Aufräumen: Prüfen löscht nichts', dbA.log.length === 0);
  // Gegenprobe: ohne die anderen Plattformen würden Mila, Tom und Kai mitgelöscht
  pruefe('Gegenprobe: ohne Plattform-Stände wären es alle fünf', A.inaktiveKinder(200, {}).length === 5);
  // Lässt sich eine Plattform nicht lesen, bricht das Prüfen ab (es wird nichts gelöscht)
  var dbKaputt = attrappe(inhaltA), echt = dbKaputt.collection;
  dbKaputt.collection = function (c) { return c === 'sw_stand' ? { get: function () { return Promise.reject(new Error('gesperrt')); } } : echt(c); };
  var kaputt = await aufraeumer(dbKaputt, kinderA, staendeA).plattformAktiv().then(function () { return 'durch'; }, function () { return 'abgebrochen'; });
  pruefe('Aufräumen: Lesefehler in einer Plattform bricht ab', kaputt === 'abgebrochen');
  pruefe('alteAufraeumen fragt erst die Plattformen ab und nutzt inaktiveKinder',
    /Promise\.all\(\[plattformAktiv\(\), perlentaucherStaende\(\)\]\)/.test(funktion('alteAufraeumen')) && /inaktiveKinder\(grenze, r\[0\], r\[1\]\)/.test(funktion('alteAufraeumen')) &&
    !/tageHer\(letzterTag\(staende\[k\.id\]\)\)/.test(funktion('alteAufraeumen')));

  var dbF1 = attrappe({ fortschritt: { aaaa1111: { lastDay: '2026-12-14' } }, __gesperrt: [] });
  pruefe('Aufräumen: Perlentaucher-Stände kommen frisch aus der Datenbank', (await aufraeumer(dbF1, [], {}).staende()).aaaa1111.lastDay === '2026-12-14');
  var dbF2 = attrappe({ __gesperrt: ['fortschritt'] });
  pruefe('Aufräumen: Lesefehler im Perlentaucher bricht ab, statt „nie aktiv“ zu melden',
    await aufraeumer(dbF2, [], {}).staende().then(function () { return false; }, function () { return true; }));
  pruefe('letzterTag gibt es nur einmal; Spalte „Zuletzt“ zeigt 5.2.2026 und „noch nie“',
    quelle.split('function letzterTag(').length === 2 && A.tagText({ lastDay: '2026-02-05' }) === '5.2.2026' &&
    A.tagText(null) === 'noch nie' && A.tagText({}) === 'noch nie' && A.tagText({ days: { '2026-01-02': 1 } }) === '2.1.2026');
  pruefe('Fehler beim Löschen, Aufräumen und bei der Auskunft werden sofort gezeigt (meldeJetzt)',
    /catch\(function \(e\) \{\s*meldeJetzt\(/.test(funktion('kindLoeschenFragen')) && /catch\(function \(e\) \{ meldeJetzt\(/.test(funktion('auskunft')) &&
    /if \(!begonnen\) \{ meldeJetzt\(/.test(funktion('alteAufraeumen')) && /meldeJetzt\('Abgebrochen/.test(funktion('listeLeeren')));

  // ---- Navigation in zwei Ebenen (Bereiche, darunter Reiter) ----
  // Geprüft werden der erzeugte Text und der Zustand nach dem Wählen,
  // nicht die Klicks in der echten Seite.
  var bereicheZeile = (quelle.match(/^\s*var BEREICHE = \[.*\];$/m) || [])[0];
  pruefe('BEREICHE steht in lehrer.js (eine Zeile)', !!bereicheZeile);
  var startReiter = (quelle.match(/^\s*var reiter = '(\w+)'/m) || [])[1];
  function navBauer() {
    return new Function('woerter', 'fragen', 'kinder',
      bereicheZeile + '\nvar reiter = ' + JSON.stringify(startReiter) + ', zuletztReiter = {};\n' +
      ['esc', 'knopf', 'bereichVon', 'reiterName', 'bereichWaehlen', 'reiterWaehlen', 'navHtml'].map(funktion).join('\n') +
      '\nreturn { BEREICHE: BEREICHE, navHtml: navHtml, bereichWaehlen: bereichWaehlen, reiterWaehlen: reiterWaehlen,' +
      ' bereichVon: bereichVon, reiter: function () { return reiter; } };')(
      [1, 2, 3], [1, 2], [1, 2, 3, 4]);
  }
  var N = navBauer();
  function navKnoepfe(html, attr) {
    var re = new RegExp('<button data-' + attr + '="([^"]+)"([^>]*)>([^<]*)<\\/button>', 'g'), m, aus = [];
    while ((m = re.exec(html))) aus.push({ id: m[1], an: /class="an"/.test(m[2]), text: m[3] });
    return aus;
  }
  var ALTE = ['fortschritt', 'auswertung', 'woerter', 'themen', 'einstellungen', 'kinder', 'bilder', 'sicherung'];
  var alleReiter = [].concat.apply([], N.BEREICHE.map(function (b) { return b.reiter; }));
  pruefe('Bereiche: Perlentaucher, Abyss of Numbers und Verwaltung, in dieser Reihenfolge',
    N.BEREICHE.map(function (b) { return b.name; }).join('|') === 'Perlentaucher|Abyss of Numbers|Verwaltung');
  pruefe('Perlentaucher hat Fortschritt, Auswertung, Lernwörter, Sachthemen, Einstellungen, Bilder',
    N.BEREICHE[0].reiter.join('|') === 'fortschritt|auswertung|woerter|themen|einstellungen|bilder');
  pruefe('Abyss of Numbers hat Klasse und Schwierige Aufgaben', N.BEREICHE[1].reiter.join('|') === 'an_klasse|an_schwer');
  pruefe('Verwaltung hat Kinder, Sicherung, Plattformen, Protokoll, Datenpanne, Löschroutine',
    N.BEREICHE[2].reiter.join('|') === 'kinder|sicherung|plattformen|protokoll|datenpanne|loeschroutine');
  var NEUE = ['an_klasse', 'an_schwer', 'plattformen', 'protokoll', 'datenpanne', 'loeschroutine'];
  pruefe('jeder der acht alten und sechs neuen Reiter steht in genau einem Bereich, kein Reiter doppelt',
    ALTE.concat(NEUE).every(function (r) { return alleReiter.filter(function (x) { return x === r; }).length === 1; }) &&
    alleReiter.length === ALTE.length + NEUE.length);
  var zeichnenText = funktion('zeichnen');
  pruefe('zeichnen() kennt jeden Reiter (Inhalt und binde…)', alleReiter.every(function (r) {
    return (r === 'fortschritt' || zeichnenText.indexOf("reiter === '" + r + "' ? tab") >= 0) &&
      zeichnenText.indexOf("if (reiter === '" + r + "') binde") >= 0;
  }));
  var start = N.navHtml();
  var startB = navKnoepfe(start, 'bereich'), startR = navKnoepfe(start, 'reiter');
  pruefe('Start: Perlentaucher ist gewählt, Fortschritt ist offen',
    N.reiter() === 'fortschritt' && startB.length === 3 && startB[0].an && !startB[1].an && !startB[2].an &&
    startR.filter(function (k) { return k.an; }).map(function (k) { return k.id; }).join() === 'fortschritt');
  pruefe('Start: unter Perlentaucher stehen nur dessen sechs Reiter',
    startR.map(function (k) { return k.id; }).join('|') === N.BEREICHE[0].reiter.join('|'));
  pruefe('Zähler in den Beschriftungen (Lernwörter 3, Sachthemen 2)',
    startR.map(function (k) { return k.text; }).join('|') === 'Fortschritt|Auswertung|Lernwörter (3)|Sachthemen (2)|Einstellungen|Bilder');
  pruefe('Knöpfe melden ihren Zustand (aria-pressed)', /data-bereich="perlentaucher" class="an" aria-pressed="true"/.test(start) &&
    /data-bereich="verwaltung" aria-pressed="false"/.test(start));
  N.bereichWaehlen('verwaltung');
  var verw = N.navHtml(), verwR = navKnoepfe(verw, 'reiter');
  pruefe('Verwaltung wählen: Kinder ist offen, darunter Kinder (4), Sicherung, Plattformen, Protokoll, Datenpanne, Löschroutine',
    N.reiter() === 'kinder' && navKnoepfe(verw, 'bereich')[2].an &&
    verwR.map(function (k) { return k.text; }).join('|') === 'Kinder (4)|Sicherung|Plattformen|Protokoll|Datenpanne|Löschroutine (Juli)' && verwR[0].an);
  N.bereichWaehlen('abyss');
  var aby = N.navHtml(), abyR = navKnoepfe(aby, 'reiter');
  pruefe('Abyss of Numbers wählen: Klasse ist offen, darunter Klasse und Schwierige Aufgaben',
    N.reiter() === 'an_klasse' && navKnoepfe(aby, 'bereich')[1].an &&
    abyR.map(function (k) { return k.text; }).join('|') === 'Klasse|Schwierige Aufgaben' && abyR[0].an);
  N.bereichWaehlen('verwaltung');
  N.reiterWaehlen('sicherung');
  pruefe('Reiter Sicherung wählen', N.reiter() === 'sicherung' && navKnoepfe(N.navHtml(), 'reiter')[1].an);
  N.bereichWaehlen('perlentaucher');
  pruefe('zurück zu Perlentaucher: Fortschritt (dort zuletzt offen)', N.reiter() === 'fortschritt');
  N.reiterWaehlen('bilder');
  N.bereichWaehlen('verwaltung');
  pruefe('wieder Verwaltung: Sicherung (dort zuletzt offen)', N.reiter() === 'sicherung');
  N.bereichWaehlen('perlentaucher');
  pruefe('wieder Perlentaucher: Bilder (dort zuletzt offen)', N.reiter() === 'bilder');
  N.bereichWaehlen('gibtsnicht'); N.reiterWaehlen('gibtsnicht');
  pruefe('unbekannter Bereich oder Reiter ändert nichts', N.reiter() === 'bilder');
  // jeder alte Reiter ist erreichbar: Bereich wählen, Reiter wählen, er ist offen und markiert
  var N2 = navBauer();
  pruefe('jeder der acht alten Reiter ist über Bereich und Reiter erreichbar', ALTE.every(function (r) {
    var b = N2.bereichVon(r); if (!b) return false;
    N2.bereichWaehlen(b.id); N2.reiterWaehlen(r);
    var html = N2.navHtml();
    return N2.reiter() === r && navKnoepfe(html, 'reiter').some(function (k) { return k.id === r && k.an; }) &&
      navKnoepfe(html, 'bereich').some(function (k) { return k.id === b.id && k.an; });
  }));
  // Gegenprobe: ohne den Bereich Verwaltung wären Kinder und Sicherung nicht erreichbar
  var N3 = new Function('woerter', 'fragen', 'kinder',
    bereicheZeile.replace(/, \{ id: 'verwaltung'[^\]]*\] \}/, '') + '\nvar reiter = "fortschritt", zuletztReiter = {};\n' +
    ['esc', 'knopf', 'bereichVon', 'reiterName', 'bereichWaehlen', 'reiterWaehlen', 'navHtml'].map(funktion).join('\n') +
    '\nreturn { bereichVon: bereichVon, BEREICHE: BEREICHE };')([], [], []);
  pruefe('Gegenprobe: ohne Verwaltung fehlen Kinder und Sicherung', N3.BEREICHE.length === 2 && !N3.bereichVon('kinder') && !N3.bereichVon('sicherung'));

  // ---- Bereich Abyss of Numbers: Laden, Zeichnen, Sortieren, Download ----
  // Mit dem echten Berichtsmodul aus dem Nachbarordner „Abyss of Numbers“
  // (falls vorhanden) und ausgedachten Daten. Nicht geprüft: das Nachladen
  // im Browser von der Abyss-Seite und das echte Firebase.
  var abyssZeilen = quelle.match(/^\s*var (ABYSS_\w+|abyss) = .*;.*$/mg) || [];
  pruefe('Abyss: Einstellungen und Zustand stehen in lehrer.js', abyssZeilen.length === 4);
  var ABYSS_FUNKTIONEN = ['esc', 'zahl', 'abyssEintraege', 'abyssSortWert', 'abyssZeilen', 'abyssSortieren', 'berichtTabelle',
    'abyssStatus', 'abyssKopf', 'tabAnKlasse', 'abyssSummenDatei', 'tabAnSchwer'];
  function abyssBauer(kinderA, escErsatz) {
    return new Function('kinder', 'heuteFuerDateiname', 'escErsatz',
      abyssZeilen.join('\n') + '\n' + ABYSS_FUNKTIONEN.map(funktion).join('\n') +
      '\nif (escErsatz) esc = escErsatz;' +
      '\nreturn { abyss: abyss, eintraege: abyssEintraege, zeilen: abyssZeilen, sortieren: abyssSortieren, tabelle: berichtTabelle,' +
      ' klasse: tabAnKlasse, schwer: tabAnSchwer, summen: abyssSummenDatei, MIN: ABYSS_MIN_KINDER };')(
      kinderA, function () { return '2026-11-20'; }, escErsatz || null);
  }
  function schnapp(docs) {
    return { forEach: function (f) { Object.keys(docs).forEach(function (id) { f({ id: id, data: function () { return docs[id]; } }); }); } };
  }
  var A3 = abyssBauer([{ id: 'cccc3333', vorname: 'Tom' }, { id: 'aaaa1111', vorname: 'Mila' }, { id: 'dddd4444', vorname: 'Ada' }, { id: 'bbbb2222', vorname: 'Ben' }]);
  var ein = A3.eintraege(schnapp({ aaaa1111: { spielstand: '{"x":1}' }, cccc3333: { spielstand: '' }, bbbb2222: { spielstand: 42 }, ffff9999: { spielstand: '{}' } }));
  pruefe('Abyss: Einträge nur für Kinder mit Stand, nach Vornamen sortiert, Codes ohne Kind fallen weg',
    ein.map(function (e) { return e.name; }).join('|') === 'Ben|Mila|Tom' && JSON.stringify(ein).indexOf('aaaa1111') < 0);
  pruefe('Abyss: Text bleibt Text, leerer Stand bleibt leer, kein Text wird null',
    ein[1].text === '{"x":1}' && ein[2].text === '' && ein[0].text === null);

  var boese = '<img src=x onerror=alert(1)>';
  var tabBoese = { title: boese, note: boese, columns: [{ key: 'name', label: boese }, { key: 'x', label: '<script>' }],
    rows: [{ cells: { name: boese, x: '"><script>' }, child: 0 }] };
  var htmlBoese = A3.tabelle(tabBoese, { sortierbar: ['name'], kind: true });
  function sicher(html) { return html.indexOf('<img') < 0 && html.indexOf('<script') < 0 && html.indexOf('&lt;img') >= 0; }
  pruefe('Abyss: Titel, Spalten, Zellen und Hinweis gehen durch esc()', sicher(htmlBoese));
  pruefe('Gegenprobe: ohne esc() käme HTML aus dem Spielstand in die Seite',
    !sicher(abyssBauer([], function (s) { return String(s); }).tabelle(tabBoese, { sortierbar: ['name'], kind: true })));
  pruefe('Abyss: Name als Knopf zur Ansicht „Kind“ nur mit kind:true und ganzzahligem child',
    /data-ankind="0"/.test(htmlBoese) && !/data-ankind/.test(A3.tabelle(tabBoese)) &&
    !/data-ankind/.test(A3.tabelle({ title: 't', columns: [{ key: 'name', label: 'n' }], rows: [{ cells: { name: 'a' }, child: '0" onclick="x' }] }, { kind: true })));
  pruefe('Abyss: leere Tabelle zeigt einen Satz statt nichts', /Noch keine Einträge/.test(A3.tabelle({ title: 't', columns: [{ key: 'a', label: 'A' }], rows: [] })));

  var sortRows = [
    { cells: { name: 'Mila', zuletzt: '01.11.2026', hilfe: '' } },
    { cells: { name: 'Ada', zuletzt: 'noch nicht gespielt', hilfe: '' } },
    { cells: { name: 'Ben', zuletzt: '15.11.2026', hilfe: 'Mal' } },
    { cells: { name: 'Tom', zuletzt: '03.10.2027', hilfe: 'Geteilt, Plus' } }];
  function namen(rows) { return rows.map(function (r) { return r.cells.name; }).join(','); }
  A3.sortieren('zuletzt');
  pruefe('Abyss: „zuletzt gespielt“ zuerst neueste oben (Jahr zählt), ohne Datum unten', namen(A3.zeilen(sortRows, A3.abyss.sort)) === 'Tom,Ben,Mila,Ada');
  A3.sortieren('zuletzt');
  pruefe('Abyss: zweiter Klick dreht um, ohne Datum bleibt unten', namen(A3.zeilen(sortRows, A3.abyss.sort)) === 'Mila,Ben,Tom,Ada');
  A3.sortieren('hilfe');
  pruefe('Abyss: „Braucht Hilfe“ zuerst Kinder mit Eintrag, leere unten', namen(A3.zeilen(sortRows, A3.abyss.sort)) === 'Tom,Ben,Mila,Ada');
  A3.sortieren('name');
  pruefe('Abyss: Vorname aufsteigend', namen(A3.zeilen(sortRows, A3.abyss.sort)) === 'Ada,Ben,Mila,Tom');
  A3.sortieren('sterne');
  pruefe('Abyss: nur Vorname, zuletzt und Hilfe sind sortierbar', A3.abyss.sort.key === 'name');
  pruefe('Abyss: Sortieren ändert die Zeilen des Berichts nicht', namen(sortRows) === 'Mila,Ada,Ben,Tom');

  var sum = A3.summen({ kinder: 25, jeKlasse: { 3: { kinder: 22, antwort: { add: [5, 1, 0] }, lauf: {} }, 4: { kinder: 2, antwort: {}, lauf: {} } } });
  pruefe('Abyss: Download nur mit Klassenstufen ab ' + A3.MIN + ' Kindern, kleinere werden genannt',
    Object.keys(sum.daten.jeKlasse).join() === '3' && sum.weggelassen.join() === '4' && sum.daten.kinder === 22 && !sum.leer);
  pruefe('Abyss: Download ohne Namen und Codes', !/name|vorname|code|Kind /i.test(JSON.stringify(sum.daten).replace('mindestKinderJeKlasse', '')));
  pruefe('Abyss: unter ' + A3.MIN + ' Kindern je Stufe gibt es nichts herunterzuladen',
    A3.summen({ jeKlasse: { 3: { kinder: 2 } } }).leer && A3.summen(null).leer);

  A3.abyss.zustand = 'fehler'; A3.abyss.fehler = boese;
  var fehlerHtml = A3.klasse();
  pruefe('Abyss: Ladefehler wird gemeldet (mit esc) und lässt sich neu laden', /id="anneu"/.test(fehlerHtml) && sicher(fehlerHtml));
  A3.abyss.zustand = 'laedt';
  pruefe('Abyss: während des Ladens ein Satz, keine Tabelle', /werden geladen/.test(A3.schwer()) && !/<table/.test(A3.schwer()));
  var ladeText = funktion('abyssLaden');
  pruefe('Abyss: lädt Modul, Konfiguration und an_stand von der eigenen Adresse',
    /var ABYSS_BASIS = '\.\.\/abyss-of-numbers\/';/.test(quelle) && /src\/teacher\/report\.js/.test(ladeText) &&
    /src\/platform\/config-loader\.js/.test(ladeText) && /config\/teacher\/stages\.de\.json/.test(ladeText) &&
    /collection\('an_stand'\)\.get\(\)/.test(ladeText) && !/https?:/.test(ladeText));

  // Echtes Berichtsmodul aus dem Abyss-Projekt (veröffentlicht unter abyss-of-numbers/, lokal unter game/)
  var abyssSpiel = path.join(__dirname, '..', '..', '..', '..', 'Abyss of Numbers', 'game');
  if (!fs.existsSync(path.join(abyssSpiel, 'src', 'teacher', 'report.js'))) {
    console.log('hinweis Abyss-Ordner nicht gefunden, Prüfung mit dem echten Berichtsmodul übersprungen: ' + abyssSpiel);
  } else {
    var url = require('url');
    var modul = await import(url.pathToFileURL(path.join(abyssSpiel, 'src', 'teacher', 'report.js')).href);
    var lader = await import(url.pathToFileURL(path.join(abyssSpiel, 'src', 'platform', 'config-loader.js')).href);
    var konfig = await lader.loadConfig(function (p) { return Promise.resolve(JSON.parse(fs.readFileSync(path.join(abyssSpiel, 'config', p), 'utf8'))); });
    var stufen = JSON.parse(fs.readFileSync(path.join(abyssSpiel, 'config', 'teacher', 'stages.de.json'), 'utf8'));
    var daten = JSON.parse(fs.readFileSync(path.join(abyssSpiel, 'tools', 'report-preview-data.json'), 'utf8'));
    daten[0].name = boese;
    var bericht = modul.buildReport(daten, konfig, stufen, { tzOffsetMinutes: -480 });
    var A4 = abyssBauer([]);
    A4.abyss.zustand = 'fertig'; A4.abyss.bericht = bericht;
    var klasseHtml = A4.klasse();
    var mitKind = bericht.klasse.rows.filter(function (r) { return Number.isInteger(r.child); }).length;
    pruefe('Abyss (echtes Modul): Klasse zeigt eine Zeile je Kind (' + daten.length + ')',
      (klasseHtml.match(/<tr>/g) || []).length === daten.length + 1);
    pruefe('Abyss (echtes Modul): lesbare Stände haben einen Namensknopf, die anderen nicht (' + mitKind + ')',
      mitKind > 0 && mitKind < daten.length && (klasseHtml.match(/data-ankind=/g) || []).length === mitKind);
    pruefe('Abyss (echtes Modul): Vorname aus der Kinderliste geht durch esc()', sicher(klasseHtml));
    pruefe('Abyss (echtes Modul): Vorname, zuletzt und Hilfe haben Sortierknöpfe',
      ['name', 'zuletzt', 'hilfe'].every(function (k) { return klasseHtml.indexOf('data-ansort="' + k + '"') >= 0; }) &&
      (klasseHtml.match(/data-ansort=/g) || []).length === 3);
    A4.abyss.kind = 0;
    var kindHtml = A4.klasse();
    pruefe('Abyss (echtes Modul): Ansicht „Kind“ mit Zurück-Knopf, Name und allen Tabellen des Kindes',
      /id="anzurueck"/.test(kindHtml) && sicher(kindHtml) &&
      (kindHtml.match(/<table/g) || []).length === bericht.kinder[0].tables.length && !/data-ansort/.test(kindHtml));
    A4.abyss.kind = null;
    var schwerHtml = A4.schwer();
    pruefe('Abyss (echtes Modul): Schwierige Aufgaben zeigt alle Klassentabellen und den Download-Knopf',
      (schwerHtml.match(/<table/g) || []).length === bericht.schwer.length && /id="ansummen"(?! disabled)/.test(schwerHtml));
    var datei = A4.summen(bericht.summen);
    pruefe('Abyss (echtes Modul): Download ohne Vornamen', JSON.stringify(datei.daten).indexOf('Kind ') < 0 && !datei.leer);
  }

  // ---- Reiter Plattformen (Freigabe, seit 21.11.2026) ----
  // Geprüft: Ausgangswerte der Schalter, Daten zum Speichern, Zeichnen mit
  // esc(), Testkind-Liste, Sicherung mit und ohne lesbaren Bereich oeffentlich.
  // Nicht geprüft: Klicks, das echte Firebase, die Regeln.
  var kindSperreZeile = (quelle.match(/^\s*var KIND_SPERRE = \[.*\];$/m) || [])[0];
  var F = new Function('kinder',
    plattformenZeile + '\n' + nurFreigabeZeile + '\nvar freigabe = { stand: "da", doc: null, entwurf: null, fehler: "" };\nvar kindWahl = { schluessel: null, wahl: {} };\n' + kindSperreZeile + '\n' +
    ['kindZu', 'kindWahlOeffnen', 'kindWahlAenderungen', 'kindSperreHtml', 'kindWahlZeile', 'freigabeUngespeichert', 'freigabeStatusText', 'freigabeMischen', 'freigabeFremd', 'esc', 'fmtCode', 'freigabeEntwurf', 'freigabeNeu', 'freigabeDaten', 'zeitText', 'freigabeFehlerText',
     'freigabeZeile', 'testkinder', 'tabPlattformen'].map(funktion).join('\n') +
    '\nreturn { PLATTFORMEN: freigabeListe(), NUR: NUR_FREIGABE, freigabe: freigabe, entwurf: freigabeEntwurf, neu: freigabeNeu, daten: freigabeDaten,' +
    ' zeit: zeitText, fehlerText: freigabeFehlerText, tab: tabPlattformen,' +
    ' offen: freigabeUngespeichert, mischen: freigabeMischen, fremd: freigabeFremd, kindW: kindWahlOeffnen, kindWahl: function () { return kindWahl; }, kindA: kindWahlAenderungen, KS: KIND_SPERRE };')(
    [{ id: 'aaaa1111', vorname: '<b>Mila</b>', plattformenZu: ['walgesang'] }, { id: 'bbbb2222', vorname: 'Tom', testkind: true }]);
  var schl = F.PLATTFORMEN.map(function (pf) { return pf.schluessel; });
  var e0 = F.entwurf(null);
  pruefe('Freigabe: ohne Dokument stehen alle 16 Plattformen (zwölf mit Stand + Schach + Fischtrio + Muschelcode + Korallenkette) auf offen',
    schl.length === 16 && schl.indexOf('schach') >= 0 && schl.indexOf('fischtrio') >= 0 && schl.indexOf('muschelcode') >= 0 && schl.indexOf('korallenkette') >= 0 && schl.every(function (k) { return e0[k] === true; }));
  var gespeichert = { zahlenschwarm: false, flaschenpost: true, geaendert: 5 };
  var e1 = F.entwurf(gespeichert);
  pruefe('Freigabe: gespeicherte Werte gelten, fehlende Plattform im Dokument ist neu und gesperrt',
    e1.zahlenschwarm === false && e1.flaschenpost === true && e1.abyss === false &&
    F.neu(gespeichert, 'abyss') && !F.neu(gespeichert, 'flaschenpost') && !F.neu(null, 'abyss'));
  pruefe('Freigabe: Text statt Wahrheitswert zählt als neu (gesperrt)', F.entwurf({ riffakten: 'ja', geaendert: 1 }).riffakten === false);
  var d1 = F.daten(e1, 1795300000000);
  pruefe('Freigabe: gespeichert werden genau die 16 Schlüssel und geaendert, nur true/false',
    Object.keys(d1).sort().join('|') === schl.concat(['geaendert']).sort().join('|') &&
    schl.every(function (k) { return typeof d1[k] === 'boolean'; }) && d1.geaendert === 1795300000000 &&
    d1.zahlenschwarm === false && d1.flaschenpost === true && d1.schach === false && !('perlentaucher' in d1));
  pruefe('Freigabe: Schach, Fischtrio, Muschelcode und Korallenkette sind nur Freigabe (keine Sammlung, nicht in PLATTFORMEN)',
    F.NUR.length === 4 && F.NUR[0].schluessel === 'schach' && F.NUR[0].name === 'Seepferdchen-Schach' &&
    F.NUR[1].schluessel === 'fischtrio' && F.NUR[1].name === 'Fischtrio' &&
    F.NUR[2].schluessel === 'muschelcode' && F.NUR[2].name === 'Muschelcode' &&
    F.NUR[3].schluessel === 'korallenkette' && F.NUR[3].name === 'Korallenkette' && F.NUR.every(function (pf) { return !pf.sammlung; }) &&
    !new Function(plattformenZeile + '\nreturn PLATTFORMEN;')().some(function (pf) { return pf.schluessel === 'schach' || pf.schluessel === 'fischtrio' || pf.schluessel === 'muschelcode' || pf.schluessel === 'korallenkette'; }));
  pruefe('Freigabe: Zeitpunkt lesbar, Unsinn als unbekannt', /^\d+\.\d+\.\d{4}, \d\d:\d\d Uhr$/.test(F.zeit(1795300000000)) && F.zeit('x') === 'unbekannt');
  pruefe('Freigabe: fehlende Regel gibt einen verständlichen Text', /Block „oeffentlich“/.test(F.fehlerText({ code: 'permission-denied' })) &&
    F.fehlerText({ message: '<i>' }) === '&lt;i&gt;');
  F.freigabe.doc = gespeichert; F.freigabe.entwurf = e1;
  var th = F.tab();
  pruefe('Freigabe: eine Zeile je Plattform mit zwei Schaltern, Perlentaucher ohne Schalter',
    (th.match(/data-fg="/g) || []).length === 32 && /Perlentaucher<\/b><\/td><td class="muted">immer offen/.test(th) &&
    th.indexOf('data-fg="perlentaucher"') < 0);
  pruefe('Freigabe: gespeicherter Stand ist angehakt',
    /name="fg_zahlenschwarm" value="zu" data-fg="zahlenschwarm" checked/.test(th) &&
    /name="fg_flaschenpost" value="offen" data-fg="flaschenpost" checked/.test(th));
  pruefe('Freigabe: neue Plattformen tragen den Hinweis (vierzehn Stück, Schach, Fischtrio, Muschelcode und Korallenkette dabei)', (th.match(/neu, noch nicht gespeichert/g) || []).length === 14 &&
    /Seepferdchen-Schach<\/b> <span class="neu">neu, noch nicht gespeichert/.test(th) &&
    /Fischtrio<\/b> <span class="neu">neu, noch nicht gespeichert/.test(th) &&
    /Muschelcode<\/b> <span class="neu">neu, noch nicht gespeichert/.test(th) &&
    /Korallenkette<\/b> <span class="neu">neu, noch nicht gespeichert/.test(th));
  pruefe('Freigabe: nur Schach, Fischtrio, Muschelcode und Korallenkette tragen den Hinweis „sperrt nur die Kachel“, Hinweistext nennt die Ausnahme',
    (th.match(/sperrt nur die Kachel in der Lernlagune/g) || []).length === 4 && /Ausnahme Seepferdchen-Schach, Fischtrio, Muschelcode und Korallenkette/.test(th));
  pruefe('Freigabe: letzte Änderung, Speichern-Knopf und Meldefeld da', /Zuletzt gespeichert/.test(th) && /id="fgspeichern"/.test(th) && /id="fgmeldung"/.test(th));
  pruefe('Testkind: Tom steht in der Liste mit Knopf, Mila zur Auswahl, Namen durch esc()',
    /data-tkaus="bbbb2222"/.test(th) && /<option value="aaaa1111">&lt;b&gt;Mila&lt;\/b&gt;/.test(th) && th.indexOf('<b>Mila</b>') < 0 &&
    th.indexOf('<option value="bbbb2222"') < 0);
  // Ungespeichert-Hinweis und zwei Geräte (seit 14.12.2026)
  pruefe('Freigabe: unverändert kein Hinweis, umgestellt „Noch nicht gespeichert“ auch nach dem Neuzeichnen',
    !F.offen() && F.tab().indexOf('Noch nicht gespeichert.') < 0 &&
    (function () { F.freigabe.entwurf.zahlenschwarm = true; var o = F.offen() && F.tab().indexOf('Noch nicht gespeichert.') >= 0; F.freigabe.entwurf.zahlenschwarm = false; return o && !F.offen(); })());
  var gel = {}, akt = {}; schl.forEach(function (k) { gel[k] = false; akt[k] = false; });
  akt.walgesang = true; akt.abyss = true;                                   // anderes Gerät hat beide geöffnet
  var ent = F.entwurf(gel); ent.satzwerft = true;                           // hier nur die Satzwerft
  var mi = F.mischen(akt, gel, ent);
  pruefe('Freigabe, zwei Geräte: nur der eigene Schalter ändert sich, fremde Änderungen bleiben und werden genannt',
    mi.satzwerft === true && mi.walgesang === true && mi.abyss === true && mi.schach === false && F.fremd(akt, gel, mi).join() === 'Walgesang,Abyss of Numbers');
  var gel2 = Object.assign({}, gel, { walgesang: true }), ent2 = F.entwurf(gel2); ent2.walgesang = false;
  pruefe('Freigabe, zwei Geräte: der eigene Schalter gewinnt', F.mischen(Object.assign({}, gel, { walgesang: true }), gel2, ent2).walgesang === false);
  pruefe('Freigabe: erstes Speichern ohne Dokument schreibt alle 16', Object.keys(F.mischen(null, null, F.entwurf(null))).length === 16 && F.fremd(null, null, {}).length === 0);

  // Sperre für einzelne Kinder (seit 14.12.2026)
  pruefe('Kindersperre: KIND_SPERRE nennt nur Plattformen mit Anmeldung', !!kindSperreZeile && F.KS.length > 0 &&
    F.KS.every(function (s) { return F.PLATTFORMEN.some(function (pf) { return pf.schluessel === s && pf.sammlung; }); }));
  pruefe('Kindersperre: Knopf nur bei Plattformen aus KIND_SPERRE, gesperrtes Kind steht mit esc() da',
    (th.match(/data-kswahl="/g) || []).length === F.KS.length && /Für einzelne Kinder gesperrt: <b>&lt;b&gt;Mila&lt;\/b&gt;<\/b>/.test(th) && th.indexOf('data-kskind') < 0);
  F.kindW('walgesang'); var tk1 = F.tab();
  pruefe('Kindersperre: Auswahl zeigt jedes Kind, Mila angehakt, Tom nicht',
    (tk1.match(/data-kskind="/g) || []).length === 2 && /data-kskind="aaaa1111" checked/.test(tk1) && /data-kskind="bbbb2222">/.test(tk1) && /id="ksspeichern"/.test(tk1));
  pruefe('Kindersperre: ohne Umstellen keine Änderung', F.kindA().zu.length === 0 && F.kindA().offen.length === 0);
  F.kindWahl().wahl.aaaa1111 = false; F.kindWahl().wahl.bbbb2222 = true;
  pruefe('Kindersperre: Änderungen nach gesperrt und offen getrennt', F.kindA().zu.join() === 'bbbb2222' && F.kindA().offen.join() === 'aaaa1111');
  F.kindWahl().schluessel = null;
  F.freigabe.stand = 'fehler'; F.freigabe.fehler = 'kaputt';
  var tf = F.tab();
  pruefe('Freigabe: Ladefehler zeigt Meldung und Knopf, keine Schalter', /melden fehler/.test(tf) && /id="fgneu"/.test(tf) && tf.indexOf('data-fg=') < 0);
  F.freigabe.stand = 'laedt';
  pruefe('Freigabe: während des Ladens keine Schalter', F.tab().indexOf('data-fg=') < 0 && /Wird geladen/.test(F.tab()));

  // Sicherung: oeffentlich gehört dazu, darf die Sicherung aber nie verhindern
  var keinUm = { melde: function () {}, alsDateiSichern: function () { return true; } };
  var LS = bauen(attrappe({}), [], keinUm);
  pruefe('SAMMLUNGEN enthält oeffentlich', LS.SAMMLUNGEN.indexOf('oeffentlich') >= 0);
  pruefe('Sicherung mit oeffentlich/plattformen wird angenommen',
    LS.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { oeffentlich: { plattformen: d1 } } }) === null);
  var inh = frisch(); inh.oeffentlich = { plattformen: d1 };
  var alles = await bauen(attrappe(inh), [], keinUm).alleHolen(false);
  pruefe('Sicherung holt oeffentlich/plattformen', !!(alles.oeffentlich && alles.oeffentlich.plattformen.zahlenschwarm === false));
  function mitFehler(c) {
    var dbF = attrappe(frisch()), orig = dbF.collection;
    dbF.collection = function (x) {
      var r = orig(x);
      if (x === c) r.get = function () { return Promise.reject({ code: 'permission-denied', message: 'nein' }); };
      return r;
    };
    return bauen(dbF, [], keinUm);
  }
  var ohne = await mitFehler('oeffentlich').alleHolen(false);
  pruefe('Sicherung klappt auch, wenn oeffentlich nicht lesbar ist (Bereich fehlt dann)',
    !!(ohne && !('oeffentlich' in ohne) && ohne.kinder && ohne.kinder.aaaa1111));
  var abgelehnt = false;
  await mitFehler('kinder').alleHolen(false).catch(function () { abgelehnt = true; });
  pruefe('Gegenprobe: nicht lesbare kinder brechen die Sicherung weiter ab', abgelehnt);

  // ---- Protokoll (seit v76, 22.11.2026) ----
  // Geprüft: Einträge der Aktionen, Inhalt (keine Vornamen), Warnung bei
  // fehlendem Eintrag, Auskunft und Sicherung mit protokoll, Zurückspielen
  // ohne protokoll, Ansicht und CSV mit esc(), Abgleich mit den Regeln.
  // Nicht geprüft: Klicks, das echte Firebase, die Regeln selbst.
  var regeln = fs.readFileSync(path.join(__dirname, '..', '..', 'firebase', 'firestore.rules.beispiel'), 'utf8').replace(/\r\n/g, '\n');
  var aktionenZeile = (quelle.match(/^\s*var PROTOKOLL_AKTIONEN = \{.*\};$/m) || [])[0];
  pruefe('PROTOKOLL_AKTIONEN steht in lehrer.js (eine Zeile)', !!aktionenZeile);
  var AKT = new Function(aktionenZeile + '\nreturn PROTOKOLL_AKTIONEN;')();
  var regelAkt = ((regeln.match(/function protokollAktionen\(\) \{\s*return \[([^\]]*)\];/) || [])[1] || '')
    .split(',').map(function (s) { return s.trim().replace(/'/g, ''); }).filter(Boolean);
  pruefe('Aktionen in lehrer.js und Regeln sind dieselben (15)',
    regelAkt.length === 15 && Object.keys(AKT).sort().join('|') === regelAkt.slice().sort().join('|'));
  var P0 = new Function(plattformenZeile + '\nreturn PLATTFORMEN;')();
  pruefe('Regeln: jede der zwölf Stand-Sammlungen prüft die Freigabe mit ihrem Schlüssel',
    P0.every(function (pf) {
      var block = (regeln.split('match /' + pf.sammlung + '/{code}')[1] || '').split('allow delete')[0];
      return block.indexOf("plattformSchreibbar('" + pf.schluessel + "', code)") >= 0;
    }) && (regeln.match(/plattformSchreibbar\('/g) || []).length === 12);
  pruefe('Regeln: fortschritt und bilder (Perlentaucher) prüfen die Freigabe nicht',
    ['fortschritt/{code}', 'bilder/{id}'].every(function (m) {
      return (regeln.split('match /' + m)[1] || '').split('match /')[0].indexOf('plattformSchreibbar') < 0;
    }));
  pruefe('Regeln: fehlendes Dokument oder fehlender Schlüssel = gesperrt, Testkind ausgenommen',
    /exists\(\/databases\/\$\(database\)\/documents\/oeffentlich\/plattformen\)\s*&& get\(\/databases\/\$\(database\)\/documents\/oeffentlich\/plattformen\)\.data\.get\(schluessel, false\) == true/.test(regeln) &&
    /data\.get\('testkind', false\) == true/.test(regeln));
  pruefe('Regeln: Sperre am Kind gilt für alle, auch für das Testkind; fehlendes Feld sperrt nichts',
    /return \(plattformOffen\(schluessel\) \|\| istTestkind\(code\)\) && !fuerKindGesperrt\(schluessel, code\);/.test(regeln) &&
    /return schluessel in get\([^;]*\)\.data\.get\('plattformenZu', \[\]\);/.test(regeln));
  pruefe('Regeln: jeder Schlüssel aus PLATTFORMEN steht in freigabeSchluessel()',
    P0.every(function (pf) { return (regeln.split('function freigabeSchluessel()')[1] || '').split('}')[0].indexOf("'" + pf.schluessel + "'") >= 0; }));
  var NF0 = new Function(nurFreigabeZeile + '\nreturn NUR_FREIGABE;')();
  pruefe('Regeln: jeder Schlüssel aus NUR_FREIGABE steht in freigabeSchluessel() und freigabeGueltig(), nie in plattformSchreibbar',
    NF0.length > 0 && NF0.every(function (pf) {
      return (regeln.split('function freigabeSchluessel()')[1] || '').split('}')[0].indexOf("'" + pf.schluessel + "'") >= 0 &&
        (regeln.split('function freigabeGueltig(d)')[1] || '').split('match /')[0].indexOf("freigabeWertOk(d, '" + pf.schluessel + "')") >= 0 &&
        regeln.indexOf("plattformSchreibbar('" + pf.schluessel + "'") < 0;
    }));
  var pblock = (regeln.split('match /protokoll/{id}')[1] || '').split('}')[0];
  pruefe('Regeln: protokoll nur Lehrkraft, nie ändern, löschen erst nach 1826 Tagen',
    /allow read:\s+if istLehrer\(\);/.test(pblock) && /allow create: if istLehrer\(\) && protokollGueltig/.test(pblock) &&
    /allow update: if false;/.test(pblock) && /resource\.data\.zeit < request\.time - duration\.value\(1826, 'd'\)/.test(pblock));
  pruefe('Regeln: Serverzeit und Anmeldeadresse werden erzwungen',
    /d\.zeit == request\.time/.test(regeln) && /d\.wer == request\.auth\.token\.email/.test(regeln));
  pruefe('Regeln: rules und rules.beispiel sind bis auf die Adressen gleich (falls rules lokal da ist)', (function () {
    var echt = path.join(__dirname, '..', '..', 'firebase', 'firestore.rules');
    if (!fs.existsSync(echt)) return true;
    var a = fs.readFileSync(echt, 'utf8').replace(/\r\n/g, '\n').trim().split('\n');
    var b = regeln.trim().split('\n');
    return a.length === b.length && a.every(function (z, i) { return z === b[i] || /@/.test(z); });
  })());

  var erlaubt = ['zeit', 'aktion', 'codes', 'plattformen', 'anzahl', 'wer', 'datum', 'text', 'massnahmen'];
  var PD = new Function(['zahl', 'protokollDaten'].map(funktion).join('\n') + '\nreturn protokollDaten;')();
  var d0 = PD({ aktion: 'kind_loeschen', codes: ['AAAA-1111', 'bbbb2222<x>'], anzahl: 15.7, plattformen: ['perlentaucher'], vorname: 'Mila', text: 'nein' }, 'l@example.com', 'Z');
  pruefe('Eintrag: Codes klein ohne Sonderzeichen, Anzahl ganzzahlig, Zeit und Wer übernommen',
    d0.codes.join() === 'aaaa1111,bbbb2222' && d0.anzahl === 15 && d0.zeit === 'Z' && d0.wer === 'l@example.com');
  pruefe('Eintrag: nur erlaubte Felder, kein Vorname, Freitext nur bei Datenpanne',
    Object.keys(d0).every(function (k) { return erlaubt.indexOf(k) >= 0; }) && !('vorname' in d0) && !('text' in d0));
  var d1 = PD({ aktion: 'vorfall', text: new Array(700).join('x'), massnahmen: 'gesperrt', datum: '2026-11-22', codes: [] }, 'l', 'Z');
  pruefe('Eintrag Datenpanne: Text höchstens 500 Zeichen, Datum übernommen',
    d1.text.length === 500 && d1.massnahmen === 'gesperrt' && d1.datum === '2026-11-22' && d1.anzahl === 0);
  pruefe('Eintrag Datenpanne: falsches Datum fällt weg', !('datum' in PD({ aktion: 'vorfall', datum: '22.11.2026' }, 'l', 'Z')));
  pruefe('Eintrag: höchstens 60 Codes', PD({ aktion: 'kinder_freigeschaltet', codes: new Array(80).join('a,').split(',').map(function (x, i) { return 'c' + i; }) }, 'l', 'Z').codes.length === 60);
  pruefe('Eintrag: Unsinn als Anzahl wird 0', PD({ aktion: 'auskunft', anzahl: 'viel' }, 'l', 'Z').anzahl === 0);

  // Aktionen mit der Attrappe
  neu();
  await L.auskunft('aaaa1111'); await warte();
  var pe = Object.keys(inhalt.protokoll || {}).map(function (k) { return inhalt.protokoll[k]; });
  pruefe('Auskunft schreibt einen Protokolleintrag mit Code, Serverzeit und Anmeldeadresse',
    pe.length === 1 && pe[0].aktion === 'auskunft' && pe[0].codes.join() === 'aaaa1111' && pe[0].zeit === 'SERVERZEIT' &&
    pe[0].wer === 'lehrkraft@example.com' && pe[0].anzahl === 15);
  pruefe('Protokolleintrag enthält keinen Vornamen', JSON.stringify(pe[0]).indexOf('Mila') < 0);
  neu();
  inhalt.protokoll = { alt1: { aktion: 'kind_sperren', codes: ['aaaa1111'], zeit: { seconds: 1795300000 } },
                       alt2: { aktion: 'kind_sperren', codes: ['bbbb2222'], zeit: { seconds: 1795300000 } } };
  L.auskunft('aaaa1111'); await warte();
  pruefe('Auskunft enthält die Protokolleinträge dieses Kindes (Zeit lesbar), nicht die des anderen',
    datei && Array.isArray(datei.daten.protokoll) && datei.daten.protokoll.length === 1 &&
    datei.daten.protokoll[0].zeit === new Date(1795300000000).toISOString());
  neu(); inhalt.__gesperrt = ['protokoll'];
  L.auskunft('aaaa1111'); await warte();
  pruefe('Auskunft klappt auch ohne lesbares Protokoll (Abschnitt null)', datei && datei.daten.protokoll === null && datei.daten.zahlenschwarm);
  pruefe('… und die Meldung warnt, dass der Eintrag fehlt', /Achtung: Der Eintrag im Protokoll/.test(meldungen[meldungen.length - 1]));

  neu(); inhalt.protokoll = { alt1: { aktion: 'kind_sperren', codes: ['aaaa1111'] } };
  await L.kindLoeschen('aaaa1111');
  pruefe('Kind löschen lässt das Protokoll stehen', !!inhalt.protokoll.alt1 && !db.log.some(function (z) { return /protokoll\//.test(z) && !/^add/.test(z); }));

  neu();
  var ok1 = await L.protokolliere({ aktion: 'kind_sperren', codes: ['aaaa1111'] });
  inhalt.__gesperrt = ['protokoll'];
  var ok2 = await L.protokolliere({ aktion: 'kind_sperren', codes: ['aaaa1111'] });
  pruefe('protokolliere: true bei Erfolg, false (kein Fehler) bei abgelehntem Schreiben', ok1 === true && ok2 === false);

  // Sicherung: protokoll dabei, darf aber nie verhindern
  neu(); inhalt.protokoll = { alt1: { aktion: 'auskunft', codes: [] } };
  var mitP = await L.alleHolen(false);
  pruefe('SAMMLUNGEN enthält protokoll, Sicherung holt es', L.SAMMLUNGEN.indexOf('protokoll') >= 0 && mitP.protokoll && mitP.protokoll.alt1);
  pruefe('Sicherung mit protokoll wird angenommen', L.sicherungPruefen({ format: 'perlentaucher-sicherung', daten: { protokoll: mitP.protokoll } }) === null);
  neu(); inhalt.__gesperrt = ['protokoll'];
  var ohneP = await L.alleHolen(false);
  pruefe('Sicherung klappt ohne lesbares Protokoll (Bereich fehlt)', !('protokoll' in ohneP) && !!ohneP.kinder);

  // Zurückspielen lässt protokoll aus und protokolliert
  var felder = {};
  var Z = new Function('db', 'el', 'melde', 'laden', 'esc', plattformenZeile + '\n' + sammlungenZeile + '\n' +
    'var sicherungInhalt = null, bilderVon = {}, freigabe = {}, protokoll = {}, nutzer = { email: "l@example.com" };\n' +
    'var firebase = { firestore: { FieldValue: { serverTimestamp: function () { return "SERVERZEIT"; } } } };\n' +
    ['zahl', 'protokollDaten', 'protokolliere', 'protokollWarnung', 'meldeMitProtokoll', 'inPaketenSchreiben', 'zurueckspielen'].map(funktion).join('\n') +
    '\nreturn { setze: function (s) { sicherungInhalt = s; }, los: zurueckspielen };');
  neu();
  var zm = [];
  var ZS = Z(db, function (id) { return felder[id] = felder[id] || { innerHTML: '' }; }, function (t, a) { zm.push([t, a]); }, function () {}, String);
  ZS.setze({ daten: { kinder: { cccc3333: { vorname: 'Neu' } }, protokoll: { x1: { aktion: 'auskunft', zeit: { seconds: 1 } } } } });
  ZS.los(); await warte(); await warte();
  var pz = Object.keys(inhalt.protokoll || {}).map(function (k) { return inhalt.protokoll[k]; });
  pruefe('Zurückspielen schreibt kinder, aber nicht protokoll', !!inhalt.kinder.cccc3333 && db.log.some(function (z) { return z === 'schreibe kinder/cccc3333'; }) &&
    !(inhalt.protokoll && inhalt.protokoll.x1));
  pruefe('Zurückspielen steht im Protokoll (1 Datensatz)', pz.length === 1 && pz[0].aktion === 'sicherung_zurueckgespielt' && pz[0].anzahl === 1 &&
    /1 Datensätze zurückgespielt/.test(zm[zm.length - 1][0]) && zm[zm.length - 1][1] === 'ok');

  // Ansicht und CSV
  var V = new Function(plattformenZeile + '\n' + nurFreigabeZeile + '\n' + aktionenZeile + '\nvar protokoll = { stand: "da", liste: [], fehler: "" };\n' +
    ['esc', 'zahl', 'fmtCode', 'zeitText', 'zeitMs', 'plattformText', 'alsListe', 'protokollZeile', 'csvZelle', 'protokollCsv', 'tabProtokoll', 'freigabeAenderungen'].map(funktion).join('\n') +
    '\nreturn { p: protokoll, zeile: protokollZeile, csv: protokollCsv, tab: tabProtokoll, pt: plattformText, aend: freigabeAenderungen };')();
  var boes = { zeit: { seconds: 1795300000 }, aktion: 'vorfall', codes: ['aaaa1111'], plattformen: ['abyss:offen'], anzahl: '<b>9</b>',
    wer: '<i>x</i>', text: '<img src=x onerror=alert(1)>', massnahmen: '=HYPERLINK("x")', datum: '2026-11-20' };
  var z1 = V.zeile(boes);
  pruefe('Protokollzeile: alles durch esc()/zahl(), Code formatiert, Plattform lesbar',
    z1.indexOf('<img') < 0 && z1.indexOf('<i>') < 0 && z1.indexOf('<b>9') < 0 && /AAAA-1111/.test(z1) &&
    /Abyss of Numbers \(offen\)/.test(z1) && /Datenpanne erfasst/.test(z1) && /class="num">0</.test(z1));
  pruefe('Protokollzeile: unbekannte Aktion und kaputte Listen stürzen nicht ab',
    /&lt;s&gt;/.test(V.zeile({ aktion: '<s>', codes: 'x', plattformen: 5 })));
  var c1 = V.csv([boes, { aktion: 'kind_sperren', codes: ['aaaa1111'], plattformen: [], anzahl: 1, wer: 'a;b', zeit: null }]).split('\n');
  pruefe('CSV: Kopfzeile, eine Zeile je Eintrag, ISO-Zeit, Codes groß',
    c1.length === 3 && c1[0] === 'zeit;aktion;codes;plattformen;anzahl;wer;datum;text;massnahmen' &&
    c1[1].indexOf(new Date(1795300000000).toISOString()) === 0 && /;AAAA1111;/.test(c1[1]));
  pruefe('CSV: Formeln werden entschärft, Semikolon in Anführungszeichen', /;"'=HYPERLINK\(""x""\)"$/.test(c1[1]) && /;"a;b";/.test(c1[2]));
  V.p.liste = [boes]; var tp = V.tab();
  pruefe('Reiter Protokoll: Tabelle, CSV-Knopf, Hinweis auf fünf Jahre', /<table/.test(tp) && /id="pkcsv"/.test(tp) && /fünf Jahren/.test(tp) && tp.indexOf('<img') < 0);
  V.p.liste = []; pruefe('Reiter Protokoll leer: „Noch keine Einträge.“', /Noch keine Einträge/.test(V.tab()));
  V.p.stand = 'fehler'; V.p.fehler = 'x'; pruefe('Reiter Protokoll Fehler: Meldung und Neu-laden-Knopf, keine Tabelle', /melden fehler/.test(V.tab()) && /id="pkneu"/.test(V.tab()) && !/<table/.test(V.tab()));
  pruefe('Freigabe-Änderungen: nur was sich geändert hat, ohne altes Dokument alles',
    V.aend({ abyss: false, satzwerft: true }, { abyss: true, satzwerft: true, zahlenschwarm: false }).join() === 'abyss:offen' &&
    V.aend(null, { abyss: true }).length === 16 && V.aend({ schach: true }, { schach: false }).indexOf('schach:zu') >= 0 &&
    V.aend({ fischtrio: false }, { fischtrio: true }).indexOf('fischtrio:offen') >= 0);
  pruefe('Protokoll: Schach-Freigabe lesbar', V.pt('schach:zu') === 'Seepferdchen-Schach (gesperrt)');
  pruefe('Protokoll: Fischtrio-Freigabe lesbar', V.pt('fischtrio:offen') === 'Fischtrio (offen)');
  pruefe('Protokoll: Muschelcode-Freigabe lesbar', V.pt('muschelcode:zu') === 'Muschelcode (gesperrt)');
  pruefe('Protokoll: Korallenkette-Freigabe lesbar', V.pt('korallenkette:offen') === 'Korallenkette (offen)');

  // Datenpanne und Löschroutine
  var DP = new Function('kinder', plattformenZeile + '\n' +
    (quelle.match(/^\s*var DATENSCHUTZ_OFFEN = \{.*\};$/m) || [''])[0] + '\nvar haken = {};\n' +
    (quelle.match(/^  var ELTERN_FELDER = \[[\s\S]*?\];$/m) || [''])[0] + '\n' +
    ['esc', 'offenPunkt', 'checkliste', 'springKnopf', 'panneSchritte', 'elternTexte', 'codesAusText', 'tabDatenpanne', 'loeschSchritte', 'tabLoeschroutine'].map(funktion).join('\n') +
    '\nreturn { eltern: elternTexte, codes: codesAusText, panne: tabDatenpanne, juli: tabLoeschroutine, haken: haken };')([]);
  var tdp = DP.panne(), tjl = DP.juli();
  pruefe('Datenpanne: sechs Schritte mit Häkchen, MOE-Formular, 72 Stunden, Knöpfe zu Kinder und Plattformen',
    (tdp.match(/data-haken="panne-/g) || []).length === 6 && tdp.indexOf('個人資料侵害事故通報與紀錄表') >= 0 && /72 Stunden/.test(tdp) &&
    /data-springe="kinder"/.test(tdp) && /data-springe="plattformen"/.test(tdp));
  pruefe('Datenpanne: offene Punkte sind markiert, Vorfall-Formular und Elternbrief DE+EN da',
    /class="offen"/.test(tdp) && /id="vfspeichern"/.test(tdp) && /id="ev_de"/.test(tdp) && /id="ev_en"/.test(tdp) &&
    (tdp.match(/data-ev="/g) || []).length === 12);
  pruefe('Löschroutine: sieben Schritte mit Häkchen, Hinweis auf 15 Tage und Sicherungen',
    (tjl.match(/data-haken="juli-/g) || []).length === 7 && /15 Tagen/.test(tjl) && /Die letzten drei Sicherungen/.test(tjl));
  DP.haken['juli-2'] = true;
  pruefe('Häkchen bleiben beim Neuzeichnen stehen', /data-haken="juli-2" id="hk_juli-2" checked/.test(DP.juli()));
  var e0 = DP.eltern({});
  pruefe('Elternbrief leer: Platzhalter in beiden Sprachen', /Liebe Eltern von \[Vorname\]/.test(e0.de) && /Dear parents of \[first name\]/.test(e0.en) &&
    /\[Kontakt\]/.test(e0.de) && /\[contact\]/.test(e0.en));
  var e1 = DP.eltern({ vorname: 'Mila', datum: '20.11.2026', was_de: 'ein Aufkleberbogen verloren ging', was_en: 'a sticker sheet was lost',
    daten_de: 'Vorname und Code', daten_en: 'first name and code', mass_de: 'den Zugang gesperrt', mass_en: 'blocked the access',
    kontakt: 'lehrkraft@example.com', name: 'Herr X' });
  pruefe('Elternbrief ausgefüllt: Werte stehen drin, keine Platzhalter, „Was Eltern tun können“ fehlt sauber',
    /Liebe Eltern von Mila,/.test(e1.de) && /dass ein Aufkleberbogen verloren ging\./.test(e1.de) && /Wir haben sofort den Zugang gesperrt\.\n/.test(e1.de) &&
    !/\[/.test(e1.de) && !/\[/.test(e1.en) && /We immediately blocked the access\.\n/.test(e1.en) && /Herr X$/.test(e1.de));
  pruefe('Elternbrief: Text im Feld geht durch esc()', DP.panne().indexOf('<b>DE') < 0 && /\[Vorname\]/.test(tdp));
  var cc = DP.codes('K7PM-4XRT, k7pm4xrt;abcd1234  zu-kurz');
  pruefe('Codes aus Eingabe: Bindestrich egal, doppelt einmal, ungültige gemeldet',
    cc.codes.join() === 'k7pm4xrt' && cc.falsch.join() === 'ABCD1234,ZUKURZ');
  pruefe('Codes aus leerer Eingabe: keine, nichts falsch', DP.codes('  ').codes.length === 0 && DP.codes('').falsch.length === 0);

  // Datenschutz: lehrer.js ist öffentlich
  pruefe('lehrer.js nennt keine Schule und keine dienstliche Adresse',
    !/TES\b|Taipei|European School|tes\.tp|Hahn/.test(quelle));

  console.log('\n' + (schlecht ? 'FEHLER' : 'OK') + ': ' + gut + ' von ' + (gut + schlecht) + ' Prüfungen bestanden.');
  process.exit(schlecht ? 1 : 0);
})().catch(function (e) { console.error('FEHLER im Testlauf:', e); process.exit(1); });
