// Unterwegs: gemeinsame Sammlung von Ausflügen und Restaurants, einplanen, und
// von Donnerstag bis Sonntag ein Vorschlag auf dem Startbildschirm. Die Namen im
// Code stammen aus der Zeit, als es nur Ausflüge gab (Tabelle ausfluege).
//
// Restaurants (art = 'restaurant') unterscheiden sich in drei Punkten: Geplant
// stehen sie am Abend im Essensplan (nur angezeigt, keine Zeile in meal_plan),
// danach fragt die Liste "Wieder hin?", und mit ❤️ kommen sie nach drei Monaten
// wieder in die Vorschläge.
//
// Zustand steckt allein im Datum: ohne Datum = Idee, Datum ab heute = geplant,
// Datum vorbei = "Waren wir schon". Kein Abhaken nötig, wie beim Froster.
// Muss vor start.js geladen werden (Kachel und Vorschlag zeichnet start.js).

    let ausfluege = [];
    let ausflugFilter = 'alle';          // 'alle' | 'ausflug' | 'restaurant'
    let ausflugWoFilter = null;          // unter "Ausflüge": null | 'draussen' | 'drinnen'
    let ausflugDazu = false;             // Vorschlag im Doppelpack (Ausflug und Restaurant)
    let ausflugWarenOffen = false;
    let ausflugKarte = null;             // { art: 'idee' | 'planen', id, dazuId, mapsUrl, datum }
    let ausflugArt = 'ausflug';          // Auswahl in der Ideen-Karte
    let ausflugWo = null;                // Auswahl in der Ideen-Karte

    const AUSFLUG_WO = { draussen: '🌳 draußen', drinnen: '🏠 drinnen' };
    const AUSFLUG_ARTEN = { ausflug: '🌳 Ausflug', restaurant: '🍽️ Restaurant' };
    const RESTAURANT_WIEDER_TAGE = 90;   // mit ❤️ frühestens dann wieder vorschlagen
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

    const istRestaurant = a => a.art === 'restaurant';
    const restaurantTermine = () => ausfluege.filter(a => istRestaurant(a) && a.datum)
      .map(a => a.id + a.datum + a.name).sort().join('|');

    function restaurantsAm(datum) { return ausfluege.filter(a => istRestaurant(a) && a.datum === datum); }

    const ausflugIdeen = () => ausfluege.filter(a => !a.datum);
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

    // Alles, was überhaupt vorgeschlagen werden darf: Ideen und Restaurants, die
    // euch gefallen haben und eine Weile her sind.
    function ausflugVorschlagbar() {
      const grenze = ausflugPlus(datumStr(new Date()), -RESTAURANT_WIEDER_TAGE);
      return ausfluege.filter(a => !a.datum || (istRestaurant(a) && a.fazit === 'ja' && a.datum <= grenze));
    }

    function ausflugWuerfel(text) {
      let h = 2166136261;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
      // Nachmischen, sonst hängt die Reihenfolge fast nur an den letzten Zeichen
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      return (h ^ (h >>> 13)) >>> 0;
    }

    function ausflugKandidaten() {
      const heute = new Date().getDay();
      if (![4, 5, 6, 0].includes(heute)) return [];
      const woche = ausflugWoche();
      const samstag = ausflugPlus(woche, 5), sonntag = ausflugPlus(woche, 6);
      if (ausfluege.some(a => a.datum === samstag || a.datum === sonntag)) return [];
      const dran = ausflugArtDerWoche(woche) === 'restaurant';
      return ausflugVorschlagbar().filter(a => a.uebersprungen_woche !== woche)
        .sort((a, b) => (istRestaurant(b) === dran) - (istRestaurant(a) === dran)
          || ausflugWuerfel(woche + a.id) - ausflugWuerfel(woche + b.id));
    }

    function ausflugUnterzeile(a) {
      const wer = typeof membersById !== 'undefined' && membersById[a.created_by];
      return [
        istRestaurant(a) ? null : AUSFLUG_WO[a.wo],
        a.datum ? `❤️ zuletzt im ${new Date(a.datum + 'T00:00:00').toLocaleDateString('de-DE', { month: 'long' })}` : (wer ? `Idee von ${wer}` : null)
      ].filter(Boolean).join(' · ');
    }

    function vorschlagAusflug() {
      const el = document.getElementById('start-ausflug');
      if (!el) return;
      const kandidaten = ausflugKandidaten();
      const a = kandidaten[0];
      el.style.display = a ? 'block' : 'none';
      if (!a) { el.innerHTML = ''; return; }
      const partner = kandidaten.find(k => istRestaurant(k) !== istRestaurant(a));
      const b = ausflugDazu ? partner : null;
      const block = x => `
        <b>${istRestaurant(x) ? '🍽️ ' : ''}${escapeHtml(x.name)}</b>
        <small>${escapeHtml(ausflugUnterzeile(x))}</small>
        ${x.notiz ? `<p class="ausflug-notiz">${ausflugNotiz(x.notiz)}</p>` : ''}`;
      // Im Doppelpack zuerst der Ausflug, dann das Essen
      const reihe = b ? [a, b].sort((x, y) => istRestaurant(x) - istRestaurant(y)) : [a];
      const andere = kandidaten.length > (b ? 2 : 1);
      const was = partner && (istRestaurant(partner) ? 'Restaurant' : 'Ausflug');
      el.innerHTML = `
        <small>${b ? 'Euer Plan fürs Wochenende' : (istRestaurant(a) ? 'Diese Woche: mal essen gehen?' : 'Idee fürs Wochenende')}</small>
        ${reihe.map(block).join('<small class="ausflug-danach">und danach</small>')}
        <div class="ausflug-pillen">
          <button type="button" class="ausflug-pille aktiv" onclick="oeffneAusflugPlanen('${a.id}'${b ? `, '${b.id}'` : ''})">Machen wir</button>
          ${andere ? `<button type="button" class="ausflug-pille" onclick="ueberspringeAusfluege([${reihe.map(x => `'${x.id}'`).join(', ')}])">Andere Idee</button>` : ''}
          ${partner ? `<button type="button" class="ausflug-pille" onclick="setzeAusflugDazu(${!b})">${b ? 'Ohne' : '+'} ${was}${b ? '' : ' dazu'}</button>` : ''}
          <button type="button" class="ausflug-pille" onclick="ueberspringeAusfluege()">Diese Woche nicht</button>
        </div>`;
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
      const zeile = [art !== 'idee' ? ausflugTag(a.datum) : null, istRestaurant(a) ? AUSFLUG_ARTEN.restaurant : AUSFLUG_WO[a.wo]].filter(Boolean).join(' · ');
      const link = (url, text) => `<a class="ausflug-aktion" href="${escapeHtml(url)}" target="_blank" rel="noopener">${text}</a>`;
      const knopf = (aufruf, text) => `<button type="button" class="ausflug-aktion" onclick="${aufruf}">${text}</button>`;
      let aktionen = '';
      if (art === 'idee') aktionen = link(ausflugKartenLink(a), '📍 Karte') + knopf(`oeffneAusflugPlanen('${a.id}')`, '📅 Planen');
      if (art === 'geplant') aktionen = link(ausflugKartenLink(a), '📍 Karte') + knopf(`oeffneAusflugPlanen('${a.id}')`, '📅 Ändern')
        + link(ausflugKalenderLink(a), '↗ Google Kalender');
      if (art === 'waren') aktionen = knopf(`setzeAusflugDatum('${a.id}', null)`, '↩ Wieder zu den Ideen');
      const fazit = (wert, text) => `<button type="button" class="ausflug-pille${a.fazit === wert ? ' aktiv' : ''}"
        aria-pressed="${a.fazit === wert}" onclick="setzeAusflugFazit('${a.id}', '${wert}')">${text}</button>`;
      const nochmal = art === 'waren' && istRestaurant(a)
        ? `<div class="ausflug-fazit"><span>Wieder hin?</span>${fazit('ja', '❤️ Ja')}${fazit('nein', '👋 Nein')}</div>` : '';
      return `
        <div class="ausflug" data-id="${a.id}">
          <button type="button" class="ausflug-name" onclick="oeffneAusflugIdee('${a.id}')">${escapeHtml(a.name)}</button>
          ${zeile ? `<small>${zeile}</small>` : ''}
          ${a.notiz ? `<p class="ausflug-notiz">${ausflugNotiz(a.notiz)}</p>` : ''}
          ${nochmal}
          <div class="ausflug-aktionen">${aktionen}</div>
        </div>`;
    }

    function renderAusfluege() {
      const el = document.getElementById('ausfluege-liste');
      if (!el) return;
      const geplant = ausflugGeplant(), ideen = ausflugIdeen(), waren = ausflugWaren();
      const gefiltert = ausflugFilter === 'alle' ? ideen
        : ideen.filter(a => istRestaurant(a) === (ausflugFilter === 'restaurant')
          && (ausflugFilter === 'restaurant' || !ausflugWoFilter || a.wo === ausflugWoFilter));
      const pille = (wert, text) =>
        `<button type="button" class="ausflug-pille${ausflugFilter === wert ? ' aktiv' : ''}" onclick="setzeAusflugFilter('${wert}')">${text}</button>`;
      const woPille = (wert, text) =>
        `<button type="button" class="ausflug-pille${ausflugWoFilter === wert ? ' aktiv' : ''}" onclick="setzeAusflugWoFilter('${wert}')">${text}</button>`;
      let html = '';
      if (geplant.length) html += '<h3>Geplant</h3>' + geplant.map(a => renderAusflug(a, 'geplant')).join('');
      html += '<h3>Ideen</h3>';
      if (ideen.length) {
        html += `<div class="ausflug-pillen">${pille('alle', 'Alle')}${pille('ausflug', 'Ausflüge')}${pille('restaurant', '🍽️ Restaurants')}</div>`;
        if (ausflugFilter === 'ausflug') html += `<div class="ausflug-pillen">${woPille('draussen', '🌳 Draußen')}${woPille('drinnen', '🏠 Drinnen')}</div>`;
        html += gefiltert.length ? gefiltert.map(a => renderAusflug(a, 'idee')).join('')
          : '<p class="ausflug-leer">Dafür habt ihr noch keine Idee.</p>';
      } else {
        html += '<p class="ausflug-leer">Noch keine Ideen. Was wolltet ihr schon immer mal machen?</p>';
      }
      if (waren.length) {
        html += `<button type="button" class="ausflug-waren" aria-expanded="${ausflugWarenOffen}" onclick="toggleAusflugWaren()">Waren wir schon (${waren.length}) ${ausflugWarenOffen ? '▴' : '▾'}</button>`;
        if (ausflugWarenOffen) html += waren.map(a => renderAusflug(a, 'waren')).join('');
      }
      el.innerHTML = html;
    }

    function setzeAusflugFilter(wert) { ausflugFilter = wert; ausflugWoFilter = null; renderAusfluege(); }
    function setzeAusflugWoFilter(wert) { ausflugWoFilter = ausflugWoFilter === wert ? null : wert; renderAusfluege(); }
    function toggleAusflugWaren() { ausflugWarenOffen = !ausflugWarenOffen; renderAusfluege(); }

    // --- Schwebende Karte: Idee eintragen/bearbeiten oder einplanen ---------
    //
    // Eigener Verlaufs-Eintrag { ausflug: true }, damit die Zurück-Taste nur
    // die Karte schließt. Sie schwebt über dem Bereich oder dem Start.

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

    function ausflugKarteFehler(text) { document.getElementById('ausflug-karte-status').textContent = text; }

    // ohneTastatur: aus Google Maps geteilt, da gibt es erst einmal nichts zu tippen
    function oeffneAusflugIdee(id, ohneTastatur) {
      const a = id ? ausfluege.find(x => x.id === id) : null;
      if (id && !a) return;
      document.getElementById('ausflug-karte-titel').textContent = a ? 'Idee bearbeiten' : 'Neue Idee';
      document.getElementById('ausflug-name').value = a ? a.name : '';
      document.getElementById('ausflug-adresse').value = (a && a.adresse) || '';
      document.getElementById('ausflug-notiz').value = (a && a.notiz) || '';
      document.getElementById('ausflug-loeschen').style.display = a ? 'block' : 'none';
      waehleAusflugWo(a ? a.wo || null : null);
      document.getElementById('ausflug-maps-feld').style.display = 'none';
      document.getElementById('ausflug-maps-status').textContent = a && a.maps_url ? '📍 Mit Google Maps verknüpft' : '';
      zeigeAusflugKarte('idee', id);
      ausflugKarte.mapsUrl = a ? a.maps_url || null : null;
      waehleAusflugArt(a ? a.art || 'ausflug' : (ausflugFilter === 'restaurant' ? 'restaurant' : 'ausflug'));
      if (!a && !ohneTastatur) document.getElementById('ausflug-name').focus();
    }

    // vonHand: ein Tipp, den die Maps-Übernahme nicht mehr überstimmen darf
    function waehleAusflugArt(wert, vonHand) {
      ausflugArt = wert;
      if (vonHand && ausflugKarte) ausflugKarte.artGewaehlt = true;
      document.querySelectorAll('#ausflug-art .ausflug-pille').forEach(b => b.classList.toggle('aktiv', b.dataset.wert === wert));
      document.getElementById('ausflug-wo-block').style.display = wert === 'restaurant' ? 'none' : 'block';
    }

    function waehleAusflugWo(wert) {
      ausflugWo = wert;
      document.querySelectorAll('#ausflug-wo .ausflug-pille').forEach(b =>
        b.classList.toggle('aktiv', (b.dataset.wert || null) === wert));
    }

    async function speichereAusflug() {
      versuche('mapsFeldAufraeumen');
      // Liest maps.js gerade noch einen Link, kurz abwarten
      if (ausflugKarte && ausflugKarte.laedt) { await ausflugKarte.laedt; if (!ausflugKarte) return; }
      const name = document.getElementById('ausflug-name').value.trim();
      if (!name) { ausflugKarteFehler('Bitte einen Namen eintragen.'); return; }
      const felder = {
        name,
        adresse: document.getElementById('ausflug-adresse').value.trim() || null,
        notiz: document.getElementById('ausflug-notiz').value.trim() || null,
        art: ausflugArt,
        wo: ausflugArt === 'restaurant' ? null : ausflugWo,
        maps_url: (ausflugKarte && ausflugKarte.mapsUrl) || null
      };
      const id = ausflugKarte && ausflugKarte.id;
      let ergebnis;
      if (id) {
        ergebnis = await client.from('ausfluege').update(felder).eq('id', id);
      } else {
        // Habt ihr diese Woche schon abgewinkt, soll eine neue Idee den
        // Vorschlag nicht wieder hervorholen.
        const ideen = ausflugIdeen(), woche = ausflugWoche();
        const abgewinkt = ideen.length > 0 && ideen.every(a => a.uebersprungen_woche === woche);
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

    // Vorgeschlagen werden die nächsten beiden Wochenend-Tage ab heute.
    function ausflugTageVorschlaege() {
      const heute = datumStr(new Date());
      const tage = [];
      for (let i = 0; tage.length < 2; i++) {
        const t = ausflugPlus(heute, i);
        if ([0, 6].includes(new Date(t + 'T00:00:00').getDay())) tage.push(t);
      }
      return tage;
    }

    // dazuId: zweiter Teil aus dem Doppelpack, bekommt denselben Tag
    function oeffneAusflugPlanen(id, dazuId) {
      const a = ausfluege.find(x => x.id === id);
      const b = dazuId ? ausfluege.find(x => x.id === dazuId) : null;
      if (!a) return;
      const heute = datumStr(new Date());
      const termin = a.datum && a.datum >= heute ? a.datum : null;   // ein alter Besuch zählt nicht
      const tage = ausflugTageVorschlaege();
      const eigener = termin && !tage.includes(termin) ? termin : '';
      document.getElementById('ausflug-karte-titel').textContent = 'Wann geht’s los?';
      document.getElementById('ausflug-planen-name').textContent = b ? `${a.name} und ${b.name}` : a.name;
      document.getElementById('ausflug-tage').innerHTML = tage.map(t =>
        `<button type="button" class="ausflug-pille" data-datum="${t}" onclick="waehleAusflugDatum('${t}')">${t === heute ? 'Heute' : ausflugTag(t)}</button>`).join('');
      const feld = document.getElementById('ausflug-datum');
      feld.min = heute;
      feld.value = eigener;
      document.getElementById('ausflug-termin-weg').style.display = termin ? 'block' : 'none';
      zeigeAusflugKarte('planen', id);
      ausflugKarte.dazuId = b ? b.id : null;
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
      const { id, dazuId, datum } = ausflugKarte;
      const ids = [id, dazuId].filter(Boolean);
      const lokal = ausfluege.find(a => ids.includes(a.id) && istRestaurant(a) && a.datum !== datum);
      const ersetzt = lokal ? await abendImEssensplan(lokal, datum) : [];
      if (!ersetzt) { ausflugKarteFehler('Dann such einen anderen Tag aus.'); return; }
      if (await setzeAusflugDatum(ids, datum) && ersetzt.length) {
        const { error } = await client.from('meal_plan').delete().in('id', ersetzt);
        if (error) console.error("Fehler beim Aufräumen im Essensplan:", error);
        versuche('loadMealPlan');
      }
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
