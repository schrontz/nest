# Nest: Übergabe

Stand: 27.12.2026. Nur was eine neue Session braucht. Was als Nächstes dran ist, steht im Backlog, nicht hier.

- **Repo:** `schrontz/nest`, Branch `main`, live unter https://schrontz.github.io/nest/ (GitHub Pages, ca. 1 Minute nach dem Push)
- **Supabase:** Projekt `qanbxxbbngctucjbzfeb` („Nest“, eu-west-1, kostenloser Tarif)
- **Backlog:** https://claude.ai/artifact/NkFXgW9vTvPbyD7qvVDH4G. Die Seite ist 47 kB groß: nicht ganz lesen, sondern per `Artifact read` holen und per Skript nur die Titel aus `INITIAL_ITEMS` ziehen. Der Stand steckt in `INITIAL_ITEMS` selbst (`done`, `group`), aktualisieren = Datei ändern und mit `url` neu veröffentlichen.

## Zugriff

Jan fügt zu Beginn einen fine-grained Token ein (nur dieses Repo, nur Contents, 7 Tage). Hinterlegen ohne ihn auszugeben:

```bash
umask 077; printf 'https://x-access-token:%s@github.com\n' 'TOKEN' > ~/.git-credentials
git config --global credential.helper store
GIT_TERMINAL_PROMPT=0 git push --dry-run origin HEAD:refs/heads/zugriffstest
```

Ohne Token: Dateien mit Zielpfad ausliefern, Jan lädt über die Weboberfläche hoch. Am Ende der Session an das Widerrufen erinnern.

## Arbeitsweise

1. Idee klären, **Mockup zeigen** (Screenshot per Playwright auf 320 px, lange Wörter wie „Paradiesvogelblume“ einplanen), erst nach Jans Okay bauen.
2. **Migration abwärtskompatibel**: neue Spalten nullable oder mit Default, neue Tabellen sind unkritisch, alte Constraints erst später entfernen. `supabase/schema.sql` mitpflegen, lokal gegen PostgreSQL 16 prüfen, live per Fingerprint vergleichen (vor und nach der Migration).
3. **`bash claude/version.sh`** nach jeder Änderung an `js/` oder `style.css`: setzt `?v=…` in `index.html`. Ohne das mischt der Browser bis zu zehn Minuten alte und neue Dateien. Prüfen: `node --check`, alle Suiten aus `claude/tests/` (siehe README dort), neue Funktionen bekommen eine eigene Suite.
4. Lokal committen, Dateien und Commit nennen, **erst nach Jans Okay auf `main` pushen**. Reihenfolge: Migration live, dann Client.
5. Nach dem Push: `git fetch origin main && git diff --stat HEAD origin/main` muss leer sein.
6. Ehrlich sagen, was nur im Browser und nicht auf dem Handy geprüft ist.
7. Session-Ende: Backlog aktualisieren, diese Datei fortschreiben, Jan Feedback geben (auch zum Prompting).

## Zusammenarbeit mit Jan

- Deutsch, kurz, direkt, ehrlich. Optionen mit klarer Empfehlung, er entscheidet gern selbst.
- Er lernt mit: Git- und Technikbegriffe kurz erklären, wenn sie auftauchen (z. B. Commit, Branch vs. Ordner).
- Er ist manchmal zu optimistisch und testet wenig. „Funktioniert!“ selbst absichern.
- In Umsetzungs-Sessions neue Ideen nur ins Backlog, nicht einschieben. Freundlich hinweisen, wenn er abschweift.
- Seine Freundin nutzt nur Nest, nicht Skillet. Was beide nutzen, gehört nach Nest.

## Technik: das Wichtigste

- Kein Build-Schritt. `index.html`, `style.css`, `sw.js` (nur Push). Klassische Skripte in `js/`, Reihenfolge: basis, bilder, auth, einrichtung, haushalt, liste, artikel, aufgaben, pflanzen, essen, rezepte, ausfluege, maps, start, push, skillet, tour, app. Top-Level-`let`/`const` sind skriptübergreifend global: keine Namen doppelt vergeben.
- `versuche(name, …)` in `app.js`: eine fehlende Datei lässt nur ihren Teil ausfallen. Keine Abhängigkeiten zwischen Bereichsdateien (eigene Konstanten statt fremder).
- `basis.js` hat `AUSBLENDEN_NACH_TAGEN` (7): Gekauftes und erledigte Aufgaben werden danach nur ausgeblendet, nie gelöscht, weil die Vorschläge beim Tippen von der Historie leben. `shopping_items.gekauft_am` setzt ein Trigger.
- Aufgaben-Kachel zählt nur Überfälliges, Heutiges und was im Vorlauf liegt (`istInnerhalbVorlauf`); ohne Termin zählt nicht.
- **Pflanzen:** Übersicht als Kacheln je Zimmer (`renderPlantList`), Detail über `detailPlantId`/`oeffnePflanze`, `zeigeAnsicht('pflanzen')` setzt auf die Übersicht zurück. Die alte Karte (`li.plant-card`) lebt nur noch in der Detailansicht.
- **Aufgaben verschieben** (`aufgaben.js`, Karte `#verschieben-karte` mit eigenem Verlaufs-Eintrag `{verschieben:true}`): `due_date` bekommt den neuen Termin, `chores.verschoben_von` den ursprünglichen; `reset_due_recurring_chores` rechnet von `coalesce(verschoben_von, due_date)` weiter und leert die Spalte. Liste, Kachel und Push brauchen deshalb keine Sonderlogik. Datum von Hand ändern leert `verschoben_von`. Löschen in der Aufgabenzeile ist ein 🗑.
- `start.js` umhüllt `loadItems`, `loadChores`, `loadCareTasks`, `loadMealPlan`, `loadFreezer` und zeichnet danach die Kacheln und den Hinweis über den Kacheln.
- Realtime nur für Änderungen vom anderen Gerät. INSERT/UPDATE mit Haushaltsfilter, DELETE ungefiltert (RLS liefert nur den Primärschlüssel).
- `li button` in `style.css` macht jeden Listen-Knopf grau: im Essensplan mit `#meal-plan-list …` überschreiben.
- Datenbank: RLS über den Haushalt, pg_cron (Push 07:00 UTC), Edge Function `send-due-notifications` nur mit `verify_jwt: false` deployen.
- **Essensplan:** `meal_plan` (datum, mahlzeit mittag/abend, fuer = Person oder null, rest_von), eindeutig über `UNIQUE NULLS NOT DISTINCT (household_id, datum, mahlzeit, fuer)`. Der Plan lädt nur die angezeigte Woche.
- **Skillet-Rezepte im Essensplan** (`rezepte.js`, seit 27.12.): `meal_plan.rezept_id` (ohne Fremdschlüssel) zeigt auf `sk_recipes.id`. Nest liest nur über `sk_haushalt_rezepte()` (Liste) und `sk_haushalt_rezept(id)` (Details), beide SECURITY DEFINER, nur eigener Haushalt, definiert in `supabase/skillet.sql` im Skillet-Repo. Die Tabelle selbst bleibt privat, das Tagebuch auch. `rezeptIdFuerText` entscheidet beim Speichern, ob die Verknüpfung bleibt. Reste und Froster-Termine bekommen kein Rezept. Karte `#rezept-karte` mit Verlaufs-Eintrag `{rezept:true}`. „🍳 Kochmodus“ (nur eigene Rezepte) öffnet Skillet mit `?kochen=<id>`, die Portionen gehen dabei nicht mit. Die Einkaufs-Regeln (`rezeptEinkaufZeile`) sind eine Kopie aus Skillets `einkauf.js`: Änderungen an beiden Stellen machen.
- **Froster:** `freezer_items` (name, eingefroren_am, aufgebraucht_am, meal_plan_id → meal_plan `on delete set null`, unique). Eingeplant = verknüpft; Tag vorbei = gegessen (nur im Client berechnet, `aufgebraucht_am` bleibt leer); Termin gelöscht = wieder im Froster. Jede Portion ist ein eigener Eintrag; die Liste bündelt nicht eingeplante Portionen gleichen Namens vom selben Tag (`frosterZeilen`), `einfrieren()` legt N Zeilen an. `planeEin()` in `essen.js` ist der gemeinsame Weg für Reste und Froster, vergibt die UUID selbst und löst beim Ersetzen die Froster-Verknüpfung.
- **Artikel anlegen = schwebende Karte** (`artikel.js`, Ansicht `artikel` mit eigenem Verlaufs-Eintrag; schwebt über dem Bereich, aus dem sie kommt — `karteBasis()` —, Hintergrund unscharf, Seite darunter gesperrt; ✕ und Zurück-Taste schließen, Tipp auf den Hintergrund bewusst nicht): einzeln über „+ Artikel hinzufügen“ (Speichern / Speichern & nächster), zum Bearbeiten über einen Tipp auf den Namen eines offenen Artikels (Speichern / Abbrechen; das frühere Inline-Formular gibt es nicht mehr) oder als Stapel aus Skillet und dem Essensplan („Auf die Liste“), je Zutat eine vorausgefüllte Karte („wie zuletzt“), „Diesen Laden für alle weiteren“ überschreibt das „wie zuletzt“ der folgenden Karten, „Restliche so übernehmen“, Zusammenfassung. **Doppeltes**: offener Artikel mit gleicher Einheit → Menge erhöhen; ohne Menge → nichts tun; andere Einheit → zusätzlich eintragen. „Mehrere auf einmal“ gibt es nicht mehr; `zerlegeZeile` in `liste.js` bleibt für die Stapel. Wichtigkeit als Knöpfe, Wert in verstecktem `#item-priority`.
- **Artikel-Karte, seit 30.10.:** Abteilung als Pillen (`renderAbteilungsPillen` in `artikel.js`, Wert weiter im versteckten `#item-department`, Reihenfolge über `getOrderedDepartmentIds` = Laufweg des gewählten Ladens). Nach „Speichern & nächster“ (`karte.schonGespeichert`) behält ein Vorschlag den gerade gewählten Laden („wie eben“); `waehleVorschlag` übergibt dafür den Laden von vorher an `karteNachVorschlag`.
- **Unterwegs** (`ausfluege.js`, Tabelle `ausfluege`, bis 27.12. „Ausflüge“): `art` = ausflug oder restaurant, Zustand steckt im Datum (null = Idee, ab heute = geplant, vorbei = „Waren wir schon“). Vorschlag auf dem Start Do bis So, wenn am Wochenende nichts geplant ist; die Sorte wechselt wöchentlich (`ausflugArtDerWoche`), die Reihenfolge ist aus Woche + id gewürfelt, damit beide Handys dieselbe Idee zeigen. „+ Restaurant/Ausflug dazu“ (`ausflugDazu`, nur lokal) plant beide am selben Tag. „Andere Idee“/„Diese Woche nicht“ setzen `uebersprungen_woche` (Montag). `fazit` ja/nein („Wieder hin?“, nur Restaurants): ja wird nach 90 Tagen wieder vorgeschlagen. Karte `#ausflug-karte` mit Verlaufs-Eintrag `{ausflug:true}`, schwebt auch über Start und Essensplan. „↗ Google Kalender“ ist nur ein vorausgefüllter Link.
- **Einrichtung** (`einrichtung.js`, `#onboarding-view`, seit 27.12.): Ganz neu: Name, Haushalt, Einladen. Eingeladen: Link `?beitreten=CODE` (gemerkt in `nest_einladung`, 7 Tage), automatischer Beitritt nach der Anmeldung, dann nur der Name. Zustand in `einrichtung`; solange sie läuft, lässt `oeffneHaushalt` sie in Ruhe. Wer schon in einem Haushalt ist, wird nie automatisch umgezogen: Zwei Mitgliedschaften verträgt `loadHouseholdId` (maybeSingle) nicht. Mitglieder ohne Namen werden beim Start danach gefragt. Letzter Schritt nur im Browser: Startbildschirm-Anleitung (iPhone) oder Installieren (Android, `beforeinstallprompt`).
- **App-Tour** (`tour.js`, seit 28.12.): `zeigeAnsicht` ruft `bieteTourAn(bereich)`; wer den Bereich noch nicht gesehen hat, bekommt unten `#tour-angebot`. Schritte stehen in `TOUREN` und hängen nur an Selektoren. `nur: true` lässt einen Schritt ohne sichtbares Ziel aus, `wenn` knüpft ihn an eine Bedingung. Gemerkt je Gerät und Konto in `nest_touren_<user-id>`, zurücksetzen unter Einstellungen → Touren. Die laufende Tour hat den Verlaufs-Eintrag `{ tour: true }`. **Bei jedem Umbau in Einkaufen, Essensplan oder Unterwegs an die Tour denken:** `tour_test.js` meldet nur, wenn ein Ziel fehlt. Ob der Erklärtext noch stimmt, merkt er nicht, also die Texte in `TOUREN` von Hand gegenlesen. Rückmeldungen zur Tour und neue Touren (Aufgaben, Pflanzen) bespricht Jan am liebsten im Chat, in dem sie entstanden ist. Die Attrappen der anderen Tests markieren alle Touren als gesehen; ein neuer Bereich mit Tour muss dort mit rein.
- **Tags in Unterwegs** (`ausfluege.tags`, seit 27.12., Idee von Jans Freundin): frei benannt, mehrere je Idee, getrennt nach `art`. Keine eigene Tabelle und keine Verwaltung: Die Auswahl ist alles, was gerade an einer Idee hängt (`ausflugTagListe`). Groß/Klein und Umlaute gelten als gleich (`normKurz`). Die Spalte `wo` ist seitdem unbenutzt. „Worauf habt ihr Lust?“ (`ausflugLust`) gilt nur auf dem eigenen Handy. Abwechslung (`ausflugRang`): Würfel plus 0,35 je Tag, den eine Idee mit den letzten drei Besuchen derselben Sorte aus 90 Tagen teilt. Rechnet nur mit gemeinsamen Daten, beide Handys zeigen also dasselbe.
- **Restaurant im Essensplan:** wird nur angezeigt (`restaurantsAm`), keine Zeile in `meal_plan`, deshalb zieht es beim Verschieben von selbst mit. Steht abends schon etwas, fragt `abendImEssensplan` und löscht es erst nach dem Einplanen.
- **Google Maps** (`maps.js`): Android über `share_target` im Manifest (`?geteilt_titel/text/url`, gemerkt in `nest_geteilt`, 12 h), iPhone über „📋 Aus Google Maps einfügen“ (Zwischenablage, sonst Feld). Links aus der Google-Suche (`share.google`, `g.co/kgs`) gehen auch, liefern aber nur den Namen oder eine Webseite. Name und Adresse liest die Edge Function `maps-link` aus der Weiterleitung des Kurzlinks, die Maps-Seite selbst wird nie geladen. Mit `verify_jwt: false` deployen, sie prüft die Anmeldung selbst. Öffnungszeiten bewusst nicht: „📍 Karte“ öffnet den gemerkten Link (`maps_url`).
- **„⇄ alle“** (`liste.js`, `verschiebeAlle`): alle offenen Artikel eines Ladens verschieben, Banner mit „Rückgängig“.
- **Übergabe aus Skillet** (`skillet.js`): Link `?einkauf=<Zeilen>&rezept=<Titel>` wird beim Laden in `localStorage` (`nest_skillet_einkauf`, 12 h gültig) gemerkt und aus der Adresszeile entfernt; `showApp()` ruft danach `uebernimmSkilletEinkauf()` auf, das erst Läden, Abteilungen und Liste lädt (laufen in `showApp` parallel an) und dann die Karten öffnet. Skillet hat keinen Zugriff auf Nests Datenbank.
- **Einheiten** (`mengeneinheit`): stueck, gramm, kilogramm, liter, milliliter, packung und seit Okt. 2026 dose, bund, glas, flasche, becher. Neue Werte an drei Stellen pflegen: `EINHEIT_LABELS` und `EINHEIT_WOERTER` in `liste.js`, Auswahl `#item-einheit` in `index.html`; Skillets `einkauf.js` schickt sie mit. Kocheinheiten (EL, TL, Prise) bewusst nicht.
- `basis.js`: `datumStr` (nie `toISOString`, UTC-Falle), `tageDerWoche`, `normKurz`/`normLang`/`trefferStelle` (Umlaute), `pflegeVorlaufTage`.

## Aktueller Stand

- `main` = siehe `git log`. 02.10. (eigene Session zu Skillet): Artikel anlegen und bearbeiten als schwebende Karte, Übergabe aus Skillet per Link, Einheiten Dose/Bund/Glas/Flasche/Becher; auf Android getestet, iPhone offen. 03.10.: Obergrenze 50 Karten je Stapel (Link von außen baubar). Ebenfalls 03.10.: „Ich bin gerade bei …“ in der Einkaufsliste (`ladenModus` in `liste.js`, nur Sortierung, nicht gespeichert) samt Banner nach dem Abhaken; Prüfpunkt Ende Oktober, ob es genutzt wird. Davor 30.09. `bc51dba` „Zurück in den Froster“, 29.09. Froster-Portionen (auf dem Handy bestätigt).
- 11.10.: Aufgaben einmalig verschieben (Migration `chores_verschoben_von`, live per Fingerprint geprüft), Löschen als 🗑. Push geht seit dieser Session über die Repo-Freigabe der Sitzung (`add_repo`), ein eigener Token ist dann nicht nötig.
- 30.10.: Artikel-Karte mit Laden „wie eben“ und Abteilungs-Pillen, keine Migration.
- 26.12.: „⇄ alle“ live (`c045305`). Ausflüge gebaut. Migration `ausfluege` am 26.12. live angewendet, Fingerprint vorher und nachher gleich, RLS live als Mitglied und als Fremder geprüft (zurückgerollt). In derselben Datenbank liegen die `bf_`-Tabellen und der Bucket `busenfreunde` der Busenfreunde-App; `fp3.sql` klammert sie aus. Fehlt Nest in der Projektliste von Supabase, ist der Zugang mit der falschen Organisation verbunden: Jan neu verbinden lassen.
- Prüfpunkt „Ich bin gerade bei …“: genutzt, bleibt.
- 26.12., Skillet als Untermieter: Tabellen `sk_…`, Funktionen `rezept-import`, `rezept-text`, `rezept-naehrwerte` und die Daten aus dem alten Projekt liegen jetzt in Nests Datenbank (Migration `skillet_untermieter`, Prüfsummen gleich). SQL und Quelltexte im Repo schrontz/skillet unter `supabase/`, nicht hier. Angemeldet wird mit dem Nest-Konto, im selben Browser gilt die Nest-Anmeldung mit. Das alte Skillet-Projekt ist pausiert und bleibt vorerst als Sicherung. Von Jan auf dem Handy bestätigt (Anmeldung, Import, Speichern, Nährwerte, Einkauf an Nest). Offen: MotivApp zieht in die Nest-Organisation um (Jan). „Teilen → Nest“ verworfen: Rezepte laufen bewusst weiter über Skillet, damit sie dort gespeichert sind; stattdessen Skillet stärker mit dem Essensplan verbinden (Brainstorming offen).
- 26.12., kurzes 401 nach dem Auffrischen der Anmeldung: `fetchMitGeduld` (`basis.js`) wiederholt Datenbankabfragen bei 401 nach 0,4 und 1,2 s. `oeffneHaushalt` (`auth.js`) trennt „kein Haushalt“ von „konnte nicht laden“: Nur bei „kein Haushalt“ erscheint „Haushalt erstellen“, sonst bleibt die laufende App stehen oder `#verbindung-view` erscheint. In Skillet macht `skFetch` dasselbe.
- Davor `058a744`. Am 28.09. live gegangen: Foto-Fix, Pool Stufe 1, Froster und Reste-Ziel (Block 1), Aufgaben-Kachel mit Vorlauf und Ausblenden nach 7 Tagen (Block 2), Pflanzen-Kacheln nach Zimmer mit Detailansicht (aus Block 3). Migrationen: `freezer_items`, `shopping_items.gekauft_am` samt Trigger.
- Auf dem Handy bestätigt: Block 1 samt Froster und Portionen, Foto-Fix, Pflanzen. Offen: Block 2, „Zurück in den Froster“, die Karten auf dem iPhone.
- Ältester offener Punkt: Push auf dem iPhone der Freundin. Jan bittet dafür um einen manuellen Test-Push (Edge Function `send-due-notifications` gezielt auslösen).
- Reihenfolge laut Jan (26.12.): Ausflüge, dann Winter-Rhythmus, dann Kalender als reine Ansicht (sie nutzen gemeinsam Google Kalender, eigene Termine in Nest also nicht).
- Als Nächstes laut Backlog: Winter-Rhythmus der Pflege (Rest von Block 3, muss bis März stehen), danach Block 4 (Design). Zum Start fragen, was beim Handy-Test aufgefallen ist.
- 27.12., MotivApp liegt jetzt in der Supabase-Organisation von Nest (geprüft). Aufteilung: Nest-Konto = Nest, Skillet, MotivApp; stichwort-Konto = stichwort und Lutz' usbg. Das alte Skillet-Projekt bleibt ein paar Wochen pausiert als Sicherung.
- 27.12., Skillet-Rezepte im Essensplan: Migration `rezepte_im_essensplan` live, Fingerprint in allen zwölf Kategorien gleich, Rechte live als Jan, Freundin und Fremder geprüft (zurückgerollt). Tests `rezepte_test.js` (48), in Skillet `design_test.js` Abschnitt 21. Nur im Browser geprüft.
- 27.12., „Unterwegs“ (Restaurants, Google Maps) live: Migration `unterwegs_restaurants`, Fingerprint in allen zwölf Kategorien gleich; Funktion `maps-link` deployt, identisch mit dem Repo, weist Unangemeldete mit 401 ab, Google liefert dem Server die Weiterleitung mit Name und Adresse. Tests `unterwegs_test.js` (55), `maps_link_test.ts` (23). Angemeldeter Aufruf und Teilen-Menü erst auf Jans Handy prüfbar.
- 27.12., Bugfix nach Jans Handy-Test: (1) neues `index.html` lief mit alten Skripten aus dem Zwischenspeicher, seitdem `?v=…` (`claude/version.sh`, `version_test.js`). (2) Jans Link kam aus der Google-Suche (`share.google/…`), den kannte Nest nicht.
- 27.12., Tags in Unterwegs live: Migration `unterwegs_tags` (Spalte `tags`, Drinnen/Draußen aus `wo` übernommen), Fingerprint gleich, Tests `tags_test.js` (44). Nur im Browser geprüft.
- 27.12., Einrichtung und Einladungslink: gebaut, am 28.12. gepusht, keine Datenbankänderung. Tests `einrichtung_test.js` (45), Anmeldung nachgestellt, mit echtem neuem Konto noch nicht geprüft.
- 28.12., App-Tour für Einkaufen, Essensplan und Unterwegs gebaut, keine Datenbankänderung. Tests `tour_test.js` (54). Am 28.12. gepusht, nur im Browser geprüft, Handy-Test steht aus. Die Touren werden auch Jan und seiner Freundin angeboten (sie nutzt bisher fast nur Einkaufen): nachfragen, wie es ankam, bevor Touren für Aufgaben und Pflanzen entstehen.

## Lehren

- Live-Rechtetests: Schreibbefehle in `execute_sql` lösen eine Rückfrage an Jan aus und laufen nach 120 s ab. Nur testen, wenn er da ist, und Ergebnisse per `raise exception` ausgeben, das macht zugleich alles rückgängig.
- Lokale Commits überleben keinen Sandbox-Wechsel: Am 26.12. war der ungepushte Commit vom 12.11. weg. Offene Pushes nicht wochenlang liegen lassen.
- Nichts als gelöst melden, was nur vermutet ist. Bei Bugs zuerst in die Server-Logs schauen.
- Kosten- und Tarif-Aussagen vorher prüfen.
- Fehlschläge in den Suiten gegen den alten Code gegenprüfen, bevor man sie dem eigenen Code zuschreibt (so wurde das ERR_NAME-Rauschen erkannt).
- Zahlen, mit denen ich argumentiere, live nachsehen statt schätzen: „etwa ein Dutzend“ Gekaufte waren in Wahrheit 70.
- Aktionen auch nacheinander auf demselben Objekt testen, nicht nur einzeln: „einplanen, dann in den Froster“ ergab am 30.09. eine Portion zu viel.
- Mockup-Varianten wirklich auf 320 px ausprobieren: Der Froster-Hinweis in der Kachel sah im Kopf gut aus und war abgeschnitten.
