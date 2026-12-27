// Orte aus Google Maps in "Unterwegs" übernehmen.
//
// Zwei Wege, ein Ziel: Auf Android steht Nest im Teilen-Menü (share_target in
// manifest.json) und wird mit ?geteilt_… geöffnet. Das iPhone kann das bei
// Web-Apps nicht, dort holt "Aus Google Maps einfügen" den kopierten Link.
//
// Name und Adresse liest die Server-Funktion maps-link aus dem Link. Klappt
// das nicht, bleibt die Karte trotzdem offen und man tippt den Rest selbst.
// Geteiltes ohne Maps-Link (z.B. eine Veranstaltung) wird eine Idee mit dem
// Link in der Notiz.
//
// Wie bei Skillet wird der Link sofort beim Laden gemerkt und aus der
// Adresszeile entfernt, damit er eine Anmeldung übersteht (skillet.js).

    const TEILEN_SPEICHER = 'nest_geteilt';
    const TEILEN_GUELTIG_STUNDEN = 12;
    const TEILEN_MAX = 1000;             // Zeichen je Feld, der Link ist von außen baubar

    const MAPS_LINK = /https:\/\/(?:maps\.app\.goo\.gl\/[\w-]+|goo\.gl\/maps\/[\w-]+|(?:www\.|maps\.)?google\.(?:com|de|at|ch)\/maps[^\s<>"]*)/i;
    const WEB_LINK = /https?:\/\/[^\s<>"]+/i;
    const KLINGT_NACH_ESSEN = /restaurant|ristorante|pizz|trattoria|osteria|taverna|gasthaus|gasthof|wirtshaus|brauhaus|bistro|\bbar\b|caf[eé]|imbiss|sushi|ramen|burger|kebab|döner|grill|steak|hotpot|küche|kitchen|diner\b|eisdiele/i;

    (function merkeGeteiltes() {
      const params = new URLSearchParams(window.location.search);
      const [titel, text, url] = ['titel', 'text', 'url'].map(k => (params.get('geteilt_' + k) || '').slice(0, TEILEN_MAX).trim());
      if (!titel && !text && !url) return;
      try { localStorage.setItem(TEILEN_SPEICHER, JSON.stringify({ titel, text, url, zeit: Date.now() })); }
      catch (e) { /* Ohne Speicher keine Übernahme, die App läuft normal weiter */ }
      history.replaceState(history.state, '', window.location.pathname);
    })();

    // Wird am Ende von showApp() aufgerufen
    function uebernimmGeteiltes() {
      let daten = null;
      try { daten = JSON.parse(localStorage.getItem(TEILEN_SPEICHER)); } catch (e) {}
      try { localStorage.removeItem(TEILEN_SPEICHER); } catch (e) {}
      if (!daten || Date.now() - daten.zeit > TEILEN_GUELTIG_STUNDEN * 3600 * 1000) return;
      showTab('ausfluege');
      oeffneAusflugIdee(null, true);
      return fuelleAusText([daten.url, daten.text, daten.titel].filter(Boolean).join('\n'), daten.titel);
    }

    function mapsStatus(text) {
      const el = document.getElementById('ausflug-maps-status');
      if (el) el.textContent = text;
    }

    // Trägt Geteiltes oder Eingefügtes in die offene Ideen-Karte ein.
    // Gibt false zurück, wenn gar kein Link darin steckt.
    async function fuelleAusText(text, titel) {
      const maps = text.match(MAPS_LINK);
      const link = maps || text.match(WEB_LINK);
      const ohneLinks = text.replace(new RegExp(WEB_LINK.source, 'gi'), '\n').split('\n').map(z => z.trim()).filter(Boolean);
      const vorlaeufig = (titel && !WEB_LINK.test(titel) ? titel : ohneLinks[0]) || '';
      const nameFeld = document.getElementById('ausflug-name');
      if (!nameFeld.value.trim()) nameFeld.value = vorlaeufig.slice(0, 120);

      if (!maps) {
        if (!link) return false;
        const notiz = document.getElementById('ausflug-notiz');
        notiz.value = [notiz.value.trim(), link[0]].filter(Boolean).join('\n');
        return true;
      }

      const karteJetzt = ausflugKarte;
      karteJetzt.mapsUrl = maps[0];
      mapsStatus('Lese den Ort aus Google Maps …');
      let ort = null;
      try {
        const { data, error } = await client.functions.invoke('maps-link', { body: { url: maps[0] } });
        if (error) console.warn("Nest: Maps-Link nicht gelesen:", error);
        else ort = data;
      } catch (e) { console.warn("Nest: Maps-Link nicht gelesen:", e); }
      if (ausflugKarte !== karteJetzt) return true;   // inzwischen geschlossen
      if (!ort || !(ort.name || ort.adresse)) {
        mapsStatus('📍 Link gemerkt. Name und Adresse bitte selbst eintragen.');
        return true;
      }
      // Wer währenddessen getippt hat, behält seinen Namen
      if (ort.name && (!nameFeld.value.trim() || nameFeld.value === vorlaeufig.slice(0, 120))) nameFeld.value = ort.name;
      if (ort.adresse) document.getElementById('ausflug-adresse').value = ort.adresse;
      if (!karteJetzt.id && !karteJetzt.artGewaehlt && KLINGT_NACH_ESSEN.test(ort.name || '')) waehleAusflugArt('restaurant');
      mapsStatus('📍 Aus Google Maps übernommen, bitte kurz prüfen.');
      return true;
    }

    // Der Browser fragt beim Lesen der Zwischenablage nach. Lehnt man ab oder
    // kann er es nicht, erscheint ein Feld zum Einfügen von Hand.
    async function ausMapsEinfuegen() {
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch (e) { text = ''; }
      if (!ausflugKarte) return;
      if (MAPS_LINK.test(text)) { fuelleAusText(text.slice(0, TEILEN_MAX)); return; }
      const feld = document.getElementById('ausflug-maps-feld');
      feld.style.display = 'block';
      feld.value = '';
      feld.focus();
      mapsStatus('In Google Maps auf „Teilen“ und „Kopieren“ tippen, dann den Link hier einfügen.');
    }

    function mapsFeldGeaendert(feld) {
      if (!MAPS_LINK.test(feld.value)) return;
      const text = feld.value.slice(0, TEILEN_MAX);
      feld.value = '';
      feld.style.display = 'none';
      fuelleAusText(text);
    }
