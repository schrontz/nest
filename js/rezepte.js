// Skillet-Rezepte im Essensplan: vorschlagen, verknüpfen, ansehen.
//
// Die Rezepte gehören zu Skillet (Jans Koch-App, gleiche Datenbank). Nest
// liest sie nur, über zwei Datenbank-Funktionen, die ausschließlich Rezepte
// aus dem eigenen Haushalt herausgeben (supabase/skillet.sql im
// Skillet-Repo). Ändern geht nur in Skillet, das Kochtagebuch bleibt privat.
//
// Am Plan-Eintrag steht höchstens eine rezept_id. Fehlt das Rezept inzwischen
// oder diese Datei, ist der Eintrag ein ganz normaler Text.
//
// Die Karte hat einen eigenen Verlaufs-Eintrag { rezept: true }, damit die
// Zurück-Taste nur sie schließt (wie die Ausflugs-Karte).

    const SKILLET_URL = 'https://schrontz.github.io/skillet/';
    const REZEPT_PORTIONEN_MAX = 50;

    let rezepte = [];         // [{ id, user_id, titel }], neueste zuerst
    let rezeptKarte = null;   // { id, mealId, rezept, portionen } der offenen Karte

    async function ladeRezepte() {
      const { data, error } = await client.rpc('sk_haushalt_rezepte');
      if (error) {
        console.error("Fehler beim Laden der Rezepte:", error);
        return;
      }
      rezepte = data || [];
    }

    function rezeptVon(id) {
      return id ? rezepte.find(r => r.id === id) || null : null;
    }

    // Welches Rezept gehört zu diesem Text? Ein exakter Titel verknüpft auch
    // ohne Tipp auf den Vorschlag. Sonst bleibt die bisherige Verknüpfung,
    // solange der Text noch danach klingt: "Tomaten-Pasta mit Salat" und das
    // gekürzte "Gebratener Reis" ja, "Pizza" nicht mehr.
    function rezeptIdFuerText(text, bisherId) {
      const kurz = normKurz(text);
      const bisher = rezeptVon(bisherId);
      if (bisher && normKurz(bisher.titel) === kurz) return bisher.id;
      const genau = rezepte.find(r => normKurz(r.titel) === kurz);
      if (genau) return genau.id;
      if (!bisher) return null;
      const titel = normKurz(bisher.titel);
      return kurz.length >= 3 && (titel.includes(kurz) || kurz.includes(titel)) ? bisher.id : null;
    }

    function rezeptLink(eintrag) {
      if (!rezeptVon(eintrag.rezept_id)) return '';
      return `<button type="button" class="essen-rezept" onclick="oeffneRezept('${eintrag.id}')"
                aria-label="Rezept für ${escapeHtml(eintrag.text)} ansehen">📖 Rezept</button>`;
    }

    // --- Karte ---------------------------------------------------------------

    function rezeptWann(eintrag) {
      const d = new Date(eintrag.datum + 'T00:00:00');
      const tag = WOCHENTAGE[(d.getDay() + 6) % 7] + eintrag.mahlzeit;
      return Math.abs(tageBis(eintrag.datum)) <= 6 ? tag : `${tag}, ${kurzDatum(eintrag.datum)}`;
    }

    async function oeffneRezept(mealId) {
      const eintrag = mealPlan.find(e => e.id === mealId);
      const kurz = eintrag && rezeptVon(eintrag.rezept_id);
      if (!kurz) return;
      const diese = rezeptKarte = { id: kurz.id, mealId, rezept: null, portionen: null };
      document.getElementById('rezept-titel').textContent = kurz.titel;
      document.getElementById('rezept-unterzeile').textContent = `Rezept von ${personName(kurz.user_id)} · ${rezeptWann(eintrag)}`;
      document.getElementById('rezept-inhalt').innerHTML = '<p class="store-address">Lade Rezept …</p>';
      history.pushState({ nest: aktuelleAnsicht, rezept: true }, '');
      const karteEl = document.getElementById('rezept-karte');
      karteEl.style.display = 'block';
      karteEl.scrollTop = 0;
      document.body.classList.add('karte-offen');

      let antwort;
      try { antwort = await client.rpc('sk_haushalt_rezept', { rezept: kurz.id }); }
      catch (e) { antwort = { data: null, error: e }; }
      if (rezeptKarte !== diese) return;   // inzwischen geschlossen
      if (antwort.error) console.error("Fehler beim Laden des Rezepts:", antwort.error);
      const r = antwort.data && antwort.data[0];
      if (!r) {
        document.getElementById('rezept-inhalt').innerHTML = `<p class="store-address">${antwort.error
          ? 'Das Rezept ließ sich nicht laden. Versuch es gleich nochmal.' : 'Dieses Rezept gibt es nicht mehr.'}</p>`;
        return;
      }
      rezeptKarte.rezept = r;
      rezeptKarte.portionen = r.basis_portionen || null;
      renderRezeptKarte();
    }

    function rezeptKarteAusblenden() {
      rezeptKarte = null;
      document.getElementById('rezept-karte').style.display = 'none';
      document.body.classList.remove('karte-offen');
    }

    function schliesseRezept() {
      if (history.state && history.state.rezept) history.back();
      else rezeptKarteAusblenden();
    }

    function rezeptZutaten(r) {
      if (Array.isArray(r.zutaten_strukturiert) && r.zutaten_strukturiert.length) {
        return r.zutaten_strukturiert.filter(z => z && z.name);
      }
      // Ältere Rezepte haben nur Freitext: eine Zutat je Zeile, ohne Umrechnen
      return (r.zutaten || '').split('\n').map(z => z.trim()).filter(Boolean)
        .map(z => ({ menge: null, einheit: null, name: z, freitext: true }));
    }

    function rezeptUmrechenbar(r) {
      return !!r.basis_portionen && rezeptZutaten(r).some(z => z.menge);
    }

    function rezeptFaktor() {
      const { rezept, portionen } = rezeptKarte;
      return rezept.basis_portionen && portionen ? portionen / rezept.basis_portionen : 1;
    }

    function rezeptZahl(wert) {
      const gerundet = wert >= 10 ? Math.round(wert) : Math.round(wert * 100) / 100;
      return String(gerundet).replace('.', ',');
    }

    // "Zubereitung:" rutscht beim Import manchmal als erster Schritt mit hinein
    function rezeptSchritte(r) {
      return (Array.isArray(r.anleitung_schritte) ? r.anleitung_schritte : [])
        .map(s => String(s || '').trim()).filter(s => s && !/^zubereitung:?$/i.test(s));
    }

    function renderRezeptKarte() {
      const r = rezeptKarte.rezept;
      const zutaten = rezeptZutaten(r);
      const schritte = rezeptSchritte(r);
      const n = rezeptKarte.portionen;
      const wort = n === 1 ? 'Portion' : 'Portionen';
      const faktor = rezeptFaktor();

      const portionen = rezeptUmrechenbar(r) ? `
        <div class="stepper rezept-portionen">
          <button type="button" onclick="aendereRezeptPortionen(-1)" aria-label="Eine Portion weniger"${n <= 1 ? ' disabled' : ''}>−</button>
          <span aria-live="polite">${n} ${wort}</span>
          <button type="button" onclick="aendereRezeptPortionen(1)" aria-label="Eine Portion mehr">+</button>
        </div>` : (n ? `<small>für ${n} ${wort}</small>` : '');

      const zutatenHtml = zutaten.map(z => z.freitext
        ? `<li class="rezept-freitext">${escapeHtml(z.name)}</li>`
        : `<li><span>${escapeHtml([z.menge ? rezeptZahl(z.menge * faktor) : '', z.einheit || ''].join(' ').trim())}</span><span>${escapeHtml(z.name)}</span></li>`).join('');

      const einkauf = rezeptEinkauf(r, faktor);
      const hinweis = einkauf.zuhause.length && einkauf.zeilen.length
        ? `<p class="rezept-zuhause">Auf die Liste kommt alles außer ${escapeHtml(einkauf.zuhause.join(', '))} – das ist meist im Haus.</p>` : '';

      // Kochmodus nur für eigene Rezepte: Skillet zeigt jedem nur seine.
      const eigenes = r.user_id === eigeneUserId();
      document.getElementById('rezept-inhalt').innerHTML = `
        ${zutaten.length ? `<div class="rezept-kopfzeile"><h4>Zutaten</h4>${portionen}</div><ul class="rezept-zutaten">${zutatenHtml}</ul>` : ''}
        ${schritte.length || r.anleitung ? '<div class="rezept-kopfzeile"><h4>Zubereitung</h4></div>' : ''}
        ${schritte.length ? `<ol class="rezept-schritte">${schritte.map(s => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`
          : (r.anleitung ? `<p class="rezept-text">${escapeHtml(r.anleitung)}</p>` : '')}
        <div class="rezept-knoepfe">
          ${einkauf.zeilen.length ? '<button type="button" onclick="rezeptAufDieListe()">🛒 Auf die Liste</button>' : ''}
          ${eigenes ? `<a href="${SKILLET_URL}?kochen=${encodeURIComponent(r.id)}" target="_blank" rel="noopener">🍳 Kochmodus</a>` : ''}
        </div>
        ${hinweis}`;
    }

    function aendereRezeptPortionen(delta) {
      if (!rezeptKarte || !rezeptKarte.rezept) return;
      rezeptKarte.portionen = Math.min(REZEPT_PORTIONEN_MAX, Math.max(1, rezeptKarte.portionen + delta));
      renderRezeptKarte();
    }

    // --- Einkaufen -------------------------------------------------------------
    //
    // Dieselben Regeln wie in Skillet (einkauf.js): Kocheinheiten wie "2 EL"
    // kauft man nicht, da geht nur der Name mit; Stückzahlen werden aufgerundet.
    const REZEPT_EINHEITEN = {
      g: 'g', gr: 'g', gramm: 'g', kg: 'kg', kilo: 'kg', kilogramm: 'kg',
      ml: 'ml', milliliter: 'ml', l: 'l', liter: 'l',
      'stück': 'Stück', stueck: 'Stück', stk: 'Stück', st: 'Stück',
      packung: 'Packung', packungen: 'Packung', 'päckchen': 'Packung', pck: 'Packung',
      dose: 'Dose', dosen: 'Dose', bund: 'Bund', glas: 'Glas', 'gläser': 'Glas',
      flasche: 'Flasche', flaschen: 'Flasche', becher: 'Becher'
    };
    const REZEPT_GEBINDE = ['tüte', 'tüten', 'netz', 'knolle', 'knollen'];
    const REZEPT_NACH_GEWICHT = ['g', 'kg', 'ml', 'l'];
    const MEIST_ZUHAUSE = /^((warmes|kaltes|heißes|lauwarmes) )?(salz|pfeffer|wasser|zucker|öl|olivenöl|pflanzenöl)(?=[\s,(]|$)/i;

    function rezeptEinkaufZeile(z, faktor) {
      // "Ei(er)" und "Frühlingszwiebel(n)" sollen auf der Liste nicht so heißen
      const name = z.name.trim().replace(/([a-zäöüß])\([a-zäöü]{1,3}\)/gi, '$1');
      if (z.freitext || !z.menge) return name;
      const menge = z.menge * faktor;
      const ganz = Math.ceil(menge - 0.001);
      const wort = (z.einheit || '').toLowerCase().replace(/[.()]/g, '').trim();
      if (!wort) return `${ganz} ${name}`;
      const einheit = REZEPT_EINHEITEN[wort];
      if (einheit) return `${REZEPT_NACH_GEWICHT.includes(einheit) ? rezeptZahl(menge) : ganz} ${einheit} ${name}`;
      if (REZEPT_GEBINDE.includes(wort)) return `${ganz} ${z.einheit.trim()} ${name}`;
      return name;
    }

    function rezeptEinkauf(r, faktor) {
      const zeilen = [];
      const zuhause = [];
      rezeptZutaten(r).forEach(z => {
        const treffer = z.name.trim().match(MEIST_ZUHAUSE);
        if (!treffer) { zeilen.push(rezeptEinkaufZeile(z, faktor)); return; }
        const wort = z.name.trim().split(/\s*[,(]/)[0];
        if (!zuhause.includes(wort)) zuhause.push(wort);
      });
      return { zeilen, zuhause };
    }

    // Erst die Rezept-Karte über den Verlauf schließen, dann die Artikel-Karten
    // öffnen: So führt die Zurück-Taste von dort in den Essensplan.
    function rezeptAufDieListe() {
      const r = rezeptKarte && rezeptKarte.rezept;
      if (!r) return;
      const zeilen = rezeptEinkauf(r, rezeptFaktor()).zeilen.join('\n');
      const los = () => versuche('starteKartenStapel', zeilen, { herkunft: 'essen', titel: r.titel });
      if (history.state && history.state.rezept) {
        window.addEventListener('popstate', () => setTimeout(los, 0), { once: true });
        history.back();
      } else {
        rezeptKarteAusblenden();
        los();
      }
    }
