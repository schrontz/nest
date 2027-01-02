// Unterwegs: gemeinsame Sammlung von Ausflügen und Restaurants, einplanen, und
// ab Montag ein Vorschlag auf dem Startbildschirm. Die Namen im
// Code stammen aus der Zeit, als es nur Ausflüge gab (Tabelle ausfluege).
//
// Tags: Frei benannte Pillen an jeder Idee, getrennt für Ausflüge und
// Restaurants. Es gibt keine Verwaltung: Die Auswahl besteht aus allem, was
// gerade an einer Idee hängt, ein unbenutzter Tag verschwindet von selbst.
//
// Restaurants (art = 'restaurant') unterscheiden sich in drei Punkten: Geplant
// stehen sie am Abend im Essensplan (nur angezeigt, keine Zeile in meal_plan),
// danach fragt die Liste "Wieder hin?", und mit ❤️ kommen sie nach drei Monaten
// wieder in die Vorschläge.
//
// Zeitlich begrenzt: nur_am (Flohmarkt) oder nur_bis (Ausstellung). Ein fester
// Termin kündigt sich die Woche davor an und geht in seiner Woche vor, eine
// Ausstellung rückt an ihren letzten beiden Wochenenden nach vorn. Ungeplant
// verstrichen heißt "Verpasst".
//
// Zustand steckt allein im Datum: ohne Datum = Idee, Datum ab heute = geplant,
// Datum vorbei = "Waren wir schon". Kein Abhaken nötig, wie beim Froster.
// Muss vor start.js geladen werden (Kachel und Vorschlag zeichnet start.js).

    let ausfluege = [];
    let ausflugFilter = 'alle';          // 'alle' | 'ausflug' | 'restaurant'
    let ausflugTagFilter = null;         // unter "Ausflüge" oder "Restaurants": ein Tag
    let ausflugLust = null;              // "Worauf habt ihr Lust?": { art, tag }, nur auf diesem Handy
    let ausflugLustOffen = false;
    let ausflugDazu = false;             // Vorschlag im Doppelpack (Ausflug und Restaurant)
    let ausflugWarenOffen = false;
    let ausflugVerpasstOffen = false;
    let ausflugZeit = 'immer';           // Auswahl in der Ideen-Karte: 'immer' | 'am' | 'bis'
    let ausflugKarte = null;             // { art: 'idee' | 'planen', id, dazuId, mapsUrl, datum }
    let ausflugArt = 'ausflug';          // Auswahl in der Ideen-Karte
    let ausflugTags = { ausflug: [], restaurant: [] };   // Auswahl in der Ideen-Karte, je Sorte

    const TAG_MAX_ZEICHEN = 30;
    const TAG_MAX_ANZAHL = 20;           // wie in der Datenbank
    const ABWECHSLUNG_BESUCHE = 3;       // so viele letzte Besuche zählen ...
    const ABWECHSLUNG_TAGE = 90;         // ... wenn sie nicht länger her sind
    const AUSFLUG_ARTEN = { ausflug: '🌳 Ausflug', restaurant: '🍽️ Restaurant' };
    const RESTAURANT_WIEDER_TAGE = 90;   // mit ❤️ frühestens dann wieder vorschlagen
    const LETZTE_CHANCE_WOCHENENDEN = 2; // ab dann rückt eine Ausstellung nach vorn
    const AUSFLUG_TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

    async function loadAusfluege() {
      const { data, error } = await client.from('ausfluege').select('*').order('created_at', { ascending: true });
      if (error) {
        console.error("Fehler beim Laden der Ausflüge:", error);
        const el = document.getElementById('ausfluege-status');
        if (el) el.textContent = "Fehler: " + error.message;
        return false;
      }
      const vorher = restaurantTermine();
      ausfluege = data;
      // Der Essensplan zeigt geplante Restaurants. Neu zeichnen nur, wenn sich
      // daran etwas geändert hat, und nie unter einem offenen Formular.
      if (restaurantTermine() !== vorher && !versuche('mealFormularOffen')) versuche('renderMealPlan');
      document.getElementById('ausfluege-status').textContent = '';
      renderAusfluege();
      return true;
    }

    function ausflugTag(datum) {
      const d = new Date(datum + 'T00:00:00');
      return `${AUSFLUG_TAGE[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
    }

    function ausflugPlus(datum, n) {
      const d = new Date(datum + 'T00:00:00');
      d.setDate(d.getDate() + n);
      return datumStr(d);
    }

    // Alle Tags einer Sorte, alphabetisch
    function ausflugTagListe(art, aus = ausfluege) {
      const alle = new Map();
      aus.filter(a => istRestaurant(a) === (art === 'restaurant'))
        .forEach(a => (a.tags || []).forEach(t => { if (!alle.has(normKurz(t))) alle.set(normKurz(t), t); }));
      return [...alle.values()].sort((x, y) => x.localeCompare(y, 'de'));
    }

    const hatTag = (a, tag) => (a.tags || []).some(t => normKurz(t) === normKurz(tag));
    const tagZeile = a => (a.tags || []).length
      ? `<div class="ausflug-tags">${a.tags.map(t => `<span>${escapeHtml(t)}</span>`).join('')}</div>` : '';

    const istRestaurant = a => a.art === 'restaurant';
    const restaurantTermine = () => ausfluege.filter(a => istRestaurant(a) && a.datum)
      .map(a => a.id + a.datum + a.name).sort().join('|');

    function restaurantsAm(datum) { return ausfluege.filter(a => istRestaurant(a) && a.datum === datum); }

    // --- Zeitlich begrenzt ---
    const zeitEnde = a => a.nur_am || a.nur_bis || null;
    const zeitVorbei = a => !!zeitEnde(a) && zeitEnde(a) < datumStr(new Date());
    const montagVon = datum => ausflugPlus(datum, -((new Date(datum + 'T00:00:00').getDay() + 6) % 7));

    // Wochenenden, die bis zum letzten Tag noch bleiben, das laufende mitgezählt
    function wochenendenBis(datum) {
      let n = 0;
      for (let sa = ausflugPlus(ausflugWoche(), 5); sa <= datum; sa = ausflugPlus(sa, 7)) n++;
      return n;
    }

    const letzteChance = a => !!a.nur_bis && !zeitVorbei(a) && wochenendenBis(a.nur_bis) <= LETZTE_CHANCE_WOCHENENDEN;

    // Liegt der Tag weit weg, gehört das Jahr dazu ("Ja" bei "Nächstes Jahr wieder?")
    function zeitTag(datum) {
      const fern = Math.abs(new Date(datum + 'T00:00:00') - new Date()) > 183 * 86400000;
      return ausflugTag(datum) + (fern ? datum.slice(0, 4) : '');
    }

    function zeitPille(a) {
      const ende = zeitEnde(a);
      if (!ende) return '';
      let text, knapp = false;
      if (zeitVorbei(a)) text = (a.nur_am ? 'War am ' : 'Ging bis ') + zeitTag(ende);
      else if (a.nur_am) {
        knapp = montagVon(ende) === ausflugWoche();
        text = ende === datumStr(new Date()) ? 'Nur heute' : 'Nur am ' + zeitTag(ende);
      } else if (letzteChance(a)) {
        knapp = true;
        const n = wochenendenBis(ende);
        text = ende === datumStr(new Date()) ? 'Nur noch heute'
          : `Bis ${ausflugTag(ende).slice(3)} · ${n === 0 ? 'nur noch diese Woche' : n === 1 ? 'letztes Wochenende' : `noch ${n} Wochenenden`}`;
      } else text = 'Bis ' + zeitTag(ende);
      const pruefen = a.zeit_pruefen && !zeitVorbei(a) ? '<span class="ausflug-zeit-pille">Datum prüfen</span>' : '';
      return `<div class="ausflug-zeit-zeile"><span class="ausflug-zeit-pille${knapp ? ' knapp' : ''}">${text}</span>${pruefen}</div>`;
    }

    // Befristetes zuerst, das früheste Ende oben. Der Rest bleibt, wie er war.
    const ausflugIdeen = () => ausfluege.filter(a => !a.datum && !zeitVorbei(a))
      .sort((a, b) => (zeitEnde(a) || '9999').localeCompare(zeitEnde(b) || '9999'));
    const ausflugVerpasst = () => ausfluege.filter(a => !a.datum && zeitVorbei(a))
      .sort((a, b) => zeitEnde(b).localeCompare(zeitEnde(a)));
    const ausflugGeplant = () => ausfluege.filter(a => a.datum && a.datum >= datumStr(new Date()))
      .sort((a, b) => a.datum.localeCompare(b.datum));
    const ausflugWaren = () => ausfluege.filter(a => a.datum && a.datum < datumStr(new Date()))
      .sort((a, b) => b.datum.localeCompare(a.datum));

    // --- Vorschlag fürs Wochenende -----------------------------------------
    //
    // Eine Woche ist ein Ausflug dran, die nächste ein Restaurant. Gibt es von
    // der Sorte gerade nichts, kommt die andere.
    //
    // Beide Handys sollen dieselbe Idee zeigen, ohne dass jemand sie festlegt:
    // Die Reihenfolge wird aus der Woche und der id gewürfelt, also überall
    // gleich und jede Woche neu. "Andere Idee" und "Diese Woche nicht" stehen
    // in der Datenbank (uebersprungen_woche = Montag) und gelten für beide.
    const ausflugWoche = () => datumStr(montagDerWoche(0));
    const ausflugArtDerWoche = woche =>
      Math.floor(Date.parse(woche + 'T00:00:00Z') / 604800000) % 2 === 0 ? 'ausflug' : 'restaurant';

    // Alles, was diese Woche vorgeschlagen werden darf: Ideen und Restaurants, die
    // euch gefallen haben und eine Weile her sind. Feste Termine nur in ihrer
    // eigenen Woche, damit "Diese Woche nicht" spätere nicht mit abwinkt.
    function ausflugVorschlagbar() {
      const grenze = ausflugPlus(datumStr(new Date()), -RESTAURANT_WIEDER_TAGE);
      return ausfluege.filter(a => (!a.datum || (istRestaurant(a) && a.fazit === 'ja' && a.datum <= grenze))
        && !zeitVorbei(a) && (!a.nur_am || montagVon(a.nur_am) === ausflugWoche()));
    }

    // Feste Termine der nächsten Woche. "Diesmal nicht" merkt sich die Woche des
    // Termins, deshalb bleibt er auch dann still, wenn sie da ist.
    function ausflugVorschau() {
      const naechste = ausflugPlus(ausflugWoche(), 7);
      return ausfluege.filter(a => !a.datum && a.nur_am && montagVon(a.nur_am) === naechste && a.uebersprungen_woche !== naechste)
        .sort((a, b) => a.nur_am.localeCompare(b.nur_am));
    }

    // Gibt es einen Tag, an dem beides geht?
    const gehtZusammen = (a, b) => (!a.nur_am || !b.nur_am || a.nur_am === b.nur_am)
      && !(a.nur_am && b.nur_bis && a.nur_am > b.nur_bis) && !(b.nur_am && a.nur_bis && b.nur_am > a.nur_bis);

    function ausflugWuerfel(text) {
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      // Nachmischen, sonst hängt die Reihenfolge fast nur an den letzten Zeichen
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      return (h ^ (h >>> 13)) >>> 0;
    }

    // Abwechslung: Was ihr zuletzt gemacht habt, rückt nach hinten. Gezählt wird,
    // wie viele Tags eine Idee mit den letzten Besuchen derselben Sorte teilt.
    // Der Würfel bleibt dabei, sonst käme jede Woche dieselbe Idee zuerst.
    function ausflugRang(woche) {
      const heute = datumStr(new Date()), grenze = ausflugPlus(heute, -ABWECHSLUNG_TAGE);
      const zuletzt = {};
      [false, true].forEach(r => {
        zuletzt[r] = ausfluege.filter(a => istRestaurant(a) === r && a.datum && a.datum < heute && a.datum >= grenze)
          .sort((a, b) => b.datum.localeCompare(a.datum) || a.id.localeCompare(b.id)).slice(0, ABWECHSLUNG_BESUCHE);
      });
      return a => {
        const gemeinsam = zuletzt[istRestaurant(a)].reduce((n, b) => n + (a.tags || []).filter(t => hatTag(b, t)).length, 0);
        return ausflugWuerfel(woche + a.id) / 4294967296 + gemeinsam * 0.35;
      };
    }

    function ausflugKandidaten() {
      const woche = ausflugWoche(), sonntag = ausflugPlus(woche, 6);
      // Eine Sache pro Woche reicht. Nur ein fester Termin meldet sich trotzdem,
      // solange sein Tag noch frei ist: Der kommt so schnell nicht wieder.
      const belegt = new Set(ausfluege.map(a => a.datum).filter(d => d && d >= woche && d <= sonntag));
      const dran = ausflugArtDerWoche(woche) === 'restaurant';
      const rang = ausflugRang(woche);
      const stufe = a => a.nur_am ? 0 : letzteChance(a) ? 1 : istRestaurant(a) === dran ? 2 : 3;
      return ausflugVorschlagbar()
        .filter(a => a.uebersprungen_woche !== woche && (!belegt.size || (a.nur_am && !belegt.has(a.nur_am))))
        .sort((a, b) => stufe(a) - stufe(b)
          || (stufe(a) < 2 ? zeitEnde(a).localeCompare(zeitEnde(b)) : 0)
          || rang(a) - rang(b));
    }

    function ausflugUnterzeile(a) {
      const wer = typeof membersById !== 'undefined' && membersById[a.created_by];
      return [
        a.datum ? `❤️ zuletzt im ${new Date(a.datum + 'T00:00:00').toLocaleDateString('de-DE', { month: 'long' })}` : (wer ? `Idee von ${wer}` : null)
      ].filter(Boolean).join(' · ');
    }

    function renderVorschau() {
      const el = document.getElementById('start-vorschau');
      if (!el) return;
      el.innerHTML = ausflugVorschau().map(a => `
        <div class="start-vorschau" data-id="${a.id}">
          <small>Nächste Woche, nur an einem Tag</small>
          <b>${istRestaurant(a) ? '🍽️' : '📅'} ${ausflugTag(a.nur_am)}: ${escapeHtml(a.name)}</b>
          ${a.zeit_pruefen ? '<div class="ausflug-zeit-zeile"><span class="ausflug-zeit-pille">Datum prüfen</span></div>' : ''}
          <div class="ausflug-pillen">
            <button type="button" class="ausflug-pille aktiv" onclick="oeffneAusflugPlanen('${a.id}')">Vormerken</button>
            <button type="button" class="ausflug-pille" onclick="winkeTerminAb('${a.id}')">Diesmal nicht</button>
          </div>
        </div>`).join('');
    }

    async function winkeTerminAb(id) {
      const a = ausfluege.find(x => x.id === id);
      if (!a || !a.nur_am) return;
      const { error } = await client.from('ausfluege').update({ uebersprungen_woche: montagVon(a.nur_am) }).eq('id', id);
      if (error) { console.error("Fehler beim Abwinken:", error); alert("Fehler: " + error.message); return; }
      loadAusfluege();
    }

    function vorschlagAusflug() {
      renderVorschau();
      const el = document.getElementById('start-ausflug');
      if (!el) return;
      const alle = ausflugKandidaten();
      const passt = k => istRestaurant(k) === (ausflugLust.art === 'restaurant') && hatTag(k, ausflugLust.tag);
      // Ist zu eurer Lust nichts mehr übrig, wird wieder überrascht
      if (ausflugLust && !alle.some(passt)) ausflugLust = null;
      const kandidaten = ausflugLust ? alle.filter(passt) : alle;
      const a = kandidaten[0];
      el.style.display = a ? 'block' : 'none';
      if (!a) { el.innerHTML = ''; return; }
      const partner = alle.find(k => istRestaurant(k) !== istRestaurant(a) && gehtZusammen(a, k));
      const b = ausflugDazu ? partner : null;
      const block = x => `
        <b>${istRestaurant(x) ? '🍽️ ' : ''}${escapeHtml(x.name)}</b>
        ${zeitPille(x)}
        <small>${escapeHtml(ausflugUnterzeile(x))}</small>
        ${tagZeile(x)}
        ${x.notiz ? `<p class="ausflug-notiz">${ausflugNotiz(x.notiz)}</p>` : ''}`;
      // Im Doppelpack zuerst der Ausflug, dann das Essen
      const reihe = b ? [a, b].sort((x, y) => istRestaurant(x) - istRestaurant(y)) : [a];
      const andere = ausflugLust ? kandidaten.length > 1 : alle.length > (b ? 2 : 1);
      const was = partner && (istRestaurant(partner) ? 'Restaurant' : 'Ausflug');
      const fest = a.nur_am || (b && b.nur_am);
      const kopf = b ? (fest ? `Euer Plan für ${ausflugTag(fest)}` : 'Euer Plan fürs Wochenende')
        : a.nur_am ? 'Nur diese Woche' : letzteChance(a) ? 'Letzte Chance'
        : istRestaurant(a) ? 'Diese Woche: mal essen gehen?' : 'Idee fürs Wochenende';
      el.innerHTML = `
        <small>${kopf}</small>
        ${reihe.map(block).join('<small class="ausflug-danach">und danach</small>')}
        <div class="ausflug-pillen">
          <button type="button" class="ausflug-pille aktiv" onclick="oeffneAusflugPlanen('${a.id}'${b ? `, '${b.id}'` : ''})">Machen wir</button>
          ${andere ? `<button type="button" class="ausflug-pille" onclick="ueberspringeAusfluege([${reihe.map(x => `'${x.id}'`).join(', ')}])">Andere Idee</button>` : ''}
          ${partner ? `<button type="button" class="ausflug-pille" onclick="setzeAusflugDazu(${!b})">${b ? 'Ohne' : '+'} ${was}${b ? '' : ' dazu'}</button>` : ''}
          <button type="button" class="ausflug-pille" onclick="ueberspringeAusfluege()">Diese Woche nicht</button>
        </div>
        ${renderLust(alle)}`;
    }

    // Nur Tags, zu denen es gerade wirklich einen Vorschlag gibt
    function renderLust(alle) {
      const wahl = ['ausflug', 'restaurant'].flatMap(art => ausflugTagListe(art, alle).map(tag => ({ art, tag })));
      if (!wahl.length) return '';
      const offen = ausflugLustOffen || !!ausflugLust;
      const pillen = wahl.map(({ art, tag }) => {
        const an = !!ausflugLust && ausflugLust.art === art && normKurz(ausflugLust.tag) === normKurz(tag);
        return `<button type="button" class="ausflug-pille${an ? ' aktiv' : ''}" aria-pressed="${an}" data-art="${art}" data-tag="${escapeHtml(tag)}"
          onclick="setzeAusflugLust(this.dataset.art, this.dataset.tag)">${art === 'restaurant' ? '🍽️ ' : ''}${escapeHtml(tag)}</button>`;
      }).join('');
      return `
        <button type="button" class="ausflug-lust" aria-expanded="${offen}" onclick="toggleAusflugLust()">Worauf habt ihr Lust? ${offen ? '▴' : '▾'}</button>
        ${offen ? `<div class="ausflug-pillen"><button type="button" class="ausflug-pille${ausflugLust ? '' : ' aktiv'}" aria-pressed="${!ausflugLust}" onclick="setzeAusflugLust()">Überraschung</button>${pillen}</div>` : ''}`;
    }

    // Zuklappen heißt auch: wieder überraschen lassen
    function toggleAusflugLust() {
      const offen = ausflugLustOffen || !!ausflugLust;
      ausflugLustOffen = !offen;
      if (offen) ausflugLust = null;
      vorschlagAusflug();
    }

    function setzeAusflugLust(art, tag) {
      const schon = ausflugLust && ausflugLust.art === art && ausflugLust.tag === tag;
      ausflugLust = art && !schon ? { art, tag } : null;
      ausflugLustOffen = true;
      vorschlagAusflug();
    }

    function setzeAusflugDazu(an) { ausflugDazu = an; vorschlagAusflug(); }

    // Ohne ids: alle Ideen, also "Diese Woche nicht".
    async function ueberspringeAusfluege(ids) {
      const ziel = ids || ausflugVorschlagbar().map(a => a.id);
      const { error } = await client.from('ausfluege').update({ uebersprungen_woche: ausflugWoche() }).in('id', ziel);
      if (error) { console.error("Fehler beim Überspringen:", error); alert("Fehler: " + error.message); return; }
      loadAusfluege();
    }

    function kachelAusfluege() {
      const ideen = ausflugIdeen().length;
      const naechster = ausflugGeplant()[0];
      if (naechster) {
        const heute = naechster.datum === datumStr(new Date());
        setzeKachel('ausfluege', 0, `${heute ? 'Heute' : ausflugTag(naechster.datum)}: ${naechster.name}`);
      } else {
        setzeKachel('ausfluege', 0, ideen ? `${ideen} ${ideen === 1 ? 'Idee' : 'Ideen'} · nichts geplant` : 'Noch keine Ideen');
      }
    }

    // --- Übersicht ----------------------------------------------------------

    // Aus Google Maps übernommen: genau dieser Ort, samt Öffnungszeiten.
    // Sonst eine Suche nach der Adresse.
    function ausflugKartenLink(a) {
      if (/^https:\/\//.test(a.maps_url || '')) return a.maps_url;
      return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(a.adresse || a.name);
    }

    // Öffnet Googles Formular "Neuer Termin" vorausgefüllt. Ganztägig, das
    // Enddatum zählt bei Google nicht mehr dazu. Kein Zugriff auf den Kalender.
    function ausflugKalenderLink(a) {
      const tag = d => d.replace(/-/g, '');
      const p = new URLSearchParams({ action: 'TEMPLATE', text: a.name, dates: `${tag(a.datum)}/${tag(ausflugPlus(a.datum, 1))}` });
      // Aus Maps fehlt manchmal die Straße, mit dem Namen findet Google den Ort trotzdem
      if (a.adresse) p.set('location', a.maps_url ? `${a.name}, ${a.adresse}` : a.adresse);
      const details = [a.notiz, a.maps_url].filter(Boolean).join('\n');
      if (details) p.set('details', details);
      return 'https://calendar.google.com/calendar/render?' + p.toString();
    }

    function ausflugNotiz(text) {
      return String(text).split(/(https?:\/\/[^\s<>"]+)/).map((teil, i) => {
        if (i % 2 === 0) return escapeHtml(teil);
        const kurz = teil.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
        return `<a href="${escapeHtml(teil)}" target="_blank" rel="noopener">🔗 ${escapeHtml(kurz)}</a>`;
      }).join('');
    }

    function renderAusflug(a, art) {
      const zeile = [art === 'geplant' || art === 'waren' ? ausflugTag(a.datum) : null, istRestaurant(a) ? AUSFLUG_ARTEN.restaurant : null].filter(Boolean).join(' · ');
      const link = (url, text) => `<a class="ausflug-aktion" href="${escapeHtml(url)}" target="_blank" rel="noopener">${text}</a>`;
      const knopf = (aufruf, text) => `<button type="button" class="ausflug-aktion" onclick="${aufruf}">${text}</button>`;
      let aktionen = '';
      if (art === 'idee') aktionen = link(ausflugKartenLink(a), '📍 Karte') + knopf(`oeffneAusflugPlanen('${a.id}')`, '📅 Planen');
      if (art === 'geplant') aktionen = link(ausflugKartenLink(a), '📍 Karte') + knopf(`oeffneAusflugPlanen('${a.id}')`, '📅 Ändern')
        + link(ausflugKalenderLink(a), '↗ Google Kalender');
      // Was es nicht mehr gibt, kann nicht zurück zu den Ideen
      if (art === 'waren' && !zeitVorbei(a)) aktionen = knopf(`setzeAusflugDatum('${a.id}', null)`, '↩ Wieder zu den Ideen');
      const fazit = (wert, text) => `<button type="button" class="ausflug-pille${a.fazit === wert ? ' aktiv' : ''}"
        aria-pressed="${a.fazit === wert}" onclick="setzeAusflugFazit('${a.id}', '${wert}')">${text}</button>`;
      const jahr = (art === 'waren' || art === 'verpasst') && zeitVorbei(a)
        ? `<div class="ausflug-fazit"><span>Nächstes Jahr wieder?</span>
            <button type="button" class="ausflug-pille" onclick="naechstesJahrWieder('${a.id}')">🔁 Ja</button>
            ${art === 'verpasst' ? `<button type="button" class="ausflug-pille" onclick="loescheAusflugIdee('${a.id}')">🗑 Weg damit</button>` : ''}</div>` : '';
      const nochmal = art === 'waren' && istRestaurant(a) && !zeitVorbei(a)
        ? `<div class="ausflug-fazit"><span>Wieder hin?</span>${fazit('ja', '❤️ Ja')}${fazit('nein', '👋 Nein')}</div>` : '';
      return `
        <div class="ausflug" data-id="${a.id}">
          <button type="button" class="ausflug-name" onclick="oeffneAusflugIdee('${a.id}')">${escapeHtml(a.name)}</button>
          ${zeile ? `<small>${zeile}</small>` : ''}
          ${art === 'idee' || art === 'verpasst' || (art === 'geplant' && a.zeit_pruefen) ? zeitPille(a) : ''}
          ${tagZeile(a)}
          ${a.notiz ? `<p class="ausflug-notiz">${ausflugNotiz(a.notiz)}</p>` : ''}
          ${nochmal}${jahr}
          ${aktionen ? `<div class="ausflug-aktionen">${aktionen}</div>` : ''}
        </div>`;
    }

    function renderAusfluege() {
      const el = document.getElementById('ausfluege-liste');
      if (!el) return;
      const geplant = ausflugGeplant(), ideen = ausflugIdeen(), waren = ausflugWaren();
      const tags = ausflugFilter === 'alle' ? [] : ausflugTagListe(ausflugFilter, ideen);
      if (ausflugTagFilter && !tags.some(t => normKurz(t) === normKurz(ausflugTagFilter))) ausflugTagFilter = null;
      const gefiltert = ausflugFilter === 'alle' ? ideen
        : ideen.filter(a => istRestaurant(a) === (ausflugFilter === 'restaurant') && (!ausflugTagFilter || hatTag(a, ausflugTagFilter)));
      const pille = (wert, text) =>
        `<button type="button" class="ausflug-pille${ausflugFilter === wert ? ' aktiv' : ''}" onclick="setzeAusflugFilter('${wert}')">${text}</button>`;
      const tagPille = tag => {
        const an = !!ausflugTagFilter && normKurz(ausflugTagFilter) === normKurz(tag);
        return `<button type="button" class="ausflug-pille${an ? ' aktiv' : ''}" aria-pressed="${an}" data-tag="${escapeHtml(tag)}" onclick="setzeAusflugTagFilter(this.dataset.tag)">${escapeHtml(tag)}</button>`;
      };
      let html = '';
      if (geplant.length) html += '<h3>Geplant</h3>' + geplant.map(a => renderAusflug(a, 'geplant')).join('');
      html += '<h3>Ideen</h3>';
      if (ideen.length) {
        html += `<div class="ausflug-pillen">${pille('alle', 'Alle')}${pille('ausflug', 'Ausflüge')}${pille('restaurant', '🍽️ Restaurants')}</div>`;
        if (tags.length) html += `<div class="ausflug-pillen ausflug-tagfilter">${tags.map(tagPille).join('')}</div>`;
        html += gefiltert.length ? gefiltert.map(a => renderAusflug(a, 'idee')).join('')
          : '<p class="ausflug-leer">Dafür habt ihr noch keine Idee.</p>';
      } else {
        html += '<p class="ausflug-leer">Noch keine Ideen. Was wolltet ihr schon immer mal machen?</p>';
      }
      const verpasst = ausflugVerpasst();
      if (verpasst.length) {
        html += `<button type="button" class="ausflug-waren" data-was="verpasst" aria-expanded="${ausflugVerpasstOffen}" onclick="toggleAusflugVerpasst()">Verpasst (${verpasst.length}) ${ausflugVerpasstOffen ? '▴' : '▾'}</button>`;
        if (ausflugVerpasstOffen) html += verpasst.map(a => renderAusflug(a, 'verpasst')).join('');
      }
      if (waren.length) {
        html += `<button type="button" class="ausflug-waren" aria-expanded="${ausflugWarenOffen}" onclick="toggleAusflugWaren()">Waren wir schon (${waren.length}) ${ausflugWarenOffen ? '▴' : '▾'}</button>`;
        if (ausflugWarenOffen) html += waren.map(a => renderAusflug(a, 'waren')).join('');
      }
      el.innerHTML = html;
    }

    function setzeAusflugFilter(wert) { ausflugFilter = wert; ausflugTagFilter = null; renderAusfluege(); }
    function setzeAusflugTagFilter(tag) { ausflugTagFilter = ausflugTagFilter === tag ? null : tag; renderAusfluege(); }
    function toggleAusflugVerpasst() { ausflugVerpasstOffen = !ausflugVerpasstOffen; renderAusfluege(); }
    function toggleAusflugWaren() { ausflugWarenOffen = !ausflugWarenOffen; renderAusfluege(); }

    // --- Schwebende Karte: Idee eintragen/bearbeiten oder einplanen ---------
    //
    // Eigener Verlaufs-Eintrag { ausflug: true }, damit die Zurück-Taste nur
    // die Karte schließt. Sie schwebt über dem Bereich oder dem Start.

    // Genau 52 Wochen später, dann bleibt es derselbe Wochentag. Ob der
    // Veranstalter das auch so sieht, weiß Nest nicht, deshalb "Datum prüfen".
    async function naechstesJahrWieder(id) {
      const a = ausfluege.find(x => x.id === id);
      if (!a || !zeitVorbei(a)) return;
      let neu = zeitEnde(a);
      while (neu < datumStr(new Date())) neu = ausflugPlus(neu, 364);
      const { error } = await client.from('ausfluege')
        .update({ [a.nur_am ? 'nur_am' : 'nur_bis']: neu, datum: null, fazit: null, uebersprungen_woche: null, zeit_pruefen: true }).eq('id', id);
      if (error) { console.error("Fehler beim Übernehmen ins nächste Jahr:", error); document.getElementById('ausfluege-status').textContent = "Fehler: " + error.message; return; }
      loadAusfluege();
    }

    // Ein zweiter Tipp auf dieselbe Antwort nimmt sie zurück
    async function setzeAusflugFazit(id, wert) {
      const a = ausfluege.find(x => x.id === id);
      if (!a) return;
      const { error } = await client.from('ausfluege').update({ fazit: a.fazit === wert ? null : wert }).eq('id', id);
      if (error) { console.error("Fehler beim Fazit:", error); document.getElementById('ausfluege-status').textContent = "Fehler: " + error.message; return; }
      loadAusfluege();
    }

    function zeigeAusflugKarte(art, id) {
      ausflugKarte = { art, id: id || null };
      document.getElementById('ausflug-form-idee').style.display = art === 'idee' ? 'block' : 'none';
      document.getElementById('ausflug-form-planen').style.display = art === 'planen' ? 'block' : 'none';
      document.getElementById('ausflug-karte-status').textContent = '';
      history.pushState({ nest: aktuelleAnsicht, ausflug: true }, '');
      document.getElementById('ausflug-karte').style.display = 'block';
      document.body.classList.add('karte-offen');
    }

    function ausflugKarteOffen() { return ausflugKarte !== null; }

    function ausflugKarteAusblenden() {
      ausflugKarte = null;
      document.getElementById('ausflug-karte').style.display = 'none';
      document.body.classList.remove('karte-offen');
    }

    function schliesseAusflugKarte() {
      if (history.state && history.state.ausflug) history.back();
      else ausflugKarteAusblenden();
    }

    // Steht unter dem Knopf, auf kleinen Handys also gern unter dem Rand
    function ausflugKarteFehler(text) {
      const el = document.getElementById('ausflug-karte-status');
      el.textContent = text;
      if (text) el.scrollIntoView({ block: 'nearest' });
    }

    // ohneTastatur: aus Google Maps geteilt, da gibt es erst einmal nichts zu tippen
    function oeffneAusflugIdee(id, ohneTastatur) {
      const a = id ? ausfluege.find(x => x.id === id) : null;
      if (id && !a) return;
      document.getElementById('ausflug-karte-titel').textContent = a ? 'Idee bearbeiten' : 'Neue Idee';
      document.getElementById('ausflug-name').value = a ? a.name : '';
      document.getElementById('ausflug-adresse').value = (a && a.adresse) || '';
      document.getElementById('ausflug-notiz').value = (a && a.notiz) || '';
      document.getElementById('ausflug-loeschen').style.display = a ? 'block' : 'none';
      // Eine neue Idee aus einem gefilterten Blick bekommt den Tag gleich mit
      ausflugTags = { ausflug: [], restaurant: [] };
      if (a) ausflugTags[istRestaurant(a) ? 'restaurant' : 'ausflug'] = [...(a.tags || [])];
      else if (ausflugTagFilter && ausflugFilter !== 'alle') ausflugTags[ausflugFilter] = [ausflugTagFilter];
      const zeitFeld = document.getElementById('ausflug-zeit-datum');
      zeitFeld.value = (a && zeitEnde(a)) || '';
      zeitFeld.min = a && zeitVorbei(a) ? '' : datumStr(new Date());
      waehleAusflugZeit(a && a.nur_am ? 'am' : a && a.nur_bis ? 'bis' : 'immer');
      document.getElementById('ausflug-zeit-pruefen').style.display = a && a.zeit_pruefen ? 'block' : 'none';
      zeigeTagFeld(false);
      document.getElementById('ausflug-maps-feld').style.display = 'none';
      document.getElementById('ausflug-maps-status').textContent = a && a.maps_url ? '📍 Mit Google Maps verknüpft' : '';
      zeigeAusflugKarte('idee', id);
      ausflugKarte.mapsUrl = a ? a.maps_url || null : null;
      waehleAusflugArt(a ? a.art || 'ausflug' : (ausflugFilter === 'restaurant' ? 'restaurant' : 'ausflug'));
      if (!a && !ohneTastatur) document.getElementById('ausflug-name').focus();
    }

    // Das Datum bleibt beim Umschalten stehen, falls man sich vertippt hat
    function waehleAusflugZeit(wert) {
      ausflugZeit = wert;
      document.querySelectorAll('#ausflug-zeit .ausflug-pille').forEach(b => {
        b.classList.toggle('aktiv', b.dataset.wert === wert);
        b.setAttribute('aria-pressed', b.dataset.wert === wert);
      });
      document.getElementById('ausflug-zeit-feld').style.display = wert === 'immer' ? 'none' : 'block';
    }

    // vonHand: ein Tipp, den die Maps-Übernahme nicht mehr überstimmen darf
    function waehleAusflugArt(wert, vonHand) {
      ausflugArt = wert;
      if (vonHand && ausflugKarte) ausflugKarte.artGewaehlt = true;
      document.querySelectorAll('#ausflug-art .ausflug-pille').forEach(b => b.classList.toggle('aktiv', b.dataset.wert === wert));
      renderTagWahl();
    }

    // --- Tags in der Karte ---

    // Vorhandene Tags dieser Sorte plus gerade neu angelegte, am Ende "+ Neu".
    // Nur dieser Teil wird neu gezeichnet, alles andere in der Karte bleibt stehen.
    function renderTagWahl() {
      const gewaehlt = ausflugTags[ausflugArt];
      const alle = ausflugTagListe(ausflugArt);
      gewaehlt.forEach(t => { if (!alle.some(x => normKurz(x) === normKurz(t))) alle.push(t); });
      alle.sort((x, y) => x.localeCompare(y, 'de'));
      const offen = document.getElementById('ausflug-tag-neu').style.display !== 'none';
      document.getElementById('ausflug-tags').innerHTML = alle.map(t => {
        const an = gewaehlt.some(x => normKurz(x) === normKurz(t));
        return `<button type="button" class="ausflug-pille${an ? ' aktiv' : ''}" aria-pressed="${an}" data-tag="${escapeHtml(t)}" onclick="toggleTag(this.dataset.tag)">${escapeHtml(t)}</button>`;
      }).join('') + (offen ? '' : '<button type="button" class="ausflug-pille ausflug-tag-plus" onclick="zeigeTagFeld(true)">+ Neu</button>');
      renderTagTreffer();
    }

    function toggleTag(tag) {
      const liste = ausflugTags[ausflugArt];
      const i = liste.findIndex(t => normKurz(t) === normKurz(tag));
      if (i >= 0) liste.splice(i, 1);
      else if (liste.length < TAG_MAX_ANZAHL) liste.push(tag);
      renderTagWahl();
    }

    function zeigeTagFeld(offen) {
      const feld = document.getElementById('ausflug-tag-feld');
      feld.value = '';
      document.getElementById('ausflug-tag-neu').style.display = offen ? 'block' : 'none';
      if (!offen) { renderTagWahl(); return; }
      renderTagWahl();
      feld.focus();
    }

    // "kult" soll "Kultur" finden, damit nicht zwei fast gleiche Tags entstehen
    function renderTagTreffer() {
      const el = document.getElementById('ausflug-tag-treffer');
      const suche = document.getElementById('ausflug-tag-feld').value.trim();
      const treffer = suche ? ausflugTagListe(ausflugArt).filter(t => trefferStelle(t, suche) >= 0) : [];
      el.innerHTML = treffer.length ? '<small>Gibt es schon:</small><div class="ausflug-pillen">' + treffer.map(t =>
        `<button type="button" class="ausflug-pille" data-tag="${escapeHtml(t)}" onclick="legeTagAn(this.dataset.tag)">${escapeHtml(t)}</button>`).join('') + '</div>' : '';
    }

    // Gleich geschrieben bis auf Groß/Klein oder Umlaute: der vorhandene gilt
    function legeTagAn(text) {
      const roh = (text ?? document.getElementById('ausflug-tag-feld').value).trim().replace(/\s+/g, ' ').slice(0, TAG_MAX_ZEICHEN);
      if (roh) {
        const tag = ausflugTagListe(ausflugArt).find(t => normKurz(t) === normKurz(roh)) || roh[0].toLocaleUpperCase('de') + roh.slice(1);
        const liste = ausflugTags[ausflugArt];
        if (!liste.some(t => normKurz(t) === normKurz(tag)) && liste.length < TAG_MAX_ANZAHL) liste.push(tag);
      }
      zeigeTagFeld(false);
    }

    async function speichereAusflug() {
      versuche('mapsFeldAufraeumen');
      // Liest maps.js gerade noch einen Link, kurz abwarten
      if (ausflugKarte && ausflugKarte.laedt) { await ausflugKarte.laedt; if (!ausflugKarte) return; }
      const name = document.getElementById('ausflug-name').value.trim();
      if (!name) { ausflugKarteFehler('Bitte einen Namen eintragen.'); return; }
      const id = ausflugKarte && ausflugKarte.id;
      const bisher = id ? ausfluege.find(x => x.id === id) : null;
      const heute = datumStr(new Date());
      const zeit = ausflugZeit === 'immer' ? null : document.getElementById('ausflug-zeit-datum').value;
      if (zeit === '') { ausflugKarteFehler(ausflugZeit === 'am' ? 'An welchem Tag ist das?' : 'Bis wann geht das?'); return; }
      const nurAm = ausflugZeit === 'am' ? zeit : null, nurBis = ausflugZeit === 'bis' ? zeit : null;
      // Verpasstes und Vergangenes darf man bearbeiten, ohne das alte Datum anzufassen
      const unveraendert = !!bisher && (bisher.nur_am || null) === nurAm && (bisher.nur_bis || null) === nurBis;
      if (zeit && zeit < heute && !unveraendert) { ausflugKarteFehler('Das Datum liegt in der Vergangenheit.'); return; }
      const geplant = bisher && bisher.datum && bisher.datum >= heute ? bisher.datum : null;
      if (geplant && nurBis && geplant > nurBis) { ausflugKarteFehler(`Ihr habt es für ${ausflugTag(geplant)} geplant, das wäre danach.`); return; }
      legeTagAn();   // getippt, aber nicht mehr auf "Anlegen" gedrückt
      const felder = {
        name,
        adresse: document.getElementById('ausflug-adresse').value.trim() || null,
        notiz: document.getElementById('ausflug-notiz').value.trim() || null,
        art: ausflugArt,
        tags: ausflugTags[ausflugArt],
        maps_url: (ausflugKarte && ausflugKarte.mapsUrl) || null,
        nur_am: nurAm,
        nur_bis: nurBis,
        zeit_pruefen: false   // die Karte zeigt das Datum und fragt danach, Speichern bestätigt es
      };
      // Der Flohmarkt ist verlegt: Der Plan zieht mit
      if (geplant && nurAm && geplant !== nurAm) felder.datum = nurAm;
      let ergebnis;
      if (id) {
        ergebnis = await client.from('ausfluege').update(felder).eq('id', id);
      } else {
        // Habt ihr diese Woche schon abgewinkt, soll eine neue Idee den
        // Vorschlag nicht wieder hervorholen.
        // Außer sie geht nur an einem bestimmten Tag.
        const ideen = ausflugVorschlagbar(), woche = ausflugWoche();
        const abgewinkt = !nurAm && ideen.length > 0 && ideen.every(a => a.uebersprungen_woche === woche);
        ergebnis = await client.from('ausfluege').insert({
          ...felder, household_id: currentHouseholdId, created_by: currentSession.user.id,
          uebersprungen_woche: abgewinkt ? woche : null
        });
      }
      if (ergebnis.error) { console.error("Fehler beim Speichern:", ergebnis.error); ausflugKarteFehler("Fehler: " + ergebnis.error.message); return; }
      schliesseAusflugKarte();
      loadAusfluege();
    }

    async function loescheAusflug() {
      const a = ausflugKarte && ausfluege.find(x => x.id === ausflugKarte.id);
      if (!a || !confirm(`„${a.name}“ wirklich löschen?`)) return;
      const { error } = await client.from('ausfluege').delete().eq('id', a.id);
      if (error) { ausflugKarteFehler("Fehler: " + error.message); return; }
      schliesseAusflugKarte();
      loadAusfluege();
    }

    async function loescheAusflugIdee(id) {
      const a = ausfluege.find(x => x.id === id);
      if (!a || !confirm(`„${a.name}“ wirklich löschen?`)) return;
      const { error } = await client.from('ausfluege').delete().eq('id', id);
      if (error) { document.getElementById('ausfluege-status').textContent = "Fehler: " + error.message; return; }
      loadAusfluege();
    }

    // Vorgeschlagen werden die nächsten beiden Wochenend-Tage ab heute. Ist
    // vorher Schluss, die letzten Tage, die noch gehen.
    function ausflugTageVorschlaege(bis) {
      const heute = datumStr(new Date());
      const tage = [];
      for (let i = 0; tage.length < 2; i++) {
        const t = ausflugPlus(heute, i);
        if (bis && t > bis) break;
        if ([0, 6].includes(new Date(t + 'T00:00:00').getDay())) tage.push(t);
      }
      if (!tage.length) [ausflugPlus(bis, -1), bis].forEach(t => { if (t >= heute) tage.push(t); });
      return tage;
    }

    // dazuId: zweiter Teil aus dem Doppelpack, bekommt denselben Tag.
    // Geht es nur an einem Tag, gibt es nichts zu wählen: direkt einplanen. Ist
    // das schon passiert, zeigt die Karte den Tag und den Weg zurück.
    function oeffneAusflugPlanen(id, dazuId) {
      const a = ausfluege.find(x => x.id === id);
      const b = dazuId ? ausfluege.find(x => x.id === dazuId) : null;
      if (!a) return;
      const heute = datumStr(new Date());
      const termin = a.datum && a.datum >= heute ? a.datum : null;   // ein alter Besuch zählt nicht
      const fest = a.nur_am || (b && b.nur_am) || null;
      if (fest && termin !== fest) { planeAm([a.id, b && b.id].filter(Boolean), fest); return; }
      const bis = [a.nur_bis, b && b.nur_bis].filter(Boolean).sort()[0] || null;
      const tage = fest ? [fest] : ausflugTageVorschlaege(bis);
      const eigener = termin && !tage.includes(termin) ? termin : '';
      document.getElementById('ausflug-karte-titel').textContent = fest ? 'Steht im Plan' : 'Wann geht’s los?';
      document.getElementById('ausflug-planen-name').textContent = b ? `${a.name} und ${b.name}` : a.name;
      document.getElementById('ausflug-tage').innerHTML = tage.map(t =>
        `<button type="button" class="ausflug-pille" data-datum="${t}" onclick="waehleAusflugDatum('${t}')">${t === heute ? 'Heute' : ausflugTag(t)}</button>`).join('');
      const feld = document.getElementById('ausflug-datum');
      feld.min = heute;
      feld.max = bis || '';
      feld.value = eigener;
      document.getElementById('ausflug-planen-zeit').textContent = bis ? `Geht nur bis ${zeitTag(bis)}` : fest ? 'Geht nur an diesem Tag.' : '';
      ['ausflug-datum-label', 'ausflug-datum', 'ausflug-planen-los'].forEach(x => { document.getElementById(x).style.display = fest ? 'none' : ''; });
      document.getElementById('ausflug-termin-weg').style.display = termin ? 'block' : 'none';
      zeigeAusflugKarte('planen', id);
      ausflugKarte.dazuId = b ? b.id : null;
      ausflugKarte.bis = bis;
      waehleAusflugDatum(termin || tage[0]);
    }

    function waehleAusflugDatum(datum) {
      if (!datum || !ausflugKarte) return;
      ausflugKarte.datum = datum;
      let alsPille = false;
      document.querySelectorAll('#ausflug-tage .ausflug-pille').forEach(b => {
        b.classList.toggle('aktiv', b.dataset.datum === datum);
        if (b.dataset.datum === datum) alsPille = true;
      });
      if (alsPille) document.getElementById('ausflug-datum').value = '';
      document.getElementById('ausflug-planen-los').textContent = `Am ${ausflugTag(datum)} einplanen`;
    }

    async function planeAusflug() {
      if (!ausflugKarte) return;
      if (ausflugKarte.datum < datumStr(new Date())) { ausflugKarteFehler('Das Datum liegt in der Vergangenheit.'); return; }
      const { id, dazuId, datum, bis } = ausflugKarte;
      if (bis && datum > bis) { ausflugKarteFehler(`Das geht nur bis ${zeitTag(bis)}`); return; }
      if (!await planeAm([id, dazuId].filter(Boolean), datum)) ausflugKarteFehler('Dann such einen anderen Tag aus.');
    }

    // false = der Abend im Essensplan soll bleiben, wie er ist
    async function planeAm(ids, datum) {
      const lokal = ausfluege.find(a => ids.includes(a.id) && istRestaurant(a) && a.datum !== datum);
      const ersetzt = lokal ? await abendImEssensplan(lokal, datum) : [];
      if (!ersetzt) return false;
      if (await setzeAusflugDatum(ids, datum) && ersetzt.length) {
        const { error } = await client.from('meal_plan').delete().in('id', ersetzt);
        if (error) console.error("Fehler beim Aufräumen im Essensplan:", error);
        versuche('loadMealPlan');
      }
      return true;
    }

    // Steht an dem Abend schon etwas im Essensplan? Nie still ersetzen. Gibt die
    // IDs zurück, die weichen sollen, oder null, wenn der Abend bleiben soll.
    async function abendImEssensplan(lokal, datum) {
      const { data, error } = await client.from('meal_plan').select('id, text')
        .eq('household_id', currentHouseholdId).eq('datum', datum).eq('mahlzeit', 'abend');
      if (error) { console.error("Fehler beim Prüfen des Essensplans:", error); return []; }   // dann steht eben beides da
      if (!data.length) return [];
      const was = data.map(e => `„${e.text}“`).join(' und ');
      return confirm(`Am ${ausflugTag(datum)} abends steht im Essensplan schon ${was}. Durch „${lokal.name}“ ersetzen?`)
        ? data.map(e => e.id) : null;
    }

    async function setzeAusflugDatum(id, datum) {
      const { error } = await client.from('ausfluege').update({ datum }).in('id', [].concat(id));
      if (error) {
        console.error("Fehler beim Einplanen:", error);
        if (ausflugKarteOffen()) ausflugKarteFehler("Fehler: " + error.message);
        else document.getElementById('ausfluege-status').textContent = "Fehler: " + error.message;
        return false;
      }
      ausflugDazu = false;
      if (ausflugKarteOffen()) schliesseAusflugKarte();
      loadAusfluege();
      return true;
    }
