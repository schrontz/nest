// Einrichtung: der Weg vom neuen Konto bis in die App.
//
// Ganz neu:    Name -> Haushalt anlegen -> andere einladen
// Eingeladen:  Link ...?beitreten=CODE -> beitreten -> Name
// Am Ende auf dem Handy: Nest auf den Startbildschirm legen, wenn es im
// Browser läuft (auf dem iPhone gibt es sonst keine Push-Nachrichten).
//
// Der Code aus dem Link wird sofort gemerkt und aus der Adresszeile entfernt,
// damit er Registrieren und E-Mail-Bestätigung übersteht (wie skillet.js).
//
// Während die Einrichtung läuft, kommen weiter Auth-Events. Sie dürfen weder
// von vorn beginnen noch die App dazwischenschieben: oeffneHaushalt() fragt
// deshalb einrichtungLaeuft().

    const EINLADUNG_SPEICHER = 'nest_einladung';
    const EINLADUNG_GUELTIG_TAGE = 7;

    let einrichtung = null;      // { schritt, beschaeftigt, profil, eingeladen, code }
    let installFrage = null;     // Chrome auf Android: Angebot zum Installieren

    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installFrage = e; });

    (function merkeEinladung() {
      const params = new URLSearchParams(window.location.search);
      const code = (params.get('beitreten') || '').trim();
      if (!params.has('beitreten')) return;
      if (/^[A-Za-z0-9]{4,12}$/.test(code)) {
        try { localStorage.setItem(EINLADUNG_SPEICHER, JSON.stringify({ code: code.toUpperCase(), zeit: Date.now() })); }
        catch (e) { /* Ohne Speicher bleibt der Weg über das Eintippen */ }
      }
      history.replaceState(history.state, '', window.location.pathname);
    })();

    function gemerkteEinladung() {
      try {
        const e = JSON.parse(localStorage.getItem(EINLADUNG_SPEICHER));
        return e && Date.now() - e.zeit < EINLADUNG_GUELTIG_TAGE * 86400000 ? e.code : null;
      } catch (e) { return null; }
    }

    function vergissEinladung() {
      try { localStorage.removeItem(EINLADUNG_SPEICHER); } catch (e) {}
    }

    // Auf der Anmeldeseite: sagen, warum man hier ist, und gleich Registrieren anbieten
    function zeigeEinladungBeimLogin() {
      const code = gemerkteEinladung();
      document.getElementById('login-einladung').style.display = code ? 'block' : 'none';
      if (code && authMode === 'login') toggleAuthMode();
    }

    function einrichtungLaeuft() { return !!einrichtung; }

    // --- Ablauf ----------------------------------------------------------------

    // Aufgerufen von showOnboarding(), auch mehrmals hintereinander
    async function starteEinrichtung() {
      if (einrichtung) return;
      const diese = beginneEinrichtung();
      zeigeSchritt('laden');
      try {
        const { data } = await client.from('profiles').select('display_name, avatar_path').eq('id', currentSession.user.id).maybeSingle();
        diese.profil = data || null;
      } catch (e) { console.warn("Nest: Profil nicht geladen:", e); }
      if (einrichtung !== diese) return;   // inzwischen abgemeldet
      nameVorbelegen();

      const code = gemerkteEinladung();
      if (code) {
        document.getElementById('join-code-input').value = code;
        zeigeSchritt('code');
        await joinHousehold();
        return;
      }
      zeigeSchritt(diese.profil && diese.profil.display_name ? 'haushalt' : 'name');
    }

    function beginneEinrichtung() {
      einrichtung = { schritt: null, beschaeftigt: false, profil: null, eingeladen: false, code: null };
      document.body.classList.add('einrichtung-offen');
      document.getElementById('einrichtung-konto').textContent = currentSession.user.email;
      const bild = document.getElementById('einrichtung-bild');
      const grafik = document.querySelector('.kachel svg');
      if (!bild.firstChild && grafik) bild.appendChild(grafik.cloneNode(true));
      ['einrichtung-name', 'new-household-name', 'join-code-input', 'einrichtung-foto'].forEach(id => { document.getElementById(id).value = ''; });
      document.getElementById('einrichtung-foto-bild').style.display = 'none';
      return einrichtung;
    }

    function nameVorbelegen() {
      const feld = document.getElementById('einrichtung-name');
      if (!feld.value && einrichtung.profil && einrichtung.profil.display_name) feld.value = einrichtung.profil.display_name;
    }

    const EINRICHTUNG_SCHRITTE = ['laden', 'name', 'haushalt', 'einladen', 'code', 'handy'];
    const EINRICHTUNG_FORTSCHRITT = { name: 1, haushalt: 2, einladen: 3 };

    function zeigeSchritt(schritt) {
      einrichtung.schritt = schritt;
      EINRICHTUNG_SCHRITTE.forEach(s => {
        document.getElementById('einrichtung-schritt-' + s).style.display = s === schritt ? 'block' : 'none';
      });
      const n = einrichtung.eingeladen ? 0 : EINRICHTUNG_FORTSCHRITT[schritt] || 0;
      const leiste = document.getElementById('einrichtung-fortschritt');
      leiste.style.visibility = n ? 'visible' : 'hidden';
      leiste.setAttribute('aria-label', n ? `Schritt ${n} von 3` : '');
      [...leiste.children].forEach((el, i) => el.classList.toggle('aktiv', i < n));
      // Sobald man in einem Haushalt ist, führt der Weg nur noch nach vorn
      document.getElementById('einrichtung-abmelden').style.display = currentHouseholdId || schritt === 'laden' ? 'none' : 'block';
      window.scrollTo(0, 0);
    }

    // Verhindert Doppel-Tipps: zwei Haushalte für eine Person verträgt die App nicht
    async function einmalig(knopf, aufgabe) {
      if (!einrichtung || einrichtung.beschaeftigt) return;
      const diese = einrichtung;
      diese.beschaeftigt = true;
      if (knopf) knopf.disabled = true;
      try { await aufgabe(diese); }
      finally {
        diese.beschaeftigt = false;
        if (knopf) knopf.disabled = false;
      }
    }

    function speichereEinrichtungName() {
      return einmalig(document.getElementById('einrichtung-name-weiter'), async diese => {
        const statusEl = document.getElementById('einrichtung-name-status');
        const name = document.getElementById('einrichtung-name').value.trim();
        if (!name) { statusEl.textContent = 'Bitte trag deinen Namen ein.'; return; }
        statusEl.textContent = '';

        let avatarPath = (diese.profil && diese.profil.avatar_path) || null;
        const datei = document.getElementById('einrichtung-foto').files[0];
        if (datei) {
          statusEl.textContent = 'Foto wird hochgeladen …';
          try { avatarPath = await ladeBildHoch(datei, profilBildOrdner(currentSession.user.id), AVATAR_MAX_KANTE); }
          catch (err) {
            // Am Foto soll die Einrichtung nicht scheitern
            statusEl.textContent = 'Das Foto hat nicht geklappt: ' + err.message + ' Du kannst es später in den Einstellungen nachholen.';
            document.getElementById('einrichtung-foto').value = '';
            document.getElementById('einrichtung-foto-bild').style.display = 'none';
            return;
          }
        }
        const { error } = await client.from('profiles').upsert({
          id: currentSession.user.id, display_name: name, avatar_path: avatarPath, updated_at: new Date().toISOString()
        });
        if (einrichtung !== diese) return;
        if (error) { statusEl.textContent = 'Fehler: ' + error.message; return; }
        statusEl.textContent = '';
        document.getElementById('einrichtung-foto').value = '';
        diese.profil = { display_name: name, avatar_path: avatarPath };
        if (currentHouseholdId) letzterSchritt();
        else zeigeSchritt('haushalt');
      });
    }

    function zeigeEinrichtungFoto(input) {
      const bild = document.getElementById('einrichtung-foto-bild');
      const datei = input.files && input.files[0];
      if (!datei) { bild.style.display = 'none'; return; }
      zeigeBildVorschau(input, 'einrichtung-foto-bild');
    }

    // Haushalt angelegt: jetzt andere einladen
    function nachHaushaltAngelegt(name, code) {
      einrichtung.code = code;
      einrichtung.haushalt = name;
      document.getElementById('einrichtung-code').textContent = code;
      document.getElementById('einrichtung-einladen-status').textContent = '';
      zeigeSchritt('einladen');
    }

    // Beigetreten: begrüßen, sagen wer schon da ist, Namen erfragen
    async function nachBeitritt() {
      vergissEinladung();
      const diese = einrichtung;
      diese.eingeladen = true;
      zeigeSchritt('laden');
      await versuche('loadHousehold');
      await versuche('loadHouseholdMembers');
      if (einrichtung !== diese) return;
      begruesse();
    }

    function begruesse() {
      const ich = currentSession.user.id;
      const andere = householdMembers.filter(m => m.user_id !== ich).map(m => (m.display_name || '').trim()).filter(Boolean);
      const namen = andere.length > 1 ? andere.slice(0, -1).join(', ') + ' und ' + andere[andere.length - 1] : andere[0];
      document.getElementById('einrichtung-name-titel').textContent = currentHousehold ? `Willkommen in „${currentHousehold.name}“!` : 'Willkommen!';
      document.getElementById('einrichtung-name-text').textContent =
        (namen ? `${namen} ${andere.length > 1 ? 'sind' : 'ist'} schon da. ` : '') + 'Wie heißt du?';
      document.getElementById('einrichtung-name-code').style.display = 'none';
      document.getElementById('einrichtung-name-weiter').textContent = 'Los geht’s';
      nameVorbelegen();
      zeigeSchritt('name');
    }

    // Mitglied ohne Namen, etwa weil die Einrichtung abgebrochen wurde.
    // Sonst stünde die E-Mail-Adresse in der ganzen App.
    function pruefeEigenenNamen() {
      if (einrichtung || !currentSession) return;
      const ich = householdMembers.find(m => m.user_id === currentSession.user.id);
      if (!ich || (ich.display_name || '').trim()) return;
      beginneEinrichtung().eingeladen = true;
      einrichtung.profil = { display_name: null, avatar_path: ich.avatar_path || null };
      showOnboarding();
      begruesse();
    }

    // Einladung angetippt, aber schon in einem Haushalt: nie still wechseln
    async function pruefeOffeneEinladung() {
      const code = gemerkteEinladung();
      if (!code || einrichtung) return;
      vergissEinladung();
      if (!currentHousehold) await versuche('loadHousehold');
      if (!currentHousehold || currentHousehold.join_code === code) return;
      alert(`Du bist schon im Haushalt „${currentHousehold.name}“. Für die Einladung müsstest du ihn erst verlassen (Einstellungen → Haushalt).`);
    }

    // --- Einladen ----------------------------------------------------------------

    function einladungsLink(code) {
      return window.location.origin + window.location.pathname.replace(/index\.html$/, '') + '?beitreten=' + encodeURIComponent(code);
    }

    async function verschickeEinladung(name, code, statusId) {
      const statusEl = document.getElementById(statusId);
      const url = einladungsLink(code);
      if (navigator.share) {
        try {
          await navigator.share({ title: 'Nest', text: `Komm in unseren Haushalt „${name}“ bei Nest:`, url });
          statusEl.textContent = '';
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;   // Menü wieder geschlossen
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        statusEl.textContent = 'Link kopiert. Füg ihn einfach in eine Nachricht ein.';
      } catch (e) {
        statusEl.textContent = 'Schick diesen Link weiter: ' + url;
      }
    }

    // --- Abschluss -----------------------------------------------------------------

    function laeuftAlsApp() {
      return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    }

    function istIPhone() {
      return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }

    function letzterSchritt() {
      if (laeuftAlsApp() || !(istIPhone() || installFrage)) { beendeEinrichtung(); return; }
      document.getElementById('einrichtung-iphone').style.display = installFrage ? 'none' : 'block';
      document.getElementById('einrichtung-android').style.display = installFrage ? 'block' : 'none';
      zeigeSchritt('handy');
    }

    async function installiereNest() {
      const frage = installFrage;
      installFrage = null;   // lässt sich nur einmal stellen
      try { frage.prompt(); await frage.userChoice; } catch (e) { console.warn("Nest: Installieren ging nicht:", e); }
      beendeEinrichtung();
    }

    function einrichtungZuruecksetzen() {
      einrichtung = null;
      document.body.classList.remove('einrichtung-offen');
      document.getElementById('einrichtung-name-titel').textContent = 'Schön, dass du da bist!';
      document.getElementById('einrichtung-name-text').textContent = 'Wie sollen dich die anderen in eurem Haushalt sehen?';
      document.getElementById('einrichtung-name-code').style.display = '';
      document.getElementById('einrichtung-name-weiter').textContent = 'Weiter';
      ['einrichtung-name-status', 'create-household-status', 'join-household-status'].forEach(id => { document.getElementById(id).textContent = ''; });
    }

    function beendeEinrichtung() {
      einrichtungZuruecksetzen();
      showApp(currentSession);
    }
