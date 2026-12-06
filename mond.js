/* mond.js – Mondphase, Mondaufgang und -untergang, im Gerät berechnet (kein Dienst nötig, geht auch offline).
   Übliche Näherungsformeln der Himmelsmechanik (mittlere Bahnelemente, größte Störung); Genauigkeit: Phase etwa 1 %, Zeiten wenige Minuten.
   Aufruf: Mond.phase(ms) → { anteil 0…1 (beleuchtet), winkel 0…360 (0 Neumond, 180 Vollmond), name, zunehmend, tageBisVoll, tageBisNeu }
           Mond.zeiten(jahr, monat, tag, lat, lon, versatzSek) → { auf: 'HH:MM' | null, unter: 'HH:MM' | null } in der Ortszeit des Orts */
(function (global) {
  'use strict';
  var RAD = Math.PI / 180, TAG = 86400000, J2000 = Date.UTC(2000, 0, 1, 12), SCHIEFE = 23.4397 * RAD, MONAT = 29.530588;
  function tage(ms) { return (ms - J2000) / TAG; }
  function norm(g) { return ((g % 360) + 360) % 360; }
  function mondEkliptik(d) {
    var L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.229350 * d) * RAD;
    return { l: L + 6.289 * RAD * Math.sin(M), b: 5.128 * RAD * Math.sin(F) };
  }
  function sonnenLaenge(d) {
    var M = (357.5291 + 0.98560028 * d) * RAD;
    var C = (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) * RAD;
    return M + C + (102.9372 + 180) * RAD;
  }
  function hoehe(ms, lat, lon) {
    var d = tage(ms), m = mondEkliptik(d), phi = lat * RAD;
    var ra = Math.atan2(Math.sin(m.l) * Math.cos(SCHIEFE) - Math.tan(m.b) * Math.sin(SCHIEFE), Math.cos(m.l));
    var dek = Math.asin(Math.sin(m.b) * Math.cos(SCHIEFE) + Math.cos(m.b) * Math.sin(SCHIEFE) * Math.sin(m.l));
    var H = (280.16 + 360.9856235 * d) * RAD + lon * RAD - ra;
    return Math.asin(Math.sin(phi) * Math.sin(dek) + Math.cos(phi) * Math.cos(dek) * Math.cos(H)) / RAD;
  }
  function name(w) {
    if (w < 6 || w > 354) return 'Neumond';
    if (w < 84) return 'Zunehmende Sichel';
    if (w < 96) return 'Erstes Viertel';
    if (w < 174) return 'Zunehmender Mond';
    if (w < 186) return 'Vollmond';
    if (w < 264) return 'Abnehmender Mond';
    if (w < 276) return 'Letztes Viertel';
    return 'Abnehmende Sichel';
  }
  function phase(ms) {
    var d = tage(ms), w = norm((mondEkliptik(d).l - sonnenLaenge(d)) / RAD);
    return { anteil: (1 - Math.cos(w * RAD)) / 2, winkel: w, name: name(w), zunehmend: w < 180,
      tageBisVoll: norm(180 - w) / 360 * MONAT, tageBisNeu: norm(360 - w) / 360 * MONAT };
  }
  function uhr(ms, versatzSek) { var t = new Date(ms + versatzSek * 1000 + 30000); return ('0' + t.getUTCHours()).slice(-2) + ':' + ('0' + t.getUTCMinutes()).slice(-2); }
  // Den Ortstag in 10-Minuten-Schritten absuchen; der Horizont liegt wegen Mondgröße und Lichtbrechung bei +0,133°
  function zeiten(jahr, monat, tag, lat, lon, versatzSek) {
    var start = Date.UTC(jahr, monat - 1, tag) - versatzSek * 1000, schritt = 600000, h0 = 0.133, r = { auf: null, unter: null };
    var a = hoehe(start, lat, lon) - h0;
    for (var t = start; t < start + TAG; t += schritt) {
      var b = hoehe(t + schritt, lat, lon) - h0;
      if (a < 0 !== b < 0) {
        var genau = t + schritt * (a / (a - b));
        if (a < 0 && !r.auf) r.auf = uhr(genau, versatzSek); else if (a >= 0 && !r.unter) r.unter = uhr(genau, versatzSek);
      }
      a = b;
    }
    return r;
  }
  global.Mond = { phase: phase, zeiten: zeiten };
})(typeof window !== 'undefined' ? window : globalThis);
