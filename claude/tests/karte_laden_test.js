// Artikel-Karte: Laden "wie eben" nach "Speichern & nächster" und Abteilung als Pillen (30.10.).
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
let STUB = eval(fs.readFileSync('/tmp/essen_test.js', 'utf8').match(/const STUB = (`[\s\S]*?`);/)[1]);
const L = (id, name, order) => ({ id, name, address: null, household_id: 'h1', department_order: order, image_path: null });
const it = (id, name, store, dep, menge, einheit) => ({ id, name, menge, einheit, store_id: store, department_id: dep, status: 'gekauft',
  created_by: 'u1', household_id: 'h1', priority: 'normal', created_at: '2026-10-01T10:00:00Z', gekauft_am: '2026-10-01T12:00:00Z' });
STUB = STUB.replace("stores: [{ id:'s1', name:'Aldi', address:null, household_id:'h1', department_order:[], image_path:null }],",
    `stores: ${JSON.stringify([L('s1', 'Aldi', []), L('s3', 'Scheck-In Center', ['d3', 'd2', 'd1'])])},`)
  .replace("departments: [{ id:'d1', name:'Kühlregal', household_id:'h1' }],",
    `departments: ${JSON.stringify([['d1', 'Kühlregal'], ['d2', 'Backwaren'], ['d3', 'Obst & Gemüse']].map(([id, name]) => ({ id, name, household_id: 'h1' })))},`)
  .replace(/shopping_items: \[[\s\S]*?\n  \],/, `shopping_items: ${JSON.stringify([
    it('i1', 'Zwiebeln', 's1', 'd3', 3, 'stueck'), it('i2', 'Milch', 's1', 'd1', 1, 'liter'), it('i3', 'Brot', 's1', 'd2', 1, 'stueck')])},`);

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
  page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
  await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body: STUB }));
  await page.goto('file://' + path.resolve('/tmp/nest-test/index.html'));
  await page.waitForTimeout(1200);
  await page.evaluate(() => showTab('liste')); await page.waitForTimeout(200);

  const zustand = () => page.evaluate(() => [document.getElementById('item-store').value, document.getElementById('item-department').value,
    document.getElementById('item-menge').value, document.getElementById('item-einheit').value,
    document.getElementById('hinweis-laden').textContent, document.getElementById('hinweis-abteilung').textContent]);
  const pillen = () => page.$$eval('#abteilung-pillen .abteilung-pille', p => p.map(x => x.textContent.trim() + (x.classList.contains('aktiv') ? '*' : '')));
  const vorschlag = async (text) => { await page.fill('#item-name', text); await page.waitForTimeout(150); await page.click('#item-name-vorschlaege li:nth-child(1) button'); await page.waitForTimeout(150); };

  console.log('=== Abteilung als Pillen ===');
  await page.click('#toggle-add-link'); await page.waitForTimeout(200);
  check('Kein Dropdown mehr sichtbar', await page.isVisible('#item-department'), false);
  check('Ohne Laden: alphabetisch, nichts gewählt', await pillen(), ['Backwaren', 'Kühlregal', 'Obst & Gemüse']);
  await page.selectOption('#item-store', 's3'); await page.waitForTimeout(100);
  check('Mit Laden: Reihenfolge wie dessen Laufweg', await pillen(), ['Obst & Gemüse', 'Backwaren', 'Kühlregal']);
  await page.click('#abteilung-pillen .abteilung-pille[data-id="d2"]');
  check('Tipp wählt', [await page.inputValue('#item-department'), await pillen()], ['d2', ['Obst & Gemüse', 'Backwaren*', 'Kühlregal']]);
  await page.selectOption('#item-store', 's1'); await page.waitForTimeout(100);
  check('Laden gewechselt: neue Reihenfolge, Wahl bleibt', await pillen(), ['Backwaren*', 'Kühlregal', 'Obst & Gemüse']);
  await page.click('#abteilung-pillen .abteilung-pille[data-id="d2"]');
  check('Zweiter Tipp hebt die Wahl auf', [await page.inputValue('#item-department'), (await pillen()).some(x => x.endsWith('*'))], ['', false]);
  check('Kein Überlauf auf 320 px', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  console.log('\n=== Erster Artikel: Laden vom letzten Kauf ===');
  await page.selectOption('#item-store', '');
  await vorschlag('Zwieb');
  check('Wie bisher: alles vom letzten Kauf', await zustand(), ['s1', 'd3', '3', 'stueck', 'wie zuletzt', 'wie zuletzt']);
  check('Pille der Abteilung aktiv', (await pillen()).filter(x => x.endsWith('*')), ['Obst & Gemüse*']);

  console.log('\n=== Nach "Speichern & nächster": Laden von eben ===');
  await page.selectOption('#item-store', 's3');
  await page.click('#artikel-zweit'); await page.waitForTimeout(350);
  check('Gespeichert im Scheck-In', await page.evaluate(() => window.__db.shopping_items.filter(i => i.id.startsWith('n')).map(i => [i.name, i.store_id])), [['Zwiebeln', 's3']]);
  await vorschlag('Milc');
  check('Laden bleibt "wie eben", Rest vom letzten Kauf', await zustand(), ['s3', 'd1', '1', 'liter', 'wie eben', 'wie zuletzt']);
  check('Pillen in der Reihenfolge des Scheck-In', await pillen(), ['Obst & Gemüse', 'Backwaren', 'Kühlregal*']);
  await page.click('#artikel-zweit'); await page.waitForTimeout(350);
  await page.selectOption('#item-store', 's1');
  await vorschlag('Bro');
  check('Selbst umgestellter Laden gilt als "eben"', (await zustand()).slice(0, 1).concat((await zustand()).slice(4, 5)), ['s1', 'wie eben']);
  await page.selectOption('#item-store', '');
  await page.fill('#item-name', 'Brot'); await page.click('#artikel-zweit'); await page.waitForTimeout(350);
  await vorschlag('Zwieb');
  // Die Attrappe sortiert nicht nach Datum: "letzter Kauf" ist für sie der erste Treffer, Zwiebeln bei Aldi.
  check('Ohne Laden eben: wieder vom letzten Kauf', (await zustand()).slice(0, 1).concat((await zustand()).slice(4, 5)), ['s1', 'wie zuletzt']);

  console.log('\n=== Neue Karte: wieder vom letzten Kauf ===');
  await page.click('#artikel-speichern'); await page.waitForTimeout(400);
  await page.click('#toggle-add-link'); await page.waitForTimeout(200);
  await vorschlag('Milc');
  check('Frische Karte: "wie zuletzt"', (await zustand())[4], 'wie zuletzt');
  check('Kein Überlauf auf 320 px', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  console.log('\nJS-Fehler: ' + (errors.length ? errors.join('\n') : 'keine'));
  if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
  await browser.close();
})();
