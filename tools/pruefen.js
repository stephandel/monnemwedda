#!/usr/bin/env node
/* tools/pruefen.js – Prüfschritt nach PRUEFAUFTRAG.md, im Browser-Kern von Safari (Playwright WebKit).
   Aufruf:  NODE_PATH=<Ordner mit playwright>/node_modules node tools/pruefen.js [Adresse]
            (Adresse Standard http://127.0.0.1:8471/, vorher im Projektordner  python3 -m http.server 8471  starten)
   Macht: Bildschirmfotos jedes Reiters (390 × 844, hell und dunkel, Himmel „klar“ wie in der Vorschau) nach pruefung/,
   dazu große Schrift (130 %, 150 %), Querformat, Vollbild auf 390 und 1280 px, Radar-Zoom, Offline-Test, Bausteine unverändert.
   Ausgabe: je Prüfpunkt eine Zeile „ja“ oder „NEIN“ mit Begründung; Exit-Code 1 bei mindestens einem NEIN. */
'use strict';
const { webkit } = require('playwright');
const fs = require('fs');
const path = require('path');

const ADRESSE = process.argv[2] || 'http://127.0.0.1:8471/';
const WURZEL = path.join(__dirname, '..');
const AUS = path.join(WURZEL, 'pruefung');
const REITER = ['wetter', 'graphs', 'karten', 'radsat', 'mehr'];
const ergebnis = [];
function melde(punkt, ok, text) { ergebnis.push({ punkt, ok }); console.log((ok ? 'ja   ' : 'NEIN ') + punkt + (text ? ' – ' + text : '')); }

async function seite(b, opt, zusatz) {
  const k = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }, opt));
  const p = await k.newPage();
  p.fehler = [];
  p.on('pageerror', e => { if (!/ResizeObserver loop/.test(e.message)) p.fehler.push(e.message); });
  await p.goto(ADRESSE + (zusatz || ''), { waitUntil: 'networkidle' }).catch(e => p.fehler.push('goto ' + e.message));
  return { k, p };
}
async function reiter(p, id) { await p.click(`[data-tab="${id}"]`); await p.waitForTimeout(id === 'wetter' || id === 'mehr' ? 2500 : 6000); }
// Misst im sichtbaren Reiter: seitliches Scrollen, kleinste Schrift, zu kleine Tippflächen, Elemente über dem rechten Rand
function messen(p) {
  return p.evaluate(() => {
    const b = window.innerWidth, r = { seitlich: document.documentElement.scrollWidth > b, schrift: 99, schriftWo: '', tipp: [], raus: [] };
    const sichtbar = e => { const s = getComputedStyle(e); return e.getClientRects().length && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden], [inert], .nur-vorleser'); };
    document.querySelectorAll('body *').forEach(e => {
      if (!sichtbar(e) || e.closest('.leaflet-container') || e.closest('svg')) return;
      const text = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      const q = e.getBoundingClientRect();
      if (text) {
        if (q.width < 2 || q.height < 2) return;   // nur für Vorleser (1 px große Texte)
        const px = parseFloat(getComputedStyle(e).fontSize);
        if (px < r.schrift) { r.schrift = px; r.schriftWo = e.tagName + '.' + String(e.className).slice(0, 30) + ' „' + e.textContent.trim().slice(0, 20) + '“'; }
        if (q.right > b + 1 || q.left < -1) r.raus.push(e.tagName + '.' + String(e.className).slice(0, 30) + ' „' + e.textContent.trim().slice(0, 20) + '“ ' + Math.round(q.left) + '…' + Math.round(q.right));
      }
      if (e.matches('button, a[href], input, select, [role="radio"], [role="switch"]')) {
        const z = e.matches('input[type="checkbox"]') && e.closest('label') ? e.closest('label').getBoundingClientRect() : q;
        if (z.width < 43.5 || z.height < 43.5) r.tipp.push(e.tagName + '.' + String(e.className).slice(0, 30) + ' ' + Math.round(z.width) + '×' + Math.round(z.height));
      }
    });
    return r;
  });
}
async function grosseSchrift(p, prozent) {
  await p.addStyleTag({ content: `html { font-size: ${prozent}% !important; }` });
  await p.evaluate(() => window.dispatchEvent(new Event('resize')));
  await p.waitForTimeout(300);
}

(async () => {
  fs.mkdirSync(AUS, { recursive: true });
  const b = await webkit.launch();

  // 1. Bildschirmfotos jedes Reiters, hell und dunkel; dabei Schrift, Tippflächen und Breite messen
  let kleinste = 99, tipp = [], seitlich = [], fehler = [];
  for (const schema of ['light', 'dark']) {
    const art = schema === 'light' ? 'hell' : 'dunkel';
    const { k, p } = await seite(b, { colorScheme: schema }, '?lage=klar');
    for (const id of REITER) {
      await reiter(p, id);
      await p.screenshot({ path: path.join(AUS, `${id}-iphone-${art}.png`) });
      const m = await messen(p);
      if (m.seitlich || m.raus.length) seitlich.push(`${id} ${art}: ${m.raus.slice(0, 3).join('; ') || 'Seite breiter als 390'}`);
      if (m.schrift < kleinste) kleinste = m.schrift;
      if (m.schrift < 11) fehler.push(`Schrift ${m.schrift}px in ${id}: ${m.schriftWo}`);
      m.tipp.forEach(t => tipp.push(`${id} ${art}: ${t}`));
      if (id === 'wetter' || id === 'mehr' || id === 'graphs') {   // lange Seiten in Stücken
        const hoch = await p.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 700, n = 2; y < hoch - 100 && n < 6; y += 700, n++) { await p.evaluate(y => window.scrollTo(0, y), y); await p.waitForTimeout(400); await p.screenshot({ path: path.join(AUS, `${id}-iphone-${art}-teil${n}.png`) }); }
        await p.evaluate(() => window.scrollTo(0, 0));
      }
    }
    p.fehler.forEach(f => fehler.push(`${art}: ${f}`));
    await k.close();
  }
  melde('Bildschirmfotos aller Reiter (hell und dunkel) ohne Skriptfehler', !fehler.length, fehler.join(' | ') || '10 Fotos in pruefung/');
  melde('390 px Breite: kein seitliches Scrollen', !seitlich.length, seitlich.join(' | '));
  melde('Kleinste Schrift mindestens 11 px (alle Reiter)', kleinste >= 11, 'kleinste: ' + kleinste + ' px');
  melde('Tippflächen mindestens 44 px (alle Reiter)', !tipp.length, [...new Set(tipp)].slice(0, 8).join(' | '));

  // 2. Dunkler Himmel bei hellem Gerät (z. B. Nacht): Schrift wechselt auf die Dunkel-Werte
  {
    const { k, p } = await seite(b, { colorScheme: 'light' }, '?lage=nacht');
    await p.waitForTimeout(1500);
    const farbe = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--label').trim());
    await p.screenshot({ path: path.join(AUS, 'wetter-iphone-hell-nachthimmel.png') });
    melde('Dunkler Himmel bei hellem Gerät: helle Schrift', /^#f{3,6}$/i.test(farbe), '--label = ' + farbe);
    await k.close();
  }

  // 3. Große Schrift 130 % und 150 %
  for (const prozent of [130, 150]) {
    const { k, p } = await seite(b, { colorScheme: 'light' }, '?lage=klar');
    await grosseSchrift(p, prozent);
    const funde = [];
    for (const id of REITER) {
      await reiter(p, id);
      await p.screenshot({ path: path.join(AUS, `${id}-iphone-schrift${prozent}.png`) });
      const m = await messen(p);
      if (m.seitlich || m.raus.length) funde.push(`${id}: ${m.raus.slice(0, 3).join('; ') || 'Seite breiter als 390'}`);
      // abgeschnittener Text (ohne die Stellen, die bewusst mit „…“ kürzen)
      const ab = await p.evaluate(() => [...document.querySelectorAll('#inhalt *, #kopf *, #leiste *')].filter(e => e.getClientRects().length && !e.closest('[hidden], .leaflet-container, svg, #graphs, #start-meteogramm, #karte, .nur-vorleser') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).textOverflow !== 'ellipsis' && e.clientWidth > 2).map(e => e.tagName + '.' + String(e.className).slice(0, 30)).slice(0, 4));
      if (ab.length) funde.push(`${id} abgeschnitten: ${ab.join('; ')}`);
      if (id === 'wetter') { await p.evaluate(() => window.scrollTo(0, 800)); await p.waitForTimeout(300); await p.screenshot({ path: path.join(AUS, `${id}-iphone-schrift${prozent}-teil2.png`) }); await p.evaluate(() => window.scrollTo(0, 0)); }
    }
    melde(`Schriftgröße ${prozent} %: nichts ragt heraus`, !funde.length, funde.join(' | '));
    await k.close();
  }

  // 4. Querformat (iPhone liegend, 844 × 390)
  {
    const { k, p } = await seite(b, { viewport: { width: 844, height: 390 }, colorScheme: 'light' }, '?lage=klar');
    await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(AUS, 'wetter-iphone-quer.png') });
    const m = await messen(p);
    const gekuerzt = await p.evaluate(() => [...document.querySelectorAll('#leiste .tab span')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent));
    if (gekuerzt.length) m.raus.push('Reiternamen gekürzt: ' + gekuerzt.join(', '));
    const maße = await p.evaluate(() => ({ kopf: document.querySelector('#kopf').offsetHeight, leiste: document.querySelector('#leiste').offsetWidth, spalten: getComputedStyle(document.querySelector('.raster')).gridTemplateColumns.split(' ').length }));
    melde('Querformat: Kopf niedrig, Pille höchstens 480 px, Startseite zweispaltig, nichts ragt heraus', !m.seitlich && !m.raus.length && maße.kopf <= 48 && maße.leiste <= 480 && maße.spalten === 2, JSON.stringify(maße) + ' ' + m.raus.slice(0, 2).join('; '));
    await k.close();
  }

  // 5. Vollbild öffnen und schließen auf 390 und 1280 px: „Fertig“, Esc und Zurück
  for (const breite of [390, 1280]) {
    const { k, p } = await seite(b, { viewport: { width: breite, height: breite === 390 ? 844 : 800 }, colorScheme: 'light' }, '?lage=klar');
    const funde = [];
    for (const [id, wurzel, auf, fertig, klasse] of [['graphs', '#graphs', '.mg-btn-voll', '.mg-vb-fertig', 'mg-vollbild'], ['karten', '#karte', '.wk-voll', '.wk-vb-fertig', 'wk-vollbild'], ['radsat', '#karte', '.wk-voll', '.wk-vb-fertig', 'wk-vollbild']]) {
      await reiter(p, id);
      const offen = () => p.evaluate(([w, kl]) => { const e = document.querySelector(w), q = e.getBoundingClientRect(); return e.classList.contains(kl) && q.left <= 0 && q.top <= 0 && q.right >= window.innerWidth && q.bottom >= window.innerHeight; }, [wurzel, klasse]);
      const zu = () => p.evaluate(([w, kl]) => !document.querySelector(w).classList.contains(kl), [wurzel, klasse]);
      const oeffnen = async () => { await p.locator(`${wurzel} ${auf}`).first().click(); await p.waitForTimeout(700); };
      await oeffnen();
      if (!await offen()) { funde.push(`${id}: Blatt füllt den Bildschirm nicht`); continue; }
      // liegt wirklich oben? Punkt in der Mitte der Kopfzeile der App muss zum Blatt gehören
      const oben = await p.evaluate(w => { const e = document.elementFromPoint(window.innerWidth / 2, 30); return !!(e && e.closest(w)); }, wurzel);
      if (!oben) funde.push(`${id}: Kopfzeile der App liegt über dem Blatt`);
      if (breite === 390) await p.screenshot({ path: path.join(AUS, `${id}-iphone-vollbild.png`) });
      await p.locator(`${wurzel} ${fertig}`).click(); await p.waitForTimeout(500);
      if (!await zu()) funde.push(`${id}: „Fertig“ schließt nicht`);
      await oeffnen(); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      if (!await zu()) funde.push(`${id}: Esc schließt nicht`);
      await oeffnen(); await p.goBack().catch(() => { }); await p.waitForTimeout(700);
      if (!await zu()) funde.push(`${id}: Zurück schließt nicht`);
      if (!await p.evaluate(i => !document.querySelector('#tab-' + i).hidden, id)) funde.push(`${id}: nach Zurück nicht mehr im Reiter`);
    }
    melde(`Vollbild auf ${breite} px (Graphs, Karten, Rad/Sat): füllt den Bildschirm, „Fertig“, Esc und Zurück schließen`, !funde.length && !p.fehler.length, funde.concat(p.fehler).join(' | '));
    await k.close();
  }

  // 6. Diagramm und Karte: Zeilen und Ebenen wie im Konfigurator, Radar nie über Zoomstufe 7
  {
    const { k, p } = await seite(b, { colorScheme: 'light' }, '?lage=klar');
    const radar = [];
    p.on('request', r => { const m = /rainviewer\.com\/.*\/256\/(\d+)\//.exec(r.url()); if (m) radar.push(+m[1]); });
    await reiter(p, 'graphs');
    const zeilen = await p.evaluate(() => [...document.querySelectorAll('#graphs .mg-wrap *')].filter(e => e.getClientRects().length).map(e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('')).filter(t => /^(Temperatur|Sonnenschein|Bewölkung|Niederschlag|Wind)$/.test(t)));
    melde('Graphs: Zeilen Temperatur, Sonnenschein, Bewölkung, Niederschlag, Wind in dieser Reihenfolge', [...new Set(zeilen)].join(',') === 'Temperatur,Sonnenschein,Bewölkung,Niederschlag,Wind', [...new Set(zeilen)].join(', '));
    await reiter(p, 'karten');
    const ebenen = async () => p.evaluate(() => [...document.querySelectorAll('#karte [data-ebene]')].filter(e => e.getClientRects().length).map(e => e.dataset.ebene));
    const eK = await ebenen();
    await reiter(p, 'radsat');
    const eR = await ebenen();
    for (let i = 0; i < 5; i++) { await p.locator('#karte [data-zoom="1"]').click().catch(() => { }); await p.waitForTimeout(900); }
    await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(AUS, 'radsat-iphone-hineingezoomt.png') });
    melde('Karten: nur die gewählten Ebenen (Niederschlag, Bewölkung)', eK.slice().sort().join(',') === 'regen,wolken', 'sichtbar: ' + eK.join(', '));
    melde('Rad/Sat: Ebenen Radar, Satellit Farbe, Infrarot, Satellit + Regen', ['radar'].every(x => eR.includes(x)) && eR.length >= 4, 'sichtbar: ' + eR.join(', '));
    melde('Radar zoomt nicht über Stufe 7 hinaus', radar.length > 0 && Math.max(...radar) <= 7, radar.length ? 'angefragte Radar-Stufen: ' + [...new Set(radar)].sort().join(', ') + ' (nach 5 × Hineinzoomen)' : 'keine Radar-Kacheln angefragt');
    await k.close();
  }

  // 7. Offline: einmal mit Netz laden (Service Worker füllt den Speicher), dann ohne Netz neu laden und jeden Reiter öffnen
  {
    const k = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
    const p = await k.newPage(); const fehler = [];
    p.on('pageerror', e => { if (!/ResizeObserver loop/.test(e.message)) fehler.push(e.message); });
    await p.goto(ADRESSE, { waitUntil: 'networkidle' });
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForTimeout(4000);
    await k.setOffline(true);
    await p.reload({ waitUntil: 'load' }).catch(e => fehler.push('Neuladen ohne Netz: ' + e.message));
    await p.waitForTimeout(2500);
    const funde = [];
    if (!await p.evaluate(() => !!window.Ikon && !!window.WetterSymbol && !!document.querySelector('#leiste .tab'))) funde.push('Hülle kommt nicht aus dem Speicher');
    for (const id of REITER) {
      await p.click(`[data-tab="${id}"]`).catch(e => funde.push(id + ': Klick ' + e.message.slice(0, 60)));
      await p.waitForTimeout(2500);
      await p.screenshot({ path: path.join(AUS, `${id}-iphone-offline.png`) });
      const text = await p.evaluate(i => document.querySelector('#tab-' + i).innerText.trim().length, id);
      if (text < 20) funde.push(`${id}: bleibt leer`);
    }
    const standZeile = await p.evaluate(() => document.body.innerText.includes('Offline · Stand'));
    await p.click('[data-tab="wetter"]'); await p.waitForTimeout(800);
    if (!await p.evaluate(() => document.body.innerText.includes('Offline · Stand'))) funde.push('Hinweis „Offline · Stand …“ fehlt auf der Startseite');
    melde('Offline: Hülle aus dem Service Worker, jeder Reiter zeigt Inhalt oder Hinweis, kein Absturz', !funde.length && !fehler.length, funde.concat(fehler).join(' | ') || (standZeile ? '' : ''));
    await k.close();
  }
  await b.close();

  // 8. Bausteine unverändert (Dateien aus dem Paket bzw. aus „WetterPro Nachbauten/gemeinsam“ und „Kamera Konfigurator/src“)
  {
    const gleich = (a, b) => fs.existsSync(a) && fs.existsSync(b) && fs.readFileSync(a).equals(fs.readFileSync(b));
    const paket = process.env.PAKET || '', gem = path.join(WURZEL, '..', 'WetterPro Nachbauten', 'gemeinsam'), kk = path.join(WURZEL, '..', 'Kamera Konfigurator', 'src');
    const funde = [];
    for (const d of ['wpkarte.js', 'wpkarte.css']) if (!gleich(path.join(WURZEL, d), path.join(gem, d))) funde.push(d);
    for (const d of ['ks-symbole.js', 'ks-engine.js', 'ks-studio.js', 'ks-studio.css']) if (!gleich(path.join(WURZEL, 'lib', 'kamera-studio', d), path.join(kk, d))) funde.push(d);
    if (paket) for (const d of ['meteogramm.js', 'meteogramm.css', 'bausteine-einbau.js', 'symbole.js', 'ikonen.js', 'tokens.css', 'base.css', 'manifest.json', 'kamera-studio.json']) if (!gleich(path.join(WURZEL, d), path.join(paket, d))) funde.push(d);
    melde('Bausteine unverändert' + (paket ? ' (mit Projektpaket verglichen)' : ' (ohne Projektpaket: nur Karte und Kamera-Studio verglichen)'), !funde.length, funde.join(', '));
  }

  const nein = ergebnis.filter(e => !e.ok).length;
  console.log(`\nErgebnis: ${ergebnis.length - nein} ja, ${nein} nein`);
  process.exit(nein ? 1 : 0);
})().catch(e => { console.error('Abbruch: ' + e.stack); process.exit(2); });
