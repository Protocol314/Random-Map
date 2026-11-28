"use strict";

(() => {
  const { terrain, names, renderer, files, geography, infrastructure, heightmapImport, geojsonImport, zipImport, i18n } = globalThis.RandomMap;
  const t = i18n.translate;
  i18n.initialize();
  const element = (id) => document.getElementById(id);
  const panels = { settlement: "settlements", region: "regions", peak: "peaks" };
  const kindLabels = { capital: "수도", city: "도시", town: "소도시", village: "마을", region: "구역", peak: "봉우리" };
  const regionLabels = { country: "나라", province: "주·도", district: "시·군·구", neighborhood: "동네" };
  const geoLabels = { place: "지점", peak: "봉우리", settlement: "정착지", custom: "가상 지명", contour: "등고선",
    river: "하천", coastline: "해안선", "region-border": "행정경계", boundary: "경계", road: "도로", water: "수역", area: "구역", line: "선",
    "settlement-area": "정착지 영역", castle: "성", wall: "성곽" };
  const settlementKinds = ["capital", "city", "town", "village"];
  const mapSymbolKinds = new Set([...settlementKinds, "road", "settlement-area", "castle", "wall"]);
  const roadClassLabels = { major: "주요 도로", regular: "일반 도로", trail: "오솔길" };
  const roadClassOf = (road) => files.roadClasses.includes(road.roadClass) ? road.roadClass : "regular";
  let integer;
  let decimal;
  let distanceNumber;
  function setNumberFormat() {
    const locale = i18n.language === "en" ? "en-US" : "ko-KR";
    integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    distanceNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  }
  setNumberFormat();
  const dimensions = {
    seaLevel: "sea", relief: "relief", roughness: "roughness", peakHeight: "peak-height",
    regionCount: "region-count", settlementCount: "settlement-count", riverCount: "river-count", waterLevel: "water-level",
    roadDensity: "road-density", roadSlope: "road-slope", settlementExtent: "settlement-extent", castleCount: "castle-count", wallExtent: "wall-extent",
  };
  const infrastructureLayers = { roads: "roads", settlementAreas: "areas", fortifications: "castles" };
  const geoInfrastructureLayers = { road: "roads", "settlement-area": "settlementAreas", castle: "fortifications", wall: "fortifications" };
  const layers = { borders: "show-borders", labels: "show-labels", settlements: "show-settlements", rivers: "show-rivers", contours: "show-contours",
    roads: "show-roads", settlementAreas: "show-settlement-areas", fortifications: "show-fortifications" };
  const extentFields = { mapWidthKm: "map-width", mapHeightKm: "map-height" };
  const workspace = element("workspace");
  const worldForm = element("world-form");
  const layoutDialog = element("settlement-dialog");
  const roadTarget = element("road-target");
  const roadConnection = element("road-connection");
  const roadClassSelect = element("road-class");
  const settingsPages = document.querySelectorAll("[data-settings-page]");
  const sourcePages = document.querySelectorAll("[data-source-page]");
  const canvas2d = element("map-2d");
  const canvas3d = element("map-3d");
  let settings = files.newMapSettings(i18n.language);
  let view = files.normalizeView(files.displayDefaults);
  let source = geography.empty();
  let world;
  let autoTitle = "";
  let contourInterval = null;
  let preset = settings.preset;
  let category = "settlement";
  let selected = null;
  let layoutPlace;
  let editing = false;
  let adding = false;
  let brushGesture = null;
  const redoEdits = [];
  let listPage = 0;
  let renames = [];
  let statusTimeout;
  let statusMessage;
  let importQueue = Promise.resolve();
  const display = renderer.create(canvas2d, canvas3d, {
    onPick: selectPoint, onCameraChange: updateCompass, brushCanvas: element("map-brush"),
    onBrushStart: startBrush, onBrushMove: moveBrush, onBrushEnd: endBrush, onBrushCancel: clearBrush,
  });

  function updateCompass() {
    const heading = display.heading();
    const compass = element("map-compass");
    compass.style.setProperty("--compass-turn", `${heading}rad`);
    compass.style.setProperty("--compass-label-turn", `${-heading}rad`);
  }

  function node(tag, content, className) {
    const item = document.createElement(tag);
    if (content !== undefined) item.textContent = content;
    if (className) item.className = className;
    return item;
  }

  function feedback(message, values) {
    clearTimeout(statusTimeout);
    statusMessage = [message, values];
    element("status").textContent = t(message, values);
    statusTimeout = setTimeout(() => {
      statusMessage = null;
      element("status").textContent = "";
    }, 5000);
  }

  function pressed(selector, dataKey, value) {
    for (const button of document.querySelectorAll(selector)) {
      button.setAttribute("aria-pressed", String(button.dataset[dataKey] === value));
    }
  }

  function showWorkspacePanel(panel) {
    const active = document.activeElement;
    workspace.dataset.panel = panel;
    pressed("button[data-panel]", "panel", panel);
    if (workspace.contains(active) && !active.getClientRects().length) {
      document.querySelector(`button[data-panel="${panel}"]`)?.focus({ preventScroll: true });
    }
    if (panel === "map") display.resize();
    else if (brushGesture && !element("viewport").getClientRects().length) clearBrush();
    if (panel === "places") scrollToSelectedPlace();
  }

  function showSettingsTab(tab) {
    for (const page of settingsPages) page.hidden = page.dataset.settingsPage !== tab;
    worldForm.hidden = tab === "data";
    pressed("button[data-settings-tab]", "settingsTab", tab);
  }

  function updateInfrastructureTab() {
    const button = document.querySelector('[data-settings-tab="infrastructure"]');
    const onlyVectors = world?.sourceKind === "vectors";
    button.hidden = onlyVectors || element("scope").value === "continent";
    element("infrastructure-fields").disabled = button.hidden;
    if (button.hidden && button.getAttribute("aria-pressed") === "true") showSettingsTab(onlyVectors ? "data" : "basic");
  }

  function showSourceTab(tab) {
    for (const page of sourcePages) page.hidden = page.dataset.sourcePage !== tab;
    pressed("button[data-source-tab]", "sourceTab", tab);
  }

  function updateRanges() {
    for (const id of ["sea", "relief", "roughness"]) {
      element(`${id}-value`).value = `${element(id).value}%`;
    }
  }

  function updateExtentDefaults() {
    const size = terrain.scopeSize(element("scope").value);
    for (const [key, id] of Object.entries(extentFields)) element(id).placeholder = distanceNumber.format(size[key]);
  }

  function updateBrushSize() {
    const input = element("edit-radius");
    const radius = input.valueAsNumber * world.stats.mapWidthKm;
    const label = radius < 1 ? `${distanceNumber.format(radius * 1000)} m` : `${distanceNumber.format(radius)} km`;
    element("edit-radius-value").value = label;
    input.setAttribute("aria-valuetext", label);
  }

  const brushAspect = () => world.stats.mapWidthKm / world.stats.mapHeightKm;

  const hasNameScripts = (style) => style === "ja" || style === "zh";
  const phoneticScript = (style) => style === "zh" ? "pinyin" : "hiragana";

  function nameScriptFor(style) {
    if (!hasNameScripts(style)) return "default";
    if (view.nameScript === "hiragana" || view.nameScript === "pinyin") return phoneticScript(style);
    return view.nameScript;
  }

  const activeNameScript = () => nameScriptFor(settings.style);

  function updateNameScriptControl() {
    const style = element("style").value;
    const select = element("name-script");
    const phonetic = element("phonetic-name-script");
    element("name-script-control").hidden = !hasNameScripts(style);
    phonetic.value = phoneticScript(style);
    phonetic.textContent = t(style === "zh" ? "병음" : "히라가나");
    select.value = nameScriptFor(style);
  }

  function setDraftPreset(nextPreset, useDefaultPeak) {
    const changed = preset !== nextPreset;
    preset = nextPreset;
    const peak = element("peak-height");
    const maximum = files.peakLimit(preset);
    peak.max = maximum;
    if (changed && useDefaultPeak) peak.value = maximum;
    pressed("[data-preset]", "preset", preset);
  }

  function readSettings() {
    const draft = {
      title: element("world-name").value, seed: element("seed").value, style: element("style").value,
      scope: element("scope").value, preset, terrainEdits: settings.terrainEdits, resolution: settings.resolution,
      bathymetry: element("bathymetry").checked,
      infrastructureEdits: settings.infrastructureEdits,
      legacySeed: element("seed").value === settings.seed ? settings.legacySeed : undefined,
    };
    for (const [key, id] of Object.entries(dimensions)) draft[key] = element(id).valueAsNumber;
    for (const [key, id] of Object.entries(extentFields)) draft[key] = element(id).valueAsNumber;
    return files.normalizeSettings(draft);
  }

  function updateDraftState() {
    const draft = readSettings();
    const changed = Object.keys(files.defaults).some((key) => draft[key] !== settings[key]);
    element("generate").textContent = t(changed || source.heightmap || source.geojson ? "설정 적용" : "지도 생성");
  }

  function followsLanguageDefaults() {
    if (world.sourceKind !== "procedural" || source.labels.length || renames.length || settings.terrainEdits.length ||
        settings.title || settings.scope !== "country" || settings.style !== files.defaultNamingStyle(i18n.language)) return false;
    const draft = readSettings();
    return Object.keys(files.defaults).every((key) => draft[key] === settings[key]);
  }

  function writeSettings() {
    element("world-name").value = settings.title;
    element("seed").value = settings.seed;
    element("legacy-seed-note").hidden = !settings.legacySeed;
    element("style").value = settings.style;
    element("scope").value = settings.scope;
    setDraftPreset(settings.preset, false);
    for (const [key, id] of Object.entries(dimensions)) element(id).value = settings[key];
    for (const [key, id] of Object.entries(extentFields)) element(id).value = settings[key] ?? "";
    element("bathymetry").checked = settings.bathymetry;
    updateExtentDefaults();
    updateInfrastructureTab();
    updateNameScriptControl();
    updateRanges();
    updateDraftState();
  }

  function showsGenerated() {
    return world.sourceKind !== "vectors" && (world.sourceKind !== "elevation" || view.generated);
  }

  function showsVoxels() {
    return view.mode === "3d" && view.terrainStyle === "voxel" && world.sourceKind !== "vectors";
  }

  function updateVoxelControls() {
    const visible = showsVoxels();
    element("voxel-settings").hidden = !visible;
    element("obj-export-label").textContent = t(visible ? "복셀 지형" : "3D 지형 메시");
    if (!visible) return;
    const voxel = renderer.voxelSettings(world, { ...view, detail: settings.resolution });
    for (const [id, value, min, max] of [
      ["voxel-block-size", voxel.blockSize, voxel.minBlockSize, voxel.maxBlockSize],
      ["voxel-layer-height", voxel.layerHeight, voxel.minLayerHeight, voxel.maxLayerHeight],
    ]) {
      const input = element(id);
      input.min = min;
      input.max = max;
      input.value = Math.max(min, Math.min(max, Number(value.toPrecision(7))));
    }
  }

  function updateView() {
    const onlyVectors = world?.sourceKind === "vectors";
    const showGenerated = showsGenerated();
    const showGeoCategory = Boolean(source.geojson || source.labels.length);
    canvas2d.hidden = view.mode !== "2d";
    canvas3d.hidden = view.mode !== "3d";
    element("terrain-scale-switch").hidden = view.mode !== "3d";
    pressed("[data-terrain-scale]", "terrainScale", view.terrainScale);
    element("terrain-style-control").hidden = view.mode !== "3d" || onlyVectors;
    pressed("[data-terrain-style]", "terrainStyle", view.terrainStyle);
    updateNameScriptControl();
    updateVoxelControls();
    for (const [key, id] of Object.entries(layers)) element(id).checked = view[key];
    element("palette").value = view.palette;
    element("contour-interval").value = view.contourInterval;
    element("exaggeration").value = view.terrainScale === "original" ? 1 : view.exaggeration;
    element("exaggeration").disabled = view.mode !== "3d" || view.terrainScale === "original";
    element("viewport-size").value = view.viewportSize;
    element("viewport").dataset.size = view.viewportSize;
    element("map-resolution").value = settings.resolution;
    updateBrushSize();
    element("show-geo").checked = view.geo;
    element("show-generated").checked = view.generated;
    element("generated-layer").hidden = world.sourceKind !== "elevation";
    element("show-imported-contours").checked = view.importedContours;
    element("contour-style").value = view.contourStyle;
    element("geo-layer").hidden = !source.geojson;
    element("imported-contour-layer").hidden = !source.geojson?.features.some((feature) => feature.kind === "contour");
    element("geo-category").hidden = !showGeoCategory && showGenerated;
    element("contour-interval").disabled = onlyVectors;
    element(layers.contours).closest(".layer").hidden = onlyVectors;
    for (const key of ["borders", "settlements", "rivers"]) element(layers[key]).closest(".layer").hidden = !showGenerated;
    const importedLayers = view.geo ? new Set(world.geo.labels.map((place) => geoInfrastructureLayers[place.kind])) : null;
    for (const [key, feature] of Object.entries(infrastructureLayers)) {
      const generated = showGenerated && world.infrastructure?.[feature].length;
      element(layers[key]).closest(".layer").hidden = !generated && !importedLayers?.has(key);
    }
    for (const key of ["settlement", "region", "peak"]) document.querySelector(`[data-category="${key}"]`).hidden = !showGenerated;
    pressed("[data-mode]", "mode", view.mode);
    element("edit-terrain").setAttribute("aria-pressed", String(editing));
    element("add-place").setAttribute("aria-pressed", String(adding));
    element("edit-terrain").disabled = onlyVectors;
    element("edit-tools").hidden = !editing;
    element("add-place-tools").hidden = !adding;
    updateEditHistory();
    element("viewport").classList.toggle("is-editing", editing || adding);
    updateHint();
  }

  function updateHint() {
    const place = selected && findPlace(selected.type, selected.id);
    element("view-hint").hidden = editing || adding;
    element("view-hint").textContent = place ? placeName(selected.type, place) : t("왼쪽 드래그 회전 · 오른쪽 드래그 이동 · 휠 확대·축소");
  }

  function updateHeader() {
    element("scope-label").textContent = t(files.scopes[settings.scope]);
    element("type-label").textContent = t(source.heightmap ? "실제 지형" : source.geojson ? "GeoJSON" : files.presets[settings.preset]);
    element("style-label").textContent = t(names.labels[settings.style]);
    const { mapWidthKm, mapHeightKm } = world.stats;
    element("map-extent").textContent = `${distanceNumber.format(mapWidthKm)} × ${distanceNumber.format(mapHeightKm)} km`;
    const generatedTitle = !settings.title && world.generatedTitle?.name === autoTitle
      ? i18n.placeName(world.generatedTitle, activeNameScript()) : autoTitle;
    const title = settings.title || generatedTitle;
    const exampleTitle = source.heightmap && Object.values(globalThis.RandomMap.examples || {}).some((sample) => sample.title === title);
    element("map-title").textContent = exampleTitle ? t(title) : title;
    const hasElevation = world.sourceKind !== "vectors";
    element("land-stat").textContent = hasElevation ? `${decimal.format(world.stats.landPercent)}%` : "-";
    element("elevation-stat").textContent = hasElevation ? `${integer.format(world.stats.maxElevation)} m` : "-";
  }

  function mapSymbol(kind, inLegend, roadClass) {
    const canvas = node("canvas", undefined, inLegend ? "legend-symbol" : "place-map-symbol");
    const width = inLegend ? 26 : 20;
    const height = 18;
    const scale = Math.min(3, Math.max(1, window.devicePixelRatio));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    ctx.scale(canvas.width / width, canvas.height / height);
    renderer.drawMapSymbol(ctx, kind, width / 2, height / 2, inLegend ? view.palette : "atlas", roadClass);
    return canvas;
  }

  function legend() {
    const legendBox = element("legend");
    legendBox.dataset.palette = view.palette;
    const generated = showsGenerated();
    const imported = view.geo ? world.geo.labels : [];
    const ranks = new Set(generated && view.settlements ? world.settlements.map((place) => place.kind) : []);
    for (const place of imported) if (place.kind === "settlement" && place.placeType) ranks.add(place.placeType);
    const items = settlementKinds.filter((kind) => ranks.has(kind)).map((kind) => [kind, kindLabels[kind]]);
    const layout = generated ? world.infrastructure : null;
    if (view.roads) {
      const classes = new Set(layout?.roads.map(roadClassOf));
      for (const place of imported) if (place.kind === "road") classes.add(roadClassOf(place));
      for (const roadClass of files.roadClasses) {
        if (classes.has(roadClass)) items.push(["road", roadClassLabels[roadClass], undefined, roadClass]);
      }
    }
    const facilities = {
      "settlement-area": layout?.areas.length,
      castle: layout?.castles.length,
      wall: layout?.castles.some((castle) => castle.wall.length > 1),
    };
    for (const [kind, available] of Object.entries(facilities)) {
      if (view[geoInfrastructureLayers[kind]] && (available || imported.some((place) => place.kind === kind))) {
        items.push([kind, geoLabels[kind]]);
      }
    }
    if (world.sourceKind !== "vectors") {
      items.push(...(view.palette === "topographic"
        ? [["sea", "수역"], ["lowland", "저지대"], ["highland", "고지대"], ["rock", "산지"], ["snow", "최고지대"]]
        : [["sea", "수역"], ["lowland", "초지"], ["forest", "숲"], ["sand", "모래·사막"], ["rock", "암릉"], ["snow", "설원"]]));
    }
    if (view.rivers && showsGenerated()) items.push(["river", "하천"]);
    if (view.contours && world.sourceKind !== "vectors") items.push(["contour", "등고선 {height} m", { height: world.contours.interval ?? view.contourInterval }]);
    if (view.geo && source.geojson) items.push(["vector", "GeoJSON"]);
    if (view.geo && view.importedContours && !element("imported-contour-layer").hidden) items.push(["contour", "원본 등고선"]);
    if (source.labels.length) items.push(["custom", "가상 지명"]);
    legendBox.replaceChildren(...items.map(([kind, text, values, roadClass]) => {
      const key = node("span", undefined, "legend-item");
      const symbol = mapSymbolKinds.has(kind) ? mapSymbol(kind, true, roadClass) : node("i", undefined, `legend-swatch ${kind}`);
      key.append(symbol, document.createTextNode(t(text, values)));
      return key;
    }));
  }

  function ensureContours() {
    if (contourInterval === view.contourInterval) return;
    world.contours = terrain.contours(world, view.contourInterval);
    contourInterval = view.contourInterval;
  }

  function draw() {
    if (!world) return;
    if (view.contours) ensureContours();
    display.render(world, {
      ...view, detail: settings.resolution, language: i18n.language, nameScript: activeNameScript(),
      generated: showsGenerated(), selected, editing,
      brushRadius: editing ? element("edit-radius").valueAsNumber : 0, brushAspect: brushAspect(),
    });
    updateCompass();
  }

  function refreshView() {
    updateView();
    draw();
    legend();
  }

  function findPlace(type, id, map = world) {
    const places = type === "geo" ? map?.geo?.labels : map?.[panels[type]];
    return places?.find((item) => item.id === id);
  }

  function placeLabel(type, item) {
    if (type === "geo" && item.kind === "settlement" && item.placeType) return t(kindLabels[item.placeType]);
    if (type === "geo" && item.kind === "road") return t(roadClassLabels[roadClassOf(item)]);
    if (type === "geo") return t(geoLabels[item.kind] || geoLabels[item.geometry === "point" ? "place" : "area"]);
    if (type === "region") return t(regionLabels[item.kind] || kindLabels.region);
    return t(kindLabels[type === "settlement" ? item.kind : type]);
  }

  function placeName(type, item) {
    const name = i18n.placeName(item, activeNameScript());
    if (name) return name;
    const label = placeLabel(type, item);
    return item.kind === "contour" && Number.isFinite(item.level) ? `${label} ${integer.format(item.level)} m` : `${label} ${item.id + 1}`;
  }

  function renderList() {
    pressed("[data-category]", "category", category);
    const q = element("place-search").value.trim().toLocaleLowerCase();
    const type = category;
    const places = type === "geo" ? world.geo.labels : world[panels[type]];
    const items = places.filter((place) =>
      !q || [placeName(type, place), place.name, place.nameEn, place.nativeName, place.hiragana, place.pinyin]
        .some((name) => name?.toLocaleLowerCase().includes(q)));
    const list = element("place-list");
    const pagination = element("list-pages");
    const pageSize = 40;
    const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
    listPage = Math.min(listPage, pageCount - 1);
    pagination.hidden = pageCount === 1;
    pagination.replaceChildren();
    if (pageCount > 1) {
      function pageButton(label, shift, disabled) {
        const button = node("button", label, "text-button");
        button.type = "button";
        button.disabled = disabled;
        button.addEventListener("click", () => {
          listPage += shift;
          renderList();
          list.scrollTop = 0;
          pagination.querySelector(`button[data-shift="${shift}"]:not(:disabled)`)?.focus();
        });
        button.dataset.shift = shift;
        return button;
      }
      pagination.append(pageButton(t("이전"), -1, listPage === 0),
        node("span", `${listPage + 1} / ${pageCount}`), pageButton(t("다음"), 1, listPage === pageCount - 1));
    }
    if (!items.length) {
      list.replaceChildren(node("p", t(q ? "검색 조건과 일치하는 지명이 없습니다." : "이 지도에는 해당 지명이 없습니다."), "empty-list"));
      return;
    }
    const page = items.slice(listPage * pageSize, (listPage + 1) * pageSize);
    list.replaceChildren(...page.map((place, index) => {
      const row = node("button", undefined, "place-row");
      const marker = type === "geo" && place.kind === "settlement" ? place.placeType : place.kind;
      const kind = type === "settlement" || marker === "custom" ? marker : type;
      const symbol = mapSymbolKinds.has(marker) ? mapSymbol(marker, false, place.roadClass) : node("span", undefined, `place-symbol ${kind}`);
      row.type = "button";
      row.setAttribute("aria-pressed", String(selected?.type === type && selected.id === place.id));
      row.append(symbol, node("strong", placeName(type, place)), node("small", placeLabel(type, place)));
      row.addEventListener("click", () => {
        selectPlace(type, place.id);
        list.children[index]?.focus({ preventScroll: true });
      });
      return row;
    }));
  }

  function renderDetail() {
    const box = element("place-detail");
    const item = selected && findPlace(selected.type, selected.id);
    box.hidden = !item;
    box.replaceChildren();
    if (!item) return;

    const { type, id } = selected;
    const data = [];
    if (item.population !== undefined) data.push(["인구", t("{count}명", { count: integer.format(item.population) })]);
    if (item.area !== undefined) data.push(["면적", `${decimal.format(item.area)} km²`]);
    if (item.elevation !== undefined) data.push(["고도", `${integer.format(item.elevation)} m`]);
    if (Number.isFinite(item.level)) data.push(["고도", `${decimal.format(item.level)} m`]);
    else if (Number.isFinite(item.z)) data.push(["고도", `${decimal.format(item.z)} m`]);
    if (item.regionId !== undefined) {
      const region = findPlace("region", item.regionId);
      if (region) data.push(["소속 구역", placeName("region", region)]);
    }
    data.push(["지도 좌표", `${decimal.format(item.x * world.stats.mapWidthKm)}, ${decimal.format(item.y * world.stats.mapHeightKm)} km`]);
    const list = node("dl");
    for (const [label, value] of data) {
      if (value) list.append(node("dt", t(label)), node("dd", value));
    }

    const form = node("form", undefined, "detail-name");
    const nameField = node("input");
    nameField.id = "detail-name";
    nameField.maxLength = 64;
    const originalName = i18n.placeName(item, activeNameScript());
    nameField.value = originalName;
    nameField.required = type !== "geo" || item.kind === "custom";
    const label = node("label", t("지명 편집"));
    label.htmlFor = nameField.id;
    form.append(label, nameField);
    let levelField;
    if (item.kind === "contour") {
      levelField = node("input");
      levelField.id = "detail-level";
      levelField.type = "number";
      levelField.min = -12000;
      levelField.max = 12000;
      levelField.step = "any";
      levelField.value = item.level ?? "";
      const levelLabel = node("label", t("등고선 고도 (m)"));
      levelLabel.htmlFor = levelField.id;
      form.append(levelLabel, levelField);
    }
    const save = node("button", t(item.kind === "contour" ? "등고선 적용" : "지명 적용"), "text-button");
    save.type = "submit";
    form.append(save);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const value = files.safeText(nameField.value);
      if (!value && nameField.required) {
        feedback("지명을 입력하세요.");
        nameField.focus();
        return;
      }
      const level = levelField ? (levelField.value === "" ? null : levelField.valueAsNumber) : undefined;
      const nameChanged = value !== originalName;
      if (!nameChanged && (!levelField || level === item.level)) return;
      if (item.kind === "custom") {
        const marker = source.labels.find((entry) => `label-${entry.id}` === id);
        marker.name = value;
        geography.attach(world, source);
      } else if (type === "geo") {
        source.geoEdits = source.geoEdits.filter((entry) => entry.id !== id);
        source.geoEdits.push({ id, name: nameChanged ? value : item.name, level });
        geography.attach(world, source);
      } else {
        renameGenerated(item, value);
        renames = renames.filter((entry) => entry.type !== type || entry.id !== id);
        renames.push({ type, id, name: value });
      }
      renderList();
      renderDetail();
      element("detail-name").focus();
      updateHint();
      draw();
      feedback(item.kind === "contour" ? "등고선을 수정했습니다." : "지명을 수정했습니다.");
    });
    const typeLabel = placeLabel(type, item);
    const subtitle = item.nativeName && item.nativeName !== originalName ? `${typeLabel} · ${item.nativeName}` : typeLabel;
    box.append(node("h3", placeName(type, item)), node("p", subtitle));
    if (type === "settlement" && world.scope !== "continent" && showsGenerated()) {
      const layout = node("button", t("배치 편집"), "text-button settlement-layout-button");
      layout.type = "button";
      layout.addEventListener("click", () => openSettlementLayout(item));
      box.append(layout);
    }
    box.append(list, form);
    if (item.kind === "custom") {
      const remove = node("button", t("가상 지명 삭제"), "text-button remove-label");
      remove.type = "button";
      remove.addEventListener("click", () => {
        source.labels = source.labels.filter((entry) => `label-${entry.id}` !== id);
        geography.attach(world, source);
        if (!source.labels.length && !source.geojson) category = geography.targetType(world);
        selectPlace(category, null);
        refreshView();
      });
      box.append(remove);
    }
  }

  function roadPair() {
    if (!layoutPlace || !roadTarget.value) return null;
    const id = Number(roadTarget.value);
    return { a: Math.min(layoutPlace.id, id), b: Math.max(layoutPlace.id, id) };
  }

  function matchesRoad(road, pair) {
    return road.a === pair.a && road.b === pair.b;
  }

  function findRoad(pair) {
    return pair && world.infrastructure.roads.find((road) => matchesRoad(road, pair));
  }

  function updateRoadClassControl(road = findRoad(roadPair())) {
    const rule = roadConnection.value;
    roadClassSelect.disabled = roadConnection.disabled || rule === "off" || (rule === "auto" && !road);
  }

  function updateRoadConnection() {
    const pair = roadPair();
    const override = pair && settings.infrastructureEdits.connections.find((road) => matchesRoad(road, pair));
    const road = findRoad(pair);
    roadConnection.disabled = !pair;
    roadConnection.value = override?.enabled === undefined ? "auto" : override.enabled ? "on" : "off";
    roadClassSelect.value = override?.roadClass ?? "auto";
    updateRoadClassControl(road);
    element("road-connection-status").textContent = road
      ? t("현재 도로 · {kind}", { kind: t(roadClassLabels[roadClassOf(road)]) })
      : pair ? t("연결된 도로가 없습니다.") : "";
    element("settlement-dialog-error").hidden = true;
  }

  function openSettlementLayout(item) {
    layoutPlace = item;
    const edit = settings.infrastructureEdits.settlements.find((entry) => entry.id === item.id);
    element("settlement-dialog-name").textContent = placeName("settlement", item);
    const radiusLimit = infrastructure.maxRadiusKm(world);
    for (const [id, value] of [["settlement-radius", edit?.radiusKm], ["settlement-wall-radius", edit?.wallRadiusKm]]) {
      const input = element(id);
      input.max = radiusLimit;
      input.value = value === undefined ? "" : Math.min(value, radiusLimit);
    }
    element("settlement-castle").value = edit?.castle === undefined ? "auto" : edit.castle ? "on" : "off";
    const prompt = node("option", t("정착지를 선택하세요"));
    prompt.value = "";
    roadTarget.replaceChildren(prompt);
    const connected = node("optgroup");
    const other = node("optgroup");
    connected.label = t("연결된 정착지");
    other.label = t("다른 정착지");
    const neighbors = new Set();
    for (const road of world.infrastructure.roads) {
      if (road.a === item.id) neighbors.add(road.b);
      if (road.b === item.id) neighbors.add(road.a);
    }
    for (const place of world.settlements) {
      if (place.id === item.id) continue;
      const option = node("option", placeName("settlement", place));
      option.value = place.id;
      const group = neighbors.has(place.id) ? connected : other;
      group.append(option);
    }
    for (const group of [connected, other]) if (group.childElementCount) roadTarget.append(group);
    updateRoadConnection();
    layoutDialog.showModal();
  }

  function layoutError(key, values) {
    const error = element("settlement-dialog-error");
    error.textContent = t(key, values);
    error.hidden = false;
  }

  roadTarget.addEventListener("change", updateRoadConnection);
  roadConnection.addEventListener("change", () => {
    updateRoadClassControl();
    element("settlement-dialog-error").hidden = true;
  });
  element("settlement-dialog-close").addEventListener("click", () => layoutDialog.close());
  element("settlement-layout-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!layoutDialog.open || !layoutPlace) return;
    const id = layoutPlace.id;
    if (layoutPlace !== findPlace("settlement", id)) {
      layoutDialog.close();
      return;
    }
    const { connections, settlements } = settings.infrastructureEdits;
    const nextSettlements = settlements.filter((entry) => entry.id !== id);
    const radiusKm = element("settlement-radius").valueAsNumber;
    const wallRadiusKm = element("settlement-wall-radius").valueAsNumber;
    const castle = element("settlement-castle").value;
    if (Number.isFinite(radiusKm) || Number.isFinite(wallRadiusKm) || castle !== "auto") {
      nextSettlements.push({ id, radiusKm, wallRadiusKm, castle: castle === "auto" ? undefined : castle === "on" });
    }
    const pair = roadPair();
    const rule = roadConnection.value;
    const roadClass = roadClassSelect.value;
    const nextConnections = pair ? connections.filter((road) => !matchesRoad(road, pair)) : connections;
    if (pair && (rule !== "auto" || files.roadClasses.includes(roadClass))) {
      const edit = { ...pair };
      if (rule !== "auto") edit.enabled = rule === "on";
      if (files.roadClasses.includes(roadClass)) edit.roadClass = roadClass;
      nextConnections.push(edit);
    }
    if (nextConnections.length > files.infrastructureLimits.connections) {
      layoutError("도로 연결은 최대 {count}개까지 지정할 수 있습니다.", { count: files.infrastructureLimits.connections });
      return;
    }
    const nextSettings = files.normalizeSettings({
      ...settings, infrastructureEdits: { connections: nextConnections, settlements: nextSettlements },
    });
    const nextLayout = infrastructure.generate(world, nextSettings);
    if (pair && rule === "on" && !nextLayout.roads.some((road) => matchesRoad(road, pair))) {
      layoutError("두 정착지를 육로로 연결할 수 없습니다.");
      return;
    }
    settings = nextSettings;
    world.infrastructure = nextLayout;
    layoutDialog.close();
    refreshView();
    feedback("정착지 배치를 적용했습니다.");
  });

  function scrollToSelectedPlace() {
    const list = element("place-list");
    const row = list.querySelector('[aria-pressed="true"]');
    if (!row || !list.clientHeight) return;
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  }

  function selectPlace(type, id, fromMap = false) {
    const place = findPlace(type, id);
    selected = place ? { type, id } : null;
    if (place && category !== type) {
      category = type;
      listPage = 0;
    }
    if (fromMap) {
      element("place-search").value = "";
      if (type === "geo" && place) listPage = Math.floor(world.geo.labels.indexOf(place) / 40);
    }
    renderList();
    renderDetail();
    updateHint();
    draw();
    if (fromMap && place) scrollToSelectedPlace();
  }

  function updateEditHistory() {
    element("undo-edit").disabled = Boolean(brushGesture) || settings.terrainEdits.length === 0;
    element("redo-edit").disabled = Boolean(brushGesture) || redoEdits.length === 0;
  }

  function brushOptions() {
    return {
      radius: element("edit-radius").valueAsNumber,
      delta: Number(element("edit-delta").value),
      brushAspect: brushAspect(),
    };
  }

  function canEditTerrain() {
    if (settings.terrainEdits.length < terrain.editLimits.operations) return true;
    feedback("한 지도에서 지형을 최대 {count}번 수정할 수 있습니다.", { count: terrain.editLimits.operations });
    return false;
  }

  function commitTerrainEdit(edit) {
    const terrainEdits = [...settings.terrainEdits, edit];
    if (!buildWorld({ ...settings, terrainEdits })) return;
    redoEdits.length = 0;
    updateEditHistory();
    if (world.stats.terrainEditScale < 1) feedback("육지와 바다가 모두 남도록 변경 폭을 조정했습니다.");
    else feedback("지형 수정 {count}회 적용", { count: terrainEdits.length });
  }

  function startBrush(point) {
    if (!editing || brushGesture || !point || !canEditTerrain()) return false;
    const path = [point];
    const edit = { ...brushOptions(), paths: [path] };
    brushGesture = { edit, path, pointCount: 1, full: false };
    updateEditHistory();
    display.previewBrush(edit);
    return true;
  }

  // Simplify long strokes without losing run endpoints.
  function simplifyBrush({ paths, brushAspect }) {
    let nearest = Infinity;
    let shortestPath;
    let shortestIndex;
    for (const path of paths) {
      for (let i = 1; i < path.length - 1; i++) {
        const start = path[i - 1];
        const point = path[i];
        const end = path[i + 1];
        const dx = end.x - start.x;
        const dy = (end.y - start.y) / brushAspect;
        const x = point.x - start.x;
        const y = (point.y - start.y) / brushAspect;
        const length = dx * dx + dy * dy;
        const fraction = length ? Math.max(0, Math.min(1, (x * dx + y * dy) / length)) : 0;
        const error = (x - dx * fraction) ** 2 + (y - dy * fraction) ** 2;
        if (error < nearest) {
          nearest = error;
          shortestPath = path;
          shortestIndex = i;
        }
      }
    }
    if (!shortestPath) return false;
    shortestPath.splice(shortestIndex, 1);
    return true;
  }

  function moveBrush(point) {
    if (!brushGesture) return;
    if (!point) {
      brushGesture.path = null;
      return;
    }
    const { edit, path, pointCount } = brushGesture;
    const last = path?.at(-1);
    if (last && last.x === point.x && last.y === point.y) return;
    if (pointCount === terrain.editLimits.strokePoints) {
      if (!simplifyBrush(edit)) {
        if (!brushGesture.full) feedback("브러시 기록이 가득 찼습니다. 마우스를 놓은 뒤 계속 편집하세요.");
        brushGesture.full = true;
        return;
      }
      brushGesture.pointCount--;
    }
    if (!path) {
      brushGesture.path = [];
      edit.paths.push(brushGesture.path);
    }
    brushGesture.path.push(point);
    brushGesture.pointCount++;
    display.previewBrush(edit);
  }

  function clearBrush() {
    if (!brushGesture) return;
    brushGesture = null;
    display.previewBrush(null);
    updateEditHistory();
  }

  function endBrush(point) {
    if (!brushGesture) return;
    moveBrush(point);
    const { edit } = brushGesture;
    clearBrush();
    commitTerrainEdit(edit);
  }

  function changeEditHistory(redo) {
    const active = settings.terrainEdits;
    const edit = (redo ? redoEdits : active).at(-1);
    if (brushGesture || !edit) return false;
    const terrainEdits = redo ? [...active, edit] : active.slice(0, -1);
    if (buildWorld({ ...settings, terrainEdits })) {
      if (redo) redoEdits.pop();
      else redoEdits.push(edit);
      updateEditHistory();
      feedback(redo ? "마지막 지형 수정을 다시 실행했습니다." : "마지막 지형 수정을 취소했습니다.");
    }
    return true;
  }

  function selectPoint(point) {
    if (!world) return;
    if (!point) {
      if (!editing && !adding) selectPlace(category, null);
      return;
    }
    if (adding) {
      if (source.labels.length >= geography.limits.labels) {
        feedback("가상 지명을 최대 128개까지 추가할 수 있습니다.");
        return;
      }
      const used = new Set(source.labels.map((label) => label.id));
      let id = 1;
      while (used.has(id)) id++;
      const field = element("new-place-name");
      const name = files.safeText(field.value) || t("새 지명 {id}", { id });
      source.labels.push({ ...point, id, name });
      field.value = "";
      adding = false;
      geography.attach(world, source);
      refreshView();
      selectPlace("geo", `label-${id}`, true);
      feedback("{name} 지명을 추가했습니다.", { name });
      return;
    }
    if (editing) {
      if (canEditTerrain()) commitTerrainEdit({ ...point, ...brushOptions() });
      return;
    }

    const span = Math.min(6, Math.max(0.16, world.stats.mapHeightKm / world.stats.mapWidthKm));
    const nearest = (items, limit) => {
      let result = null;
      let distance = limit;
      for (const item of items) {
        const metric = Math.hypot(item.x - point.x, (item.y - point.y) * span);
        if (metric < distance) {
          result = item;
          distance = metric;
        }
      }
      return result;
    };
    const imported = nearest(world.geo.labels.filter((place) => place.kind === "custom" || (view.geo &&
      (view.importedContours || place.kind !== "contour") && view[geoInfrastructureLayers[place.kind]] !== false)), 0.02);
    const showGenerated = showsGenerated();
    const settlement = showGenerated && (view.settlements ? nearest(world.settlements, 0.018)
      : view.fortifications && nearest(world.infrastructure.castles, 0.018));
    const peak = showGenerated && view.labels && nearest(world.peaks, 0.018);
    if (imported) selectPlace("geo", imported.id, true);
    else if (settlement) selectPlace("settlement", settlement.id, true);
    else if (peak) selectPlace("peak", peak.id, true);
    else if (showGenerated) {
      const x = Math.round(point.x * (world.width - 1));
      const y = Math.round(point.y * (world.height - 1));
      selectPlace("region", world.regionIds[y * world.width + x], true);
    } else {
      selectPlace("geo", null, true);
    }
  }

  function renameGenerated(place, name) {
    place.name = name;
    place.nativeName = "";
    place.hiragana = "";
    place.pinyin = "";
  }

  function buildWorld(nextSettings, nextRenames = renames, preserveSelection = true, nextSource = source) {
    let nextWorld;
    let title;
    try {
      ({ world: nextWorld, title } = geography.generate(nextSettings, nextSource));
      for (const entry of nextRenames) {
        const place = findPlace(entry.type, entry.id, nextWorld);
        if (place) renameGenerated(place, entry.name);
      }
    } catch {
      feedback("지도를 생성할 수 없습니다. 설정을 확인하고 다시 시도하세요.");
      return false;
    }
    clearBrush();
    if (!preserveSelection) redoEdits.length = 0;
    world = nextWorld;
    source = nextSource;
    world.contours = [];
    autoTitle = title;
    settings = nextSettings;
    if (hasNameScripts(settings.style)) view.nameScript = activeNameScript();
    renames = nextRenames;
    contourInterval = null;
    if (!preserveSelection || (selected && !findPlace(selected.type, selected.id))) selected = null;
    const showGenerated = showsGenerated();
    if (!showGenerated && selected?.type !== "geo") selected = null;
    if (!showGenerated || (category === "geo" && !source.geojson && !source.labels.length)) {
      category = showGenerated ? geography.targetType(world) : "geo";
      listPage = 0;
    }
    if (world.sourceKind === "vectors") editing = false;
    updateHeader();
    renderSources();
    refreshView();
    renderList();
    renderDetail();
    return true;
  }

  function applyDraft() {
    const draft = readSettings();
    const sameSeed = draft.seed === settings.seed;
    const sameWorld = sameSeed && draft.preset === settings.preset && draft.scope === settings.scope;
    const nextRenames = sameWorld ? renames : [];
    const isImported = source.heightmap || source.geojson;
    if (!sameSeed && !isImported) draft.terrainEdits = [];
    if (!sameWorld) draft.infrastructureEdits = { connections: [], settlements: [] };
    const nextSource = !sameWorld && !isImported ? { ...source, labels: [] } : source;
    if (!buildWorld(draft, nextRenames, sameWorld, nextSource)) return;
    writeSettings();
    showWorkspacePanel("map");
    display.resetCamera();
    feedback("지도를 생성했습니다.");
  }

  function exportMap(kind) {
    const title = settings.title || autoTitle;
    if (kind === "image" || (kind === "mesh" && showsVoxels())) {
      showWorkspacePanel("map");
      draw();
    }
    if (kind === "project") return [files.project(settings, view, renames, source), "json"];
    if (kind === "heightmap") return [files.heightmap(world), "height.png"];
    if (kind === "mesh") {
      if (showsVoxels()) {
        const geometry = display.voxelGeometry();
        if (!geometry) throw new Error("The voxel geometry is unavailable.");
        return [files.voxelObj(geometry), "voxel.obj"];
      }
      return [files.mesh(world), "obj"];
    }
    if (kind === "vectors") {
      ensureContours();
      return [files.vectors(world, title, world.contours.interval ?? view.contourInterval, showsGenerated()), "geojson"];
    }
    const canvas = view.mode === "2d" ? canvas2d : canvas3d;
    const subtitle = `${t(files.scopes[settings.scope])} · ${element("type-label").textContent} · ${t(names.labels[settings.style])}`;
    return [files.canvasImage(canvas, element("map-title").textContent, subtitle, display.heading()), "png"];
  }

  for (const button of document.querySelectorAll("button[data-panel]")) {
    button.addEventListener("click", () => showWorkspacePanel(button.dataset.panel));
  }
  for (const button of document.querySelectorAll("button[data-settings-tab]")) {
    button.addEventListener("click", () => showSettingsTab(button.dataset.settingsTab));
  }
  for (const button of document.querySelectorAll("button[data-source-tab]")) {
    button.addEventListener("click", () => showSourceTab(button.dataset.sourceTab));
  }
  worldForm.addEventListener("invalid", (event) => {
    const invalid = worldForm.querySelector("input:invalid, select:invalid");
    const tab = event.target.closest("[data-settings-page]")?.dataset.settingsPage;
    if (event.target === invalid && tab) showSettingsTab(tab);
  }, true);
  worldForm.addEventListener("submit", (event) => {
    event.preventDefault();
    applyDraft();
  });
  worldForm.addEventListener("input", (event) => {
    if (event.target.id === "name-script") return;
    const fromSeed = files.presetForSeed(element("seed").value);
    if (fromSeed) setDraftPreset(fromSeed, true);
    if (event.target.id === "scope") {
      updateExtentDefaults();
      updateInfrastructureTab();
    }
    updateNameScriptControl();
    updateRanges();
    updateDraftState();
  });
  element("new-map").addEventListener("click", () => {
    queueImport(() => {
      if (!openMap({
        settings: files.newMapSettings(i18n.language),
        view: files.normalizeView(),
        source: geography.empty(),
        renames: [],
      }, "settlement")) return;
      showSettingsTab("basic");
      showSourceTab("files");
      element("height-encoding").selectedIndex = 0;
      for (const id of ["height-min", "height-max"]) element(id).value = element(id).defaultValue;
      updateImportOptions();
      feedback("새 지도를 시작했습니다.");
    });
  });
  element("random-seed").addEventListener("click", () => {
    element("seed").value = files.randomSeed(preset);
    if (worldForm.reportValidity()) applyDraft();
  });
  for (const button of document.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      setDraftPreset(button.dataset.preset, true);
      const current = element("seed").value;
      element("seed").value = files.presetForSeed(current) ? `${files.prefixes[preset]}-${current.slice(-8)}` : files.randomSeed(preset);
      updateDraftState();
    });
  }
  element("name-script").addEventListener("change", () => {
    view.nameScript = element("name-script").value;
    updateHeader();
    renderList();
    renderDetail();
    updateHint();
    draw();
  });
  element("map-compass").addEventListener("click", display.northUp);
  for (const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click", () => {
      view.mode = button.dataset.mode;
      if (view.mode === "3d") {
        clearBrush();
        editing = adding = false;
      }
      refreshView();
    });
  }
  for (const button of document.querySelectorAll("[data-terrain-scale]")) {
    button.addEventListener("click", () => {
      view.terrainScale = button.dataset.terrainScale;
      refreshView();
    });
  }
  for (const [key, id] of Object.entries(layers)) {
    element(id).addEventListener("change", () => {
      view[key] = element(id).checked;
      refreshView();
    });
  }
  element("palette").addEventListener("change", () => {
    view.palette = element("palette").value;
    refreshView();
  });
  for (const button of document.querySelectorAll("[data-terrain-style]")) {
    button.addEventListener("click", () => {
      view.terrainStyle = button.dataset.terrainStyle;
      refreshView();
    });
  }
  element("voxel-settings").addEventListener("submit", (event) => {
    event.preventDefault();
    view = files.normalizeView({
      ...view,
      voxelBlockSize: element("voxel-block-size").valueAsNumber,
      voxelLayerHeight: element("voxel-layer-height").valueAsNumber,
    });
    refreshView();
  });
  element("contour-interval").addEventListener("change", () => {
    view.contourInterval = Number(element("contour-interval").value);
    view.contours = true;
    refreshView();
  });
  element("exaggeration").addEventListener("change", () => {
    view.exaggeration = Number(element("exaggeration").value);
    draw();
  });
  element("viewport-size").addEventListener("change", () => {
    view.viewportSize = element("viewport-size").value;
    refreshView();
  });
  element("map-resolution").addEventListener("change", () => {
    const resolution = element("map-resolution").value;
    if (!buildWorld({ ...settings, resolution })) updateView();
  });
  element("language-select").addEventListener("change", () => {
    const place = selected && findPlace(selected.type, selected.id);
    const currentName = element("detail-name")?.value;
    const pendingName = place && currentName !== i18n.placeName(place, activeNameScript()) ? currentName : undefined;
    const pendingLevel = element("detail-level")?.value;
    const followsDefaults = pendingName === undefined && followsLanguageDefaults();
    i18n.setLanguage(element("language-select").value);
    setNumberFormat();
    updateExtentDefaults();
    const style = files.defaultNamingStyle(i18n.language);
    if (followsDefaults && style !== settings.style && buildWorld({ ...settings, style })) {
      writeSettings();
    } else {
      updateDraftState();
      updateHeader();
      renderSources();
      renderList();
      renderDetail();
      refreshView();
    }
    if (pendingName !== undefined) element("detail-name").value = pendingName;
    if (pendingLevel !== undefined) element("detail-level").value = pendingLevel;
    if (statusMessage) element("status").textContent = t(...statusMessage);
  });
  element("contour-style").addEventListener("change", () => {
    view.contourStyle = element("contour-style").value;
    refreshView();
  });
  for (const [key, id] of [["geo", "show-geo"], ["importedContours", "show-imported-contours"]]) {
    element(id).addEventListener("change", () => {
      view[key] = element(id).checked;
      refreshView();
    });
  }
  element("show-generated").addEventListener("change", () => {
    view.generated = element("show-generated").checked;
    if (!view.generated) {
      if (selected?.type !== "geo") selected = null;
      if (category !== "geo") listPage = 0;
      category = "geo";
    } else if (!source.geojson && !source.labels.length) {
      category = "settlement";
      listPage = 0;
    }
    refreshView();
    renderList();
    renderDetail();
  });
  element("edit-terrain").addEventListener("click", () => {
    clearBrush();
    editing = !editing;
    if (editing) {
      adding = false;
      view.mode = "2d";
    }
    refreshView();
  });
  element("add-place").addEventListener("click", () => {
    clearBrush();
    adding = !adding;
    if (adding) {
      editing = false;
      view.mode = "2d";
    }
    refreshView();
  });
  element("edit-radius").addEventListener("input", () => {
    updateBrushSize();
    draw();
  });
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) return;
    if (event.key === "Escape" && (editing || adding)) {
      if (brushGesture) {
        clearBrush();
      } else {
        const button = element(editing ? "edit-terrain" : "add-place");
        editing = adding = false;
        refreshView();
        button.focus({ preventScroll: true });
      }
      return;
    }
    if (!editing || (!event.ctrlKey && !event.metaKey) || event.altKey ||
        event.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const key = event.key.toLowerCase();
    if ((key === "z" || key === "y") && changeEditHistory(key === "y" || event.shiftKey)) event.preventDefault();
  });
  element("undo-edit").addEventListener("click", () => changeEditHistory(false));
  element("redo-edit").addEventListener("click", () => changeEditHistory(true));
  element("zoom-in").addEventListener("click", () => display.zoom(1.25));
  element("zoom-out").addEventListener("click", () => display.zoom(0.8));
  element("reset-view").addEventListener("click", display.resetCamera);
  for (const button of document.querySelectorAll("[data-category]")) {
    button.addEventListener("click", () => {
      category = button.dataset.category;
      listPage = 0;
      element("place-search").value = "";
      renderList();
    });
  }
  element("place-search").addEventListener("input", () => {
    listPage = 0;
    renderList();
  });

  function updateImportOptions() {
    const mode = element("registration").value;
    element("registration-bounds").hidden = mode !== "bounds";
    element("registration-size").hidden = mode !== "size";
    for (const field of element("registration-bounds").querySelectorAll("input")) field.disabled = mode !== "bounds";
    for (const field of element("registration-size").querySelectorAll("input")) field.disabled = mode !== "size";
    element("height-range").hidden = !["auto", "linear"].includes(element("height-encoding").value);
  }

  function writeRegistration() {
    const { mode, bounds, mapWidthKm, mapHeightKm } = source.registration;
    element("registration").value = mode;
    const extent = bounds || world?.bounds;
    for (const id of ["west", "south", "east", "north"]) element(id).value = extent?.[id] ?? "";
    element("source-width").value = mapWidthKm ?? world?.stats.mapWidthKm ?? 480;
    element("source-height").value = mapHeightKm ?? world?.stats.mapHeightKm ?? 336;
    updateImportOptions();
  }

  function renderSources() {
    const box = element("source-list");
    const data = [["heightmap", source.heightmap, "PNG"], ["geojson", source.geojson, "GeoJSON"]];
    box.hidden = !source.heightmap && !source.geojson;
    box.replaceChildren();
    for (const [type, input, format] of data) {
      if (!input) continue;
      const row = node("div", undefined, "source-row");
      const size = type === "heightmap" ? ` · ${input.sourceWidth} × ${input.sourceHeight}`
        : ` · ${t("{count}개", { count: integer.format(input.features.length) })}`;
      const title = node("span", (input.title || format) + size);
      title.title = title.textContent;
      const button = node("button", t("제거"), "text-button");
      button.type = "button";
      button.setAttribute("aria-label", t("{format} 레이어 제거", { format }));
      button.addEventListener("click", () => {
        const nextSource = { ...source, [type]: null, geoEdits: type === "geojson" ? [] : source.geoEdits };
        const nextSettings = type === "heightmap" ? { ...settings, terrainEdits: [], infrastructureEdits: { connections: [], settlements: [] } } : settings;
        if (buildWorld(nextSettings, renames, false, nextSource)) {
          updateDraftState();
          writeRegistration();
          display.resetCamera();
          feedback("{format} 레이어를 제거했습니다.", { format });
        }
      });
      row.append(title, button);
      box.append(row);
    }
    const actual = Boolean(source.heightmap || source.geojson);
    element("preset-field").hidden = actual;
    element("generator-ranges").hidden = actual;
    element("generated-peak").hidden = actual;
    element("generated-extent").hidden = actual;
    element("generated-extent").disabled = actual;
    element("bathymetry-settings").hidden = actual;
    element("bathymetry").disabled = actual;
    element("terrain-water").hidden = !source.heightmap;
    const onlyVectors = world.sourceKind === "vectors";
    for (const id of ["region-count", "settlement-count", "river-count"]) {
      element(id).closest(".inline-field").hidden = onlyVectors;
    }
    for (const tab of ["terrain", "details"]) {
      const button = document.querySelector(`button[data-settings-tab="${tab}"]`);
      button.hidden = onlyVectors;
      if (onlyVectors && button.getAttribute("aria-pressed") === "true") showSettingsTab("data");
    }
    updateInfrastructureTab();
  }

  element("registration").addEventListener("change", updateImportOptions);
  element("height-encoding").addEventListener("change", updateImportOptions);
  element("registration-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const mode = element("registration").value;
    const readNumber = (id) => element(id).valueAsNumber;
    try {
      const registration = files.normalizeRegistration({
        mode,
        bounds: Object.fromEntries(["west", "south", "east", "north"].map((id) => [id, readNumber(id)])),
        mapWidthKm: readNumber("source-width"), mapHeightKm: readNumber("source-height"),
      });
      if (registration.mode !== mode) throw new Error("유효한 가로·세로 거리를 입력하세요.");
      if (buildWorld(settings, renames, true, { ...source, registration })) {
        writeRegistration();
        showWorkspacePanel("map");
        display.resetCamera();
        feedback("지도 좌표를 적용했습니다.");
      }
    } catch (error) {
      feedback(i18n.errorMessage(error));
    }
  });

  function queueImport(task) {
    importQueue = importQueue.then(task).catch((error) => feedback(i18n.errorMessage(error)));
  }

  function queueFile(event, task) {
    const file = event.target.files[0];
    event.target.value = "";
    if (file) queueImport(() => task(file));
  }

  function openMap(saved, preferredCategory) {
    const previous = { view, editing, adding };
    view = saved.view;
    editing = false;
    adding = false;
    if (!buildWorld(saved.settings, saved.renames, false, saved.source)) {
      ({ view, editing, adding } = previous);
      return false;
    }
    element("new-place-name").value = "";
    if (preferredCategory) category = preferredCategory;
    listPage = 0;
    element("place-search").value = "";
    writeSettings();
    writeRegistration();
    renderList();
    showWorkspacePanel("map");
    display.resetCamera();
    return true;
  }

  function heightmapOptions() {
    return {
      encoding: element("height-encoding").value,
      minElevation: element("height-min").valueAsNumber,
      maxElevation: element("height-max").valueAsNumber,
    };
  }

  async function openTerrainPair(heightmapFile, geojsonFile, sample, options) {
    const [heightmap, geojson] = await Promise.all([
      heightmapImport.read(heightmapFile, sample ? { encoding: "auto" } : options),
      geojsonImport.read(geojsonFile),
    ]);
    return openMap({
      settings: files.normalizeSettings({
        ...files.defaults,
        title: sample?.title || geojson.title || "",
        style: sample?.style || settings.style,
        scope: sample ? "province" : settings.scope,
        resolution: sample ? "high" : settings.resolution,
      }),
      view: files.normalizeView({
        ...files.displayDefaults, mode: view.mode, viewportSize: view.viewportSize, terrainStyle: view.terrainStyle,
        terrainScale: view.terrainScale, nameScript: view.nameScript,
        voxelBlockSize: view.voxelBlockSize, voxelLayerHeight: view.voxelLayerHeight,
        palette: "topographic", generated: false,
      }),
      source: { ...geography.empty(), heightmap, geojson },
      renames: [],
    }, "geo");
  }

  element("project-file").addEventListener("change", (event) => {
    queueFile(event, async (file) => {
      const saved = await files.readProject(file);
      if (openMap(saved)) feedback("작업 파일을 불러왔습니다.");
    });
  });
  element("heightmap-file").addEventListener("change", (event) => {
    const options = heightmapOptions();
    queueFile(event, async (file) => {
      const heightmap = await heightmapImport.read(file, options);
      const nextSettings = { ...settings, terrainEdits: [], infrastructureEdits: { connections: [], settlements: [] } };
      const nextSource = { ...source, heightmap };
      if (buildWorld(nextSettings, [], false, nextSource)) {
        view.palette = "topographic";
        view.generated = true;
        if (!source.geojson && !source.labels.length) category = "settlement";
        refreshView();
        renderList();
        writeRegistration();
        updateDraftState();
        showWorkspacePanel("map");
        display.resetCamera();
        feedback("PNG 높이맵을 불러왔습니다.");
      }
    });
  });
  element("zip-file").addEventListener("change", (event) => {
    const options = heightmapOptions();
    queueFile(event, async (file) => {
      const { heightmapFile, geojsonFile } = await zipImport.read(file);
      const sample = Object.values(globalThis.RandomMap.examples || {}).find((example) =>
        example.pngName === heightmapFile.name.toLowerCase() && example.geojsonName === geojsonFile.name.toLowerCase());
      if (await openTerrainPair(heightmapFile, geojsonFile, sample, options)) {
        feedback("ZIP에서 높이맵과 GeoJSON을 불러왔습니다.");
      }
    });
  });
  element("geojson-file").addEventListener("change", (event) => {
    queueFile(event, async (file) => {
      const geojson = await geojsonImport.read(file);
      const nextSource = { ...source, geojson, geoEdits: [] };
      if (buildWorld(settings, renames, false, nextSource)) {
        view.geo = true;
        view.importedContours = true;
        category = "geo";
        listPage = 0;
        element("place-search").value = "";
        refreshView();
        renderList();
        writeRegistration();
        updateDraftState();
        showWorkspacePanel("map");
        display.resetCamera();
        feedback(world.geo.labels.some((item) => item.kind !== "custom")
          ? "GeoJSON을 불러왔습니다." : "GeoJSON을 불러왔습니다. 현재 지도 범위에 표시할 도형이 없습니다.");
      }
    });
  });
  const exportMenu = element("export-menu");
  const loadMenu = element("load-menu");
  const exampleMenu = element("example-menu");
  const menus = [exportMenu, loadMenu, exampleMenu, element("layer-menu"), element("view-menu")];
  document.addEventListener("click", (event) => {
    for (const menu of menus) if (!menu.contains(event.target)) menu.open = false;
  });
  for (const menu of menus) menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.open) return;
    event.preventDefault();
    menu.open = false;
    menu.querySelector("summary").focus({ preventScroll: true });
  });

  function findExample(id) {
    const examples = globalThis.RandomMap.examples;
    if (!examples || !Object.hasOwn(examples, id)) throw new Error("예제 파일을 찾을 수 없습니다.");
    return examples[id];
  }

  function exampleFile(sample, format) {
    if (format === "png") {
      const bytes = Uint8Array.from(atob(sample.png), (char) => char.charCodeAt(0));
      return new File([bytes], sample.pngName, { type: "image/png" });
    }
    if (format === "geojson") return new File([sample.geojson], sample.geojsonName, { type: "application/geo+json" });
    throw new Error("지원하는 예제 파일 형식이 아닙니다.");
  }

  for (const button of exampleMenu.querySelectorAll("[data-example]")) {
    button.addEventListener("click", () => {
      exampleMenu.open = false;
      exampleMenu.querySelector("summary").focus();
      queueImport(async () => {
        const sample = findExample(button.dataset.example);
        if (await openTerrainPair(exampleFile(sample, "png"), exampleFile(sample, "geojson"), sample)) {
          feedback("{title} 예제를 불러왔습니다.", { title: t(sample.title) });
        }
      });
    });
  }
  for (const button of exampleMenu.querySelectorAll("[data-example-download]")) {
    button.addEventListener("click", async () => {
      exampleMenu.open = false;
      exampleMenu.querySelector("summary").focus();
      try {
        const format = button.dataset.format;
        const id = button.dataset.exampleDownload;
        const sample = findExample(id);
        const file = format === "zip"
          ? new File(
            [await files.zip([exampleFile(sample, "png"), exampleFile(sample, "geojson")])],
            `${id}.zip`,
            { type: "application/zip" },
          )
          : exampleFile(sample, format);
        files.download(file, file.name.slice(0, -format.length - 1), format);
        feedback("{filename} 저장을 시작했습니다.", { filename: file.name });
      } catch {
        feedback("예제 파일을 내려받을 수 없습니다.");
      }
    });
  }
  for (const [button, input] of [
    ["load-project", "project-file"], ["load-heightmap", "heightmap-file"], ["select-heightmap", "heightmap-file"],
    ["load-geojson", "geojson-file"], ["select-geojson", "geojson-file"], ["load-zip", "zip-file"],
  ]) {
    element(button).addEventListener("click", () => {
      loadMenu.open = false;
      element(input).click();
    });
  }
  for (const button of document.querySelectorAll("[data-export]")) {
    button.addEventListener("click", async () => {
      exportMenu.open = false;
      exportMenu.querySelector("summary").focus();
      if (!world) return;
      try {
        const title = settings.title || autoTitle;
        const [pendingBlob, extension] = exportMap(button.dataset.export);
        files.download(await pendingBlob, title, extension);
        feedback("파일을 내보냈습니다.");
      } catch {
        feedback("파일을 저장할 수 없습니다.");
      }
    });
  }

  element("language-select").value = i18n.language;
  writeSettings();
  buildWorld(settings);
  writeRegistration();
})();
