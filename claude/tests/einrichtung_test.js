// Einrichtung: ganz neu, eingeladen per Link, Abbrüche, Einladung verschicken, Startbildschirm-Hinweis.
const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const http = require('http');
const path = require('path');
const fs = require('fs');
const src = fs.readFileSync('/tmp/essen_test.js', 'utf8');
// Anmeldung, Haushalt anlegen/beitreten und Mitglieder nachgestellt. Ich bin u9.
const STUB = eval(src.match(/const STUB = (`[\s\S]*?`);/)[1])
  .replace("onAuthStateChange: cb => setTimeout(()=>cb('SIGNED_IN',{user:{id:'u1',email:'j@x.de'}}),0),", `
    onAuthStateChange: cb => { window.__event = cb; setTimeout(() => cb('INITIAL_SESSION', window.__angemeldet ? window.__ich : null), 0); },
    signUp: async o => { window.__registriert = o.email; if (window.__mailNoetig) return { data:{ user:{ id:'u9' }, session:null }, error:null };
      setTimeout(() => window.__event('SIGNED_IN', window.__ich), 0); return { data:{ user:{ id:'u9' }, session:window.__ich }, error:null }; },`)
  .replace("signOut: async()=>{}", "signOut: async()=>{ window.__event('SIGNED_OUT', null); }")
  .replace("rpc: n => Promise.resolve(", `rpc: (n, p) => n === 'create_household' ? new Promise(ok => setTimeout(() => { window.__rpc.push(n);
        if (window.__rpcFehler) return ok({ data:null, error:{ message:'kaputt' } });
        window.__db.households.push({ id:'hneu', name:p.household_name, join_code:'K7M2XQ' }); window.__db.household_members.push({ household_id:'hneu', user_id:'u9' });
        ok({ data:[{ id:'hneu', join_code:'K7M2XQ' }], error:null }); }, 50))
    : n === 'join_household_by_code' ? new Promise(ok => setTimeout(() => { window.__rpc.push(n + ' ' + p.code);
        const h = window.__db.households.find(h => h.join_code === p.code);
        if (!h) return ok({ data:null, error:{ message:'Ungültiger Code' } });
        window.__db.household_members.push({ household_id:h.id, user_id:'u9' }); ok({ data:h.id, error:null }); }, 50))
    : n === 'get_household_members' ? Promise.resolve({ data: window.__db.household_members.filter(m => m.household_id === p.target_household_id).map(m => { const x = window.__db.profiles.findLast(x => x.id === m.user_id) || {};
        return { user_id:m.user_id, email:m.user_id + '@x.de', display_name:x.display_name || null, avatar_path:x.avatar_path || null }; }), error:null })
    : Promise.resolve(`)
  + `\nwindow.__ich = { user:{ id:'u9', email:'neu@x.de' } }; window.__rpc = window.__rpc || [];
  window.__db.households = [{ id:'h1', name:'Zuhause', join_code:'ABC123' }]; window.__db.meal_plan = [];`;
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
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

(async () => {
  if (!server.listening) await new Promise(r => server.once('listening', r));
  const BASIS = `http://127.0.0.1:${server.address().port}/index.html`;
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-proxy-server'] });
  const errors = [];
  // vorher: läuft vor der App (window.__angemeldet, navigator.share ...), nachher: Daten nach der Attrappe
  async function seite({ query = '', vorher = '', nachher = '', ua } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, deviceScaleFactor: 2, ...(ua ? { userAgent: ua } : {}) });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('SEITENFEHLER: ' + e.message));
    page.on('console', m => { if (m.type()==='error' && !/ServiceWorker|ERR_|Failed to load|404/.test(m.text())) errors.push('KONSOLE: '+m.text()); });
    page.dialoge = []; page.on('dialog', d => { page.dialoge.push(d.message()); d.accept(); });
    await page.addInitScript(`window.__angemeldet = true; ${vorher}`);
    await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js@2', r => r.fulfill({ status:200, contentType:'application/javascript', body: STUB + nachher }));
    await page.goto(BASIS + query);
    await page.waitForTimeout(700);
    return page;
  }
  const w = (p, ms = 250) => p.waitForTimeout(ms);
  const sicht = p => p.evaluate(() => ['login-view', 'onboarding-view', 'app-view', 'verbindung-view'].filter(i => document.getElementById(i).offsetParent !== null).join());
  const schritt = p => p.evaluate(() => [...document.querySelectorAll('[id^=einrichtung-schritt-]')].filter(e => e.offsetParent !== null).map(e => e.id.replace('einrichtung-schritt-', '')).join());
  const profil = p => p.evaluate(() => { const x = window.__db.profiles.findLast(x => x.id === 'u9'); return x ? x.display_name : null; });
  const rpc = p => p.evaluate(() => window.__rpc);
  const ueberlauf = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const balken = p => p.$$eval('#einrichtung-fortschritt i.aktiv', e => e.length);
  const TEILEN = "window.__geteilt = []; navigator.share = async d => { window.__geteilt.push(d); };";

  console.log('=== Ganz neu ===');
  let p = await seite({ vorher: TEILEN });
  check('Beginnt mit dem Namen, 1 von 3', [await sicht(p), await schritt(p), await balken(p)], ['onboarding-view', 'name', 1]);
  check('Überschrift „Nest“ ist weg, Konto und Abmelden sind da', [await p.isVisible('body > h1'), await p.textContent('#einrichtung-konto'), await p.isVisible('#einrichtung-abmelden')], [false, 'neu@x.de', true]);
  await p.screenshot({ path: '/tmp/ein_name.png' });
  await p.click('#einrichtung-name-weiter'); await w(p);
  check('Ohne Namen geht es nicht weiter', [await schritt(p), await p.textContent('#einrichtung-name-status')], ['name', 'Bitte trag deinen Namen ein.']);
  await p.fill('#einrichtung-name', '  Alex ');
  await p.evaluate(() => window.__event('TOKEN_REFRESHED', window.__ich)); await w(p);
  check('Anmeldung frischt auf: nichts springt, Eingabe bleibt', [await schritt(p), await p.inputValue('#einrichtung-name')], ['name', '  Alex ']);
  await p.keyboard.press('Tab'); await p.focus('#einrichtung-name'); await p.keyboard.press('Enter'); await w(p);
  check('Name gespeichert, weiter zum Haushalt', [await profil(p), await schritt(p), await balken(p)], ['Alex', 'haushalt', 2]);
  await p.fill('#new-household-name', 'Villa Kunterbunt');
  await p.evaluate(() => { createHousehold(); createHousehold(); }); await w(p);
  check('Doppelt getippt: nur ein Haushalt', [await rpc(p), await schritt(p), await balken(p)], [['create_household'], 'einladen', 3]);
  check('Code zum Vorlesen, Abmelden ist weg', [await p.textContent('#einrichtung-code'), await p.isVisible('#einrichtung-abmelden')], ['K7M2XQ', false]);
  await p.evaluate(() => window.__event('TOKEN_REFRESHED', window.__ich)); await w(p);
  check('Auffrischen überspringt das Einladen nicht', [await sicht(p), await schritt(p)], ['onboarding-view', 'einladen']);
  await p.screenshot({ path: '/tmp/ein_einladen.png' });
  await p.click('#einrichtung-schritt-einladen .einrichtung-haupt'); await w(p);
  const link = (await p.evaluate(() => window.__geteilt[0].url));
  check('Teilen-Menü mit Link und Haushalt', [link, await p.evaluate(() => window.__geteilt[0].text)], [BASIS.replace('index.html', '') + '?beitreten=K7M2XQ', 'Komm in unseren Haushalt „Villa Kunterbunt“ bei Nest:']);
  await p.click('#einrichtung-schritt-einladen .einrichtung-neben'); await w(p, 500);
  check('Danach die App, Einrichtung beendet', [await sicht(p), await p.evaluate(() => [einrichtungLaeuft(), currentHouseholdId, document.body.classList.contains('einrichtung-offen')])], ['app-view', [false, 'hneu', false]]);
  await p.close();

  p = await seite({ nachher: "window.__db.profiles.push({ id:'u9', display_name:'Alex' });" });
  check('Name schon da (abgebrochen): gleich zum Haushalt', await schritt(p), 'haushalt');
  await p.evaluate(() => { window.__rpcFehler = true; }); await p.fill('#new-household-name', 'X'); await p.click('#create-household-knopf'); await w(p);
  check('Fehler beim Anlegen: Meldung, Knopf wieder frei', [await schritt(p), await p.textContent('#create-household-status'), await p.isEnabled('#create-household-knopf')], ['haushalt', 'Fehler: kaputt', true]);
  await p.click('#einrichtung-abmelden a'); await w(p);
  check('Abmelden geht', [await sicht(p), await p.evaluate(() => einrichtungLaeuft())], ['login-view', false]);
  await p.evaluate(() => window.__event('SIGNED_IN', window.__ich)); await w(p);
  check('Wieder angemeldet: sauberer Neustart', [await schritt(p), await p.textContent('#create-household-status'), await p.inputValue('#new-household-name')], ['haushalt', '', '']);
  await p.close();

  console.log('\n=== Code von Hand ===');
  p = await seite();
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-code'); await w(p);
  check('Code-Schritt', [await schritt(p), await balken(p)], ['code', 0]);
  await p.fill('#join-code-input', 'zzz999'); await p.click('#join-household-knopf'); await w(p);
  check('Falscher Code: verständlich', [await schritt(p), await p.textContent('#join-household-status')], ['code', 'Diesen Code gibt es nicht (mehr). Lass dir am besten einen neuen Link schicken.']);
  await p.fill('#join-code-input', ' abc 123'); await p.click('#join-household-knopf'); await w(p, 400);
  check('Klein und mit Leerzeichen geht: begrüßt, Name noch da', [await schritt(p), await p.textContent('#einrichtung-name-titel'), await p.textContent('#einrichtung-name-text'), await p.inputValue('#einrichtung-name')],
    ['name', 'Willkommen in „Zuhause“!', 'Jan ist schon da. Wie heißt du?', 'Sam']);
  await p.click('#einrichtung-name-weiter'); await w(p, 500);
  check('Drin', [await sicht(p), await profil(p)], ['app-view', 'Sam']);
  await p.close();

  console.log('\n=== Eingeladen per Link ===');
  p = await seite({ query: '?beitreten=abc123', vorher: 'window.__angemeldet = false;' });
  check('Anmeldung sagt, worum es geht, und bietet Registrieren an', [await sicht(p), await p.isVisible('#login-einladung'), await p.textContent('#auth-submit-btn'), new URL(p.url()).search], ['login-view', true, 'Registrieren', '']);
  await p.screenshot({ path: '/tmp/ein_login.png' });
  await p.evaluate(() => { window.__mailNoetig = true; }); await p.fill('#email', 'neu@x.de'); await p.fill('#password', 'geheim123'); await p.click('#auth-submit-btn'); await w(p);
  check('E-Mail muss bestätigt werden: sagt das auch', (await p.textContent('#login-status')).includes('E-Mail geschickt'), true);
  await p.reload(); await w(p, 600);
  check('Einladung übersteht das Neuladen', await p.isVisible('#login-einladung'), true);
  await p.fill('#email', 'neu@x.de'); await p.fill('#password', 'geheim123'); await p.click('#auth-submit-btn'); await w(p, 700);
  check('Angemeldet: direkt beigetreten und begrüßt', [await rpc(p), await schritt(p), await p.textContent('#einrichtung-name-titel'), await p.isVisible('#einrichtung-name-code'), await p.textContent('#einrichtung-name-weiter')],
    [['join_household_by_code ABC123'], 'name', 'Willkommen in „Zuhause“!', false, 'Los geht’s']);
  await p.screenshot({ path: '/tmp/ein_willkommen.png' });
  check('Kein Überlauf', await ueberlauf(p), false);
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 500);
  check('Ein Schritt, dann die App', [await sicht(p), await profil(p), await p.evaluate(() => localStorage.getItem('nest_einladung'))], ['app-view', 'Sam', null]);
  await p.close();
  p = await seite({ query: '?beitreten=WEG999' });
  check('Abgelaufener Link: erklärt, Code steht da', [await schritt(p), await p.inputValue('#join-code-input'), (await p.textContent('#join-household-status')).startsWith('Diesen Code gibt es nicht')], ['code', 'WEG999', true]);
  await p.click('#einrichtung-schritt-code .einrichtung-neben'); await w(p);
  check('Eigener Haushalt stattdessen, Einladung vergessen', [await schritt(p), await p.evaluate(() => gemerkteEinladung())], ['name', null]);
  await p.close();
  p = await seite({ query: '?beitreten=' + encodeURIComponent('<b>x</b>') });
  check('Krummer Link: normal weiter', [await schritt(p), new URL(p.url()).search, await rpc(p)], ['name', '', []]);
  await p.close();
  const DRIN = "window.__db.household_members.push({ household_id:'h1', user_id:'u9' }); window.__db.households.push({ id:'h2', name:'Andere', join_code:'XYZ789' });";
  const NAME = "window.__db.profiles.push({ id:'u9', display_name:'Sam' });";
  p = await seite({ query: '?beitreten=XYZ789', nachher: DRIN + NAME }); await w(p, 400);
  check('Schon in einem Haushalt: Hinweis, kein Wechsel', [await sicht(p), await rpc(p), p.dialoge.length, (p.dialoge[0] || '').includes('schon im Haushalt „Zuhause“')], ['app-view', [], 1, true]);
  await p.reload(); await w(p, 900);
  check('Nur einmal', p.dialoge.length, 1);
  await p.close();
  p = await seite({ query: '?beitreten=ABC123', nachher: DRIN + NAME }); await w(p, 400);
  check('Einladung in den eigenen Haushalt: still', [await sicht(p), p.dialoge], ['app-view', []]);
  await p.close();

  console.log('\n=== Bestehende Mitglieder ===');
  p = await seite({ nachher: DRIN }); await w(p, 300);
  check('Mitglied ohne Namen wird gefragt', [await sicht(p), await schritt(p), await p.textContent('#einrichtung-name-text')], ['onboarding-view', 'name', 'Jan ist schon da. Wie heißt du?']);
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 500);
  check('… und ist dann wieder in der App', [await sicht(p), await p.evaluate(() => memberLabel(householdMembers.find(m => m.user_id === 'u9')))], ['app-view', 'Sam']);
  await p.close();
  p = await seite({ nachher: DRIN + NAME, vorher: TEILEN });
  check('Mitglied mit Namen merkt nichts', await sicht(p), 'app-view');
  await p.evaluate(() => { oeffneEinstellungen('start'); document.querySelector('[data-gruppe=haushalt]').open = true; }); await w(p);
  await p.getByRole('button', { name: 'Einladung verschicken' }).click(); await w(p);
  check('Einladen auch aus den Einstellungen', await p.evaluate(() => window.__geteilt.map(g => new URL(g.url).search)), ['?beitreten=ABC123']);
  await p.close();
  p = await seite({ nachher: DRIN + NAME, vorher: "Object.defineProperty(navigator, 'share', { value: undefined }); window.__kopiert = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__kopiert = t; } } });" });
  await p.evaluate(() => verschickeEinladung('Zuhause', 'ABC123', 'einladung-status')); await w(p);
  check('Ohne Teilen-Menü wird kopiert', [(await p.evaluate(() => window.__kopiert)).endsWith('/?beitreten=ABC123'), (await p.textContent('#einladung-status')).startsWith('Link kopiert')], [true, true]);
  await p.close();
  p = await seite({ nachher: DRIN + NAME, vorher: "navigator.share = async () => { throw Object.assign(new Error('x'), { name:'AbortError' }); };" });
  await p.evaluate(() => verschickeEinladung('Zuhause', 'ABC123', 'einladung-status')); await w(p);
  check('Teilen abgebrochen: keine Meldung', await p.textContent('#einladung-status'), '');
  await p.close();

  console.log('\n=== Startbildschirm ===');
  p = await seite({ query: '?beitreten=ABC123', ua: IPHONE }); await w(p, 300);
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 400);
  check('iPhone im Browser: Anleitung', [await schritt(p), await p.isVisible('#einrichtung-iphone'), await p.isVisible('#einrichtung-android')], ['handy', true, false]);
  await p.screenshot({ path: '/tmp/ein_iphone.png' });
  await p.click('#einrichtung-iphone button'); await w(p, 400);
  check('„Alles klar“ öffnet die App', await sicht(p), 'app-view');
  await p.close();
  p = await seite({ query: '?beitreten=ABC123', ua: IPHONE, vorher: "Object.defineProperty(navigator, 'standalone', { value: true });" }); await w(p, 300);
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 400);
  check('iPhone, schon als App geöffnet: keine Anleitung', await sicht(p), 'app-view');
  await p.close();
  p = await seite({ query: '?beitreten=ABC123' }); await w(p, 300);
  await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__gefragt = true; }; e.userChoice = Promise.resolve({}); window.dispatchEvent(e); });
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 400);
  check('Android: Installieren angeboten', [await schritt(p), await p.isVisible('#einrichtung-android'), await p.isVisible('#einrichtung-iphone')], ['handy', true, false]);
  await p.getByRole('button', { name: 'Nest installieren' }).click(); await w(p, 400);
  check('… fragt und öffnet die App', [await p.evaluate(() => window.__gefragt), await sicht(p)], [true, 'app-view']);
  await p.close();

  console.log('\n=== Foto ===');
  p = await seite({ query: '?beitreten=ABC123' }); await w(p, 300);
  await p.setInputFiles('#einrichtung-foto', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }); await w(p);
  check('Vorschau erscheint im Kreis', await p.isVisible('#einrichtung-foto-bild'), true);
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 600);
  check('Foto gespeichert', [await sicht(p), await p.evaluate(() => /^profiles\/u9\//.test(window.__db.profiles.findLast(x => x.id === 'u9').avatar_path))], ['app-view', true]);
  await p.close();
  p = await seite({ query: '?beitreten=ABC123' }); await w(p, 300);
  await p.setInputFiles('#einrichtung-foto', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('kein bild') }); await w(p);
  await p.fill('#einrichtung-name', 'Sam'); await p.click('#einrichtung-name-weiter'); await w(p, 1500);   // ladeBildHoch versucht es nach 800 ms noch einmal
  check('Kaputtes Foto: Hinweis', [await schritt(p), (await p.textContent('#einrichtung-name-status')).startsWith('Das Foto hat nicht geklappt')], ['name', true]);
  await p.click('#einrichtung-name-weiter'); await w(p, 500);
  check('… zweiter Tipp geht ohne Foto weiter', await sicht(p), 'app-view');
  await p.close();

  console.log('\nJS-Fehler: ' + (errors.length ? errors.join('\n') : 'keine'));
  if (errors.length) failures++;
  console.log(`\n>>> ${failures === 0 ? 'ALLE TESTS BESTANDEN' : failures + ' FEHLGESCHLAGEN'}`);
  await browser.close(); server.close();
})();
