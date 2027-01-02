// Unterwegs: zeitlich begrenzte Ideen. Flohmarkt (nur_am), Ausstellung (nur_bis),
// Vorwarnung, letzte Chance, Verpasst und "Nächstes Jahr wieder?".
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const fs = require('fs');
const BASIS = eval(fs.readFileSync('/tmp/essen_test.js', 'utf8').match(/const STUB = (`[\s\S]*?`);/)[1]);
const a = (id, name, mehr = {}) => ({ id, name, tags: [], adresse: null, notiz: null, datum: null, uebersprungen_woche: null, art: 'ausflug', maps_url: null, fazit: null,
  nur_am: null, nur_bis: null, zeit_pruefen: false, household_id: 'h1', created_by: 'u1', created_at: '2026-12-01T10:00:00Z', ...mehr });
const R = { art: 'restaurant' };
const FLOH = a('f', 'Flohmarkt', { nur_am: '2027-01-24' });      // ein Sonntag
const KUNST = a('k', 'Fotoausstellung', { nur_bis: '2027-02-14' });
const NORMAL = [a('p', 'Palmengarten'), a('q', 'Zoo'), a('r', 'Hot Pot', R), a('s', 'Da Mario', R)];
let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const errors = [];
  let ja = true;
  const fragen = [];
  async function seite(items, tag, essen = []) {
    const page = await browser.newPage({ viewport: { width: 320, height: 760 }, deviceScaleFactor: 2, locale: 'de-DE' });
    await page.clock.install({ time: new Date(tag + 'T10:00:00') });
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
    page.on('dialog', d => { fragen.push(d.message()); return ja ? d.accept() : d.dismiss(); });
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body: BASIS + `\nwindow.__db.ausfluege = ${JSON.stringify(items)}; window.__db.meal_plan = ${JSON.stringify(essen)};` }));
    await page.goto('file:///tmp/nest-test/index.html');
    await page.waitForTimeout(800);
    return page;
  }
  const w = (p, ms = 250) => p.waitForTimeout(ms);
  const db = (p, id) => p.evaluate(i => window.__db.ausfluege.find(x => x.id === i), id);
  const vorschlag = p => p.evaluate(() => { const e = document.getElementById('start-ausflug'); return e.style.display === 'none' ? null : e.querySelector('b').textContent; });
  const kopf = p => p.textContent('#start-ausflug > small');
  const pille = p => p.$$eval('#start-ausflug .ausflug-zeit-pille', e => e.map(x => x.textContent));
  const vorschau = p => p.$$eval('.start-vorschau b', e => e.map(x => x.textContent));
  const klick = (p, sel, text) => p.locator(sel).getByText(text, { exact: true }).first().click().then(() => w(p));
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const karte = p => p.isVisible('#ausflug-karte');
  const bereich = async p => { await p.evaluate(() => { showTab('ausfluege'); }); await w(p); };
  const namen = p => p.$$eval('#ausfluege-liste > *', e => e.map(x => x.matches('h3') ? '#' + x.textContent : x.matches('.ausflug-waren') ? '>' + x.textContent : x.matches('.ausflug') ? x.querySelector('.ausflug-name').textContent : null).filter(Boolean));
  const inListe = (p, id, sel) => p.$$eval(`.ausflug[data-id=${id}] ${sel}`, e => e.map(x => x.textContent.trim()));
  const speichern = async p => { await p.click('#ausflug-form-idee > .karte-knopf'); await w(p, 300); };
  const status = p => p.textContent('#ausflug-karte-status');
  let p;

  console.log('=== Vorwarnung in der Woche davor ===');
  p = await seite([FLOH, ...NORMAL], '2027-01-10');
  check('Zwei Wochen vorher (Sonntag): noch nichts', await vorschau(p), []); await p.close();
  p = await seite([FLOH, ...NORMAL], '2027-01-11');
  check('Montag davor: Vorwarnung', await vorschau(p), ['📅 So 24.01.: Flohmarkt']);
  check('Darunter der normale Vorschlag, nicht der Flohmarkt', NORMAL.map(x => x.name).includes((await vorschlag(p)).replace('🍽️ ', '')), true);
  check('Kein Überlauf', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/termine_vorwarnung.png' });
  await klick(p, '#start-ausflug button', 'Diese Woche nicht');
  check('„Diese Woche nicht“ winkt den Flohmarkt nicht mit ab', [await vorschlag(p), await vorschau(p), (await db(p, 'f')).uebersprungen_woche], [null, ['📅 So 24.01.: Flohmarkt'], null]);
  await klick(p, '.start-vorschau button', 'Vormerken');
  check('Vormerken plant direkt den Tag, ohne Karte', [(await db(p, 'f')).datum, await karte(p), await vorschau(p)], ['2027-01-24', false, []]);
  check('Kachel nennt ihn', await p.textContent('#kachel-info-ausfluege'), 'So 24.01.: Flohmarkt'); await p.close();
  p = await seite([FLOH, ...NORMAL], '2027-01-13');
  await klick(p, '.start-vorschau button', 'Diesmal nicht');
  check('Diesmal nicht: weg, normaler Vorschlag bleibt', [await vorschau(p), (await vorschlag(p)) !== null, (await db(p, 'f')).uebersprungen_woche], [[], true, '2027-01-18']);
  const abgewinkt = await db(p, 'f'); await p.close();
  p = await seite([abgewinkt, ...NORMAL], '2027-01-18');
  check('… und bleibt auch in seiner Woche still', (await vorschlag(p)) !== 'Flohmarkt', true); await p.close();
  p = await seite([FLOH, a('m', 'Konzert', { nur_am: '2027-01-20' })], '2027-01-17');
  check('Zwei Termine: nach Datum', await vorschau(p), ['📅 Mi 20.01.: Konzert', '📅 So 24.01.: Flohmarkt']); await p.close();

  console.log('\n=== In der Woche des Termins ===');
  for (const tag of ['2027-01-18', '2027-01-21', '2027-01-24']) {
    p = await seite([...NORMAL, FLOH], tag);
    check(`${tag}: drängelt sich vor`, [await vorschlag(p), await kopf(p), await pille(p)], ['Flohmarkt', 'Nur diese Woche', [tag === '2027-01-24' ? 'Nur heute' : 'Nur am So 24.01.']]);
    await p.close();
  }
  p = await seite([...NORMAL, FLOH], '2027-01-18');
  await p.screenshot({ path: '/tmp/termine_woche.png' });
  await klick(p, '#start-ausflug button', '+ Restaurant dazu');
  check('Doppelpack nennt den Tag', await kopf(p), 'Euer Plan für So 24.01.');
  await klick(p, '#start-ausflug button', 'Machen wir');
  check('Beides direkt am Sonntag', [(await db(p, 'f')).datum, await p.evaluate(() => window.__db.ausfluege.filter(x => x.art === 'restaurant' && x.datum).map(x => x.datum)), await karte(p), await vorschlag(p)], ['2027-01-24', ['2027-01-24'], false, null]);
  await p.close();
  p = await seite([...NORMAL, FLOH], '2027-01-18');
  await klick(p, '#start-ausflug button', 'Andere Idee');
  check('Andere Idee: weiter mit dem normalen Lostopf', NORMAL.map(x => x.name).includes((await vorschlag(p)).replace('🍽️ ', '')), true); await p.close();
  p = await seite([a('p', 'Palmengarten', { datum: '2027-01-23' }), ...NORMAL.slice(1), FLOH], '2027-01-18');
  check('Samstag verplant, Sonntag frei: Flohmarkt meldet sich trotzdem, sonst nichts', [await vorschlag(p), (await p.$$eval('#start-ausflug button', e => e.map(x => x.textContent)))], ['Flohmarkt', ['Machen wir', 'Diese Woche nicht']]); await p.close();
  p = await seite([a('p', 'Palmengarten', { datum: '2027-01-24' }), ...NORMAL.slice(1), FLOH], '2027-01-18');
  check('Sonntag selbst verplant: Ruhe', await vorschlag(p), null); await p.close();
  p = await seite([...NORMAL, a('m', 'Konzert', { nur_am: '2027-01-20' })], '2027-01-18');
  check('Konzert am Mittwoch rutscht nicht durch', await vorschlag(p), 'Konzert'); await p.close();
  p = await seite([...NORMAL, a('m', 'Konzert', { nur_am: '2027-01-20' })], '2027-01-21');
  check('Am Tag danach nicht mehr', (await vorschlag(p)) !== 'Konzert', true); await p.close();
  p = await seite([a('r', 'Hot Pot', { ...R, datum: '2027-01-20' }), ...NORMAL.slice(0, 2)], '2027-01-18');
  check('Mittwoch schon etwas geplant: kein zweiter Vorschlag', await vorschlag(p), null); await p.close();

  console.log('\n=== Restaurant mit Termin und der Essensplan ===');
  const essen = [{ id: 'e1', household_id: 'h1', datum: '2027-01-24', mahlzeit: 'abend', text: 'Lasagne', fuer: null }];
  const popup = a('u', 'Pop-up Ramen', { ...R, nur_am: '2027-01-24' });
  p = await seite([popup], '2027-01-18', essen);
  ja = false; fragen.length = 0;
  await klick(p, '#start-ausflug button', 'Machen wir');
  check('Abend belegt: gefragt, bei Nein bleibt alles', [fragen.length, (await db(p, 'u')).datum, await p.evaluate(() => window.__db.meal_plan.length), await vorschlag(p)], [1, null, 1, '🍽️ Pop-up Ramen']);
  ja = true;
  await klick(p, '#start-ausflug button', 'Machen wir');
  check('Bei Ja geplant und ersetzt', [(await db(p, 'u')).datum, await p.evaluate(() => window.__db.meal_plan.length)], ['2027-01-24', 0]); await p.close();

  console.log('\n=== Ausstellung ===');
  p = await seite([...NORMAL, KUNST], '2027-01-25');
  check('Drei Wochenenden vorher: normal im Lostopf', await p.evaluate(() => letzteChance(ausfluege.find(x => x.id === 'k'))), false); await p.close();
  for (const [tag, text] of [['2027-02-01', 'Bis 14.02. · noch 2 Wochenenden'], ['2027-02-07', 'Bis 14.02. · noch 2 Wochenenden'], ['2027-02-08', 'Bis 14.02. · letztes Wochenende'], ['2027-02-14', 'Nur noch heute']]) {
    p = await seite([...NORMAL, KUNST], tag);
    check(`${tag}: letzte Chance`, [await vorschlag(p), await kopf(p), await pille(p)], ['Fotoausstellung', 'Letzte Chance', [text]]);
    if (tag === '2027-02-01') { await p.screenshot({ path: '/tmp/termine_letzte.png' }); check('Kein Überlauf', await ueberlauf(p), false); }
    await p.close();
  }
  p = await seite([...NORMAL, KUNST], '2027-02-15');
  check('Vorbei: nicht mehr vorgeschlagen', [(await vorschlag(p)) !== 'Fotoausstellung', await p.evaluate(() => ausflugVorschlagbar().some(x => x.id === 'k'))], [true, false]); await p.close();
  p = await seite([a('k', 'Ausstellung', { nur_bis: '2027-02-10' })], '2027-02-08');
  check('Endet am Mittwoch', await pille(p), ['Bis 10.02. · nur noch diese Woche']);
  await klick(p, '#start-ausflug button', 'Machen wir');
  check('Planen: nur Tage, die noch gehen', [await p.$$eval('#ausflug-tage button', e => e.map(x => x.textContent)), await p.textContent('#ausflug-planen-zeit'), await p.getAttribute('#ausflug-datum', 'max')], [['Di 09.02.', 'Mi 10.02.'], 'Geht nur bis Mi 10.02.', '2027-02-10']);
  await p.evaluate(() => waehleAusflugDatum('2027-02-13')); await p.click('#ausflug-planen-los'); await w(p);
  check('Nach dem Ende: abgelehnt', [await status(p), (await db(p, 'k')).datum], ['Das geht nur bis Mi 10.02.', null]);
  await klick(p, '#ausflug-tage button', 'Mi 10.02.'); await p.click('#ausflug-planen-los'); await w(p);
  check('Letzter Tag geht', (await db(p, 'k')).datum, '2027-02-10'); await p.close();
  p = await seite([FLOH, KUNST, ...NORMAL], '2027-01-18');
  check('Flohmarkt vor Ausstellung', await vorschlag(p), 'Flohmarkt'); await p.close();
  p = await seite([a('f', 'Flohmarkt', { nur_am: '2027-02-14' }), a('u', 'Pop-up', { ...R, nur_bis: '2027-02-12' })], '2027-02-08');
  check('Kein Doppelpack, wenn es keinen gemeinsamen Tag gibt', (await p.$$eval('#start-ausflug button', e => e.map(x => x.textContent))).some(t => /dazu/.test(t)), false); await p.close();

  console.log('\n=== Eintragen ===');
  p = await seite(NORMAL, '2027-01-11'); await bereich(p);
  await p.click('#tab-ausfluege .add-toggle-card'); await w(p);
  const zeit = p => p.$$eval('#ausflug-zeit button', e => e.map(x => (x.classList.contains('aktiv') ? '*' : '') + x.textContent));
  check('Steht auf „Immer“, kein Datumsfeld', [await zeit(p), await p.isVisible('#ausflug-zeit-datum')], [['*Immer', 'Nur am', 'Nur bis'], false]);
  await p.fill('#ausflug-name', 'Flohmarkt'); await klick(p, '#ausflug-zeit button', 'Nur am');
  await speichern(p); check('Ohne Datum: Rückfrage', [await status(p), await karte(p)], ['An welchem Tag ist das?', true]);
  await p.fill('#ausflug-zeit-datum', '2027-01-03'); await speichern(p);
  check('Vergangenheit: abgelehnt', await status(p), 'Das Datum liegt in der Vergangenheit.');
  check('Meldung ist ganz zu sehen', await p.$eval('#ausflug-karte-status', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), true);
  await p.fill('#ausflug-zeit-datum', '2027-01-24'); await p.screenshot({ path: '/tmp/termine_karte.png' });
  check('Kein Überlauf (Karte)', await ueberlauf(p), false);
  check('Alle drei Pillen in einer Zeile', await p.$$eval('#ausflug-zeit button', e => new Set(e.map(x => x.offsetTop)).size), 1);
  await speichern(p);
  const neu = await p.evaluate(() => { const x = window.__db.ausfluege.find(y => y.name === 'Flohmarkt'); return x && [x.nur_am, x.nur_bis, x.zeit_pruefen, x.id]; });
  check('Gespeichert', neu.slice(0, 3), ['2027-01-24', null, false]);
  check('Steht oben in den Ideen', (await namen(p)).slice(0, 2), ['#Ideen', 'Flohmarkt']);
  await p.locator('.ausflug-name', { hasText: 'Flohmarkt' }).click(); await w(p);
  check('Bearbeiten vorausgefüllt', [await zeit(p), await p.inputValue('#ausflug-zeit-datum')], [['Immer', '*Nur am', 'Nur bis'], '2027-01-24']);
  await klick(p, '#ausflug-zeit button', 'Nur bis'); await speichern(p);
  check('Umgestellt auf „bis“: nie beides', await p.evaluate(() => { const x = window.__db.ausfluege.find(y => y.name === 'Flohmarkt'); return [x.nur_am, x.nur_bis]; }), [null, '2027-01-24']);
  await p.locator('.ausflug-name', { hasText: 'Flohmarkt' }).click(); await w(p); await klick(p, '#ausflug-zeit button', 'Immer'); await speichern(p);
  check('Zurück auf „Immer“', await p.evaluate(() => { const x = window.__db.ausfluege.find(y => y.name === 'Flohmarkt'); return [x.nur_am, x.nur_bis]; }), [null, null]);
  await p.close();
  p = await seite([a('p', 'Palmengarten', { uebersprungen_woche: '2027-01-18' })], '2027-01-18'); await bereich(p);
  await p.click('#tab-ausfluege .add-toggle-card'); await w(p); await p.fill('#ausflug-name', 'Straßenfest'); await klick(p, '#ausflug-zeit button', 'Nur am'); await p.fill('#ausflug-zeit-datum', '2027-01-23'); await speichern(p);
  check('Woche abgewinkt, neuer fester Termin meldet sich trotzdem', await vorschlag(p), 'Straßenfest'); await p.close();

  console.log('\n=== Geplantes ändern ===');
  p = await seite([{ ...FLOH, datum: '2027-01-24' }, { ...KUNST, datum: '2027-02-06' }], '2027-01-18'); await bereich(p);
  await klick(p, '.ausflug[data-id=f] button', '📅 Ändern');
  check('Fester Termin: nur der Tag und der Weg zurück', [await p.textContent('#ausflug-karte-titel'), await p.isVisible('#ausflug-datum'), await p.isVisible('#ausflug-planen-los'), await p.isVisible('#ausflug-termin-weg')], ['Steht im Plan', false, false, true]);
  await p.click('#ausflug-termin-weg'); await w(p);
  check('Doch nicht', (await db(p, 'f')).datum, null);
  await klick(p, '.ausflug[data-id=f] button', '📅 Planen'); check('Und wieder geplant', (await db(p, 'f')).datum, '2027-01-24');
  await klick(p, '.ausflug[data-id=k] button', '📅 Ändern');
  check('Danach hat eine andere Idee wieder Datum und Knopf', [await p.isVisible('#ausflug-datum'), await p.isVisible('#ausflug-planen-los')], [true, true]);
  await p.goBack(); await w(p);
  await p.click('.ausflug[data-id=f] .ausflug-name'); await w(p); await p.fill('#ausflug-zeit-datum', '2027-01-31'); await speichern(p);
  check('Flohmarkt verlegt: der Plan zieht mit', [(await db(p, 'f')).nur_am, (await db(p, 'f')).datum], ['2027-01-31', '2027-01-31']);
  await p.click('.ausflug[data-id=k] .ausflug-name'); await w(p); await p.fill('#ausflug-zeit-datum', '2027-02-01'); await speichern(p);
  check('Ende vor dem Plan: abgelehnt', [await status(p), (await db(p, 'k')).nur_bis], ['Ihr habt es für Sa 06.02. geplant, das wäre danach.', '2027-02-14']);
  await p.close();

  console.log('\n=== Verpasst und nächstes Jahr ===');
  const lang = a('l', 'Kunsthandwerkermarktsonntagsfest', { nur_am: '2027-02-06' });
  p = await seite([...NORMAL, KUNST, lang, FLOH, a('x', 'Weihnachtsmarkt', { nur_bis: '2026-12-22', datum: '2026-12-20' }), a('z', 'Therme', { datum: '2026-12-19' })], '2027-01-25'); await bereich(p);
  check('Reihenfolge: früheste Frist oben, Verpasstes und Besuchtes eingeklappt', await namen(p), ['#Ideen', lang.name, 'Fotoausstellung', 'Palmengarten', 'Zoo', 'Hot Pot', 'Da Mario', '>Verpasst (1) ▾', '>Waren wir schon (2) ▾']);
  check('Kachel zählt Verpasstes nicht', await p.textContent('#kachel-info-ausfluege'), '6 Ideen · nichts geplant');
  await p.click('[data-was=verpasst]'); await w(p);
  check('Verpasst: Datum, Frage, kein Planen', [await inListe(p, 'f', '.ausflug-zeit-pille'), await inListe(p, 'f', 'button:not(.ausflug-name)')], [['War am So 24.01.'], ['🔁 Ja', '🗑 Weg damit']]);
  check('Kein Überlauf (Liste, langes Wort)', await ueberlauf(p), false);
  await p.screenshot({ path: '/tmp/termine_liste.png', fullPage: true });
  await p.click('.ausflug[data-id=f] .ausflug-name'); await w(p); await p.fill('#ausflug-notiz', 'Lohnt sich'); await speichern(p);
  check('Verpasstes lässt sich bearbeiten, ohne das Datum zu ändern', [(await db(p, 'f')).notiz, (await db(p, 'f')).nur_am], ['Lohnt sich', '2027-01-24']);
  await klick(p, '.ausflug[data-id=f] button', '🔁 Ja');
  const f = await db(p, 'f');
  check('Ja: selber Wochentag, ein Jahr später, mit Hinweis', [f.nur_am, new Date(f.nur_am).getDay(), f.datum, f.uebersprungen_woche, f.zeit_pruefen], ['2028-01-23', 0, null, null, true]);
  check('Steht wieder bei den Ideen, mit Jahr', await inListe(p, 'f', '.ausflug-zeit-pille'), ['Nur am So 23.01.2028', 'Datum prüfen']);
  await p.click('.ausflug-waren:not([data-was])'); await w(p);
  check('Besucht und vorbei: nächstes Jahr statt zurück zu den Ideen', await inListe(p, 'x', 'button:not(.ausflug-name)'), ['🔁 Ja']);
  check('Besucht ohne Frist: wie bisher', await inListe(p, 'z', 'button:not(.ausflug-name)'), ['↩ Wieder zu den Ideen']);
  await klick(p, '.ausflug[data-id=x] button', '🔁 Ja');
  check('Weihnachtsmarkt kommt wieder', [(await db(p, 'x')).nur_bis, (await db(p, 'x')).datum], ['2027-12-21', null]);
  await p.click('.ausflug[data-id=f] .ausflug-name'); await w(p);
  check('Karte fragt nach dem Datum', await p.isVisible('#ausflug-zeit-pruefen'), true);
  await speichern(p); check('Speichern bestätigt es', (await db(p, 'f')).zeit_pruefen, false); await p.close();
  p = await seite([{ ...FLOH, nur_am: '2024-02-29' }], '2027-01-25'); await bereich(p); await p.click('[data-was=verpasst]'); await w(p); await klick(p, '.ausflug[data-id=f] button', '🔁 Ja');
  const alt = (await db(p, 'f')).nur_am; check('Jahre später getippt: trotzdem in der Zukunft, selber Wochentag', [alt > '2027-01-25', new Date(alt).getDay()], [true, new Date('2024-02-29').getDay()]); await p.close();
  p = await seite([FLOH], '2027-01-25'); await bereich(p); await p.click('[data-was=verpasst]'); await w(p);
  ja = false; await klick(p, '.ausflug[data-id=f] button', '🗑 Weg damit'); check('Weg damit fragt nach', !!(await db(p, 'f')), true);
  ja = true; await klick(p, '.ausflug[data-id=f] button', '🗑 Weg damit'); check('… und löscht dann', await p.evaluate(() => window.__db.ausfluege.length), 0); await p.close();
  p = await seite([a('h', 'Pop-up', { ...R, nur_bis: '2026-09-30', datum: '2026-09-20', fazit: 'ja' })], '2027-01-25');
  check('❤️-Restaurant, das es nicht mehr gibt, kommt nicht wieder', await vorschlag(p), null); await p.close();

  check('Keine JS-Fehler', errors, []);
  await browser.close();
  console.log(failures ? `\n>>> ${failures} FEHLGESCHLAGEN` : '\n>>> ALLE TESTS BESTANDEN');
  process.exit(failures ? 1 : 0);
})();
