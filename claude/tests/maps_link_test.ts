// Server-Funktion maps-link ohne Server: Deno, Anmeldung und Google sind nachgestellt.
// node --experimental-strip-types claude/tests/maps_link_test.ts
let ok = 0, fail = 0;
const check = (m: string, a: unknown, b: unknown) => { const g = JSON.stringify(a) === JSON.stringify(b); g ? ok++ : fail++; console.log(`${g ? 'OK   ' : 'FAIL '} ${m}${g ? '' : ' ' + JSON.stringify(a)}`); };
let handler: (r: Request) => Promise<Response>;
(globalThis as any).Deno = { env: { get: (k: string) => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon' } as any)[k] }, serve: (h: any) => { handler = h; } };
let aufrufe: string[] = [];
// Die ersten beiden Weiterleitungen sind echte Antworten auf Jans Links vom 27.12.2026
const ziele: Record<string, string> = {
  'https://maps.app.goo.gl/lokal?g_st=aw': 'https://www.google.com/maps/place/XiaoLongKan+Hotpot+Restaurant,+Kaiserstra%C3%9Fe+81,+60329+Frankfurt+am+Main/data=!4m2!3m1!1s0x47bd0b6ea448646b:0xe84232eacd8a3662!18m1!1e1?coh=192189&entry=gps&g_st=aw',
  'https://maps.app.goo.gl/museum': 'https://www.google.com/maps/place/Senckenbergmuseum,+Frankfurt+am+Main-Innenstadt+II,+60325+Frankfurt+am+Main/data=!4m2!3m1!1s0x47bd095b17e49523:0x5c90410ef4a45dc4!18m1!1e1?coh=192189&entry=gps',
  'https://maps.app.goo.gl/zustimmung': 'https://consent.google.com/m?continue=' + encodeURIComponent('https://www.google.com/maps/place/Zoo+Frankfurt,+Bernhard-Grzimek-Allee+1,+60316+Frankfurt+am+Main/data=x') + '&gl=DE',
  'https://maps.app.goo.gl/suche': 'https://www.google.com/maps?q=Da+Mario,+Musterstr.+3,+60311+Frankfurt+am+Main,+Deutschland&ftid=0x0',
  'https://maps.app.goo.gl/boese': 'https://169.254.169.254/latest/meta-data',
  'https://maps.app.goo.gl/kreis': 'https://maps.app.goo.gl/kreis',
  // Weg von share.google: github.com/brenoandreati/sistema-placas/pull/3 (Okt. 2026)
  'https://share.google/lokal': 'https://www.google.com/share.google?q=lokal',
  'https://www.google.com/share.google?q=lokal': 'https://www.google.com/search?kgmid=/g/11abc&q=XiaoLongKan+Hotpot,+Frankfurt',
  'https://share.google/seite': 'https://www.google.com/share.google?q=seite',
  'https://www.google.com/share.google?q=seite': 'https://www.xiaolongkan.de/frankfurt',
  'https://share.google/kaputt': 'https://www.google.com/share.google?q=kaputt',
  'https://g.co/kgs/abc': 'https://www.google.com/search?q=Da+Mario',
  'https://maps.app.goo.gl/liste': 'https://www.google.com/maps/@50.1,8.6,15z',
};
(globalThis as any).fetch = async (url: string, init: any = {}) => {
  aufrufe.push(url);
  if (url.endsWith('/auth/v1/user')) return new Response('{}', { status: init.headers.Authorization === 'Bearer jan' ? 200 : 401 });
  return ziele[url] ? new Response(null, { status: 302, headers: { Location: ziele[url] } }) : new Response('', { status: 404 });
};
const { zerlegeOrt } = await import('../../supabase/functions/maps-link/index.ts');
const ruf = async (body: unknown, token = 'jan') => {
  aufrufe = [];
  const r = await handler(new Request('https://f', { method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {}, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return [r.status, await r.json()] as any;
};
check('Ohne Anmeldung 401', (await ruf({ url: 'https://maps.app.goo.gl/lokal?g_st=aw' }, ''))[0], 401);
check('Mit öffentlichem Schlüssel 401, Google nicht gefragt', [(await ruf({ url: 'https://maps.app.goo.gl/lokal?g_st=aw' }, 'anon'))[0], aufrufe.length], [401, 1]);
check('Restaurant (echter Link)', await ruf({ url: 'https://maps.app.goo.gl/lokal?g_st=aw' }), [200, { name: 'XiaoLongKan Hotpot Restaurant', adresse: 'Kaiserstraße 81, 60329 Frankfurt am Main' }]);
check('Museum (echter Link, ohne Straße)', await ruf({ url: 'https://maps.app.goo.gl/museum' }), [200, { name: 'Senckenbergmuseum', adresse: 'Frankfurt am Main-Innenstadt II, 60325 Frankfurt am Main' }]);
check('Googles Cookie-Zwischenseite', (await ruf({ url: 'https://maps.app.goo.gl/zustimmung' }))[1], { name: 'Zoo Frankfurt', adresse: 'Bernhard-Grzimek-Allee 1, 60316 Frankfurt am Main' });
check('Form mit ?q=, ohne Land', (await ruf({ url: 'https://maps.app.goo.gl/suche' }))[1], { name: 'Da Mario', adresse: 'Musterstr. 3, 60311 Frankfurt am Main' });
check('Langer Link braucht keine Anfrage', [await ruf({ url: 'https://www.google.de/maps/place/Palmengarten,+Siesmayerstra%C3%9Fe+61,+60323+Frankfurt/@50,8,17z' }), aufrufe.length], [[200, { name: 'Palmengarten', adresse: 'Siesmayerstraße 61, 60323 Frankfurt' }], 1]);
check('Weiterleitung woandershin: nur zurückgegeben, nie aufgerufen', [await ruf({ url: 'https://maps.app.goo.gl/boese' }), aufrufe.some(a => a.includes('169.254'))], [[200, { link: 'https://169.254.169.254/latest/meta-data' }], false]);
check('share.google aus der Google-Suche: Name ohne Adresse', await ruf({ url: 'https://share.google/lokal' }), [200, { name: 'XiaoLongKan Hotpot, Frankfurt', adresse: '' }]);
check('share.google auf eine Webseite: Link zurück, Seite nicht geladen', [await ruf({ url: 'https://share.google/seite' }), aufrufe.some(a => a.includes('xiaolongkan'))], [[200, { link: 'https://www.xiaolongkan.de/frankfurt' }], false]);
check('share.google ins Leere: Kürzel wird nicht zum Namen', (await ruf({ url: 'https://share.google/kaputt' }))[0], 422);
check('Ältere Form g.co/kgs', (await ruf({ url: 'https://g.co/kgs/abc' }))[1], { name: 'Da Mario', adresse: '' });
check('Endlosschleife hört auf', [(await ruf({ url: 'https://maps.app.goo.gl/kreis' }))[0], aufrufe.length], [422, 4]);
check('Nur Kartenausschnitt: kein Ort', (await ruf({ url: 'https://maps.app.goo.gl/liste' }))[0], 422);
for (const u of ['http://maps.app.goo.gl/x', 'https://evil.de/maps.app.goo.gl', 'https://maps.app.goo.gl.evil.de/x', 'https://google.com.evil.de/maps', 'quatsch', '', null])
  check('Abgelehnt: ' + u, [(await ruf({ url: u }))[0], aufrufe.length], [400, 1]);
check('Kaputter Inhalt', (await ruf('{'))[0], 400);
check('Name mit Komma', zerlegeOrt('Müller, Bäcker & Konditor, Hauptstr. 5, 60313 Frankfurt'), { name: 'Müller, Bäcker & Konditor', adresse: 'Hauptstr. 5, 60313 Frankfurt' });
check('Nur eine Adresse', zerlegeOrt('Kaiserstraße 81, 60329 Frankfurt am Main'), { name: 'Kaiserstraße 81', adresse: 'Kaiserstraße 81, 60329 Frankfurt am Main' });
check('Ausland', zerlegeOrt('Café Sperl, Gumpendorfer Str. 11, 1060 Wien, Österreich'), { name: 'Café Sperl', adresse: 'Gumpendorfer Str. 11, 1060 Wien, Österreich' });
check('Nur Name', zerlegeOrt('Lohrberg'), { name: 'Lohrberg', adresse: '' });
check('Nur Koordinaten', zerlegeOrt('50.1109, 8.6821'), { name: '', adresse: '50.1109, 8.6821' });
console.log(`\n${ok} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
