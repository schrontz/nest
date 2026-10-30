// Karten-Ansicht "Artikel hinzufügen" (artikel.js), einzeln.
// Stapel aus Skillet: skillet_einkauf_test.js, aus dem Essensplan: essen_test.js.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const STUB = eval(fs.readFileSync('/tmp/essen_test.js', 'utf8').match(/const STUB = (`[\s\S]*?`);/)[1]);

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
const sichtbar = (p, id) => p.evaluate(id => getComputedStyle(document.getElementById(id)).display !== 'none', id);

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
  const errors = [];
  page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
  page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
  await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body: STUB }));
  await page.goto('file://' + path.resolve('/tmp/nest-test/index.html'));
  await page.waitForTimeout(1200);
  await page.evaluate(() => showTab('liste')); await page.waitForTimeout(200);

  console.log('=== Karte öffnen ===');
  await page.click('#toggle-add-link'); await page.waitForTimeout(200);
  check('Karte schwebt über der Einkaufsliste', [await sichtbar(page, 'tab-artikel'), await sichtbar(page, 'tab-liste'),
    await page.textContent('#karte-titel'), await page.textContent('#bereich-titel')], [true, true, 'Neuer Artikel', 'Einkaufen']);
  check('Fest über allem, Hintergrund unscharf, Seite darunter gesperrt', await page.evaluate(() => {
    const st = getComputedStyle(document.getElementById('tab-artikel'));
    return [st.position, (st.backdropFilter || st.webkitBackdropFilter).includes('blur'), document.body.classList.contains('karte-offen')];
  }), ['fixed', true, true]);
  const rahmen = await page.locator('#tab-artikel .karte-schwebend').boundingBox();
  check('Rand links und rechts', rahmen.x >= 8 && rahmen.x + rahmen.width <= 312, true);
  await page.mouse.click(160, 20); await page.waitForTimeout(150);
  check('Tipp auf den Hintergrund schließt nicht', await sichtbar(page, 'tab-artikel'), true);
  check('Kein Stapel-Kopf, kein "für alle", keine Doppelt-Box', [await sichtbar(page, 'karte-stapel-kopf'), await sichtbar(page, 'karte-laden-alle-zeile'), await sichtbar(page, 'karte-doppelt')], [false, false, false]);
  check('Knöpfe einzeln', [await page.textContent('#artikel-speichern'), await page.textContent('#artikel-zweit')], ['Speichern', 'Speichern & nächster']);
  check('Wichtigkeit: Normal aktiv', await page.$$eval('.karte-pille.aktiv', p => p.map(x => x.dataset.wert)), ['normal']);
  check('Nichts ragt seitlich heraus (320 px)', await page.evaluate(() => document.documentElement.scrollWidth <= 320), true);
  await page.click('#artikel-speichern'); await page.waitForTimeout(150);
  check('Ohne Namen: Hinweis statt Speichern', await page.textContent('#add-status'), 'Bitte einen Namen eingeben.');

  console.log('\n=== Vorschlag übernehmen, Speichern & nächster ===');
  await page.fill('#item-name', 'Zwieb'); await page.waitForTimeout(150);
  await page.click('#item-name-vorschlaege li:nth-child(1) button'); await page.waitForTimeout(150);
  check('Werte und "wie zuletzt"', await page.evaluate(() => [document.getElementById('item-menge').value, document.getElementById('item-store').value,
    document.getElementById('item-department').value, document.getElementById('hinweis-laden').textContent, document.getElementById('hinweis-abteilung').textContent]),
    ['3', 's1', 'd1', 'wie zuletzt', 'wie zuletzt']);
  await page.click('.karte-pille[data-wert="dringend"]');
  check('Wichtigkeit "Dringend" gewählt', await page.inputValue('#item-priority'), 'dringend');
  // Seit 30.10.: Abteilung als Pillen, zweiter Tipp hebt die Wahl auf
  check('Abteilung als Pille gewählt', await page.$$eval('#abteilung-pillen .abteilung-pille.aktiv', p => p.map(x => x.dataset.id)), ['d1']);
  await page.click('#abteilung-pillen .abteilung-pille[data-id="d1"]');
  check('Zweiter Tipp hebt die Wahl auf, "wie zuletzt" verschwindet',
    [await page.inputValue('#item-department'), await page.textContent('#hinweis-abteilung'), await page.$$eval('#abteilung-pillen .aktiv', p => p.length)], ['', '', 0]);
  await page.click('#abteilung-pillen .abteilung-pille[data-id="d1"]');
  await page.screenshot({ path: '/tmp/karte_einzeln_320.png', fullPage: true });
  await page.click('#artikel-zweit'); await page.waitForTimeout(350);
  check('Angelegt mit allen Werten', await page.evaluate(() => window.__db.shopping_items.filter(i => i.id.startsWith('n')).map(i => [i.name, i.menge, i.einheit, i.store_id, i.department_id, i.priority])),
    [['Zwiebeln', 3, 'stueck', 's1', 'd1', 'dringend']]);
  check('Karte bleibt offen, leer für den nächsten Artikel', [await sichtbar(page, 'tab-artikel'), await page.inputValue('#item-name'), await page.inputValue('#item-menge')], [true, '', '']);
  check('Laden bleibt stehen, Wichtigkeit zurück auf Normal', [await page.inputValue('#item-store'), await page.inputValue('#item-priority')], ['s1', 'normal']);
  check('Meldung', await page.textContent('#add-status'), '„Zwiebeln“ hinzugefügt.');

  console.log('\n=== Doppeltes ===');
  await page.fill('#item-name', 'Zwiebeln'); await page.fill('#item-menge', '2'); await page.dispatchEvent('#item-menge', 'input');
  check('Gerade angelegt, also offen: wird erhöht', await page.textContent('#karte-doppelt'),
    'Steht schon auf der Liste: Zwiebeln – 3 Stück„Speichern“ setzt die Menge auf 5 Stück.');
  await page.click('#artikel-zweit'); await page.waitForTimeout(350);
  check('Erhöht statt doppelt angelegt', await page.evaluate(() => window.__db.shopping_items.filter(i => i.name === 'Zwiebeln' && i.status === 'offen').map(i => i.menge)), [5]);
  check('Meldung beim Erhöhen', await page.textContent('#add-status'), '„Zwiebeln“: erhöht auf 5 Stück.');
  await page.fill('#item-name', 'Olivenöl'); await page.fill('#item-menge', '1'); await page.selectOption('#item-einheit', 'flasche'); await page.dispatchEvent('#item-name', 'input');
  check('Andere Einheit: zusätzlich', await page.textContent('#karte-doppelt'),
    'Steht schon auf der Liste: Olivenöl – 1 lAndere Einheit – „Speichern“ trägt es zusätzlich ein.');
  await page.click('#artikel-speichern'); await page.waitForTimeout(350);
  check('Zusätzlich eingetragen', await page.evaluate(() => window.__db.shopping_items.filter(i => i.name === 'Olivenöl').map(i => [i.menge, i.einheit])), [[1, 'liter'], [1, 'flasche']]);
  check('"Speichern" schließt die Karte, Meldung in der Liste', [await sichtbar(page, 'tab-liste'), await sichtbar(page, 'tab-artikel'), await page.textContent('#liste-status')],
    [true, false, '„Olivenöl“: zusätzlich.']);

  console.log('\n=== Zurück-Taste und Zahnrad ===');
  await page.click('#toggle-add-link'); await page.waitForTimeout(150);
  await page.goBack(); await page.waitForTimeout(250);
  check('Zurück-Taste schließt die Karte, Einkaufsliste bleibt', [await sichtbar(page, 'tab-liste'), await sichtbar(page, 'tab-artikel'), await sichtbar(page, 'start-view')], [true, false, false]);
  await page.click('#toggle-add-link'); await page.waitForTimeout(150);
  await page.click('.karte-zu'); await page.waitForTimeout(250);
  check('✕ schließt die Karte ebenso, Seite wieder frei', [await sichtbar(page, 'tab-liste'), await sichtbar(page, 'tab-artikel'),
    await page.evaluate(() => document.body.classList.contains('karte-offen'))], [true, false, false]);
  await page.click('#toggle-add-link'); await page.waitForTimeout(150);
  await page.evaluate(() => document.getElementById('settings-btn').click()); await page.waitForTimeout(250);
  check('Zahnrad aus der Karte: Einkaufslisten-Einstellungen offen', await page.$$eval('#tab-einstellungen .settings-group[open]', g => g.map(x => x.dataset.gruppe)), ['einkaufsliste']);
  await page.goBack(); await page.waitForTimeout(250);
  check('Zurück aus den Einstellungen: wieder die Karte', await sichtbar(page, 'tab-artikel'), true);

  console.log('\n=== Bestehenden Artikel bearbeiten ===');
  await page.click('.karte-zu'); await page.waitForTimeout(300);   // Karte (aus den Einstellungen zurück) -> Einkaufsliste
  check('Wieder in der Einkaufsliste', [await sichtbar(page, 'tab-liste'), await sichtbar(page, 'tab-artikel')], [true, false]);
  const vorher = await page.evaluate(() => window.__db.shopping_items.length);
  await page.click(`[onclick="startEdit('i2')"]`); await page.waitForTimeout(250);
  check('Tipp auf den Namen öffnet die schwebende Karte', [await sichtbar(page, 'tab-artikel'), await sichtbar(page, 'tab-liste'), await page.textContent('#karte-titel')],
    [true, true, 'Artikel bearbeiten']);
  check('Vorausgefüllt mit dem Eintrag', await page.evaluate(() => [document.getElementById('item-name').value, document.getElementById('item-menge').value,
    document.getElementById('item-einheit').value, document.getElementById('item-priority').value]), ['Olivenöl', '1', 'liter', 'normal']);
  check('Knöpfe: Speichern und Abbrechen', [await page.textContent('#artikel-speichern'), await page.textContent('#artikel-zweit')], ['Speichern', 'Abbrechen']);
  check('Der Eintrag gilt nicht als Doppeltes von sich selbst', await page.evaluate(() =>
    getComputedStyle(document.getElementById('karte-doppelt')).display === 'none' || document.getElementById('karte-doppelt').textContent.includes('ändert nur diesen Eintrag')), true);
  await page.fill('#item-menge', '2'); await page.click('.karte-pille[data-wert="wichtig"]');
  await page.click('#artikel-zweit'); await page.waitForTimeout(250);
  check('Abbrechen ändert nichts', await page.evaluate(() => window.__db.shopping_items.filter(i => i.id === 'i2').map(i => [i.menge, i.priority])), [[1, 'normal']]);
  check('Abbrechen schließt die Karte', await sichtbar(page, 'tab-artikel'), false);
  await page.click(`[onclick="startEdit('i2')"]`); await page.waitForTimeout(250);
  await page.fill('#item-menge', '2'); await page.click('.karte-pille[data-wert="wichtig"]');
  await page.click('#artikel-speichern'); await page.waitForTimeout(350);
  check('Speichern ändert den Eintrag', await page.evaluate(() => window.__db.shopping_items.filter(i => i.id === 'i2').map(i => [i.menge, i.einheit, i.priority])), [[2, 'liter', 'wichtig']]);
  check('Kein neuer Eintrag angelegt', await page.evaluate(() => window.__db.shopping_items.length), vorher);
  check('Karte zu, Meldung in der Liste', [await sichtbar(page, 'tab-artikel'), await page.textContent('#liste-status')], [false, '„Olivenöl“ gespeichert.']);
  check('Kein altes Inline-Formular mehr', await page.$$eval('#item-list-offen li.editing', l => l.length), 0);

  check('Keine Fehler', errors, []);
  await browser.close();
  console.log(failures === 0 ? '\n>>> ALLE TESTS BESTANDEN' : `\n>>> ${failures} FEHLGESCHLAGEN`);
})();
