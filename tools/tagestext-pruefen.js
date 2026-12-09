#!/usr/bin/env node
/* tools/tagestext-pruefen.js – prüft die Kachel „Heute in Monnem“ (Tagestext von Claude) im Browser-Kern von Safari (Playwright WebKit).
   Aufruf:  NODE_PATH=<Ordner mit playwright>/node_modules node tools/tagestext-pruefen.js [Adresse]
            (Adresse Standard http://127.0.0.1:8471/, vorher im Projektordner  python3 -m http.server 8471  starten)
   Die Datei tagestext.json wird im Test ersetzt (kein Aufruf von Claude, keine Kosten); das Wetter kommt echt von Open-Meteo.
   Ausgabe: je Prüfpunkt eine Zeile „ja“ oder „NEIN“; Exit-Code 1 bei mindestens einem NEIN. Fotos nach pruefung/. */
'use strict';
const { webkit } = require('playwright');
const fs = require('fs');
const path = require('path');

const ADRESSE = process.argv[2] || 'http://127.0.0.1:8471/';
const AUS = path.join(__dirname, '..', 'pruefung');
const ergebnis = [];
function melde(punkt, ok, text) { ergebnis.push({ punkt, ok }); console.log((ok ? 'ja   ' : 'NEIN ') + punkt + (text ? ' – ' + text : '')); }

const HEUTE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());   // JJJJ-MM-TT wie bei Open-Meteo
const TEXT = 'Grau und nass bis zum Mittag, danach lockert es auf. Für den Weg in die Stadt reicht die Regenjacke, der Schirm darf ab drei daheim bleiben.';
const LANG = 'Der Vormittag bleibt trüb und feucht, immer wieder zieht leichter Regen durch, und mit vier Grad fühlt es sich kälter an, als es ist. ' +
  'Ab dem frühen Nachmittag wird es von Westen her heller, gegen vier zeigt sich sogar kurz die Sonne. Wer mit dem Rad unterwegs ist, hat dann Rückenwind in Richtung Neckar, ' +
  'am Abend kühlt es rasch ab und auf Brücken kann es glatt werden.';
const tt = (zusatz) => JSON.stringify(Object.assign({ datum: HEUTE, ort: 'mannheim', text: TEXT, erstellt: HEUTE + 'T04:12:00Z', modell: 'test' }, zusatz));

// Öffnet die Startseite mit einer vorgegebenen tagestext.json (inhalt = null: Datei fehlt)
async function seite(b, inhalt, opt, ortId) {
  const k = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }, opt));
  if (ortId) await k.addInitScript(id => { try { const o = { mengerschied: { id: 'mengerschied', name: 'Mengerschied', lat: 49.91667, lon: 7.5 } }[id]; localStorage.setItem('monnemwedda-ort', JSON.stringify(o)); } catch (e) { } }, ortId);
  const p = await k.newPage();
  p.fehler = [];
  p.on('pageerror', e => { if (!/ResizeObserver loop/.test(e.message)) p.fehler.push(e.message); });
  await p.route('**/tagestext.json*', r => inhalt == null ? r.fulfill({ status: 404, body: 'fehlt' }) : r.fulfill({ status: 200, contentType: 'application/json', body: inhalt }));
  await p.goto(ADRESSE + '?lage=klar', { waitUntil: 'networkidle' }).catch(e => p.fehler.push('goto ' + e.message));
  await p.waitForTimeout(1500);
  return { k, p };
}
const kachel = p => p.evaluate(() => {
  const e = document.querySelector('.tagestext');
  if (!e) return null;
  const q = e.getBoundingClientRect(), vor = e.previousElementSibling;
  const raus = [...e.querySelectorAll('*')].filter(x => { const r = x.getBoundingClientRect(); return r.right > window.innerWidth + 1 || r.right > q.right + 1; }).length;
  const klein = Math.min(...[...e.querySelectorAll('p, h2')].map(x => parseFloat(getComputedStyle(x).fontSize)));
  return { text: e.querySelector('.tt-text').textContent, html: e.querySelector('.tt-text').innerHTML, fuss: e.querySelector('.tt-fuss').textContent, kopf: e.querySelector('.kachel-kopf').textContent,
    vor: vor ? vor.className : '', raus, klein, seitlich: document.documentElement.scrollWidth > window.innerWidth, wetterDa: !!document.querySelector('.aktuell') };
});

(async () => {
  fs.mkdirSync(AUS, { recursive: true });
  const b = await webkit.launch();

  // 1. Text von heute, Ort Mannheim: Kachel steht nach „Aktuell“, nennt Claude als Verfasser; hell und dunkel fotografieren
  for (const schema of ['light', 'dark']) {
    const art = schema === 'light' ? 'hell' : 'dunkel';
    const { k, p } = await seite(b, tt(), { colorScheme: schema });
    const m = await kachel(p);
    if (m) await p.locator('.tagestext').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(AUS, `tagestext-${art}.png`) });
    melde(`Text von heute in Mannheim (${art}): Kachel mit Text, Überschrift und Hinweis auf Claude (KI), direkt nach „Aktuell“`,
      !!m && m.text === TEXT && /Heute in Monnem/i.test(m.kopf) && /Claude/.test(m.fuss) && /KI/.test(m.fuss) && /aktuell/.test(m.vor) && !m.seitlich && !m.raus && m.klein >= 11 && !p.fehler.length,
      m ? `Fuß „${m.fuss}“, kleinste Schrift ${m.klein} px${p.fehler.length ? ', Fehler: ' + p.fehler.join(' | ') : ''}` : 'Kachel fehlt');
    await k.close();
  }
  // 2. Text von gestern: keine Kachel, Wetter bleibt
  {
    const { k, p } = await seite(b, tt({ datum: '2020-01-01' }));
    const m = await kachel(p), da = await p.evaluate(() => !!document.querySelector('.aktuell'));
    melde('Alter Text (anderes Datum): keine Kachel, Wetter bleibt', !m && da && !p.fehler.length, m ? 'Kachel wird gezeigt' : (da ? '' : 'Wetter fehlt (Open-Meteo nicht erreichbar?) ') + p.fehler.join(' | '));
    await k.close();
  }
  // 3. Anderer Ort: keine Kachel
  {
    const { k, p } = await seite(b, tt(), {}, 'mengerschied');
    const m = await kachel(p), da = await p.evaluate(() => !!document.querySelector('.aktuell'));
    melde('Anderer Ort (Mengerschied): keine Kachel, Wetter bleibt', !m && da && !p.fehler.length, m ? 'Kachel wird gezeigt' : (da ? '' : 'Wetter fehlt (Open-Meteo nicht erreichbar?) ') + p.fehler.join(' | '));
    await k.close();
  }
  // 4. Datei fehlt, ist leer oder kaputt: keine Kachel, kein Skriptfehler
  for (const [name, inhalt] of [['fehlt', null], ['ist leer', '{"datum":"","ort":"mannheim","text":""}'], ['ist kaputt', '{kein json'], ['hat falschen Aufbau', '[1,2]']]) {
    const { k, p } = await seite(b, inhalt);
    const m = await kachel(p), da = await p.evaluate(() => !!document.querySelector('.aktuell'));
    melde(`Datei ${name}: keine Kachel, Wetter bleibt, kein Skriptfehler`, !m && da && !p.fehler.length, m ? 'Kachel wird gezeigt' : (da ? '' : 'Wetter fehlt (Open-Meteo nicht erreichbar?) ') + p.fehler.join(' | '));
    await k.close();
  }
  // 4b. Gestern zuletzt geöffnet, heute ohne Netz: Das gemerkte Wetter und der gemerkte Text sind von gestern, die Kachel darf nicht „heute“ sagen
  {
    const k = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const p = await k.newPage();
    await p.route('**/tagestext.json*', r => r.fulfill({ status: 200, contentType: 'application/json', body: tt() }));
    await p.goto(ADRESSE + '?lage=klar', { waitUntil: 'networkidle' });
    await p.waitForTimeout(1500);
    const vorher = await kachel(p);
    await p.clock.install({ time: new Date(Date.now() + 26 * 3600e3) });   // die Uhr des Geräts steht jetzt auf morgen
    await p.route(/open-meteo\.com|brightsky\.dev/, r => r.abort());
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(1500);
    const m = await kachel(p), da = await p.evaluate(() => !!document.querySelector('.aktuell'));
    melde('Gemerktes Wetter und gemerkter Text von gestern, ohne Netz: keine Kachel, das gemerkte Wetter bleibt', !!vorher && !m && da, !vorher ? 'Vorbereitung: Kachel fehlte schon vorher' : m ? 'Kachel von gestern wird gezeigt' : da ? '' : 'Wetter fehlt');
    await k.close();
  }
  // 5. Text mit HTML-Zeichen wird als Text gezeigt, nicht ausgeführt
  {
    const boese = 'Heute <b>fett</b> <img src=x onerror="window.gehackt=1"> & trocken.';
    const { k, p } = await seite(b, tt({ text: boese }));
    const m = await kachel(p), gehackt = await p.evaluate(() => !!window.gehackt || !!document.querySelector('.tagestext b, .tagestext img'));
    melde('HTML-Zeichen im Text bleiben Text', !!m && m.text === boese && !gehackt, m ? m.html.slice(0, 60) : 'Kachel fehlt');
    await k.close();
  }
  // 6. Langer Text bei 150 % Schrift und im Querformat: nichts ragt heraus
  for (const [name, opt, prozent] of [['150 % Schrift', {}, 150], ['Querformat 844 × 390', { viewport: { width: 844, height: 390 } }, 100], ['iPad 820 × 1180', { viewport: { width: 820, height: 1180 } }, 100]]) {
    const { k, p } = await seite(b, tt({ text: LANG }), opt);
    if (prozent !== 100) { await p.addStyleTag({ content: `html { font-size: ${prozent}% !important; }` }); await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(300); }
    const m = await kachel(p);
    if (m) await p.locator('.tagestext').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(AUS, `tagestext-lang-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`) });
    melde(`Langer Text, ${name}: nichts ragt heraus`, !!m && !m.seitlich && !m.raus, m ? (m.seitlich ? 'Seite scrollt seitlich' : m.raus + ' Elemente ragen heraus') : 'Kachel fehlt');
    await k.close();
  }
  await b.close();

  const nein = ergebnis.filter(e => !e.ok).length;
  console.log(`\nErgebnis: ${ergebnis.length - nein} ja, ${nein} nein`);
  process.exit(nein ? 1 : 0);
})().catch(e => { console.error('Abbruch: ' + e.stack); process.exit(2); });
