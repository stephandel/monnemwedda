/* app.js – Monnemwedda 0.9.0
   Reiter: Wetter (Startseite mit 10 Modulen), Graphs (meteogramm.js), Karten und Rad/Sat (wpkarte.js), Mehr; dazu das Wetterfoto (Kamera-Studio aus lib/kamera-studio/).
   Die Bausteine werden nur über bausteine-einbau.js angesprochen (Bausteine.graphs, .startMeteogramm, .karte, .abbauen).
   Daten: Open-Meteo (best_match), Luft von Open-Meteo Air Quality, Warnungen vom DWD über Bright Sky (nur Deutschland), Mond im Gerät berechnet (mond.js).
   Gemerkt wird nur im Browser (localStorage, Präfix monnemwedda-). */
(function () {
  'use strict';

  var VERSION = '0.9.0';
  var APP_NAME = 'Monnemwedda';
  var METEO = 'https://api.open-meteo.com/v1/forecast';
  var LUFT = 'https://air-quality-api.open-meteo.com/v1/air-quality';
  var WARNUNGEN = 'https://api.brightsky.dev/alerts';
  var GEO = 'https://geocoding-api.open-meteo.com/v1/search';
  var RAINVIEWER = 'https://api.rainviewer.com/public/weather-maps.json';
  // Tagestext „Heute in Monnem“: schreibt Claude jeden Morgen aus den Wetterdaten (tools/tagestext.js, läuft bei GitHub), liegt als Datei neben der App
  var TAGESTEXT = 'tagestext.json', TAGESTEXT_ORT = 'mannheim';
  var TOPO = 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
  // Webcam „Mannheim-Oststadt“: nur mit schriftlicher Erlaubnis des Betreibers (DESIGN.md Regel 28).
  // Stand 06.12.2026: Erlaubnis liegt nicht vor, deshalb aus. Zum Einschalten erlaubt: true setzen und die Bildadresse eintragen.
  var WEBCAM = { erlaubt: false, name: 'Mannheim-Oststadt', bild: '', seite: 'https://www.klymiuk.info/wetter/webcam.html', nurOrt: 'mannheim' };

  var STANDARDORTE = [
    { id: 'mannheim', name: 'Mannheim', lat: 49.4875, lon: 8.466 },
    { id: 'mengerschied', name: 'Mengerschied', lat: 49.91667, lon: 7.5 },
    { id: 'corralejo', name: 'Corralejo', lat: 28.73079, lon: -13.86749 },
    { id: 'el-cotillo', name: 'El Cotillo', lat: 28.68264, lon: -14.00637 },
    { id: 'costa-calma', name: 'Costa Calma', lat: 28.16155, lon: -14.22691 },
    { id: 'morro-jable', name: 'Morro Jable', lat: 28.0498, lon: -14.3488 }
  ];
  var WIND_EINHEITEN = [
    { id: 'kmh', name: 'km/h', faktor: 1 }, { id: 'ms', name: 'm/s', faktor: 1 / 3.6 },
    { id: 'mph', name: 'mph', faktor: 0.621371 }, { id: 'kn', name: 'kn', faktor: 0.539957 }
  ];
  var TABS = [
    { id: 'wetter', name: 'Wetter', ikon: 'cloudsun' },
    { id: 'graphs', name: 'Graphs', ikon: 'chart' },
    { id: 'karten', name: 'Karten', ikon: 'map' },
    { id: 'radsat', name: 'Rad/Sat', ikon: 'radar' },
    { id: 'mehr', name: 'Mehr', ikon: 'more' }
  ];
  // Farbwelten (DESIGN.md „Farbe in der App umschaltbar“); die Werte stehen in app.css, hier nur Kennung und Name
  var FARBEN = [['standard', 'Standard'], ['wetterpro-glas', 'WetterPro Glas'], ['apple-grun', 'Apple Grün'], ['abendrot', 'Abendrot'], ['bernstein', 'Bernstein'], ['petrol', 'Petrol']];
  var HIMMEL = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
  var RICHTUNG_KURZ = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  var WOCHENTAG = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
  var STUFEN = { minor: [1, 'Wetterwarnung'], moderate: [2, 'Markantes Wetter'], severe: [3, 'Unwetter'], extreme: [4, 'Extremes Unwetter'] };

  // ---------- Helfer ----------
  var $ = function (s, w) { return (w || document).querySelector(s); };
  var $$ = function (s, w) { return Array.prototype.slice.call((w || document).querySelectorAll(s)); };
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var speicher = {
    lesen: function (k, std) { try { var v = localStorage.getItem('monnemwedda-' + k); return v == null ? std : JSON.parse(v); } catch (e) { return std; } },
    schreiben: function (k, v) { try { localStorage.setItem('monnemwedda-' + k, JSON.stringify(v)); } catch (e) { } }
  };
  function zahl(v, nk) { return v == null || isNaN(v) ? '–' : Number(v).toFixed(nk || 0).replace('.', ',').replace('-', '−'); }
  function grad(v) { return v == null || isNaN(v) ? '–' : zahl(Math.round(v)) + '°'; }
  function gradC(v) { return v == null || isNaN(v) ? '–' : zahl(Math.round(v)) + '°C'; }
  function datumTeile(s) { var m = /(\d+)-(\d+)-(\d+)/.exec(s); return { j: +m[1], m: +m[2], t: +m[3] }; }
  function wochentag(s) { var d = datumTeile(s); return WOCHENTAG[new Date(d.j, d.m - 1, d.t).getDay()]; }
  function uhrzeit(s) { return esc(String(s == null ? '' : s).slice(11, 16)); }
  function himmelsrichtung(g) { return HIMMEL[Math.round(((g % 360) + 360) % 360 / 45) % 8]; }
  // Ortszeiten von Open-Meteo sind Texte ohne Zone; zum Rechnen als Millisekunden einer gedachten gemeinsamen Uhr
  function ms(s) { return Date.parse(s.length === 16 ? s + ':00Z' : s + 'Z'); }
  function uhrAus(t) { var d = new Date(t); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }

  // ---------- Zustand ----------
  var orte = speicher.lesen('orte', STANDARDORTE.slice());
  var favoriten = speicher.lesen('favoriten', []);
  var ort = speicher.lesen('ort', null) || orte[0];
  var windId = speicher.lesen('wind', 'kmh');
  var ansicht = speicher.lesen('aktuell-ansicht', 0);   // rechte Hälfte der Aktuell-Kachel: 0 Lage, 1 Werte, 2 Radar
  var daten = null;           // { ort, roh, luft, warnungen, geholt }
  var status = 'laden';       // laden | ok | fehler
  var offline = !navigator.onLine;
  var tab = 'wetter';
  var kleinerTab = 'wetter';  // letzter Reiter ohne Vollbild-Blatt (Rückweg bei „immer im Vollbild“)
  var suchTreffer = [], suchText = '';
  var radarBild = null;       // {host, pfad, zeit}
  var tagestext = speicher.lesen('tagestext', null);   // { datum, ort, text, erstellt }: letzter geholter Tagestext, gezeigt wird nur der von heute
  var startMg = null;         // { knoten, schluessel, gebaut }: das Meteogramm der Startseite überlebt das Neuzeichnen
  var graphsSchluessel = '';
  var TEST_LAGE = (/[?&]lage=([a-z]+)/.exec(location.search) || [])[1] || '';   // nur zum Prüfen: Himmel fest wählen (?lage=klar)

  function windEinheit() { return WIND_EINHEITEN.filter(function (e) { return e.id === windId; })[0] || WIND_EINHEITEN[0]; }
  function wind(v) { return zahl(v * windEinheit().faktor); }
  function istFavorit(o) { return favoriten.indexOf(o.id) >= 0; }
  function sortierteOrte() {
    return orte.map(function (o, i) { return { o: o, i: i }; }).sort(function (a, b) {
      var fa = istFavorit(a.o) ? 0 : 1, fb = istFavorit(b.o) ? 0 : 1; return fa - fb || a.i - b.i;
    }).map(function (x) { return x.o; });
  }
  function ortSchluessel() { return ort.id + '|' + ort.lat + '|' + ort.lon; }
  function inDeutschland(o) { return o.lat > 47.2 && o.lat < 55.1 && o.lon > 5.8 && o.lon < 15.1; }

  // ---------- Wettercodes ----------
  function codeInfo(code, tag) {
    var nacht = !tag;
    if (code === 0) return nacht ? ['mond', 'Klar'] : ['sonne', 'Sonnig'];
    if (code === 1) return nacht ? ['mondwolke', 'Überwiegend klar'] : ['sonnewolke', 'Leicht bewölkt'];
    if (code === 2) return nacht ? ['mondwolke', 'Wolkig'] : ['wolke', 'Wolkig'];
    if (code === 3) return ['bedeckt', 'Bedeckt'];
    if (code === 45 || code === 48) return ['nebel', 'Nebel'];
    if (code >= 51 && code <= 57) return ['niesel', 'Nieselregen'];
    if (code === 61 || code === 63 || code === 65) return ['regen', code === 61 ? 'Leichter Regen' : code === 63 ? 'Regen' : 'Starker Regen'];
    if (code === 66 || code === 67) return ['schneeregen', 'Gefrierender Regen'];
    if (code === 71 || code === 73 || code === 75 || code === 77) return ['schnee', code === 71 ? 'Leichter Schneefall' : code === 77 ? 'Schneegriesel' : 'Schneefall'];
    if (code >= 80 && code <= 82) return [nacht ? 'mondschauer' : 'schauer', code === 80 ? 'Leichte Schauer' : code === 81 ? 'Schauer' : 'Starke Schauer'];
    if (code === 85 || code === 86) return ['schnee', 'Schneeschauer'];
    if (code === 95) return ['gewitter', 'Gewitter'];
    if (code === 96 || code === 99) return ['hagel', 'Gewitter mit Hagel'];
    return ['wolke', 'Wolkig'];
  }
  function symbol(art) { return '<span class="wsym">' + WetterSymbol(art) + '</span>'; }

  // Symbol nach tatsächlichem Wetter (Regel aus der WeddaApp): weather_code setzt Regen auch bei 0,0 mm und zählt Sonne durch Schleierwolken als „bedeckt“.
  // Deshalb nur aufhellen, nie verdüstern: Regen nur mit Menge; tags nach Sonnenscheindauer, reine Sonne nur bei wenig Wolken; nachts Modellcode.
  function wetterCode(code, tag, regen, sonne, wolken) {
    if (code >= 51 && regen < 0.1) code = 3;
    if (code > 3 || !tag || !(sonne >= 900)) return code;
    return Math.min(code, sonne >= 2700 && wolken < 30 ? 0 : 1);
  }
  function stundenCode(m, i, code, regen) {
    var h = m.h;
    if (i < 0 || i >= h.time.length) return wetterCode(code, false, regen);
    return wetterCode(code, h.is_day[i], regen, h.sunshine_duration && h.sunshine_duration[i], h.cloud_cover && h.cloud_cover[i]);
  }
  function tagesCode(d, i) {
    var code = d.weather_code[i];
    if (code >= 51 && d.precipitation_sum[i] >= 0.5) return code;
    if (code >= 51) code = 3;
    if (!d.daylight_duration || !d.sunshine_duration || d.sunshine_duration[i] == null || !d.daylight_duration[i]) return d.weather_code[i];
    var a = d.sunshine_duration[i] / d.daylight_duration[i], wolken = d.cloud_cover_mean ? d.cloud_cover_mean[i] : 100;
    return Math.min(code, a >= 0.75 && wolken < 30 ? 0 : a >= 0.3 ? 1 : a >= 0.1 ? 2 : 3);
  }
  function aktuellCode(m) { return stundenCode(m, m.idx, m.c.weather_code, m.c.precipitation); }

  // ---------- Daten holen ----------
  function url(o) {
    return METEO + '?latitude=' + o.lat + '&longitude=' + o.lon +
      '&current=temperature_2m,apparent_temperature,dew_point_2m,relative_humidity_2m,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl' +
      '&hourly=temperature_2m,weather_code,is_day,precipitation,precipitation_probability,sunshine_duration,cloud_cover' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunshine_duration,daylight_duration,cloud_cover_mean,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant,sunrise,sunset,uv_index_max' +
      '&forecast_days=8&timezone=auto&wind_speed_unit=kmh&models=best_match';
  }
  function json(adresse) { return fetch(adresse).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function still(p) { return p.catch(function () { return null; }); }   // Luft und Warnungen dürfen fehlen, das Wetter bleibt
  // Der Tagestext darf fehlen oder kaputt sein: dann bleibt die Kachel weg, das Wetter bleibt
  function tagestextLaden() {
    if (ort.id !== TAGESTEXT_ORT) return;
    fetch(TAGESTEXT, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
      if (!j || typeof j.text !== 'string' || typeof j.datum !== 'string') return;
      var neu = { datum: j.datum, ort: String(j.ort || ''), text: j.text.slice(0, 600), erstellt: String(j.erstellt || '') };
      if (tagestext && tagestext.datum === neu.datum && tagestext.text === neu.text) return;
      tagestext = neu; speicher.schreiben('tagestext', neu);
      if (tab === 'wetter' && status === 'ok') zeichnen();
    }).catch(function () { });
  }
  function laden(erneut) {
    status = daten && !erneut ? 'ok' : (daten ? 'ok' : 'laden');
    if (!daten) zeichnen();
    tagestextLaden();
    var fuer = ort, gemerkt = speicher.lesen('daten-' + ort.id, null);
    var luft = still(json(LUFT + '?latitude=' + ort.lat + '&longitude=' + ort.lon + '&current=european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto'));
    var warn = inDeutschland(ort) ? still(json(WARNUNGEN + '?lat=' + ort.lat + '&lon=' + ort.lon)) : Promise.resolve(null);
    return Promise.all([json(url(ort)), luft, warn]).then(function (r) {
      if (fuer !== ort) return;
      daten = { ort: ort.id, roh: r[0], luft: r[1] && r[1].current, warnungen: r[2] && r[2].alerts || [], geholt: Date.now() };
      speicher.schreiben('daten-' + ort.id, daten);
      status = 'ok'; offline = false; zeichnen(); hinweis('');
      if (ks) ks.setze({ wetter: studioWetter() });
    }).catch(function () {
      if (fuer !== ort) return;
      if (gemerkt && gemerkt.roh) { daten = gemerkt; status = 'ok'; offline = true; hinweis('Offline · Stand ' + stand(gemerkt.geholt)); }
      else { daten = null; status = 'fehler'; }
      zeichnen();
    });
  }
  function stand(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  var hinweisUhr = null;
  function hinweis(text) {
    var m = $('#meldung'); if (!m) return;
    m.textContent = text; m.hidden = !text;
    clearTimeout(hinweisUhr);
    if (text) hinweisUhr = setTimeout(function () { m.hidden = true; }, 4000);   // der Offline-Stand bleibt danach in der Kopfzeile stehen
  }
  function aufbereiten() {
    if (!daten || daten.ort !== ort.id || !daten.roh || !daten.roh.current) return null;
    var j = daten.roh, c = j.current, h = j.hourly, d = j.daily;
    var jetzt = c.time, idx = h.time.indexOf(jetzt.slice(0, 13) + ':00'); if (idx < 0) idx = 0;
    return { j: j, c: c, h: h, d: d, jetzt: jetzt, idx: idx, offset: j.utc_offset_seconds || 0 };
  }

  // ---------- Himmel nach Wetterlage (DESIGN.md Regel 13 und „Bewegung und Ruhe“) ----------
  function wetterlage(m) {
    if (TEST_LAGE) return TEST_LAGE;
    if (!m) return 'klar';
    var t = ms(m.jetzt), auf = ms(m.d.sunrise[0]), unter = ms(m.d.sunset[0]), daemmer = 45 * 60e3;
    var code = aktuellCode(m);
    if (code >= 95) return 'gewitter';
    if (Math.abs(t - auf) <= daemmer || Math.abs(t - unter) <= daemmer) return 'daemmerung';
    if (t < auf || t > unter) return 'nacht';
    if (code === 45 || code === 48) return 'nebel';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'schnee';
    if (code >= 51) return 'regen';
    if (code === 3) return 'bewoelkt';
    return 'klar';
  }
  function wolke(x, y, w, a, t, band) { return '<i class="fx-wolke' + (band ? ' fx-band' : '') + '" style="--x:' + x + '%;--y:' + y + '%;--w:' + w + '%;--a:' + a + ';--t:' + t + 's"></i>'; }
  function himmelSetzen(m) {
    var lage = wetterlage(m), wurzel = document.documentElement, el = $('#himmel');
    if (wurzel.dataset.himmel === lage) return;
    var code = m ? aktuellCode(m) : 0, nass = code >= 51 && code < 95;
    var fx = '';
    if (lage === 'nebel') fx = wolke(-5, 30, 80, 0.3, 160, true) + wolke(30, 52, 90, 0.26, 200, true) + wolke(5, 70, 70, 0.22, 120, true);
    else if (lage === 'klar' || lage === 'daemmerung') fx = wolke(6, 16, 40, 0.28, 95) + wolke(62, 30, 30, 0.22, 120);
    else if (lage === 'nacht') fx = '<i class="fx-sterne"></i>' + (code >= 2 ? wolke(10, 20, 45, 0.12, 110) : '');
    else fx = wolke(0, 10, 55, 0.3, 90) + wolke(45, 24, 50, 0.26, 130) + wolke(20, 44, 60, 0.2, 170);
    if (lage === 'regen' || (nass && lage !== 'schnee') || lage === 'gewitter') fx += '<i class="fx-regen"></i>';
    if (lage === 'schnee') fx += '<i class="fx-schnee"></i>';
    if (lage === 'gewitter') fx += '<i class="fx-blitz"></i>';
    $('#himmelEffekte').innerHTML = fx;
    el.dataset.licht = lage === 'klar' ? 'sonne' : lage === 'nacht' && code < 3 ? 'mond' : '';
    wurzel.dataset.himmel = lage;
    tonSetzen();
    himmelLaufen();
  }
  // Effekte laufen höchstens 20 Sekunden, stehen still, wenn die App nicht sichtbar ist, und starten beim Antippen des Hintergrunds neu
  var himmelUhr = null;
  function himmelLaufen() {
    var el = $('#himmel'); clearTimeout(himmelUhr);
    if (document.visibilityState !== 'visible') { el.classList.add('still'); return; }
    el.classList.remove('still');
    himmelUhr = setTimeout(function () { el.classList.add('still'); }, 20000);
  }
  // Dunkler Himmel (alles außer „klar“): Schrift und Glas nehmen die Dunkel-Werte, auch wenn das Gerät hell eingestellt ist.
  // Die Werte werden nicht abgeschrieben, sondern aus den Dunkel-Blöcken von tokens.css und app.css gelesen (eine Quelle).
  function tonSetzen() {
    var wurzel = document.documentElement, dunkel = wurzel.dataset.himmel && wurzel.dataset.himmel !== 'klar';
    var alt = $('#ton-dunkel'); if (alt) alt.remove();
    if (!dunkel) { delete wurzel.dataset.ton; return; }
    var werte = {};
    $$('link[rel="stylesheet"]').forEach(function (l) {
      if (!/(tokens|app)\.css/.test(l.getAttribute('href') || '')) return;
      var regeln; try { regeln = l.sheet.cssRules; } catch (e) { return; }
      Array.prototype.forEach.call(regeln, function (r) {
        if (!r.media || !/prefers-color-scheme:\s*dark/.test(r.media.mediaText)) return;
        Array.prototype.forEach.call(r.cssRules, function (s) {
          if (!s.style || !s.selectorText || !wurzel.matches(s.selectorText)) return;
          for (var i = 0; i < s.style.length; i++) { var n = s.style[i]; if (n.indexOf('--') === 0 && n !== '--label-2') werte[n] = s.style.getPropertyValue(n); }
        });
      });
    });
    // --label-2 bleibt aus app.css (aus der Textfarbe gemischt), sonst wäre der Nebentext über hellen Himmelsstellen zu schwach
    wurzel.dataset.ton = 'dunkel';
    var st = document.createElement('style'); st.id = 'ton-dunkel';
    st.textContent = ':root[data-ton="dunkel"] { ' + Object.keys(werte).map(function (n) { return n + ':' + werte[n]; }).join('; ') + ' }';
    document.head.appendChild(st);
  }

  // ---------- Bauteile der Startseite ----------
  function windrose(g, beschriftung) {
    var pf = (g + 180) % 360;   // Pfeil zeigt, wohin der Wind weht
    return '<svg class="windrose" viewBox="0 0 32 32" role="img" aria-label="' + esc(beschriftung || 'Wind aus ' + himmelsrichtung(g)) + '"><circle cx="16" cy="16" r="14"/>' +
      '<g transform="rotate(' + Math.round(pf) + ' 16 16)"><path d="M16 6 L21 22 L16 19 L11 22 Z"/></g></svg>';
  }
  function skelettWetter() {
    return '<div class="raster" aria-busy="true" aria-label="Wetter wird geladen">' + [6, 4, 12, 4, 4].map(function (n) {
      return '<div class="kachel glas"><div class="skel" style="height:calc(var(--s8) * ' + n + ')"></div></div>';
    }).join('') + '</div>';
  }
  function zustandHtml(ik, titel, text, knopf) {
    return '<div class="kachel glas zustand">' + Ikon(ik) + '<p><b>' + esc(titel) + '</b><br>' + esc(text) + '</p>' + (knopf || '') + '</div>';
  }
  var QUELLEN = {
    wetter: 'Wetterdaten: Open-Meteo.com (CC BY 4.0)', karte: 'Karte: © OpenStreetMap-Mitwirkende, OpenTopoMap (CC BY-SA)', radar: 'Radar: RainViewer',
    sat: 'Satellit: EUMETSAT', warn: 'Warnungen: Deutscher Wetterdienst über Bright Sky', luft: 'Luft: Open-Meteo Air Quality (CAMS)'
  };
  function quellenZeile(welche) { return '<p class="quellen-zeile glas">' + welche.map(function (k) { return esc(QUELLEN[k]); }).join(' · ') + '</p>'; }

  function warnZeit(von, bis) {
    function teil(iso) {
      var d = new Date(iso), heute = new Date(), morgen = new Date(Date.now() + 864e5);
      var tag = d.toDateString() === heute.toDateString() ? 'heute' : d.toDateString() === morgen.toDateString() ? 'morgen' : WOCHENTAG[d.getDay()];
      return [tag, d.getHours() + (d.getMinutes() ? ':' + pad(d.getMinutes()) : '')];
    }
    var a = teil(von), b = bis ? teil(bis) : null;
    if (!b) return a[0] + ' ab ' + a[1] + ' Uhr';
    return a[0] + ' ' + a[1] + ' bis ' + (b[0] === a[0] ? '' : b[0] + ' ') + b[1] + ' Uhr';
  }
  function warnModul() {
    var liste = (daten.warnungen || []).filter(function (w) { return !w.expires || Date.parse(w.expires) > Date.now(); });
    if (!liste.length) return '';
    liste.sort(function (a, b) { return (STUFEN[b.severity] || [0])[0] - (STUFEN[a.severity] || [0])[0]; });
    var w = liste[0], st = STUFEN[w.severity] || STUFEN.minor;
    // Der DWD schreibt „Amtliche WARNUNG vor FROST“: durchgehend groß Geschriebenes wird zu normaler Schreibweise
    var titel = (w.headline_de || w.event_de || 'Amtliche Warnung').replace(/[A-ZÄÖÜ]{3,}/g, function (x) { return x.charAt(0) + x.slice(1).toLowerCase(); });
    return '<article class="kachel glas warnung" data-stufe="' + st[0] + '" role="note" aria-label="Amtliche Wetterwarnung">' +
      '<div class="warn-zeile">' + Ikon('storm') + '<b>' + esc(titel.replace(/^Amtliche /, '')) + '</b><span class="warn-stufe">Stufe ' + st[0] + ' von 4 · ' + st[1] + '</span></div>' +
      '<div class="warn-zeit">' + esc(ort.name) + ' · ' + esc(warnZeit(w.onset || w.effective, w.expires)) + (liste.length > 1 ? ' · und ' + (liste.length - 1) + ' weitere' : '') + '</div></article>';
  }
  function webcamModul() {
    if (!WEBCAM.erlaubt || ort.id !== WEBCAM.nurOrt) return '';
    var jetzt = new Date(), minute = Math.floor(Date.now() / 60000);   // höchstens einmal pro Minute neu laden
    return '<article class="kachel glas voll webcam" aria-label="Webcam ' + esc(WEBCAM.name) + '">' +
      (WEBCAM.bild && !offline ? '<img id="webcamBild" alt="Blick der Webcam ' + esc(WEBCAM.name) + '" src="' + esc(WEBCAM.bild) + '?t=' + minute + '">' : '<p class="wc-leer">Webcam gerade nicht erreichbar</p>') +
      '<div class="wc-kopf"><span>' + Ikon('camera') + esc(WEBCAM.name) + '</span><span>' + pad(jetzt.getHours()) + ':' + pad(jetzt.getMinutes()) + ' Uhr</span></div>' +
      '<div class="wc-fuss"><a href="' + esc(WEBCAM.seite) + '" target="_blank" rel="noopener">Webcam: klymiuk.info</a></div></article>';
  }
  var ANSICHTEN = ['Wetterlage', 'Werte', 'Radar'];
  function aktuellModul(m) {
    var c = m.c, info = codeInfo(aktuellCode(m), c.is_day), w = windEinheit(), rechts;
    var punkte = '<div class="akt-punkte" aria-hidden="true">' + ANSICHTEN.map(function (_, i) { return '<i' + (i === ansicht ? ' class="an"' : '') + '></i>'; }).join('') + '</div>';
    var zeile = function (n, v) { return '<div class="akt-row"><span>' + n + '</span><span>' + v + '</span></div>'; };
    if (ansicht === 2) {
      rechts = '<div class="akt-r radar"><div class="radar-karte" id="radarKachel"><span class="radar-leer">Radar wird geladen …</span></div>' + punkte + '</div>';
    } else if (ansicht === 1) {
      rechts = '<div class="akt-r">' + zeile('Gefühlt', esc(gradC(c.apparent_temperature))) + zeile('Taupunkt', esc(gradC(c.dew_point_2m))) +
        zeile('Feuchte', zahl(c.relative_humidity_2m) + ' %') + zeile('Regen', zahl(c.precipitation, 1) + ' mm') +
        zeile('Wind', wind(c.wind_speed_10m) + ' ' + esc(w.name)) + zeile('Böen', wind(c.wind_gusts_10m) + ' ' + esc(w.name)) + punkte + '</div>';
    } else {
      rechts = '<div class="akt-r"><div class="akt-lage">' + esc(info[1]) + '</div>' + zeile('Gefühlt', esc(gradC(c.apparent_temperature))) + zeile('Taupunkt', esc(gradC(c.dew_point_2m))) +
        '<div class="akt-wind"><div class="windwert">' + windrose(c.wind_direction_10m) + '<div><b>' + wind(c.wind_speed_10m) + '</b>' + esc(w.name) + '</div></div>' +
        '<div class="akt-boe">Böen<br>' + wind(c.wind_gusts_10m) + ' ' + esc(w.name) + '</div></div>' + punkte + '</div>';
    }
    return '<article class="kachel glas voll aktuell" aria-label="Aktuell">' +
      '<button type="button" class="akt-l tippbar" id="aktWechsel" aria-label="Aktuell: ' + esc(info[1]) + ', ' + esc(gradC(c.temperature_2m)) + '. Ansicht wechseln, jetzt ' + ANSICHTEN[ansicht] + '">' +
      '<span class="akt-lab"><b>Aktuell</b>' + uhrzeit(m.jetzt) + '</span>' + symbol(info[0]) +
      '<span class="akt-unten"><span class="akt-temp">' + esc(gradC(c.temperature_2m)) + '</span><span class="akt-rg">' + Ikon('tropfen', 'mini') + zahl(c.precipitation, 1) + ' mm/h</span></span></button>' + rechts +
      (offline ? '<p class="klein akt-stand">Offline · Stand ' + stand(daten.geholt) + '</p>' : '') + '</article>';
  }
  // Vier feste Spalten 08, 14, 20 und 02 Uhr (jede steht für die sechs Stunden danach), beginnend mit der laufenden
  function stundenModul(m) {
    var h = m.h, n = h.time.length, std = +m.jetzt.slice(11, 13);
    var beginn = m.idx - ((std - 2 + 24) % 6), achse = '', spalten = '';
    for (var s = 0; s < 4; s++) {
      var a = beginn + s * 6, von = Math.max(a, m.idx, 0), bis = Math.min(a + 6, n); if (von >= bis) break;
      var mitte = Math.min(bis - 1, Math.floor((von + bis) / 2)), regen = 0;
      for (var i = von; i < bis; i++) regen += h.precipitation[i] || 0;
      var info = codeInfo(stundenCode(m, mitte, h.weather_code[mitte], regen), h.is_day[mitte]);
      var uhr = pad(((std - ((std - 2 + 24) % 6) + s * 6) % 24 + 24) % 24), bisUhr = pad((+uhr + 6) % 24);
      achse += '<span style="left:' + s * 25 + '%">' + uhr + '</span>';
      spalten += '<div class="stunde" role="listitem" aria-label="' + uhr + ' bis ' + bisUhr + ' Uhr: ' + esc(info[1]) + ', ' + gradC(h.temperature_2m[von]) + ', ' + zahl(regen, 1) + ' Millimeter Regen">' +
        '<span class="uhr-gross" aria-hidden="true">' + uhr + ' Uhr</span>' + symbol(info[0]) + '<span class="mm">' + Ikon('tropfen', 'mini') + zahl(regen, 1) + ' mm</span><b>' + esc(gradC(h.temperature_2m[von])) + '</b></div>';
    }
    return '<article class="kachel glas voll stunden" role="list" aria-label="Nächste Stunden"><div class="std-achse" aria-hidden="true">' + achse + '</div>' + spalten + '</article>';
  }
  function tageModul(m) {
    var d = m.d, wEin = windEinheit().name, zeilen = '';
    for (var i = 0; i < d.time.length; i++) {
      var info = codeInfo(tagesCode(d, i), 1), dt = datumTeile(d.time[i]), name = i === 0 ? 'Heute' : wochentag(d.time[i]);
      var sonne = d.sunshine_duration && d.sunshine_duration[i] != null ? zahl(d.sunshine_duration[i] / 3600, 1) : '–';
      var pp = d.precipitation_probability_max && d.precipitation_probability_max[i] != null ? zahl(d.precipitation_probability_max[i]) : '–';
      var ri = d.wind_direction_10m_dominant ? d.wind_direction_10m_dominant[i] : null;
      zeilen += '<div class="tag" role="listitem" aria-label="' + name + ' ' + dt.t + '.' + dt.m + '.: ' + esc(info[1]) + ', ' + gradC(d.temperature_2m_min[i]) + ' bis ' + gradC(d.temperature_2m_max[i]) + ', ' + sonne + ' Stunden Sonne, Regenrisiko ' + pp + ' Prozent, ' + zahl(d.precipitation_sum[i], 1) + ' Millimeter, Wind ' + wind(d.wind_speed_10m_max[i]) + ' ' + wEin + (ri != null ? ' aus ' + himmelsrichtung(ri) : '') + '">' +
        '<div class="tag-d">' + name + '<span>' + pad(dt.t) + '.' + pad(dt.m) + '.</span></div>' + symbol(info[0]) +
        '<div class="tag-tt">' + esc(gradC(d.temperature_2m_min[i])) + '<b>' + esc(gradC(d.temperature_2m_max[i])) + '</b></div>' +
        '<div class="tag-zus"><div>' + Ikon('sun', 'mini') + '<b>' + sonne + ' h</b></div><div>' + Ikon('tropfen', 'mini') + pp + ' %</div><div>' + Ikon('tropfen', 'mini') + zahl(d.precipitation_sum[i], 1) + ' mm</div></div>' +
        '<div class="windwert">' + (ri != null ? windrose(ri) : '') + '<div><b>' + wind(d.wind_speed_10m_max[i]) + '</b>' + esc(wEin) + '</div></div></div>';
    }
    return '<article class="kachel glas voll k-gross tage" role="list" aria-label="Vorhersage für 8 Tage">' + zeilen + '</article>';
  }
  function kopf(ik, titel) { return '<h2 class="kachel-kopf">' + Ikon(ik) + esc(titel) + '</h2>'; }
  function luftModul() {
    var l = daten.luft; if (!l || l.european_aqi == null) return '';
    var aqi = l.european_aqi, wort = aqi <= 40 ? ['gut', 'Luft gut', 'Gute Luft zum Lüften'] : aqi <= 60 ? ['maessig', 'Luft mäßig', 'Lüften geht, Sport draußen lieber kurz'] : ['schlecht', 'Luft schlecht', 'Fenster lieber zu lassen'];
    var u = 2 * Math.PI * 20, teil = Math.min(1, aqi / 100) * u;
    return '<article class="kachel glas" aria-label="Luftqualität">' + kopf('wind', 'Luftqualität') +
      '<div class="el"><svg class="ring" data-wort="' + wort[0] + '" viewBox="0 0 48 48" role="img" aria-label="Luftindex ' + zahl(aqi) + ' von 100"><circle class="spur" cx="24" cy="24" r="20"/>' +
      '<circle class="wert" cx="24" cy="24" r="20" stroke-linecap="round" stroke-dasharray="' + teil.toFixed(1) + ' ' + u.toFixed(1) + '" transform="rotate(-90 24 24)"/><text x="24" y="24">' + zahl(aqi) + '</text></svg>' +
      '<div class="el-text"><b>' + wort[1] + '</b><small>' + wort[2] + '</small></div></div>' +
      '<div><div class="zeile-w"><span>Feinstaub (PM2,5)</span><b>' + zahl(l.pm2_5) + ' µg/m³</b></div><div class="zeile-w"><span>Ozon</span><b>' + zahl(l.ozone) + ' µg/m³</b></div></div></article>';
  }
  function sonneModul(m) {
    var d = m.d, min = Math.round((d.daylight_duration ? d.daylight_duration[0] : ms(d.sunset[0]) / 1000 - ms(d.sunrise[0]) / 1000) / 60);
    return '<article class="kachel glas" aria-label="Sonne">' + kopf('sun', 'Sonne') +
      '<div class="sonnen-zeilen"><div>' + Ikon('sunrise') + '<span>Aufgang</span><b>' + uhrzeit(d.sunrise[0]) + '</b></div><div>' + Ikon('sunset') + '<span>Untergang</span><b>' + uhrzeit(d.sunset[0]) + '</b></div></div>' +
      '<div><div class="zeile-w"><span>Tageslänge</span><b>' + Math.floor(min / 60) + ' h ' + (min % 60) + ' min</b></div>' +
      '<div class="zeile-w"><span>Sonne heute</span><b>' + (d.sunshine_duration && d.sunshine_duration[0] != null ? zahl(d.sunshine_duration[0] / 3600, 1) + ' h' : '–') + '</b></div></div></article>';
  }
  function mondScheibe(p) {
    var w = p.zunehmend ? p.winkel : 360 - p.winkel, rx = (20 * Math.abs(Math.cos(w * Math.PI / 180))).toFixed(1);
    return '<svg class="mondscheibe" viewBox="0 0 48 48" aria-hidden="true"><circle class="dunkel" cx="24" cy="24" r="20"/>' +
      '<path class="hell"' + (p.zunehmend ? '' : ' transform="translate(48 0) scale(-1 1)"') + ' d="M24 4 A20 20 0 0 1 24 44 A' + rx + ' 20 0 0 ' + (w > 90 ? 1 : 0) + ' 24 4 Z"/></svg>';
  }
  function mondModul(m) {
    if (!window.Mond) return '';
    var echt = ms(m.jetzt) - m.offset * 1000, p = Mond.phase(echt), dt = datumTeile(m.jetzt), z = Mond.zeiten(dt.j, dt.m, dt.t, ort.lat, ort.lon, m.offset);
    var voll = p.tageBisVoll < p.tageBisNeu, n = Math.round(voll ? p.tageBisVoll : p.tageBisNeu);
    var bald = (voll ? 'Vollmond' : 'Neumond') + (n <= 0 ? ' heute' : n === 1 ? ' morgen' : ' in ' + n + ' Tagen');
    return '<article class="kachel glas" aria-label="Mond">' + kopf('moon', 'Mond') +
      '<div class="el">' + mondScheibe(p) + '<div class="el-text"><b>' + p.name + '</b><small>' + Math.round(p.anteil * 100) + ' % beleuchtet · ' + bald + '</small></div></div>' +
      '<div class="mond-zeile"><div>' + Ikon('sunrise') + '<span>Aufgang <b>' + (z.auf || '–') + '</b></span></div><div>' + Ikon('sunset') + '<span>Untergang <b>' + (z.unter || '–') + '</b></span></div></div></article>';
  }
  // „Was heute geht“: Regeln genau nach der Tabelle in DESIGN.md, nur die restlichen Stunden des Tages; höchstens 2 Tipps, Warnendes zuerst.
  // Frost schließt laut Tabelle die kommende Nacht ein (bis Sonnenaufgang), Sterne die Nachtstunden ab jetzt.
  function tipps(m) {
    var h = m.h, d = m.d, t = ms(m.jetzt), heute = m.jetzt.slice(0, 10), liste = [];
    var auf = ms(d.sunrise[0]), unter = ms(d.sunset[0]), aufMorgen = d.sunrise[1] ? ms(d.sunrise[1]) : auf + 864e5;
    var rest = [], nacht = [];
    var nachtVon = t < auf ? t : Math.max(t, unter), nachtBis = t < auf ? auf : aufMorgen;
    for (var i = m.idx; i < h.time.length; i++) {
      var zt = ms(h.time[i]);
      if (h.time[i].slice(0, 10) === heute) rest.push(i);
      if (zt + 36e5 > nachtVon && zt < nachtBis) nacht.push(i);
      if (zt > nachtBis) break;
    }
    var max = function (l, f) { return l.reduce(function (a, k) { return f[k] == null ? a : Math.max(a, f[k]); }, -Infinity); };
    var min = function (l, f) { return l.reduce(function (a, k) { return f[k] == null ? a : Math.min(a, f[k]); }, Infinity); };
    var risiko = h.precipitation_probability ? max(rest, h.precipitation_probability) : -Infinity;
    if (risiko >= 40) liste.push(['rain', 'Schirm mitnehmen: Regenrisiko ' + zahl(risiko) + ' %']);
    var tief = min(rest.concat(nacht), h.temperature_2m);
    if (tief <= 0) liste.push(['tropfen', 'Frost bis ' + grad(tief) + ': Scheiben kratzen, Pflanzen schützen']);
    var hoch = max(rest, h.temperature_2m);
    if (hoch >= 30) liste.push(['sun', 'Heiß bis ' + grad(hoch) + ': viel trinken, Mittagssonne meiden']);
    if (t < unter) liste.push(['sunset', 'Goldene Stunde ab ' + uhrAus(unter - 45 * 60e3) + ' Uhr: weiches Licht für Fotos']);
    if (nacht.length && h.cloud_cover) {
      var summe = 0; nacht.forEach(function (k) { summe += h.cloud_cover[k] || 0; });
      if (summe / nacht.length <= 20) liste.push(['moon', t < unter + 36e5 && t >= auf ? 'Heute Nacht klar: Sterne ab etwa ' + uhrAus(Math.round((unter + 36e5) / 18e5) * 18e5) + ' Uhr' : 'Die Nacht ist klar: gute Sicht auf die Sterne']);
    }
    return liste.slice(0, 2);
  }
  function tippsModul(m) {
    var l = tipps(m);
    return '<article class="kachel glas" aria-label="Was heute geht">' + kopf('check', 'Was heute geht') +
      (l.length ? '<ul class="tipps">' + l.map(function (x) { return '<li class="tipp">' + Ikon(x[0]) + '<span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ul>' : '<p class="tipp"><span></span><span>Heute nichts Besonderes</span></p>') + '</article>';
  }
  // Heutiges Datum in Mannheim (JJJJ-MM-TT) nach der Uhr des Geräts
  function heuteBerlin() {
    try { var t = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).forEach(function (x) { t[x.type] = x.value; }); return t.year + '-' + t.month + '-' + t.day; }
    catch (e) { return ''; }
  }
  // „Heute in Monnem“: nur für Mannheim und nur, wenn der Text vom heutigen Tag ist; sonst keine Kachel.
  // Das Datum muss zu den Wetterdaten UND zur Uhr des Geräts passen: Gemerktes Wetter von gestern (Start ohne Netz) darf keinen Text „heute …“ zeigen.
  function tagestextModul(m) {
    var t = tagestext;
    if (ort.id !== TAGESTEXT_ORT || !t || t.ort !== TAGESTEXT_ORT || typeof t.text !== 'string' || !t.text.trim() || t.datum !== m.jetzt.slice(0, 10) || t.datum !== heuteBerlin()) return '';
    var um = isNaN(Date.parse(t.erstellt)) ? '' : ' · ' + stand(Date.parse(t.erstellt)) + ' Uhr';
    return '<article class="kachel glas tagestext" aria-label="Heute in Monnem">' + kopf('cloudsun', 'Heute in Monnem') +
      '<p class="tt-text">' + esc(t.text.trim()) + '</p><p class="tt-fuss">Text: Claude (KI), aus den Wetterdaten' + um + '</p></article>';
  }
  function meteogrammModul() {
    return '<article class="kachel glas mg-kachel" aria-label="Meteogramm">' +
      '<button type="button" class="kachel-knopf tippbar" id="mgAuf" aria-label="Meteogramm der nächsten 48 Stunden, im Reiter Graphs öffnen"><span class="kachel-kopf">' + Ikon('chart') + 'Meteogramm</span>' + Ikon('chevron', 'chev') + '</button>' +
      '<div data-mg-platz></div></article>';
  }

  // ---------- Reiter: Wetter ----------
  function renderWetter() {
    var s = $('#tab-wetter'), m = status === 'ok' ? aufbereiten() : null;
    himmelSetzen(m);
    if (status === 'laden' && !m) { s.innerHTML = skelettWetter(); return; }
    if (!m) {
      s.innerHTML = zustandHtml('cloud', 'Das Wetter lässt sich gerade nicht laden.', 'Prüfe die Verbindung, dann versuchen wir es noch einmal.',
        '<button type="button" class="button" id="nochmal">Erneut versuchen</button>') + quellenZeile(['wetter']);
      return;
    }
    if (startMg && startMg.knoten.parentNode) startMg.knoten.remove();   // vor dem Neuzeichnen herausnehmen, sonst geht das Diagramm verloren
    s.innerHTML = '<div class="raster">' + [warnModul(), webcamModul(), aktuellModul(m), tagestextModul(m), stundenModul(m), tageModul(m), luftModul(), sonneModul(m), mondModul(m), meteogrammModul(), tippsModul(m)].join('') + '</div>' +
      quellenZeile(['wetter', 'warn', 'luft'].concat(ansicht === 2 ? ['radar', 'karte'] : []));
    startMeteogrammEinsetzen();
    if (ansicht === 2) radarKachelFuellen();
    var bild = $('#webcamBild'); if (bild) bild.addEventListener('error', function () { bild.outerHTML = '<p class="wc-leer">Webcam gerade nicht erreichbar</p>'; });
  }
  // Das Meteogramm der Startseite ist ein eigener Knoten, der beim Neuzeichnen umgehängt wird; gebaut wird erst, wenn die Startseite sichtbar ist
  function startMeteogrammEinsetzen() {
    var platz = $('[data-mg-platz]'); if (!platz) return;
    if (!startMg || startMg.schluessel !== ortSchluessel()) {
      var k = document.createElement('div'); k.id = 'start-meteogramm'; k.setAttribute('inert', ''); k.setAttribute('aria-hidden', 'true');
      startMg = { knoten: k, schluessel: ortSchluessel(), gebaut: false };
    }
    platz.replaceWith(startMg.knoten);
    if (!startMg.gebaut && tab === 'wetter' && window.Bausteine) {
      if (offline) { startMg.knoten.innerHTML = '<p class="hinweis">Offline: Das Diagramm braucht Verbindung.</p>'; return; }
      startMg.gebaut = true;
      try { Bausteine.startMeteogramm(ort); } catch (e) { startMg.knoten.innerHTML = '<p class="hinweis">Das Diagramm lässt sich gerade nicht zeichnen.</p>'; }
    }
  }

  // ---------- Radar in der Aktuell-Kachel (RainViewer über abgedunkelter OpenTopoMap, Zoom 6: RainViewer liefert nur bis 7) ----------
  function radarInfo() {
    if (radarBild && Date.now() - radarBild.geholt < 5 * 60e3) return Promise.resolve(radarBild);
    return json(RAINVIEWER).then(function (j) {
      var p = j.radar && j.radar.past && j.radar.past[j.radar.past.length - 1];
      if (!p) throw new Error('kein Bild');
      radarBild = { host: j.host, pfad: p.path, zeit: p.time, geholt: Date.now() };
      return radarBild;
    });
  }
  function radarKachelFuellen() {
    var el = $('#radarKachel'); if (!el) return;
    radarInfo().then(function (r) {
      el = $('#radarKachel'); if (!el) return;
      var Z = 6, n = Math.pow(2, Z), b = el.clientWidth || 180, h = el.clientHeight || 180;
      var rad = ort.lat * Math.PI / 180;
      var px = (ort.lon + 180) / 360 * n * 256, py = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n * 256;
      var links = px - b / 2, oben = py - h / 2, html = '';
      for (var ty = Math.floor(oben / 256); ty <= Math.floor((oben + h) / 256); ty++) {
        for (var tx = Math.floor(links / 256); tx <= Math.floor((links + b) / 256); tx++) {
          if (ty < 0 || ty >= n) continue;
          var x = ((tx % n) + n) % n, pos = 'left:' + (tx * 256 - links).toFixed(1) + 'px;top:' + (ty * 256 - oben).toFixed(1) + 'px';
          html += '<img class="topo" alt="" src="' + TOPO.replace('{s}', 'abc'[(x + ty) % 3]).replace('{z}', Z).replace('{x}', x).replace('{y}', ty) + '" style="' + pos + '">';
          html += '<img alt="" src="' + esc(r.host + r.pfad) + '/256/' + Z + '/' + x + '/' + ty + '/2/1_1.png" style="' + pos + '">';
        }
      }
      var d = new Date(r.zeit * 1000 + ((daten && daten.roh.utc_offset_seconds) || 0) * 1000);
      el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Regenradar um ' + ort.name + ', Aufnahme von ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ' Uhr');
      el.innerHTML = html + '<span class="radar-punkt"></span><span class="radar-zeit">' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + '</span><span class="radar-wort">Radar</span>';
    }).catch(function () {
      var e = $('#radarKachel'); if (e) e.innerHTML = '<span class="radar-leer">' + (offline ? 'Offline: Das Radar braucht Verbindung.' : 'Das Radar ist gerade nicht erreichbar.') + '</span>';
    });
  }

  // ---------- Reiter: Graphs, Karten, Rad/Sat (nur über bausteine-einbau.js) ----------
  function ortZeile() { return '<button type="button" class="ort-zeile glas tippbar" data-zu-mehr aria-label="Ort wechseln, jetzt ' + esc(ort.name) + '">' + Ikon('pin') + esc(ort.name) + '</button>'; }
  function offlineHtml(ik, was) {
    return zustandHtml(ik, 'Offline', was + ' Sobald du wieder Netz hast, geht es weiter.', '<button type="button" class="button" data-nochmal-reiter>Erneut versuchen</button>');
  }
  function renderGraphs() {
    var s = $('#tab-graphs');
    if (!navigator.onLine && graphsSchluessel !== ortSchluessel()) { s.innerHTML = offlineHtml('chart', 'Das Meteogramm braucht eine Verbindung.') + quellenZeile(['wetter']); graphsSchluessel = ''; return; }
    if (graphsSchluessel !== ortSchluessel() || !$('#graphs')) {
      s.innerHTML = '<div id="graphs"></div>' + quellenZeile(['wetter']);
      graphsSchluessel = ortSchluessel();
    }
    Bausteine.graphs(ort);
  }
  function renderKarte(modus) {
    var s = $('#tab-' + modus), anderer = $('#tab-' + (modus === 'karten' ? 'radsat' : 'karten'));
    anderer.innerHTML = '';   // es gibt nur ein Ziel #karte: Es gehört immer dem sichtbaren Reiter
    var quellen = modus === 'karten' ? ['wetter', 'karte'] : ['radar', 'sat', 'karte'];
    if (!navigator.onLine) { s.innerHTML = offlineHtml(modus === 'karten' ? 'map' : 'radar', modus === 'karten' ? 'Die Karten brauchen eine Verbindung.' : 'Radar und Satellit brauchen eine Verbindung.') + quellenZeile(quellen); return; }
    s.innerHTML = '<div id="karte"></div>' + quellenZeile(quellen);
    var off = daten && daten.roh ? (daten.roh.utc_offset_seconds || 0) : 0;
    Bausteine.karte(modus, ort, sortierteOrte(), off);
  }

  // ---------- Reiter: Mehr ----------
  function stern() {
    return '<svg class="ikon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z"/></svg>';
  }
  function farbe() { var f = document.documentElement.dataset.farbe || 'standard'; return FARBEN.some(function (x) { return x[0] === f; }) ? f : 'standard'; }
  function renderMehr() {
    var s = $('#tab-mehr'), fokus = document.activeElement && document.activeElement.id;
    var treffer = suchTreffer.map(function (t, i) {
      return '<div class="zeile"><button type="button" class="zeile-text tippbar" data-treffer="' + i + '"><b>' + esc(t.name) + '</b><small>' + esc(t.region) + '</small></button></div>';
    }).join('');
    var liste = sortierteOrte().map(function (o) {
      var fav = istFavorit(o), eigen = !STANDARDORTE.some(function (x) { return x.id === o.id; });
      return '<div class="zeile"><button type="button" class="ikon-knopf tippbar" data-fav="' + esc(o.id) + '" aria-pressed="' + fav + '" aria-label="' + esc(o.name) + (fav ? ' ist Favorit' : ' als Favorit markieren') + '">' + stern() + '</button>' +
        '<button type="button" class="zeile-text tippbar" data-ort="' + esc(o.id) + '"' + (o.id === ort.id ? ' aria-current="true"' : '') + '><b>' + esc(o.name) + '</b>' + (o.id === ort.id ? '<small>Aktueller Ort</small>' : '') + '</button>' +
        (eigen ? '<button type="button" class="ikon-knopf tippbar" data-weg="' + esc(o.id) + '" aria-label="' + esc(o.name) + ' entfernen">' + Ikon('x') + '</button>' : (o.id === ort.id ? '<span class="ikon-knopf" aria-hidden="true">' + Ikon('check') + '</span>' : '')) + '</div>';
    }).join('');
    var seg = WIND_EINHEITEN.map(function (e) { return '<button type="button" role="radio" data-wind="' + e.id + '" aria-checked="' + (e.id === windId) + '">' + e.name + '</button>'; }).join('');
    var f = farbe(), farben = FARBEN.map(function (x) {
      return '<button type="button" role="radio" class="farb-chip" data-farbe-wahl="' + x[0] + '" aria-checked="' + (x[0] === f) + '"><i data-punkt="' + x[0] + '"></i><span>' + x[1] + '</span>' + Ikon('check') + '</button>';
    }).join('');
    s.innerHTML = '<h2 class="titel-gross glas">' + APP_NAME + '</h2>' +
      '<form class="suchfeld glas" id="suchForm" role="search">' + Ikon('search') + '<input id="suchfeld" type="search" placeholder="Ort suchen" aria-label="Ort suchen" autocomplete="off" autocapitalize="words" value="' + esc(suchText) + '"></form>' +
      (treffer ? '<div class="gruppe glas abschnitt" aria-label="Suchergebnisse">' + treffer + '</div>' : (suchText && suchText.length > 1 && !suchLaeuft ? '<div class="gruppe glas abschnitt"><p class="klein">Keinen Ort gefunden. Versuch es mit einem anderen Namen.</p></div>' : '')) +
      '<section class="abschnitt gruppe glas" aria-label="Orte und Favoriten"><h2>Orte und Favoriten</h2><div>' + liste +
      '<div class="zeile"><button type="button" class="zeile-text tippbar" id="gpsKnopf"><b>Aktuellen Standort verwenden</b><small>Fragt vorher bei dir nach</small></button><span class="ikon-knopf" aria-hidden="true">' + Ikon('pin') + '</span></div></div></section>' +
      '<section class="abschnitt gruppe glas" aria-label="Darstellung"><h2>Darstellung</h2><div>' +
      '<div class="einstell"><span id="farbLabel">Farbe</span><div class="farbreihe" role="radiogroup" aria-labelledby="farbLabel">' + farben + '</div></div>' +
      '<div class="einstell"><span id="windLabel">Wind in</span><div class="segment" role="radiogroup" aria-labelledby="windLabel">' + seg + '</div></div>' +
      '<label class="einstell schalter-zeile tippbar"><span><b>Meteogramm und Karten immer im Vollbild</b><small>Graphs, Karten und Rad/Sat öffnen über den ganzen Bildschirm.</small></span>' +
      '<input type="checkbox" role="switch" id="vollbildImmer"' + (Bausteine.immerVollbild() ? ' checked' : '') + '></label>' +
      '<div class="einstell"><span>Temperatur in °C. Hell und Dunkel folgen deinem Gerät.</span></div></div></section>' +
      '<section class="abschnitt gruppe glas" aria-label="Quellen"><h2>Quellen</h2><div><ul class="quellen-liste">' +
      ['wetter', 'karte', 'radar', 'sat', 'warn', 'luft'].map(function (k) { return '<li>' + esc(QUELLEN[k]) + '</li>'; }).join('') + '<li>Mond: im Gerät berechnet</li></ul></div></section>' +
      '<p class="quellen-zeile glas">' + APP_NAME + ' ' + VERSION + ' · ' + esc(QUELLEN.wetter) + '</p>';
    $$('[data-punkt]', s).forEach(function (p) { p.style.setProperty('--punkt', farbPunkt(p.dataset.punkt)); });
    if (fokus === 'suchfeld') { var fe = $('#suchfeld'); if (fe) { fe.focus(); fe.setSelectionRange(fe.value.length, fe.value.length); } }
  }
  // Farbpunkt der Chips: der Akzent der jeweiligen Farbwelt, aus den Stilregeln gelesen (keine Farbe im Code)
  var punktMerk = {};
  function farbPunkt(id) {
    if (punktMerk[id]) return punktMerk[id];
    // kurz an der Wurzel umschalten, lesen und zurück (geschieht in einem Zug, es wird nichts gezeichnet)
    var w = document.documentElement, alt = w.dataset.farbe, ton = $('#ton-dunkel');
    if (ton) ton.disabled = true;   // sonst läse man bei dunklem Himmel für jede Farbwelt denselben Wert
    if (id === 'standard') delete w.dataset.farbe; else w.dataset.farbe = id;
    var wert = getComputedStyle(w).getPropertyValue('--akzent').trim();
    if (alt) w.dataset.farbe = alt; else delete w.dataset.farbe;
    if (ton) ton.disabled = false;
    punktMerk[id] = wert; return wert;
  }
  function farbeWaehlen(id) {
    if (id === 'standard') { delete document.documentElement.dataset.farbe; try { localStorage.removeItem('monnemwedda-farbe'); } catch (e) { } }
    else { document.documentElement.dataset.farbe = id; try { localStorage.setItem('monnemwedda-farbe', id); } catch (e) { } }
    punktMerk = {}; tonSetzen(); renderMehr();
    var n = $('[data-farbe-wahl="' + id + '"]'); if (n) n.focus();
  }
  var suchLaeuft = false, suchUhr = null;
  function suchen(text) {
    suchText = text; clearTimeout(suchUhr);
    if (text.trim().length < 2) { suchTreffer = []; suchLaeuft = false; renderMehr(); return; }
    suchLaeuft = true;
    suchUhr = setTimeout(function () {
      json(GEO + '?name=' + encodeURIComponent(text.trim()) + '&count=6&language=de&format=json').then(function (j) {
        if (suchText !== text) return;
        suchTreffer = (j.results || []).map(function (r) {
          return { id: 'geo-' + r.id, name: r.name, lat: r.latitude, lon: r.longitude, region: [r.admin1, r.country].filter(Boolean).join(', ') };
        });
        suchLaeuft = false; renderMehr();
      }).catch(function () { suchLaeuft = false; suchTreffer = []; renderMehr(); hinweis(navigator.onLine ? 'Die Suche klappt gerade nicht.' : 'Offline: Die Suche braucht Verbindung.'); });
    }, 300);
  }
  function ortGewechselt() {
    daten = null; radarBild = null; startMg = null; graphsSchluessel = '';
    try { Bausteine.abbauen(); } catch (e) { }
    $('#tab-graphs').innerHTML = ''; $('#tab-karten').innerHTML = ''; $('#tab-radsat').innerHTML = '';
    var gemerkt = speicher.lesen('daten-' + ort.id, null);
    if (gemerkt && gemerkt.roh) { daten = gemerkt; status = 'ok'; }
  }
  function ortWaehlen(o) {
    if (!orte.some(function (x) { return x.id === o.id; })) { orte.push({ id: o.id, name: o.name, lat: o.lat, lon: o.lon }); speicher.schreiben('orte', orte); }
    ort = { id: o.id, name: o.name, lat: o.lat, lon: o.lon }; speicher.schreiben('ort', ort);
    suchTreffer = []; suchText = ''; ortGewechselt();
    waehleTab('wetter'); reiterFokus(); laden();
  }
  function gpsFragen() {
    if (!navigator.geolocation) { hinweis('Dieses Gerät kann den Standort nicht bestimmen.'); return; }
    if (!window.confirm('Darf ' + APP_NAME + ' deinen aktuellen Standort einmal abfragen? Er wird nur für die Wetterabfrage an die Wetter- und Kartendienste geschickt und auf deinem Gerät gemerkt.')) return;
    hinweis('Standort wird gesucht …');
    navigator.geolocation.getCurrentPosition(function (p) {
      orte = orte.filter(function (o) { return o.id !== 'gps'; });
      ortWaehlen({ id: 'gps', name: 'Mein Standort', lat: Math.round(p.coords.latitude * 1e4) / 1e4, lon: Math.round(p.coords.longitude * 1e4) / 1e4 });
    }, function () { hinweis('Ohne Erlaubnis bleibt ' + ort.name + ' dein Ort.'); }, { timeout: 10000, maximumAge: 600000 });
  }

  // ---------- Kopf, Tab-Leiste, Reiterwechsel ----------
  // Unter dem Ort steht das Modell; ohne Netz dort der letzte Stand („Offline · Stand 14:32“, DESIGN.md Regel 26)
  function kopfAktualisieren() {
    $('#kopfTitel').textContent = ort.name;
    $('#kopfModell').textContent = offline || !navigator.onLine ? 'Offline' + (daten ? ' · Stand ' + stand(daten.geholt) : '') : 'Modell: Beste Mischung';
  }
  function leisteBauen() {
    $('#leiste').innerHTML = TABS.map(function (t) {
      return '<button type="button" class="tab tippbar" data-tab="' + t.id + '">' + Ikon(t.ikon) + '<span>' + t.name + '</span></button>';
    }).join('');
  }
  function leisteMarkieren() {
    $$('.tab').forEach(function (b) { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    leisteMessen();
  }
  // Oberkante der schwebenden Pille über dem unteren Bildrand als --leiste-oben: Das Meteogramm hält damit seine Knopfleiste über der Pille (app.css #graphs.mg)
  function leisteMessen() {
    var bar = $('#leiste'); if (!bar || !bar.offsetHeight) return;
    document.documentElement.style.setProperty('--leiste-oben', Math.round(bar.offsetHeight + (parseFloat(getComputedStyle(bar).bottom) || 0)) + 'px');
  }
  function waehleTab(id) {
    tab = id;
    if (id === 'wetter' || id === 'mehr' || !Bausteine.immerVollbild()) kleinerTab = id;
    $$('.reiter').forEach(function (s) { s.hidden = s.id !== 'tab-' + id; });
    kopfAktualisieren(); leisteMarkieren();
    if (id === 'wetter') renderWetter();
    else if (id === 'graphs') renderGraphs();
    else if (id === 'karten' || id === 'radsat') renderKarte(id);
    else if (id === 'mehr') renderMehr();
    window.scrollTo(0, 0);
  }
  // Der gedrückte Knopf verschwindet mit seinem Reiter: Fokus auf den neuen Reiter, damit der nächste Tab in seinen Inhalt geht
  function reiterFokus() { var s = $('#tab-' + tab); if (!s) return; s.setAttribute('tabindex', '-1'); s.focus({ preventScroll: true }); }
  function zeichnen() { kopfAktualisieren(); if (tab === 'wetter') renderWetter(); else himmelSetzen(status === 'ok' ? aufbereiten() : null); }

  // Große Schrift erkennen (app.css ordnet ab 130 % und 150 % um)
  function pruefeSchrift() {
    var px = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, k = document.documentElement.classList;
    k.toggle('schrift-130', px >= 20.7); k.toggle('schrift-150', px >= 23.9);
  }

  // ---------- Wetterfoto: Kamera-Studio (lib/kamera-studio/, unverändert aus „Kamera Konfigurator/src“) ----------
  // Oberfläche und Funktionen stehen in kamera-studio.json; die Startwerte stammen aus design.json (abgeleitet.kameraModul.start).
  var KS_ORDNER = 'lib/kamera-studio/';
  var KS_START = { format: 'original', ausrichtung: 'auto', overlay: { stil: 'band', position: 'unten', farbe: 'auto' }, rahmen: 'keiner',
    daten: { temperatur: true, symbol: true, lage: false, datum: true, uhrzeit: true, wind: false, boeen: false, regen: false, regenRisiko: false, sonne: false, uv: false, feuchte: false, druck: false, ort: 'stadt', logo: false },
    ausgabe: { format: 'png', groesse: 1080 } };
  var ks = null, ksLaden = null, ksWahl = null, studioZuletztFokus = null;

  // Ortszeit mit Versatz (das Studio liest Stunde und Minute direkt aus dem Text, deshalb nie UTC mit „Z“)
  function versatz(sek) { var a = Math.abs(sek); return (sek < 0 ? '-' : '+') + pad(Math.floor(a / 3600)) + ':' + pad(Math.floor(a % 3600 / 60)); }
  function ortszeitJetzt() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':00' + versatz(-d.getTimezoneOffset() * 60);
  }
  // Wetter im Format des Studios, als Zahlen; ohne Daten nur Ort und Zeit, damit nie Beispielwerte auf dem Foto landen. Der genaue Standort geht nie mit.
  function studioWetter() {
    var m = daten ? aufbereiten() : null, gps = ort.id === 'gps';
    var w = { ort: { stadt: gps ? '' : ort.name.split(',')[0], stadtteil: '', land: '' }, zeit: ortszeitJetzt() };
    if (!m) return w;
    var c = m.c, d = m.d, code = aktuellCode(m);
    w.temp = c.temperature_2m; w.gefuehlt = c.apparent_temperature; w.code = code; w.lage = codeInfo(code, c.is_day)[1];
    w.zeit = m.jetzt + ':00' + versatz(m.offset);
    w.wind = c.wind_speed_10m; w.windRichtung = c.wind_direction_10m == null ? null : RICHTUNG_KURZ[Math.round(c.wind_direction_10m / 45) % 8]; w.boeen = c.wind_gusts_10m;
    w.regen = d.precipitation_sum[0]; w.regenRisiko = d.precipitation_probability_max ? d.precipitation_probability_max[0] : null;
    w.feuchte = c.relative_humidity_2m; w.druck = c.pressure_msl; w.uv = d.uv_index_max ? d.uv_index_max[0] : null;
    w.sonnenaufgang = d.sunrise ? uhrzeit(d.sunrise[0]) : null; w.sonnenuntergang = d.sunset ? uhrzeit(d.sunset[0]) : null;
    w.modell = 'Open-Meteo';
    return w;
  }
  // Studio-Dateien und die Auswahl erst bei Bedarf laden; sie liegen im Offline-Speicher. Scheitert etwas, kommt alles wieder heraus.
  function studioLaden() {
    if (window.KSStudio && ksWahl) return Promise.resolve();
    if (ksLaden) return ksLaden;
    var neu = [];
    var holen = function (tag, datei) {
      return new Promise(function (ok, fehl) {
        var e = document.createElement(tag);
        if (tag === 'link') { e.rel = 'stylesheet'; e.href = KS_ORDNER + datei; } else e.src = KS_ORDNER + datei;
        e.onload = ok; e.onerror = fehl; neu.push(e); document.head.appendChild(e);
      });
    };
    ksLaden = ['ks-symbole.js', 'ks-engine.js', 'ks-studio.js'].reduce(function (kette, datei) {
      return kette.then(function () { return holen('script', datei); });
    }, holen('link', 'ks-studio.css')).then(function () { return json('kamera-studio.json'); }).then(function (j) { ksWahl = j; }).catch(function (e) {
      neu.forEach(function (x) { x.remove(); }); ksLaden = null; throw e;
    });
    return ksLaden;
  }
  function studioLadenZeigen() {
    $('#ksWurzel').innerHTML = '<p class="studio-laedt" role="status">Wetterfoto wird geladen …</p>';
    studioLaden().then(function () { if (!$('#studio').hidden && !ks) studioMount(); }).catch(function () {
      $('#ksWurzel').innerHTML = '<div class="studio-laedt" role="status"><p>Das Wetterfoto ließ sich nicht laden. Prüfe die Verbindung.</p>' +
        '<button type="button" class="button" id="studioNochmal">Erneut versuchen</button></div>';
    });
  }
  // Hinter dem Wetterfoto ist nichts bedienbar (auch nicht für VoiceOver)
  function hintergrundSperren(an) {
    $$('#kopf, #inhalt, #leiste, #meldung').forEach(function (e) { if (an) e.setAttribute('inert', ''); else e.removeAttribute('inert'); });
  }
  function studioMount() {
    $('#ksWurzel').innerHTML = '';
    ks = KSStudio.mount($('#ksWurzel'), { variante: ksWahl.variante, funktionen: ksWahl.funktionen, wetter: studioWetter(), theme: 'auto', start: KS_START, appName: APP_NAME });
  }
  function studioAuf(knopf) {
    if (!$('#studio').hidden) return;
    studioZuletztFokus = knopf || document.activeElement;
    $('#studio').hidden = false; document.body.style.overflow = 'hidden'; hintergrundSperren(true);
    $('#studioZu').focus();
    if (window.KSStudio && ksWahl) studioMount(); else studioLadenZeigen();
  }
  function studioZu() {
    if (ks) { try { ks.zerstoere(); } catch (e) { } ks = null; }
    $('#ksWurzel').innerHTML = '';
    $('#studio').hidden = true; document.body.style.overflow = ''; hintergrundSperren(false);
    var f = studioZuletztFokus && studioZuletztFokus.isConnected ? studioZuletztFokus : $('#kopfTeilen');
    if (f && f.focus) f.focus();
  }

  // ---------- Ereignisse ----------
  function binden() {
    $('#kopfOrte').innerHTML = Ikon('sliders'); $('#kopfSuche').innerHTML = Ikon('search'); $('#kopfTeilen').innerHTML = Ikon('share');
    $('#kopfOrte').addEventListener('click', function () { waehleTab('mehr'); reiterFokus(); });
    $('#kopfSuche').addEventListener('click', function () { waehleTab('mehr'); var f = $('#suchfeld'); if (f) f.focus(); });
    $('#kopfTeilen').addEventListener('click', function () { studioAuf($('#kopfTeilen')); });
    $('#studioZu').addEventListener('click', studioZu);
    $('#ksWurzel').addEventListener('click', function (e) { if (e.target.closest('#studioNochmal')) studioLadenZeigen(); });
    // Esc schließt das Wetterfoto erst, wenn das Studio selbst nichts mehr zu schließen hatte (es meldet das mit preventDefault)
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.defaultPrevented && !$('#studio').hidden) studioZu(); });
    $('#leiste').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) waehleTab(b.dataset.tab); });

    $('#inhalt').addEventListener('click', function (e) {
      var t = e.target;
      if (t.closest('#nochmal')) return void laden(true);
      if (t.closest('[data-nochmal-reiter]')) return void waehleTab(tab);
      if (t.closest('#aktWechsel')) { ansicht = (ansicht + 1) % ANSICHTEN.length; speicher.schreiben('aktuell-ansicht', ansicht); renderWetter(); var a = $('#aktWechsel'); if (a) a.focus(); return; }
      if (t.closest('.mg-kachel')) return void (waehleTab('graphs'), reiterFokus());
      if (t.closest('[data-zu-mehr]')) return void (waehleTab('mehr'), reiterFokus());
      var o = t.closest('[data-ort]'); if (o) { var f = orte.filter(function (x) { return x.id === o.dataset.ort; })[0]; if (f) ortWaehlen(f); return; }
      var tr = t.closest('[data-treffer]'); if (tr) return void ortWaehlen(suchTreffer[+tr.dataset.treffer]);
      var fv = t.closest('[data-fav]'); if (fv) {
        var id = fv.dataset.fav, i = favoriten.indexOf(id); if (i >= 0) favoriten.splice(i, 1); else favoriten.push(id);
        speicher.schreiben('favoriten', favoriten); renderMehr(); var nf = $('[data-fav="' + id + '"]'); if (nf) nf.focus(); return;
      }
      var wg = t.closest('[data-weg]'); if (wg) {
        var wid = wg.dataset.weg; orte = orte.filter(function (x) { return x.id !== wid; }); favoriten = favoriten.filter(function (x) { return x !== wid; });
        speicher.schreiben('orte', orte); speicher.schreiben('favoriten', favoriten);
        if (ort.id === wid) { ort = orte[0]; speicher.schreiben('ort', ort); ortGewechselt(); kopfAktualisieren(); laden(); }
        renderMehr(); return;
      }
      if (t.id === 'vollbildImmer') { Bausteine.immerVollbildSetzen(t.checked); return; }
      var fw = t.closest('[data-farbe-wahl]'); if (fw) return void farbeWaehlen(fw.dataset.farbeWahl);
      var w = t.closest('[data-wind]'); if (w) { windId = w.dataset.wind; speicher.schreiben('wind', windId); renderMehr(); var nw = $('[data-wind="' + windId + '"]'); if (nw) nw.focus(); return; }
      if (t.closest('#gpsKnopf')) return void gpsFragen();
      // Antippen des Hintergrunds (keine Kachel, kein Knopf) lässt die Himmel-Effekte wieder laufen
      if (!t.closest('.kachel, .gruppe, button, a, input, #graphs, #karte')) himmelLaufen();
    });
    $('#inhalt').addEventListener('input', function (e) { if (e.target.id === 'suchfeld') suchen(e.target.value); });
    $('#inhalt').addEventListener('submit', function (e) { e.preventDefault(); });

    // Bei „immer im Vollbild“ führt „Fertig“ zurück zum letzten Reiter ohne Blatt (bausteine-einbau.js ruft das nur dann auf)
    Bausteine.beiVollbildZu = function () { waehleTab(kleinerTab === tab ? 'wetter' : kleinerTab); reiterFokus(); };

    // Der Himmel bewegt sich leicht mit dem Zeiger (höchstens 14 px), nicht bei „Bewegung reduzieren“
    var ruhig = window.matchMedia('(prefers-reduced-motion: reduce)');
    window.addEventListener('pointermove', function (e) {
      if (ruhig.matches || $('#himmel').classList.contains('still')) return;
      var w = document.documentElement.style;
      w.setProperty('--himmel-dx', ((e.clientX / window.innerWidth - 0.5) * -28).toFixed(1) + 'px');
      w.setProperty('--himmel-dy', ((e.clientY / window.innerHeight - 0.5) * -28).toFixed(1) + 'px');
    }, { passive: true });

    window.addEventListener('online', function () { offline = false; hinweis('Wieder online.'); laden(true); if (tab !== 'wetter' && tab !== 'mehr') waehleTab(tab); });
    window.addEventListener('offline', function () { offline = true; hinweis('Offline' + (daten ? ' · Stand ' + stand(daten.geholt) : '')); zeichnen(); });
    window.addEventListener('resize', function () { leisteMessen(); pruefeSchrift(); });
    document.addEventListener('visibilitychange', function () {
      himmelLaufen();
      if (document.visibilityState === 'visible' && daten && Date.now() - daten.geholt > 10 * 60e3 && navigator.onLine) laden(true);
    });
  }

  // ---------- Start ----------
  function start() {
    leisteBauen(); binden(); pruefeSchrift();
    var gemerkt = speicher.lesen('daten-' + ort.id, null);
    if (gemerkt && gemerkt.roh) { daten = gemerkt; status = 'ok'; }
    if (offline && daten) hinweis('Offline · Stand ' + stand(daten.geholt));
    waehleTab('wetter');
    if (!offline) laden(); else if (!daten) { status = 'fehler'; zeichnen(); }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
