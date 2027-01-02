// App-Tour: beim ersten Öffnen eines Bereichs eine kleine Karte mit dem Angebot,
// auf "Zeig mal" werden echte Knöpfe hervorgehoben, einer nach dem anderen.
//
// Eine Tour hängt nur über Selektoren an der Oberfläche. Verschiebt sich ein
// Knopf, wandert die Hervorhebung mit. Verschwindet oder ändert sich einer,
// muss der Schritt hier angepasst werden -- tour_test.js schlägt dann an.
//
// Schritte:
//   ziel   Selektor oder Liste davon (der erste sichtbare gilt), null = nur Text
//   nur    true: ohne sichtbares Ziel entfällt der Schritt (z.B. leere Liste)
//   wenn   Funktion: Schritt nur, wenn sie true liefert
//
// Was schon gezeigt wurde, merkt sich das Gerät je Konto (localStorage). Die
// laufende Tour hat einen Verlaufs-Eintrag { tour: true }, die Zurück-Taste
// beendet also nur sie.

    const TOUREN = {
      start: {
        titel: 'Das sind eure fünf Bereiche',
        text: 'Jede Kachel zeigt, was gerade ansteht. Öffnest du einen Bereich, zeige ich dir auf Wunsch kurz, was er kann.'
      },
      liste: {
        name: '🛒 Einkaufen',
        titel: 'Kurze Tour durchs Einkaufen?',
        text: 'Ein paar Kniffe, dauert keine halbe Minute.',
        schritte: [
          { ziel: '#toggle-add-link', titel: 'Artikel eintragen',
            text: 'Schon beim Tippen schlägt Nest vor, was ihr mal hattet, samt Laden und Menge vom letzten Einkauf.' },
          { ziel: '#settings-btn', wenn: () => !allStores.length, titel: 'Erst mal Läden anlegen',
            text: 'Hinter dem Zahnrad legt ihr eure Läden und Abteilungen an. Dann sortiert sich die Liste nach eurem Weg durch den Laden.' },
          { ziel: '#item-list-offen li:has(.item-name.clickable)', nur: true, titel: 'Abhaken und ändern',
            text: 'Häkchen setzen, sobald es im Wagen liegt. Ein Tipp auf den Namen öffnet Menge, Laden und Abteilung.' },
          { ziel: '#laden-modus .laden-knopf', nur: true, titel: 'Im Laden? Sag Bescheid',
            text: 'Wähl hier, wo du gerade bist. Dann steht dieser Laden oben, und darunter, was du von woanders gleich mitnehmen könntest.' },
          { ziel: '.umzug-knopf', nur: true, titel: 'Doch ein anderer Laden?',
            text: '„⇄ alle“ schiebt alles von hier auf einmal in einen anderen Laden. Rückgängig geht auch.' }
        ]
      },
      essen: {
        name: '🍲 Essensplan',
        titel: 'Kurze Tour durch den Essensplan?',
        text: 'Planen, Reste, Froster. Dauert keine halbe Minute.',
        schritte: [
          { ziel: ['.essen-heute .essen-platz[data-mahlzeit="abend"]', '.essen-tag .essen-platz[data-mahlzeit="abend"]'], titel: 'Was gibt es heute?',
            text: 'Tippe auf den Strich oder das „+“ und schreib es rein. Nest schlägt vor, was ihr schon mal hattet.' },
          { ziel: '.essen-tag .essen-eintrag', nur: true, titel: 'Ein Tipp aufs Gericht',
            text: 'Hier setzt du Zutaten auf die Einkaufsliste, planst es nur für eine Person oder schiebst den Rest auf morgen.' },
          { ziel: '.essen-tag .essen-rezept', nur: true, titel: 'Mit Rezept',
            text: 'Zutaten und Schritte, umgerechnet auf eure Portionen. Von dort geht alles auf die Einkaufsliste.' },
          { ziel: '.froster-kopf', titel: 'Was liegt im Froster?',
            text: 'Eingefrorenes sammelt ihr hier und plant es für einen Tag ein. Am Tag davor erinnert euch die Startseite ans Rausnehmen.' },
          { ziel: '.woche-kopf', wenn: () => !mealPlan.length, titel: 'Woche wechseln',
            text: 'Mit den Pfeilen blätterst du zur nächsten Woche oder schaust nach, was es neulich gab.' }
        ]
      },
      ausfluege: {
        name: '🌳 Unterwegs',
        titel: 'Kurze Tour durch Unterwegs?',
        text: 'Ausflüge und Restaurants sammeln. Dauert keine halbe Minute.',
        schritte: [
          { ziel: '#tab-ausfluege .add-toggle-card', titel: 'Ideen sammeln',
            text: 'Ausflug oder Restaurant, was euch einfällt. Orte aus Google Maps fügst du einfach ein. Flohmärkte und Ausstellungen bekommen ein Datum, dann erinnert euch Nest rechtzeitig.' },
          { ziel: '#ausfluege-liste .ausflug-pillen', nur: true, titel: 'Das Passende finden',
            text: 'Zeig nur Ausflüge oder nur Restaurants. Dann erscheinen darunter auch eure Tags, zum Beispiel „Kultur“.' },
          { ziel: '#ausfluege-liste .ausflug .ausflug-aktionen', nur: true, titel: 'Aus der Idee wird ein Plan',
            text: '„Planen“ legt einen Tag fest. Ein Restaurant steht dann abends auch im Essensplan.' },
          { ziel: null, titel: 'Jede Woche ein Vorschlag',
            text: 'Ab Montag schlägt euch Nest auf der Startseite etwas vor, bis ihr etwas geplant habt. Je mehr Ideen drinstehen, desto besser.' }
        ]
      }
    };

    let tour = null;           // { id, schritte, nr, takt } der laufenden Tour
    let tourAngebot = null;    // Bereich, dessen Angebot gerade unten steht

    // --- Merken ----------------------------------------------------------------

    const tourSpeicher = () => 'nest_touren_' + (currentSession ? currentSession.user.id : '');

    function gezeigteTouren() {
      try { return JSON.parse(localStorage.getItem(tourSpeicher())) || {}; } catch (e) { return {}; }
    }

    function merkeTour(id) {
      try { localStorage.setItem(tourSpeicher(), JSON.stringify({ ...gezeigteTouren(), [id]: true })); }
      catch (e) { /* Dann kommt das Angebot beim nächsten Mal wieder */ }
      renderTouren();
    }

    // --- Angebot -----------------------------------------------------------------

    // Aufgerufen von zeigeAnsicht() bei jedem Wechsel
    function bieteTourAn(ansicht) {
      const id = Object.hasOwn(TOUREN, ansicht) && currentSession && !tour && !gezeigteTouren()[ansicht] ? ansicht : null;
      tourAngebot = id;
      const el = document.getElementById('tour-angebot');
      el.style.display = id ? 'block' : 'none';
      document.body.classList.toggle('tour-angebot-offen', !!id);
      if (!id) return;
      const t = TOUREN[id];
      el.innerHTML = `
        <b>${escapeHtml(t.titel)}</b>
        <span>${escapeHtml(t.text)}</span>
        <div class="tour-knoepfe">
          ${t.schritte
            ? `<button type="button" class="ausflug-pille" onclick="lehneTourAb()">Kenne ich schon</button>
               <button type="button" class="ausflug-pille aktiv" onclick="starteTour('${id}')">Zeig mal</button>`
            : '<button type="button" class="ausflug-pille aktiv" onclick="lehneTourAb()">Alles klar</button>'}
        </div>`;
    }

    function lehneTourAb() {
      if (tourAngebot) merkeTour(tourAngebot);
      bieteTourAn(null);
    }

    // --- Ablauf --------------------------------------------------------------------

    function tourZiel(schritt) {
      for (const sel of [].concat(schritt.ziel || [])) {
        const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null);
        if (el) return el;
      }
      return null;
    }

    function tourLaeuft() { return !!tour; }

    function starteTour(id) {
      if (tour) return;
      const schritte = TOUREN[id].schritte.filter(s => (!s.wenn || s.wenn()) && (!s.nur || tourZiel(s)));
      merkeTour(id);
      tour = { id, schritte, nr: 0, takt: null };
      bieteTourAn(null);
      history.pushState({ nest: aktuelleAnsicht, tour: true }, '');
      document.body.classList.add('tour-laeuft');
      document.getElementById('tour').style.display = 'block';
      // Zeichnet sich der Bereich darunter neu (anderes Handy), folgt das Licht
      tour.takt = setInterval(richteTourAus, 250);
      zeigeTourSchritt();
    }

    function zeigeTourSchritt() {
      const s = tour.schritte[tour.nr];
      const letzter = tour.nr === tour.schritte.length - 1;
      document.getElementById('tour-titel').textContent = s.titel;
      document.getElementById('tour-text').textContent = s.text;
      document.getElementById('tour-stand').textContent = `${tour.nr + 1} von ${tour.schritte.length}`;
      document.getElementById('tour-beenden').style.display = letzter ? 'none' : '';
      const weiter = document.getElementById('tour-weiter');
      weiter.textContent = letzter ? 'Fertig' : 'Weiter';
      const ziel = tourZiel(s);
      // Oben Platz lassen, unten steht meist die Karte
      if (ziel) window.scrollTo(0, Math.max(0, ziel.getBoundingClientRect().top + window.scrollY - 90));
      richteTourAus();
      weiter.focus({ preventScroll: true });
    }

    function richteTourAus() {
      if (!tour) return;
      const ziel = tourZiel(tour.schritte[tour.nr]);
      const licht = document.getElementById('tour-licht');
      const karteEl = document.getElementById('tour-karte');
      const rand = 5;
      const r = ziel ? ziel.getBoundingClientRect() : null;
      // Ohne Ziel ein Licht der Größe null: alles gleichmäßig dunkel
      licht.classList.toggle('ohne-ziel', !r);
      licht.style.left = (r ? r.left - rand : 0) + 'px';
      licht.style.top = (r ? r.top - rand : 0) + 'px';
      licht.style.width = (r ? r.width + 2 * rand : 0) + 'px';
      licht.style.height = (r ? r.height + 2 * rand : 0) + 'px';
      const platz = karteEl.offsetHeight + 28;
      karteEl.classList.toggle('oben', !!r && window.innerHeight - r.bottom < platz && r.top >= platz);
    }

    function tourWeiter() {
      if (!tour) return;
      if (tour.nr >= tour.schritte.length - 1) { beendeTour(); return; }
      tour.nr++;
      zeigeTourSchritt();
    }

    function beendeTour() {
      if (history.state && history.state.tour) history.back();   // zeigeAnsicht() räumt auf
      else tourAusblenden();
    }

    function tourAusblenden() {
      if (tour) clearInterval(tour.takt);
      tour = null;
      document.getElementById('tour').style.display = 'none';
      document.body.classList.remove('tour-laeuft');
    }

    window.addEventListener('resize', richteTourAus);
    window.addEventListener('scroll', richteTourAus, { passive: true });
    document.addEventListener('keydown', e => { if (tour && e.key === 'Escape') beendeTour(); });

    // --- Einstellungen ----------------------------------------------------------------

    function renderTouren() {
      const gezeigt = gezeigteTouren();
      document.getElementById('touren-liste').innerHTML = Object.entries(TOUREN).filter(([, t]) => t.schritte).map(([id, t]) => `
        <div class="touren-zeile"><span>${escapeHtml(t.name)}</span>
          <button type="button" class="ausflug-pille${gezeigt[id] ? '' : ' aktiv'}" onclick="starteTourAusEinstellungen('${id}')">${gezeigt[id] ? 'Nochmal' : 'Starten'}</button></div>`).join('');
      document.getElementById('touren-status').textContent = '';
    }

    function starteTourAusEinstellungen(id) {
      history.replaceState({ nest: id }, '');
      zeigeAnsicht(id);
      starteTour(id);
    }

    function setzeTourenZurueck() {
      try { localStorage.removeItem(tourSpeicher()); } catch (e) {}
      renderTouren();
      document.getElementById('touren-status').textContent = 'Erledigt. Nest bietet dir die Touren beim nächsten Öffnen wieder an.';
    }
