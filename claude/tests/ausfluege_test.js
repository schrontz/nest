// Ausflüge: Sammlung, Einplanen, Vorschlag fürs Wochenende auf dem Start.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
const BASIS = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1]);
const a = (id, name, mehr = {}) => ({ id, name, adresse: null, tags: [], notiz: null, datum: null, uebersprungen_woche: null,
  household_id: 'h1', created_by: 'u1', created_at: '2026-12-0' + (1 + id.charCodeAt(0) % 9) + 'T10:00:00Z', ...mehr });
// Donnerstag, 07.01.2027; Woche ab Montag 04.01., Wochenende 09./10.01.
const VOLL = [
  a('a', 'Palmengarten', { tags: ['Draußen'], adresse: 'Siesmayerstraße 61, Frankfurt' }),
  a('b', 'Senckenberg-Naturkundemuseumsausstellung', { tags: ['Drinnen'], created_by: 'u2', notiz: 'Dinos <b>!</b> https://www.senckenberg.de/museum?x=1&y=2' }),
  a('c', 'Picknick am Lohrberg', { tags: ['Draußen'] }),
  a('w', 'Zoo', { datum: '2026-12-20' })
];
let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const errors = [];
  async function seite(items, zeit = '2027-01-07T10:00:00', kaputt = false) {
    const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
    await page.clock.install({ time: new Date(zeit) });
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !kaputt && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
    page.on('dialog', d => d.accept());
    let body = BASIS + `\nwindow.__db.ausfluege = ${JSON.stringify(items)};`;
    if (kaputt) body = body.replace("then(res){", "then(res){ if (this.t === 'ausfluege') return res({ data:null, error:{ message:'relation does not exist' } });");
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body }));
    await page.goto('file://' + path.resolve('/tmp/nest-test/index.html'));
    await page.waitForTimeout(900);
    return page;
  }
  const w = (p, ms = 250) => p.waitForTimeout(ms);
  const vorschlag = p => p.evaluate(() => { const e = document.getElementById('start-ausflug'); return e.style.display === 'none' ? null : e.querySelector('b').textContent; });
  const knoepfe = p => p.$$eval('#start-ausflug button:not(.ausflug-lust)', b => b.map(x => x.textContent));
  const kachel = p => p.textContent('#kachel-info-ausfluege');
  const db = (p, id) => p.evaluate(i => window.__db.ausfluege.find(x => x.id === i), id);
  const klick = (p, sel, text) => p.locator(sel, { hasText: text }).first().click().then(() => w(p));
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const karteOffen = p => p.evaluate(() => document.getElementById('ausflug-karte').style.display === 'block');
  const namen = p => p.$$eval('#ausfluege-liste > *', e => e.map(x => x.matches('h3') ? '#' + x.textContent : x.matches('.ausflug') ? x.querySelector('.ausflug-name').textContent : null).filter(Boolean));

  console.log('=== Vorschlag auf dem Start ===');
  let p = await seite(VOLL);
  const erster = await vorschlag(p);
  check('Donnerstag: eine offene Idee wird vorgeschlagen', VOLL.slice(0, 3).some(x => x.name === erster), true);
  check('Drei Knöpfe', await knoepfe(p), ['Machen wir', 'Andere Idee', 'Diese Woche nicht']);
  check('Kachel zählt nur offene Ideen', await kachel(p), '3 Ideen · nichts geplant');
  check('Kein Überlauf (Start)', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/ausflug_start.png', fullPage: true });
  const p2 = await seite(VOLL.slice().reverse());
  check('Zweites Gerät, andere Ladereihenfolge: dieselbe Idee', await vorschlag(p2), erster);
  await p2.close();
  await klick(p, '#start-ausflug button', 'Andere Idee');
  const zweiter = await vorschlag(p);
  check('"Andere Idee" zeigt eine andere', zweiter !== erster && zweiter !== null, true);
  await klick(p, '#start-ausflug button', 'Andere Idee');
  check('Bei der letzten Idee kein "Andere Idee" mehr', await knoepfe(p), ['Machen wir', 'Diese Woche nicht']);
  await p.close();
  const wochen = new Set();
  for (const t of ['2027-01-07', '2027-01-14', '2027-01-21', '2027-01-28', '2027-02-04', '2027-02-11']) { p = await seite(VOLL, t + 'T10:00:00'); wochen.add(await vorschlag(p)); await p.close(); }
  check('Über sechs Wochen wechselt der Vorschlag', wochen.size > 1, true);
  p = await seite(VOLL, '2027-01-04T10:00:00'); check('Montag: schon ein Vorschlag, derselbe wie am Donnerstag', await vorschlag(p), erster); await p.close();
  p = await seite(VOLL, '2027-01-10T10:00:00'); check('Sonntag: noch Vorschlag', (await vorschlag(p)) !== null, true); await p.close();
  p = await seite([...VOLL, a('g', 'Sauna', { datum: '2027-01-09' })]);
  check('Wochenende schon verplant: kein Vorschlag', await vorschlag(p), null);
  check('Kachel nennt den nächsten Ausflug', await kachel(p), 'Sa 09.01.: Sauna'); await p.close();
  p = await seite([]); check('Ohne Ideen: kein Vorschlag, ehrliche Kachel', [await vorschlag(p), await kachel(p)], [null, 'Noch keine Ideen']); await p.close();

  console.log('\n=== Diese Woche nicht ===');
  p = await seite(VOLL);
  await klick(p, '#start-ausflug button', 'Diese Woche nicht');
  check('Vorschlag weg, Woche gemerkt', [await vorschlag(p), (await db(p, 'a')).uebersprungen_woche, (await db(p, 'c')).uebersprungen_woche], [null, '2027-01-04', '2027-01-04']);
  await p.evaluate(() => showTab('ausfluege')); await w(p);
  await p.click('#tab-ausfluege .add-toggle-card'); await p.fill('#ausflug-name', 'Kletterhalle'); await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  await p.goBack(); await w(p);
  check('Neue Idee holt den Vorschlag nicht zurück', await vorschlag(p), null);
  await p.close();
  p = await seite(VOLL.map(x => ({ ...x, uebersprungen_woche: '2027-01-04' })), '2027-01-14T10:00:00');
  check('Nächste Woche wieder', (await vorschlag(p)) !== null, true); await p.close();

  console.log('\n=== Machen wir ===');
  p = await seite(VOLL);
  const id = VOLL.find(x => x.name === erster).id;
  await klick(p, '#start-ausflug button', 'Machen wir');
  check('Karte mit Samstag und Sonntag', [await karteOffen(p), await p.$$eval('#ausflug-tage button', b => b.map(x => x.textContent))], [true, ['Sa 09.01.', 'So 10.01.']]);
  await p.goBack(); await w(p);
  check('Zurück-Taste schließt nur die Karte', [await karteOffen(p), await p.isVisible('#start-view'), (await db(p, id)).datum], [false, true, null]);
  await klick(p, '#start-ausflug button', 'Machen wir');
  await klick(p, '#ausflug-tage button', 'So 10.01.');
  await p.click('#ausflug-planen-los'); await w(p);
  check('Eingeplant, Vorschlag weg, Kachel aktuell', [(await db(p, id)).datum, await vorschlag(p), await kachel(p), await karteOffen(p)], ['2027-01-10', null, `So 10.01.: ${erster}`, false]);
  check('Seite wieder scrollbar', await p.evaluate(() => document.body.classList.contains('karte-offen')), false);
  await p.close();

  console.log('\n=== Bereich ===');
  p = await seite(VOLL);
  await p.click('#kachel-ausfluege'); await w(p);
  check('Titel', await p.textContent('#bereich-titel'), 'Unterwegs');
  check('Nur Ideen, Vergangenes eingeklappt', await namen(p), ['#Ideen', ...await p.evaluate(() => ausflugIdeen().map(x => x.name))]);
  check('Kein Überlauf (Bereich, langes Wort)', await ueberlauf(p), false);
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Ausflüge');
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Drinnen');
  check('Filter drinnen', (await namen(p)).slice(1), ['Senckenberg-Naturkundemuseumsausstellung']);
  check('Notiz: Link klickbar, HTML entschärft', await p.$eval('.ausflug[data-id=b] .ausflug-notiz', e => [e.querySelector('a').href, e.querySelectorAll('b').length]), ['https://www.senckenberg.de/museum?x=1&y=2', 0]);
  await klick(p, '#ausfluege-liste .ausflug-pille', 'Alle');
  check('Karten-Link: Adresse, sonst Name', await p.evaluate(() => ['a', 'c'].map(i => new URL(document.querySelector(`.ausflug[data-id=${i}] a`).href).searchParams.get('query'))), ['Siesmayerstraße 61, Frankfurt', 'Picknick am Lohrberg']);
  await p.click('.ausflug[data-id=a] button.ausflug-aktion'); await w(p);
  await p.fill('#ausflug-datum', '2027-01-31'); await w(p);
  check('Anderer Tag: keine Pille aktiv, Knopf nennt ihn', [await p.$$eval('#ausflug-tage .aktiv', e => e.length), await p.textContent('#ausflug-planen-los')], [0, 'Am So 31.01. einplanen']);
  await p.screenshot({ path: '/tmp/ausflug_planen.png' });
  await p.click('#ausflug-planen-los'); await w(p);
  check('Geplant steht oben', (await namen(p)).slice(0, 2), ['#Geplant', 'Palmengarten']);
  const kal = await p.$eval('.ausflug[data-id=a] a:last-of-type', e => { const q = new URL(e.href).searchParams; return ['text', 'dates', 'location'].map(k => q.get(k)); });
  check('Google-Kalender: ganztägig, Monatswechsel stimmt', kal, ['Palmengarten', '20270131/20270201', 'Siesmayerstraße 61, Frankfurt']);
  check('Kein Überlauf (geplant)', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/ausflug_bereich.png', fullPage: true });
  await p.click('.ausflug[data-id=a] button:text("Ändern")'); await w(p);
  await p.click('#ausflug-termin-weg'); await w(p);
  check('Doch nicht: wieder Idee', (await db(p, 'a')).datum, null);
  await p.click('.ausflug-waren'); await w(p);
  check('Waren wir schon klappt auf', (await namen(p)).includes('Zoo'), true);
  await p.click('.ausflug[data-id=w] button.ausflug-aktion'); await w(p);
  check('Zurück zu den Ideen', (await db(p, 'w')).datum, null);

  console.log('\n=== Anlegen, bearbeiten, löschen ===');
  await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  check('Ohne Namen: Hinweis, Karte bleibt', [await p.textContent('#ausflug-karte-status'), await karteOffen(p)], ['Bitte einen Namen eintragen.', true]);
  await p.fill('#ausflug-name', ' Kletterhalle '); await p.fill('#ausflug-adresse', 'Teststr. 1'); await klick(p, '#ausflug-tags button', 'Drinnen');
  await p.screenshot({ path: '/tmp/ausflug_neu.png' });
  await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  check('Gespeichert mit Haushalt und Person', await p.evaluate(() => { const x = window.__db.ausfluege.find(y => y.name === 'Kletterhalle'); return [x.adresse, x.tags, x.notiz, x.household_id, x.created_by]; }), ['Teststr. 1', ['Drinnen'], null, 'h1', 'u1']);
  await p.click('.ausflug[data-id=c] .ausflug-name'); await w(p);
  check('Bearbeiten vorausgefüllt', [await p.inputValue('#ausflug-name'), await p.$eval('#ausflug-tags .aktiv', e => e.dataset.tag)], ['Picknick am Lohrberg', 'Draußen']);
  await klick(p, '#ausflug-tags button', 'Draußen'); await klick(p, '#ausflug-form-idee .karte-knopf', 'Speichern');
  check('Geändert', (await db(p, 'c')).tags, []);
  await p.click('.ausflug[data-id=c] .ausflug-name'); await w(p); await p.click('#ausflug-loeschen'); await w(p);
  check('Gelöscht, Karte zu', [(await db(p, 'c')) || null, await karteOffen(p)], [null, false]);
  await p.goBack(); await w(p);
  check('Zurück führt zum Start', await p.isVisible('#start-view'), true);
  await p.close();

  console.log('\n=== Tabelle fehlt noch ===');
  p = await seite([], undefined, true);
  check('Rest der App läuft, Kachel behauptet nichts', [await vorschlag(p), await kachel(p), (await p.textContent('#kachel-info-liste')).length > 0], [null, '', true]);
  await p.close();

  console.log('\nJS-Fehler: ' + (errors.length ? errors.join('\n') : 'keine'));
  if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
  await browser.close();
})();
