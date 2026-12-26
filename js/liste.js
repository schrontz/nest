// Einkaufsliste samt Läden und Abteilungen.
//
// Die Einrückung stammt aus der Zeit, als alles in index.html stand, und ist
// bewusst unverändert: so ist nachweisbar, dass beim Aufteilen keine Zeile
// angefasst wurde.

    let allItems = [];

    const EINHEIT_LABELS = {
      stueck: "Stück", gramm: "g", kilogramm: "kg",
      liter: "l", milliliter: "ml", packung: "Packung",
      dose: "Dose", bund: "Bund", glas: "Glas", flasche: "Flasche", becher: "Becher"
    };

    let storesById = {};
    let storesFullById = {};
    let allStores = [];
    let editingStoreId = null;

    async function loadStores() {
      const { data, error } = await client
        .from('stores')
        .select('*')
        .order('name');

      if (error) {
        console.error("Fehler beim Laden der Läden:", error);
        return;
      }

      allStores = data;
      storesById = {};
      storesFullById = {};
      data.forEach(store => {
        storesById[store.id] = store.name;
        storesFullById[store.id] = store;
      });

      renderStoreList();

      const selectEl = document.getElementById('item-store');
      const bisherigeAuswahl = selectEl.value;
      selectEl.innerHTML = '<option value="">– kein Laden –</option>' +
        data.map(store => `<option value="${store.id}">${escapeHtml(store.name)}</option>`).join('');
      selectEl.value = bisherigeAuswahl;

      const orderSelectEl = document.getElementById('order-store-select');
      const bisherigeOrderAuswahl = orderSelectEl.value;
      orderSelectEl.innerHTML = '<option value="">– Laden wählen –</option>' +
        data.map(store => `<option value="${store.id}">${escapeHtml(store.name)}</option>`).join('');
      orderSelectEl.value = bisherigeOrderAuswahl;
      renderDepartmentOrderEditor();

      loadItems();
    }

    let departmentsById = {};
    let allDepartments = [];
    let editingDepartmentId = null;

    async function loadDepartments() {
      const { data, error } = await client
        .from('departments')
        .select('*')
        .order('name');

      if (error) {
        console.error("Fehler beim Laden der Abteilungen:", error);
        return;
      }

      allDepartments = data;
      departmentsById = {};
      data.forEach(dep => { departmentsById[dep.id] = dep.name; });

      renderDepartmentList();

      const selectEl = document.getElementById('item-department');
      const bisherigeAuswahl = selectEl.value;
      selectEl.innerHTML = '<option value="">– keine Abteilung –</option>' +
        data.map(dep => `<option value="${dep.id}">${escapeHtml(dep.name)}</option>`).join('');
      selectEl.value = bisherigeAuswahl;
      if (typeof renderAbteilungsPillen === 'function') renderAbteilungsPillen();

      loadItems();
    }

    function renderDepartmentList() {
      document.getElementById('department-list').innerHTML = allDepartments.map(renderDepartmentItem).join('');
    }

    function getOrderedDepartmentIds(store) {
      const stored = (store && Array.isArray(store.department_order)) ? store.department_order : [];
      const validStored = stored.filter(id => departmentsById[id]);
      const remaining = allDepartments
        .map(d => d.id)
        .filter(id => !validStored.includes(id))
        .sort((a, b) => departmentsById[a].localeCompare(departmentsById[b]));
      return validStored.concat(remaining);
    }

    function renderDepartmentOrderEditor() {
      const storeId = document.getElementById('order-store-select').value;
      const listEl = document.getElementById('department-order-list');

      if (!storeId) {
        listEl.innerHTML = '';
        return;
      }

      const store = storesFullById[storeId];
      const orderedIds = getOrderedDepartmentIds(store);

      if (orderedIds.length === 0) {
        listEl.innerHTML = '<li>Noch keine Abteilungen angelegt.</li>';
        return;
      }

      listEl.innerHTML = orderedIds.map((id, index) => `
        <li>
          <span class="item-name">${escapeHtml(departmentsById[id])}</span>
          <div class="edit-actions">
            <button ${index === 0 ? 'disabled' : ''} onclick="moveDepartmentOrder('${storeId}', ${index}, -1)">▲</button>
            <button ${index === orderedIds.length - 1 ? 'disabled' : ''} onclick="moveDepartmentOrder('${storeId}', ${index}, 1)">▼</button>
          </div>
        </li>
      `).join('');
    }

    async function moveDepartmentOrder(storeId, index, direction) {
      const store = storesFullById[storeId];
      const orderedIds = getOrderedDepartmentIds(store);
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= orderedIds.length) return;

      [orderedIds[index], orderedIds[targetIndex]] = [orderedIds[targetIndex], orderedIds[index]];

      const { error } = await client
        .from('stores')
        .update({ department_order: orderedIds })
        .eq('id', storeId);

      if (error) {
        console.error("Fehler beim Speichern der Reihenfolge:", error);
        return;
      }

      storesFullById[storeId] = { ...store, department_order: orderedIds };
      renderDepartmentOrderEditor();
      render();
    }

    function renderDepartmentItem(dep) {
      if (dep.id === editingDepartmentId) {
        return `
          <li class="editing">
            <input type="text" id="edit-department-name-${dep.id}" value="${escapeHtml(dep.name)}">
            <div class="edit-actions">
              <button onclick="saveEditDepartment('${dep.id}')">Speichern</button>
              <button onclick="cancelEditDepartment()">Abbrechen</button>
            </div>
          </li>
        `;
      }
      return `
        <li>
          <span class="item-name clickable" onclick="startEditDepartment('${dep.id}')">${escapeHtml(dep.name)}</span>
          <button onclick="deleteDepartment('${dep.id}')">löschen</button>
        </li>
      `;
    }

    function startEditDepartment(id) {
      editingDepartmentId = id;
      renderDepartmentList();
    }

    function cancelEditDepartment() {
      editingDepartmentId = null;
      renderDepartmentList();
    }

    async function saveEditDepartment(id) {
      const nameEl = document.getElementById('edit-department-name-' + id);
      const name = nameEl.value.trim();
      if (!name) return;

      const { error } = await client.from('departments').update({ name: name }).eq('id', id);
      if (error) {
        console.error("Fehler beim Speichern:", error);
        return;
      }
      editingDepartmentId = null;
      loadDepartments();
    }

    async function deleteDepartment(id) {
      const dep = departmentsById[id] || "diese Abteilung";
      if (!confirm(`"${dep}" wirklich löschen? Zugeordnete Artikel verlieren dann ihre Abteilungs-Zuordnung.`)) {
        return;
      }
      const { error } = await client.from('departments').delete().eq('id', id);
      if (error) {
        console.error("Fehler beim Löschen:", error);
        return;
      }
      loadDepartments();
    }

    async function addDepartment() {
      const nameEl = document.getElementById('department-name');
      const name = nameEl.value.trim();
      const statusEl = document.getElementById('department-status');

      if (!name) {
        statusEl.textContent = "Bitte einen Namen eingeben.";
        return;
      }

      const { error } = await client.from('departments').insert({
        household_id: currentHouseholdId,
        name: name
      });

      if (error) {
        statusEl.textContent = "Fehler: " + error.message;
      } else {
        statusEl.textContent = "\"" + name + "\" hinzugefügt!";
        nameEl.value = "";
        loadDepartments();
      }
    }

    function renderStoreList() {
      document.getElementById('store-list').innerHTML = allStores.map(renderStoreItem).join('');
    }

    function renderStoreItem(store) {
      if (store.id === editingStoreId) {
        return `
          <li class="editing">
            <input type="text" id="edit-store-name-${store.id}" value="${escapeHtml(store.name)}" placeholder="Name">
            <input type="text" id="edit-store-address-${store.id}" value="${escapeHtml(store.address || '')}" placeholder="Adresse (optional)">
            ${store.image_path ? `
              <img class="bild-vorschau" src="${bildUrl(store.image_path)}" alt="">
              <p><label><input type="checkbox" id="edit-store-image-remove-${store.id}"> Logo entfernen</label></p>
            ` : ''}
            <label class="feld-label" for="edit-store-image-${store.id}">${store.image_path ? 'Logo ersetzen' : 'Logo hinzufügen'}</label>
            <input type="file" id="edit-store-image-${store.id}" accept="image/*">
            <div class="edit-actions">
              <button onclick="saveEditStore('${store.id}')">Speichern</button>
              <button onclick="cancelEditStore()">Abbrechen</button>
            </div>
          </li>
        `;
      }
      const logo = bildUrl(store.image_path);
      return `
        <li>
          ${logo ? `<img class="laden-logo" src="${logo}" alt="" loading="lazy">` : ''}
          <span class="item-name clickable" onclick="startEditStore('${store.id}')">
            ${escapeHtml(store.name)}
            ${store.address ? `<br><small class="store-address">${escapeHtml(store.address)}</small>` : ''}
          </span>
          <button onclick="deleteStore('${store.id}')">löschen</button>
        </li>
      `;
    }

    function startEditStore(id) {
      editingStoreId = id;
      renderStoreList();
    }

    function cancelEditStore() {
      editingStoreId = null;
      renderStoreList();
    }

    async function saveEditStore(id) {
      const nameEl = document.getElementById('edit-store-name-' + id);
      const addressEl = document.getElementById('edit-store-address-' + id);
      const name = nameEl.value.trim();
      const address = addressEl.value.trim();
      if (!name) return;

      const store = storesFullById[id];
      const bildEl = document.getElementById('edit-store-image-' + id);
      const entfernenEl = document.getElementById('edit-store-image-remove-' + id);

      let imagePath = store ? store.image_path : null;
      let altesBild = null;

      if (bildEl && bildEl.files && bildEl.files[0]) {
        try {
          imagePath = await ladeBildHoch(bildEl.files[0], ladenBildOrdner());
          altesBild = store ? store.image_path : null;
        } catch (err) {
          alert("Logo konnte nicht hochgeladen werden: " + err.message);
          return;
        }
      } else if (entfernenEl && entfernenEl.checked) {
        altesBild = imagePath;
        imagePath = null;
      }

      const { error } = await client
        .from('stores')
        .update({ name: name, address: address || null, image_path: imagePath })
        .eq('id', id);

      if (error) {
        console.error("Fehler beim Speichern:", error);
        if (altesBild !== null && imagePath !== (store ? store.image_path : null)) {
          await loescheBild(imagePath);
        }
        return;
      }

      await loescheBild(altesBild);
      editingStoreId = null;
      loadStores();
    }

    async function deleteStore(id) {
      const laden = storesById[id] || "diesen Laden";
      if (!confirm(`"${laden}" wirklich löschen? Zugeordnete Artikel verlieren dann ihre Laden-Zuordnung.`)) {
        return;
      }
      const store = storesFullById[id];
      const { error } = await client.from('stores').delete().eq('id', id);
      if (error) {
        console.error("Fehler beim Löschen:", error);
        return;
      }
      await loescheBild(store ? store.image_path : null);
      loadStores();
    }

    async function addStore() {
      const nameEl = document.getElementById('store-name');
      const addressEl = document.getElementById('store-address');
      const bildEl = document.getElementById('store-image');
      const name = nameEl.value.trim();
      const address = addressEl.value.trim();
      const statusEl = document.getElementById('store-status');

      if (!name) {
        statusEl.textContent = "Bitte einen Namen eingeben.";
        return;
      }

      let imagePath = null;
      if (bildEl && bildEl.files && bildEl.files[0]) {
        statusEl.textContent = "Logo wird hochgeladen …";
        try {
          imagePath = await ladeBildHoch(bildEl.files[0], ladenBildOrdner());
        } catch (err) {
          statusEl.textContent = "Logo konnte nicht hochgeladen werden: " + err.message;
          return;
        }
      }

      const { error } = await client.from('stores').insert({
        household_id: currentHouseholdId,
        name: name,
        address: address || null,
        image_path: imagePath
      });

      if (error) {
        await loescheBild(imagePath);
        statusEl.textContent = "Fehler: " + error.message;
      } else {
        statusEl.textContent = "\"" + name + "\" hinzugefügt!";
        nameEl.value = "";
        addressEl.value = "";
        if (bildEl) {
          bildEl.value = "";
          zeigeBildVorschau(bildEl, 'store-image-preview');
        }
        loadStores();
      }
    }

    // Artikel anlegen: siehe artikel.js (Karten-Ansicht mit Doppelt-Regeln).

    // --- Vorschläge beim Tippen ------------------------------------------
    //
    // Quelle ist alles, was jemals auf der Liste stand -- nicht nur das
    // Häufigste. Wer "moz" tippt, sucht Mozzarella, auch wenn es erst einmal
    // gekauft wurde. allItems liegt ohnehin schon geladen vor, es braucht
    // also keine zusätzliche Abfrage.
    //
    // Die Reihenfolge: erst was mit dem Getippten beginnt, dann was es
    // irgendwo enthält, innerhalb dessen das zuletzt Gekaufte zuerst.
    const VORSCHLAEGE_MAX = 6;
    const VORSCHLAG_AB_ZEICHEN = 2;
    let aktiverVorschlag = -1;

    function vorschlaegeFuer(eingabe) {
      const suche = eingabe.trim();
      if (suche.length < VORSCHLAG_AB_ZEICHEN) return [];

      // allItems ist nach created_at absteigend sortiert -- der erste Treffer
      // je Name ist damit automatisch der jüngste. Genau der soll gewinnen:
      // Menge und Laden vom letzten Einkauf sind die brauchbaren Werte.
      //
      // Auch ein exakter Treffer wird angeboten. Naheliegend wäre, ihn
      // wegzulassen -- der Name steht ja schon da. Aber der Sinn des Tippens
      // auf den Vorschlag ist gerade, Menge, Laden und Abteilung vom letzten
      // Mal mitzunehmen, und die fehlen beim reinen Tippen.
      const gesehen = new Set();
      const treffer = [];
      allItems.forEach(item => {
        const name = (item.name || '').trim();
        if (!name) return;
        const schluessel = normKurz(name);
        if (gesehen.has(schluessel)) return;
        const stelle = trefferStelle(name, suche);
        if (stelle < 0) return;
        gesehen.add(schluessel);
        treffer.push({ item: item, amAnfang: stelle === 0 });
      });

      treffer.sort((a, b) => (a.amAnfang === b.amAnfang) ? 0 : (a.amAnfang ? -1 : 1));
      return treffer.slice(0, VORSCHLAEGE_MAX).map(t => t.item);
    }

    function zeigeVorschlaege() {
      const eingabe = document.getElementById('item-name').value;
      const liste = document.getElementById('item-name-vorschlaege');
      const treffer = vorschlaegeFuer(eingabe);
      aktiverVorschlag = -1;

      if (!treffer.length) {
        liste.style.display = 'none';
        liste.innerHTML = '';
        return;
      }

      liste.innerHTML = treffer.map((item, i) => {
        // Hinweis, wenn der Artikel gerade offen auf der Liste steht --
        // sonst landet er versehentlich ein zweites Mal darauf.
        const schonOffen = allItems.some(a =>
          a.status === 'offen' && normKurz(a.name) === normKurz(item.name));
        const zusatz = [];
        if (item.store_id && storesById[item.store_id]) zusatz.push(escapeHtml(storesById[item.store_id]));
        if (schonOffen) zusatz.push('steht schon auf der Liste');
        return `
          <li data-index="${i}">
            <button type="button" onmousedown="event.preventDefault()" onclick="waehleVorschlag('${item.id}')">
              ${escapeHtml(item.name)}
              ${zusatz.length ? `<small class="store-address">${zusatz.join(' · ')}</small>` : ''}
            </button>
          </li>
        `;
      }).join('');
      liste.style.display = 'block';
    }

    function versteckeVorschlaege() {
      const liste = document.getElementById('item-name-vorschlaege');
      liste.style.display = 'none';
      liste.innerHTML = '';
      aktiverVorschlag = -1;
    }

    // Der Klick auf einen Vorschlag löst zuerst blur aus. Ohne die kurze
    // Verzögerung wäre die Liste weg, bevor der Klick ankommt.
    function versteckeVorschlaegeVerzoegert() {
      setTimeout(versteckeVorschlaege, 150);
    }

    function vorschlagTaste(event) {
      const liste = document.getElementById('item-name-vorschlaege');
      if (liste.style.display === 'none') return;
      const eintraege = liste.querySelectorAll('li');
      if (!eintraege.length) return;

      if (event.key === 'Escape') { versteckeVorschlaege(); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const richtung = event.key === 'ArrowDown' ? 1 : -1;
        aktiverVorschlag = (aktiverVorschlag + richtung + eintraege.length) % eintraege.length;
        eintraege.forEach((el, i) => el.classList.toggle('aktiv', i === aktiverVorschlag));
        return;
      }
      if (event.key === 'Enter' && aktiverVorschlag >= 0) {
        event.preventDefault();
        eintraege[aktiverVorschlag].querySelector('button').click();
      }
    }

    // Übernimmt Name, Menge, Einheit, Laden und Abteilung vom letzten Mal.
    // Die Priorität bewusst NICHT: die hängt am Einkauf, nicht am Artikel --
    // Klopapier ist mal dringend und mal nicht.
    function waehleVorschlag(id) {
      const item = allItems.find(i => i.id === id);
      if (!item) return;
      // Laden vor dem Überschreiben merken: Die Karte kann ihn behalten
      // ("wie eben", siehe karteNachVorschlag in artikel.js).
      const ladenVorher = document.getElementById('item-store').value;

      document.getElementById('item-name').value = item.name;
      document.getElementById('item-menge').value = item.menge ?? '';
      if (item.einheit) document.getElementById('item-einheit').value = item.einheit;
      document.getElementById('item-store').value = item.store_id || '';
      document.getElementById('item-department').value = item.department_id || '';

      versteckeVorschlaege();
      document.getElementById('add-status').textContent = '';
      if (typeof karteNachVorschlag === 'function') karteNachVorschlag(ladenVorher);
    }

    // --- Zeilen erkennen ("2 Zwiebeln", "500 g Mehl") ------------------------
    //
    // Für Zutaten aus Skillet und dem Essensplan (siehe artikel.js). Eine Zutat je Zeile. Erkannt wird nur eine führende Zahl und ein direkt
    // folgendes Einheitenwort -- bewusst genügsam: lieber ein Artikel ohne
    // Menge als ein falsch zerlegter. "Olivenöl extra vergine" soll nicht in
    // Einzelteile zerfallen.
    const EINHEIT_WOERTER = {
      g: 'gramm', gr: 'gramm', gramm: 'gramm',
      kg: 'kilogramm', kilo: 'kilogramm', kilogramm: 'kilogramm',
      l: 'liter', liter: 'liter',
      ml: 'milliliter', milliliter: 'milliliter',
      stk: 'stueck', stueck: 'stueck', 'stück': 'stueck', st: 'stueck',
      pck: 'packung', pkg: 'packung', packung: 'packung', packungen: 'packung',
      dose: 'dose', dosen: 'dose', bund: 'bund', 'bünde': 'bund',
      glas: 'glas', 'gläser': 'glas', glaeser: 'glas',
      flasche: 'flasche', flaschen: 'flasche', becher: 'becher'
    };

    function zerlegeZeile(zeile) {
      const text = String(zeile || '').trim();
      if (!text) return null;

      const treffer = text.match(/^(\d+(?:[.,]\d+)?)\s*([A-Za-zÄÖÜäöüß]+)?\s*(.*)$/);
      if (!treffer) return { name: text, menge: null, einheit: null };

      const menge = parseFloat(treffer[1].replace(',', '.'));
      const wort = (treffer[2] || '').toLowerCase();
      const einheit = EINHEIT_WOERTER[wort] || null;
      const rest = (einheit ? treffer[3] : ((treffer[2] || '') + ' ' + treffer[3])).trim();

      // Nur eine Zahl ohne Namen ergibt keinen Artikel -- dann bleibt die
      // Zeile so stehen, wie sie getippt wurde.
      if (!rest) return { name: text, menge: null, einheit: null };
      return { name: rest, menge: menge, einheit: einheit };
    }


    let showGekauft = false;
    let gekauftAusgeblendet = 0;    // Gekauftes älter als die Frist

    function toggleGekauft() {
      showGekauft = !showGekauft;
      document.getElementById('item-list-gekauft').style.display = showGekauft ? 'block' : 'none';
      updateToggleLabel();
    }

    function updateToggleLabel() {
      const count = document.getElementById('item-list-gekauft').children.length;
      const link = document.getElementById('toggle-gekauft-link');
      link.textContent = (showGekauft ? "Gekauft ausblenden (" : "Gekauft anzeigen (") + count + ")";
      const hinweis = document.getElementById('gekauft-ausgeblendet');
      if (hinweis) {
        hinweis.textContent = gekauftAusgeblendet
          ? `Ältere Einkäufe (${gekauftAusgeblendet}) ausgeblendet, sie bleiben in den Vorschlägen.` : '';
        hinweis.style.display = showGekauft && gekauftAusgeblendet ? 'block' : 'none';
      }
    }




    // Bearbeiten öffnet dieselbe schwebende Karte wie das Anlegen (artikel.js)
    function startEdit(id) {
      oeffneBearbeitenKarte(id);
    }

    function renderItem(item) {
      const editable = item.status === 'offen';
      const nameClass = editable ? 'item-name clickable' : 'item-name';
      const nameClick = editable ? ` onclick="startEdit('${item.id}')"` : '';
      const creatorName = item.created_by ? (membersById[item.created_by] || null) : null;

      // Bewusst nur hervorheben, nicht umsortieren: die Liste folgt der
      // Abteilungsreihenfolge, also dem Laufweg durch den Laden. Den will man
      // nicht für "Klopapier zuerst" zerreissen -- gebraucht wird
      // Sichtbarkeit, nicht Reihenfolge.
      const chip = item.status === 'offen' ? prioritaetChip(item.priority) : '';
      const prioKlasse = (item.status === 'offen' && item.priority && item.priority !== 'normal')
        ? ` prio-zeile-${item.priority}` : '';

      return `
        <li class="${prioKlasse.trim()}" style="${item.status === 'gekauft' ? 'text-decoration: line-through; color: gray;' : ''}">
          <input type="checkbox" ${item.status === 'gekauft' ? 'checked' : ''}
                 onchange="toggleStatus('${item.id}', this.checked)">
          <span class="${nameClass}"${nameClick}>
            ${chip}${escapeHtml(item.name)}
            ${item.menge ? ` – ${item.menge} ${EINHEIT_LABELS[item.einheit] || item.einheit}` : ''}
            ${creatorName ? `<br><small class="store-address">hinzugefügt von ${escapeHtml(creatorName)}</small>` : ''}
          </span>
          <button onclick="deleteItem('${item.id}')">löschen</button>
        </li>
      `;
    }

    function renderGroupedByDepartment(items, storeId) {
      const ohneAbteilung = "Ohne Abteilung";
      const gruppen = {};
      items.forEach(item => {
        const depName = item.department_id ? (departmentsById[item.department_id] || "Unbekannte Abteilung") : ohneAbteilung;
        if (!gruppen[depName]) gruppen[depName] = [];
        gruppen[depName].push(item);
      });

      const store = storeId ? storesFullById[storeId] : null;
      const orderedIds = getOrderedDepartmentIds(store);
      const orderedNamen = orderedIds.map(id => departmentsById[id]).filter(name => gruppen[name]);

      const bekannteNamen = new Set(orderedNamen);
      const uebrigeNamen = Object.keys(gruppen)
        .filter(name => name !== ohneAbteilung && !bekannteNamen.has(name))
        .sort((a, b) => a.localeCompare(b));

      const depNamen = [...orderedNamen, ...uebrigeNamen];
      if (gruppen[ohneAbteilung]) depNamen.push(ohneAbteilung);

      return depNamen.map(depName => `
        <h4>${escapeHtml(depName)}</h4>
        <ul>${gruppen[depName].map(renderItem).join('')}</ul>
      `).join('');
    }

    function renderGroupedByStore(items) {
      const ohneLaden = "Ohne Laden";
      const gruppen = {};
      items.forEach(item => {
        const key = item.store_id || 'none';
        if (!gruppen[key]) {
          gruppen[key] = {
            name: item.store_id ? (storesById[item.store_id] || "Unbekannter Laden") : ohneLaden,
            items: []
          };
        }
        gruppen[key].items.push(item);
      });

      const keys = Object.keys(gruppen).sort((a, b) => {
        if (a === 'none') return 1;
        if (b === 'none') return -1;
        return gruppen[a].name.localeCompare(gruppen[b].name);
      });

      return keys.map(key => {
        const store = key === 'none' ? null : storesFullById[key];
        const logo = store ? bildUrl(store.image_path) : null;
        const umzug = key !== 'none' && allStores.length > 1 ? `
          <button type="button" class="umzug-knopf" onclick="toggleUmzug('${key}')" aria-expanded="${umzugVon === key}"
                  aria-label="Alle Artikel von ${escapeHtml(gruppen[key].name)} in einen anderen Laden verschieben">⇄ alle</button>` : '';
        return `
        <h3 class="laden-kopf" data-store="${key}">
          ${logo ? `<img class="laden-logo" src="${logo}" alt="" loading="lazy">` : ''}
          ${escapeHtml(gruppen[key].name)}
          ${umzug}
        </h3>
        ${umzugVon === key ? renderUmzugWahl(key, gruppen[key].items.length) : ''}
        ${renderGroupedByDepartment(gruppen[key].items, key === 'none' ? null : key)}
      `;
      }).join('');
    }

    async function loadItems() {
      const { data, error } = await client
        .from('shopping_items')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        console.error("Fehler beim Laden:", error);
        return;
      }

      allItems = data;
      render();
    }

    function render() {
      const offen = allItems.filter(item => item.status === 'offen');
      // Gekauftes nach dem Kaufdatum, zuletzt Gekauftes oben. Älteres als die
      // Frist wird nur ausgeblendet -- für die Vorschläge bleibt es in allItems.
      // gekauft_am setzt ein Trigger; fehlt es (sollte nicht vorkommen), gilt
      // das Anlegedatum.
      const kaufdatum = item => item.gekauft_am || item.created_at || '';
      const alleGekauft = allItems.filter(item => item.status === 'gekauft')
        .sort((a, b) => kaufdatum(b).localeCompare(kaufdatum(a)));
      const gekauft = alleGekauft.filter(item => !istAelterAlsFrist(kaufdatum(item)));
      gekauftAusgeblendet = alleGekauft.length - gekauft.length;

      document.getElementById('item-list-offen').innerHTML = renderOffen(offen);
      document.getElementById('item-list-gekauft').innerHTML = gekauft.map(renderItem).join('');
      renderLadenModus();

      updateToggleLabel();
    }

    // --- "Ich bin gerade bei …" --------------------------------------------
    //
    // Dreht die Liste vom Laden aus um: zuerst, was für diesen Laden geplant
    // ist, dann alles ohne Laden, darunter "Woanders geplant: hier
    // mitnehmen?". Nur eine andere Sortierung -- abgehakt wird wie immer.
    // Der Modus wird nicht gespeichert: beim nächsten Öffnen ist man meist
    // nicht mehr im Laden.
    //
    // Zusätzlich das Banner: Wer ohne Modus einen Artikel eines Ladens
    // abhakt, steht vermutlich gerade dort. Einmal je Laden, bis die App neu
    // geöffnet wird, und nur, wenn woanders überhaupt etwas offen ist.
    let ladenModus = null;          // store_id oder null
    let ladenWahlOffen = false;
    let ladenBanner = null;         // store_id, für den das Banner steht
    const ladenBannerGezeigt = new Set();

    function woandersOffen(storeId) {
      return allItems.filter(i => i.status === 'offen' && i.store_id && i.store_id !== storeId);
    }

    function renderOffen(offen) {
      if (!ladenModus) return renderGroupedByStore(offen);
      const hier = offen.filter(i => i.store_id === ladenModus || !i.store_id);
      const woanders = offen.filter(i => i.store_id && i.store_id !== ladenModus);
      const name = storesById[ladenModus] || 'diesem Laden';
      return (hier.length ? renderGroupedByStore(hier)
          : `<p class="store-address laden-leer">Für ${escapeHtml(name)} steht nichts auf der Liste.</p>`)
        + (woanders.length ? `
          <div class="woanders">Woanders geplant: hier mitnehmen?<small>Abhaken geht wie immer.</small></div>
          <div class="woanders-liste">${renderGroupedByStore(woanders)}</div>` : '');
    }

    // --- Alle Artikel eines Ladens verschieben ------------------------------
    //
    // Anlass: Man geht doch in einen anderen Laden als geplant. "⇄ alle" an
    // der Laden-Überschrift, Ziel antippen, fertig -- ohne Rückfrage, dafür
    // mit "Rückgängig" im Banner. Die Abteilung bleibt, sie gilt für alle Läden.
    let umzugVon = null;            // store_id, dessen Zielwahl offen ist
    let umzugRueckgaengig = null;   // { ids, von, vonName, nachName }

    function renderUmzugWahl(von, anzahl) {
      const ziele = allStores.filter(st => st.id !== von)
        .sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
      const was = anzahl === 1 ? '1 Artikel' : `${anzahl} Artikel`;
      return `
        <div class="umzug-wahl">
          <p>${was} von ${escapeHtml(storesById[von] || '')} verschieben nach:</p>
          <div class="umzug-chips">
            ${ziele.map(st => `<button type="button" onclick="verschiebeAlle('${von}', '${st.id}')">${escapeHtml(st.name)}</button>`).join('')}
            <button type="button" onclick="verschiebeAlle('${von}', 'none')">Ohne Laden</button>
            <button type="button" class="umzug-zu" onclick="toggleUmzug(null)" aria-label="Abbrechen">✕</button>
          </div>
        </div>`;
    }

    function toggleUmzug(storeId) {
      umzugVon = storeId && umzugVon !== storeId ? storeId : null;
      render();
    }

    async function verschiebeAlle(von, nach) {
      const ids = allItems.filter(i => i.status === 'offen' && i.store_id === von).map(i => i.id);
      umzugVon = null;
      if (!ids.length) { render(); return; }
      const ziel = nach === 'none' ? null : nach;
      const { error } = await client.from('shopping_items').update({ store_id: ziel }).in('id', ids);
      if (error) {
        console.error("Fehler beim Verschieben:", error);
        document.getElementById('liste-status').textContent = "Fehler: " + error.message;
        render();
        return;
      }
      umzugRueckgaengig = { ids, von, vonName: storesById[von] || '', nachName: ziel ? (storesById[ziel] || '') : 'Ohne Laden' };
      loadItems();
    }

    async function umzugZuruecknehmen() {
      const u = umzugRueckgaengig;
      if (!u) return;
      umzugRueckgaengig = null;
      const { error } = await client.from('shopping_items').update({ store_id: u.von }).in('id', u.ids);
      if (error) {
        console.error("Fehler beim Zurücknehmen:", error);
        document.getElementById('liste-status').textContent = "Fehler: " + error.message;
      }
      loadItems();
    }

    function schliesseUmzugBanner() {
      umzugRueckgaengig = null;
      renderLadenModus();
    }

    function renderLadenModus() {
      const el = document.getElementById('laden-modus');
      if (!el) return;
      if (!allStores.length) { el.innerHTML = ''; return; }
      let html = '';
      if (umzugRueckgaengig) {
        const u = umzugRueckgaengig;
        const was = u.ids.length === 1 ? '1 Artikel' : `${u.ids.length} Artikel`;
        html += `
          <div class="laden-banner umzug-banner" role="status">
            <span>${was} von ${escapeHtml(u.vonName)} ${u.nachName === 'Ohne Laden' ? 'auf <b>Ohne Laden</b>' : `zu <b>${escapeHtml(u.nachName)}</b>`} verschoben.</span>
            <button type="button" class="ja" onclick="umzugZuruecknehmen()">Rückgängig</button>
            <button type="button" class="zu" onclick="schliesseUmzugBanner()" aria-label="Hinweis schließen">✕</button>
          </div>`;
      }
      if (ladenBanner && !ladenModus) {
        const n = woandersOffen(ladenBanner).length;
        if (n) {
          html += `
            <div class="laden-banner" role="status">
              <span>Bei <b>${escapeHtml(storesById[ladenBanner] || '')}</b>? ${n === 1 ? '1 Sache ist' : n + ' Sachen sind'} woanders geplant.</span>
              <button type="button" class="ja" onclick="setzeLadenModus('${ladenBanner}')">Zeigen</button>
              <button type="button" class="zu" onclick="schliesseLadenBanner()" aria-label="Hinweis schließen">✕</button>
            </div>`;
        }
      }
      if (ladenModus) {
        html += `<button type="button" class="laden-knopf an" onclick="setzeLadenModus(null)"
                   aria-label="Modus „bei ${escapeHtml(storesById[ladenModus] || '')}“ beenden">📍 Bei ${escapeHtml(storesById[ladenModus] || 'Laden')} ✕</button>`;
      } else {
        html += `<button type="button" class="laden-knopf" onclick="toggleLadenWahl()" aria-expanded="${ladenWahlOffen}">📍 Ich bin gerade bei …${ladenWahlOffen ? ' ▴' : ''}</button>`;
        if (ladenWahlOffen) {
          const laeden = allStores.slice().sort((a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));
          html += `<div class="laden-chips">${laeden.map(st =>
            `<button type="button" onclick="setzeLadenModus('${st.id}')">${escapeHtml(st.name)}</button>`).join('')}</div>`;
        }
      }
      el.innerHTML = html;
    }

    function toggleLadenWahl() {
      ladenWahlOffen = !ladenWahlOffen;
      renderLadenModus();
    }

    function setzeLadenModus(storeId) {
      ladenModus = storeId && storesById[storeId] ? storeId : null;
      ladenWahlOffen = false;
      ladenBanner = null;
      render();
    }

    function schliesseLadenBanner() {
      ladenBanner = null;
      renderLadenModus();
    }

    async function toggleStatus(id, isChecked) {
      const item = allItems.find(i => i.id === id);
      if (isChecked && !ladenModus && item && item.store_id && !ladenBannerGezeigt.has(item.store_id)
          && woandersOffen(item.store_id).some(i => i.id !== id)) {
        ladenBannerGezeigt.add(item.store_id);
        ladenBanner = item.store_id;
      }
      const neuerStatus = isChecked ? 'gekauft' : 'offen';
      const { error } = await client
        .from('shopping_items')
        .update({ status: neuerStatus })
        .eq('id', id);

      if (error) {
        console.error("Fehler beim Ändern:", error);
        return;
      }
      loadItems();
    }

    async function deleteItem(id) {
      const item = allItems.find(i => i.id === id);
      const name = item ? item.name : "diesen Artikel";
      if (!confirm(`"${name}" wirklich löschen?`)) {
        return;
      }
      const { error } = await client
        .from('shopping_items')
        .delete()
        .eq('id', id);

      if (error) {
        console.error("Fehler beim Löschen:", error);
        return;
      }
      loadItems();
    }
