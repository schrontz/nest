// Unterwegs: Restaurants neben den Ausflügen, Vorschlag im Wechsel, Essensplan, Google Maps.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const http = require('http');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
const BASIS = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1]);
const a = (id, name, mehr = {}) => ({ id, name, adresse: null, tags: [], notiz: null, datum: null, uebersprungen_woche: null, art: 'ausflug', maps_url: null, fazit: null,
  household_id: 'h1', created_by: 'u1', created_at: '2026-12-0' + (1 + id.charCodeAt(0) % 9) + 'T10:00:00Z', ...mehr });
const R = { art: 'restaurant' };
// Woche ab Mo 04.01.2027: Ausflug dran. Woche ab Mo 11.01.: Restaurant dran.
const VOLL = [a('a', 'Palmengarten', { tags: ['Draußen'] }), a('c', 'Zoo', { tags: ['Draußen'] }),
  a('r', 'Da Mario', { ...R, created_by: 'u2', notiz: 'Beste Pizza?', adresse: 'Musterstr. 3, 60311 Frankfurt' }), a('s', 'Ramen-Bar', R),
  a('w', 'Taverna Olympia', { ...R, datum: '2026-12-20' }), a('v', 'Museum', { datum: '2026-12-19' })];
let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
const server = http.createServer((q, r) => {
  const f = path.join('/tmp/nest-test', decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); });
}).listen(0, '127.0.0.1');
(async () => {
  if (!server.listening) await new Promise(r => server.once('listening', r));
  const URL0 = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-proxy-server'] });
  const errors = [];
  async function seite(items, { zeit = '2027-01-07T10:00:00', query = '', plan = [], extra = '', breite = 320 } = {}) {
    const ctx = await browser.newContext({ viewport: { width: breite, height: 760 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.clock.install({ time: new Date(zeit) });
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_|Failed to load|404/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
    page.dialoge = []; page.antwort = true;
    page.on('dialog', d => { page.dialoge.push(d.message()); page.antwort ? d.accept() : d.dismiss(); });
    // Server-Funktion maps-link nachgestellt
    const body = BASIS.replace("storage: { from:", `functions: { invoke: async (n, o) => { window.__maps.push(o.body.url); await new Promise(r => setTimeout(r, window.__mapsWarten || 0));
        return window.__mapsFehler ? { data:null, error:{ message:'kaputt' } } : { data: window.__ort, error:null }; } },
      storage: { from:`) + `\nwindow.__maps = []; window.__ort = { name:'XiaoLongKan Hotpot Restaurant', adresse:'Kaiserstraße 81, 60329 Frankfurt am Main' };
      window.__db.ausfluege = ${JSON.stringify(items)}; window.__db.meal_plan = ${JSON.stringify(plan)};${extra}`;
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body }));
    await page.goto(URL0 + query);
    await page.waitForTimeout(900);
    return page;
  }
  const w = (p, ms = 250) => p.waitForTimeout(ms);
  const texte = (p, sel) => p.$$eval(sel, e => e.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const start = async p => await p.isVisible('#start-ausflug') ? { kopf: (await texte(p, '#start-ausflug > small'))[0], namen: await texte(p, '#start-ausflug b'), knoepfe: await texte(p, '#start-ausflug button:not(.ausflug-lust)') } : null;
  const klick = (p, sel, text) => p.locator(sel, { hasText: text }).first().click().then(() => w(p));
  const db = (p, id) => p.evaluate(i => window.__db.ausfluege.find(x => x.id === i), id);
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const essen = (p, d) => texte(p, `#meal-plan-list li[data-datum="${d}"] .essen-platz[data-mahlzeit="abend"] .essen-eintrag`);
  const meal = (id, datum, text, mehr = {}) => ({ id, household_id: 'h1', datum, mahlzeit: 'abend', text, fuer: null, rest_von: null, ...mehr });

  console.log('=== Vorschlag im Wechsel ===');
  let p = await seite(VOLL);
  let s = await start(p);
  check('Woche 1: Ausflug', [s.kopf, ['Palmengarten', 'Zoo'].includes(s.namen[0]), s.knoepfe], ['Idee fürs Wochenende', true, ['Machen wir', 'Andere Idee', '+ Restaurant dazu', 'Diese Woche nicht']]);
  await p.close();
  p = await seite(VOLL, { zeit: '2027-01-14T10:00:00' });
  s = await start(p);
  check('Woche 2: Restaurant', [s.kopf, /^🍽️ (Da Mario|Ramen-Bar)$/.test(s.namen[0]), s.knoepfe], ['Diese Woche: mal essen gehen?', true, ['Machen wir', 'Andere Idee', '+ Ausflug dazu', 'Diese Woche nicht']]);
  check('Kein Überlauf', await ueberlauf(p), false);
  await p.close();
  const arten = [];
  for (const t of ['2027-01-21', '2027-01-28', '2027-02-04']) { p = await seite(VOLL, { zeit: t + 'T10:00:00' }); arten.push((await start(p)).kopf[0]); await p.close(); }
  check('Danach geht es abwechselnd weiter', arten, ['I', 'D', 'I']);
  p = await seite(VOLL.filter(x => x.art === 'ausflug'), { zeit: '2027-01-14T10:00:00' });
  s = await start(p);
  check('Restaurant dran, aber keins da: Ausflug, ohne „dazu“', [s.kopf, s.knoepfe], ['Idee fürs Wochenende', ['Machen wir', 'Andere Idee', 'Diese Woche nicht']]);
  await p.close();

  console.log('\n=== Doppelpack ===');
  p = await seite(VOLL, { zeit: '2027-01-14T10:00:00' });
  await klick(p, '#start-ausflug button', '+ Ausflug dazu');
  s = await start(p);
  check('Erst der Ausflug, dann das Essen', [s.kopf, s.namen.length, s.namen[1].startsWith('🍽️'), s.knoepfe], ['Euer Plan fürs Wochenende', 2, true, ['Machen wir', 'Andere Idee', 'Ohne Ausflug', 'Diese Woche nicht']]);
  check('Kein Überlauf (Doppelpack)', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/unterwegs_start.png' });
  await klick(p, '#start-ausflug button', 'Ohne Ausflug');
  check('Wieder nur das Restaurant', (await start(p)).namen.length, 1);
  await klick(p, '#start-ausflug button', '+ Ausflug dazu');
  const vorher = (await start(p)).namen;
  await klick(p, '#start-ausflug button', 'Andere Idee');
  s = await start(p);
  check('„Andere Idee“ tauscht beide', [s.namen.length, s.namen.some(n => vorher.includes(n)), s.knoepfe.includes('Andere Idee')], [2, false, false]);
  await klick(p, '#start-ausflug button', 'Machen wir');
  check('Karte nennt beide', / und /.test(await p.textContent('#ausflug-planen-name')), true);
  await p.click('#ausflug-planen-los'); await w(p);
  check('Beide am selben Samstag', await p.evaluate(() => window.__db.ausfluege.filter(x => x.datum === '2027-01-16').map(x => x.art).sort()), ['ausflug', 'restaurant']);
  check('Vorschlag weg', await start(p), null);
  await p.close();

  console.log('\n=== Essensplan ===');
  p = await seite(VOLL, { zeit: '2027-01-14T10:00:00', plan: [meal('m1', '2027-01-16', 'Ofengemüse'), meal('m2', '2027-01-17', 'Suppe'), { ...meal('m3', '2027-01-16', 'Brot'), mahlzeit: 'mittag' }] });
  await p.click('#kachel-ausfluege'); await w(p);
  const plane = async (id, tag) => { await p.click(`.ausflug[data-id=${id}] button.ausflug-aktion`); await w(p); await klick(p, '#ausflug-tage button', tag); await p.click('#ausflug-planen-los'); await w(p); };
  p.antwort = false;
  await plane('r', 'Sa 16.01.');
  check('Belegter Abend: Rückfrage', p.dialoge, ['Am Sa 16.01. abends steht im Essensplan schon „Ofengemüse“. Durch „Da Mario“ ersetzen?']);
  check('Nein: nichts geändert, Karte bleibt offen', [(await db(p, 'r')).datum, await p.evaluate(() => window.__db.meal_plan.length), await p.isVisible('#ausflug-karte'), await p.textContent('#ausflug-karte-status')], [null, 3, true, 'Dann such einen anderen Tag aus.']);
  p.antwort = true;
  await p.click('#ausflug-planen-los'); await w(p);
  check('Ja: eingeplant, nur der Abend ist weg', [(await db(p, 'r')).datum, await p.evaluate(() => window.__db.meal_plan.map(x => x.id))], ['2027-01-16', ['m2', 'm3']]);
  await p.evaluate(() => showTab('essen')); await w(p);
  check('Steht im Essensplan', await essen(p, '2027-01-16'), ['🍽️ Da Mario Essen gehen']);
  check('„+“ für weitere Einträge ist da', await p.$$eval('#meal-plan-list li[data-datum="2027-01-16"] .essen-platz[data-mahlzeit="abend"] .essen-plus', e => e.length), 1);
  await p.locator('#meal-plan-list li[data-datum="2027-01-16"]').scrollIntoViewIfNeeded();
  await p.screenshot({ path: '/tmp/unterwegs_essen.png' });
  p.dialoge.length = 0;
  await p.click('#meal-plan-list li[data-datum="2027-01-16"] .essen-platz[data-mahlzeit="abend"] .essen-eintrag'); await w(p);
  check('Tipp öffnet den Termin', [await p.isVisible('#ausflug-karte'), await p.isVisible('#ausflug-termin-weg')], [true, true]);
  await p.click('#ausflug-planen-los'); await w(p);
  check('Gleicher Tag: keine Rückfrage', p.dialoge, []);
  await p.click('#meal-plan-list li[data-datum="2027-01-16"] .essen-platz[data-mahlzeit="abend"] .essen-eintrag'); await w(p);
  await klick(p, '#ausflug-tage button', 'So 17.01.'); await p.click('#ausflug-planen-los'); await w(p);
  check('Verschoben: zieht im Essensplan mit um', [await essen(p, '2027-01-16'), await essen(p, '2027-01-17')], [[], ['🍽️ Da Mario Essen gehen']]);
  await p.click('#meal-plan-list li[data-datum="2027-01-16"] .essen-platz[data-mahlzeit="abend"] .essen-leer'); await w(p);
  await p.fill('#meal-text-neu', 'Halb getippt');
  await p.evaluate(() => { window.__db.ausfluege.find(x => x.id === 's').datum = '2027-01-15'; return loadAusfluege(); }); await w(p);
  check('Änderung vom anderen Handy löscht nichts Getipptes', await p.inputValue('#meal-text-neu'), 'Halb getippt');
  await p.evaluate(() => cancelEditMeal()); await w(p);
  check('Danach ist sie da', await essen(p, '2027-01-15'), ['🍽️ Ramen-Bar Essen gehen']);
  await p.close();
  p = await seite([a('r', 'Da Mario', { ...R, datum: '2027-01-14' })], { zeit: '2027-01-14T10:00:00', plan: [meal('m1', '2027-01-14', 'Reste')] });
  check('Essen-Kachel nennt das Restaurant', await texte(p, '#kachel-info-essen span'), ['Abend: 🍽️ Da Mario']);
  await p.close();
  p = await seite([a('g', 'Sauna', { datum: '2027-01-16' })], { zeit: '2027-01-14T10:00:00' });
  await p.click('#kachel-essen'); await w(p);
  check('Ausflüge stehen nicht im Essensplan', await essen(p, '2027-01-16'), []);
  await p.close();

  console.log('\n=== Übersicht und „Wieder hin?“ ===');
  p = await seite(VOLL);
  check('Kachel heißt Unterwegs', await p.textContent('#kachel-ausfluege .kachel-name'), 'Unterwegs');
  await p.click('#kachel-ausfluege'); await w(p);
  const namen = () => texte(p, '#ausfluege-liste .ausflug-name');
  check('Alle: beides', await namen(), ['Palmengarten', 'Zoo', 'Da Mario', 'Ramen-Bar']);
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Restaurants');
  check('Nur Restaurants', await namen(), ['Da Mario', 'Ramen-Bar']);
  await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  check('Neue Idee übernimmt den Filter, ohne Ausflugs-Tags', [await p.$eval('#ausflug-art .aktiv', e => e.dataset.wert), await texte(p, '#ausflug-tags button')], ['restaurant', ['+ Neu']]);
  await p.goBack(); await w(p);
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Ausflüge');
  check('Nur Ausflüge, mit ihren Tags', [await namen(), (await texte(p, '#ausfluege-liste .ausflug-pille')).slice(3)], [['Palmengarten', 'Zoo'], ['Draußen']]);
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Alle');
  await p.click('.ausflug-waren'); await w(p);
  check('„Wieder hin?“ nur bei Restaurants', [await p.$$eval('.ausflug-fazit', e => e.length), await p.$$eval('.ausflug[data-id=w] .ausflug-fazit button', e => e.length)], [1, 2]);
  await klick(p, '.ausflug[data-id=w] .ausflug-pille', 'Ja');
  check('❤️ gespeichert', (await db(p, 'w')).fazit, 'ja');
  await p.locator('.ausflug[data-id=w]').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/unterwegs_liste.png' });
  await klick(p, '.ausflug[data-id=w] .ausflug-pille', 'Ja');
  check('Zweiter Tipp nimmt es zurück', (await db(p, 'w')).fazit, null);
  check('Kein Überlauf (Liste)', await ueberlauf(p), false);
  await p.close();
  for (const [fazit, datum, da] of [['ja', '2026-10-01', true], ['ja', '2026-12-01', false], ['nein', '2026-10-01', false], [null, '2026-10-01', false]]) {
    p = await seite([a('w', 'Taverna Olympia', { ...R, datum, fazit })], { zeit: '2027-01-14T10:00:00' });
    check(`Fazit ${fazit}, zuletzt ${datum}: ${da ? 'wird' : 'wird nicht'} vorgeschlagen`, !!(await start(p)), da);
    if (da) {
      check('… mit „zuletzt im Oktober“', (await texte(p, '#start-ausflug > small'))[1], '❤️ zuletzt im Oktober');
      await klick(p, '#start-ausflug button', 'Machen wir');
      check('… neuer Termin, ohne „Doch nicht“', [await p.isVisible('#ausflug-termin-weg'), await p.textContent('#ausflug-planen-los')], [false, 'Am Sa 16.01. einplanen']);
      await p.goBack(); await w(p); await klick(p, '#start-ausflug button', 'Diese Woche nicht');
      check('… „Diese Woche nicht“ gilt auch dafür', [await start(p), (await db(p, 'w')).datum], [null, datum]);
    }
    await p.close();
  }

  console.log('\n=== Teilen aus Google Maps (Android) ===');
  const LINK = 'https://maps.app.goo.gl/o8b9DLYztSgttuUZ7';
  const geteilt = o => '?' + new URLSearchParams(Object.fromEntries(Object.entries(o).map(([k, v]) => ['geteilt_' + k, v])));
  const formular = p => p.evaluate(() => ({ name: document.getElementById('ausflug-name').value, adresse: document.getElementById('ausflug-adresse').value, notiz: document.getElementById('ausflug-notiz').value, art: document.querySelector('#ausflug-art .aktiv').dataset.wert, status: document.getElementById('ausflug-maps-status').textContent }));
  p = await seite(VOLL, { query: geteilt({ text: `XiaoLongKan\n${LINK}?g_st=aw` }) });
  check('Karte ausgefüllt, Restaurant erkannt', [await p.isVisible('#ausflug-karte'), await formular(p)], [true, { name: 'XiaoLongKan Hotpot Restaurant', adresse: 'Kaiserstraße 81, 60329 Frankfurt am Main', notiz: '', art: 'restaurant', status: '📍 Aus Google Maps übernommen, bitte kurz prüfen.' }]);
  check('Nur der Link geht an den Server, Adresszeile sauber', [await p.evaluate(() => window.__maps), new URL(p.url()).search], [[LINK], '']);
  check('Kein Überlauf (Karte)', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/unterwegs_karte.png' });
  await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  const neu = await p.evaluate(() => window.__db.ausfluege.find(x => /Hotpot/.test(x.name)));
  check('Gespeichert mit Link und Sorte', [neu.art, neu.maps_url, neu.tags, neu.household_id], ['restaurant', LINK, [], 'h1']);
  check('„Karte“ öffnet genau diesen Ort', await p.$eval(`.ausflug[data-id=${neu.id}] a`, e => e.href), LINK);
  await p.evaluate(id => setzeAusflugDatum(id, '2027-01-09'), neu.id); await w(p);
  check('Kalender: Name und Adresse als Ort, Link in der Beschreibung', await p.$eval(`.ausflug[data-id=${neu.id}] a:last-of-type`, e => { const q = new URL(e.href).searchParams; return [q.get('location'), q.get('details')]; }), ['XiaoLongKan Hotpot Restaurant, Kaiserstraße 81, 60329 Frankfurt am Main', LINK]);
  await p.goBack(); await w(p);
  check('Zurück führt zum Start', await p.isVisible('#start-view'), true);
  await p.reload(); await w(p, 900);
  check('Neuladen öffnet nichts erneut', await p.isVisible('#ausflug-karte'), false);
  await p.close();
  p = await seite(VOLL, { query: geteilt({ titel: 'Lohrberg', text: LINK }), extra: 'window.__mapsFehler = true;' });
  check('Funktion kaputt: Name aus dem Titel, Link gemerkt', await formular(p), { name: 'Lohrberg', adresse: '', notiz: '', art: 'ausflug', status: '📍 Link gemerkt. Name und Adresse bitte selbst eintragen.' });
  await p.close();
  p = await seite(VOLL, { query: geteilt({ titel: 'Lichterfest', url: 'https://www.frankfurt.de/lichterfest' }) });
  check('Andere Webseite: Idee mit Link in der Notiz', [await formular(p), await p.evaluate(() => window.__maps.length)], [{ name: 'Lichterfest', adresse: '', notiz: 'https://www.frankfurt.de/lichterfest', art: 'ausflug', status: '' }, 0]);
  await p.close();
  p = await seite(VOLL, { query: geteilt({ text: LINK }), extra: 'window.__mapsWarten = 1500;' });
  await p.fill('#ausflug-name', 'Mein Name'); await p.click('#ausflug-art [data-wert=ausflug]'); await w(p, 1500);
  check('Selbst Getipptes und Gewähltes bleibt', [(await formular(p)).name, (await formular(p)).art, (await formular(p)).adresse], ['Mein Name', 'ausflug', 'Kaiserstraße 81, 60329 Frankfurt am Main']);
  await p.close();
  p = await seite(VOLL, { query: geteilt({ text: LINK }), extra: 'window.__mapsWarten = 1500;' });
  await p.goBack(); await w(p); await p.click('#tab-ausfluege .add-toggle-card'); await w(p, 1500);
  check('Späte Antwort landet nicht in der nächsten Karte', [(await formular(p)).name, (await formular(p)).adresse], ['', '']);
  await p.close();

  console.log('\n=== Einfügen (iPhone) ===');
  const ablage = text => `Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => { ${text === null ? "throw new Error('abgelehnt')" : `return ${JSON.stringify(text)}`} } } });`;
  p = await seite(VOLL, { extra: ablage(LINK) });
  await p.click('#kachel-ausfluege'); await w(p); await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  await p.click('#ausflug-maps-knopf'); await w(p);
  check('Ein Tipp füllt die Karte', [(await formular(p)).name, await p.isVisible('#ausflug-maps-feld')], ['XiaoLongKan Hotpot Restaurant', false]);
  await p.close();
  const SUCHE = 'https://share.google/0CzQERj5ZvKD5Lc';
  p = await seite(VOLL, { extra: ablage(SUCHE) + "window.__ort = { name:'XiaoLongKan Hotpot', adresse:'' };" });
  await p.click('#kachel-ausfluege'); await w(p); await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  await p.click('#ausflug-maps-knopf'); await w(p);
  s = await formular(p);
  check('Link aus der Google-Suche: Name da, Hinweis zur Adresse', [s.name, s.adresse, s.notiz, s.art, s.status.startsWith('Der Link kommt aus der Google-Suche')], ['XiaoLongKan Hotpot', '', '', 'restaurant', true]);
  await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  check('„Karte“ sucht dann nach dem Namen', await p.evaluate(() => { const x = window.__db.ausfluege.find(x => /Hotpot/.test(x.name)); return [x.maps_url, new URL(ausflugKartenLink(x)).searchParams.get('query')]; }), [null, 'XiaoLongKan Hotpot']);
  await p.close();
  p = await seite(VOLL, { extra: ablage(SUCHE) + "window.__ort = { link:'https://www.xiaolongkan.de/' };" });
  await p.click('#kachel-ausfluege'); await w(p); await p.click('.ausflug[data-id=s] .ausflug-name'); await w(p);
  await p.click('#ausflug-maps-knopf'); await w(p);
  s = await formular(p);
  check('Suchlink auf eine Webseite: landet in der Notiz, Name bleibt', [s.name, s.notiz], ['Ramen-Bar', 'https://www.xiaolongkan.de/']);
  await p.close();
  p = await seite(VOLL, { extra: ablage('https://www.example.org/x') });
  await p.click('#kachel-ausfluege'); await w(p); await p.click('.ausflug[data-id=s] .ausflug-name'); await w(p);
  await p.click('#ausflug-maps-knopf'); await w(p);
  check('Fremder Link in der Zwischenablage: klare Ansage', (await formular(p)).status.startsWith('Der kopierte Link ist nicht aus Google Maps.'), true);
  await p.fill('#ausflug-maps-feld', 'https://www.example.org/x'); await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  check('Fremder Link im Feld geht beim Speichern nicht verloren', (await db(p, 's')).notiz, 'https://www.example.org/x');
  await p.close();
  p = await seite(VOLL, { extra: ablage(LINK) + 'window.__mapsWarten = 800;' });
  await p.click('#kachel-ausfluege'); await w(p); await p.click('.ausflug[data-id=s] .ausflug-name'); await w(p);
  await p.click('#ausflug-maps-knopf'); await w(p, 50);
  await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern'); await w(p, 1000);
  s = await db(p, 's');
  check('Sofort gespeichert: wartet auf die Adresse', [s.name, s.adresse, s.maps_url, await p.isVisible('#ausflug-karte')], ['Ramen-Bar', 'Kaiserstraße 81, 60329 Frankfurt am Main', LINK, false]);
  await p.close();
  p = await seite(VOLL, { extra: ablage(null) });
  await p.click('#kachel-ausfluege'); await w(p); await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  await p.click('#ausflug-maps-knopf'); await w(p);
  check('Zwischenablage gesperrt: Feld erscheint', [await p.isVisible('#ausflug-maps-feld'), (await formular(p)).status.startsWith('In Google Maps')], [true, true]);
  await p.fill('#ausflug-maps-feld', LINK); await w(p);
  check('Von Hand eingefügt klappt auch', [(await formular(p)).name, await p.isVisible('#ausflug-maps-feld')], ['XiaoLongKan Hotpot Restaurant', false]);
  await p.close();

  console.log('\nJS-Fehler: ' + (errors.length ? errors.join('\n') : 'keine'));
  if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
  await browser.close(); server.close();
})();
