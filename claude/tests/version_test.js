// Tragen alle eigenen Dateien in index.html die Kennung, die zu ihrem Inhalt passt?
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const D = '/tmp/nest-test';
const js = fs.readdirSync(path.join(D, 'js')).filter(f => f.endsWith('.js')).sort();
const h = crypto.createHash('sha1');
['style.css', ...js.map(f => 'js/' + f)].forEach(f => h.update(fs.readFileSync(path.join(D, f))));
const v = h.digest('hex').slice(0, 8);
const html = fs.readFileSync(path.join(D, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:href|src)="((?:js\/[^"?]+\.js|style\.css))(?:\?v=([^"]*))?"/g)].map(m => [m[1], m[2]]);
let fehler = 0;
const check = (l, ok, mehr = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'}  ${l}${ok ? '' : ' ' + mehr}`); if (!ok) fehler++; };
check('Jede Datei aus js/ ist eingebunden', js.every(f => refs.some(r => r[0] === 'js/' + f)), js.filter(f => !refs.some(r => r[0] === 'js/' + f)).join());
check(`Alle tragen die Kennung ${v}`, refs.length === js.length + 1 && refs.every(r => r[1] === v), 'bash claude/version.sh vergessen? ' + JSON.stringify(refs.filter(r => r[1] !== v)));
console.log(fehler ? `${fehler} FEHLGESCHLAGEN` : 'ALLE TESTS BESTANDEN');
process.exit(fehler ? 1 : 0);
