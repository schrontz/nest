// Anmeldung aufgefrischt, Datenbank zickt: nie "Haushalt erstellen" zeigen, wenn nur das Laden scheitert.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
// window.__modus: 'ok' | 'fehler' | 'leer' steuert das Laden des Haushalts, window.__event löst ein Auth-Ereignis aus
const STUB = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1])
  .replace("then(res){", "then(res){ if (this.t === 'household_members' && window.__modus !== 'ok') { (window.__laden = (window.__laden || 0) + 1); return res(window.__modus === 'fehler' ? { data:null, error:{ message:'JWT' } } : { data:null, error:null }); }")
  .replace("onAuthStateChange: cb => ", "onAuthStateChange: cb => { window.__event = cb; return ")
  .replace("email:'j@x.de'}}),0),", "email:'j@x.de'}}),0); },");
let failures = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok?'OK  ':'FAIL'}  ${label}` + (ok?'':`\n        erwartet: ${JSON.stringify(expected)}\n        bekommen: ${JSON.stringify(actual)}`));
  if (!ok) failures++;
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' });
  const errors = [];
  async function seite(modus, body = STUB) {
    const page = await browser.newPage({ viewport: { width: 320, height: 700 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(m => { window.__modus = m; }, modus);
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body }));
    await page.goto('file://' + path.resolve('/tmp/nest-test/index.html'));
    await page.waitForTimeout(600);
    return page;
  }
  const sicht = p => p.evaluate(() => ['login-view', 'onboarding-view', 'recovery-view', 'app-view', 'verbindung-view'].filter(i => document.getElementById(i).style.display !== 'none' && document.getElementById(i).offsetParent !== null));
  const auffrischen = (p, modus) => p.evaluate(m => { window.__modus = m; return window.__event('TOKEN_REFRESHED', { user: { id: 'u1', email: 'j@x.de' } }); }, modus).then(() => p.waitForTimeout(300));

  let p = await seite('ok');
  check('Normal: App geht auf', await sicht(p), ['app-view']);
  await p.evaluate(() => showTab('liste'));
  await auffrischen(p, 'fehler');
  check('Laufende App, Laden scheitert: App und Bereich bleiben', [await sicht(p), await p.isVisible('#tab-liste'), await p.evaluate(() => currentHouseholdId)], [['app-view'], true, 'h1']);
  await auffrischen(p, 'leer');
  check('Wirklich kein Haushalt mehr: Haushalt erstellen', await sicht(p), ['onboarding-view']);
  await p.close();

  p = await seite('fehler');
  check('Start, Laden scheitert: Hinweis statt Haushalt erstellen', await sicht(p), ['verbindung-view']);
  check('Kein Überlauf auf 320 px', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await p.screenshot({ path: '/tmp/verbindung.png' });
  await p.click('#verbindung-knopf'); await p.waitForTimeout(200);
  check('Nochmal, weiter gestört: Knopf wieder benutzbar', [await sicht(p), await p.isEnabled('#verbindung-knopf')], [['verbindung-view'], true]);
  await p.evaluate(() => { window.__modus = 'ok'; }); await p.click('#verbindung-knopf'); await p.waitForTimeout(400);
  check('Nochmal, geht wieder: App', await sicht(p), ['app-view']);
  await p.close();
  p = await seite('fehler');
  await p.evaluate(() => { window.__modus = 'ok'; window.dispatchEvent(new Event('online')); }); await p.waitForTimeout(400);
  check('Netz wieder da: App öffnet von selbst', await sicht(p), ['app-view']);
  await p.evaluate(() => window.__event('SIGNED_OUT', null)); await p.waitForTimeout(100);
  check('Abgemeldet: Anmeldung, Haushalt vergessen', [await sicht(p), await p.evaluate(() => currentHouseholdId)], [['login-view'], null]);
  await p.close();
  p = await seite('leer');
  check('Neues Konto ohne Haushalt: Haushalt erstellen', await sicht(p), ['onboarding-view']);

  console.log('\n=== fetchMitGeduld ===');
  const versuch = (codes, adresse) => p.evaluate(async ([codes, adresse]) => {
    const echt = window.fetch; let n = 0; const t = performance.now(); const koerper = [];
    window.fetch = async (a, o) => { koerper.push(o.body); return new Response('', { status: codes[Math.min(n++, codes.length - 1)] }); };
    try { const r = await fetchMitGeduld(adresse, { method: 'POST', body: '{"x":1}' }); return [r.status, n, performance.now() - t > 350, new Set(koerper).size]; }
    finally { window.fetch = echt; }
  }, [codes, adresse]);
  const DB = 'https://x.supabase.co/rest/v1/chores';
  check('Gut: ein Aufruf, keine Wartezeit', await versuch([201], DB), [201, 1, false, 1]);
  check('Einmal 401: zweiter Versuch klappt', await versuch([401, 201], DB), [201, 2, true, 1]);
  check('Dauerhaft 401: nach drei Versuchen Schluss', await versuch([401], DB), [401, 3, true, 1]);
  check('Anderer Fehler (500): nicht wiederholen, könnte doppelt schreiben', await versuch([500, 201], DB), [500, 1, false, 1]);
  check('Anmeldung selbst: nicht wiederholen', await versuch([401, 200], 'https://x.supabase.co/auth/v1/token'), [401, 1, false, 1]);
  check('Client benutzt fetchMitGeduld', /createClient\([^)]*fetch: fetchMitGeduld/.test(fs.readFileSync('/tmp/nest-test/js/basis.js', 'utf8')), true);
  await browser.close();
  console.log('\nJS-Fehler: ' + (errors.join('\n') || 'keine')); if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
})();
