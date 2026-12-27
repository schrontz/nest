// Essensplan: je Tag Mittag und Abend, von beiden bearbeitbar.
//
// Ein Eintrag gehört allen ("für" leer) oder einer Person -- dieselbe
// Zuweisung wie bei den Aufgaben. So kann ein Platz einen gemeinsamen Eintrag
// haben oder zwei persönliche, wenn ihr getrennt esst.
//
// Vorkochen läuft über "→ morgen Mittag": eine Kopie mit dem Hinweis "Rest
// von …", keine Verknüpfung. Mehrmals hintereinander angetippt, verteilt es
// Vorgekochtes über mehrere Tage.
//
// Bewusst schlank: keine Portionen, kein Frühstück. Je weniger Pflege der
// Plan braucht, desto eher wird er benutzt.
//
// Restaurants: Geplante Restaurants aus "Unterwegs" (ausfluege.js) stehen am
// Abend mit im Plan. Sie werden nur angezeigt, es gibt keine Zeile dafür.
//
// Rezepte: Ein Eintrag kann über rezept_id auf ein Skillet-Rezept zeigen
// (rezepte.js). Reste und Froster-Termine bekommen keins, da kocht niemand mehr.
//
// Froster: Eingefrorenes liegt in einer eigenen Tabelle (freezer_items).
// "Einplanen" legt einen normalen Plan-Eintrag an und verknüpft ihn. Ist der
// eingeplante Tag vorbei, gilt es als gegessen -- ohne Abhaken. Wird der
// Termin gelöscht, liegt es wieder im Froster (Fremdschlüssel "set null").

    let mealPlan = [];
    let wochenVersatz = 0;
    let editingMealId = null;       // Eintrag, der gerade bearbeitet wird
    let neuerMealPlatz = null;      // { datum, mahlzeit, fuer } für einen neuen Eintrag
    let zutatenFuerMealId = null;   // Eintrag, dessen Zutaten gerade eingetragen werden
    let gewaehltesRezeptId = null;  // Rezept aus dem angetippten Vorschlag
    let mealHinweis = '';           // kurze Rückmeldung über der Woche

    let freezerItems = [];          // Froster-Einträge, die nicht abgehakt sind
    let frosterPlan = {};           // meal_plan_id -> { datum, mahlzeit, fuer }
    let frosterOffen = false;       // Froster-Zeile aufgeklappt?
    let einplanenFrosterId = null;  // Froster-Eintrag, dessen Einplanen offen ist
    let frosterNeuOffen = false;    // Formular "+ Etwas einfrieren" offen?
    const PORTIONEN_MAX = 10;
    const FROSTER_ALT_TAGE = 90;    // ab hier wird "seit …" farbig

    const MAHLZEITEN = ['mittag', 'abend'];
    const MAHLZEIT_LABEL = { mittag: 'Mittag', abend: 'Abend' };

    async function loadMealPlan() {
      const tage = tageDerWoche(wochenVersatz);
      const { data, error } = await client
        .from('meal_plan')
        .select('*')
        .gte('datum', tage[0].datum)
        .lte('datum', tage[6].datum);

      if (error) {
        console.error("Fehler beim Laden des Essensplans:", error);
        return;
      }

      // Nur nachladen, wenn der Plan ein Rezept nennt, das wir noch nicht kennen
      if (typeof rezepte !== 'undefined' && data.some(e => e.rezept_id && !rezeptVon(e.rezept_id))) {
        await versuche('ladeRezepte');
      }
      mealPlan = data;
      mealPoolAlt = true;
      renderMealPlan();
      // Der Froster hängt am Plan (Löschen eines Termins legt Essen zurück),
      // deshalb hier mitladen. Über window, damit die Hülle aus start.js greift.
      if (typeof window.loadFreezer === 'function') window.loadFreezer();
    }

    function wocheWechseln(delta) {
      wochenVersatz += delta;
      schliesseMealFormulare();
      mealHinweis = '';
      loadMealPlan();
    }

    function wocheHeute() {
      wochenVersatz = 0;
      schliesseMealFormulare();
      mealHinweis = '';
      loadMealPlan();
    }

    function schliesseMealFormulare() {
      editingMealId = null;
      neuerMealPlatz = null;
      zutatenFuerMealId = null;
      einplanenFrosterId = null;
      frosterNeuOffen = false;
      gewaehltesRezeptId = null;
    }

    function mealFormularOffen() {
      return !!(editingMealId || neuerMealPlatz || zutatenFuerMealId || einplanenFrosterId || frosterNeuOffen);
    }

    // --- Anzeige -----------------------------------------------------------

    function eigeneUserId() {
      return currentSession ? currentSession.user.id : null;
    }

    function personName(userId) {
      if (!userId) return 'Beide';
      return (typeof membersById !== 'undefined' && membersById[userId]) || 'Unbekannt';
    }

    // Reihenfolge im Platz: Gemeinsames zuerst, dann die eigene Person, dann
    // die anderen -- so steht, was einen selbst betrifft, immer oben.
    function sortiereImPlatz(a, b) {
      const rang = e => (!e.fuer ? 0 : (e.fuer === eigeneUserId() ? 1 : 2));
      return rang(a) - rang(b);
    }

    function restHinweis(eintrag) {
      if (!eintrag.rest_von) return '';
      const koch = new Date(eintrag.rest_von + 'T00:00:00');
      const heute = new Date(eintrag.datum + 'T00:00:00');
      const tage = Math.round((heute - koch) / 86400000);
      // Innerhalb einer Woche ist der Wochentag verständlicher als ein Datum.
      const wann = (tage >= 1 && tage <= 6)
        ? WOCHENTAGE[(koch.getDay() + 6) % 7]
        : formatDueDate(eintrag.rest_von).slice(0, 6);
      return `Rest von ${wann}`;
    }

    function renderMealPlan() {
      const tage = tageDerWoche(wochenVersatz);
      const heute = datumStr(new Date());

      // Bleibt der Monat gleich, reicht "21.–27.09." -- die lange Form
      // "21.09. – 27.09." bricht auf dem Handy in zwei Zeilen um.
      const von = tage[0].kurz;
      const bis = tage[6].kurz;
      const zeitraum = von.slice(3) === bis.slice(3) ? `${von.slice(0, 3)}–${bis}` : `${von} – ${bis}`;
      document.getElementById('woche-label').textContent =
        wochenVersatz === 0 ? `Diese Woche · ${zeitraum}` : zeitraum;
      document.getElementById('woche-heute').style.display = wochenVersatz === 0 ? 'none' : 'inline-block';

      const hinweis = mealHinweis
        ? `<li class="essen-hinweis">${escapeHtml(mealHinweis)}</li>` : '';

      document.getElementById('meal-plan-list').innerHTML =
        hinweis + renderFroster() + tage.map(tag => renderMealTag(tag, heute)).join('');
    }

    function renderMealTag(tag, heute) {
      const istHeute = tag.datum === heute;
      const plaetze = MAHLZEITEN.map(mahlzeit => {
        const hier = mealPlan
          .filter(e => e.datum === tag.datum && e.mahlzeit === mahlzeit)
          .sort(sortiereImPlatz);
        const neuHier = neuerMealPlatz
          && neuerMealPlatz.datum === tag.datum && neuerMealPlatz.mahlzeit === mahlzeit;

        const lokale = mahlzeit === 'abend' ? versuche('restaurantsAm', tag.datum) || [] : [];
        const inhalt = lokale.map(a => renderRestaurant(a, heute)).join('') + hier.map(renderMealEintrag).join('')
          + (neuHier ? renderMealFormular(null) : '');

        // "+" für einen weiteren Eintrag, z.B. wenn ihr an dem Abend getrennt
        // esst. Bei leerem Platz genügt das Antippen des Strichs.
        const plus = ((hier.length || lokale.length) && !neuHier)
          ? `<button type="button" class="essen-plus" onclick="startNeuerMeal('${tag.datum}', '${mahlzeit}')" aria-label="Weiterer Eintrag">+</button>`
          : '';

        return `
          <div class="essen-platz" data-mahlzeit="${mahlzeit}">
            <span class="essen-zeit">${MAHLZEIT_LABEL[mahlzeit]}</span>
            <div class="essen-eintraege">
              ${inhalt || `<button type="button" class="essen-leer" onclick="startNeuerMeal('${tag.datum}', '${mahlzeit}')" aria-label="${MAHLZEIT_LABEL[mahlzeit]} eintragen">–</button>`}
            </div>
            ${plus}
          </div>
        `;
      }).join('');

      return `
        <li class="essen-tag${istHeute ? ' essen-heute' : ''}" data-datum="${tag.datum}">
          <div class="essen-tag-kopf">${tag.name}, ${tag.kurz}${istHeute ? ' <small>· heute</small>' : ''}</div>
          ${plaetze}
        </li>
      `;
    }

    // Kommend: Tipp öffnet den Termin zum Verschieben. Vorbei: die Idee selbst.
    function renderRestaurant(a, heute) {
      const ziel = a.datum >= heute ? 'oeffneAusflugPlanen' : 'oeffneAusflugIdee';
      return `
        <button type="button" class="essen-eintrag" onclick="${ziel}('${a.id}')">
          <span class="essen-wort"><span>🍽️ ${escapeHtml(a.name)}</span><small class="essen-rest">Essen gehen</small></span>
        </button>
      `;
    }

    function renderMealEintrag(eintrag) {
      if (eintrag.id === editingMealId) return renderMealFormular(eintrag);
      if (eintrag.id === zutatenFuerMealId) return renderZutatenFormular(eintrag);

      const person = eintrag.fuer
        ? `<span class="essen-person${eintrag.fuer === eigeneUserId() ? ' essen-person-ich' : ''}">${escapeHtml(personName(eintrag.fuer))}</span>`
        : '';
      const rest = eintrag.rest_von ? `<small class="essen-rest">${restHinweis(eintrag)}</small>`
        : (istAusFroster(eintrag.id) ? '<small class="essen-rest">❄ aus dem Froster</small>' : '');

      return `
        <button type="button" class="essen-eintrag${eintrag.rest_von ? ' ist-rest' : ''}" onclick="startEditMeal('${eintrag.id}')">
          ${person}<span class="essen-wort"><span>${escapeHtml(eintrag.text)}</span>${rest}</span>
        </button>
        ${versuche('rezeptLink', eintrag) || ''}
      `;
    }

    function fuerAuswahl(gewaehlt) {
      const optionen = [{ id: '', name: 'Beide' }].concat(
        (typeof householdMembers !== 'undefined' ? householdMembers : [])
          .slice()
          // Die eigene Person zuerst -- das ist die häufigste Wahl nach "Beide".
          .sort((a, b) => (a.user_id === eigeneUserId() ? -1 : b.user_id === eigeneUserId() ? 1 : 0))
          .map(m => ({ id: m.user_id, name: personName(m.user_id) }))
      );
      return optionen.map(o => `
        <button type="button" class="${(gewaehlt || '') === o.id ? 'an' : ''}" data-fuer="${o.id}"
                onclick="waehleFuer(this)">${escapeHtml(o.name)}</button>
      `).join('');
    }

    function waehleFuer(knopf) {
      knopf.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('an', b === knopf));
    }

    function renderMealFormular(eintrag) {
      const id = eintrag ? eintrag.id : 'neu';
      const fuer = eintrag ? eintrag.fuer : (neuerMealPlatz ? neuerMealPlatz.fuer : null);
      const knoepfe = eintrag
        ? `<button type="button" onclick="saveMeal('${id}')">Speichern</button>
           <button type="button" class="rest-knopf" onclick="restMorgenMittag('${id}')">→ morgen Mittag</button>
           <button type="button" class="rest-knopf rest-mehr" onclick="toggleRestZiel('${id}')" aria-label="Anderes Ziel für den Rest" aria-expanded="false">…</button>
           ${eintrag.rest_von ? '' : `<button type="button" class="neben-knopf" onclick="startZutatenMeal('${id}')">Zutaten</button>`}
           <button type="button" class="neben-knopf" onclick="deleteMeal('${id}')">Entfernen</button>
           <button type="button" class="neben-knopf" onclick="cancelEditMeal()">Abbrechen</button>`
        : `<button type="button" onclick="saveMeal('neu')">Speichern</button>
           <button type="button" class="neben-knopf" onclick="cancelEditMeal()">Abbrechen</button>`;

      return `
        <div class="essen-formular">
          <div class="vorschlag-feld">
            <input type="text" id="meal-text-${id}" value="${eintrag ? escapeHtml(eintrag.text) : ''}"
                   placeholder="z.B. Pasta Hackfleisch" autocomplete="off"
                   oninput="zeigeEssenVorschlaege('${id}')" onblur="versteckeEssenVorschlaegeVerzoegert('${id}')"
                   onkeydown="essenVorschlagTaste(event, '${id}')">
            <ul id="meal-vorschlaege-${id}" class="vorschlaege" style="display:none;"></ul>
          </div>
          <div class="essen-fuer" id="meal-fuer-${id}">${fuerAuswahl(fuer)}</div>
          <div class="essen-knoepfe">${knoepfe}</div>
          ${eintrag ? `
          <div class="rest-ziel" id="rest-ziel-${id}" style="display:none;">
            ${zielAuswahl('r-' + id, tagDanach(eintrag.datum))}
            <div class="essen-knoepfe">
              <button type="button" onclick="restNachZiel('${id}')">Übertragen</button>
            </div>
            ${istAusFroster(eintrag.id) ? `
            <div class="essen-knoepfe froster-einfrieren">
              <button type="button" class="froster-knopf" onclick="zurueckInDenFroster('${id}')">❄ Zurück in den Froster</button>
            </div>` : `
            ${portionenWahl('r-' + id)}
            <div class="essen-knoepfe froster-einfrieren">
              <button type="button" class="froster-knopf" data-portionen-knopf="r-${id}" onclick="inDenFroster('${id}')">❄ In den Froster</button>
            </div>`}
          </div>` : ''}
          <p id="meal-status-${id}" class="store-address"></p>
        </div>
      `;
    }

    function renderZutatenFormular(eintrag) {
      return `
        <div class="essen-formular">
          <label class="feld-label" for="zutaten-${eintrag.id}">Zutaten für ${escapeHtml(eintrag.text)}</label>
          <textarea id="zutaten-${eintrag.id}" rows="5" placeholder="Eine Zutat je Zeile:&#10;2 Zwiebeln&#10;500 g Mehl&#10;Olivenöl"></textarea>
          <p id="zutaten-status-${eintrag.id}" class="store-address"></p>
          <div class="essen-knoepfe">
            <button type="button" onclick="zutatenAufDieListe('${eintrag.id}')">Auf die Liste</button>
            <button type="button" class="neben-knopf" onclick="cancelEditMeal()">Fertig</button>
          </div>
        </div>
      `;
    }

    // --- Bedienung ---------------------------------------------------------

    // Zutaten eines Gerichts über die Karten in Einkaufen übernehmen (artikel.js):
    // je Zutat prüfen, Laden/Abteilung/Wichtigkeit wählen, Doppeltes erhöhen.
    function zutatenAufDieListe(id) {
      const feld = document.getElementById('zutaten-' + id);
      const statusEl = document.getElementById('zutaten-status-' + id);
      const eintrag = mealPlan.find(m => m.id === id);
      const gestartet = versuche('starteKartenStapel', feld ? feld.value : '', {
        herkunft: 'essen', titel: eintrag ? eintrag.text : '', feldId: 'zutaten-' + id
      });
      if (!gestartet && statusEl) statusEl.textContent = 'Nichts einzutragen.';
    }

    function fokus(id) {
      const feld = document.getElementById(id);
      if (feld) feld.focus();
    }

    // --- Vorschläge beim Tippen (Pool Stufe 1) -----------------------------
    //
    // Quelle ist alles, was jemals im Plan stand. Der Plan selbst lädt nur
    // die angezeigte Woche, deshalb eine eigene, schlanke Abfrage nur über
    // Text und Datum. Sie läuft erst, wenn ein Formular aufgeht, und nach
    // jedem Neuladen des Plans wird sie als veraltet markiert -- so kommen
    // auch Einträge vom anderen Gerät mit, ohne dass jede Wochen-Navigation
    // eine zweite Abfrage auslöst.
    //
    // Ein Tipp füllt nur den Namen ein. Gespeichert wird weiter über
    // "Speichern", damit man vorher noch wählen kann, für wen es ist.
    const ESSEN_VORSCHLAEGE_MAX = 6;
    const ESSEN_VORSCHLAG_AB_ZEICHEN = 2;   // eigene Konstante: liste.js kann fehlen
    let mealPool = [];              // [{ text, datum }], neueste zuerst
    let mealPoolAlt = true;
    let mealPoolLaedt = null;
    let aktiverEssenVorschlag = -1;

    async function ladeMealPool() {
      if (!mealPoolAlt) return;
      if (mealPoolLaedt) return mealPoolLaedt;
      mealPoolLaedt = (async () => {
        const [{ data, error }] = await Promise.all([
          client
            .from('meal_plan')
            .select('text, datum, rezept_id')
            .order('datum', { ascending: false })
            .limit(2000),
          versuche('ladeRezepte')
        ]);
        mealPoolLaedt = null;
        if (error) {
          console.error("Fehler beim Laden der Essens-Vorschläge:", error);
          return;
        }
        mealPool = (data || []).slice().sort((a, b) => (a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0));
        mealPoolAlt = false;
      })();
      return mealPoolLaedt;
    }

    // Je Gericht ein Vorschlag. Als Datum zählt das letzte bereits
    // vergangene ("zuletzt"); steht es nur in der Zukunft, das nächste
    // geplante ("geplant"). Skillet-Rezepte stehen mit in der Liste, auch wenn
    // es sie noch nie gab; ein Rezept und ein Gericht gleichen Namens sind eins.
    function essenVorschlaegeFuer(eingabe) {
      const suche = eingabe.trim();
      if (suche.length < ESSEN_VORSCHLAG_AB_ZEICHEN) return [];
      const heute = datumStr(new Date());
      const gerichte = new Map();
      (typeof rezepte !== 'undefined' ? rezepte : []).forEach(r => {
        const text = (r.titel || '').trim();
        const stelle = trefferStelle(text, suche);
        if (stelle < 0 || gerichte.has(normKurz(text))) return;
        gerichte.set(normKurz(text), { text, rezept: r, amAnfang: stelle === 0, zuletzt: null, geplant: null, reihenfolge: gerichte.size });
      });
      mealPool.forEach(e => {
        const text = (e.text || '').trim();
        if (!text) return;
        const schluessel = normKurz(text);
        let g = gerichte.get(schluessel);
        if (!g) {
          const stelle = trefferStelle(text, suche);
          if (stelle < 0) return;
          g = { text: text, rezept: versuche('rezeptVon', e.rezept_id) || null, amAnfang: stelle === 0, zuletzt: null, geplant: null, reihenfolge: gerichte.size };
          gerichte.set(schluessel, g);
        }
        if (e.datum <= heute) { if (!g.zuletzt || e.datum > g.zuletzt) g.zuletzt = e.datum; }
        else if (!g.geplant || e.datum < g.geplant) g.geplant = e.datum;
      });
      // Genau das Getippte muss nicht noch einmal angeboten werden. Bewusst
      // der rohe Vergleich: wer "musli" tippt, soll "Müsli" angeboten bekommen.
      const treffer = [...gerichte.values()].filter(g => g.text !== suche);
      // Innerhalb von Anfang/Mitte: zuletzt Gegessenes zuerst, nur Geplantes
      // (noch nie gegessen) dahinter. Rezepte vor Gerichten ohne Rezept.
      treffer.sort((a, b) => {
        if (a.amAnfang !== b.amAnfang) return a.amAnfang ? -1 : 1;
        if (!!a.rezept !== !!b.rezept) return a.rezept ? -1 : 1;
        if (!!a.zuletzt !== !!b.zuletzt) return a.zuletzt ? -1 : 1;
        const da = a.zuletzt || a.geplant || '', db = b.zuletzt || b.geplant || '';
        if (da !== db) return a.zuletzt ? (da < db ? 1 : -1) : (da < db ? -1 : 1);
        return a.reihenfolge - b.reihenfolge;
      });
      return treffer.slice(0, ESSEN_VORSCHLAEGE_MAX);
    }

    function kurzDatum(datum) {
      const [, m, t] = datum.split('-');
      return `${t}.${m}.`;
    }

    async function zeigeEssenVorschlaege(id) {
      await ladeMealPool();
      const feld = document.getElementById('meal-text-' + id);
      const liste = document.getElementById('meal-vorschlaege-' + id);
      if (!feld || !liste || document.activeElement !== feld) return;
      const treffer = essenVorschlaegeFuer(feld.value);
      aktiverEssenVorschlag = -1;
      if (!treffer.length) { versteckeEssenVorschlaege(id); return; }
      liste.innerHTML = treffer.map((g, i) => {
        const wann = [
          g.rezept ? `Rezept von ${personName(g.rezept.user_id)}` : '',
          g.zuletzt ? 'zuletzt ' + kurzDatum(g.zuletzt) : (g.geplant ? 'geplant ' + kurzDatum(g.geplant) : '')
        ].filter(Boolean).join(' · ');
        return `
          <li data-index="${i}">
            <button type="button" data-text="${escapeHtml(g.text)}" data-rezept="${g.rezept ? g.rezept.id : ''}"
                    onmousedown="event.preventDefault()" onclick="waehleEssenVorschlag('${id}', this.dataset.text, this.dataset.rezept)">
              ${g.rezept ? '📖 ' : ''}${escapeHtml(g.text)}
              <small class="store-address">${escapeHtml(wann)}</small>
            </button>
          </li>`;
      }).join('');
      liste.style.display = 'block';
    }

    function versteckeEssenVorschlaege(id) {
      const liste = document.getElementById('meal-vorschlaege-' + id);
      if (liste) { liste.style.display = 'none'; liste.innerHTML = ''; }
      aktiverEssenVorschlag = -1;
    }

    // Der Tipp auf einen Vorschlag löst zuerst blur aus; ohne Verzögerung
    // wäre die Liste weg, bevor der Klick ankommt.
    function versteckeEssenVorschlaegeVerzoegert(id) {
      setTimeout(() => versteckeEssenVorschlaege(id), 150);
    }

    function essenVorschlagTaste(event, id) {
      const liste = document.getElementById('meal-vorschlaege-' + id);
      const offen = liste && liste.style.display !== 'none';
      const eintraege = offen ? liste.querySelectorAll('li') : [];
      if (offen && event.key === 'Escape') { versteckeEssenVorschlaege(id); return; }
      if (offen && eintraege.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        const richtung = event.key === 'ArrowDown' ? 1 : -1;
        aktiverEssenVorschlag = (aktiverEssenVorschlag + richtung + eintraege.length) % eintraege.length;
        eintraege.forEach((el, i) => el.classList.toggle('aktiv', i === aktiverEssenVorschlag));
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (offen && aktiverEssenVorschlag >= 0) eintraege[aktiverEssenVorschlag].querySelector('button').click();
        else saveMeal(id);
      }
    }

    function waehleEssenVorschlag(id, text, rezeptId) {
      const feld = document.getElementById('meal-text-' + id);
      if (!feld) return;
      feld.value = text;
      gewaehltesRezeptId = rezeptId || null;
      versteckeEssenVorschlaege(id);
      feld.focus();
    }

    function startEditMeal(id) {
      schliesseMealFormulare();
      editingMealId = id;
      renderMealPlan();
      fokus('meal-text-' + id);
    }

    function startNeuerMeal(datum, mahlzeit) {
      schliesseMealFormulare();
      // Steht im Platz schon ein gemeinsamer Eintrag, ist ein weiterer fast
      // immer ein persönlicher -- dann gleich die eigene Person vorwählen.
      const schonGemeinsam = mealPlan.some(e => e.datum === datum && e.mahlzeit === mahlzeit && !e.fuer);
      neuerMealPlatz = { datum, mahlzeit, fuer: schonGemeinsam ? eigeneUserId() : null };
      renderMealPlan();
      fokus('meal-text-neu');
    }

    function startZutatenMeal(id) {
      schliesseMealFormulare();
      zutatenFuerMealId = id;
      renderMealPlan();
      fokus('zutaten-' + id);
    }

    function cancelEditMeal() {
      schliesseMealFormulare();
      renderMealPlan();
    }

    function gewaehlteFuer(id) {
      const an = document.querySelector(`#meal-fuer-${id} button.an`);
      return an && an.dataset.fuer ? an.dataset.fuer : null;
    }

    // Die Datenbank erlaubt je Platz nur einen Eintrag pro Person (und einen
    // gemeinsamen). Vorher prüfen, damit statt eines rohen Fehlers ein
    // verständlicher Satz erscheint.
    function belegterPlatz(datum, mahlzeit, fuer, ausserId) {
      return mealPlan.find(e => e.datum === datum && e.mahlzeit === mahlzeit
        && (e.fuer || null) === (fuer || null) && e.id !== ausserId);
    }

    async function saveMeal(id) {
      const text = document.getElementById('meal-text-' + id).value.trim();
      const fuer = gewaehlteFuer(id);
      const statusEl = document.getElementById('meal-status-' + id);

      // Leerer Text heisst "nichts geplant" und entfernt den Eintrag -- so
      // braucht es keinen eigenen Löschweg für den Alltag.
      if (!text) {
        if (id !== 'neu') await deleteMeal(id);
        else cancelEditMeal();
        return;
      }

      const eintrag = id === 'neu' ? null : mealPlan.find(e => e.id === id);
      const datum = eintrag ? eintrag.datum : neuerMealPlatz.datum;
      const mahlzeit = eintrag ? eintrag.mahlzeit : neuerMealPlatz.mahlzeit;

      const kollision = belegterPlatz(datum, mahlzeit, fuer, eintrag ? eintrag.id : null);
      if (kollision) {
        statusEl.textContent = `Für ${personName(fuer)} steht hier schon „${kollision.text}".`;
        return;
      }

      // Reste und Aufgetautes behalten, was sie haben (meist kein Rezept)
      const bisherRezept = eintrag ? eintrag.rezept_id || null : null;
      const rezeptId = (eintrag && (text === eintrag.text && !gewaehltesRezeptId && bisherRezept || eintrag.rest_von || istAusFroster(id)))
        ? bisherRezept
        : (versuche('rezeptIdFuerText', text, gewaehltesRezeptId || bisherRezept) || null);

      let error;
      if (eintrag) {
        ({ error } = await client.from('meal_plan').update({ text: text, fuer: fuer, rezept_id: rezeptId }).eq('id', id));
      } else {
        const { data: { user } } = await client.auth.getUser();
        ({ error } = await client.from('meal_plan').insert({
          household_id: currentHouseholdId,
          datum: datum,
          mahlzeit: mahlzeit,
          text: text,
          fuer: fuer,
          rezept_id: rezeptId,
          created_by: user.id
        }));
      }

      if (error) {
        console.error("Fehler beim Speichern:", error);
        statusEl.textContent = "Fehler: " + error.message;
        return;
      }
      schliesseMealFormulare();
      mealHinweis = '';
      loadMealPlan();
    }

    async function deleteMeal(id) {
      const { error } = await client.from('meal_plan').delete().eq('id', id);
      if (error) {
        console.error("Fehler beim Löschen:", error);
        return;
      }
      schliesseMealFormulare();
      loadMealPlan();
    }

    function tagDanach(datum) {
      const d = new Date(datum + 'T00:00:00');
      d.setDate(d.getDate() + 1);
      return datumStr(d);
    }

    // Legt den Rest für den nächsten Mittag an: gleicher Text, gleiche
    // Zuweisung, Hinweis auf den Kochtag. War der Eintrag selbst schon ein
    // Rest, bleibt der ursprüngliche Kochtag stehen -- "Rest von Sonntag"
    // auch noch am Dienstag.
    // --- Einplanen (Reste und Froster) ------------------------------------
    //
    // Legt einen Plan-Eintrag an oder ersetzt nach Rückfrage einen vorhandenen.
    // Das Ziel kann ausserhalb der geladenen Woche liegen, deshalb wird eigens
    // nachgefragt, ob dort schon etwas steht. Gibt die ID des Eintrags zurück,
    // oder null bei Abbruch oder Fehler (dann steht der Fehler in statusEl).
    async function planeEin({ datum, mahlzeit, fuer, text, restVon, statusEl }) {
      let abfrage = client.from('meal_plan').select('id, text')
        .eq('household_id', currentHouseholdId).eq('datum', datum).eq('mahlzeit', mahlzeit);
      abfrage = fuer ? abfrage.eq('fuer', fuer) : abfrage.is('fuer', null);
      const { data: belegt, error: fehlerAbfrage } = await abfrage;
      if (fehlerAbfrage) {
        if (statusEl) statusEl.textContent = "Fehler: " + fehlerAbfrage.message;
        return null;
      }

      const ziel = zielName(datum, mahlzeit);
      if (belegt && belegt.length) {
        // Nie still überschreiben -- dort kann etwas bewusst Geplantes stehen.
        if (!confirm(`${ziel} steht für ${personName(fuer)} schon „${belegt[0].text}". Ersetzen?`)) return null;
        // War der ersetzte Termin aus dem Froster, liegt das Essen danach
        // wieder im Froster -- sonst zeigte er auf ein anderes Gericht.
        const { error: fehlerLoesen } = await client.from('freezer_items')
          .update({ meal_plan_id: null }).eq('meal_plan_id', belegt[0].id);
        if (fehlerLoesen) console.warn("Froster-Verknüpfung nicht gelöst:", fehlerLoesen);
        const { error } = await client.from('meal_plan')
          .update({ text: text, rest_von: restVon || null, rezept_id: null }).eq('id', belegt[0].id);
        if (error) {
          console.error("Fehler beim Ersetzen:", error);
          if (statusEl) statusEl.textContent = "Fehler: " + error.message;
          return null;
        }
        return belegt[0].id;
      }

      // Die ID selbst vergeben: so ist sie ohne zweite Abfrage bekannt, und
      // der Froster-Eintrag kann direkt darauf verweisen.
      const neueId = neueUuid();
      const { data: { user } } = await client.auth.getUser();
      const { error } = await client.from('meal_plan').insert({
        id: neueId,
        household_id: currentHouseholdId,
        datum: datum,
        mahlzeit: mahlzeit,
        text: text,
        fuer: fuer || null,
        rest_von: restVon || null,
        created_by: user.id
      });
      if (error) {
        console.error("Fehler beim Einplanen:", error);
        if (statusEl) statusEl.textContent = "Fehler: " + error.message;
        return null;
      }
      return neueId;
    }

    function neueUuid() {
      if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      // Rückfalllösung für ältere Browser (Version 4, zufällig).
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
      const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }

    function tageBis(datum) {
      const heute = new Date(datumStr(new Date()) + 'T00:00:00');
      return Math.round((new Date(datum + 'T00:00:00') - heute) / 86400000);
    }

    // "Samstag Mittag" -- innerhalb der nächsten Woche reicht der Wochentag,
    // weiter weg kommt das Datum dazu, sonst ist "Montag" mehrdeutig.
    function zielName(datum, mahlzeit) {
      const d = new Date(datum + 'T00:00:00');
      const tag = WOCHENTAGE[(d.getDay() + 6) % 7];
      const abstand = tageBis(datum);
      const wann = (abstand >= -6 && abstand <= 6) ? tag : `${tag}, ${kurzDatum(datum)}`;
      return `${wann} ${MAHLZEIT_LABEL[mahlzeit]}`;
    }

    // Auswahl "Tag / Mahlzeit" für Reste und Froster. Sechs Tage als Chips,
    // "…" öffnet ein Datumsfeld für alles darüber hinaus. Gewählt ist, was
    // die Klasse "an" trägt; das Datum steht zusätzlich in data-datum.
    function zielAuswahl(key, ab, mitFuer) {
      const tage = [];
      for (let i = 0; i < 6; i++) {
        const d = new Date(ab + 'T00:00:00');
        d.setDate(d.getDate() + i);
        tage.push(datumStr(d));
      }
      const chipName = datum => {
        const abstand = tageBis(datum);
        if (abstand === 0) return 'Heute';
        if (abstand === 1) return 'Morgen';
        const d = new Date(datum + 'T00:00:00');
        return `${WOCHENTAGE[(d.getDay() + 6) % 7].slice(0, 2)} ${d.getDate()}.`;
      };
      return `
        <div class="ziel-wahl" id="ziel-${key}" data-datum="${tage[0]}" data-mahlzeit="mittag">
          <div class="ziel-label">Tag</div>
          <div class="ziel-chips" data-art="tag">
            ${tage.map((t, i) => `<button type="button" class="${i === 0 ? 'an' : ''}" data-datum="${t}" onclick="waehleZielTag(this)">${chipName(t)}</button>`).join('')}
            <button type="button" class="ziel-mehr" onclick="zeigeZielDatum(this)" aria-label="Anderes Datum">…</button>
            <input type="date" class="ziel-datum" min="${datumStr(new Date())}" style="display:none;" onchange="waehleZielDatum(this)">
          </div>
          <div class="ziel-label">Mahlzeit</div>
          <div class="ziel-chips" data-art="mahlzeit">
            ${MAHLZEITEN.map((m, i) => `<button type="button" class="${i === 0 ? 'an' : ''}" data-mahlzeit="${m}" onclick="waehleZielMahlzeit(this)">${MAHLZEIT_LABEL[m]}</button>`).join('')}
          </div>
          ${mitFuer ? `<div class="ziel-label">Für</div><div class="essen-fuer" id="meal-fuer-${key}">${fuerAuswahl(null)}</div>` : ''}
        </div>`;
    }

    function waehleZielTag(knopf) {
      const wahl = knopf.closest('.ziel-wahl');
      knopf.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('an', b === knopf));
      const feld = knopf.parentElement.querySelector('.ziel-datum');
      feld.style.display = 'none';
      knopf.parentElement.querySelector('.ziel-mehr').textContent = '…';
      wahl.dataset.datum = knopf.dataset.datum;
    }

    function zeigeZielDatum(knopf) {
      const feld = knopf.parentElement.querySelector('.ziel-datum');
      feld.style.display = 'block';
      feld.focus();
      if (typeof feld.showPicker === 'function') { try { feld.showPicker(); } catch (e) { /* nicht überall erlaubt */ } }
    }

    function waehleZielDatum(feld) {
      if (!feld.value) return;
      const wahl = feld.closest('.ziel-wahl');
      const mehr = feld.parentElement.querySelector('.ziel-mehr');
      feld.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('an', b === mehr));
      mehr.textContent = kurzDatum(feld.value);
      feld.style.display = 'none';
      wahl.dataset.datum = feld.value;
    }

    function waehleZielMahlzeit(knopf) {
      knopf.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('an', b === knopf));
      knopf.closest('.ziel-wahl').dataset.mahlzeit = knopf.dataset.mahlzeit;
    }

    function gewaehltesZiel(key) {
      const wahl = document.getElementById('ziel-' + key);
      return wahl ? { datum: wahl.dataset.datum, mahlzeit: wahl.dataset.mahlzeit } : null;
    }

    // Nur ein- und ausblenden, nicht neu zeichnen: sonst ginge ein gerade
    // geänderter Text im Formular verloren.
    function toggleRestZiel(id) {
      const block = document.getElementById('rest-ziel-' + id);
      if (!block) return;
      const offen = block.style.display === 'none';
      block.style.display = offen ? 'block' : 'none';
      const knopf = block.parentElement.querySelector('.rest-mehr');
      if (knopf) { knopf.classList.toggle('an', offen); knopf.setAttribute('aria-expanded', String(offen)); }
    }

    async function restMorgenMittag(id) {
      const quelle = mealPlan.find(e => e.id === id);
      if (!quelle) return;
      await restNach(id, tagDanach(quelle.datum), 'mittag');
    }

    async function restNachZiel(id) {
      const ziel = gewaehltesZiel('r-' + id);
      if (ziel) await restNach(id, ziel.datum, ziel.mahlzeit);
    }

    async function restNach(id, datum, mahlzeit) {
      const quelle = mealPlan.find(e => e.id === id);
      if (!quelle) return;
      const statusEl = document.getElementById('meal-status-' + id);
      if (datum === quelle.datum && mahlzeit === quelle.mahlzeit) {
        statusEl.textContent = 'Das ist derselbe Platz.';
        return;
      }
      const planId = await planeEin({
        datum, mahlzeit, fuer: quelle.fuer || null, text: quelle.text,
        restVon: quelle.rest_von || quelle.datum, statusEl
      });
      if (!planId) return;

      // Liegt das Ziel in einer anderen Woche, sieht man es nicht -- deshalb
      // eine kurze Bestätigung über der Woche.
      mealHinweis = `„${quelle.text}" steht jetzt auch ${zielName(datum, mahlzeit)}.`;
      schliesseMealFormulare();
      loadMealPlan();
    }

    // --- Froster -------------------------------------------------------------

    async function loadFreezer() {
      const { data, error } = await client.from('freezer_items').select('*').is('aufgebraucht_am', null);
      if (error) {
        console.error("Fehler beim Laden des Frosters:", error);
        return;
      }
      const ids = data.filter(f => f.meal_plan_id).map(f => f.meal_plan_id);
      const plan = {};
      if (ids.length) {
        const { data: termine, error: fehlerTermine } = await client.from('meal_plan')
          .select('id, datum, mahlzeit, fuer').in('id', ids);
        if (fehlerTermine) {
          console.error("Fehler beim Laden der Froster-Termine:", fehlerTermine);
          return;
        }
        termine.forEach(t => { plan[t.id] = t; });
      }
      freezerItems = data;
      frosterPlan = plan;
      renderMealPlan();
    }

    function frosterTermin(f) {
      return f.meal_plan_id ? (frosterPlan[f.meal_plan_id] || null) : null;
    }

    // Was noch im Froster liegt: nicht abgehakt und nicht schon gegessen.
    // Gegessen heisst: der eingeplante Tag ist vorbei. Der heutige zählt noch,
    // er steht ja erst an.
    function frosterInhalt() {
      const heute = datumStr(new Date());
      return freezerItems
        .filter(f => { const t = frosterTermin(f); return !t || t.datum >= heute; })
        .sort((a, b) => (a.eingefroren_am < b.eingefroren_am ? -1 : a.eingefroren_am > b.eingefroren_am ? 1
          : String(a.created_at || '').localeCompare(String(b.created_at || ''))));
    }

    function istAusFroster(mealId) {
      return freezerItems.some(f => f.meal_plan_id === mealId);
    }

    // Für die Startseite: was morgen aus dem Froster gegessen wird.
    function frosterFuerMorgen() {
      const morgen = tagDanach(datumStr(new Date()));
      return frosterInhalt()
        .map(f => ({ f, t: frosterTermin(f) }))
        .filter(x => x.t && x.t.datum === morgen);
    }

    // Jede Portion ist ein eigener Eintrag (so bleibt "ein Eintrag gehört zu
    // höchstens einem Termin"). In der Liste werden nicht eingeplante
    // Portionen desselben Gerichts vom selben Tag zu einer Zeile gebündelt;
    // Einplanen und Abhaken wirken dort auf eine Portion, die älteste.
    function frosterZeilen(inhalt) {
      const zeilen = [];
      const buendel = new Map();
      inhalt.forEach(f => {
        if (frosterTermin(f)) { zeilen.push({ f, anzahl: 1 }); return; }
        const schluessel = normKurz(f.name) + '|' + f.eingefroren_am;
        const vorhanden = buendel.get(schluessel);
        if (vorhanden) { vorhanden.anzahl++; return; }
        const zeile = { f, anzahl: 1 };
        buendel.set(schluessel, zeile);
        zeilen.push(zeile);
      });
      return zeilen;
    }

    // Die Zeile steht immer da, auch bei leerem Froster -- sonst käme man
    // nicht an "+ Etwas einfrieren".
    function renderFroster() {
      const inhalt = frosterInhalt();
      let innen = '';
      if (frosterOffen) {
        innen = frosterZeilen(inhalt).map(z => renderFrosterZeile(z.f, z.anzahl)).join('')
          + (inhalt.length ? '' : '<p class="store-address froster-leer">Noch nichts eingefroren.</p>')
          + renderFrosterNeu();
      }
      return `
        <li class="froster-box">
          <button type="button" class="froster-kopf" onclick="toggleFroster()" aria-expanded="${frosterOffen}">
            <span>❄ Im Froster (${inhalt.length})</span><span aria-hidden="true">${frosterOffen ? '▴' : '▾'}</span>
          </button>
          ${innen}
        </li>`;
    }

    function renderFrosterNeu() {
      if (!frosterNeuOffen) {
        return `<div class="essen-knoepfe froster-neu-knopf">
          <button type="button" class="froster-knopf" onclick="startFrosterNeu()">+ Etwas einfrieren</button></div>`;
      }
      const heute = datumStr(new Date());
      return `
        <div class="essen-formular froster-neu">
          <div class="ziel-label">Neu im Froster</div>
          <input type="text" id="froster-neu-name" placeholder="z. B. Gemüsebrühe" autocomplete="off"
                 onkeydown="if (event.key === 'Enter') frosterHinzufuegen()">
          <label class="ziel-label" for="froster-neu-datum">Eingefroren am</label>
          <input type="date" id="froster-neu-datum" class="froster-datum" value="${heute}" max="${heute}">
          ${portionenWahl('neu')}
          <div class="essen-knoepfe">
            <button type="button" onclick="frosterHinzufuegen()">Speichern</button>
            <button type="button" class="neben-knopf" onclick="cancelEditMeal()">Abbrechen</button>
          </div>
          <p id="froster-neu-status" class="store-address"></p>
        </div>`;
    }

    function startFrosterNeu() {
      schliesseMealFormulare();
      frosterNeuOffen = true;
      renderMealPlan();
      const feld = document.getElementById('froster-neu-name');
      if (feld) feld.focus();
    }

    // "Portionen − 1 +". Die Zahl steht in data-anzahl; ein Knopf mit
    // data-portionen-knopf gleichen Schlüssels zeigt sie mit an.
    function portionenWahl(key) {
      return `
        <div class="port-zeile">
          <div class="ziel-label">Portionen</div>
          <div class="stepper" id="portionen-${key}" data-anzahl="1">
            <button type="button" onclick="aenderePortionen('${key}', -1)" aria-label="Eine Portion weniger">−</button>
            <span aria-live="polite">1</span>
            <button type="button" onclick="aenderePortionen('${key}', 1)" aria-label="Eine Portion mehr">+</button>
          </div>
        </div>`;
    }

    function aenderePortionen(key, delta) {
      const el = document.getElementById('portionen-' + key);
      if (!el) return;
      const n = Math.min(PORTIONEN_MAX, Math.max(1, Number(el.dataset.anzahl) + delta));
      el.dataset.anzahl = n;
      el.querySelector('span').textContent = n;
      const knopf = document.querySelector(`[data-portionen-knopf="${key}"]`);
      if (knopf) knopf.textContent = n === 1 ? '❄ In den Froster' : `❄ ${n} Portionen in den Froster`;
    }

    function gewaehltePortionen(key) {
      const el = document.getElementById('portionen-' + key);
      return el ? Math.min(PORTIONEN_MAX, Math.max(1, Number(el.dataset.anzahl) || 1)) : 1;
    }

    // Legt je Portion einen Eintrag an. Gibt den Fehler zurück oder null.
    async function einfrieren(name, datum, anzahl) {
      const { data: { user } } = await client.auth.getUser();
      const zeilen = Array.from({ length: anzahl }, () => ({
        household_id: currentHouseholdId,
        name: name,
        eingefroren_am: datum,
        created_by: user.id
      }));
      const { error } = await client.from('freezer_items').insert(zeilen);
      if (error) console.error("Fehler beim Einfrieren:", error);
      return error || null;
    }

    function portionenText(anzahl) {
      return anzahl === 1 ? '' : ` (${anzahl} Portionen)`;
    }

    async function frosterHinzufuegen() {
      const name = (document.getElementById('froster-neu-name').value || '').trim();
      const datum = document.getElementById('froster-neu-datum').value || datumStr(new Date());
      const statusEl = document.getElementById('froster-neu-status');
      if (!name) { statusEl.textContent = 'Bitte einen Namen eingeben.'; return; }
      if (datum > datumStr(new Date())) { statusEl.textContent = 'Das Datum liegt in der Zukunft.'; return; }
      const anzahl = gewaehltePortionen('neu');
      const error = await einfrieren(name, datum, anzahl);
      if (error) { statusEl.textContent = "Fehler: " + error.message; return; }
      mealHinweis = `„${name}"${portionenText(anzahl)} liegt jetzt im Froster.`;
      schliesseMealFormulare();
      loadFreezer();
    }

    function renderFrosterZeile(f, anzahl = 1) {
      const t = frosterTermin(f);
      let info;
      if (t) {
        const abstand = tageBis(t.datum);
        const zusatz = abstand === 1 ? ' · heute rausnehmen' : (abstand === 0 ? ' · heute' : '');
        info = `<small class="froster-geplant">→ ${escapeHtml(zielName(t.datum, t.mahlzeit))}${zusatz}</small>`;
      } else {
        const alt = -tageBis(f.eingefroren_am) >= FROSTER_ALT_TAGE;
        const portionen = anzahl > 1 ? `${anzahl} Portionen · ` : '';
        info = `<small class="${alt ? 'froster-alt' : ''}">${portionen}seit ${kurzDatum(f.eingefroren_am)}</small>`;
      }
      const einplanen = !t
        ? `<button type="button" class="froster-einplanen${einplanenFrosterId === f.id ? ' an' : ''}" onclick="startFrosterEinplanen('${f.id}')">Einplanen</button>` : '';
      const offen = einplanenFrosterId === f.id ? `
        <div class="froster-ziel">
          ${zielAuswahl('f-' + f.id, datumStr(new Date()), true)}
          <div class="essen-knoepfe">
            <button type="button" onclick="frosterEinplanen('${f.id}')">Einplanen</button>
            <button type="button" class="neben-knopf" onclick="cancelEditMeal()">Abbrechen</button>
          </div>
          <p id="froster-status-${f.id}" class="store-address"></p>
        </div>` : '';
      return `
        <div class="froster-zeile" data-froster-id="${f.id}" data-portionen="${anzahl}">
          <div class="froster-name">${escapeHtml(f.name)}</div>
          <div class="froster-unten">
            ${info}
            ${einplanen}
            <button type="button" class="froster-weg" onclick="frosterAufgebraucht('${f.id}')" aria-label="${escapeHtml(f.name)} ist aufgebraucht" title="aufgebraucht">✓</button>
          </div>
          ${offen}
        </div>`;
    }

    function toggleFroster() {
      frosterOffen = !frosterOffen;
      if (!frosterOffen) einplanenFrosterId = null;
      renderMealPlan();
    }

    function startFrosterEinplanen(id) {
      const warOffen = einplanenFrosterId === id;
      schliesseMealFormulare();
      einplanenFrosterId = warOffen ? null : id;
      renderMealPlan();
    }

    async function frosterEinplanen(id) {
      const f = freezerItems.find(x => x.id === id);
      const ziel = gewaehltesZiel('f-' + id);
      if (!f || !ziel) return;
      const statusEl = document.getElementById('froster-status-' + id);
      const planId = await planeEin({
        datum: ziel.datum, mahlzeit: ziel.mahlzeit, fuer: gewaehlteFuer('f-' + id),
        text: f.name, restVon: null, statusEl
      });
      if (!planId) return;
      const { error } = await client.from('freezer_items').update({ meal_plan_id: planId }).eq('id', id);
      if (error) {
        console.error("Fehler beim Verknüpfen mit dem Froster:", error);
        statusEl.textContent = "Im Plan eingetragen, aber nicht mit dem Froster verknüpft: " + error.message;
        loadMealPlan();
        return;
      }
      mealHinweis = `„${f.name}" steht jetzt ${zielName(ziel.datum, ziel.mahlzeit)} im Plan.`;
      schliesseMealFormulare();
      loadMealPlan();
    }

    async function inDenFroster(id) {
      const quelle = mealPlan.find(e => e.id === id);
      if (!quelle) return;
      const statusEl = document.getElementById('meal-status-' + id);
      const anzahl = gewaehltePortionen('r-' + id);
      const error = await einfrieren(quelle.text, datumStr(new Date()), anzahl);
      if (error) {
        statusEl.textContent = "Fehler: " + error.message;
        return;
      }
      mealHinweis = `„${quelle.text}"${portionenText(anzahl)} liegt jetzt im Froster.`;
      schliesseMealFormulare();
      loadMealPlan();
    }

    // Für Einträge, die aus dem Froster eingeplant wurden: nicht neu
    // einfrieren (das ergäbe eine Portion zu viel), sondern die Portion
    // zurücklegen und den Termin entfernen. Die Verknüpfung wird ausdrücklich
    // gelöst, obwohl der Fremdschlüssel beim Löschen dasselbe täte -- so hängt
    // das Ergebnis nicht an der Reihenfolge der Realtime-Ereignisse.
    async function zurueckInDenFroster(id) {
      const quelle = mealPlan.find(e => e.id === id);
      const f = freezerItems.find(x => x.meal_plan_id === id);
      if (!quelle || !f) return;
      const statusEl = document.getElementById('meal-status-' + id);
      const { error: fehlerLoesen } = await client.from('freezer_items')
        .update({ meal_plan_id: null }).eq('id', f.id);
      if (fehlerLoesen) {
        console.error("Fehler beim Zurücklegen:", fehlerLoesen);
        statusEl.textContent = "Fehler: " + fehlerLoesen.message;
        return;
      }
      const { error } = await client.from('meal_plan').delete().eq('id', id);
      if (error) {
        console.error("Fehler beim Entfernen des Termins:", error);
        statusEl.textContent = "Liegt wieder im Froster, der Termin konnte aber nicht entfernt werden: " + error.message;
        loadMealPlan();
        return;
      }
      mealHinweis = `„${quelle.text}" liegt wieder im Froster.`;
      schliesseMealFormulare();
      loadMealPlan();
    }

    async function frosterAufgebraucht(id) {
      const f = freezerItems.find(x => x.id === id);
      if (!f) return;
      const { error } = await client.from('freezer_items')
        .update({ aufgebraucht_am: datumStr(new Date()) }).eq('id', id);
      if (error) {
        console.error("Fehler beim Abhaken:", error);
        mealHinweis = "Fehler: " + error.message;
        renderMealPlan();
        return;
      }
      if (einplanenFrosterId === id) einplanenFrosterId = null;
      mealHinweis = `„${f.name}" ist aus dem Froster raus.`;
      loadFreezer();
    }
