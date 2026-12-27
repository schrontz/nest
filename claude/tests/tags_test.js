// Unterwegs: Tags anlegen, filtern, "Worauf habt ihr Lust?" und Abwechslung.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
const BASIS = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1]);
const a = (id, name, tags = [], mehr = {}) => ({ id, name, tags, adresse: null, notiz: null, datum: null, uebersprungen_woche: null, art: 'ausflug', maps_url: null, fazit: null,
  household_id: 'h1', created_by: 'u1', created_at: '2026-12-0' + (1 + id.charCodeAt(0) % 9) + 'T10:00:00Z', ...mehr });
const R = { art: 'restaurant' };
const VOLL = [a('a', 'Palmengarten', ['Draußen', 'Natur']), a('b', 'Städel', ['Drinnen', 'Kultur']), a('c', 'Therme', ['Drinnen', 'Wellness']), a('d', 'Loop 5'),
  a('r', 'Hot Pot', ['Asiatisch'], R), a('s', 'Da Mario', ['Italienisch'], R)];
let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const errors = [];
  async function seite(items, zeit = '2027-01-07T10:00:00') {   // Do, Ausflug ist dran
    const page = await browser.newPage({ viewport: { width: 320, height: 760 }, deviceScaleFactor: 2 });
    await page.clock.install({ time: new Date(zeit) });
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
    page.on('dialog', d => d.accept());
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body: BASIS + `\nwindow.__db.ausfluege = ${JSON.stringify(items)}; window.__db.meal_plan = [];` }));
    await page.goto('file:///tmp/nest-test/index.html');
    await page.waitForTimeout(800);
    return page;
  }
  const w = (p, ms = 200) => p.waitForTimeout(ms);
  const texte = (p, sel) => p.$$eval(sel, e => e.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const klick = async (p, sel, text) => { await p.locator(sel).getByText(text, { exact: true }).first().click(); await w(p); };
  const db = (p, id) => p.evaluate(i => window.__db.ausfluege.find(x => x.id === i), id);
  const speichern = async p => { await p.click('#ausflug-form-idee > .karte-knopf'); await w(p, 300); };
  const oeffne = async (p, id) => { await p.click(`.ausflug[data-id=${id}] .ausflug-name`); await w(p); };
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const wahl = p => p.$$eval('#ausflug-tags .ausflug-pille', e => e.map(x => (x.classList.contains('aktiv') ? '*' : '') + x.textContent));

  console.log('=== Karte ===');
  let p = await seite(VOLL);
  await p.click('#kachel-ausfluege'); await w(p);
  check('Tags stehen an der Idee', await texte(p, '.ausflug[data-id=b] .ausflug-tags span'), ['Drinnen', 'Kultur']);
  check('Ohne Tags keine leere Zeile', await p.$$eval('.ausflug[data-id=d] .ausflug-tags', e => e.length), 0);
  await oeffne(p, 'c');
  check('Alle Ausflugs-Tags, eigene markiert, keine Restaurant-Tags', await wahl(p), ['Draußen', '*Drinnen', 'Kultur', 'Natur', '*Wellness', '+ Neu']);
  await klick(p, '#ausflug-tags button', 'Wellness'); await klick(p, '#ausflug-tags button', 'Kultur');
  await p.fill('#ausflug-notiz', 'Handtuch!');
  await klick(p, '#ausflug-tags button', '+ Neu');
  check('Feld offen und fokussiert, „+ Neu“ weg', [await p.evaluate(() => document.activeElement.id), (await wahl(p)).includes('+ Neu')], ['ausflug-tag-feld', false]);
  await p.fill('#ausflug-tag-feld', 'kult'); await w(p);
  check('„kult“ findet Kultur', await texte(p, '#ausflug-tag-treffer button'), ['Kultur']);
  await p.screenshot({ path: '/tmp/tags_neu.png' });
  check('Kein Überlauf (Feld)', await ueberlauf(p), false);
  await p.fill('#ausflug-tag-feld', 'sauna  und   mehr'); await p.keyboard.press('Enter'); await w(p);
  check('Enter legt an: groß geschrieben, ausgewählt, Feld zu', [await wahl(p), await p.isVisible('#ausflug-tag-neu')], [['Draußen', '*Drinnen', '*Kultur', 'Natur', '*Sauna und mehr', 'Wellness', '+ Neu'], false]);
  check('Notiz blieb stehen', await p.inputValue('#ausflug-notiz'), 'Handtuch!');
  await p.screenshot({ path: '/tmp/tags_karte.png' });
  await speichern(p);
  check('Gespeichert', (await db(p, 'c')).tags, ['Drinnen', 'Kultur', 'Sauna und mehr']);
  await oeffne(p, 'd');
  check('Neuer Tag steht überall zur Wahl, ungenutzter (Wellness) ist weg', await wahl(p), ['Draußen', 'Drinnen', 'Kultur', 'Natur', 'Sauna und mehr', '+ Neu']);
  await klick(p, '#ausflug-tags button', '+ Neu'); await p.fill('#ausflug-tag-feld', 'KULTUR'); await klick(p, '#ausflug-tag-neu button', 'Anlegen');
  check('Andere Schreibweise nimmt den vorhandenen', (await wahl(p)).filter(t => /kultur/i.test(t)), ['*Kultur']);
  await klick(p, '#ausflug-tags button', '+ Neu'); await p.fill('#ausflug-tag-feld', 'shopping');
  await speichern(p);
  check('Getippt und direkt gespeichert geht nicht verloren', (await db(p, 'd')).tags, ['Kultur', 'Shopping']);
  await oeffne(p, 'r');
  check('Restaurant: nur eigene Tags', await wahl(p), ['*Asiatisch', 'Italienisch', '+ Neu']);
  await klick(p, '#ausflug-art button', '🌳 Ausflug');
  check('Sorte gewechselt: andere Tags, nichts mitgeschleppt', (await wahl(p)).filter(t => t.startsWith('*') || t === 'Asiatisch'), []);
  await klick(p, '#ausflug-art button', '🍽️ Restaurant');
  check('Zurückgewechselt: Auswahl noch da', (await wahl(p))[0], '*Asiatisch');
  await p.goBack(); await w(p);
  await oeffne(p, 'a'); await klick(p, '#ausflug-tags button', '+ Neu'); await p.fill('#ausflug-tag-feld', `<b>"x"'`); await p.keyboard.press('Enter'); await speichern(p);
  check('Sonderzeichen bleiben Text', await texte(p, '.ausflug[data-id=a] .ausflug-tags span'), ['Draußen', 'Natur', `<b>"x"'`]);
  await oeffne(p, 'a'); await klick(p, '#ausflug-tags button', `<b>"x"'`); await speichern(p);
  check('… und lassen sich wieder abwählen', (await db(p, 'a')).tags, ['Draußen', 'Natur']);
  await p.close();

  console.log('\n=== Filter ===');
  p = await seite(VOLL);
  await p.click('#kachel-ausfluege'); await w(p);
  const namen = () => texte(p, '#ausfluege-liste .ausflug-name');
  check('„Alle“ zeigt keine Tag-Filter', await p.$$eval('.ausflug-tagfilter', e => e.length), 0);
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Ausflüge');
  check('Ausflüge: ihre Tags', await texte(p, '.ausflug-tagfilter button'), ['Draußen', 'Drinnen', 'Kultur', 'Natur', 'Wellness']);
  await klick(p, '.ausflug-tagfilter button', 'Drinnen');
  check('Gefiltert', (await namen()).sort(), ['Städel', 'Therme']);
  await p.screenshot({ path: '/tmp/tags_liste.png' });
  await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  check('Neue Idee bekommt den Tag gleich mit', (await wahl(p)).filter(t => t.startsWith('*')), ['*Drinnen']);
  await p.goBack(); await w(p);
  await klick(p, '.ausflug-tagfilter button', 'Drinnen');
  check('Zweiter Tipp hebt ihn auf', (await namen()).length, 4);
  await klick(p, '#ausfluege-liste .ausflug-pille', '🍽️ Restaurants');
  await klick(p, '.ausflug-tagfilter button', 'Asiatisch');
  check('Restaurants: ihre Tags', [await texte(p, '.ausflug-tagfilter button'), await namen()], [['Asiatisch', 'Italienisch'], ['Hot Pot']]);
  await p.evaluate(() => { window.__db.ausfluege.find(x => x.id === 'r').tags = []; return loadAusfluege(); }); await w(p);
  check('Tag verschwindet: Filter hängt nicht fest', (await namen()).sort(), ['Da Mario', 'Hot Pot']);
  check('Kein Überlauf (Liste)', await ueberlauf(p), false);
  await p.close();

  console.log('\n=== Worauf habt ihr Lust? ===');
  p = await seite(VOLL);
  const start = async () => ({ name: (await texte(p, '#start-ausflug b'))[0], lust: await texte(p, '.ausflug-lust ~ .ausflug-pillen button') });
  check('Eingeklappt', [await texte(p, '.ausflug-lust'), (await start()).lust], [['Worauf habt ihr Lust? ▾'], []]);
  const ueberraschung = (await start()).name;
  await p.click('.ausflug-lust'); await w(p);
  check('Aufgeklappt: alle Tags, Restaurants mit 🍽️', (await start()).lust, ['Überraschung', 'Draußen', 'Drinnen', 'Kultur', 'Natur', 'Wellness', '🍽️ Asiatisch', '🍽️ Italienisch']);
  await klick(p, '#start-ausflug button', 'Wellness');
  check('Wellness: Therme', (await start()).name, 'Therme');
  await p.screenshot({ path: '/tmp/tags_start.png' });
  check('Kein Überlauf (Start)', await ueberlauf(p), false);
  check('Nur eine Idee dazu: kein „Andere Idee“', (await texte(p, '#start-ausflug button')).includes('Andere Idee'), false);
  await klick(p, '#start-ausflug button', '🍽️ Asiatisch');
  check('Asiatisch schlägt ein Restaurant vor, obwohl Ausflug dran ist', (await start()).name, '🍽️ Hot Pot');
  await klick(p, '#start-ausflug button', '+ Ausflug dazu');
  check('„Dazu“ geht auch mit Lust', (await texte(p, '#start-ausflug b')).length, 2);
  await klick(p, '#start-ausflug button', 'Ohne Ausflug');
  await klick(p, '#start-ausflug button', 'Überraschung');
  check('Überraschung: wieder der alte Vorschlag', (await start()).name, ueberraschung);
  await klick(p, '#start-ausflug button', 'Drinnen');
  const erste = (await start()).name;
  await klick(p, '#start-ausflug button', 'Andere Idee');
  const zweite = (await start()).name;
  check('„Andere Idee“ bleibt beim Thema', [erste, zweite].sort(), ['Städel', 'Therme']);
  check('Lust wird nicht gespeichert, Übersprungenes schon', await p.evaluate(() => window.__db.ausfluege.filter(x => x.uebersprungen_woche).length), 1);
  await p.click('.ausflug-lust'); await w(p);
  check('Zuklappen: wieder Überraschung', [(await start()).lust, await p.evaluate(() => ausflugLust)], [[], null]);
  await p.click('.ausflug-lust'); await w(p); await klick(p, '#start-ausflug button', 'Natur');
  await p.evaluate(() => { window.__db.ausfluege.find(x => x.id === 'a').datum = '2026-12-01'; return loadAusfluege(); }); await w(p);
  check('Letzte Idee dazu weg: fällt auf Überraschung zurück', [!!(await start()).name, await p.evaluate(() => ausflugLust)], [true, null]);
  await p.close();
  p = await seite([a('d', 'Loop 5')]);
  check('Ohne Tags keine Frage nach der Lust', [(await texte(p, '#start-ausflug b')), await p.$$eval('.ausflug-lust', e => e.length)], [['Loop 5'], 0]);
  await p.close();

  console.log('\n=== Abwechslung ===');
  const besucht = (n, tags, tag = '2026-12-') => Array.from({ length: n }, (_, i) => a('v' + i, 'Besuch ' + i, tags, { datum: tag + (10 + i) }));
  p = await seite(VOLL);
  // Über 60 Wochen auszählen, wie oft Städel vor der Therme steht
  const quote = items => p.evaluate(items => {
    ausfluege = items; let n = 0;
    const [m, t] = ['b', 'c'].map(id => items.find(x => x.id === id));
    for (let i = 0; i < 60; i++) { const rang = ausflugRang(datumStr(new Date(2027, 0, 4 + 7 * i))); if (rang(m) < rang(t)) n++; }
    return n;
  }, items);
  const q0 = await quote(VOLL), q1 = await quote([...VOLL, ...besucht(1, ['Kultur'])]), q3 = await quote([...VOLL, ...besucht(3, ['Kultur', 'Drinnen'])]);
  check(`Ohne Besuche ausgewogen (${q0}/60)`, q0 > 15 && q0 < 45, true);
  check(`Nach einem Museum seltener (${q1}/60), aber nicht nie`, q1 < q0 && q1 > 0, true);
  check('Nach drei Museen immer erst die Therme', q3, 0);
  check('Alte Besuche zählen nicht mehr', await quote([...VOLL, ...besucht(3, ['Kultur'], '2026-08-')]), q0);
  check('Restaurants beeinflussen Ausflüge nicht', await quote([...VOLL, ...besucht(3, ['Kultur']).map(x => ({ ...x, art: 'restaurant' }))]), q0);
  await p.close();
  p = await seite(VOLL.map(({ tags, ...x }) => x));
  check('Spalte fehlt (alte Daten): läuft trotzdem', (await texte(p, '#start-ausflug b')).length, 1);
  await p.close();

  console.log('\nJS-Fehler: ' + (errors.length ? errors.join('\n') : 'keine'));
  if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
  await browser.close();
})();
