# Nest: Test-Suiten

Nicht Teil der App. Die Suiten erwarten ihre Dateien in `/tmp` und einen Klon in `/tmp/nest-test`.

```bash
cp -r /tmp/nest /tmp/nest-test          # Klon zum Testen (nach Änderungen neu kopieren)
cp /tmp/nest/claude/tests/* /tmp/
cd /tmp && for t in *_test.js; do echo "$t: $(node $t 2>&1 | grep -v agent-proxy | tail -1)"; done
```

- Playwright liegt global unter `/home/claude/.npm-global/lib/node_modules/playwright`, Chromium unter `/opt/pw-browsers/chromium-1194/chrome-linux/chrome` (am 02.01.2027 lag es unter `chromium-1243/chrome-linux64/chrome`; ohne Anpassung stürzen die Suiten ab und zählen trotzdem 0 `FAIL`, also auf „BESTANDEN“ achten). Ändert sich die Umgebung, Pfad in allen Suiten per `sed` anpassen.
- Erwartung: Jede Suite endet mit „ALLE TESTS BESTANDEN“ bzw. „Alles grün“.
- **Bekanntes Rauschen:** `full_test` (2) und `bild_test` (1) zählen `ERR_NAME_NOT_RESOLVED` als JS-Fehler, weil die Sandbox Schriften/CDN nicht lädt. Seit 11.10. meldet `full_test` zusätzlich einen Überlauf auf dem Startbildschirm bei 375 px (Knopf ragt 7 px heraus) — mit altem Code identisch, also vorbestehend, im Backlog notiert. Echte Fehler stehen als Zeilen mit `FAIL` da: `node x_test.js | grep -c '^FAIL'` muss 0 sein.
- Die Supabase-Attrappen stecken in den Suiten selbst (`STUB` in `essen_test.js` wird von `essen_pool_test.js` und `froster_test.js` mitbenutzt, `render_test.js` von `full_test`, `bild_test`, `bild_fix_test`). Neue Abfrage-Methoden im Client (zuletzt `limit`, `in`) müssen dort ergänzt werden.
- `artikel_test.js` prüft die Karten-Ansicht einzeln: Vorschlag/„wie zuletzt“, Speichern & nächster, Doppeltes (erhöhen, zusätzlich), Zurück-Taste, Zahnrad. Nutzt die Attrappe aus `essen_test.js`.
- `skillet_einkauf_test.js` prüft die Übergabe aus Skillet als Kartenstapel: vorausgefüllt, „Laden für alle“, Überspringen, Erhöhen, „Restliche so übernehmen“, Zusammenfassung, Zurück/Vorwärts, Link vor der Anmeldung, alte Übergaben verfallen. Nutzt die Attrappe aus `essen_test.js`.
- `karte_laden_test.js` prüft in der Artikel-Karte den Laden „wie eben“ nach „Speichern & nächster“ und die Abteilung als Pillen (Reihenfolge nach Laufweg des Ladens).
- `verschieben_test.js` prüft das einmalige Verschieben von Aufgaben (Rhythmus bleibt), „Aufheben“, die Zurück-Taste und den Mülleimer.
- `umzug_test.js` prüft „⇄ alle“ (Laden komplett verschieben, Rückgängig).
- `ausfluege_test.js` prüft Ideen-Sammlung, Einplanen, Google-Kalender-Link und den Vorschlag auf dem Start (feste Daten im Januar 2027).
- `rezepte_test.js` prüft Skillet-Rezepte im Essensplan: Vorschläge, Verknüpfung beim Speichern, Rezept-Karte, Portionen, „Auf die Liste“.
- `unterwegs_test.js` prüft Restaurants neben den Ausflügen: Vorschlag im Wechsel, Doppelpack, Anzeige im Essensplan, „Wieder hin?“, Teilen und Einfügen aus Google Maps. Läuft über einen kleinen Webserver, dafür `no_proxy=127.0.0.1` setzen.
- `maps_link_test.ts` prüft die Server-Funktion ohne Server: `node --experimental-strip-types claude/tests/maps_link_test.ts`.
- `tags_test.js` prüft die Tags in Unterwegs: anlegen, filtern, „Worauf habt ihr Lust?“, Abwechslung beim Vorschlag.
- `termine_test.js` prüft zeitlich begrenzte Ideen in Unterwegs (Flohmarkt, Ausstellung): Vorwarnung, Vordrängeln, letzte Chance, Eintragen, Verpasst, „Nächstes Jahr wieder?“.
- `einrichtung_test.js` prüft den Weg vom neuen Konto in die App: ganz neu, per Einladungslink, Abbrüche, Startbildschirm-Hinweis. Braucht `no_proxy=127.0.0.1`.
- `tour_test.js` prüft die App-Tour: Angebot, jeder Schritt sitzt auf seinem Ziel, Zurück-Taste, Einstellungen, leerer Haushalt, und dass jedes Ziel existiert.
- `version_test.js` prüft, dass `index.html` alle Dateien mit der passenden Kennung einbindet (`claude/version.sh`).
- `verbindung_test.js` prüft, dass bei Ladefehlern nie „Haushalt erstellen“ erscheint, und das Wiederholen bei 401.
- `laden_test.js` prüft „Ich bin gerade bei …“ und das Banner nach dem Abhaken.
- `froster_portionen_test.js` prüft Portionen beim Einfrieren, die Bündelung und „+ Etwas einfrieren“.
- `pflanzen_test.js` prüft Übersicht nach Zimmer, Kacheln, Tropfen, „💧 alle“ und die Detailansicht.
- `block2_test.js` prüft Aufgaben-Kachel (Vorlauf) und das Ausblenden von Gekauftem/Erledigtem.
- Relative Daten oder `page.clock.install()` verwenden, Selektoren über `data-`-Attribute.

## Lokales PostgreSQL 16

```bash
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql-16   # bei 404 vorher apt-get update
id claude || useradd -m claude
mkdir -p /tmp/pgtest && chown claude /tmp/pgtest
su claude -c "/usr/lib/postgresql/16/bin/initdb -D /tmp/pgtest/data"
su claude -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgtest/data -o '-k /tmp/pgtest -p 55432' -l /tmp/pgtest/log start"
su claude -c "psql -h /tmp/pgtest -p 55432 -d postgres -v ON_ERROR_STOP=1 -f /tmp/stubs.sql -f /tmp/nest-test/supabase/schema.sql"
su claude -c "psql -h /tmp/pgtest -p 55432 -d postgres -At -f /tmp/fp3.sql"
```

`stubs.sql` bildet nach, was Supabase mitbringt: Rollen (anon, authenticated, service_role), `auth.users`, `auth.uid()`, pg_cron und Ähnliches. `fp3.sql` erzeugt einen Fingerprint über zwölf Kategorien. Dieselbe Abfrage live per Supabase-MCP (`execute_sql`) ausführen und vergleichen.

Migration prüfen: alten Stand von `schema.sql` in eine Datenbank, Migration darauf, neuen Stand in eine zweite. Beide Fingerprints müssen gleich sein, danach live.
