// App-Tour: Angebot je Bereich, Hervorhebung, Zurück-Taste, Einstellungen.
// Prüft auch, dass jedes Ziel jeder Tour in der Oberfläche existiert -- wer
// einen Knopf umbaut, merkt hier, dass die Tour mitziehen muss.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
// Hier sollen die Angebote kommen: die Zeile, die sie als gesehen markiert, raus
const BASIS = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1]).replace(/try \{ \['u1', 'u9'\].*\n/, '');
const FUELLEN = `
  const D = window.__db;
  D.stores = [{ id: 's1', name: 'Rewe', sort_order: 1, household_id: 'h1' }, { id: 's2', name: 'Aldi', sort_order: 2, household_id: 'h1' }];
  D.shopping_items = [{ id: 'i1', name: 'Milch', store_id: 's1' }, { id: 'i2', name: 'Brot', store_id: 's2' }].map(i => ({ menge: null, einheit: null, department_id: null, status: 'offen', priority: 'normal', household_id: 'h1', created_by: 'u1', created_at: '2026-12-20T10:00:00Z', ...i }));
  D.ausfluege = [{ id: 'a', name: 'Städel', tags: ['Kultur'], art: 'ausflug', household_id: 'h1', created_by: 'u1', created_at: '2026-12-01T10:00:00Z' }];
  D.meal_plan = [{ id: 'm1', household_id: 'h1', datum: '2026-12-28', mahlzeit: 'abend', text: 'Curry', fuer: null, rest: false, rezept_id: null, created_by: 'u1' }];`;
const LEEREN = `Object.assign(window.__db, { stores: [], shopping_items: [], ausfluege: [], meal_plan: [] });`;
let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const errors = [];
  async function seite(db, breite = 320, hoehe = 700) {
    const page = await browser.newPage({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 2 });
    await page.clock.install({ time: new Date('2026-12-28T10:00:00') });
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if ((m.type() === 'error' || /^Nest:/.test(m.text())) && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: ' + m.text()); });
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: BASIS + '\n' + db }));
    await page.goto('file:///tmp/nest-test/index.html');
    await page.waitForTimeout(900);
    return page;
  }
  const w = (p, ms = 350) => p.waitForTimeout(ms);
  const angebot = async p => await p.isVisible('#tour-angebot') ? p.innerText('#tour-angebot b') : null;
  const gezeigt = p => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('nest_touren_u1') || '{}')).sort());
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  // Liegt das Licht genau auf dem Ziel, ganz im Bild, und verdeckt die Karte es nicht?
  const lage = p => p.evaluate(() => {
    const z = tourZiel(tour.schritte[tour.nr]);
    const k = document.getElementById('tour-karte').getBoundingClientRect();
    const karteDrin = k.top >= 0 && k.bottom <= innerHeight && k.left >= 0 && k.right <= innerWidth;
    if (!z) return { ziel: false, karteDrin };
    const r = z.getBoundingClientRect(), l = document.getElementById('tour-licht').getBoundingClientRect();
    return { ziel: true, passt: Math.abs(l.left - r.left + 5) < 1.5 && Math.abs(l.top - r.top + 5) < 1.5 && Math.abs(l.width - r.width - 10) < 1.5,
      sichtbar: r.top >= 0 && r.top < innerHeight - 20, frei: k.top >= Math.min(r.bottom, r.top + 60) || k.bottom <= r.top, karteDrin };
  });
  const GUT = { ziel: true, passt: true, sichtbar: true, frei: true, karteDrin: true };
  // Läuft die Tour bis zum Ende durch, liefert Titel und prüft jede Lage
  async function durchlauf(p, name, bild) {
    const titel = [];
    for (let i = 0; i < 9 && await p.isVisible('#tour'); i++) {
      await w(p);
      titel.push(await p.innerText('#tour-titel'));
      const l = await lage(p);
      check(`${name} ${i + 1} „${titel[i]}“: Licht sitzt, Karte frei`, l, l.ziel ? GUT : { ziel: false, karteDrin: true });
      if (bild) await p.screenshot({ path: `/tmp/tour_${bild}_${i + 1}.png` });
      await p.click('#tour-weiter'); await w(p);
    }
    return titel;
  }

  console.log('=== Angebot ===');
  let p = await seite(FUELLEN);
  check('Start: Hinweis auf die fünf Bereiche', await angebot(p), 'Das sind eure fünf Bereiche');
  check('Es sind wirklich fünf', await p.$$eval('button[id^=kachel-]', e => e.filter(x => x.offsetParent).length), 5);
  check('Kein Überlauf (Start)', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/tour_start.png' });
  await p.click('#tour-angebot button'); await w(p);
  check('Weg und gemerkt', [await angebot(p), await gezeigt(p)], [null, ['start']]);
  await p.click('#kachel-liste'); await w(p);
  check('Einkaufen bietet seine Tour an', await angebot(p), 'Kurze Tour durchs Einkaufen?');
  await p.screenshot({ path: '/tmp/tour_angebot.png' });
  await p.goBack(); await w(p);
  check('Ohne Antwort zurück: Angebot weg, nicht gemerkt', [await angebot(p), await gezeigt(p)], [null, ['start']]);
  await p.click('#kachel-liste'); await w(p);
  check('Beim nächsten Öffnen wieder da', await angebot(p), 'Kurze Tour durchs Einkaufen?');
  await p.click('#toggle-add-link'); await w(p);
  check('Offene Karte verdeckt das Angebot', await angebot(p), null);
  await p.goBack(); await w(p);
  check('Karte zu: wieder da', await angebot(p), 'Kurze Tour durchs Einkaufen?');

  console.log('=== Touren mit Inhalt ===');
  await p.getByText('Zeig mal').click();
  check('Einkaufen komplett', await durchlauf(p, 'Einkaufen', 'liste'), ['Artikel eintragen', 'Abhaken und ändern', 'Im Laden? Sag Bescheid', 'Doch ein anderer Laden?']);
  check('Danach im Bereich, kein Angebot mehr, Seite scrollt wieder', [await p.isVisible('#tab-liste'), await angebot(p), await p.evaluate(() => getComputedStyle(document.body).overflowY !== 'hidden')], [true, null, true]);
  check('Nichts angetippt: Liste unverändert', await p.evaluate(() => window.__db.shopping_items.filter(i => i.status !== 'offen').length), 0);
  await p.goBack(); await w(p);
  check('Zurück führt zum Start', await p.isVisible('#start-view'), true);
  await p.click('#kachel-essen'); await w(p); await p.getByText('Zeig mal').click();
  check('Essensplan mit Gericht', await durchlauf(p, 'Essensplan', 'essen'), ['Was gibt es heute?', 'Ein Tipp aufs Gericht', 'Was liegt im Froster?']);
  await p.goBack(); await w(p);
  await p.click('#kachel-ausfluege'); await w(p); await p.getByText('Zeig mal').click();
  check('Unterwegs komplett', await durchlauf(p, 'Unterwegs', 'unterwegs'), ['Ideen sammeln', 'Das Passende finden', 'Aus der Idee wird ein Plan', 'Vorschlag fürs Wochenende']);
  check('Alles gemerkt', await gezeigt(p), ['ausfluege', 'essen', 'liste', 'start']);
  await p.goBack(); await w(p);
  await p.click('#kachel-aufgaben'); await w(p);
  check('Aufgaben hat (noch) keine Tour', await angebot(p), null);

  console.log('=== Einstellungen ===');
  await p.click('#settings-btn'); await w(p);
  await p.click('[data-gruppe=touren] > summary'); await w(p);
  check('Alle gesehen: überall „Nochmal“', await p.$$eval('.touren-zeile button', e => e.map(x => x.textContent)), ['Nochmal', 'Nochmal', 'Nochmal']);
  check('Knöpfe nicht abgeschnitten, kein Überlauf', [await p.$$eval('.touren-zeile button', e => e.some(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > x.parentElement.getBoundingClientRect().right + 1)), await ueberlauf(p)], [false, false]);
  await p.locator('[data-gruppe=touren]').scrollIntoViewIfNeeded();
  await p.screenshot({ path: '/tmp/tour_einstellungen.png' });
  await p.locator('.touren-zeile button').nth(1).click(); await w(p);
  check('Startet direkt im Essensplan', [await p.isVisible('#tab-essen'), await p.isVisible('#tour'), await p.innerText('#bereich-titel')], [true, true, 'Essensplan']);
  await p.goBack(); await w(p);
  check('Zurück-Taste beendet nur die Tour', [await p.isVisible('#tour'), await p.isVisible('#tab-essen')], [false, true]);
  await p.click('#settings-btn'); await w(p);
  await p.locator('[data-gruppe=touren]').evaluate(e => { e.open = true; });
  await p.getByText('Alle wieder anbieten').click(); await w(p);
  check('Zurückgesetzt', [await gezeigt(p), await p.$$eval('.touren-zeile button', e => e.map(x => x.textContent))], [[], ['Starten', 'Starten', 'Starten']]);
  await p.evaluate(() => showTab('liste')); await w(p);
  await p.getByText('Kenne ich schon').click(); await w(p);
  check('„Kenne ich schon“ merkt sich nur diesen Bereich', [await angebot(p), await gezeigt(p)], [null, ['liste']]);
  await p.evaluate(() => { starteTour('liste'); starteTour('liste'); }); await w(p);
  await p.keyboard.press('Escape'); await w(p);
  check('Escape beendet, doppelter Start stört nicht', [await p.isVisible('#tour'), await p.isVisible('#tab-liste')], [false, true]);
  await p.evaluate(() => starteTour('liste')); await w(p);
  await p.click('#tour-weiter'); await w(p);
  await p.evaluate(() => { document.querySelector('#item-list-offen').innerHTML = ''; }); await w(p, 600);
  check('Ziel verschwindet mitten in der Tour: Karte bleibt lesbar', await lage(p), { ziel: false, karteDrin: true });
  await p.click('#tour-beenden'); await w(p);
  check('Beenden', await p.isVisible('#tour'), false);
  await p.close();

  console.log('=== Leerer Haushalt ===');
  p = await seite(LEEREN);
  await p.click('#tour-angebot button'); await p.click('#kachel-liste'); await w(p); await p.getByText('Zeig mal').click();
  check('Einkaufen leer: nur, was es schon gibt', await durchlauf(p, 'Einkaufen leer'), ['Artikel eintragen', 'Erst mal Läden anlegen']);
  await p.goBack(); await w(p); await p.click('#kachel-essen'); await w(p); await p.getByText('Zeig mal').click();
  check('Essensplan leer', await durchlauf(p, 'Essensplan leer'), ['Was gibt es heute?', 'Was liegt im Froster?', 'Woche wechseln']);
  await p.goBack(); await w(p); await p.click('#kachel-ausfluege'); await w(p); await p.getByText('Zeig mal').click();
  check('Unterwegs leer', await durchlauf(p, 'Unterwegs leer'), ['Ideen sammeln', 'Vorschlag fürs Wochenende']);
  await p.close();

  console.log('=== Alle Ziele ===');
  // Rezept am Gericht braucht eine Verknüpfung, hier reicht: die Klasse wird gezeichnet
  check('.essen-rezept wird gezeichnet', /class="essen-rezept/.test(fs.readFileSync('/tmp/nest-test/js/rezepte.js', 'utf8')), true);
  p = await seite(FUELLEN, 390, 560);
  const fehlt = await p.evaluate(async () => {
    const aus = [];
    for (const [id, t] of Object.entries(TOUREN)) {
      if (!t.schritte) continue;
      showTab(id); await new Promise(r => setTimeout(r, 300));
      t.schritte.filter(s => s.ziel && !tourZiel(s)).forEach(s => aus.push(s.titel));
    }
    return aus;
  });
  check('Jedes andere Ziel ist da', fehlt, ['Mit Rezept']);
  await p.evaluate(() => { showTab('liste'); starteTour('liste'); });
  await durchlauf(p, 'Niedriges Display');
  await p.close();

  check('Keine Fehler in der Konsole', errors, []);
  console.log(failures ? `\n${failures} FEHLGESCHLAGEN` : '\nAlles in Ordnung.');
  await browser.close();
  process.exit(failures ? 1 : 0);
})();
