#!/bin/bash
# Vor jedem Commit mit Änderungen an js/ oder style.css ausführen: bash claude/version.sh
#
# Hängt an alle eigenen Dateien in index.html dieselbe Kennung (?v=…), gebildet aus
# ihrem Inhalt. Ohne sie mischt der Browser bis zu zehn Minuten lang neue und alte
# Dateien, weil GitHub Pages so lange zwischenspeichern lässt (so passiert am
# 27.12.2026). version_test.js prüft, dass die Kennung zum Inhalt passt.
cd "$(dirname "$0")/.." || exit 1
v=$(cat style.css js/*.js | sha1sum | cut -c1-8)
sed -i -E "s#(href=\"style\.css|src=\"js/[a-z]+\.js)(\?v=[0-9a-f]+)?\"#\1?v=$v\"#" index.html
echo "$v"
