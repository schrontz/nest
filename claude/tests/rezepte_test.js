// Skillet-Rezepte im Essensplan: Vorschläge, Verknüpfung, Rezept-Karte, Einkauf.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
let STUB = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1]);
// Die beiden Lese-Funktionen aus skillet.sql. r1–r3 gehören Jan (u1), r4 der Partnerin.
STUB = STUB.replace("rpc: n => Promise.resolve(", `rpc: (n, p) => n === 'sk_haushalt_rezepte'
    ? (window.__rpc.push(n), Promise.resolve(window.__rezeptFehler ? { data:null, error:{message:'kaputt'} } : { data: window.__rezepte.map(r => ({ id:r.id, user_id:r.user_id, titel:r.titel })), error:null }))
    : n === 'sk_haushalt_rezept'
    ? (window.__rpc.push(n), new Promise(ok => setTimeout(() => ok(window.__rezeptFehler ? { data:null, error:{message:'kaputt'} } : { data: window.__rezepte.filter(r => r.id === p.rezept), error:null }), window.__warten || 0)))
    : Promise.resolve(`);
STUB = `window.__rpc = []; window.__rezepte = [
  { id:'r1', user_id:'u1', titel:'Tomaten-Pasta', basis_portionen:2, zutaten:null, anleitung:'x',
    zutaten_strukturiert:[{menge:250,einheit:'gr',name:'Spaghetti'},{menge:1,einheit:'Dose',name:'Tomaten, gehackt'},{menge:2,einheit:'EL',name:'Paprika'},{menge:3,einheit:null,name:'Zwiebeln'},
      {menge:1.5,einheit:null,name:'Ei(er)'},{menge:null,einheit:null,name:'Salz und Pfeffer'},{menge:2,einheit:'EL',name:'Öl, neutrales'},{menge:700,einheit:'ml',name:'warmes Wasser'},{menge:null,einheit:null,name:'<b>Zuckerschoten</b>'}],
    anleitung_schritte:['Zubereitung:','Nudelwasser aufsetzen.','<i>Köcheln</i> lassen.'] },
  { id:'r2', user_id:'u1', titel:'Gebratener Reis mit Tofu und Ei von Parmigiana', basis_portionen:4, zutaten:null, anleitung:null, zutaten_strukturiert:[{menge:300,einheit:'g',name:'Reis'}], anleitung_schritte:null },
  { id:'r3', user_id:'u1', titel:'Omas Suppe', basis_portionen:null, zutaten:'500 g Kartoffeln\\nSalz', anleitung:'Alles kochen.', zutaten_strukturiert:null, anleitung_schritte:null },
  { id:'r4', user_id:'u2', titel:'Porridge', basis_portionen:1, zutaten:null, anleitung:null, zutaten_strukturiert:[{menge:50,einheit:'g',name:'Haferflocken'}], anleitung_schritte:['Rühren.'] }
];` + STUB;

let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  async function neu(breite, stub = STUB) {
    const page = await browser.newPage({ viewport: { width: breite, height: 800 }, deviceScaleFactor: 2 });
    await page.clock.install({ time: new Date('2026-09-25T10:00:00') });
    page.fehler = [];
    page.on('pageerror', e => page.fehler.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_/.test(m.text())) page.fehler.push('KONSOLE: '+m.text()); });
    page.on('dialog', d => d.accept());
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r =>
      r.fulfill({ status:200, contentType:'application/javascript', body:stub }));
    await page.goto('file://' + path.resolve('/tmp/nest-test/index.html'));
    await page.waitForTimeout(900);
    await page.click('#kachel-essen');
    await page.waitForTimeout(250);
    return page;
  }
  const platz = (d, m) => `#meal-plan-list li.essen-tag[data-datum="${d}"] .essen-platz[data-mahlzeit="${m}"]`;
  const text = async (p, sel) => (await p.$$eval(sel, e => e.map(x => x.innerText.replace(/\s+/g, ' ').trim())));
  const tippe = async (p, id, t) => { await p.fill('#meal-text-' + id, t); await p.waitForTimeout(150); };
  const plan = (p, d, m) => p.evaluate(([d, m]) => { const x = window.__db.meal_plan.find(x => x.datum === d && x.mahlzeit === m); return x ? [x.text, x.rezept_id || null] : null; }, [d, m]);
  const sichern = async p => { await p.focus('.essen-formular input'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); };

  let p = await neu(320);
  console.log('=== Vorschläge ===');
  check('Ohne Rezept im Plan werden keine Rezepte geladen', await p.evaluate(() => window.__rpc), []);
  await p.click(platz('2026-09-26', 'abend') + ' .essen-leer');
  await p.waitForTimeout(150);
  await tippe(p, 'neu', 'Tom');
  check('Rezept wird vorgeschlagen, mit Name', await text(p, '#meal-vorschlaege-neu button'), ['📖 Tomaten-Pasta Rezept von Jan']);
  await tippe(p, 'neu', 'pa');
  check('Treffer am Anfang vor Treffern mittendrin, dort Rezepte zuerst', await text(p, '#meal-vorschlaege-neu button'),
    ['Pasta Hackfleisch zuletzt 25.09.', '📖 Tomaten-Pasta Rezept von Jan', '📖 Gebratener Reis mit Tofu und Ei von Parmigiana Rezept von Jan']);
  await tippe(p, 'neu', 'Tom');
  await p.click('#meal-vorschlaege-neu button');
  check('Tipp füllt nur den Namen ein', await p.inputValue('#meal-text-neu'), 'Tomaten-Pasta');
  await sichern(p);
  check('Gespeichert mit Rezept', await plan(p, '2026-09-26', 'abend'), ['Tomaten-Pasta', 'r1']);
  check('Link am Eintrag, nur dort', [await text(p, platz('2026-09-26', 'abend') + ' .essen-rezept'), await p.$$eval('.essen-rezept', e => e.length)], [['📖 Rezept'], 1]);

  await p.click(platz('2026-09-22', 'abend') + ' .essen-leer');
  await p.waitForTimeout(150);
  await tippe(p, 'neu', 'Tom');
  check('Schon geplant: Rezept und Gericht sind ein Vorschlag', await text(p, '#meal-vorschlaege-neu button'), ['📖 Tomaten-Pasta Rezept von Jan · geplant 26.09.']);
  await tippe(p, 'neu', 'omas suppe');
  await sichern(p);
  check('Genau getippter Titel verknüpft auch ohne Vorschlag', await plan(p, '2026-09-22', 'abend'), ['omas suppe', 'r3']);

  console.log('\n=== Ändern ===');
  const bearbeite = async t => {
    await p.click(platz('2026-09-26', 'abend') + ' .essen-eintrag'); await p.waitForTimeout(150);
    const id = await p.$eval('.essen-formular input', e => e.id.replace('meal-text-', ''));
    if (t !== null) await tippe(p, id, t);
    await sichern(p);
    return plan(p, '2026-09-26', 'abend');
  };
  check('Unverändert speichern behält das Rezept', await bearbeite(null), ['Tomaten-Pasta', 'r1']);
  check('Ergänzter Name behält das Rezept', await bearbeite('Tomaten-Pasta mit Salat'), ['Tomaten-Pasta mit Salat', 'r1']);
  check('Anderes Gericht löst es', await bearbeite('Pizza'), ['Pizza', null]);
  check('Kein Link mehr', await p.$$eval(platz('2026-09-26', 'abend') + ' .essen-rezept', e => e.length), 0);
  await p.click(platz('2026-09-26', 'abend') + ' .essen-eintrag'); await p.waitForTimeout(150);
  let mid = await p.$eval('.essen-formular input', e => e.id.replace('meal-text-', ''));
  await tippe(p, mid, 'Gebr');
  await p.click(`#meal-vorschlaege-${mid} button`);
  await tippe(p, mid, 'Gebratener Reis');
  await sichern(p);
  check('Langer Rezeptname darf gekürzt werden', await plan(p, '2026-09-26', 'abend'), ['Gebratener Reis', 'r2']);

  console.log('\n=== Reste ===');
  await p.click(platz('2026-09-26', 'abend') + ' .essen-eintrag'); await p.waitForTimeout(150);
  await p.click('.rest-knopf'); await p.waitForTimeout(300);
  check('Der Rest hat kein Rezept', await plan(p, '2026-09-27', 'mittag'), ['Gebratener Reis', null]);
  check('Keine Fehler bis hier', p.fehler, []);
  await p.close();

  console.log('\n=== Rezept-Karte ===');
  const MIT = STUB.replace("text:'Pasta Hackfleisch',    fuer:null,", "text:'Tomaten-Pasta', rezept_id:'r1', fuer:null,")
    .replace("text:'Salat im Büro',        fuer:'u2',", "text:'Porridge', rezept_id:'r4', fuer:'u2',")
    .replace("text:'Ofengemüse',           fuer:null,", "text:'Suppe', rezept_id:'r3', fuer:null,")
    .replace("text:'Flammkuchen',", "text:'Gelöschtes', rezept_id:'weg',");
  for (const breite of [320, 390]) {
    p = await neu(breite, MIT);
    check(`[${breite}] Links beim Öffnen da, kein Link zu Gelöschtem`, await text(p, '.essen-rezept'), ['📖 Rezept', '📖 Rezept', '📖 Rezept']);
    await p.locator(platz('2026-09-25', 'abend')).scrollIntoViewIfNeeded();
    await p.screenshot({ path: `/tmp/rezept_plan_${breite}.png` });
    await p.click(platz('2026-09-25', 'abend') + ' .essen-rezept'); await p.waitForTimeout(250);
    check(`[${breite}] Kopf`, await text(p, '#rezept-titel, #rezept-unterzeile'), ['Tomaten-Pasta', 'Rezept von Jan · Freitagabend']);
    check(`[${breite}] Zutaten für 2`, (await text(p, '.rezept-zutaten li')).slice(0, 5), ['250 gr Spaghetti', '1 Dose Tomaten, gehackt', '2 EL Paprika', '3 Zwiebeln', '1,5 Ei(er)']);
    check(`[${breite}] HTML bleibt Text`, (await text(p, '.rezept-zutaten li')).pop(), '<b>Zuckerschoten</b>');
    check(`[${breite}] Schritte ohne „Zubereitung:“`, await text(p, '.rezept-schritte li'), ['Nudelwasser aufsetzen.', '<i>Köcheln</i> lassen.']);
    await p.screenshot({ path: `/tmp/rezept_karte_${breite}.png` });
    check(`[${breite}] Nichts ragt seitlich heraus`, await p.evaluate(() => { const b = document.querySelector('#rezept-karte .karte-schwebend').getBoundingClientRect();
      return [...document.querySelectorAll('#rezept-karte *')].filter(e => e.getBoundingClientRect().right > b.right + 1).length + (document.documentElement.scrollWidth > innerWidth ? 100 : 0); }), 0);
    if (breite === 320) { await p.close(); continue; }

    await p.click('.rezept-portionen button:last-child'); await p.click('.rezept-portionen button:last-child');
    check('4 Portionen: verdoppelt', [(await text(p, '.rezept-portionen span'))[0], ...(await text(p, '.rezept-zutaten li')).slice(0, 4)], ['4 Portionen', '500 gr Spaghetti', '2 Dose Tomaten, gehackt', '4 EL Paprika', '6 Zwiebeln']);
    for (let i = 0; i < 3; i++) await p.click('.rezept-portionen button:first-child');
    check('Unter 1 geht nicht', [await text(p, '.rezept-portionen span'), await p.isDisabled('.rezept-portionen button:first-child')], [['1 Portion'], true]);
    await p.click('.rezept-portionen button:last-child'); await p.click('.rezept-portionen button:last-child');
    check('Kochmodus führt nach Skillet', await p.getAttribute('.rezept-knoepfe a', 'href'), 'https://schrontz.github.io/skillet/?kochen=r1');
    check('Sagt, was nicht auf die Liste kommt', await text(p, '.rezept-zuhause'), ['Auf die Liste kommt alles außer Salz und Pfeffer, Öl, warmes Wasser – das ist meist im Haus.']);

    await p.goBack(); await p.waitForTimeout(200);
    check('Zurück schließt nur die Karte', [await p.isVisible('#rezept-karte'), await p.isVisible('#tab-essen'), await p.evaluate(() => document.body.classList.contains('karte-offen'))], [false, true, false]);
    await p.click(platz('2026-09-25', 'abend') + ' .essen-rezept'); await p.waitForTimeout(200);
    await p.click('#rezept-karte .karte-zu'); await p.waitForTimeout(200);
    check('✕ schließt', [await p.isVisible('#rezept-karte'), await p.isVisible('#tab-essen')], [false, true]);

    console.log('\n=== Auf die Liste ===');
    await p.click(platz('2026-09-25', 'abend') + ' .essen-rezept'); await p.waitForTimeout(200);
    await p.click('.rezept-portionen button:last-child');
    await p.click('.rezept-knoepfe button'); await p.waitForTimeout(400);
    check('Artikel-Karten offen, Rezept zu', [await p.isVisible('#tab-artikel'), await p.isVisible('#rezept-karte'), await p.textContent('#karte-titel'), await p.textContent('#karte-unterzeile')],
      [true, false, 'Aus dem Essensplan', 'Tomaten-Pasta · Zutat 1 von 6']);
    check('Für 3 Portionen umgerechnet, ganze Stücke aufgerundet', await p.evaluate(() => karte.eintraege.map(e => [e.menge, e.einheit, e.name])),
      [[375, 'gramm', 'Spaghetti'], [2, 'dose', 'Tomaten, gehackt'], [null, 'stueck', 'Paprika'], [5, 'stueck', 'Zwiebeln'], [3, 'stueck', 'Ei'], [null, 'stueck', '<b>Zuckerschoten</b>']]);
    await p.click('#karte-rest'); await p.waitForTimeout(400);
    check('Landet auf der Einkaufsliste', await p.evaluate(() => window.__db.shopping_items.filter(i => i.status === 'offen' && i.name === 'Spaghetti').map(i => [i.menge, i.einheit])), [[375, 'gramm']]);
    await p.goBack(); await p.waitForTimeout(250);
    check('Von dort zurück in den Essensplan', [await p.isVisible('#tab-essen'), await p.isVisible('#tab-artikel'), await p.isVisible('#rezept-karte')], [true, false, false]);
    await p.goBack(); await p.waitForTimeout(250);
    check('Noch einmal zurück: Start', await p.isVisible('#start-view'), true);
    await p.click('#kachel-essen'); await p.waitForTimeout(250);

    console.log('\n=== Andere Rezepte ===');
    await p.click(platz('2026-09-25', 'mittag') + ' .essen-rezept'); await p.waitForTimeout(200);
    check('Rezept der Partnerin: kein Kochmodus', [await text(p, '#rezept-unterzeile'), await p.$$eval('.rezept-knoepfe a', e => e.length), await text(p, '.rezept-knoepfe button')], [['Rezept von Partnerin · Freitagmittag'], 0, ['🛒 Auf die Liste']]);
    await p.goBack(); await p.waitForTimeout(150);
    await p.click(platz('2026-09-27', 'abend') + ' .essen-rezept'); await p.waitForTimeout(200);
    check('Altes Rezept nur mit Freitext', [await text(p, '.rezept-zutaten li'), await text(p, '.rezept-text'), await p.$$eval('.rezept-portionen', e => e.length)], [['500 g Kartoffeln', 'Salz'], ['Alles kochen.'], 0]);
    await p.goBack(); await p.waitForTimeout(150);
    check('Keine Fehler bis hier', p.fehler, []);

    await p.evaluate(() => { window.__warten = 600; });
    await p.click(platz('2026-09-25', 'abend') + ' .essen-rezept'); await p.waitForTimeout(100);
    check('Beim Laden steht etwas da', await text(p, '#rezept-inhalt'), ['Lade Rezept …']);
    await p.goBack(); await p.waitForTimeout(100);
    await p.click(platz('2026-09-27', 'abend') + ' .essen-rezept'); await p.waitForTimeout(550);
    check('Späte Antwort landet nicht in der falschen Karte', await text(p, '#rezept-inhalt'), ['Lade Rezept …']);
    await p.waitForTimeout(400);
    check('Richtiges Rezept kommt an', await text(p, '.rezept-text'), ['Alles kochen.']);
    await p.goBack(); await p.waitForTimeout(150);
    await p.evaluate(() => { window.__rezeptFehler = true; window.__warten = 0; });
    await p.click(platz('2026-09-25', 'abend') + ' .essen-rezept'); await p.waitForTimeout(200);
    check('Ladefehler verständlich', await text(p, '#rezept-inhalt'), ['Das Rezept ließ sich nicht laden. Versuch es gleich nochmal.']);
    await p.close();
  }

  console.log('\n=== Rezepte nicht erreichbar ===');
  p = await neu(390, 'window.__rezeptFehler = true;' + MIT);
  check('Plan steht trotzdem, nur ohne Link', [await p.$$eval('li.essen-tag', e => e.length), await p.$$eval('.essen-rezept', e => e.length)], [7, 0]);
  await p.click(platz('2026-09-26', 'abend') + ' .essen-leer'); await p.waitForTimeout(150);
  await tippe(p, 'neu', 'chi');
  check('Vorschläge aus dem Plan gehen weiter', await text(p, '#meal-vorschlaege-neu button'), ['Chili sin Carne zuletzt 25.09.']);
  await p.evaluate(() => cancelEditMeal());
  await p.click(platz('2026-09-25', 'abend') + ' .essen-eintrag'); await p.waitForTimeout(150);
  await sichern(p);
  check('Unverändert speichern verliert das Rezept nicht', await plan(p, '2026-09-25', 'abend'), ['Tomaten-Pasta', 'r1']);
  await p.close();

  await browser.close();
  console.log(failures ? `\n${failures} FEHLER` : '\nALLE TESTS BESTANDEN');
  process.exit(failures ? 1 : 0);
})();
