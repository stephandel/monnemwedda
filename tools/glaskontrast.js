#!/usr/bin/env node
/* tools/glaskontrast.js – Kontrast jeder Textzeile der Startseite gegen den echten Hintergrund, je Wetterlage, Gerät hell und dunkel.
   Aufruf:  NODE_PATH=<Ordner mit playwright>/node_modules node tools/glaskontrast.js [Adresse]
            (Adresse Standard http://127.0.0.1:8471/, vorher im Projektordner  python3 -m http.server 8471  starten)
   So wird gemessen: Seite stückweise rollen (je eine halbe Fensterhöhe), Textzeilen mit Farbe sammeln, dann ein Foto mit unsichtbarem
   Text (= echter Hintergrund, auch Kachel-Schatten unter dem Kopf) und jeden Pixel des Zeilenkastens mit der Textfarbe vergleichen.
   Gewertet wird je Zeile der Wert, den 98 % der Pixel erreichen: Playwright-WebKit zeichnet die Glas-Unschärfe nicht, einzelne
   scharfe Schneeflocken oder Sterne hinter dem Glas wären sonst Fehlalarme (Safari verwischt sie).
   Die Warn-Antwort von Bright Sky wird durch eine erfundene Warnung der Stufe 2 ersetzt, damit die Warn-Kachel mitgemessen wird.
   Exit-Code 1, wenn eine Zeile unter 4,5:1 liegt. */
'use strict';
const { webkit } = require('playwright');

const ADRESSE = process.argv[2] || 'http://127.0.0.1:8471/';
const LAGEN = ['klar', 'daemmerung', 'bewoelkt', 'nebel', 'regen', 'gewitter', 'schnee', 'nacht'];
const H = 874;

function warnung() {
  const jetzt = Date.now();
  return { alerts: [{ id: 2, severity: 'moderate', event_de: 'TEST', headline_de: 'Amtliche WARNUNG vor STURMBÖEN',
    onset: new Date(jetzt - 1800e3).toISOString(), expires: new Date(jetzt + 26 * 3600e3).toISOString() }] };
}

// Im Browser: sichtbare Textzeilen mit Farbe (RGBA); Kopf und Pille nur ungescrollt (gescrollt läge dort scharfer Inhalt dahinter)
function zeilen(gerollt) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = f => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = f; cx.fillRect(0, 0, 1, 1); return Array.from(cx.getImageData(0, 0, 1, 1).data); };
  const aus = [], gang = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = gang.nextNode())) {
    if (!n.textContent.trim()) continue;
    const e = n.parentElement;
    if (!e || e.closest('svg, [hidden], [inert], .nur-vorleser, .leaflet-container, [aria-hidden="true"]')) continue;
    if (gerollt && e.closest('#kopf, #leiste')) continue;
    const s = getComputedStyle(e), eq = e.getBoundingClientRect();
    if (s.visibility === 'hidden' || s.display === 'none' || eq.width < 3 || eq.height < 3) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const q of r.getClientRects()) {
      if (q.width < 3 || q.height < 3 || q.top < 0 || q.bottom > innerHeight || q.left < 0 || q.right > innerWidth) continue;
      const punkte = [[q.left + q.width / 2, q.top + q.height / 2], [q.left + 1, q.top + 1], [q.right - 1, q.top + 1], [q.left + 1, q.bottom - 1], [q.right - 1, q.bottom - 1]];
      if (!punkte.every(([x, y]) => { const o = document.elementFromPoint(x, y); return o && (o === e || e.contains(o) || o.contains(e) || o.closest('.kachel, .glas') === e.closest('.kachel, .glas')); })) continue;
      aus.push({ x: q.left, y: q.top, w: q.width, h: q.height, farbe: rgba(s.color), wo: String(e.className || e.tagName), text: n.textContent.trim().slice(0, 30) });
    }
  }
  return aus;
}
// Im Browser: Foto auf eine Leinwand legen, je Zeile den Kontrast, den 98 % der Pixel erreichen
function messen([png, kaesten]) {
  return new Promise(fertig => {
    const bild = new Image();
    bild.onload = () => {
      const cv = document.createElement('canvas'); cv.width = bild.width; cv.height = bild.height;
      const cx = cv.getContext('2d'); cx.drawImage(bild, 0, 0);
      const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
      const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      fertig(kaesten.map(k => {
        const [r, g, b, a255] = k.farbe, a = a255 / 255;
        const d = cx.getImageData(Math.floor(k.x), Math.floor(k.y), Math.ceil(k.w), Math.ceil(k.h)).data, werte = [];
        for (let i = 0; i < d.length; i += 4) {
          const lb = lum(d[i], d[i + 1], d[i + 2]);
          const lt = lum(a * r + (1 - a) * d[i], a * g + (1 - a) * d[i + 1], a * b + (1 - a) * d[i + 2]);
          werte.push((Math.max(lb, lt) + 0.05) / (Math.min(lb, lt) + 0.05));
        }
        werte.sort((x, y) => x - y);
        return { wo: k.wo, text: k.text, y: Math.round(k.y), kontrast: Math.round(werte[Math.floor(werte.length * 0.02)] * 100) / 100 };
      }));
    };
    bild.src = 'data:image/png;base64,' + png;
  });
}

(async () => {
  const b = await webkit.launch();
  let schlecht = 0;
  for (const schema of ['light', 'dark']) {
    for (const lage of LAGEN) {
      const k = await b.newContext({ viewport: { width: 402, height: H }, colorScheme: schema, serviceWorkers: 'block' });
      const p = await k.newPage();
      await p.route(/api\.brightsky\.dev\/alerts/, r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(warnung()) }));
      await p.goto(ADRESSE + '?lage=' + lage, { waitUntil: 'networkidle', timeout: 60000 });
      await p.waitForSelector('.warnung', { timeout: 15000 });
      await p.waitForTimeout(2000);
      const hoch = await p.evaluate(() => document.documentElement.scrollHeight);
      let min = { kontrast: 99 };
      for (let y = 0; ; y += H / 2) {
        await p.evaluate(y => window.scrollTo(0, y), y); await p.waitForTimeout(300);
        const kaesten = await p.evaluate(zeilen, y > 0);
        const st = await p.addStyleTag({ content: '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; }' });
        await p.waitForTimeout(150);
        const png = (await p.screenshot()).toString('base64');
        await st.evaluate(e => e.remove());
        for (const w of await p.evaluate(messen, [png, kaesten])) if (w.kontrast < min.kontrast) min = Object.assign(w, { gerollt: y });
        if (y + H >= hoch) break;
      }
      const ok = min.kontrast >= 4.5; if (!ok) schlecht++;
      console.log((ok ? 'ja   ' : 'NEIN ') + `${lage} · Gerät ${schema === 'light' ? 'hell' : 'dunkel'}: schlechteste Zeile ${min.kontrast.toFixed(2)}:1 (${min.wo} „${min.text}“, ${min.y} px vom oberen Rand, gerollt ${min.gerollt} px)`);
      await k.close();
    }
  }
  await b.close();
  console.log(schlecht ? `${schlecht} Fälle unter 4,5:1` : 'alle Fälle ab 4,5:1');
  process.exit(schlecht ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
