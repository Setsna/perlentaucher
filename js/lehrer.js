/* ==========================================================
   Lehrerbereich
   Zwei Ebenen (BEREICHE): oben die Bereiche, darunter ihre Reiter.
   Perlentaucher: Fortschritt | Auswertung | Lernwörter | Sachthemen |
   Einstellungen | Bilder. Abyss of Numbers: Klasse | Schwierige
   Aufgaben. Verwaltung: Kinder | Sicherung | Plattformen | Protokoll |
   Datenpanne | Löschroutine.
   Anmeldung mit Google. Wer in den Firestore-Regeln nicht als
   Lehrkraft eingetragen ist, sieht hier nichts.
   ========================================================== */
(function () {
  'use strict';
  var $app = document.getElementById('app');
  var auth, db, nutzer = null;
  var staendeFehler = {};   // Code -> true: Perlentaucher-Stand war beim Laden nicht lesbar
  var kinder = [], staende = {}, woerter = [], fragen = [], einst = {}, klassenPerlen = null;
  var wochen = [];   // [{ id: '2026-W41', perlen: 412 }], neueste zuerst
  var reiter = 'fortschritt', filterListe = '', meldung = null;
  // Navigation in zwei Ebenen. Jeder Reiter steht in genau einem Bereich, der
  // erste Bereich mit seinem ersten Reiter ist der Start. Ein neuer Bereich
  // (Abyss of Numbers, Etappe 3) ist ein Eintrag hier plus sein Reiter in
  // reiterName() und zeichnen(). Eine Zeile, damit der Test sie findet.
  var BEREICHE = [{ id: 'perlentaucher', name: 'Perlentaucher', reiter: ['fortschritt', 'auswertung', 'woerter', 'themen', 'einstellungen', 'bilder'] }, { id: 'abyss', name: 'Abyss of Numbers', reiter: ['an_klasse', 'an_schwer'] }, { id: 'verwaltung', name: 'Verwaltung', reiter: ['kinder', 'sicherung', 'plattformen', 'protokoll', 'datenpanne', 'loeschroutine'] }];
  var zuletztReiter = {};   // Bereich -> zuletzt offener Reiter

  // Stände der anderen Lernplattformen im gemeinsamen Konto: je Kind ein Dokument
  // <sammlung>/<code>. Hier werden sie nur gesichert, herausgegeben, gelöscht und
  // zurückgesetzt, nie angezeigt oder ausgewertet. Eine neue Plattform kommt hier
  // UND in SAMMLUNGEN (Sicherung) dazu. Eine Zeile, damit der Test sie findet.
  var PLATTFORMEN = [{ sammlung: 'zs_stand', name: 'Zahlenschwarm', schluessel: 'zahlenschwarm' }, { sammlung: 'fp_stand', name: 'Flaschenpost', schluessel: 'flaschenpost' }, { sammlung: 'ra_stand', name: 'Riff-Akten', schluessel: 'riffakten' }, { sammlung: 'sw_stand', name: 'Seesternwerkstatt', schluessel: 'seesternwerkstatt' }, { sammlung: 'kr_stand', name: 'KI-Korallenriff', schluessel: 'korallenriff' }, { sammlung: 'cb_stand', name: 'Chancenbucht', schluessel: 'chancenbucht' }, { sammlung: 'lu_stand', name: 'Leuchtturmuhr', schluessel: 'leuchtturmuhr' }, { sammlung: 'kw_stand', name: 'Kieselwaage', schluessel: 'kieselwaage' }, { sammlung: 'wg_stand', name: 'Walgesang', schluessel: 'walgesang' }, { sammlung: 'ze_stand', name: 'Zeitenstrom', schluessel: 'zeitenstrom' }, { sammlung: 'sa_stand', name: 'Satzwerft', schluessel: 'satzwerft' }, { sammlung: 'an_stand', name: 'Abyss of Numbers', schluessel: 'abyss' }];
  // Plattformen ohne Spielstand im gemeinsamen Konto (keine Sammlung, keine
  // Anmeldung): nur ein Schalter im Reiter Plattformen. Die Sperre wirkt nur
  // auf die Kachel der Lernlagune („Bald offen“), nicht auf die App selbst.
  // Schlüssel auch in freigabeSchluessel() der Regeln. Eine Zeile, damit der Test sie findet.
  var NUR_FREIGABE = [{ name: 'Seepferdchen-Schach', schluessel: 'schach' }, { name: 'Fischtrio', schluessel: 'fischtrio' }, { name: 'Muschelcode', schluessel: 'muschelcode' }, { name: 'Korallenkette', schluessel: 'korallenkette' }];
  function freigabeListe() { return PLATTFORMEN.concat(NUR_FREIGABE); }
  // Plattformen, die eine Sperre für einzelne Kinder selbst prüfen (kinder/<code>.plattformenZu).
  // Nur sie bekommen im Reiter Plattformen den Knopf „Kinder wählen“. Ein Schlüssel kommt erst hier
  // hinein, wenn die Plattform mit der Prüfung live ist. Eine Zeile, damit der Test sie findet.
  var KIND_SPERRE = ['zahlenschwarm', 'flaschenpost', 'riffakten', 'seesternwerkstatt', 'korallenriff', 'chancenbucht', 'leuchtturmuhr', 'kieselwaage', 'walgesang', 'zeitenstrom', 'satzwerft', 'abyss'];
  function plattformNamen() {
    var n = PLATTFORMEN.map(function (x) { return x.name; });
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' und ' + n[n.length - 1] : n.join('');
  }

  var TYPNAMEN = {
    buchstaben: 'Buchstaben ordnen', luecke: 'Fehlende Buchstaben', fehler: 'Richtige Schreibweise',
    artikel: 'Artikel zuordnen', silben_zaehlen: 'Silben zählen', silben_ordnen: 'Silben ordnen',
    trennen: 'Silben trennen', bild: 'Wort zum Bild', bedeutung: 'Bedeutung wählen', satz: 'Lückensatz'
  };
  var SPALTEN = ['wort', 'artikel', 'zahl', 'silben', 'trennung', 'wortart', 'gruppe', 'bild', 'bedeutung', 'satz', 'liste'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Zahlen aus dem Spielstand eines Kindes NIE direkt in die Seite
  // setzen: Den Spielstand schreibt das Gerät des Kindes, und die
  // Regeln prüfen nicht jedes Feld. Stünde dort Text statt einer Zahl,
  // liefe er hier als HTML. Gleiche Fassung wie in js/merge.js.
  function zahl(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function fmtCode(c) { return c.slice(0, 4).toUpperCase() + '-' + c.slice(4).toUpperCase(); }
  function el(id) { return document.getElementById(id); }
  // Der letzte echte Übungstag steht in lastDay als "2026-09-20".
  // Nicht updatedAt nehmen: das ist nur der Zeitpunkt der letzten
  // Änderung am Datensatz und ändert sich auch beim Zurücksetzen.
  // Hat das Gerät des Kindes ein Zurücksetzen schon übernommen?
  // Solange nicht, kann es alte Abzeichen und Rekorde nachtragen.
  function resetOffen(f) {
    return !!(f && f.resetAt && f.resetGesehen !== f.resetAt);
  }

  function letzterTagText(f) {
    var t = String(letzterTag(f) || '').split('-');
    if (t.length !== 3) return 'noch nie';
    return t[2].replace(/^0/, '') + '.' + t[1].replace(/^0/, '') + '.' + t[0];
  }
  // melde() merkt sich die Meldung nur, sichtbar wird sie beim nächsten zeichnen().
  // Folgt danach kein zeichnen() oder laden(), gehört meldeJetzt() hin.
  function melde(text, art) { meldung = { text: text, art: art || 'ok' }; }
  function meldeJetzt(text, art) { melde(text, art); zeichnen(); }

  // Zeitstempel eines Bildes als Datum
  function tagVon(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear();
  }

  /* Formulare und Ausgaben stehen unter der Tabelle. Bei langen Listen
     liegen sie weit außerhalb des Bildschirms – ohne diesen Sprung sieht
     es aus, als würde der Knopf nichts tun. */
  function hinspringen(id) {
    var e = el(id);
    if (!e) return;
    setTimeout(function () {
      try { e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      catch (x) { e.scrollIntoView(); }
    }, 30);
  }

  /* Text als Datei anbieten. Auf dem iPad landet sie in "Dateien". */
  function alsDateiSichern(name, text) {
    try {
      // Bei CSV steht am Anfang ein unsichtbares Steuerzeichen, damit
      // Excel die Umlaute richtig liest. Bei JSON darf es NICHT davor:
      // strenge Leseprogramme brechen daran ab.
      var json = /\.json$/i.test(name);
      var blob = json
        ? new Blob([text], { type: 'application/json;charset=utf-8' })
        : new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 2000);
      return true;
    } catch (e) { return false; }
  }

  function heuteFuerDateiname() {
    var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate());
  }

  if (typeof firebase === 'undefined') {
    $app.innerHTML = '<div class="lehrer"><div class="melden fehler" style="margin:40px 16px">' +
      'Firebase konnte nicht geladen werden. Bitte die Internetverbindung prüfen.</div></div>';
    return;
  }

  firebase.initializeApp(WA.firebaseConfig);
  auth = firebase.auth();
  db = firebase.firestore();

  auth.onAuthStateChanged(function (u) {
    nutzer = u;
    if (!u) { zeigeAnmeldung(); return; }
    // Ein Kinderkonto (Code-Anmeldung in der App auf diesem Gerät) ist
    // keine Lehrkraft. Kinder-App und Lehrerbereich teilen sich die
    // Anmeldung. Ohne diese Abfrage liefe das Laden in "kein Zugriff",
    // und die Meldung zeigte die Anmeldeadresse des Kindes, in der sein
    // Zugangscode steckt.
    if (istKinderkonto(u)) { zeigeAnmeldung(true); return; }
    laden();
  });

  function istKinderkonto(u) {
    var mail = String((u && u.email) || '').toLowerCase();
    return !mail || mail.slice(-(WA.firebaseConfig.authDomain.length + 1)) === '@' + WA.firebaseConfig.authDomain.toLowerCase();
  }

  // ==========================================================
  //  Anmeldung
  // ==========================================================
  function zeigeAnmeldung(kindAngemeldet) {
    $app.innerHTML = '<div class="center"><div class="cardbig">' + WA.mascot('think', 130) +
      '<h1>Lehrerbereich</h1>' +
      '<p>Melde dich mit dem Google-Konto an, das in den Firestore-Regeln eingetragen ist.</p>' +
      (kindAngemeldet ? '<p class="muted">Auf diesem Gerät ist gerade ein Kind in der App angemeldet. ' +
        'Mit deiner Anmeldung wird es hier abgemeldet.</p>' : '') +
      '<button class="btn big" id="google">Mit Google anmelden</button>' +
      '<a class="btn ghost big" href="index.html" style="text-decoration:none">Zurück zur App</a>' +
      '</div></div>';
    el('google').onclick = function () {
      auth.signInWithPopup(new firebase.auth.GoogleAuthProvider())
        .catch(function (e) { alert('Anmeldung nicht möglich: ' + (e && e.message)); });
    };
  }

  // ==========================================================
  //  Laden
  // ==========================================================
  function laden() {
    $app.innerHTML = '<div class="lehrer"><p style="padding:40px 16px">Daten werden geladen …</p></div>';
    Promise.all([
      db.collection('kinder').get(),
      db.collection('lernwoerter').get(),
      db.collection('einstellungen').doc('klasse').get(),
      db.collection('klassenwochen').get().catch(function () { return null; }),
      db.collection('quizfragen').get().catch(function () { return null; })
    ]).then(function (r) {
      kinder = [];
      r[0].forEach(function (d) { kinder.push(Object.assign({ id: d.id }, d.data())); });
      kinder.sort(function (a, b) { return String(a.vorname).localeCompare(String(b.vorname), 'de'); });

      woerter = [];
      r[1].forEach(function (d) { woerter.push(Object.assign({ id: d.id }, d.data())); });
      woerter.sort(function (a, b) { return String(a.wort).localeCompare(String(b.wort), 'de'); });

      fragen = [];
      if (r[4]) r[4].forEach(function (d) { fragen.push(WA.frageAusDoc(d.id, d.data())); });
      fragen.sort(function (a, b) {
        return String(a.thema).localeCompare(String(b.thema), 'de') ||
               String(a.bereich).localeCompare(String(b.bereich), 'de');
      });

      einst = (r[2] && r[2].exists) ? r[2].data() : {};
      // Jede Kalenderwoche hat ein eigenes Dokument, alte bleiben stehen.
      // Deshalb laesst sich der ganze Verlauf zeigen, nicht nur die
      // laufende Woche.
      wochen = [];
      if (r[3]) r[3].forEach(function (d) {
        if (/^[0-9]{4}-W[0-9]{2}$/.test(d.id)) wochen.push({ id: d.id, perlen: zahl(d.data().perlen) });
      });
      wochen.sort(function (a, b) { return b.id.localeCompare(a.id); });   // neueste zuerst
      var jetzt = wochen.filter(function (w) { return w.id === WA.cloud.wochenSchluessel(); })[0];
      klassenPerlen = jetzt ? jetzt.perlen : 0;

      return Promise.all(kinder.map(function (k) {
        return db.collection('fortschritt').doc(k.id).get()
          .then(function (f) { staende[k.id] = f.exists ? f.data() : null; delete staendeFehler[k.id]; })
          .catch(function () { staende[k.id] = null; staendeFehler[k.id] = true; });
      }));
    }).then(zeichnen).catch(zeigeFehler);
  }

  function zeigeFehler(e) {
    var keinZugriff = e && e.code === 'permission-denied';
    $app.innerHTML = '<div class="lehrer"><div class="lhead"><h1>Lehrerbereich</h1>' +
      '<button class="btn ghost" id="abmelden">Abmelden</button></div>' +
      '<div class="melden fehler">' + (keinZugriff
        ? 'Das Konto <b>' + esc(istKinderkonto(nutzer) ? 'eines Kindes' : nutzer.email) + '</b> ist in den Firestore-Regeln nicht als Lehrkraft ' +
          'eingetragen. Trag die Adresse in der Funktion istLehrer() ein und veröffentliche die Regeln erneut.'
        : 'Fehler beim Laden: ' + esc(e && e.message)) + '</div></div>';
    bindeKopf();
  }

  // ==========================================================
  //  Rahmen
  // ==========================================================
  function listenNamen() {
    var s = {};
    woerter.forEach(function (w) { if (w.liste) s[w.liste] = (s[w.liste] || 0) + 1; });
    return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'de'); })
      .map(function (n) { return { name: n, anzahl: s[n] }; });
  }

  function zeichnen() {
    var inhalt = reiter === 'woerter' ? tabWoerter()
      : reiter === 'einstellungen' ? tabEinstellungen()
      : reiter === 'kinder' ? tabKinder()
      : reiter === 'themen' ? tabThemen()
      : reiter === 'auswertung' ? tabAuswertung()
      : reiter === 'bilder' ? tabBilder()
      : reiter === 'sicherung' ? tabSicherung()
      : reiter === 'plattformen' ? tabPlattformen()
      : reiter === 'protokoll' ? tabProtokoll()
      : reiter === 'datenpanne' ? tabDatenpanne()
      : reiter === 'loeschroutine' ? tabLoeschroutine()
      : reiter === 'an_klasse' ? tabAnKlasse()
      : reiter === 'an_schwer' ? tabAnSchwer()
      : tabFortschritt();

    var gemeldet = !!meldung;
    var m = meldung ? '<div id="meldung" role="status" class="melden ' + meldung.art + '">' + meldung.text + '</div>' : '';
    meldung = null;

    $app.innerHTML = '<div class="lehrer">' +
      '<div class="lhead"><h1>Lehrerbereich</h1><div class="rechts">' +
      '<span class="muted">' + esc(nutzer.email) + '</span>' +
      '<a class="btn ghost mini" href="datenschutz.html" style="text-decoration:none">Datenschutz</a>' +
      '<a class="btn ghost mini" href="index.html" style="text-decoration:none">Zur App</a>' +
      '<button class="btn ghost mini" id="abmelden">Abmelden</button></div></div>' +
      navHtml() + m + inhalt + '</div>';
    // Die Meldung steht oben. Wer weiter unten geklickt hat, sähe sie sonst nicht.
    if (gemeldet) el('meldung').scrollIntoView({ block: 'nearest' });

    bindeKopf();
    document.querySelectorAll('[data-bereich]').forEach(function (b) {
      b.onclick = function () { bereichWaehlen(b.getAttribute('data-bereich')); zeichnen(); };
    });
    document.querySelectorAll('[data-reiter]').forEach(function (b) {
      b.onclick = function () {
        var r = b.getAttribute('data-reiter');
        if (r === 'an_klasse') abyss.kind = null;   // Reiter „Klasse“ führt aus der Ansicht eines Kindes zurück
        reiterWaehlen(r); zeichnen();
      };
    });
    if (reiter === 'woerter') bindeWoerter();
    if (reiter === 'einstellungen') bindeEinstellungen();
    if (reiter === 'kinder') bindeKinder();
    if (reiter === 'fortschritt') bindeFortschritt();
    if (reiter === 'themen') bindeThemen();
    if (reiter === 'auswertung') bindeAuswertung();
    if (reiter === 'bilder') bindeBilder();
    if (reiter === 'sicherung') bindeSicherung();
    if (reiter === 'plattformen') bindePlattformen();
    if (reiter === 'protokoll') bindeProtokoll();
    if (reiter === 'datenpanne') bindeDatenpanne();
    if (reiter === 'loeschroutine') bindeLoeschroutine();
    if (reiter === 'an_klasse') bindeAbyss();
    if (reiter === 'an_schwer') bindeAbyss();
  }

  function knopf(id, text) {
    return '<button data-reiter="' + id + '"' + (reiter === id ? ' class="an" aria-pressed="true"' : ' aria-pressed="false"') + '>' + text + '</button>';
  }
  // Bereich, in dem ein Reiter steht (null, wenn ihn keiner kennt)
  function bereichVon(r) {
    for (var i = 0; i < BEREICHE.length; i++) if (BEREICHE[i].reiter.indexOf(r) >= 0) return BEREICHE[i];
    return null;
  }
  function reiterName(id) {
    var namen = {
      fortschritt: 'Fortschritt', auswertung: 'Auswertung', woerter: 'Lernwörter (' + woerter.length + ')',
      themen: 'Sachthemen (' + fragen.length + ')', einstellungen: 'Einstellungen', bilder: 'Bilder',
      kinder: 'Kinder (' + kinder.length + ')', sicherung: 'Sicherung', plattformen: 'Plattformen',
      protokoll: 'Protokoll', datenpanne: 'Datenpanne', loeschroutine: 'Löschroutine (Juli)',
      an_klasse: 'Klasse', an_schwer: 'Schwierige Aufgaben'
    };
    return namen[id] || esc(id);
  }
  // Bereich wechseln: zurück zum Reiter, der dort zuletzt offen war, sonst der erste.
  // Gemerkt wird in reiterWaehlen().
  function bereichWaehlen(id) {
    var b = BEREICHE.filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    reiter = zuletztReiter[b.id] || b.reiter[0];
  }
  function reiterWaehlen(id) {
    var b = bereichVon(id);
    if (!b) return;
    reiter = id;
    zuletztReiter[b.id] = id;
  }
  function navHtml() {
    var akt = bereichVon(reiter) || BEREICHE[0];
    return '<nav class="bereiche" aria-label="Bereiche">' + BEREICHE.map(function (b) {
      return '<button data-bereich="' + b.id + '"' + (b.id === akt.id ? ' class="an" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(b.name) + '</button>';
    }).join('') + '</nav>' +
      '<div class="reiter" role="group" aria-label="' + esc('Reiter im Bereich ' + akt.name) + '">' +
      akt.reiter.map(function (r) { return knopf(r, reiterName(r)); }).join('') + '</div>';
  }
  function bindeKopf() {
    var b = el('abmelden');
    if (b) b.onclick = function () { auth.signOut(); };
  }

  // ==========================================================
  //  Reiter 1: Fortschritt
  // ==========================================================
  function tabFortschritt() {
    var K = WA.config.klasse;
    var ziel = (einst.kinder || K.kinder) * (einst.wochenzielProKind || K.wochenzielProKind);
    var geuebt = kinder.filter(function (k) { return staende[k.id]; }).length;
    var listen = listenNamen();

    var zeilen = kinder.map(function (k) {
      var f = staende[k.id], ok = 0, wr = 0, sicher = 0;
      if (f && f.words) {
        Object.keys(f.words).forEach(function (id) {
          var w = f.words[id] || {}; ok += zahl(w.ok); wr += zahl(w.wr);
          if (zahl(w.ok) >= (WA.config.masteredAfter || 3)) sicher++;
        });
      }
      var quote = (ok + wr) ? Math.round(ok / (ok + wr) * 100) + ' %' : '–';
      return '<tr><td><button class="namensknopf" data-reset="' + esc(k.id) + '" ' +
        'title="Fortschritt von ' + esc(k.vorname) + ' zurücksetzen"><b>' + esc(k.vorname) + '</b>' +
        '<span class="code">' + esc(fmtCode(k.id)) + '</span></button>' +
        (resetOffen(f) ? '<div class="resetoffen" title="Das Gerät des Kindes hat das ' +
          'Zurücksetzen noch nicht übernommen. Es geschieht, sobald die App dort das nächste ' +
          'Mal geöffnet wird oder speichert.">zurückgesetzt – Gerät noch nicht</div>' : '') + '</td>' +
        '<td class="num">' + (f ? zahl(f.xp) : '–') + '</td>' +
        '<td class="num">' + (f ? zahl(f.lessons) : '–') + '</td>' +
        '<td class="num">' + quote + '</td>' +
        '<td class="num">' + (f ? sicher : '–') + '</td>' +
        '<td>' + stufenWahl(k) + '</td>' +
        '<td>' + listenWahl(k, listen) + '</td>' +
        '<td>' + esc(staendeFehler[k.id] ? 'nicht geladen' : letzterTagText(f)) + '</td></tr>';
    }).join('');

    return '<h2 class="nurvorlesen">Überblick</h2>' +
      '<section class="stats">' +
      '<div class="card stat"><h3>Kinder freigeschaltet</h3><div class="zahl">' + kinder.length + '</div></div>' +
      '<div class="card stat"><h3>Davon schon geübt</h3><div class="zahl">' + geuebt + '</div></div>' +
      '<div class="card stat"><h3>Klassenziel diese Woche</h3><div class="zahl">' + klassenPerlen +
      ' <small style="font-size:15px;color:var(--muted)">/ ' + ziel + '</small></div></div></section>' +

      '<h2 class="sec">Fortschritt der Klasse</h2>' +
      '<div class="hinweis">Stufe und Liste gelten pro Kind. „wie Klasse“ bedeutet: die Einstellung ' +
      'aus dem Reiter Einstellungen. Änderungen wirken, sobald das Kind die App neu lädt.<br>' +
      'Auf einen <b>Namen</b> klicken, um den Fortschritt dieses Kindes zurückzusetzen.</div>' +
      '<section class="card"><div class="tabwrap"><table class="tabelle"><thead><tr>' +
      '<th>Kind</th><th>Perlen</th><th>Tauch&shy;gänge</th><th>Richtig</th><th>Sicher</th>' +
      '<th>Stufe</th><th>Liste</th><th>Zuletzt</th></tr></thead><tbody>' +
      (zeilen || '<tr><td colspan="8" class="muted">Noch keine Kinder freigeschaltet.</td></tr>') +
      '</tbody></table></div></section><div id="resetfeld"></div>' +
      wochenVerlauf(ziel);
  }

  // ---------- Wochenverlauf ----------
  // Aus "2026-W41" den Montag dieser ISO-Woche zurueckrechnen. Gegenstueck
  // zu wochenSchluessel() in js/cloud.js: Der 4. Januar liegt immer in der
  // ersten Kalenderwoche, von dort aus wird gezaehlt.
  var MONATE = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni',
                'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

  function wochenMontag(id) {
    var jahr = parseInt(id.slice(0, 4), 10), w = parseInt(id.slice(6), 10);
    var d = new Date(jahr, 0, 4);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + (w - 1) * 7);
    return d;
  }

  function wochenZeitraum(id) {
    var a = wochenMontag(id), b = new Date(a);
    b.setDate(b.getDate() + 6);
    var links = a.getDate() + '.';
    if (a.getMonth() !== b.getMonth()) links += ' ' + MONATE[a.getMonth()];
    // Woche ueber den Jahreswechsel: sonst stuende "29. Dez.–4. Jan. 2026",
    // als laege auch der 29. Dezember in 2026.
    if (a.getFullYear() !== b.getFullYear()) links += ' ' + a.getFullYear();
    return links + '–' + b.getDate() + '. ' + MONATE[b.getMonth()] + ' ' + b.getFullYear();
  }

  function wochenVerlauf(ziel) {
    if (!wochen.length) {
      return '<h2 class="sec">Wochenverlauf</h2><section class="card">' +
        '<p class="muted">Noch keine abgeschlossene Woche.</p></section>';
    }
    var jetzt = WA.cloud.wochenSchluessel();
    var zeilen = wochen.map(function (w) {
      var erreicht = ziel > 0 && w.perlen >= ziel;
      // Nicht bei 100 deckeln: Eine Woche mit 130 %% sagt mehr aus als
      // eine mit genau erreichtem Ziel.
      var anteil = ziel > 0 ? Math.round(w.perlen / ziel * 100) : 0;
      return '<tr' + (w.id === jetzt ? ' class="laufend"' : '') + '>' +
        '<td>' + esc(wochenZeitraum(w.id)) + (w.id === jetzt ? ' <b>(läuft)</b>' : '') + '</td>' +
        '<td class="num">' + w.perlen + '</td>' +
        '<td class="num">' + (ziel || '–') + '</td>' +
        '<td class="num">' + (ziel > 0 ? anteil + ' %' : '–') + '</td>' +
        '<td>' + (w.id === jetzt ? '<span class="muted">läuft noch</span>'
                 : (erreicht ? '<span class="geschafft">erreicht</span>'
                             : '<span class="muted">nicht erreicht</span>')) + '</td></tr>';
    }).join('');
    return '<h2 class="sec">Wochenverlauf</h2>' +
      '<div class="hinweis">Jede Kalenderwoche wird einzeln gezählt und bleibt dauerhaft ' +
      'gespeichert – am Montag beginnt eine neue Woche, nichts geht verloren.<br>' +
      'Das Ziel wird mit der <b>heutigen</b> Kinderzahl gerechnet. Hat sich die Klassengröße ' +
      'geändert, stimmt es für ältere Wochen nicht genau.</div>' +
      '<section class="card"><div class="tabwrap"><table class="tabelle"><thead><tr>' +
      '<th>Woche</th><th>Perlen</th><th>Ziel</th><th>Anteil</th><th>Ergebnis</th>' +
      '</tr></thead><tbody>' + zeilen + '</tbody></table></div></section>';
  }

  function stufenWahl(k) {
    var opt = ['<option value="">wie Klasse</option>'].concat(
      Object.keys(WA.config.stufen).map(function (s) {
        return '<option value="' + s + '"' + (k.stufe === s ? ' selected' : '') + '>' + s + '</option>';
      })).join('');
    return '<select class="klein" data-kind="' + esc(k.id) + '" data-feld="stufe"' +
      ' aria-label="Schwierigkeit für ' + esc(k.vorname) + '">' + opt + '</select>';
  }

  function listenWahl(k, listen) {
    var opt = ['<option value="">wie Klasse</option>'].concat(
      listen.map(function (l) {
        return '<option value="' + esc(l.name) + '"' + (k.liste === l.name ? ' selected' : '') +
          '>' + esc(l.name) + '</option>';
      })).join('');
    return '<select class="klein" data-kind="' + esc(k.id) + '" data-feld="liste"' +
      ' aria-label="Wortliste für ' + esc(k.vorname) + '">' + opt + '</select>';
  }

  function bindeFortschritt() {
    document.querySelectorAll('[data-reset]').forEach(function (b) {
      b.onclick = function () { resetFragen(b.getAttribute('data-reset')); };
    });
    document.querySelectorAll('[data-kind]').forEach(function (s) {
      s.onchange = function () {
        var id = s.getAttribute('data-kind'), feld = s.getAttribute('data-feld');
        var daten = {}; daten[feld] = s.value || null;
        s.disabled = true;
        db.collection('kinder').doc(id).set(daten, { merge: true })
          .then(function () {
            var k = kinder.filter(function (x) { return x.id === id; })[0];
            if (k) k[feld] = s.value || null;
            s.disabled = false;
          })
          .catch(function (e) { alert('Speichern fehlgeschlagen: ' + e.message); s.disabled = false; });
      };
    });
  }

  // ==========================================================
  //  Reiter 2: Lernwörter
  // ==========================================================
  function tabWoerter() {
    var listen = listenNamen();
    if (!woerter.length) {
      return '<section class="card"><h2 style="margin-bottom:10px">Noch keine Lernwörter in der Datenbank</h2>' +
        '<p class="muted" style="margin-bottom:14px">Die App benutzt gerade die ' + WA.words.length +
        ' mitgelieferten Merkwörter aus der Datei. Übernimm sie einmalig in die Datenbank, ' +
        'danach kannst du sie hier bearbeiten.</p>' +
        '<button class="btn" id="uebernehmen">Die ' + WA.words.length + ' Wörter übernehmen</button></section>';
    }

    var sichtbar = woerter.filter(function (w) { return !filterListe || w.liste === filterListe; });
    var zeilen = sichtbar.map(function (w, i) {
      // Ohne Bedeutung, Beispielsatz oder Bild entfallen einzelne
      // Übungstypen für dieses Wort – das steht sonst nirgends.
      var fehlt = [];
      if (!(w.bedeutung && String(w.bedeutung).trim())) fehlt.push('Bedeutung');
      if (!(w.satz && String(w.satz).indexOf(w.wort) >= 0)) fehlt.push('Beispielsatz');
      if (!w.bild) fehlt.push('Bild');
      return '<tr data-id="' + esc(w.id) + '">' +
        '<td>' + (w.bild ? '<span style="font-size:22px">' + esc(w.bild) + '</span>' : '') + '</td>' +
        '<td><b>' + esc((w.artikel ? w.artikel + ' ' : '') + w.wort) + '</b>' +
        (fehlt.length ? '<div class="muted" style="font-size:13px">ohne ' + fehlt.join(', ') + '</div>' : '') + '</td>' +
        '<td class="muted">' + esc(w.silben) + '</td>' +
        '<td class="muted">' + esc(w.trennung || w.silben) + '</td>' +
        '<td class="muted">' + esc(w.wortart) + '</td>' +
        '<td><span class="chip' + (w.liste === einst.aktiveListe ? ' aktiv' : '') + '">' + esc(w.liste || '–') + '</span></td>' +
        '<td style="white-space:nowrap">' +
        '<button class="btn ghost mini" data-bearbeiten="' + esc(w.id) + '">Ändern</button> ' +
        '<button class="btn ghost mini danger" data-loeschen="' + esc(w.id) + '">Löschen</button></td></tr>';
    }).join('');

    var filter = '<select class="klein" id="filter" aria-label="Nach Wortliste filtern"><option value="">alle Listen (' + woerter.length + ')</option>' +
      listen.map(function (l) {
        return '<option value="' + esc(l.name) + '"' + (filterListe === l.name ? ' selected' : '') +
          '>' + esc(l.name) + ' (' + l.anzahl + ')</option>';
      }).join('') + '</select>';

    var ohneBedeutung = sichtbar.filter(function (w) {
      return !(w.bedeutung && String(w.bedeutung).trim());
    }).length;
    var warnung = '';
    if (ohneBedeutung) {
      var mit = sichtbar.length - ohneBedeutung;
      warnung = '<div class="hinweis">Bei <b>' + ohneBedeutung + ' von ' + sichtbar.length +
        '</b> Wörtern fehlt die Bedeutung. Für diese Wörter entfällt die Übung ' +
        '<b>Was bedeutet das Wort?</b>' +
        (mit < 3 ? ' – und weil es weniger als drei Wörter <i>mit</i> Bedeutung gibt, entfällt sie ganz, ' +
          'denn es braucht drei zur Auswahl.' : '.') +
        ' In der Tabelle steht unter dem Wort, was fehlt.</div>';
    }
    return warnung + '<section class="card">' +
      '<div class="knopfreihe" style="margin:0 0 14px">' + filter +
      '<button class="btn mini" id="neu">Neues Wort</button>' +
      '<button class="btn ghost mini" id="csvexport">Als CSV sichern</button>' +
      '<button class="btn ghost mini" id="csvimport">CSV einfügen</button>' +
      // Ganze Liste leeren: Nur sichtbar, wenn auf eine Liste gefiltert ist.
      // Ohne Filter stuende hier ein Knopf, der den gesamten Bestand
      // loescht - zu nah am Unfall.
      (filterListe && sichtbar.length
        ? '<button class="btn ghost mini danger" id="listeleeren">Diese Liste leeren (' +
          sichtbar.length + ')</button>'
        : '') +
      '</div>' +
      '<div class="tabwrap"><table class="tabelle"><thead><tr>' +
      '<th></th><th>Wort</th><th>Sprechsilben</th><th>Worttrennung</th><th>Wortart</th><th>Liste</th><th></th>' +
      '</tr></thead><tbody>' + (zeilen ||
        '<tr><td colspan="7" class="muted">Keine Wörter in dieser Liste.</td></tr>') +
      '</tbody></table></div></section>' +
      '<div id="formular"></div>';
  }

  // Alle Woerter einer Liste loeschen. Firestore nimmt hoechstens 500
  // Vorgaenge je Stapel, deshalb in Haeppchen. Geloescht wird nur, was
  // gerade sichtbar ist, also die gefilterte Liste.
  function listeLeeren(name) {
    var raus = woerter.filter(function (w) { return w.liste === name; });
    if (!raus.length) return;
    var frage = 'Wirklich alle ' + raus.length + ' Wörter der Liste „' + name +
      '" löschen?\n\nDas lässt sich nicht rückgängig machen. Tippe zur Bestätigung ' +
      'die Anzahl ein: ' + raus.length;
    var antwort = prompt(frage, '');
    if (String(antwort).trim() !== String(raus.length)) {
      meldeJetzt('Abgebrochen – es wurde nichts gelöscht.');
      return;
    }
    var haeppchen = [];
    for (var i = 0; i < raus.length; i += 400) haeppchen.push(raus.slice(i, i + 400));
    var p = Promise.resolve();
    haeppchen.forEach(function (teil) {
      p = p.then(function () {
        var batch = db.batch();
        teil.forEach(function (w) { batch.delete(db.collection('lernwoerter').doc(w.id)); });
        return batch.commit();
      });
    });
    p.then(function () { melde(raus.length + ' Wörter gelöscht.'); laden(); })
     .catch(function (e) { alert('Fehler beim Löschen: ' + e.message); });
  }

  function bindeWoerter() {
    if (el('listeleeren')) {
      el('listeleeren').onclick = function () { listeLeeren(filterListe); };
    }
    if (el('uebernehmen')) {
      el('uebernehmen').onclick = function () {
        this.disabled = true; this.textContent = 'Wird übernommen …';
        var batch = db.batch();
        WA.words.forEach(function (w) {
          batch.set(db.collection('lernwoerter').doc(w.id), {
            wort: w.wort, artikel: w.artikel || null, zahl: w.zahl || null, silben: w.silben.join('-'),
            trennung: (w.trennung || w.silben).join('-'),
            wortart: w.wortart || '', gruppe: w.gruppe || '', bild: w.bild || null,
            bedeutung: w.bedeutung || '', satz: w.satz || '', liste: w.liste || 'Merkwörter 1'
          });
        });
        batch.commit().then(function () {
          melde(WA.words.length + ' Wörter übernommen.'); laden();
        }).catch(function (e) { alert('Fehler: ' + e.message); });
      };
      return;
    }

    el('filter').onchange = function () { filterListe = this.value; zeichnen(); };
    el('neu').onclick = function () { formular(null); };
    el('csvexport').onclick = csvExport;
    el('csvimport').onclick = csvImportFormular;

    document.querySelectorAll('[data-bearbeiten]').forEach(function (b) {
      b.onclick = function () { formular(b.getAttribute('data-bearbeiten')); };
    });
    document.querySelectorAll('[data-loeschen]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-loeschen');
        var w = woerter.filter(function (x) { return x.id === id; })[0];
        if (!confirm('„' + w.wort + '“ wirklich löschen?\n\nDer Übungsfortschritt der Kinder zu diesem Wort bleibt gespeichert.')) return;
        db.collection('lernwoerter').doc(id).delete()
          .then(function () { melde('„' + esc(w.wort) + '“ gelöscht.'); laden(); })
          .catch(function (e) { alert('Fehler: ' + e.message); });
      };
    });
  }

  function formular(id) {
    var w = id ? woerter.filter(function (x) { return x.id === id; })[0] : null;
    var listen = listenNamen().map(function (l) { return l.name; });
    var f = el('formular');
    f.innerHTML = '<h2 class="sec">' + (w ? 'Wort ändern' : 'Neues Wort') + '</h2><section class="card">' +
      '<div class="raster">' +
      feld('f_wort', 'Wort', w ? w.wort : '') +
      feld('f_artikel', 'Artikel (leer bei Verben)', w ? (w.artikel || '') : '') +
      '<label class="feld">Zahl<select id="f_zahl">' +
        '<option value=""' + (w && w.zahl === 'mehrzahl' ? '' : ' selected') + '>Einzahl</option>' +
        '<option value="mehrzahl"' + (w && w.zahl === 'mehrzahl' ? ' selected' : '') + '>' +
        'nur Mehrzahl (keine Artikelfrage)</option></select></label>' +
      feld('f_silben', 'Sprechsilben (Silbenbögen)', w ? w.silben : '') +
      feld('f_trennung', 'Worttrennung nach Duden', w ? (w.trennung || w.silben) : '') +
      feld('f_wortart', 'Wortart', w ? w.wortart : '') +
      feld('f_gruppe', 'Gruppe', w ? w.gruppe : '') +
      feld('f_bild', 'Bild (Emoji, optional)', w ? (w.bild || '') : '') +
      '<label class="feld">Liste<input type="text" id="f_liste" list="listen" value="' +
        esc(w ? w.liste : (filterListe || einst.aktiveListe || 'Merkwörter 1')) + '">' +
        '<datalist id="listen">' + listen.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') +
        '</datalist></label>' +
      '</div><div class="raster" style="margin-top:14px">' +
      feld('f_bedeutung', 'Bedeutung', w ? (w.bedeutung || '') : '') +
      feld('f_satz', 'Beispielsatz (muss das Wort enthalten)', w ? (w.satz || '') : '') +
      '</div>' +
      '<div class="knopfreihe"><button class="btn" id="speichern">Speichern</button>' +
      '<button class="btn ghost" id="abbrechen">Abbrechen</button></div>' +
      '<div id="formfehler"></div></section>';
    hinspringen('formular');
    el('abbrechen').onclick = function () { f.innerHTML = ''; };
    el('speichern').onclick = function () { speichereWort(id); };
  }

  function feld(id, label, wert) {
    return '<label class="feld">' + esc(label) + '<input type="text" id="' + id + '" value="' + esc(wert) + '"></label>';
  }

  function speichereWort(id) {
    var v = {}, fehler = [];
    SPALTEN.forEach(function (k) { var e = el('f_' + k); if (e) v[k] = e.value.trim(); });

    if (!v.wort) fehler.push('Das Wort fehlt.');
    if (v.artikel && ['der', 'die', 'das'].indexOf(v.artikel) < 0) fehler.push('Der Artikel muss der, die oder das sein.');
    if (v.zahl && v.zahl !== 'mehrzahl') fehler.push('Die Zahl muss leer oder „mehrzahl“ sein.');
    if (v.zahl === 'mehrzahl' && v.artikel && v.artikel !== 'die') fehler.push('Ein Mehrzahlwort hat immer den Artikel „die“.');
    if (!v.silben) v.silben = v.wort;
    if (v.silben.replace(/-/g, '') !== v.wort) fehler.push('Die Sprechsilben ergeben zusammen nicht das Wort. „' +
      v.silben.replace(/-/g, '') + '“ statt „' + v.wort + '“.');
    if (!v.trennung) v.trennung = v.silben;
    if (v.trennung.replace(/-/g, '') !== v.wort) fehler.push('Die Worttrennung ergibt zusammen nicht das Wort. „' +
      v.trennung.replace(/-/g, '') + '“ statt „' + v.wort + '“.');
    if (v.satz && v.satz.indexOf(v.wort) < 0) fehler.push('Das Wort kommt im Beispielsatz nicht genau so vor.');
    if (!v.liste) fehler.push('Die Liste fehlt.');

    var neueId = v.wort.toLowerCase();
    if (!id && woerter.some(function (x) { return x.id === neueId; })) fehler.push('Dieses Wort gibt es schon.');

    if (fehler.length) {
      el('formfehler').innerHTML = '<div class="melden fehler">' + fehler.map(esc).join('<br>') + '</div>';
      return;
    }

    var daten = { wort: v.wort, artikel: v.artikel || null, zahl: v.zahl || null, silben: v.silben, trennung: v.trennung, wortart: v.wortart,
                  gruppe: v.gruppe, bild: v.bild || null, bedeutung: v.bedeutung, satz: v.satz, liste: v.liste };
    var ziel = id || neueId;
    var p = db.collection('lernwoerter').doc(ziel).set(daten);
    if (id && id !== neueId) p = p.then(function () { return db.collection('lernwoerter').doc(id).delete(); });
    p.then(function () { melde('„' + esc(v.wort) + '“ gespeichert.'); laden(); })
     .catch(function (e) { el('formfehler').innerHTML = '<div class="melden fehler">' + esc(e.message) + '</div>'; });
  }

  // ---------- CSV ----------
  function csvExport() {
    var zeilen = [SPALTEN.join(';')].concat(woerter.map(function (w) {
      return SPALTEN.map(function (k) {
        var t = String(w[k] == null ? '' : w[k]);
        return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      }).join(';');
    }));
    var text = zeilen.join('\n');
    el('formular').innerHTML = '<h2 class="sec">CSV zum Sichern</h2><section class="card">' +
      '<div class="hinweis">„Als Datei laden“ legt die Datei in deinen Downloads ab. ' +
      'Alternativ den Text unten kopieren. Dieselbe Form kannst du über „CSV einfügen“ ' +
      'wieder zurückspielen.</div>' +
      '<div class="knopfreihe" style="margin:0 0 12px">' +
      '<button class="btn mini" id="csvdatei">Als Datei laden</button>' +
      '<button class="btn ghost mini" id="csvkopie">Text kopieren</button></div>' +
      '<textarea id="csvout" spellcheck="false" aria-label="Wörter als CSV" style="min-height:260px"></textarea>' +
      '<div class="knopfreihe"><button class="btn ghost" id="zu">Schließen</button></div>' +
      '<div id="csvmeldung"></div></section>';
    el('csvout').value = text;
    el('csvdatei').onclick = function () {
      var ok = alsDateiSichern('lernwoerter-' + heuteFuerDateiname() + '.csv', text);
      el('csvmeldung').innerHTML = '<div class="melden' + (ok ? '' : ' fehler') + '">' +
        (ok ? 'Datei wurde erzeugt. Schau in deine Downloads.'
            : 'Das hat nicht geklappt – kopiere stattdessen den Text unten.') + '</div>';
    };
    el('csvkopie').onclick = function () {
      var fertig = function (ok) {
        el('csvmeldung').innerHTML = '<div class="melden' + (ok ? '' : ' fehler') + '">' +
          (ok ? (zeilen.length - 1) + ' Wörter kopiert.'
              : 'Kopieren ging nicht – markiere den Text unten von Hand.') + '</div>';
      };
      el('csvout').focus(); el('csvout').select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { fertig(true); },
                                                 function () { fertig(false); });
      } else { fertig(false); }
    };
    el('zu').onclick = function () { el('formular').innerHTML = ''; };
    hinspringen('formular');
  }

  function csvImportFormular() {
    el('formular').innerHTML = '<h2 class="sec">CSV einfügen</h2><section class="card">' +
      '<div class="hinweis">Erste Zeile sind die Spaltennamen, getrennt mit Semikolon:<br>' +
      '<b>' + SPALTEN.join(';') + '</b><br>' +
      'Vorhandene Wörter werden überschrieben, neue kommen dazu. Nichts wird gelöscht.</div>' +
      '<textarea id="csvin" spellcheck="false" aria-label="CSV zum Einlesen" placeholder="' + SPALTEN.join(';') + '&#10;Klee;der;Klee;Nomen;pflanze;🍀;eine Wiesenpflanze …;Im Gras wächst Klee.;Woche 5"></textarea>' +
      '<div class="knopfreihe"><button class="btn" id="csvgo">Einlesen</button>' +
      '<button class="btn ghost" id="zu">Abbrechen</button></div><div id="csvfehler"></div></section>';
    el('zu').onclick = function () { el('formular').innerHTML = ''; };
    el('csvgo').onclick = csvEinlesen;
    hinspringen('formular');
  }

  function teileZeile(z) {
    var out = [], akt = '', inQ = false;
    for (var i = 0; i < z.length; i++) {
      var c = z[i];
      if (inQ) {
        if (c === '"' && z[i + 1] === '"') { akt += '"'; i++; }
        else if (c === '"') inQ = false;
        else akt += c;
      } else if (c === '"') inQ = true;
      else if (c === ';') { out.push(akt); akt = ''; }
      else akt += c;
    }
    out.push(akt);
    return out.map(function (t) { return t.trim(); });
  }

  function csvEinlesen() {
    var txt = el('csvin').value.replace(/\r/g, '').trim();
    var zeilen = txt.split('\n').filter(function (z) { return z.trim(); });
    if (zeilen.length < 2) { csvFehler(['Es fehlen Datenzeilen.']); return; }

    var kopf = teileZeile(zeilen[0]).map(function (t) { return t.toLowerCase(); });
    if (kopf.indexOf('wort') < 0) { csvFehler(['In der ersten Zeile fehlt die Spalte „wort“.']); return; }

    var gut = [], fehler = [];
    zeilen.slice(1).forEach(function (z, n) {
      var t = teileZeile(z), o = {};
      kopf.forEach(function (k, i) { if (SPALTEN.indexOf(k) >= 0) o[k] = t[i] || ''; });
      var zeile = 'Zeile ' + (n + 2) + ': ';
      if (!o.wort) { fehler.push(zeile + 'kein Wort'); return; }
      if (o.artikel && ['der', 'die', 'das'].indexOf(o.artikel) < 0) { fehler.push(zeile + 'Artikel „' + o.artikel + '“ ist ungültig'); return; }
      if (o.zahl && o.zahl !== 'mehrzahl') { fehler.push(zeile + 'Zahl „' + o.zahl + '“ ist ungültig, erlaubt ist nur „mehrzahl“'); return; }
      if (o.zahl === 'mehrzahl' && o.artikel && o.artikel !== 'die') { fehler.push(zeile + 'Mehrzahlwort mit Artikel „' + o.artikel + '“'); return; }
      if (!o.silben) o.silben = o.wort;
      if (o.silben.replace(/-/g, '') !== o.wort) { fehler.push(zeile + 'Sprechsilben ergeben nicht „' + o.wort + '“'); return; }
      if (!o.trennung) o.trennung = o.silben;
      if (o.trennung.replace(/-/g, '') !== o.wort) { fehler.push(zeile + 'Worttrennung ergibt nicht „' + o.wort + '“'); return; }
      if (o.satz && o.satz.indexOf(o.wort) < 0) { fehler.push(zeile + 'Beispielsatz enthält „' + o.wort + '“ nicht'); return; }
      if (!o.liste) o.liste = einst.aktiveListe || 'Merkwörter 1';
      gut.push(o);
    });

    if (fehler.length) { csvFehler(fehler.concat(['', 'Es wurde nichts gespeichert.'])); return; }
    if (!gut.length) { csvFehler(['Keine gültigen Zeilen gefunden.']); return; }

    var batch = db.batch();
    gut.forEach(function (o) {
      batch.set(db.collection('lernwoerter').doc(o.wort.toLowerCase()), {
        wort: o.wort, artikel: o.artikel || null, zahl: o.zahl || null, silben: o.silben, trennung: o.trennung, wortart: o.wortart || '',
        gruppe: o.gruppe || '', bild: o.bild || null, bedeutung: o.bedeutung || '',
        satz: o.satz || '', liste: o.liste
      }, { merge: true });
    });
    batch.commit().then(function () { melde(gut.length + ' Wörter eingelesen.'); laden(); })
      .catch(function (e) { csvFehler([e.message]); });
  }

  function csvFehler(liste) {
    el('csvfehler').innerHTML = '<div class="melden fehler">' + liste.map(esc).join('<br>') + '</div>';
  }

  // ==========================================================
  //  Reiter 3: Einstellungen
  // ==========================================================
  function tabEinstellungen() {
    var K = WA.config.klasse, listen = listenNamen();
    var typen = einst.typen || {};
    var stufe = einst.stufe || WA.config.stufe;

    var typHtml = Object.keys(WA.config.types).map(function (t) {
      var an = typen[t] !== false;
      return '<label><input type="checkbox" data-typ="' + t + '"' + (an ? ' checked' : '') + '>' +
        esc(TYPNAMEN[t] || t) + '</label>';
    }).join('');

    var stufenHtml = Object.keys(WA.config.stufen).map(function (s) {
      var d = WA.config.stufen[s];
      return '<option value="' + s + '"' + (stufe === s ? ' selected' : '') + '>' + s +
        ' (' + d.luftblasen + ' Luftblasen, ' + d.aufgaben + ' Aufgaben' +
        (d.hinweise ? ', mit Tipp' : ', ohne Tipp') + ')</option>';
    }).join('');

    return '<h2 class="sec">Wortliste der Woche</h2><section class="card">' +
      '<div class="hinweis">Die aktive Liste bildet den Schwerpunkt. Ein Teil der Aufgaben kommt aus ' +
      'früheren Listen, damit Gelerntes nicht verloren geht.</div>' +
      '<div class="raster">' +
      '<label class="feld">Aktive Liste<select id="e_liste"><option value="">alle Wörter gleichmäßig</option>' +
      listen.map(function (l) {
        return '<option value="' + esc(l.name) + '"' + (einst.aktiveListe === l.name ? ' selected' : '') +
          '>' + esc(l.name) + ' (' + l.anzahl + (l.anzahl === 1 ? ' Wort' : ' Wörter') + ')</option>';
      }).join('') + '</select></label>' +
      '<label class="feld">Anteil Wiederholung<select id="e_wdh">' +
      [0, 0.15, 0.25, 0.4, 0.5].map(function (p) {
        var akt = (einst.wiederholungAnteil == null ? 0.25 : einst.wiederholungAnteil) === p;
        return '<option value="' + p + '"' + (akt ? ' selected' : '') + '>' + Math.round(p * 100) + ' %</option>';
      }).join('') + '</select></label>' +
      '</div></section>' +

      '<h2 class="sec">Schwierigkeit</h2><section class="card">' +
      '<div class="raster" style="margin-bottom:16px">' +
      '<label class="feld">Stufe der Klasse<select id="e_stufe">' + stufenHtml + '</select></label>' +
      '<label class="feld">Tagesziel in Perlen<input type="number" id="e_tagesziel" min="20" max="1000" step="10" value="' +
        (einst.dailyGoalXp || WA.config.dailyGoalXp) + '"></label>' +
      '</div>' +
      '<h3 style="font-size:15px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-bottom:10px">Übungstypen</h3>' +
      '<div class="typen">' + typHtml + '</div>' +
      '<p class="muted" style="margin-top:12px;font-size:15px">Abgeschaltete Typen kommen in keinem Tauchgang vor. ' +
      'Ein Tauchrevier ohne aktive Typen zeigt keine Aufgaben mehr.</p></section>' +

      '<h2 class="sec">Bedenkzeit</h2><section class="card">' +
      '<div class="hinweis">Gegen reflexhaftes Durchklicken: Der Knopf ist für ein paar ' +
      'Sekunden gesperrt und zeigt so lange einen Countdown. 0 schaltet die Sperre ab.</div>' +
      '<div class="raster">' +
      '<label class="feld">Vor dem Prüfen (Sekunden)<input type="number" id="e_denkAntwort" min="0" max="30" value="' +
        (einst.denkAntwort == null ? WA.config.bedenkzeit.vorAntwort : einst.denkAntwort) + '"></label>' +
      '<label class="feld">Vor dem Weiter (Sekunden)<input type="number" id="e_denkWeiter" min="0" max="30" value="' +
        (einst.denkWeiter == null ? WA.config.bedenkzeit.vorWeiter : einst.denkWeiter) + '"></label>' +
      '</div></section>' +

      '<h2 class="sec">Klassenziel</h2><section class="card"><div class="raster">' +
      '<label class="feld">Anzahl Kinder<input type="number" id="e_kinder" min="1" max="40" value="' +
        (einst.kinder || K.kinder) + '"></label>' +
      '<label class="feld">Wochenziel je Kind<input type="number" id="e_proKind" min="10" max="2000" step="10" value="' +
        (einst.wochenzielProKind || K.wochenzielProKind) + '"></label>' +
      '<label class="feld">Ergibt zusammen<input type="text" id="e_summe" value="" readonly></label>' +
      '</div></section>' +

      '<div class="merker"><button class="btn big" id="e_speichern">Einstellungen speichern</button></div>';
  }

  function bindeEinstellungen() {
    function summe() {
      el('e_summe').value = ((+el('e_kinder').value || 0) * (+el('e_proKind').value || 0)) + ' Perlen pro Woche';
    }
    el('e_kinder').oninput = summe;
    el('e_proKind').oninput = summe;
    summe();

    el('e_speichern').onclick = function () {
      var typen = {};
      document.querySelectorAll('[data-typ]').forEach(function (c) { typen[c.getAttribute('data-typ')] = c.checked; });
      if (!Object.keys(typen).some(function (k) { return typen[k]; })) {
        melde('Mindestens ein Übungstyp muss aktiv bleiben.', 'fehler'); zeichnen(); return;
      }
      var daten = {
        aktiveListe: el('e_liste').value || null,
        wiederholungAnteil: parseFloat(el('e_wdh').value),
        stufe: el('e_stufe').value,
        typen: typen,
        dailyGoalXp: Math.max(20, +el('e_tagesziel').value || 100),
        denkAntwort: Math.min(30, Math.max(0, +el('e_denkAntwort').value || 0)),
        denkWeiter: Math.min(30, Math.max(0, +el('e_denkWeiter').value || 0)),
        kinder: Math.max(1, +el('e_kinder').value || 22),
        wochenzielProKind: Math.max(10, +el('e_proKind').value || WA.config.klasse.wochenzielProKind)
      };
      this.disabled = true; this.textContent = 'Wird gespeichert …';
      db.collection('einstellungen').doc('klasse').set(daten, { merge: true })
        .then(function () { melde('Einstellungen gespeichert.'); laden(); })
        .catch(function (e) { melde('Speichern fehlgeschlagen: ' + esc(e.message), 'fehler'); zeichnen(); });
    };
  }

  // ==========================================================
  //  Reiter 4: Kinder
  // ==========================================================
  // Wann war dieses Kind zuletzt aktiv? Grundlage fuer das Aufraeumen
  // am Schuljahresende (Speicherbegrenzung, Art. 5 Abs. 1 lit. e DSGVO).
  function letzterTag(f) {
    if (!f) return null;
    if (f.lastDay) return String(f.lastDay);
    var tage = Object.keys(f.days || {});
    return tage.length ? tage.sort().pop() : null;
  }
  function tageHer(tag) {
    if (!tag) return null;
    var t = new Date(tag + 'T00:00:00');
    if (isNaN(t)) return null;
    return Math.floor((Date.now() - t.getTime()) / 86400000);
  }
  function aktivText(f) {
    var tag = letzterTag(f), d = tageHer(tag);
    if (d === null) return '<span class="muted">nie</span>';
    if (d <= 0) return 'heute';
    if (d === 1) return 'gestern';
    if (d < 60) return 'vor ' + d + ' Tagen';
    return '<b style="color:var(--bad-d)">vor ' + d + ' Tagen</b>';
  }

  // Eine Zeile der Kinderliste: genau vier Knöpfe. „Zurücksetzen“ steht
  // bei jedem Kind, auch ohne Perlentaucher-Stand, und öffnet die Auswahl
  // (Perlentaucher und die anderen Plattformen) in resetFragen.
  function kinderZeile(k) {
    var f = staende[k.id];
    return '<tr><td><b>' + esc(k.vorname) + '</b>' + (k.testkind === true ? ' <span class="muted">(Testkind)</span>' : '') + '</td><td class="code">' + esc(fmtCode(k.id)) + '</td>' +
      '<td>' + (staendeFehler[k.id] ? 'nicht geladen' : f ? zahl(f.xp) + ' Perlen' : 'noch nie angemeldet') + '</td>' +
      '<td>' + (staendeFehler[k.id] ? '<span class="muted">unbekannt</span>' : aktivText(f)) + '</td>' +
      '<td style="white-space:nowrap">' +
      '<button class="btn ghost mini" data-auskunft="' + esc(k.id) + '">Auskunft</button> ' +
      '<button class="btn ghost mini" data-reset="' + esc(k.id) + '">Zurücksetzen</button> ' +
      '<button class="btn ghost mini" data-kindweg="' + esc(k.id) + '">Sperren</button> ' +
      '<button class="btn ghost mini danger" data-kindloeschen="' + esc(k.id) + '">Löschen</button></td></tr>';
  }

  function tabKinder() {
    var zeilen = kinder.map(kinderZeile).join('');

    return '<h2 class="sec">Freigeschaltete Kinder</h2><section class="card">' +
      '<div class="hinweis"><b>Sperren</b> macht nur den Aufkleber unbrauchbar; der Spielstand bleibt liegen. ' +
      '<b>Löschen</b> entfernt Kind, Fortschritt, alle Bilder und die Stände in ' + plattformNamen() + ' endgültig – das ist ' +
      'der Weg, wenn Eltern die Löschung verlangen oder das Schuljahr zu Ende ist. <b>Auskunft</b> lädt alles ' +
      'herunter, was zu diesem Kind gespeichert ist, im Perlentaucher und in ' + plattformNamen() + '. ' +
      '<b>Zurücksetzen</b> öffnet unter der Liste eine Auswahl: den Perlentaucher oder eine einzelne andere ' +
      'Plattform. Gelöscht wird erst nach einer Nachfrage. Die eigenen Einträge in der Flaschenpost und im KI-Korallenriff liegen nur auf den Geräten der Kinder.</div>' +
      '<div class="tabwrap">' +
      '<table class="tabelle"><thead><tr><th>Vorname</th><th>Code</th><th>Stand</th><th>Zuletzt aktiv</th><th></th></tr></thead><tbody>' +
      (zeilen || '<tr><td colspan="5" class="muted">Noch keine Kinder freigeschaltet.</td></tr>') +
      '</tbody></table></div>' +
      '<div class="knopfreihe" style="margin-top:12px">' +
      '<button class="btn ghost" id="alteraeumen">Lange inaktive Kinder löschen …</button></div>' +
      '</section>' +

      '<h2 class="sec">Kinder freischalten</h2><section class="card">' +
      '<div class="hinweis">Hier fügst du den Inhalt der Datei <b>kinder.json</b> ein, die zusammen mit dem ' +
      'Aufkleberbogen erzeugt wurde. Vorhandene Kinder werden nicht doppelt angelegt, ihr Spielstand bleibt erhalten.</div>' +
      '<textarea id="json" spellcheck="false" aria-label="Kinderliste als JSON" placeholder=\'[{"vorname": "Lina", "code": "K7PM4XRT"}]\'></textarea>' +
      '<div class="knopfreihe"><button class="btn" id="importieren">Kinder freischalten</button></div>' +
      '<div id="ergebnis"></div></section><div id="resetfeld"></div>';
  }

  // ==========================================================
  //  Reiter: Pixelbilder
  //  Die Bilder liegen im Fortschritt des Kindes. Sie sind nur
  //  hier und für das Kind selbst sichtbar, nicht für die Klasse.
  // ==========================================================
  // Zeichnen und Speicherformat stecken in js/malen.js,
  // damit Kinder-App und Lehrerbereich dasselbe benutzen.
  //
  // Mit Zwischenspeicher: zeichnen() baut bei JEDEM Reiterwechsel alles
  // neu, und jede Vorschau bedeutet eine Zeichenflaeche plus eine
  // PNG-Kodierung. Bei 300 Bildern waren das 300 Kodierungen am Stück,
  // jedes Mal von vorn. Der Schluessel enthaelt den Zeitstempel des
  // Bildes, damit eine geaenderte Fassung nicht aus dem Speicher kommt.
  var vorschauSpeicher = {};
  function bildVorschau(b, px) {
    var k = b.id + '|' + (b.ts || 0) + '|' + (px || 96) + '|' + ((b.px || b.striche || '').length);
    if (vorschauSpeicher[k]) return vorschauSpeicher[k];
    var d = WA.malen.vorschau(b, px);
    vorschauSpeicher[k] = d;
    return d;
  }

  // Die Bilder liegen in einer eigenen Sammlung und werden in EINER
  // Abfrage geholt (bilderAlleHolen), damit die Vorschaubilder unter
  // den Namen sofort da sind. Bei 22 Kindern ist das schneller als 22
  // einzelne Abfragen.
  var bilderVon = {};        // code -> Liste von Bildern

  function tabBilder() {
    var bloecke = kinder.map(function (k) {
      var f = staende[k.id];
      var rest = (f && f.mal && f.mal.rest) || 0;
      var geladen = bilderVon[k.id];
      var inhalt;

      if (!geladen || geladen === 'laedt') {
        inhalt = '<p class="muted">Wird geladen …</p>';
      } else if (!geladen.length) {
        inhalt = '<p class="muted">Dieses Kind hat noch nichts gemalt.</p>';
      } else {
        inhalt = '<div class="bildgalerie">' + geladen.slice()
          .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); })
          .map(function (b) {
            var frei = b.art === 'frei';
            return '<figure class="bildkarte' + (b.fertig ? ' fertig' : '') + '">' +
              '<button class="bildgross" data-gross="' + esc(k.id) + '" data-bnr="' + esc(String(b.id)) +
              '" aria-label="Bild von ' + esc(k.vorname) + ' groß ansehen">' +
              '<img src="' + bildVorschau(b, 120) + '" alt="' + (frei ? 'Zeichnung' : 'Pixelbild') +
              '" width="120" height="120" loading="lazy"></button>' +
              '<figcaption>' + (frei ? 'gezeichnet' : 'Pixel') + ' · ' + (b.fertig ? 'fertig' : 'in Arbeit') +
              '</figcaption></figure>';
          }).join('') + '</div>';
      }

      return '<h3 class="malname">' + esc(k.vorname) +
        ' <span class="chip">' + Math.round(rest / 60) + ' Min. Malzeit übrig</span>' +
        (Array.isArray(geladen) && geladen.length
          ? ' <span class="muted" style="font-size:15px">' + geladen.length +
            (geladen.length === 1 ? ' Bild' : ' Bilder') + '</span>' : '') +
        '</h3>' + inhalt;
    }).join('');

    return '<h2 class="sec">Bilder der Kinder</h2>' +
      '<div class="hinweis">Die Kinder bekommen für jedes erreichte Tagesziel ' +
      esc(String(WA.config.malen.minutenProZiel)) + ' Minuten Malzeit, höchstens ' +
      esc(String(WA.config.malen.maxGuthabenMinuten)) + ' Minuten Guthaben. ' +
      'Die Bilder sehen nur das Kind selbst und du. Tippe ein Bild an, um es groß zu sehen. ' +
      'Zum Ausdrucken einfach diese Seite drucken.</div>' +
      (bloecke || '<section class="card"><p class="muted">Noch sind keine Kinder freigeschaltet.</p></section>') +
      '<div id="bildschau"></div>';
  }

  // Das große Bild über der Seite
  function bildSchau(code, nr) {
    var liste = bilderVon[code];
    if (!Array.isArray(liste)) return;
    var b = liste.filter(function (x) { return String(x.id) === String(nr); })[0];
    if (!b) return;
    var k = kinder.filter(function (x) { return x.id === code; })[0];
    var frei = b.art === 'frei';
    el('bildschau').innerHTML =
      '<div class="bildlupe" id="bildlupe"><div class="lupeinhalt">' +
      '<img src="' + bildVorschau(b, 900) + '" alt="' + (frei ? 'Zeichnung' : 'Pixelbild') + '">' +
      '<div class="lupetext"><b>' + esc(k ? k.vorname : '') + '</b> · ' +
      (frei ? 'gezeichnet' : 'Pixelbild') + ' · ' + (b.fertig ? 'fertig' : 'in Arbeit') +
      (b.ts ? ' · ' + esc(tagVon(b.ts)) : '') + '</div>' +
      '<button class="btn ghost" id="lupezu">Schließen</button>' +
      '</div></div>';
    el('bildlupe').onclick = function (e) {
      if (e.target === this || e.target.id === 'lupezu') el('bildschau').innerHTML = '';
    };
    el('lupezu').onclick = function () { el('bildschau').innerHTML = ''; };
  }

  // Alle Bilder in einem Rutsch holen: eine Abfrage statt einer je
  // Kind. Löschmarken (geloescht) sind keine Bilder und fliegen raus.
  var bilderLaufen = false;

  function bilderAlleHolen() {
    if (bilderLaufen) return Promise.resolve();
    bilderLaufen = true;
    kinder.forEach(function (k) { if (!bilderVon[k.id]) bilderVon[k.id] = 'laedt'; });
    zeichnen();
    return db.collection('bilder').get()
      .then(function (snap) {
        var nach = {};
        kinder.forEach(function (k) { nach[k.id] = []; });
        snap.forEach(function (d) {
          var x = d.data();
          if (x.geloescht || !x.code) return;
          if (!nach[x.code]) nach[x.code] = [];
          nach[x.code].push(x);
        });
        Object.keys(nach).forEach(function (code) { bilderVon[code] = nach[code]; });
        zeichnen();
      })
      .catch(function (e) {
        kinder.forEach(function (k) { if (bilderVon[k.id] === 'laedt') bilderVon[k.id] = []; });
        bilderLaufen = false;
        melde('Bilder konnten nicht geladen werden: ' + esc(e.message) +
          (e.code === 'permission-denied'
            ? ' Wahrscheinlich sind die Firestore-Regeln noch nicht aktualisiert.' : ''), 'fehler');
        zeichnen();
      });
  }

  // ==========================================================
  //  Reiter: Sachthemen
  //  Fragen für den Sachunterricht. Ein neues Thema entsteht
  //  einfach dadurch, dass du Fragen mit einem neuen Themennamen
  //  anlegst – dafür ist keine Änderung am Programm nötig.
  // ==========================================================
  var filterThema = '';

  function themenNamen() {
    var s = {};
    fragen.forEach(function (f) { if (f.thema) s[f.thema] = (s[f.thema] || 0) + 1; });
    return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'de'); })
      .map(function (n) { return { name: n, anzahl: s[n] }; });
  }

  function tabThemen() {
    if (!fragen.length) {
      return '<section class="card"><h2 style="margin-bottom:10px">Noch keine Fragen in der Datenbank</h2>' +
        '<p class="muted" style="margin-bottom:14px">Die App benutzt gerade die ' + (WA.fragen || []).length +
        ' mitgelieferten Fragen zum Thema Feuer aus der Datei. Übernimm sie einmalig in die Datenbank, ' +
        'danach kannst du sie hier ändern, löschen und ergänzen.</p>' +
        '<button class="btn" id="fragenuebernehmen">Die ' + (WA.fragen || []).length + ' Fragen übernehmen</button></section>';
    }

    var themen = themenNamen();
    var sichtbar = fragen.filter(function (f) { return !filterThema || f.thema === filterThema; });
    var zeilen = sichtbar.map(function (f) {
      var richtige = Array.isArray(f.richtig) ? f.richtig : [f.richtig];
      var art = ARTEN[f.art] ? f.art : 'wahl';
      var ant;
      if (art === 'beschriften') {
        var g = WA.grafiken[f.grafik];
        ant = g
          ? '<b class="richtig">' + esc(g.titel) + '</b> · ' +
            WA.grafikPunkte(f.grafik, f.antworten).map(function (p, i) {
              return (i + 1) + ' ' + esc(p.label);
            }).join(' · ')
          : '<span class="muted">Bild „' + esc(f.grafik || '?') + '“ gibt es nicht mehr</span>';
      } else if (art === 'merken') {
        ant = '<span class="muted">' + esc(f.loesung || '') + '</span>';
      } else if (art === 'reihenfolge') {
        ant = (f.antworten || []).map(function (a) { return esc(a); }).join(' <b class="richtig">→</b> ');
      } else {
        ant = (f.antworten || []).map(function (a) {
          return richtige.indexOf(a) >= 0
            ? '<b class="richtig">' + esc(a) + '</b>'
            : '<span class="muted">' + esc(a) + '</span>';
        }).join(' · ');
      }
      return '<tr><td><span class="chip">' + esc(f.thema) + '</span></td>' +
        '<td class="muted">' + esc(f.bereich) + '<div class="muted" style="font-size:13px">' +
        esc(ARTEN[art].name) + '</div></td>' +
        '<td><b>' + esc(f.frage) + '</b><div class="antw">' + ant + '</div>' +
        (f.erklaerung ? '<div class="muted" style="font-size:14px">' + esc(f.erklaerung) + '</div>' : '') + '</td>' +
        '<td class="num">' + esc(String(f.schwierigkeit || 2)) + '</td>' +
        '<td style="white-space:nowrap">' +
        '<button class="btn ghost mini" data-fbearbeiten="' + esc(f.id) + '">Ändern</button> ' +
        '<button class="btn ghost mini danger" data-floeschen="' + esc(f.id) + '">Löschen</button></td></tr>';
    }).join('');

    var filter = '<select class="klein" id="fthema" aria-label="Nach Thema filtern"><option value="">alle Themen (' + fragen.length + ')</option>' +
      themen.map(function (t) {
        return '<option value="' + esc(t.name) + '"' + (filterThema === t.name ? ' selected' : '') +
          '>' + esc(t.name) + ' (' + t.anzahl + ')</option>';
      }).join('') + '</select>';

    return '<div class="hinweis">Drei Arten von Aufgaben: <b>Antwortfrage</b> (auswählen), ' +
      '<b>Reihenfolge</b> (Schritte ordnen) und <b>Erst denken</b> (selbst überlegen, dann mit der ' +
      'Musterlösung vergleichen und sich einschätzen – ohne Perlen). ' +
      'Die erste Antwort in der Liste ist nicht automatisch die richtige – ' +
      'die richtige wird beim Anlegen ausgewählt und hier <b>fett</b> angezeigt. ' +
      'Beim Üben werden die Antworten gemischt. Die <b>Erklärung</b> sehen die Kinder nach jeder Antwort; ' +
      'sie ist der eigentliche Lerneffekt.</div>' +
      '<section class="card">' +
      '<div class="knopfreihe" style="margin:0 0 14px">' + filter +
      '<button class="btn mini" id="fneu">Neue Aufgabe</button>' +
      '<button class="btn ghost mini" id="fexport">Als CSV sichern</button>' +
      '<button class="btn ghost mini" id="fabgleich">Mitgelieferte Fragen abgleichen</button></div>' +
      '<div class="tabwrap"><table class="tabelle"><thead><tr>' +
      '<th>Thema</th><th>Bereich</th><th>Frage und Antworten</th><th>Stufe</th><th></th>' +
      '</tr></thead><tbody>' + (zeilen ||
        '<tr><td colspan="5" class="muted">Keine Fragen in diesem Thema.</td></tr>') +
      '</tbody></table></div></section><div id="fformular"></div>';
  }

  // Die drei Aufgabenarten im Sachunterricht.
  var ARTEN = {
    wahl:        { name: 'Antwortfrage',   hilfe: 'Die Kinder wählen aus mehreren Antworten aus.' },
    reihenfolge: { name: 'Reihenfolge',    hilfe: 'Die Kinder bringen die Schritte in die richtige Reihenfolge. Schreibe sie hier in der richtigen Reihenfolge auf.' },
    merken:      { name: 'Erst denken',    hilfe: 'Die Kinder überlegen selbst, lesen dann die Musterlösung und schätzen sich ein. Diese Aufgabe gibt keine Perlen.' },
    beschriften: { name: 'Bild beschriften', hilfe: 'Die Kinder ordnen den nummerierten Stellen im Bild die richtigen Begriffe zu. Die Bilder sind fest eingebaut; neue kann ich ergänzen.' }
  };
  var ANTWORTFELDER = 6;

  // Liest zusammen, was gerade im Formular steht – für den Wechsel der Art.
  function formularLesen() {
    if (!el('f_frage')) return null;
    var ant = [], richtige = [];
    for (var i = 0; i < ANTWORTFELDER; i++) {
      var e = el('f_a' + i);
      if (!e) continue;
      var v = e.value.trim();
      ant.push(v);
      var r = el('f_r' + i);
      if (v && r && r.checked) richtige.push(v);
    }
    if (el('f_grafik')) {
      // Beim Beschriften stehen in "antworten" die angekreuzten Stellen.
      ant = [];
      document.querySelectorAll('[data-punkt]').forEach(function (c) {
        if (c.checked) ant.push(c.getAttribute('data-punkt'));
      });
      richtige = [];
    }
    return {
      thema: el('f_thema').value, bereich: el('f_bereich').value,
      schwierigkeit: Number(el('f_stufe').value) || 2,
      art: el('f_art') ? el('f_art').value : 'wahl',
      frage: el('f_frage').value, antworten: ant, richtig: richtige,
      loesung: el('f_loesung') ? el('f_loesung').value : '',
      grafik: el('f_grafik') ? el('f_grafik').value : '',
      erklaerung: el('f_erklaerung').value
    };
  }

  /* Die Grafik im Formular zeigen, mit den Nummern der angekreuzten Stellen */
  function grafikVorschau() {
    var wo = el('f_vorschau');
    if (!wo) return;
    var key = el('f_grafik').value;
    var ids = [];
    document.querySelectorAll('[data-punkt]').forEach(function (c) {
      if (c.checked) ids.push(c.getAttribute('data-punkt'));
    });
    var punkte = WA.grafikPunkte(key, ids), ma = WA.grafikMasse(key);
    wo.innerHTML = '<div class="schildbild"><div class="schildflaeche" style="aspect-ratio:' +
      ma.breite + '/' + ma.hoehe + ';width:min(100%, calc(240px * ' + ma.breite + ' / ' + ma.hoehe + '))">' +
      WA.grafikSvg(key) + punkte.map(function (p, i) {
        return '<span class="marke" style="left:' + p.x + '%;top:' + p.y + '%">' + (i + 1) + '</span>';
      }).join('') + '</div></div>' +
      '<p class="muted" style="font-size:15px">' + (punkte.length
        ? punkte.map(function (p, i) { return (i + 1) + ' ' + esc(p.label); }).join(' · ')
        : 'Es ist keine Stelle angekreuzt.') + '</p>';
  }

  function frageFormular(id, vorlage) {
    var f = vorlage || fragen.filter(function (x) { return x.id === id; })[0] ||
      { id: '', thema: filterThema || 'feuer', bereich: '', schwierigkeit: 2, art: 'wahl',
        frage: '', antworten: ['', '', ''], richtig: [], loesung: '', grafik: '', erklaerung: '' };
    var neu = !id;
    var art = ARTEN[f.art] ? f.art : 'wahl';
    var anzahl = art === 'reihenfolge' ? ANTWORTFELDER : 4;
    var ant = (f.antworten || []).concat(['', '', '', '', '', '']).slice(0, anzahl);
    var richtige = Array.isArray(f.richtig) ? f.richtig : (f.richtig ? [f.richtig] : []);

    var mitte;
    if (art === 'beschriften') {
      var liste = WA.grafikListe();
      var key = WA.grafiken[f.grafik] ? f.grafik : liste[0].id;
      var gewaehlt = (f.antworten || []).filter(function (a) { return a; });
      mitte = '<h3 class="merker">Bild und Stellen</h3>' +
        '<p class="muted" style="margin-bottom:10px;font-size:15px">' + esc(ARTEN.beschriften.hilfe) +
        ' Kreuze an, welche Stellen beschriftet werden sollen – mindestens zwei.</p>' +
        '<label class="feld" style="max-width:360px">Bild<select id="f_grafik" style="width:100%">' +
        liste.map(function (g) {
          return '<option value="' + esc(g.id) + '"' + (key === g.id ? ' selected' : '') +
            '>' + esc(g.titel) + ' (' + g.punkte + ' Stellen)</option>';
        }).join('') + '</select></label>' +
        '<div id="f_stellen">' + WA.grafiken[key].punkte.map(function (p) {
          var an = !gewaehlt.length || gewaehlt.indexOf(p.id) >= 0;
          // Der Text steht im <label>, nicht daneben. Sonst hat das
          // Kaestchen keinen Namen, und ein Klick auf den Text schaltet
          // es nicht mit - bei 24 Pixeln ein unnoetig kleines Ziel.
          return '<div class="antwzeile"><label class="antwlabel">' +
            '<input type="checkbox" data-punkt="' + esc(p.id) + '"' +
            (an ? ' checked' : '') + '><span>' + esc(p.label) + '</span></label></div>';
        }).join('') + '</div>' +
        '<div id="f_vorschau" style="margin-top:12px;max-width:280px"></div>';
    } else if (art === 'merken') {
      mitte = '<h3 class="merker">Musterlösung</h3>' +
        '<p class="muted" style="margin-bottom:10px;font-size:15px">' + esc(ARTEN.merken.hilfe) + '</p>' +
        feld('f_loesung', 'So könnte die Antwort lauten', f.loesung || '');
    } else if (art === 'reihenfolge') {
      mitte = '<h3 class="merker">Schritte in der richtigen Reihenfolge</h3>' +
        '<p class="muted" style="margin-bottom:10px;font-size:15px">' + esc(ARTEN.reihenfolge.hilfe) +
        ' Beim Üben werden sie gemischt.</p>' +
        ant.map(function (a, i) {
          return '<div class="antwzeile"><span class="chip" aria-hidden="true">' + (i + 1) + '</span>' +
            '<input type="text" id="f_a' + i + '" value="' + esc(a) + '" aria-label="Schritt ' + (i + 1) +
            '" placeholder="Schritt ' + (i + 1) +
            (i > 2 ? ' (kann leer bleiben)' : '') + '"></div>';
        }).join('');
    } else {
      mitte = '<h3 class="merker">Antworten – alle richtigen ankreuzen</h3>' +
        '<p class="muted" style="margin-bottom:10px;font-size:15px">Meist ist genau eine Antwort richtig. ' +
        'Es dürfen aber mehrere sein – dann zählt jede davon als richtig.</p>' +
        ant.map(function (a, i) {
          return '<div class="antwzeile"><input type="checkbox" id="f_r' + i + '"' +
            ' aria-label="Antwort ' + (i + 1) + ' ist richtig"' +
            ((a && richtige.indexOf(a) >= 0) || (neu && i === 0 && !richtige.length) ? ' checked' : '') + '>' +
            '<input type="text" id="f_a' + i + '" value="' + esc(a) + '" aria-label="Antwort ' + (i + 1) +
            '" placeholder="Antwort ' + (i + 1) +
            (i > 1 ? ' (kann leer bleiben)' : '') + '"></div>';
        }).join('');
    }

    el('fformular').innerHTML = '<h2 class="sec">' + (neu ? 'Neue Aufgabe' : 'Aufgabe ändern') + '</h2>' +
      '<section class="card"><div class="raster">' +
      feld('f_thema', 'Thema', f.thema) +
      feld('f_bereich', 'Bereich (z. B. loeschen)', f.bereich) +
      '<label class="feld">Stufe<select id="f_stufe" class="klein">' +
      [1, 2, 3].map(function (n) {
        return '<option value="' + n + '"' + (Number(f.schwierigkeit) === n ? ' selected' : '') + '>' + n + '</option>';
      }).join('') + '</select></label>' +
      '<label class="feld">Art<select id="f_art" class="klein">' +
      Object.keys(ARTEN).map(function (k) {
        return '<option value="' + k + '"' + (art === k ? ' selected' : '') + '>' + esc(ARTEN[k].name) + '</option>';
      }).join('') + '</select></label>' +
      '</div>' +
      '<div style="margin-top:14px">' + feld('f_frage', 'Frage', f.frage) + '</div>' +
      mitte +
      '<div style="margin-top:14px">' + feld('f_erklaerung', 'Erklärung nach der Antwort', f.erklaerung) + '</div>' +
      '<div class="knopfreihe"><button class="btn" id="fspeichern">Speichern</button>' +
      '<button class="btn ghost" id="fzu">Abbrechen</button></div><div id="ffehler"></div></section>';

    el('fzu').onclick = function () { el('fformular').innerHTML = ''; };
    el('fspeichern').onclick = function () { frageSpeichern(id); };
    el('f_art').onchange = function () {
      var v = formularLesen();
      // Antworten und Stellen lassen sich nicht ineinander übersetzen.
      if ((v.art === 'beschriften') !== (art === 'beschriften')) v.antworten = [];
      frageFormular(id, v);
    };
    if (el('f_grafik')) {
      el('f_grafik').onchange = function () {
        var v = formularLesen();
        v.antworten = [];                // neues Bild, alle Stellen an
        frageFormular(id, v);
      };
      document.querySelectorAll('[data-punkt]').forEach(function (c) { c.onchange = grafikVorschau; });
      grafikVorschau();
    }
    el('f_frage').focus();
    hinspringen('fformular');
  }

  function frageSpeichern(id) {
    var art = el('f_art') ? el('f_art').value : 'wahl';
    if (!ARTEN[art]) art = 'wahl';
    var ant = [], richtige = [];
    for (var i = 0; i < ANTWORTFELDER; i++) {
      var e = el('f_a' + i);
      if (!e) continue;
      var v = e.value.trim();
      var r = el('f_r' + i);
      ant.push(v);
      if (v && r && r.checked) richtige.push(v);
    }
    var frage = el('f_frage').value.trim();
    var loesung = el('f_loesung') ? el('f_loesung').value.trim() : '';
    var grafik = el('f_grafik') ? el('f_grafik').value : '';
    if (art === 'beschriften') {
      ant = [];
      document.querySelectorAll('[data-punkt]').forEach(function (c) {
        if (c.checked) ant.push(c.getAttribute('data-punkt'));
      });
      richtige = [];
    }
    var gefuellt = ant.filter(function (a) { return a; });
    var doppelt = gefuellt.length !== gefuellt.filter(function (a, i2) { return gefuellt.indexOf(a) === i2; }).length;

    var fehler = null;
    if (!frage) fehler = 'Die Frage fehlt.';
    else if (art === 'merken') {
      if (!loesung) fehler = 'Die Musterlösung fehlt.';
    } else if (art === 'beschriften') {
      if (!WA.grafiken[grafik]) fehler = 'Es ist kein Bild ausgewählt.';
      else if (gefuellt.length < 2) fehler = 'Es müssen mindestens zwei Stellen angekreuzt sein.';
    } else if (art === 'reihenfolge') {
      if (gefuellt.length < 3) fehler = 'Es braucht mindestens drei Schritte.';
      else if (doppelt) fehler = 'Zwei Schritte sind gleich.';
    } else {
      if (gefuellt.length < 2) fehler = 'Es braucht mindestens zwei Antworten.';
      else if (!richtige.length) fehler = 'Es ist keine richtige Antwort angekreuzt.';
      else if (richtige.length === gefuellt.length) fehler = 'Es sind alle Antworten als richtig angekreuzt – dann gibt es nichts zu entscheiden.';
      else if (doppelt) fehler = 'Zwei Antworten sind gleich.';
    }
    if (fehler) { el('ffehler').innerHTML = '<div class="melden fehler">' + esc(fehler) + '</div>'; return; }

    var thema = (el('f_thema').value.trim() || 'feuer').toLowerCase();
    var daten = {
      thema: thema,
      bereich: (el('f_bereich').value.trim() || 'allgemein').toLowerCase(),
      schwierigkeit: Number(el('f_stufe').value) || 2,
      art: art,
      frage: frage,
      antworten: art === 'merken' ? [] : gefuellt,
      richtig: art === 'wahl' ? richtige : [],
      loesung: art === 'merken' ? loesung : '',
      grafik: art === 'beschriften' ? grafik : '',
      erklaerung: el('f_erklaerung').value.trim(),
      aktiv: true
    };
    var schluessel = id || (thema.slice(0, 4) + '-' + Date.now().toString(36));
    el('ffehler').innerHTML = '<div class="melden">Wird gespeichert …</div>';
    db.collection('quizfragen').doc(schluessel).set(daten)
      .then(function () { melde('Frage gespeichert.'); el('fformular').innerHTML = ''; laden(); })
      .catch(function (e) {
        el('ffehler').innerHTML = '<div class="melden fehler">Fehlgeschlagen: ' + esc(e.message) +
          (e.code === 'permission-denied'
            ? '<br>Wahrscheinlich fehlt der Block für <b>quizfragen</b> in den Firestore-Regeln.' : '') + '</div>';
      });
  }

  // Die mitgelieferten Fragen in die Datenbank schreiben. Fragen mit
  // derselben Kennung werden überschrieben, neue kommen dazu, eigene
  // bleiben unberührt. Nötig, wenn zu einer bestehenden Sammlung
  // korrigierte oder neue Fragen dazukommen.
  function fragenUebernehmen(abgleich) {
    var liste = WA.fragen || [];
    if (!liste.length) return;
    if (abgleich) {
      var vorhanden = {}, neue = 0, geaendert = 0;
      fragen.forEach(function (f) { vorhanden[f.id] = f; });
      liste.forEach(function (f) {
        if (!vorhanden[f.id]) neue++;
        else if (JSON.stringify(vorhanden[f.id].richtig) !== JSON.stringify(f.richtig) ||
                 JSON.stringify(vorhanden[f.id].antworten) !== JSON.stringify(f.antworten) ||
                 (vorhanden[f.id].art || 'wahl') !== (f.art || 'wahl') ||
                 (vorhanden[f.id].loesung || '') !== (f.loesung || '') ||
                 (vorhanden[f.id].grafik || '') !== (f.grafik || '') ||
                 vorhanden[f.id].frage !== f.frage ||
                 vorhanden[f.id].erklaerung !== f.erklaerung) geaendert++;
      });
      if (!neue && !geaendert) { melde('Alles ist schon auf dem neuesten Stand.'); zeichnen(); return; }
      if (!confirm('Abgleich mit den mitgelieferten Fragen:\n\n' +
        neue + ' neue Fragen kommen dazu\n' +
        geaendert + ' vorhandene Fragen werden überschrieben\n\n' +
        'Eigene Fragen bleiben unberührt. Fortfahren?')) return;
    }
    var paket = db.batch();
    liste.forEach(function (f) {
      paket.set(db.collection('quizfragen').doc(f.id), {
        thema: f.thema, bereich: f.bereich, schwierigkeit: f.schwierigkeit,
        art: f.art || 'wahl',
        frage: f.frage, antworten: f.antworten, richtig: f.richtig,
        loesung: f.loesung || '', grafik: f.grafik || '',
        erklaerung: f.erklaerung, aktiv: true
      });
    });
    paket.commit()
      .then(function () { melde(liste.length + ' Fragen übernommen.'); laden(); })
      .catch(function (e) {
        melde('Fehlgeschlagen: ' + esc(e.message) +
          (e.code === 'permission-denied'
            ? ' Wahrscheinlich fehlt der Block für quizfragen in den Firestore-Regeln.' : ''), 'fehler');
        zeichnen();
      });
  }

  function fragenExport() {
    var kopf = ['id', 'thema', 'bereich', 'schwierigkeit', 'art', 'frage', 'antworten (mit | getrennt)', 'richtig', 'loesung', 'grafik', 'erklaerung'];
    var zeilen = [kopf.join(';')].concat(fragen.map(function (f) {
      return [f.id, f.thema, f.bereich, f.schwierigkeit, f.art || 'wahl', f.frage,
              (f.antworten || []).join('|'),
              (Array.isArray(f.richtig) ? f.richtig : [f.richtig]).join('|'),
              f.loesung || '', f.grafik || '', f.erklaerung]
        .map(function (x) {
          // Wie beim Wörter-Export: Semikolons und Anführungszeichen
          // werden gequotet, nicht stillschweigend ersetzt. Vorher wurde
          // aus einem ";" im Fragentext ein "," – die Frage kam also
          // verändert aus dem Export zurück.
          var t = String(x == null ? '' : x);
          return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
        }).join(';');
    }));
    el('fformular').innerHTML = '<h2 class="sec">Fragen als CSV</h2><section class="card">' +
      '<div class="hinweis">Zum Sichern oder zum Weiterarbeiten in einer Tabelle.</div>' +
      '<textarea id="fcsv" spellcheck="false" aria-label="Fragen als CSV" style="min-height:260px"></textarea>' +
      '<div class="knopfreihe"><button class="btn ghost" id="fzu2">Schließen</button></div></section>';
    el('fcsv').value = zeilen.join('\n');
    el('fcsv').select();
    el('fzu2').onclick = function () { el('fformular').innerHTML = ''; };
    hinspringen('fformular');
  }

  function bindeThemen() {
    var u = el('fragenuebernehmen');
    if (u) { u.onclick = function () { fragenUebernehmen(false); }; return; }
    el('fabgleich').onclick = function () { fragenUebernehmen(true); };
    el('fthema').onchange = function () { filterThema = this.value; zeichnen(); };
    el('fneu').onclick = function () { frageFormular(null); };
    el('fexport').onclick = fragenExport;
    document.querySelectorAll('[data-fbearbeiten]').forEach(function (b) {
      b.onclick = function () { frageFormular(b.getAttribute('data-fbearbeiten')); };
    });
    document.querySelectorAll('[data-floeschen]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-floeschen');
        var f = fragen.filter(function (x) { return x.id === id; })[0];
        if (!confirm('Diese Frage löschen?\n\n' + (f ? f.frage : ''))) return;
        db.collection('quizfragen').doc(id).delete()
          .then(function () { melde('Frage gelöscht.'); laden(); })
          .catch(function (e) { alert('Fehler: ' + e.message); });
      };
    });
  }

  // ==========================================================
  //  Reiter: Auswertung
  //  Nicht "wer hat wie viel geübt", sondern "welche Wörter machen
  //  der Klasse Mühe". Gerechnet wird über alle Kinder zusammen.
  // ==========================================================
  var auswListe = '';          // Filter auf eine Wortliste

  function wortZahlen() {
    var sicherAb = WA.config.masteredAfter || 3;
    var proWort = {};
    woerter.forEach(function (w) {
      if (auswListe && w.liste !== auswListe) return;
      proWort[w.id] = { wort: w, kinder: 0, ok: 0, wr: 0, sicher: 0, unsicher: 0 };
    });
    kinder.forEach(function (k) {
      var f = staende[k.id];
      if (!f || !f.words) return;
      Object.keys(f.words).forEach(function (id) {
        var z = proWort[id];
        if (!z) return;
        var st = f.words[id] || {}, ok = zahl(st.ok), wr = zahl(st.wr);
        if (ok + wr === 0) return;
        z.kinder++; z.ok += ok; z.wr += wr;
        if (ok >= sicherAb) z.sicher++; else z.unsicher++;
      });
    });
    return Object.keys(proWort).map(function (id) {
      var z = proWort[id];
      z.antworten = z.ok + z.wr;
      z.quote = z.antworten ? z.ok / z.antworten : null;
      return z;
    });
  }

  function tabAuswertung() {
    var alle = wortZahlen();
    var geuebt = alle.filter(function (z) { return z.antworten > 0; });
    var offen = alle.filter(function (z) { return z.antworten === 0; });
    var listen = listenNamen();

    if (!geuebt.length) {
      return '<h2 class="sec">Auswertung</h2><section class="card"><p class="muted">' +
        'Noch hat niemand genug geübt, um etwas auswerten zu können.</p></section>';
    }

    var gesamtOk = geuebt.reduce(function (s, z) { return s + z.ok; }, 0);
    var gesamtWr = geuebt.reduce(function (s, z) { return s + z.wr; }, 0);

    // Für die Rangliste nur Wörter mit etwas Substanz. Ein Wort, das
    // ein einziges Kind einmal falsch hatte, sagt nichts über die Klasse.
    var muehe = geuebt.filter(function (z) { return z.antworten >= 4 && z.kinder >= 2 && z.wr > 0; })
      .sort(function (a, b) { return (a.quote - b.quote) || (b.wr - a.wr); })
      .slice(0, 10);

    var rang = muehe.length ? '<ol class="muehe">' + muehe.map(function (z) {
      return '<li><span class="mwort">' + esc(z.wort.wort) + '</span>' +
        '<span class="mbar"><i style="width:' + Math.round(z.quote * 100) + '%"></i></span>' +
        '<span class="mzahl">' + Math.round(z.quote * 100) + ' %</span>' +
        '<span class="muted">' + z.wr + ' Fehler bei ' + z.kinder + ' Kindern</span></li>';
    }).join('') + '</ol>'
      : '<p class="muted">Noch kein Wort, das mehreren Kindern Mühe macht. Das ist ein gutes Zeichen.</p>';

    var zeilen = geuebt.slice().sort(function (a, b) {
      return (a.quote - b.quote) || (b.wr - a.wr) ||
             String(a.wort.wort).localeCompare(String(b.wort.wort), 'de');
    }).map(function (z) {
      return '<tr><td><b>' + esc(z.wort.wort) + '</b>' +
        (z.wort.liste ? ' <span class="chip">' + esc(z.wort.liste) + '</span>' : '') + '</td>' +
        '<td class="num">' + z.kinder + '</td>' +
        '<td class="num">' + z.antworten + '</td>' +
        '<td class="num">' + z.wr + '</td>' +
        '<td class="num">' + Math.round(z.quote * 100) + ' %</td>' +
        '<td class="num">' + z.sicher + '</td>' +
        '<td class="num">' + z.unsicher + '</td></tr>';
    }).join('');

    return '<h2 class="sec">Was der Klasse Mühe macht</h2>' +
      '<div class="hinweis">Gerechnet über alle Kinder zusammen, ohne Namen. ' +
      'In der Rangliste stehen nur Wörter, die mindestens zwei Kinder und insgesamt ' +
      'mindestens viermal bearbeitet haben – ein einzelner Fehltipp soll die Liste nicht verzerren. ' +
      '<b>Sicher</b> heißt: ' + (WA.config.masteredAfter || 3) + ' mal richtig.</div>' +

      '<section class="stats">' +
      '<div class="card stat"><h3>Geübte Wörter</h3><div class="zahl">' + geuebt.length +
      '</div><div class="sub muted">von ' + alle.length + ' in der Liste</div></div>' +
      '<div class="card stat"><h3>Trefferquote der Klasse</h3><div class="zahl">' +
      Math.round(gesamtOk / (gesamtOk + gesamtWr) * 100) + ' %</div>' +
      '<div class="sub muted">' + (gesamtOk + gesamtWr) + ' Antworten</div></div>' +
      '<div class="card stat"><h3>Noch nicht geübt</h3><div class="zahl">' + offen.length +
      '</div><div class="sub muted">von keinem Kind angefasst</div></div>' +
      '</section>' +

      '<div class="knopfreihe"><label class="feld" style="flex-direction:row;align-items:center;gap:10px">' +
      'Wortliste <select id="auswfilter" class="klein"><option value="">alle</option>' +
      listen.map(function (l) {
        return '<option value="' + esc(l.name) + '"' + (auswListe === l.name ? ' selected' : '') + '>' +
          esc(l.name) + ' (' + l.anzahl + ')</option>';
      }).join('') + '</select></label></div>' +

      '<h2 class="sec">Die schwersten Wörter' + (muehe.length ? ' (' + muehe.length + ')' : '') +
      '</h2><section class="card">' + rang + '</section>' +

      (offen.length ? '<h2 class="sec">Noch nicht geübt</h2><section class="card"><div class="chips2">' +
        offen.slice(0, 60).map(function (z) { return '<span class="chip">' + esc(z.wort.wort) + '</span>'; }).join('') +
        (offen.length > 60 ? '<span class="muted"> … und ' + (offen.length - 60) + ' weitere</span>' : '') +
        '</div></section>' : '') +

      '<h2 class="sec">Alle geübten Wörter</h2><section class="card"><div class="tabwrap">' +
      '<table class="tabelle"><thead><tr><th>Wort</th><th>Kinder</th><th>Antworten</th>' +
      '<th>Fehler</th><th>richtig</th><th>sicher</th><th>noch nicht</th></tr></thead>' +
      '<tbody>' + zeilen + '</tbody></table></div></section>';
  }

  function bindeAuswertung() {
    var f = el('auswfilter');
    if (f) f.onchange = function () { auswListe = f.value; zeichnen(); };
  }

  // ==========================================================
  //  Bereich: Abyss of Numbers (Lernübersicht, Phase 10)
  //  Das Berichtsmodul und die Konfiguration kommen von der Abyss-Seite
  //  (gleicher Ursprung setsna.github.io, deshalb keine Änderung an der
  //  CSP). Das Modul rechnet, hier wird nur gezeichnet. Alle Werte stammen
  //  aus Spielständen, die die Geräte der Kinder schreiben: Sie gehen
  //  deshalb ohne Ausnahme durch esc().
  // ==========================================================
  var ABYSS_BASIS = '../abyss-of-numbers/';
  var ABYSS_MIN_KINDER = 3;   // Summen ohne Namen nur ab so vielen Kindern je Klassenstufe
  var ABYSS_SORTIERBAR = ['name', 'zuletzt', 'hilfe'];
  // zustand: neu | laedt | fertig | fehler; kind: Nummer in bericht.kinder oder null
  var abyss = { zustand: 'neu', bericht: null, fehler: '', kind: null, sort: null };

  function abyssLaden() {
    abyss.zustand = 'laedt'; abyss.kind = null;
    var basis = new URL(ABYSS_BASIS, location.href).href;
    var frisch = '?t=' + Date.now();   // das Modul ist nicht versioniert, seine Importe schon
    Promise.all([
      import(basis + 'src/teacher/report.js' + frisch),
      import(basis + 'src/platform/config-loader.js' + frisch),
      db.collection('an_stand').get()
    ]).then(function (r) {
      var modul = r[0], lader = r[1], snap = r[2];
      return Promise.all([
        lader.loadConfig(lader.browserFetchJson(basis + 'config/')),
        fetch(basis + 'config/teacher/stages.de.json', { cache: 'no-cache' }).then(function (a) {
          if (!a.ok) throw new Error('stages.de.json: HTTP ' + a.status);
          return a.json();
        })
      ]).then(function (c) {
        abyss.bericht = modul.buildReport(abyssEintraege(snap), c[0], c[1], { tzOffsetMinutes: new Date().getTimezoneOffset() });
        abyss.zustand = 'fertig';
      });
    }).catch(function (e) {
      abyss.zustand = 'fehler';
      abyss.fehler = String((e && e.message) || e);
    }).then(function () {
      var b = bereichVon(reiter);
      if (b && b.id === 'abyss') zeichnen();
    });
  }

  // Eine Zeile je Kind aus der Kinderliste, das einen Abyss-Stand hat
  // (auch einen leeren). Codes ohne Kind in der Liste bleiben weg.
  function abyssEintraege(snap) {
    var texte = {};
    snap.forEach(function (d) {
      var x = d.data() || {};
      texte[d.id] = typeof x.spielstand === 'string' ? x.spielstand : null;
    });
    return kinder.filter(function (k) { return Object.prototype.hasOwnProperty.call(texte, k.id); })
      .sort(function (a, b) { return String(a.vorname || '').localeCompare(String(b.vorname || ''), 'de'); })
      .map(function (k) { return { name: String(k.vorname || ''), text: texte[k.id] }; });
  }

  // Sortierschlüssel einer Zelle: Datum „TT.MM.JJJJ“ als Zahl, sonst Text
  function abyssSortWert(key, v) {
    v = v === undefined || v === null ? '' : String(v);
    if (key === 'zuletzt') {
      var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v);
      return m ? Number(m[3] + m[2] + m[1]) : -1;   // kein Datum: „noch nicht gespielt“ u. Ä.
    }
    return v;
  }
  function abyssZeilen(rows, sort) {
    if (!sort) return rows;
    var richtung = sort.ab ? -1 : 1;
    return rows.map(function (r, i) { return { r: r, i: i }; }).sort(function (x, y) {
      var a = abyssSortWert(sort.key, x.r.cells[sort.key]), b = abyssSortWert(sort.key, y.r.cells[sort.key]);
      // Leere Hilfe-Zellen und „noch nicht gespielt“ u. Ä. stehen in beiden Richtungen unten
      var leerA = a === '' || a === -1, leerB = b === '' || b === -1, d;
      if (leerA !== leerB) d = leerA ? 1 : -1;
      else if (typeof a === 'number') d = (a - b) * richtung;
      else d = String(a).localeCompare(String(b), 'de') * richtung;
      return d || x.i - y.i;
    }).map(function (x) { return x.r; });
  }
  function abyssSortieren(key) {
    if (ABYSS_SORTIERBAR.indexOf(key) < 0) return;
    // Datum zuerst absteigend (neueste oben), Text zuerst aufsteigend
    abyss.sort = abyss.sort && abyss.sort.key === key ? { key: key, ab: !abyss.sort.ab } : { key: key, ab: key === 'zuletzt' };
  }

  // Eine Tabelle des Berichtsmoduls: { title, columns: [{ key, label }], rows: [{ cells, child? }], note? }
  // opt.sortierbar: Spalten mit Sortierknopf; opt.kind: erste Spalte als Knopf zur Ansicht „Kind“
  function berichtTabelle(t, opt) {
    opt = opt || {};
    var spalten = Array.isArray(t.columns) ? t.columns : [];
    var sortierbar = opt.sortierbar || [];
    var kopf = spalten.map(function (c) {
      var s = sortierbar.indexOf(c.key) >= 0, an = s && abyss.sort && abyss.sort.key === c.key;
      return '<th scope="col"' + (an ? ' aria-sort="' + (abyss.sort.ab ? 'descending' : 'ascending') + '"' : '') + '>' +
        (s ? '<button class="sortknopf" data-ansort="' + esc(c.key) + '">' + esc(c.label) +
          (an ? (abyss.sort.ab ? ' ▼' : ' ▲') : '') + '</button>' : esc(c.label)) + '</th>';
    }).join('');
    var zeilen = (opt.sortierbar ? abyssZeilen(t.rows || [], abyss.sort) : (t.rows || [])).map(function (r) {
      return '<tr>' + spalten.map(function (c, i) {
        var v = r.cells ? r.cells[c.key] : '';
        v = v === undefined || v === null ? '' : String(v);
        if (i === 0 && opt.kind && Number.isInteger(r.child)) {
          return '<td><button class="namensknopf" data-ankind="' + r.child + '"><b>' + esc(v) + '</b></button></td>';
        }
        return '<td>' + esc(v) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    if (!zeilen) zeilen = '<tr><td colspan="' + Math.max(1, spalten.length) + '" class="muted">Noch keine Einträge.</td></tr>';
    return '<h3 class="sec">' + esc(t.title) + '</h3>' +
      '<div class="tabwrap"><table class="tabelle"><thead><tr>' + kopf + '</tr></thead><tbody>' + zeilen + '</tbody></table></div>' +
      (t.note ? '<p class="muted">' + esc(t.note) + '</p>' : '');
  }

  function abyssStatus() {
    if (abyss.zustand === 'fertig') return '';
    if (abyss.zustand === 'fehler') {
      return '<div class="melden fehler">Die Übersicht aus Abyss of Numbers konnte nicht geladen werden: ' + esc(abyss.fehler) + '</div>' +
        '<button class="btn" id="anneu">Noch einmal laden</button>';
    }
    return '<p class="muted">Die Spielstände aus Abyss of Numbers werden geladen …</p>';
  }
  function abyssKopf(titel) {
    return '<h2 class="sec">' + esc(titel) + '</h2>' +
      '<div class="hinweis">Die Übersicht ist für dich am eigenen Gerät gedacht, nicht für die Tafel. ' +
      'Sie zeigt nur Kinder, die Abyss of Numbers schon geöffnet haben. ' +
      'Spieltage, Tauchgänge, die letzten Antworten und „Braucht Hilfe bei“ zählt das Spiel erst seit dem 20.11.2026.' +
      (abyss.zustand === 'fertig' ? ' <button class="btn ghost mini" id="anneu">Neu laden</button>' : '') + '</div>';
  }

  function tabAnKlasse() {
    if (abyss.zustand !== 'fertig') return abyssKopf('Abyss of Numbers: Klasse') + abyssStatus();
    var b = abyss.bericht, k = abyss.kind !== null ? b.kinder[abyss.kind] : null;
    if (k) {
      return '<button class="btn ghost" id="anzurueck">← zurück zur Klasse</button>' +
        '<h2 class="sec" id="ankindname" tabindex="-1" style="font-size:28px">' + esc(k.name) + '</h2>' +
        k.tables.map(function (t) { return berichtTabelle(t); }).join('');
    }
    return abyssKopf('Abyss of Numbers: Klasse') +
      '<p class="muted">Tippe auf einen Namen, um die Übersicht des Kindes zu sehen. Die Überschriften mit Knopf sortieren die Tabelle.</p>' +
      berichtTabelle(b.klasse, { sortierbar: ABYSS_SORTIERBAR, kind: true });
  }

  // Summen ohne Namen und Codes; Klassenstufen mit weniger als ABYSS_MIN_KINDER Kindern fallen weg
  function abyssSummenDatei(summen) {
    var jeKlasse = {}, weg = [], kinderZahl = 0;
    Object.keys((summen && summen.jeKlasse) || {}).sort().forEach(function (stufe) {
      var s = summen.jeKlasse[stufe];
      if (s && zahl(s.kinder) >= ABYSS_MIN_KINDER) { jeKlasse[stufe] = s; kinderZahl += s.kinder; } else weg.push(stufe);
    });
    return {
      daten: { quelle: 'Abyss of Numbers', erstellt: heuteFuerDateiname(), mindestKinderJeKlasse: ABYSS_MIN_KINDER, kinder: kinderZahl, jeKlasse: jeKlasse },
      weggelassen: weg, leer: kinderZahl === 0
    };
  }

  function tabAnSchwer() {
    if (abyss.zustand !== 'fertig') return abyssKopf('Abyss of Numbers: Schwierige Aufgaben') + abyssStatus();
    var datei = abyssSummenDatei(abyss.bericht.summen);
    return abyssKopf('Abyss of Numbers: Schwierige Aufgaben') +
      abyss.bericht.schwer.map(function (t) { return berichtTabelle(t); }).join('') +
      '<h3 class="sec">Zahlen ohne Namen</h3>' +
      '<p class="muted">Nur die Summen der Klasse (Antworten je Rechenart, Tauchgänge je Gebiet und Tiefe), ' +
      'keine Vornamen, keine Codes. Eine Klassenstufe kommt nur hinein, wenn mindestens ' + ABYSS_MIN_KINDER + ' Kinder sie spielen.' +
      (datei.weggelassen.length ? ' Weggelassen: Klasse ' + esc(datei.weggelassen.join(', ')) + '.' : '') + '</p>' +
      '<button class="btn" id="ansummen"' + (datei.leer ? ' disabled' : '') + '>Zahlen ohne Namen herunterladen</button>';
  }

  function bindeAbyss() {
    if (abyss.zustand === 'neu') { abyssLaden(); return; }
    var neu = el('anneu');
    if (neu) neu.onclick = function () { abyssLaden(); zeichnen(); };
    var zurueck = el('anzurueck');
    if (zurueck) {
      zurueck.onclick = function () { abyss.kind = null; zeichnen(); };
      var name = el('ankindname');
      if (name) name.focus();
    }
    document.querySelectorAll('[data-ankind]').forEach(function (b) {
      b.onclick = function () { abyss.kind = Number(b.getAttribute('data-ankind')); zeichnen(); window.scrollTo(0, 0); };
    });
    document.querySelectorAll('[data-ansort]').forEach(function (b) {
      b.onclick = function () { abyssSortieren(b.getAttribute('data-ansort')); zeichnen(); };
    });
    var summen = el('ansummen');
    if (summen) summen.onclick = function () {
      var d = abyssSummenDatei(abyss.bericht.summen);
      if (d.leer) return;
      if (!alsDateiSichern('abyss-zahlen-ohne-namen-' + heuteFuerDateiname() + '.json', JSON.stringify(d.daten, null, 2))) {
        melde('Die Datei konnte nicht gespeichert werden.', 'fehler'); zeichnen();
      }
    };
  }

  // ==========================================================
  //  Reiter: Plattformen (Freigabe)
  //  Ein öffentlich lesbares Dokument oeffentlich/plattformen: je
  //  Schlüssel aus freigabeListe() (PLATTFORMEN und NUR_FREIGABE) true (offen) oder false (gesperrt), dazu
  //  geaendert (ms). Keine Kinderdaten, keine Namen, keine Codes. Lesen
  //  darf jeder ohne Anmeldung (Lernlagune), schreiben nur die Lehrkraft.
  //  Für die Leser gilt: fehlt ein Schlüssel oder das Dokument, ist die
  //  Plattform offen. Hier im Reiter wird eine Plattform, die in einem
  //  schon gespeicherten Dokument fehlt, als neu und gesperrt vorgeschlagen
  //  (neue Plattform startet gesperrt); wirksam erst nach „Speichern“.
  //  Der Perlentaucher hat keinen Schalter, er ist immer offen.
  //  Dazu das Kennzeichen testkind: true in kinder/<code> (Testkind kommt
  //  später auch in gesperrte Plattformen).
  // ==========================================================
  var freigabe = { stand: 'neu', doc: null, entwurf: null, fehler: '' };   // stand: neu | laedt | da | fehler

  // Ausgangswerte der Schalter: gespeicherter Wert; ohne Dokument offen
  // (so wirkt es für die Leser); im Dokument fehlend = neu, gesperrt.
  function freigabeEntwurf(doc) {
    var e = {};
    freigabeListe().forEach(function (pf) {
      var v = doc ? doc[pf.schluessel] : undefined;
      e[pf.schluessel] = typeof v === 'boolean' ? v : !doc;
    });
    return e;
  }
  function freigabeNeu(doc, schluessel) { return !!doc && typeof doc[schluessel] !== 'boolean'; }
  // Das Dokument, wie es gespeichert wird: alle Schlüssel, nur true/false.
  function freigabeDaten(entwurf, jetzt) {
    var d = {};
    freigabeListe().forEach(function (pf) { d[pf.schluessel] = entwurf[pf.schluessel] === true; });
    d.geaendert = jetzt;
    return d;
  }
  // Was an den Schaltern anders steht als zuletzt geladen. Eine neue Plattform
  // mit unberührtem Vorschlag zählt nicht (sie trägt ihren eigenen Hinweis).
  function freigabeUngespeichert() {
    if (freigabe.stand !== 'da') return false;
    var vorher = freigabeEntwurf(freigabe.doc);
    return freigabeListe().some(function (pf) { return vorher[pf.schluessel] !== freigabe.entwurf[pf.schluessel]; });
  }
  function freigabeStatusText() { return freigabeUngespeichert() ? 'Noch nicht gespeichert.' : ''; }
  // Zwei Geräte: aktuell ist das Dokument, wie es jetzt in der Datenbank steht,
  // geladen das, was diese Seite kennt. Hier umgestellte Schalter gelten, alle
  // anderen bleiben, wie sie in der Datenbank stehen.
  function freigabeMischen(aktuell, geladen, entwurf) {
    var vorher = freigabeEntwurf(geladen), neu = {};
    freigabeListe().forEach(function (pf) {
      var s = pf.schluessel, da = aktuell ? aktuell[s] : undefined;
      neu[s] = entwurf[s] !== vorher[s] || typeof da !== 'boolean' ? entwurf[s] === true : da;
    });
    return neu;
  }
  // Namen der Plattformen, die inzwischen woanders umgestellt wurden und so bleiben.
  function freigabeFremd(aktuell, geladen, daten) {
    if (!aktuell) return [];
    return freigabeListe().filter(function (pf) {
      var s = pf.schluessel;
      return typeof aktuell[s] === 'boolean' && aktuell[s] !== (geladen ? geladen[s] : undefined) && daten[s] === aktuell[s] &&
        aktuell[s] !== freigabeEntwurf(geladen)[s];
    }).map(function (pf) { return pf.name; });
  }
  // Was sich beim Speichern geändert hat, für das Protokoll: ["abyss:offen", …].
  // Ohne altes Dokument zählt jede Plattform als geändert.
  function freigabeAenderungen(alt, neu) {
    return freigabeListe().filter(function (pf) {
      return !alt || (alt[pf.schluessel] === true) !== (neu[pf.schluessel] === true);
    }).map(function (pf) { return pf.schluessel + ':' + (neu[pf.schluessel] === true ? 'offen' : 'zu'); });
  }
  function zeitText(ms) {
    if (typeof ms !== 'number' || !isFinite(ms)) return 'unbekannt';
    var d = new Date(ms), z = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + z(d.getHours()) + ':' + z(d.getMinutes()) + ' Uhr';
  }
  function freigabeFehlerText(e) {
    return e && e.code === 'permission-denied'
      ? 'Die Firestore-Regeln erlauben das noch nicht (Block „oeffentlich“ fehlt oder ist nicht veröffentlicht).'
      : esc((e && e.message) || 'unbekannter Fehler');
  }

  function freigabeLaden() {
    freigabe.stand = 'laedt';
    return db.collection('oeffentlich').doc('plattformen').get().then(function (s) {
      freigabe.doc = s.exists ? s.data() : null;
      freigabe.entwurf = freigabeEntwurf(freigabe.doc);
      freigabe.stand = 'da';
    }).catch(function (e) {
      freigabe.stand = 'fehler';
      freigabe.fehler = freigabeFehlerText(e);
    }).then(function () { if (reiter === 'plattformen') zeichnen(); });
  }

  // ---------- Sperre für einzelne Kinder ----------
  // kinder/<code>.plattformenZu ist eine Liste von Schlüsseln, z. B. ['walgesang'].
  // Fehlt sie, ist für das Kind nichts gesperrt. Die Sperre am Kind gilt immer, auch
  // für ein Testkind. Geschrieben wird je Kind nur dieser eine Schlüssel.
  var kindWahl = { schluessel: null, wahl: {} };   // offene Auswahl: Plattform und Code -> gesperrt?
  function kindZu(k, schluessel) { return Array.isArray(k.plattformenZu) && k.plattformenZu.indexOf(schluessel) >= 0; }
  function kindWahlOeffnen(schluessel) {
    kindWahl = { schluessel: schluessel, wahl: {} };
    kinder.forEach(function (k) { kindWahl.wahl[k.id] = kindZu(k, schluessel); });
  }
  // Was sich gegenüber dem bekannten Stand ändert: { zu: [Codes], offen: [Codes] }
  function kindWahlAenderungen() {
    var anders = kinder.filter(function (k) { return kindWahl.wahl[k.id] !== undefined && kindWahl.wahl[k.id] !== kindZu(k, kindWahl.schluessel); });
    return {
      zu: anders.filter(function (k) { return kindWahl.wahl[k.id]; }).map(function (k) { return k.id; }),
      offen: anders.filter(function (k) { return !kindWahl.wahl[k.id]; }).map(function (k) { return k.id; })
    };
  }
  function kindSperreHtml(pf) {
    var s = pf.schluessel;
    if (KIND_SPERRE.indexOf(s) < 0) return '';
    var zu = kinder.filter(function (k) { return kindZu(k, s); }), auf = kindWahl.schluessel === s;
    return '<div class="kindsperre"><span>' + (zu.length
        ? 'Für einzelne Kinder gesperrt: <b>' + zu.map(function (k) { return esc(k.vorname); }).join(', ') + '</b>'
        : '<span class="muted">Für kein Kind einzeln gesperrt.</span>') + '</span> ' +
      (auf ? '' : '<button class="btn ghost mini" data-kswahl="' + esc(s) + '" aria-label="' + esc(pf.name + ': Kinder zum Sperren wählen') + '">Kinder wählen</button>') + '</div>';
  }
  // Die Auswahl steht in einer eigenen Tabellenzeile unter der Plattform, sonst
  // drückt sie die Spalte mit den Schaltern zusammen.
  function kindWahlZeile(pf) {
    if (KIND_SPERRE.indexOf(pf.schluessel) < 0 || kindWahl.schluessel !== pf.schluessel) return '';
    return '<tr><td colspan="2"><fieldset class="kswahl" id="kswahl" tabindex="-1"><legend>' + esc(pf.name) + ' sperren für:</legend>' +
        (kinder.length ? '<div class="typen">' + kinder.map(function (k) {
          return '<label><input type="checkbox" data-kskind="' + esc(k.id) + '"' + (kindWahl.wahl[k.id] ? ' checked' : '') + '> ' +
            '<span>' + esc(k.vorname) + (k.testkind === true ? ' <span class="muted">(Testkind)</span>' : '') + '</span></label>';
        }).join('') + '</div>' : '<p class="muted">Noch keine Kinder freigeschaltet.</p>') +
        '<p class="muted">Angehakt heißt gesperrt. Die Sperre greift, wenn das Kind die Plattform das nächste Mal mit Internet öffnet. ' +
        'Sein Stand bleibt erhalten. Ist die Plattform für die ganze Klasse gesperrt, bleibt sie auch für Kinder ohne Haken zu.</p>' +
        '<div class="knopfreihe"><button class="btn" id="ksspeichern">Auswahl speichern</button>' +
        '<button class="btn ghost" id="ksab">Abbrechen</button></div><div id="ksmeldung"></div></fieldset></td></tr>';
  }
  function kindSperreSpeichern() {
    var pf = PLATTFORMEN.filter(function (x) { return x.schluessel === kindWahl.schluessel; })[0];
    if (!pf) return Promise.resolve();
    var s = pf.schluessel, a = kindWahlAenderungen(), F = firebase.firestore.FieldValue;
    if (!a.zu.length && !a.offen.length) { kindWahl.schluessel = null; zeichnen(); return Promise.resolve(); }
    var paket = db.batch();
    a.zu.forEach(function (id) { paket.update(db.collection('kinder').doc(id), { plattformenZu: F.arrayUnion(s) }); });
    a.offen.forEach(function (id) { paket.update(db.collection('kinder').doc(id), { plattformenZu: F.arrayRemove(s) }); });
    el('ksspeichern').disabled = true;
    return paket.commit().then(function () {
      kinder.forEach(function (k) {
        var liste = (Array.isArray(k.plattformenZu) ? k.plattformenZu : []).filter(function (x) { return x !== s; });
        if (a.zu.indexOf(k.id) >= 0) k.plattformenZu = liste.concat([s]);
        if (a.offen.indexOf(k.id) >= 0) k.plattformenZu = liste;
      });
      kindWahl.schluessel = null;
      return Promise.all([
        a.zu.length ? protokolliere({ aktion: 'kind_plattform_zu', codes: a.zu, plattformen: [s], anzahl: a.zu.length }) : true,
        a.offen.length ? protokolliere({ aktion: 'kind_plattform_offen', codes: a.offen, plattformen: [s], anzahl: a.offen.length }) : true
      ]).then(function (ok) {
        var namen = function (ids) {
          return kinder.filter(function (k) { return ids.indexOf(k.id) >= 0; }).map(function (k) { return esc(k.vorname); }).join(', ');
        };
        meldeMitProtokoll(esc(pf.name) + ': ' + [a.zu.length ? 'gesperrt für ' + namen(a.zu) : '',
          a.offen.length ? 'nicht mehr einzeln gesperrt für ' + namen(a.offen) : ''].filter(Boolean).join('; ') + '.', ok[0] && ok[1]);
        zeichnen();
      });
    }).catch(function (e) {
      var m = el('ksmeldung'), b = el('ksspeichern');
      if (b) b.disabled = false;
      if (m) m.innerHTML = '<div class="melden fehler">Nicht gespeichert: ' + esc((e && e.message) || 'unbekannter Fehler') +
        ' Deine Auswahl steht noch da, du kannst es noch einmal versuchen.</div>';
    });
  }

  function freigabeZeile(pf) {
    var s = pf.schluessel, offen = freigabe.entwurf[s] === true;
    var radio = function (wert, text, an) {
      return '<label><input type="radio" name="fg_' + esc(s) + '" value="' + wert + '" data-fg="' + esc(s) + '"' +
        (an ? ' checked' : '') + '> ' + text + '</label>';
    };
    return '<tr><td><b>' + esc(pf.name) + '</b>' +
      (freigabeNeu(freigabe.doc, s) ? ' <span class="neu">neu, noch nicht gespeichert</span>' : '') +
      (pf.sammlung ? '' : '<br><span class="muted">ohne Anmeldung: sperrt nur die Kachel in der Lernlagune</span>') +
      kindSperreHtml(pf) + '</td>' +
      '<td><div class="schalter" role="radiogroup" aria-label="' + esc('Freigabe ' + pf.name) + '">' +
      radio('offen', 'offen', offen) + radio('zu', 'gesperrt', !offen) + '</div></td></tr>' + kindWahlZeile(pf);
  }

  function testkinder() { return kinder.filter(function (k) { return k.testkind === true; }); }

  function tabPlattformen() {
    var inhalt;
    if (freigabe.stand === 'fehler') {
      inhalt = '<div class="melden fehler">Die Freigaben konnten nicht geladen werden: ' + freigabe.fehler + '</div>' +
        '<div class="knopfreihe"><button class="btn" id="fgneu">Noch einmal laden</button></div>';
    } else if (freigabe.stand !== 'da') {
      inhalt = '<p class="muted">Wird geladen …</p>';
    } else {
      inhalt = '<p>' + (freigabe.doc
        ? 'Zuletzt gespeichert: <b>' + esc(zeitText(freigabe.doc.geaendert)) + '</b>'
        : 'Noch nie gespeichert. Bis dahin gelten alle Plattformen als offen.') + '</p>' +
        '<div class="tabwrap"><table class="tabelle"><thead><tr><th>Plattform</th><th>Freigabe</th></tr></thead><tbody>' +
        '<tr><td><b>Perlentaucher</b></td><td class="muted">immer offen</td></tr>' +
        freigabeListe().map(freigabeZeile).join('') + '</tbody></table></div>' +
        '<div class="knopfreihe"><button class="btn" id="fgspeichern">Speichern</button>' +
        '<span id="fgstatus" class="muted" aria-live="polite">' + freigabeStatusText() + '</span></div>' +
        '<div id="fgmeldung"></div>';
    }

    var tk = testkinder();
    var andere = kinder.filter(function (k) { return k.testkind !== true; });
    var testkindTeil = '<h2 class="sec">Testkind</h2><section class="card">' +
      '<div class="hinweis">Ein Testkind kommt auch in gesperrte Plattformen, damit du sie vor dem Freigeben ' +
      'selbst ausprobieren kannst. Sonst ist es ein ganz normales Kind mit denselben Regeln.</div>' +
      (tk.length ? '<ul class="tkliste">' + tk.map(function (k) {
        return '<li><b>' + esc(k.vorname) + '</b> <span class="code">' + esc(fmtCode(k.id)) + '</span> ' +
          '<button class="btn ghost mini" data-tkaus="' + esc(k.id) + '">Kennzeichen entfernen</button></li>';
      }).join('') + '</ul>' : '<p class="muted">Noch kein Kind als Testkind markiert.</p>') +
      (andere.length ? '<div class="knopfreihe"><label for="tkwahl">Kind:</label> <select id="tkwahl">' +
        andere.map(function (k) {
          return '<option value="' + esc(k.id) + '">' + esc(k.vorname) + ' (' + esc(fmtCode(k.id)) + ')</option>';
        }).join('') + '</select> <button class="btn ghost" id="tkan">Als Testkind markieren</button></div>' : '') +
      '</section>';

    return '<h2 class="sec">Plattformen freigeben</h2>' +
      '<div class="hinweis">Hier legst du fest, welche Lernplattformen deine Klasse benutzen darf. ' +
      '<b>Gesperrt</b> heißt: Auf der Lernlagune steht „Bald offen“, und die Plattform lässt die Kinder ' +
      'nach der Code-Eingabe nicht hinein. <b>So wirkt es:</b> Die Lernlagune zeigt den Stempel nach dem Neuladen, ' +
      'die Plattformen sperren beim nächsten Öffnen. Ein Kind, das die Plattform gerade offen hat, merkt es erst dann. ' +
      'Als Testkind markierte Kinder kommen auch dann hinein. <b>Einzelne Kinder</b> sperrst du mit „Kinder wählen“: ' +
      'Für sie ist die Plattform zu, die anderen nutzen sie weiter. Das gilt auch für ein Testkind. <b>Ausnahme Seepferdchen-Schach, Fischtrio, Muschelcode und Korallenkette:</b> Sie haben keine Anmeldung ' +
      'und speichern nichts. Gesperrt heißt dort nur „Bald offen“ auf der Lernlagune; wer die Adresse kennt, kann ' +
      'trotzdem spielen. Die Liste ist öffentlich lesbar ' +
      '(nur offen oder gesperrt, keine Namen). Der Perlentaucher ist immer offen.</div>' +
      '<section class="card">' + inhalt + '</section>' + testkindTeil;
  }

  function freigabeSpeichern() {
    var knopf = el('fgspeichern'), m = el('fgmeldung');
    var geladen = freigabe.doc, entwurf = Object.assign({}, freigabe.entwurf);
    var vorher = null, daten = null, ref = db.collection('oeffentlich').doc('plattformen');
    knopf.disabled = true;
    m.innerHTML = '<div class="melden">Wird gespeichert …</div>';
    // In einer Transaktion: erst lesen, dann nur die hier umgestellten Schalter ändern.
    db.runTransaction(function (t) {
      return t.get(ref).then(function (s) {
        vorher = s.exists ? s.data() : null;
        daten = freigabeDaten(freigabeMischen(vorher, geladen, entwurf), Date.now());
        t.set(ref, daten);
      });
    }).then(function () {
      freigabe.doc = daten;
      freigabe.entwurf = freigabeEntwurf(daten);
      var zu = freigabeListe().filter(function (pf) { return !daten[pf.schluessel]; }).map(function (pf) { return pf.name; });
      var geaendert = freigabeAenderungen(vorher, daten), fremd = freigabeFremd(vorher, geladen, daten);
      return protokolliere({ aktion: 'freigabe_geaendert', plattformen: geaendert, anzahl: geaendert.length }).then(function (ok) {
        meldeMitProtokoll('Gespeichert (' + esc(zeitText(daten.geaendert)) + '). ' + (zu.length
          ? 'Gesperrt: ' + esc(zu.join(', ')) + '. Alle anderen sind offen.'
          : 'Alle Plattformen sind offen.') + (fremd.length
          ? ' <b>Auf einem anderen Gerät geändert und so übernommen:</b> ' + esc(fremd.join(', ')) + '.' : ''), ok);
        zeichnen();
      });
    }).catch(function (e) {
      knopf.disabled = false;
      m.innerHTML = '<div class="melden fehler">Nicht gespeichert: ' + freigabeFehlerText(e) +
        ' Deine Auswahl steht noch da, du kannst es noch einmal versuchen.</div>';
    });
  }

  function testkindSetzen(id, an) {
    var k = kinder.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    var aenderung = an ? { testkind: true } : { testkind: firebase.firestore.FieldValue.delete() };
    db.collection('kinder').doc(id).update(aenderung).then(function () {
      if (an) k.testkind = true; else delete k.testkind;
      return protokolliere({ aktion: an ? 'testkind_gesetzt' : 'testkind_entfernt', codes: [id], anzahl: 1 });
    }).then(function (ok) {
      meldeMitProtokoll(esc(k.vorname) + (an ? ' ist jetzt als Testkind markiert.' : ' ist kein Testkind mehr.'), ok);
      zeichnen();
    }).catch(function (e) {
      melde('Nicht gespeichert: ' + esc(e && e.message), 'fehler');
      zeichnen();
    });
  }

  function bindePlattformen() {
    if (freigabe.stand === 'neu') { freigabeLaden(); return; }
    var neu = el('fgneu');
    if (neu) neu.onclick = function () { freigabeLaden(); zeichnen(); };
    var sp = el('fgspeichern');
    if (sp) sp.onclick = freigabeSpeichern;
    document.querySelectorAll('[data-fg]').forEach(function (r) {
      r.onchange = function () {
        freigabe.entwurf[r.getAttribute('data-fg')] = r.value === 'offen';
        var s = el('fgstatus');
        if (s) s.textContent = freigabeStatusText();
      };
    });
    document.querySelectorAll('[data-kswahl]').forEach(function (b) {
      b.onclick = function () { kindWahlOeffnen(b.getAttribute('data-kswahl')); zeichnen(); el('kswahl').focus(); };
    });
    document.querySelectorAll('[data-kskind]').forEach(function (c) {
      c.onchange = function () { kindWahl.wahl[c.getAttribute('data-kskind')] = c.checked; };
    });
    if (el('ksspeichern')) el('ksspeichern').onclick = kindSperreSpeichern;
    if (el('ksab')) el('ksab').onclick = function () { kindWahl.schluessel = null; zeichnen(); };
    var an = el('tkan');
    if (an) an.onclick = function () { testkindSetzen(el('tkwahl').value, true); };
    document.querySelectorAll('[data-tkaus]').forEach(function (b) {
      b.onclick = function () { testkindSetzen(b.getAttribute('data-tkaus'), false); };
    });
  }

  // ==========================================================
  //  Protokoll (seit v76, 22.11.2026)
  //  Ein Dokument je Vorgang in der Sammlung protokoll: Löschen,
  //  Zurücksetzen, Auskunft, Sicherung, Sperren, Freischalten,
  //  Plattform-Freigabe, Testkind, Datenpanne. Nachweis nach PDPA
  //  (Durchführungsbestimmungen Art. 12) und MOE-Vorgabe für
  //  Privatschulen (Art. 17, 19). Kein Vorname, nur Codes. zeit ist die
  //  Serverzeit, wer die Adresse der Anmeldung; beides prüfen die Regeln.
  //  Einträge lassen sich nicht ändern und erst nach fünf Jahren löschen.
  //  Geschrieben wird erst NACH der Aktion. Klappt das Schreiben nicht,
  //  bleibt die Aktion, und die Meldung trägt eine Warnung.
  // ==========================================================
  // Aktionen wie in protokollAktionen() der Firestore-Regeln. Eine Zeile, damit der Test sie findet.
  var PROTOKOLL_AKTIONEN = { kind_loeschen: 'Kind gelöscht (alle Plattformen)', inaktiv_loeschen: 'Lange inaktives Kind gelöscht', perlentaucher_zuruecksetzen: 'Perlentaucher zurückgesetzt', plattform_zuruecksetzen: 'Plattform zurückgesetzt', auskunft: 'Auskunft erstellt', sicherung_herunterladen: 'Sicherung heruntergeladen', sicherung_zurueckgespielt: 'Sicherung zurückgespielt', kind_sperren: 'Zugang gesperrt', kind_plattform_zu: 'Plattform für Kinder gesperrt', kind_plattform_offen: 'Plattform-Sperre für Kinder aufgehoben', kinder_freigeschaltet: 'Kinder freigeschaltet', freigabe_geaendert: 'Plattform-Freigabe geändert', testkind_gesetzt: 'Als Testkind markiert', testkind_entfernt: 'Testkind-Kennzeichen entfernt', vorfall: 'Datenpanne erfasst' };
  var protokoll = { stand: 'neu', liste: [], fehler: '' };   // stand: neu | laedt | da | fehler

  // Der Eintrag, wie er gespeichert wird. Codes klein und nur [a-z0-9],
  // höchstens 60; text und massnahmen nur bei einer Datenpanne.
  function protokollDaten(e, wer, zeit) {
    var d = {
      zeit: zeit,
      aktion: String(e.aktion),
      codes: (e.codes || []).map(function (c) { return String(c).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8); })
        .filter(function (c) { return c.length > 0; }).slice(0, 60),
      plattformen: (e.plattformen || []).map(function (p) { return String(p).slice(0, 40); }).slice(0, 20),
      anzahl: Math.max(0, Math.min(1000000, Math.floor(zahl(e.anzahl)))),
      wer: String(wer || '')
    };
    if (d.aktion === 'vorfall') {
      d.text = String(e.text || '').slice(0, 500);
      d.massnahmen = String(e.massnahmen || '').slice(0, 500);
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(e.datum || ''))) d.datum = e.datum;
    }
    return d;
  }

  // Schreibt einen Eintrag. Ergebnis ist immer true oder false, nie ein
  // Fehler: Die eigentliche Aktion ist dann schon passiert.
  function protokolliere(e) {
    try {
      return db.collection('protokoll').add(protokollDaten(e, nutzer && nutzer.email,
          firebase.firestore.FieldValue.serverTimestamp()))
        .then(function () { protokoll.stand = 'neu'; return true; }, function () { return false; });
    } catch (x) { return Promise.resolve(false); }
  }
  function protokollWarnung(ok) {
    return ok ? '' : ' <b>Achtung: Der Eintrag im Protokoll konnte nicht gespeichert werden.</b> ' +
      'Bitte Datum, Vorgang und Code von Hand notieren.';
  }
  // melde() für eine protokollierte Aktion: bei fehlendem Eintrag gelb mit Warnung.
  function meldeMitProtokoll(text, ok) { melde(text + protokollWarnung(ok), ok ? 'ok' : 'warn'); }

  // Serverzeit (Firestore-Zeitstempel, in der Sicherung { seconds }) in ms; sonst null.
  function zeitMs(z) {
    if (z && typeof z.toMillis === 'function') return z.toMillis();
    if (z && typeof z.seconds === 'number' && isFinite(z.seconds)) return z.seconds * 1000;
    return null;
  }
  // "abyss:offen" -> "Abyss of Numbers (offen)"
  function plattformText(s) {
    var t = String(s).split(':');
    var pf = freigabeListe().filter(function (x) { return x.schluessel === t[0]; })[0];
    var name = pf ? pf.name : (t[0] === 'perlentaucher' ? 'Perlentaucher' : t[0]);
    var zusatz = { offen: 'offen', zu: 'gesperrt', alles: 'alles', perlen: 'nur Perlen' }[t[1]] || t[1];
    return name + (t.length > 1 ? ' (' + zusatz + ')' : '');
  }
  function alsListe(x) { return Array.isArray(x) ? x : []; }

  function protokollZeile(p) {
    var vorfall = p.aktion === 'vorfall'
      ? (p.datum ? 'Entdeckt am ' + p.datum + ': ' : '') + String(p.text || '') + (p.massnahmen ? ' Maßnahmen: ' + p.massnahmen : '')
      : '';
    return '<tr><td style="white-space:nowrap">' + esc(zeitText(zeitMs(p.zeit))) + '</td>' +
      '<td>' + esc(PROTOKOLL_AKTIONEN[p.aktion] || p.aktion) + '</td>' +
      '<td class="code">' + alsListe(p.codes).map(function (c) { return esc(fmtCode(String(c))); }).join(', ') + '</td>' +
      '<td>' + esc(alsListe(p.plattformen).map(plattformText).join(', ')) + '</td>' +
      '<td class="num">' + zahl(p.anzahl) + '</td>' +
      '<td>' + esc(p.wer) + '</td><td>' + esc(vorfall) + '</td></tr>';
  }

  // CSV: Semikolon, alle Felder. Was mit = + - @ anfängt, bekommt ein ',
  // damit eine Tabellenkalkulation es nicht als Formel ausführt.
  function csvZelle(v) {
    var t = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }
  function protokollCsv(eintraege) {
    var kopf = ['zeit', 'aktion', 'codes', 'plattformen', 'anzahl', 'wer', 'datum', 'text', 'massnahmen'];
    return [kopf.join(';')].concat(eintraege.map(function (p) {
      var ms = zeitMs(p.zeit);
      return [ms === null ? '' : new Date(ms).toISOString(), p.aktion,
        alsListe(p.codes).map(function (c) { return String(c).toUpperCase(); }).join(' '),
        alsListe(p.plattformen).join(' '), zahl(p.anzahl), p.wer, p.datum, p.text, p.massnahmen].map(csvZelle).join(';');
    })).join('\n');
  }

  function protokollFehlerText(e) {
    return e && e.code === 'permission-denied'
      ? 'Die Firestore-Regeln erlauben das noch nicht (Block „protokoll“ fehlt oder ist nicht veröffentlicht).'
      : esc((e && e.message) || 'unbekannter Fehler');
  }
  function protokollLaden() {
    protokoll.stand = 'laedt';
    return db.collection('protokoll').orderBy('zeit', 'desc').limit(200).get().then(function (snap) {
      protokoll.liste = [];
      snap.forEach(function (d) { protokoll.liste.push(d.data()); });
      protokoll.stand = 'da';
    }).catch(function (e) {
      protokoll.stand = 'fehler';
      protokoll.fehler = protokollFehlerText(e);
    }).then(function () { if (reiter === 'protokoll') zeichnen(); });
  }

  function tabProtokoll() {
    var inhalt;
    if (protokoll.stand === 'fehler') {
      inhalt = '<div class="melden fehler">Das Protokoll konnte nicht geladen werden: ' + protokoll.fehler + '</div>' +
        '<div class="knopfreihe"><button class="btn" id="pkneu">Noch einmal laden</button></div>';
    } else if (protokoll.stand !== 'da') {
      inhalt = '<p class="muted">Wird geladen …</p>';
    } else {
      inhalt = (protokoll.liste.length
        ? '<div class="tabwrap"><table class="tabelle"><thead><tr><th>Zeitpunkt</th><th>Vorgang</th><th>Codes</th>' +
          '<th>Plattformen</th><th>Anzahl</th><th>Wer</th><th>Datenpanne</th></tr></thead><tbody>' +
          protokoll.liste.map(protokollZeile).join('') + '</tbody></table></div>' +
          (protokoll.liste.length >= 200 ? '<p class="muted">Hier stehen die neuesten 200 Einträge. Die CSV enthält alle.</p>' : '')
        : '<p class="muted">Noch keine Einträge.</p>') +
        '<div class="knopfreihe"><button class="btn" id="pkcsv">Alles als CSV herunterladen</button>' +
        '<button class="btn ghost" id="pkneu">Neu laden</button></div>';
    }
    return '<h2 class="sec">Protokoll</h2>' +
      '<div class="hinweis">Hier steht automatisch jeder Vorgang mit Kinderdaten: Löschen, Zurücksetzen, Auskunft, ' +
      'Sicherung, Sperren, Freischalten, Plattform-Freigabe, Testkind und erfasste Datenpannen. ' +
      'Keine Vornamen, nur Codes. „Anzahl“ ist die Zahl der gelöschten oder geschriebenen Datensätze ' +
      '(beim Freischalten: Kinder). Einträge lassen sich nicht ändern und erst nach fünf Jahren löschen, ' +
      'weil Löschnachweise so lange bleiben müssen. Das Anmeldekonto eines Codes in der Firebase-Konsole ' +
      '(Authentication) steht hier nicht; das löschst und notierst du selbst.</div>' +
      '<section class="card">' + inhalt + '<div id="pkmeldung"></div></section>';
  }

  function protokollCsvLaden() {
    var m = el('pkmeldung');
    m.innerHTML = '<div class="melden">Wird zusammengestellt …</div>';
    db.collection('protokoll').orderBy('zeit', 'desc').get().then(function (snap) {
      var alle = [];
      snap.forEach(function (d) { alle.push(d.data()); });
      var ok = alsDateiSichern('protokoll-' + heuteFuerDateiname() + '.csv', protokollCsv(alle));
      m.innerHTML = ok ? '<div class="melden ok">' + alle.length + ' Einträge heruntergeladen.</div>'
                       : '<div class="melden fehler">Die Datei konnte nicht gespeichert werden.</div>';
    }).catch(function (e) {
      m.innerHTML = '<div class="melden fehler">Fehlgeschlagen: ' + protokollFehlerText(e) + '</div>';
    });
  }

  function bindeProtokoll() {
    if (protokoll.stand === 'neu') { protokollLaden(); return; }
    var n = el('pkneu');
    if (n) n.onclick = function () { protokollLaden(); zeichnen(); };
    var c = el('pkcsv');
    if (c) c.onclick = protokollCsvLaden;
  }

  // ==========================================================
  //  Reiter: Datenpanne und Löschroutine (seit v76, 22.11.2026)
  //  Ablauf und Elternbrief nach dem Entwurf „Verfahren“ für das
  //  Treffen mit dem Datenschutzbeauftragten (Lernlagune, Teil A und B).
  //  Die Haken und die Felder des Elternbriefs werden NICHT gespeichert.
  //  „Vorfall erfassen“ schreibt einen Eintrag ins Protokoll.
  // ==========================================================
  // Was der Datenschutzbeauftragte der Schule noch klärt. Erscheint markiert.
  // Diese Datei ist öffentlich: kein Schulname, keine Namen, keine Adressen.
  var DATENSCHUTZ_OFFEN = { stelle: '[zuständige Person der Schule für Datenschutz]', behoerde: '[zuständige Behörde: Stadtverwaltung oder Bildungsministerium]', freigabe: '[Freigabe durch die Schule]', it: '[IT-Abteilung der Schule]', ablage: '[ein verschlüsselter Ort, mit der Schule abzustimmen]' };
  var haken = {};   // Häkchen der Checklisten, nur bis zum Neuladen der Seite

  function offenPunkt(k) { return '<span class="offen">' + esc(DATENSCHUTZ_OFFEN[k]) + '</span>'; }

  function checkliste(art, schritte) {
    return '<div class="tabwrap"><table class="tabelle checkliste"><thead><tr><th></th><th>Wann</th><th>Was</th><th>Wer</th></tr></thead><tbody>' +
      schritte.map(function (s, i) {
        var id = art + '-' + i;
        return '<tr><td><input type="checkbox" data-haken="' + id + '" id="hk_' + id + '"' + (haken[id] ? ' checked' : '') +
          ' aria-label="' + esc('Erledigt: ' + s.wann) + '"></td><td><label for="hk_' + id + '"><b>' + s.wann + '</b></label></td>' +
          '<td>' + s.was + '</td><td>' + s.wer + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function springKnopf(r, text) { return ' <button class="btn ghost mini" data-springe="' + r + '">' + text + '</button>'; }

  function panneSchritte() {
    return [
      { wann: 'Sofort', wer: 'Klassenlehrkraft',
        was: 'Eingrenzen: betroffene Codes sperren, betroffene Plattformen abschalten. Ist dein Lehrer-Konto betroffen: ' +
          'Passwort ändern und überall abmelden. Sind die Regeln betroffen: den letzten sicheren Stand der Regeln veröffentlichen.' +
          '<br>' + springKnopf('kinder', 'Zu den Kindern (Sperren)') + springKnopf('plattformen', 'Zu den Plattformen') },
      { wann: 'Am selben Tag', wer: 'Klassenlehrkraft',
        was: 'Die Schule informieren: ' + offenPunkt('stelle') + '. Den Vorfall unten erfassen (was, wann, welche Codes, welche Daten, Maßnahmen).' },
      { wann: 'Binnen 72 Stunden nach dem Entdecken', wer: offenPunkt('stelle'),
        was: 'Das MOE-Formular 個人資料侵害事故通報與紀錄表 ausfüllen und an ' + offenPunkt('behoerde') + ' melden. ' +
          'Wer später meldet, muss den Grund angeben.' },
      { wann: 'Sobald der Sachverhalt klar ist', wer: 'Klassenlehrkraft, nach ' + offenPunkt('freigabe'),
        was: 'Die Eltern der betroffenen Kinder benachrichtigen (Vorlage unten): was passiert ist und was getan wurde.' },
      { wann: 'Danach', wer: 'Klassenlehrkraft',
        was: 'Die Ursache beheben, die Behebung prüfen, den Vorfall ergänzen (unten noch einmal erfassen, ein Eintrag lässt sich nicht ändern).' },
      { wann: 'Binnen 1 Monat nach Abschluss', wer: offenPunkt('stelle'),
        was: 'Ablauf und Ergebnis an ' + offenPunkt('behoerde') + ' berichten.' }
    ];
  }

  // Elternbrief: gemeinsame Felder und je Sprache eigene Felder für die freien Texte.
  var ELTERN_FELDER = [
    { k: 'vorname', name: 'Vorname des Kindes' }, { k: 'datum', name: 'Datum (entdeckt am)' },
    { k: 'was_de', name: 'Was ist passiert? (ein Satz, Deutsch)' }, { k: 'was_en', name: 'What happened? (one sentence, English)' },
    { k: 'daten_de', name: 'Betroffene Daten (Deutsch)' }, { k: 'daten_en', name: 'Affected data (English)' },
    { k: 'mass_de', name: 'Maßnahmen (Deutsch)' }, { k: 'mass_en', name: 'Measures (English)' },
    { k: 'tun_de', name: 'Was Eltern tun können (Deutsch, freiwillig)' }, { k: 'tun_en', name: 'What parents can do (English, optional)' },
    { k: 'kontakt', name: 'Kontakt (z. B. deine dienstliche Adresse)' }, { k: 'name', name: 'Dein Name' }
  ];
  function elternTexte(f) {
    var v = function (k, platz) { var t = String(f[k] == null ? '' : f[k]).trim(); return t || platz; };
    var satz = function (t) { return /[.!?]$/.test(t) ? t : t + '.'; };
    var tunDe = String(f.tun_de || '').trim(), tunEn = String(f.tun_en || '').trim();
    var de = 'Liebe Eltern von ' + v('vorname', '[Vorname]') + ',\n\n' +
      'am ' + v('datum', '[Datum]') + ' haben wir festgestellt, dass ' + satz(v('was_de', '[was passiert ist, in einem Satz]')) + ' ' +
      'Betroffen sind folgende Daten Ihres Kindes: ' + satz(v('daten_de', '[z. B. Vorname und Lernstand in Plattform X]')) + '\n\n' +
      'Wir haben sofort ' + satz(v('mass_de', '[Maßnahmen, z. B. den Zugang gesperrt und einen neuen Code ausgegeben]')) +
      (tunDe ? ' ' + satz(tunDe) : '') + '\n\n' +
      'Für Fragen erreichen Sie mich unter ' + satz(v('kontakt', '[Kontakt]')) + '\n\n' +
      'Mit freundlichen Grüßen\n' + v('name', '[Name]');
    var en = 'Dear parents of ' + v('vorname', '[first name]') + ',\n\n' +
      'on ' + v('datum', '[date]') + ' we found that ' + satz(v('was_en', '[what happened, one sentence]')) + ' ' +
      'The following data of your child is affected: ' + satz(v('daten_en', '[e.g. first name and progress on platform X]')) + '\n\n' +
      'We immediately ' + satz(v('mass_en', '[measures, e.g. blocked the access and issued a new code]')) +
      (tunEn ? ' ' + satz(tunEn) : '') + '\n\n' +
      'If you have questions, please contact me at ' + satz(v('kontakt', '[contact]')) + '\n\n' +
      'Best regards\n' + v('name', '[name]');
    return { de: de, en: en };
  }

  // Codes aus einer Eingabe wie "K7PM-4XRT, abcd1234": je 8 Zeichen aus
  // dem Aufkleber-Alphabet. Ergebnis { codes, falsch }.
  function codesAusText(t) {
    var teile = String(t || '').toUpperCase().split(/[\s,;]+/).map(function (x) { return x.replace(/-/g, ''); })
      .filter(function (x) { return x.length > 0; });
    var codes = [], falsch = [];
    teile.forEach(function (x) {
      if (/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(x)) { if (codes.indexOf(x.toLowerCase()) < 0) codes.push(x.toLowerCase()); }
      else falsch.push(x);
    });
    return { codes: codes, falsch: falsch };
  }

  function tabDatenpanne() {
    var leer = elternTexte({});
    return '<h2 class="sec">Datenpanne: Ablauf</h2>' +
      '<div class="hinweis"><b>Was als Datenpanne zählt:</b> Daten von Kindern werden gestohlen, verändert, beschädigt, ' +
      'gehen verloren oder werden bekannt. Beispiele: Jemand meldet sich mit dem Code eines anderen Kindes an; eine ' +
      'Sicherungsdatei ist verloren; dein Lehrer-Konto ist nicht mehr sicher; ein Regelfehler macht Daten für andere ' +
      'lesbar; ein Aufkleberbogen ist verloren. Grundlage: PDPA Art. 12, Durchführungsbestimmungen Art. 22, MOE-Vorgabe ' +
      'für Privatschulen Art. 13. <span class="offen">[Eckige Klammern]</span> klärt noch der Datenschutzbeauftragte. ' +
      'Die Häkchen werden nicht gespeichert.</div>' +
      '<section class="card">' + checkliste('panne', panneSchritte()) + '</section>' +

      '<h2 class="sec">Vorfall erfassen</h2><section class="card">' +
      '<div class="hinweis">Schreibt einen Eintrag ins Protokoll (Nachweis, PDPA Art. 12 Abs. 3, MOE Art. 13 und 17). ' +
      '<b>Keine Namen, nur Codes.</b> Ein Eintrag lässt sich nicht ändern; Ergänzungen als neuen Eintrag erfassen.</div>' +
      '<div class="formular">' +
      '<label for="vf_datum">Entdeckt am</label><input type="date" id="vf_datum">' +
      '<label for="vf_codes">Betroffene Codes (mit Komma oder Leerzeichen getrennt, leer lassen, wenn keine Kinder betroffen sind)</label>' +
      '<input type="text" id="vf_codes" spellcheck="false" autocomplete="off">' +
      '<label for="vf_text">Was ist passiert, welche Daten sind betroffen? (höchstens 500 Zeichen)</label>' +
      '<textarea id="vf_text" maxlength="500"></textarea>' +
      '<label for="vf_mass">Maßnahmen (höchstens 500 Zeichen)</label><textarea id="vf_mass" maxlength="500"></textarea>' +
      '</div><div class="knopfreihe"><button class="btn" id="vfspeichern">Vorfall ins Protokoll schreiben</button></div>' +
      '<div id="vfmeldung"></div></section>' +

      '<h2 class="sec">Elternbrief (Vorlage)</h2><section class="card">' +
      '<div class="hinweis">Felder ausfüllen, der Text darunter passt sich an. Leere Felder bleiben als [Platzhalter] stehen. ' +
      'Nichts davon wird gespeichert; beim Wechsel des Reiters ist es weg.</div>' +
      '<div class="formular zweispaltig">' + ELTERN_FELDER.map(function (f) {
        return '<div><label for="ev_' + f.k + '">' + esc(f.name) + '</label><input type="text" id="ev_' + f.k + '" data-ev="' + f.k + '" autocomplete="off"></div>';
      }).join('') + '</div>' +
      '<label for="ev_de"><b>Deutsch</b></label><textarea id="ev_de" class="brief" readonly>' + esc(leer.de) + '</textarea>' +
      '<div class="knopfreihe"><button class="btn ghost" data-kopiere="ev_de">Deutschen Text kopieren</button></div>' +
      '<label for="ev_en"><b>English</b></label><textarea id="ev_en" class="brief" readonly>' + esc(leer.en) + '</textarea>' +
      '<div class="knopfreihe"><button class="btn ghost" data-kopiere="ev_en">English text kopieren</button></div>' +
      '<div id="evmeldung" aria-live="polite"></div></section>';
  }

  function loeschSchritte() {
    return [
      { wann: '1.', wer: 'Klassenlehrkraft', was: 'Liste der Kinder, die die Klasse oder die Schule verlassen.' },
      { wann: '2.', wer: 'Klassenlehrkraft', was: 'Für jedes Kind „Löschen“ (oder „Lange inaktive Kinder löschen …“): ' +
        'Vorname, Code-Eintrag, Perlentaucher, Bilder und die Stände aller anderen Plattformen.' + springKnopf('kinder', 'Zu den Kindern') },
      { wann: '3.', wer: 'Klassenlehrkraft', was: 'Firebase-Konsole → Authentication: das Anmeldekonto jedes gelöschten Codes löschen ' +
        '(geht im kostenlosen Tarif nicht automatisch) und das notieren.' },
      { wann: '4.', wer: 'Klassenlehrkraft', was: 'Sicherungsdateien löschen, in denen diese Kinder stehen (siehe unten).' },
      { wann: '5.', wer: offenPunkt('it'), was: 'Die iPad-Benutzerkonten der Kinder zurücksetzen lassen, damit Kopien und eigene Texte auf den Geräten weg sind.' },
      { wann: '6.', wer: 'automatisch', was: 'Jede Löschung steht im Protokoll (Datum, Code, Anzahl). Die CSV herunterladen und ablegen; ' +
        'die Einträge bleiben fünf Jahre.' + springKnopf('protokoll', 'Zum Protokoll') },
      { wann: '7.', wer: 'Klassenlehrkraft', was: 'Prüfen: Werden die Plattformen noch genutzt und gebraucht? Den Eintrag im Verarbeitungsverzeichnis anpassen.' }
    ];
  }

  function tabLoeschroutine() {
    return '<h2 class="sec">Löschroutine (jeden Juli, nach dem letzten Schultag)</h2>' +
      '<div class="hinweis">Grundlage: PDPA Art. 11 Abs. 3 (löschen, wenn der Zweck endet), MOE-Vorgabe Art. 6, 17 und 19 ' +
      '(Nachweise, Löschnachweise fünf Jahre). Verlangen Eltern die Löschung, gelten dieselben Schritte sofort für ihr Kind; ' +
      'eine gewünschte Auskunft („Auskunft“ in der Kinderliste) geht binnen 15 Tagen raus (PDPA Art. 13). ' +
      'Die Häkchen werden nicht gespeichert.</div>' +
      '<section class="card">' + checkliste('juli', loeschSchritte()) + '</section>' +
      '<h2 class="sec">Sicherungen</h2><section class="card"><div class="tabwrap"><table class="tabelle"><tbody>' +
      '<tr><td><b>Was</b></td><td>Verwaltung → Sicherung lädt die ganze Datenbank als eine Datei. Darin stehen alle Kinderdaten.</td></tr>' +
      '<tr><td><b>Wann</b></td><td>Vor jeder Änderung der Datenbankregeln und am Ende jedes Halbjahres.</td></tr>' +
      '<tr><td><b>Wo</b></td><td>Nur ' + offenPunkt('ablage') + '. Nie auf USB-Sticks, nie per E-Mail.</td></tr>' +
      '<tr><td><b>Wie lange</b></td><td>Die letzten drei Sicherungen behalten, ältere löschen. Bei der Löschroutine alle Sicherungen löschen, die älter sind.</td></tr>' +
      '<tr><td><b>Probe</b></td><td>Einmal im Jahr eine Sicherung probeweise zurückspielen und das Ergebnis notieren.</td></tr>' +
      '<tr><td><b>Nachweis</b></td><td>Herunterladen und Zurückspielen stehen automatisch im Protokoll. Das Löschen einer Sicherungsdatei notierst du selbst.</td></tr>' +
      '</tbody></table></div></section>';
  }

  function bindeHaken() {
    document.querySelectorAll('[data-haken]').forEach(function (h) {
      h.onchange = function () { haken[h.getAttribute('data-haken')] = h.checked; };
    });
    document.querySelectorAll('[data-springe]').forEach(function (b) {
      b.onclick = function () { reiterWaehlen(b.getAttribute('data-springe')); zeichnen(); };
    });
  }

  function vorfallSpeichern() {
    var m = el('vfmeldung'), k = el('vfspeichern');
    var c = codesAusText(el('vf_codes').value);
    var text = el('vf_text').value.trim(), mass = el('vf_mass').value.trim(), datum = el('vf_datum').value;
    if (c.falsch.length) { m.innerHTML = '<div class="melden fehler">Kein gültiger Code: ' + esc(c.falsch.join(', ')) + '. Es wurde nichts gespeichert.</div>'; return; }
    if (!text) { m.innerHTML = '<div class="melden fehler">Bitte kurz beschreiben, was passiert ist.</div>'; return; }
    if (c.codes.length > 60) { m.innerHTML = '<div class="melden fehler">Höchstens 60 Codes je Eintrag.</div>'; return; }
    k.disabled = true;
    m.innerHTML = '<div class="melden">Wird gespeichert …</div>';
    protokolliere({ aktion: 'vorfall', codes: c.codes, anzahl: c.codes.length, datum: datum, text: text, massnahmen: mass })
      .then(function (ok) {
        if (ok) { melde('Vorfall ins Protokoll geschrieben (' + c.codes.length + (c.codes.length === 1 ? ' Code' : ' Codes') + ').'); zeichnen(); return; }
        k.disabled = false;
        m.innerHTML = '<div class="melden fehler">Nicht gespeichert. Sind die Regeln mit dem Block „protokoll“ veröffentlicht? ' +
          'Deine Eingaben stehen noch da.</div>';
      });
  }

  function bindeDatenpanne() {
    bindeHaken();
    el('vfspeichern').onclick = vorfallSpeichern;
    var neuSchreiben = function () {
      var f = {};
      document.querySelectorAll('[data-ev]').forEach(function (i) { f[i.getAttribute('data-ev')] = i.value; });
      var t = elternTexte(f);
      el('ev_de').value = t.de; el('ev_en').value = t.en;
    };
    document.querySelectorAll('[data-ev]').forEach(function (i) { i.oninput = neuSchreiben; });
    document.querySelectorAll('[data-kopiere]').forEach(function (b) {
      b.onclick = function () {
        var feld = el(b.getAttribute('data-kopiere')), m = el('evmeldung');
        var fertig = function () { m.innerHTML = '<div class="melden ok">Kopiert.</div>'; };
        var notweg = function () {
          try { feld.focus(); feld.select(); document.execCommand('copy'); fertig(); }
          catch (e) { m.innerHTML = '<div class="melden fehler">Kopieren ging nicht. Text markieren und von Hand kopieren.</div>'; }
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(feld.value).then(fertig, notweg);
        else notweg();
      };
    });
  }

  function bindeLoeschroutine() { bindeHaken(); }

  // ==========================================================
  //  Reiter: Sicherung
  //  Firestore legt im kostenlosen Tarif keine Sicherungen an.
  //  Hier holst du dir alles als eine Datei und kannst sie
  //  zurückspielen. Wiederhergestellt wird nur, was in der Datei
  //  steht – nichts wird dabei gelöscht.
  // ==========================================================
  // zs_stand (Zahlenschwarm), fp_stand (Flaschenpost), ra_stand (Riff-Akten), sw_stand (Seesternwerkstatt), kr_stand (KI-Korallenriff), cb_stand (Chancenbucht), lu_stand (Leuchtturmuhr), kw_stand (Kieselwaage), wg_stand (Walgesang), ze_stand (Zeitenstrom), sa_stand (Satzwerft) und an_stand (Abyss of Numbers)
  // sind die Stände der anderen Plattformen im gemeinsamen Konto, siehe
  // PLATTFORMEN oben. Sie werden hier nur gesichert, herausgegeben und gelöscht,
  // nie angezeigt oder ausgewertet. ra_faelle und ra_loesungen sind die Akten der
  // Riff-Akten (keine Kinderdaten); sie werden nur mitgesichert, gepflegt werden
  // sie im Lehrerbereich der Riff-Akten.
  // oeffentlich ist das Dokument mit den Plattform-Freigaben (Reiter Plattformen),
  // keine Kinderdaten.
  // protokoll (seit v76) wird nur mitgesichert. Zurückspielen lässt es aus:
  // Ein Eintrag braucht die Serverzeit und lässt sich nicht überschreiben.
  // Ältere Sicherungen ohne diese Bereiche bleiben einlesbar.
  var SAMMLUNGEN = ['kinder', 'lernwoerter', 'quizfragen', 'einstellungen', 'klassenwochen', 'fortschritt', 'bilder', 'zs_stand', 'fp_stand', 'ra_stand', 'ra_faelle', 'ra_loesungen', 'sw_stand', 'kr_stand', 'cb_stand', 'lu_stand', 'kw_stand', 'wg_stand', 'ze_stand', 'sa_stand', 'an_stand', 'oeffentlich', 'protokoll'];
  var sicherungInhalt = null;      // eingelesene Datei, noch nicht geschrieben

  function tabSicherung() {
    var stand = sicherungInhalt;
    var pruefung = '';

    if (stand) {
      var zeilen = SAMMLUNGEN.map(function (c) {
        var n = (stand.daten && stand.daten[c] ? Object.keys(stand.daten[c]).length : 0);
        return '<tr><td>' + c + (c === 'protokoll' ? ' (wird nicht zurückgespielt)' : '') + '</td><td class="num">' + n + '</td></tr>';
      }).join('');
      pruefung = '<h2 class="sec">Gelesene Datei</h2><section class="card">' +
        '<div class="hinweis">Gesichert am <b>' + esc(stand.erstellt || 'unbekannt') + '</b>' +
        (stand.mitBildern ? ' – mit Bildern.' : ' – ohne Bilder.') +
        '<br>Beim Zurückspielen werden diese Datensätze überschrieben. Datensätze, die es ' +
        'nur in der Datenbank gibt, bleiben unberührt. <b>Vorher am besten eine frische ' +
        'Sicherung herunterladen.</b></div>' +
        '<div class="tabwrap"><table class="tabelle"><thead><tr><th>Sammlung</th><th>Datensätze</th></tr></thead>' +
        '<tbody>' + zeilen + '</tbody></table></div>' +
        '<div class="knopfreihe"><button class="btn danger" id="spieleein">Jetzt zurückspielen</button>' +
        '<button class="btn ghost" id="verwerfen">Abbrechen</button></div>' +
        '<div id="einspielmeldung"></div></section>';
    }

    return '<h2 class="sec">Sicherung</h2>' +
      '<div class="hinweis">Firebase legt im kostenlosen Tarif <b>keine</b> Sicherungen an. ' +
      'Wenn hier etwas kaputtgeht, ist es weg. Lade dir deshalb regelmäßig – zum Beispiel ' +
      'am Ende jeder Woche – eine Sicherung herunter und leg sie zu deinen Unterlagen.</div>' +
      '<section class="card">' +
      '<div class="raster">' +
      '<div><b>Freigeschaltete Kinder:</b> ' + kinder.length + '<br>' +
      '<b>Lernwörter:</b> ' + woerter.length + '</div>' +
      '<div class="typen"><label><input type="checkbox" id="mitbildern" checked> ' +
      'Bilder der Kinder mitsichern</label></div>' +
      '</div>' +
      '<div class="knopfreihe"><button class="btn" id="sicherungab">Sicherung herunterladen</button></div>' +
      '<div id="sicherungmeldung"></div></section>' +

      '<h2 class="sec">Zurückspielen</h2><section class="card">' +
      '<div class="hinweis">Wähle eine zuvor heruntergeladene Datei. Du siehst erst, was darin ' +
      'steht, und entscheidest dann.</div>' +
      '<label class="nurvorlesen" for="sicherungdatei">Sicherungsdatei wählen</label>' +
      '<input type="file" id="sicherungdatei" accept="application/json,.json">' +
      '</section>' + pruefung;
  }

  function alleHolen(mitBildern) {
    var aufgaben = SAMMLUNGEN.filter(function (c) { return c !== 'bilder' || mitBildern; })
      .map(function (c) {
        var holen = db.collection(c).get().then(function (snap) {
          var raus = {};
          snap.forEach(function (d) { raus[d.id] = d.data(); });
          return [c, raus];
        });
        // Die Plattform-Freigaben und das Protokoll dürfen die Sicherung nie
        // verhindern (z. B. solange die Regel dafür fehlt). Dann fehlt nur dieser Bereich.
        return c === 'oeffentlich' || c === 'protokoll' ? holen.catch(function () { return [c, null]; }) : holen;
      });
    return Promise.all(aufgaben).then(function (teile) {
      var daten = {};
      teile.forEach(function (t) { if (t[1]) daten[t[0]] = t[1]; });
      return daten;
    });
  }

  function sicherungHerunterladen() {
    var mitBildern = el('mitbildern').checked;
    var m = el('sicherungmeldung');
    m.innerHTML = '<div class="melden">Wird zusammengestellt …</div>';
    alleHolen(mitBildern).then(function (daten) {
      var jetzt = new Date();
      var stempel = jetzt.getFullYear() + '-' + ('0' + (jetzt.getMonth() + 1)).slice(-2) +
                    '-' + ('0' + jetzt.getDate()).slice(-2);
      var paket = { format: 'perlentaucher-sicherung', version: 1,
                    erstellt: jetzt.toLocaleString('de-DE'), mitBildern: mitBildern, daten: daten };
      var text = JSON.stringify(paket);
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      a.download = 'perlentaucher-sicherung-' + stempel + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      var anzahl = SAMMLUNGEN.reduce(function (s, c) {
        return s + (daten[c] ? Object.keys(daten[c]).length : 0); }, 0);
      return protokolliere({ aktion: 'sicherung_herunterladen', anzahl: anzahl }).then(function (ok) {
        m.innerHTML = '<div class="melden ' + (ok ? 'ok' : 'warn') + '">Sicherung heruntergeladen: ' + anzahl +
          ' Datensätze, ' + Math.round(text.length / 1024) + ' KB.' +
          (daten.oeffentlich ? '' : ' Die Plattform-Freigaben fehlen darin (nicht lesbar).') +
          (daten.protokoll ? '' : ' Das Protokoll fehlt darin (nicht lesbar).') + protokollWarnung(ok) + '</div>';
      });
    }).catch(function (e) {
      m.innerHTML = '<div class="melden fehler">Fehlgeschlagen: ' + esc(e.message) + '</div>';
    });
  }

  // Prüft eine Sicherungsdatei, bevor irgendetwas davon in die Datenbank
  // geht. Zurückspielen überschreibt vorhandene Datensätze, deshalb
  // darf eine fremde oder beschädigte Datei gar nicht erst angenommen
  // werden. Gibt den Fehlertext zurück oder null, wenn alles passt.
  // Die Kennungen sind bewusst weit gefasst: Lernwörter stehen unter
  // ihrem Wort (mit Umlauten), Wochen unter "2026-W38".
  function sicherungPruefen(p) {
    if (!p || typeof p !== 'object' || p.format !== 'perlentaucher-sicherung') {
      return 'Das ist keine Perlentaucher-Sicherung.';
    }
    if (!p.daten || typeof p.daten !== 'object' || Array.isArray(p.daten)) {
      return 'Die Sicherung enthält keine Daten.';
    }
    var fremd = Object.keys(p.daten).filter(function (c) { return SAMMLUNGEN.indexOf(c) < 0; });
    if (fremd.length) return 'Unbekannter Bereich in der Sicherung: ' + fremd.join(', ');
    var kaputt = null;
    SAMMLUNGEN.forEach(function (c) {
      var teil = p.daten[c];
      if (teil === undefined || kaputt) return;
      if (!teil || typeof teil !== 'object' || Array.isArray(teil)) { kaputt = c; return; }
      Object.keys(teil).forEach(function (id) {
        if (kaputt) return;
        var d = teil[id];
        var kennungOk = id.length >= 1 && id.length <= 200 && id.indexOf('/') < 0 &&
          id !== '.' && id !== '..' && !/^__.*__$/.test(id);
        if (!kennungOk || !d || typeof d !== 'object' || Array.isArray(d)) kaputt = c + ' / ' + id.slice(0, 40);
      });
    });
    return kaputt ? 'Fehlerhafter Eintrag in der Sicherung: ' + kaputt : null;
  }

  function dateiLesen(datei) {
    var leser = new FileReader();
    leser.onload = function () {
      try {
        var p = JSON.parse(leser.result);
        var fehler = sicherungPruefen(p);
        if (fehler) throw new Error(fehler);
        sicherungInhalt = p;
        melde('Datei gelesen. Schau dir unten an, was darin steht.');
      } catch (e) {
        sicherungInhalt = null;
        melde('Datei konnte nicht gelesen werden: ' + esc(e.message), 'fehler');
      }
      zeichnen();
    };
    leser.readAsText(datei);
  }

  // Firestore verkraftet 500 Schreibvorgänge je Paket.
  function inPaketenSchreiben(liste, fertig, m) {
    if (!liste.length) return Promise.resolve(fertig);
    var teil = liste.slice(0, 400), rest = liste.slice(400);
    var paket = db.batch();
    teil.forEach(function (x) { paket.set(db.collection(x.c).doc(x.id), x.daten); });
    return paket.commit().then(function () {
      fertig += teil.length;
      m.innerHTML = '<div class="melden">' + fertig + ' Datensätze geschrieben …</div>';
      return inPaketenSchreiben(rest, fertig, m);
    });
  }

  function zurueckspielen() {
    var m = el('einspielmeldung');
    var alles = [];
    SAMMLUNGEN.forEach(function (c) {
      if (c === 'protokoll') return;
      var teil = sicherungInhalt.daten[c] || {};
      Object.keys(teil).forEach(function (id) { alles.push({ c: c, id: id, daten: teil[id] }); });
    });
    if (!alles.length) { m.innerHTML = '<div class="melden fehler">Die Datei enthält keine Datensätze.</div>'; return; }
    m.innerHTML = '<div class="melden">Wird zurückgespielt …</div>';
    inPaketenSchreiben(alles, 0, m).then(function (n) {
      sicherungInhalt = null;
      bilderVon = {};
      freigabe.stand = 'neu';
      return protokolliere({ aktion: 'sicherung_zurueckgespielt', anzahl: n }).then(function (ok) {
        meldeMitProtokoll(n + ' Datensätze zurückgespielt.', ok);
        laden();
      });
    }).catch(function (e) {
      m.innerHTML = '<div class="melden fehler">Abgebrochen nach einem Fehler: ' + esc(e.message) +
        '<br>Es kann sein, dass ein Teil schon geschrieben wurde. Spiel die Datei noch einmal ein.</div>';
    });
  }

  function bindeSicherung() {
    el('sicherungab').onclick = sicherungHerunterladen;
    el('sicherungdatei').onchange = function () { if (this.files[0]) dateiLesen(this.files[0]); };
    var w = el('verwerfen');
    if (w) w.onclick = function () { sicherungInhalt = null; zeichnen(); };
    var s = el('spieleein');
    if (s) s.onclick = function () {
      if (s.getAttribute('data-sicher')) { zurueckspielen(); return; }
      s.setAttribute('data-sicher', '1');
      s.textContent = 'Wirklich überschreiben? Noch einmal tippen.';
    };
  }

  function bindeBilder() {
    // Beim Öffnen des Reiters einmal alles holen – ohne Knopfdruck.
    if (!bilderLaufen) { bilderAlleHolen(); return; }
    document.querySelectorAll('[data-gross]').forEach(function (b) {
      b.onclick = function () {
        bildSchau(b.getAttribute('data-gross'), b.getAttribute('data-bnr'));
      };
    });
  }

  function bindeKinder() {
    el('importieren').onclick = importiereKinder;
    document.querySelectorAll('[data-reset]').forEach(function (b) {
      b.onclick = function () { resetFragen(b.getAttribute('data-reset')); };
    });
    document.querySelectorAll('[data-kindweg]').forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute('data-kindweg');
        var k = kinder.filter(function (x) { return x.id === id; })[0];
        if (!confirm('Zugang von ' + k.vorname + ' sperren?\n\nDer Aufkleber funktioniert danach nicht mehr. ' +
          'Der Spielstand bleibt gespeichert und kommt zurück, wenn du denselben Code erneut freischaltest.' +
          (Array.isArray(k.plattformenZu) && k.plattformenZu.length
            ? '\n\nAchtung: Die einzeln gesperrten Plattformen dieses Kindes musst du danach neu setzen.' : ''))) return;
        db.collection('kinder').doc(id).delete()
          .then(function () { return protokolliere({ aktion: 'kind_sperren', codes: [id], anzahl: 1 }); })
          .then(function (ok) { meldeMitProtokoll('Zugang von ' + esc(k.vorname) + ' gesperrt.', ok); laden(); })
          .catch(function (e) { alert('Fehler: ' + e.message); });
      };
    });
    document.querySelectorAll('[data-auskunft]').forEach(function (b) {
      b.onclick = function () { auskunft(b.getAttribute('data-auskunft')); };
    });
    document.querySelectorAll('[data-kindloeschen]').forEach(function (b) {
      b.onclick = function () { kindLoeschenFragen(b.getAttribute('data-kindloeschen')); };
    });
    if (el('alteraeumen')) el('alteraeumen').onclick = alteAufraeumen;
  }

  // ==========================================================
  //  Auskunft, Löschung, Aufräumen (DSGVO Art. 15, 17, 5 Abs. 1 lit. e)
  // ==========================================================

  // Alles, was zu einem Kind gespeichert ist, als Datei.
  // Damit lässt sich ein Auskunftsersuchen in einem Schritt beantworten.
  function auskunft(id) {
    var k = kinder.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    meldeJetzt('Auskunft für ' + esc(k.vorname) + ' wird zusammengestellt …');
    Promise.all([
      db.collection('kinder').doc(id).get(),
      db.collection('fortschritt').doc(id).get(),
      db.collection('bilder').where('code', '==', id).get()
    ].concat(PLATTFORMEN.map(function (pf) { return db.collection(pf.sammlung).doc(id).get(); }))
     .concat([db.collection('protokoll').where('codes', 'array-contains', id).get().catch(function () { return null; })]))
    .then(function (r) {
      var bilder = [];
      r[2].forEach(function (d) { bilder.push(Object.assign({ _id: d.id }, d.data())); });
      var daten = {
        hinweis: 'Alle Daten, die in den Lernplattformen Perlentaucher, ' + plattformNamen() + ' zu diesem Kind ' +
          'in der Datenbank gespeichert sind. ' + PLATTFORMEN.map(function (pf) {
            return 'Der Abschnitt "' + pf.schluessel + '" ist der Stand in der Plattform ' + pf.name;
          }).join('. ') + ' (null, wenn es dort keinen Stand gibt). Die eigenen Einträge in der Flaschenpost ' +
          'und im KI-Korallenriff liegen nur auf den Geräten des Kindes und stehen deshalb nicht hier.',
        erstellt: new Date().toISOString(),
        kind: r[0].exists ? r[0].data() : null,
        zugangscode: id.toUpperCase(),
        fortschritt: r[1].exists ? r[1].data() : null,
        bilder: bilder
      };
      PLATTFORMEN.forEach(function (pf, i) { daten[pf.schluessel] = r[3 + i].exists ? r[3 + i].data() : null; });
      // Einträge im Protokoll mit diesem Code (null, wenn das Protokoll nicht lesbar war).
      var pr = r[3 + PLATTFORMEN.length];
      daten.protokoll = null;
      if (pr) {
        daten.protokoll = [];
        pr.forEach(function (d) {
          var e = d.data(), ms = zeitMs(e.zeit);
          daten.protokoll.push(Object.assign({}, e, { zeit: ms === null ? null : new Date(ms).toISOString() }));
        });
      }
      var anzahl = (daten.kind ? 1 : 0) + (daten.fortschritt ? 1 : 0) + bilder.length +
        PLATTFORMEN.filter(function (pf) { return daten[pf.schluessel]; }).length;
      alsDateiSichern('auskunft-' + k.vorname.toLowerCase().replace(/[^a-z0-9]/g, '') + '-' +
        heuteFuerDateiname() + '.json', JSON.stringify(daten, null, 2));
      var text = 'Auskunft für ' + esc(k.vorname) + ' heruntergeladen: ' +
        (daten.fortschritt ? 'Fortschritt' : 'kein Fortschritt') + ', ' + bilder.length + ' Bilder, ' +
        PLATTFORMEN.map(function (pf) {
          return (daten[pf.schluessel] ? '' : 'kein ') + pf.name + '-Stand';
        }).join(', ') + '.';
      melde(text);
      return protokolliere({ aktion: 'auskunft', codes: [id], anzahl: anzahl }).then(function (ok) {
        meldeMitProtokoll(text, ok);
        zeichnen();
      });
    }).catch(function (e) { meldeJetzt('Auskunft für ' + esc(k.vorname) + ' hat nicht geklappt: ' + esc(e.message), 'fehler'); });
  }

  // Endgültig löschen: Kindeintrag, Fortschritt, alle Bilder und die
  // Stände der anderen Plattformen (PLATTFORMEN, gleicher Code).
  //
  // Der Firebase-Anmeldezugang des Kindes bleibt bestehen – den kann nur
  // die Firebase-Konsole entfernen. Er enthält aber nichts außer dem
  // Code; ohne Eintrag in "kinder" kommt er an keine Daten mehr.
  // Ergebnis { bilder, dokumente }: dokumente zählt alles, was es vorher
  // gab (Kind, Fortschritt, Stände, Bilder), für das Protokoll.
  function kindLoeschen(id) {
    var k = kinder.filter(function (x) { return x.id === id; })[0];
    if (!k) return Promise.resolve({ bilder: 0, dokumente: 0 });
    var vorher = 0;
    return Promise.all([db.collection('kinder').doc(id).get(), db.collection('fortschritt').doc(id).get()]
      .concat(PLATTFORMEN.map(function (pf) { return db.collection(pf.sammlung).doc(id).get(); })))
      .then(function (r) {
        vorher = r.filter(function (d) { return d.exists; }).length;
        return db.collection('bilder').where('code', '==', id).get();
      })
      .then(function (snap) {
        // Firestore nimmt höchstens 500 Vorgänge je Paket. Die Bilder
        // gehen deshalb in Häppchen zu 400 weg (wie in listeLeeren),
        // Fortschritt und Kind erst ganz zum Schluss: Bricht es vorher
        // ab, steht das Kind noch in der Liste und „Löschen“ lässt sich
        // einfach wiederholen.
        var refs = [];
        snap.forEach(function (d) { refs.push(d.ref); });
        var p = Promise.resolve();
        for (var i = 0; i < refs.length; i += 400) {
          (function (teil) {
            p = p.then(function () {
              var paket = db.batch();
              teil.forEach(function (ref) { paket.delete(ref); });
              return paket.commit();
            });
          })(refs.slice(i, i + 400));
        }
        return p.then(function () {
          var paket = db.batch();
          paket.delete(db.collection('fortschritt').doc(id));
          PLATTFORMEN.forEach(function (pf) { paket.delete(db.collection(pf.sammlung).doc(id)); });
          paket.delete(db.collection('kinder').doc(id));
          return paket.commit();
        }).then(function () { return { bilder: refs.length, dokumente: vorher + refs.length }; });
      });
  }

  function kindLoeschenFragen(id) {
    var k = kinder.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    if (!confirm('Alle Daten von ' + k.vorname + ' endgültig löschen?\n\n' +
        'Fortschritt, alle gemalten Bilder und die Stände in ' + plattformNamen() + ' werden entfernt, der Zugang erlischt. ' +
        'Das lässt sich nicht rückgängig machen.\n\n' +
        'Tipp: Vorher „Auskunft" anklicken, wenn du eine Kopie behalten willst.')) return;
    if (!confirm('Wirklich sicher? ' + k.vorname + ' wird vollständig gelöscht.')) return;
    meldeJetzt('Wird gelöscht …');
    kindLoeschen(id)
      .then(function (n) {
        return protokolliere({ aktion: 'kind_loeschen', codes: [id], anzahl: n.dokumente,
          plattformen: ['perlentaucher'].concat(PLATTFORMEN.map(function (pf) { return pf.schluessel; })) })
          .then(function (ok) {
            meldeMitProtokoll(esc(k.vorname) + ' gelöscht: Fortschritt, Stände in ' + plattformNamen() + ' und ' + n.bilder + ' Bilder entfernt.', ok);
            laden();
          });
      })
      .catch(function (e) {
        meldeJetzt('<b>' + esc(k.vorname) + ' ist nicht vollständig gelöscht.</b> Fehler: ' + esc(e.message) +
          ' Bitte noch einmal auf „Löschen“ tippen.', 'fehler');
      });
  }

  // ---------- Eine Plattform zurücksetzen (Zahlenschwarm, Flaschenpost, Riff-Akten, Seesternwerkstatt, KI-Korallenriff, Chancenbucht, Leuchtturmuhr, Kieselwaage, Walgesang, Zeitenstrom, Satzwerft, Abyss of Numbers) ----------
  // Löscht nur <sammlung>/<code>. Konto (kinder) und Perlentaucher-Stand
  // (fortschritt) bleiben. Anders als beim Perlentaucher wird wirklich
  // gelöscht: Die Plattform erkennt das fehlende Dokument beim
  // nächsten Abgleich und fängt auf dem Gerät leer an.
  // Vom Inhalt des Stands wird nichts gelesen außer „gibt es ihn“.
  // Ergebnis: true = gelöscht, false = es gab keinen Stand.
  function standLoeschen(sammlung, id) {
    if (!PLATTFORMEN.some(function (pf) { return pf.sammlung === sammlung; })) return Promise.reject(new Error('Unbekannte Plattform: ' + sammlung));
    var ref = db.collection(sammlung).doc(id);
    return ref.get().then(function (d) {
      if (!d.exists) return false;
      return ref.delete().then(function () { return true; });
    });
  }

  function plattformZuruecksetzenFragen(id, sammlung) {
    var k = kinder.filter(function (x) { return x.id === id; })[0];
    var pf = PLATTFORMEN.filter(function (x) { return x.sammlung === sammlung; })[0];
    if (!k || !pf) return;
    if (!confirm(pf.name + ' von ' + k.vorname + ' zurücksetzen?\n\n' +
        k.vorname + ' fängt in der Plattform ' + pf.name + ' auf allen Geräten neu an. Was dort ohne Internet ' +
        'gemacht wurde, geht mit verloren. Das lässt sich nicht rückgängig machen.\n\n' +
        'Der Perlentaucher und die anderen Plattformen bleiben, wie sie sind.\n\n' +
        'Tipp: Vorher „Auskunft" anklicken, wenn du eine Kopie behalten willst.')) return;
    if (!confirm('Wirklich sicher? Der ' + pf.name + '-Stand von ' + k.vorname + ' wird gelöscht.')) return;
    meldeJetzt('Wird zurückgesetzt …');
    standLoeschen(pf.sammlung, id)
      .then(function (gab) {
        if (!gab) {
          melde(esc(k.vorname) + ' hat in der Plattform ' + pf.name + ' keinen Stand in der Datenbank, es wurde nichts gelöscht.');
          zeichnen();
          return;
        }
        return protokolliere({ aktion: 'plattform_zuruecksetzen', codes: [id], plattformen: [pf.schluessel], anzahl: 1 })
          .then(function (ok) {
            meldeMitProtokoll(pf.name + ' von ' + esc(k.vorname) + ' zurückgesetzt. Der Perlentaucher ist unverändert.', ok);
            zeichnen();
          });
      })
      .catch(function (e) { melde('Fehler: ' + esc(e.message), 'fehler'); zeichnen(); });
  }

  // Letzte Aktivität in den anderen Plattformen (PLATTFORMEN): je Kind der
  // jüngste Zeitstempel aus allen Ständen, in Millisekunden. Hat ein Stand
  // keinen brauchbaren Zeitstempel, zählt das Kind als heute aktiv: Im
  // Zweifel wird nicht gelöscht.
  function plattformAktiv() {
    return Promise.all(PLATTFORMEN.map(function (pf) { return db.collection(pf.sammlung).get(); }))
      .then(function (r) {
        var zuletzt = {}, jetzt = Date.now();
        r.forEach(function (snap) {
          snap.forEach(function (d) {
            var s = d.data() || {};
            var t = Number(s.geaendert);
            if (!(isFinite(t) && t > 0)) t = Number(s.angelegt);
            if (!(isFinite(t) && t > 0)) t = jetzt;
            if (t > (zuletzt[d.id] || 0)) zuletzt[d.id] = t;
          });
        });
        return zuletzt;
      });
  }

  // Alle Perlentaucher-Stände frisch aus der Datenbank. Ein Lesefehler bricht
  // das Aufräumen ab, es wird dann nichts gelöscht.
  function perlentaucherStaende() {
    return db.collection('fortschritt').get().then(function (snap) {
      var alle = {};
      snap.forEach(function (d) { alle[d.id] = d.data(); });
      return alle;
    });
  }

  // Wer hat seit mindestens "grenze" Tagen nirgends geübt? Gezählt wird die
  // jüngste Aktivität aus dem Perlentaucher und aus allen anderen
  // Plattformen (zuletzt aus plattformAktiv). tage === null heißt: nie.
  // stand: frisch gelesene Perlentaucher-Stände (perlentaucherStaende), nicht
  // staende vom Öffnen der Seite: Dort sieht ein Lesefehler aus wie „nie geübt“.
  function inaktiveKinder(grenze, zuletzt, stand) {
    var liste = [];
    kinder.forEach(function (k) {
      var d = tageHer(letzterTag(stand[k.id]));
      var t = zuletzt[k.id];
      var p = t ? Math.max(0, Math.floor((Date.now() - t) / 86400000)) : null;
      var tage = d === null ? p : (p === null ? d : Math.min(d, p));
      if (tage === null || tage >= grenze) liste.push({ kind: k, tage: tage });
    });
    return liste;
  }

  // Aufräumen am Schuljahresende: alle Kinder, die seit X Tagen in keiner
  // Plattform mehr geübt haben, in einem Zug löschen.
  function alteAufraeumen() {
    var eingabe = prompt('Kinder löschen, die seit wie vielen Tagen nicht mehr geübt haben?\n\n' +
      'Gezählt wird die letzte Aktivität im Perlentaucher und in ' + plattformNamen() + '.\n' +
      'Ein Schuljahr sind etwa 200 Tage. Kinder, die sich noch nie angemeldet haben, zählen mit.', '200');
    if (eingabe === null) return;
    var grenze = parseInt(eingabe, 10);
    if (!(grenze >= 0)) { meldeJetzt('Das war keine Zahl.', 'fehler'); return; }

    meldeJetzt('Die Stände aller Plattformen werden geprüft …');
    var begonnen = false;
    Promise.all([plattformAktiv(), perlentaucherStaende()]).then(function (r) {
      var liste = inaktiveKinder(grenze, r[0], r[1]);
      if (!liste.length) { meldeJetzt('Kein Kind ist so lange inaktiv. Es wurde nichts gelöscht.'); return; }
      if (!confirm('Diese ' + liste.length + ' Kinder endgültig löschen?\n\n' +
          liste.map(function (x) {
            return '• ' + x.kind.vorname + ' (' + (x.tage === null ? 'nie aktiv' : 'zuletzt vor ' + x.tage + ' Tagen') + ')';
          }).join('\n') +
          '\n\nFortschritt, Bilder und die Stände in ' + plattformNamen() + ' werden entfernt. ' +
          'Das lässt sich nicht rückgängig machen.')) { meldeJetzt('Abgebrochen. Es wurde nichts gelöscht.'); return; }
      if (!confirm('Wirklich sicher? ' + liste.length + ' Kinder werden vollständig gelöscht.')) { meldeJetzt('Abgebrochen. Es wurde nichts gelöscht.'); return; }

      meldeJetzt(liste.length + ' Kinder werden gelöscht …');
      begonnen = true;
      var kette = Promise.resolve({ bilder: 0, ohneEintrag: 0 });
      var alle = ['perlentaucher'].concat(PLATTFORMEN.map(function (pf) { return pf.schluessel; }));
      liste.forEach(function (x) {
        kette = kette.then(function (summe) {
          return kindLoeschen(x.kind.id).then(function (n) {
            summe.bilder += n.bilder;
            return protokolliere({ aktion: 'inaktiv_loeschen', codes: [x.kind.id], anzahl: n.dokumente, plattformen: alle })
              .then(function (ok) { if (!ok) summe.ohneEintrag++; return summe; });
          });
        });
      });
      return kette.then(function (s) {
        var text = liste.length + ' Kinder gelöscht, dabei ' + s.bilder + ' Bilder entfernt. ' +
          'Auch die Stände in ' + plattformNamen() + ' sind gelöscht.';
        if (s.ohneEintrag) melde(text + ' <b>Achtung: Für ' + s.ohneEintrag + ' Kinder fehlt der Eintrag im Protokoll.</b> ' +
          'Bitte Datum und Codes von Hand notieren.', 'warn');
        else melde(text);
        laden();
      });
    }).catch(function (e) {
      if (!begonnen) { meldeJetzt('Die Stände konnten nicht geprüft werden: ' + esc(e.message) + ' Es wurde nichts gelöscht.', 'fehler'); return; }
      melde('Fehler: ' + esc(e.message) + ' Bitte in der Kinderliste prüfen, ob schon Kinder gelöscht wurden.', 'fehler');
      laden();
    });
  }

  // ---------- Fortschritt zurücksetzen ----------
  // Es wird nicht gelöscht, sondern ein leerer Stand mit aktuellem
  // Zeitstempel geschrieben. Sonst würde das iPad des Kindes seinen
  // zwischengespeicherten Stand beim nächsten Start zurückschreiben.
  function wochenBeitrag(f) {
    if (!f || !f.days) return 0;
    var now = new Date(), dow = (now.getDay() + 6) % 7, summe = 0;
    for (var i = 0; i <= dow; i++) {
      var d = new Date(); d.setDate(d.getDate() - i);
      var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      summe += zahl(f.days[k]);
    }
    return summe;
  }

  // Baut das Feld „<Kind> zurücksetzen“: oben der Perlentaucher (f ist der
  // Perlentaucher-Stand oder leer), darunter je ein Knopf für die anderen
  // Plattformen. Von deren Ständen steht hier nichts, nur die Namen aus
  // der festen Liste oben.
  function resetFeldHtml(k, f) {
    var perlentaucher;
    if (f) {
      var woerter = f.words ? Object.keys(f.words).length : 0;
      var abz = f.badges ? Object.keys(f.badges).length : 0;
      perlentaucher = '<div class="hinweis">Aktueller Stand: <b>' + zahl(f.xp) + ' Perlen</b>, ' +
        zahl(f.lessons) + ' Tauchgänge, ' + woerter + ' geübte Wörter, ' + abz + ' Abzeichen.<br>' +
        'Davon in dieser Woche: <b>' + wochenBeitrag(f) + ' Perlen</b>. Diese werden auch vom Klassenziel abgezogen.</div>' +
        '<div class="knopfreihe">' +
        '<button class="btn" data-tun="perlen" data-id="' + esc(k.id) + '">Nur die Perlen zurücksetzen</button>' +
        '<button class="btn bad" data-tun="alles" data-id="' + esc(k.id) + '">Alles zurücksetzen</button></div>' +
        '<p class="muted" style="margin-top:12px;font-size:15px">' +
        '<b>Nur die Perlen:</b> Perlen, Tagesziele und Rekorde gehen auf null. Welche Wörter schon ' +
        'sitzen und welche Abzeichen verdient sind, bleibt erhalten.<br>' +
        '<b>Alles:</b> Das Kind fängt bei null an, auch die Wortstatistik und die Abzeichen sind weg.</p>';
    } else {
      perlentaucher = staendeFehler[k.id]
        ? '<p>Der Perlentaucher-Stand von ' + esc(k.vorname) + ' konnte nicht geladen werden. Bitte die Seite neu laden.</p>'
        : '<p>' + esc(k.vorname) + ' hat im Perlentaucher noch nie geübt, hier gibt es nichts zurückzusetzen.</p>';
    }
    var andere = PLATTFORMEN.map(function (pf) {
      return '<button class="btn ghost" data-pfreset="' + esc(k.id) + '" data-sammlung="' + esc(pf.sammlung) + '">' +
        esc(pf.name) + ' zurücksetzen</button>';
    }).join('');
    return '<h2 class="sec" id="resettitel" tabindex="-1">' + esc(k.vorname) + ' zurücksetzen</h2><section class="card">' +
      '<h3 style="margin:0 0 10px;font-size:18px">Perlentaucher</h3>' + perlentaucher +
      '<h3 style="margin:22px 0 6px;font-size:18px">Andere Plattformen</h3>' +
      '<p class="muted" style="margin:0;font-size:15px">Löscht nur den Stand in der genannten Plattform, ' +
      'nach zwei Nachfragen. Der Perlentaucher und die übrigen Plattformen bleiben, wie sie sind.</p>' +
      '<div class="knopfreihe">' + andere + '</div>' +
      '<div class="knopfreihe" style="margin-top:22px"><button class="btn ghost" id="resetab">Abbrechen</button></div>' +
      '<div id="resetmeldung"></div></section>';
  }

  function resetFragen(id) {
    var k = kinder.filter(function (x) { return x.id === id; })[0];
    if (!k) return;
    var feld = el('resetfeld');
    feld.innerHTML = resetFeldHtml(k, staende[id]);
    feld.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Fokus auf die Überschrift, damit Tastatur und Vorleseprogramm im Feld landen.
    el('resettitel').focus({ preventScroll: true });
    el('resetab').onclick = function () { feld.innerHTML = ''; };
    feld.querySelectorAll('[data-tun]').forEach(function (b) {
      b.onclick = function () { zuruecksetzen(b.getAttribute('data-id'), b.getAttribute('data-tun') === 'alles'); };
    });
    feld.querySelectorAll('[data-pfreset]').forEach(function (b) {
      b.onclick = function () { plattformZuruecksetzenFragen(b.getAttribute('data-pfreset'), b.getAttribute('data-sammlung')); };
    });
  }

  function zuruecksetzen(id, alles) {
    var f = staende[id] || {}, woche = wochenBeitrag(f), jetzt = Date.now();
    var meld = el('resetmeldung');
    meld.innerHTML = '<div class="melden">Wird zurückgesetzt …</div>';

    // resetAt sagt dem Gerät des Kindes: Das hier ist kein normaler
    // Abgleich, sondern ein gewolltes Zurücksetzen. Ohne diese Marke
    // holt der Dreiwege-Vergleich Abzeichen und Rekorde zurück.
    // Das Schema steht in js/config.js (WA.leererStand) – nur dort
    // pflegen, sonst schreibt das Zurücksetzen unvollständige Sätze.
    var leer = Object.assign(WA.leererStand(jetzt), { resetAt: jetzt, updatedAt: jetzt });
    // Die gemalten Bilder liegen in einer eigenen Sammlung und
    // bleiben unberührt. Nur das Zeitguthaben wird auf null gesetzt.
    if (f.mal) { leer.mal = Object.assign({}, f.mal, { rest: 0, frisch: 0 }); }
    var neu = alles ? leer : Object.assign({}, f, {
      xp: 0, xpGemeldet: 0, days: {}, best: { day: 0, lesson: 0 },
      resetAt: jetzt, updatedAt: jetzt });

    var p = Promise.resolve();
    if (woche > 0 && klassenPerlen !== null) {
      p = db.collection('klassenwochen').doc(WA.cloud.wochenSchluessel())
            .set({ perlen: Math.max(0, klassenPerlen - woche) }, { merge: true });
    }
    p.then(function () { return db.collection('fortschritt').doc(id).set(neu); })
     .then(function () {
       return protokolliere({ aktion: 'perlentaucher_zuruecksetzen', codes: [id], anzahl: 1,
         plattformen: ['perlentaucher:' + (alles ? 'alles' : 'perlen')] });
     })
     .then(function (ok) {
       var k = kinder.filter(function (x) { return x.id === id; })[0];
       meldeMitProtokoll(esc(k.vorname) + ' zurückgesetzt' + (woche > 0 ? ', ' + woche + ' Perlen vom Klassenziel abgezogen.' : '.') +
             ' Das Gerät des Kindes übernimmt es, sobald die App dort geöffnet wird oder speichert – ' +
             'solange steht in der Tabelle „Gerät noch nicht".', ok);
       el('resetfeld').innerHTML = '';
       laden();
     })
     .catch(function (e) {
       meld.innerHTML = '<div class="melden fehler">Fehlgeschlagen: ' + esc(e.message) +
         (e.code === 'permission-denied'
           ? '<br>Wahrscheinlich sind die Firestore-Regeln noch nicht aktualisiert.' : '') + '</div>';
     });
  }

  function importiereKinder() {
    var erg = el('ergebnis'), txt = el('json').value.trim(), liste;
    try {
      liste = JSON.parse(txt);
      if (!Array.isArray(liste)) throw new Error('Es wird eine Liste erwartet.');
    } catch (e) {
      erg.innerHTML = '<div class="melden fehler">Die Datei konnte nicht gelesen werden: ' + esc(e.message) + '</div>';
      return;
    }

    var gut = [], schlecht = [];
    liste.forEach(function (k, i) {
      var code = String(k && k.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      var name = String(k && k.vorname || '').trim();
      if (!/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(code) || !name) schlecht.push(i + 1);
      else gut.push({ id: code.toLowerCase(), vorname: name });
    });

    if (schlecht.length) {
      erg.innerHTML = '<div class="melden fehler">Fehlerhafte Einträge an Position ' + schlecht.join(', ') +
        '. Es wurde nichts gespeichert.</div>';
      return;
    }

    erg.innerHTML = '<div class="melden">Wird gespeichert …</div>';
    var batch = db.batch();
    gut.forEach(function (k) {
      batch.set(db.collection('kinder').doc(k.id), { vorname: k.vorname, angelegt: Date.now() }, { merge: true });
    });
    batch.commit()
      .then(function () {
        return protokolliere({ aktion: 'kinder_freigeschaltet', codes: gut.map(function (k) { return k.id; }), anzahl: gut.length });
      })
      .then(function (ok) {
        meldeMitProtokoll(gut.length + ' Kinder freigeschaltet.' +
          (gut.length > 60 ? ' Im Protokoll stehen nur die ersten 60 Codes.' : ''), ok);
        laden();
      })
      .catch(function (e) { erg.innerHTML = '<div class="melden fehler">Speichern fehlgeschlagen: ' + esc(e.message) + '</div>'; });
  }
})();
