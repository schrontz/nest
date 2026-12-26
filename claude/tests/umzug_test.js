// Einkaufsliste: "⇄ alle" -- alle offenen Artikel eines Ladens in einen anderen verschieben.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
const BASIS = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1]);
const it = (id, name, store, status = 'offen') => ({ id, name, menge: 1, einheit: 'stueck', store_id: store, department_id: null, status,
  created_by: 'u1', household_id: 'h1', priority: 'normal', created_at: '2026-10-02T10:00:00Z' });
const LAEDEN = [{ id:'s2', name:'Rewe' }, { id:'s1', name:'Aldi' }, { id:'s3', name:'Rossmann' }]
  .map(s => ({ ...s, address: null, household_id: 'h1', department_order: [], image_path: null }));
function stub(items, laeden = LAEDEN) {
  return BASIS.replace("stores: [{ id:'s1', name:'Aldi', address:null, household_id:'h1', department_order:[], image_path:null }],", `stores: ${JSON.stringify(laeden)},`)
    .replace(/shopping_items: \[[\s\S]*?\n  \],/, `shopping_items: ${JSON.stringify(items)},`);
}
const VOLL = [it('a', 'Milch', 's2'), it('b', 'Brot', 's2'), it('c', 'Olivenöl mit extra langem Namen', 's1'), it('d', 'Eier', 's1'),
  it('g', 'Senf', 's1'), it('x', 'Butter', 's1', 'gekauft'), it('e', 'Küchenrolle', 's3'), it('f', 'Batterien', null)];

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const errors = [];
  async function seite(items, laeden) {
    const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
    await page.clock.install({ time: new Date('2026-10-03T10:00:00') });
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body: stub(items, laeden) }));
    await page.goto('file://' + path.resolve('/tmp/nest-test/index.html'));
    await page.waitForTimeout(900);
    await page.evaluate(() => showTab('liste')); await page.waitForTimeout(250);
    return page;
  }
  const kopfKnoepfe = p => p.$$eval('#item-list-offen h3.laden-kopf', e => e.map(h =>
    [[...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(), !!h.querySelector('.umzug-knopf')]));
  const knopf = (p, store) => p.click(`#item-list-offen h3.laden-kopf[data-store="${store}"] .umzug-knopf`).then(() => p.waitForTimeout(120));
  const wahl = p => p.$eval('#item-list-offen .umzug-wahl', w => [w.querySelector('p').textContent.trim(),
    [...w.querySelectorAll('.umzug-chips button')].map(b => b.textContent.trim())]).catch(() => null);
  const ziel = (p, name) => p.evaluateHandle(n => [...document.querySelectorAll('#item-list-offen .umzug-chips button')].find(b => b.textContent.trim() === n), name)
    .then(h => h.click()).then(() => p.waitForTimeout(250));
  const banner = p => p.$eval('#laden-modus .umzug-banner span', e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
  const laden = (p, id) => p.evaluate(i => window.__db.shopping_items.find(x => x.id === i).store_id, id);
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);

  let page = await seite(VOLL);
  console.log('=== Knopf an den Laden-Überschriften ===');
  check('Jeder Laden hat "⇄ alle", Ohne Laden nicht', await kopfKnoepfe(page),
    [['Aldi', true], ['Rewe', true], ['Rossmann', true], ['Ohne Laden', false]]);
  check('Kein Überlauf auf 320 px (Normalzustand)', await ueberlauf(page), false);

  console.log('\n=== Zielwahl ===');
  await knopf(page, 's1');
  check('Box mit Anzahl (nur offene) und Zielen', await wahl(page),
    ['3 Artikel von Aldi verschieben nach:', ['Rewe', 'Rossmann', 'Ohne Laden', '✕']]);
  check('Kein Überlauf mit offener Box', await ueberlauf(page), false);
  await page.screenshot({ path: '/tmp/umzug_wahl.png', fullPage: true });
  await page.click('#item-list-offen .umzug-chips .umzug-zu'); await page.waitForTimeout(100);
  check('✕ schließt die Box, nichts geändert', [await wahl(page), await laden(page, 'c')], [null, 's1']);
  await knopf(page, 's1'); await knopf(page, 's1');
  check('Nochmal "⇄ alle" schließt auch', await wahl(page), null);
  await knopf(page, 's1'); await knopf(page, 's2');
  check('Anderer Laden: Box wechselt mit', (await wahl(page))[0], '2 Artikel von Rewe verschieben nach:');
  await page.click('#item-list-offen .umzug-chips .umzug-zu'); await page.waitForTimeout(100);

  console.log('\n=== Verschieben und Rückgängig ===');
  await knopf(page, 's1'); await ziel(page, 'Rewe');
  check('Offene Aldi-Artikel stehen bei Rewe', [await laden(page, 'c'), await laden(page, 'd'), await laden(page, 'g')], ['s2', 's2', 's2']);
  check('Gekaufter Aldi-Artikel bleibt unberührt', await laden(page, 'x'), 's1');
  check('Ein einziger Update-Aufruf', await page.evaluate(() => window.__log.filter(l => l.op === 'update' && l.t === 'shopping_items').map(l => [l.p, l.ids])),
    [[{ store_id: 's2' }, ['c', 'd', 'g']]]);
  check('Banner mit Rückgängig', await banner(page), '3 Artikel von Aldi zu Rewe verschoben.');
  check('Aldi verschwindet aus der Liste', (await kopfKnoepfe(page)).map(k => k[0]), ['Rewe', 'Rossmann', 'Ohne Laden']);
  check('Box ist zu', await wahl(page), null);
  await page.click('#laden-modus .umzug-banner .ja'); await page.waitForTimeout(250);
  check('Rückgängig: alles wieder bei Aldi', [await laden(page, 'c'), await laden(page, 'd'), await laden(page, 'g'), await laden(page, 'a')], ['s1', 's1', 's1', 's2']);
  check('Banner weg, Aldi wieder da', [await banner(page), (await kopfKnoepfe(page)).map(k => k[0])], [null, ['Aldi', 'Rewe', 'Rossmann', 'Ohne Laden']]);

  console.log('\n=== Nach "Ohne Laden" ===');
  await knopf(page, 's3'); await ziel(page, 'Ohne Laden');
  check('Küchenrolle ohne Laden', await laden(page, 'e'), null);
  check('Banner, Einzahl', await banner(page), '1 Artikel von Rossmann auf Ohne Laden verschoben.');
  await page.click('#laden-modus .umzug-banner .zu'); await page.waitForTimeout(100);
  check('✕ schließt das Banner, Verschiebung bleibt', [await banner(page), await laden(page, 'e')], [null, null]);
  await page.close();

  console.log('\n=== Zusammen mit "Ich bin gerade bei …" ===');
  page = await seite(VOLL);
  await page.click('#laden-modus .laden-knopf');
  await page.click('#laden-modus .laden-chips button:nth-child(2)'); await page.waitForTimeout(150);  // Rewe
  check('Auch unter "woanders" gibt es "⇄ alle"', await page.$$eval('#item-list-offen .woanders-liste .umzug-knopf', b => b.length), 2);
  await knopf(page, 's1'); await ziel(page, 'Rewe');
  check('Aldi-Artikel rücken zu Rewe nach oben', await page.$$eval('#item-list-offen h3.laden-kopf', e => e.map(h =>
    [...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim())), ['Rewe', 'Ohne Laden', 'Rossmann']);
  check('Modus und Banner nebeneinander', [await page.$eval('#laden-modus .laden-knopf', e => e.textContent.trim()), await banner(page)],
    ['📍 Bei Rewe ✕', '3 Artikel von Aldi zu Rewe verschoben.']);
  check('Kein Überlauf', await ueberlauf(page), false);
  await page.screenshot({ path: '/tmp/umzug_banner.png', fullPage: true });
  await page.close();

  console.log('\n=== Nur ein Laden ===');
  page = await seite([it('a', 'Milch', 's1'), it('f', 'Batterien', null)], [LAEDEN[1]]);
  check('Ohne zweiten Laden kein "⇄ alle"', await kopfKnoepfe(page), [['Aldi', false], ['Ohne Laden', false]]);
  await page.close();

  console.log('\nJS-Fehler: ' + (errors.length ? errors.join('\n') : 'keine'));
  if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
  await browser.close();
})();
