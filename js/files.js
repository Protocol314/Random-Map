"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const defaults = Object.freeze({
    seed: "cont-20261128", title: "", style: "ko", preset: "continent", scope: "country", waterLevel: 0, resolution: "balanced",
    mapWidthKm: null, mapHeightKm: null, bathymetry: false,
    seaLevel: 46, relief: 62, roughness: 48,
    get peakHeight() { return peakLimit(this.preset); },
    regionCount: 8, settlementCount: 17, riverCount: 8,
    roadDensity: 0, roadSlope: 65, settlementExtent: 0, castleCount: 0, wallExtent: 100,
  });
  const displayDefaults = Object.freeze({
    mode: "2d", palette: "atlas", contours: false, borders: true,
    rivers: true, labels: true, settlements: true, contourInterval: 200, exaggeration: 1,
    geo: true, importedContours: true, contourStyle: "standard", generated: true, viewportSize: "normal", terrainStyle: "surface",
    terrainScale: "visual", nameScript: "default", voxelBlockSize: null, voxelLayerHeight: null,
    roads: true, settlementAreas: true, fortifications: true,
  });
  const format = "random-map";
  const maxFileBytes = 32 * 1024 * 1024;
  const infrastructureLimits = Object.freeze({ connections: 64, settlements: 96, maxRadiusKm: 50000 });
  const roadClasses = Object.freeze(["major", "regular", "trail"]);
  const placeTypes = ["settlement", "region", "peak"];
  const presets = Object.freeze({ continent: "대륙", archipelago: "군도", peninsula: "반도", highlands: "고원" });
  const scopes = Object.freeze({ continent: "대륙", country: "나라", province: "주·도", district: "시·군·구" });
  const prefixes = Object.freeze({ continent: "cont", archipelago: "arch", peninsula: "peni", highlands: "plat" });
  const heightMin = -3000;
  const heightMax = 6000;
  const utf8 = new TextEncoder();

  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const safeText = (value, max = 64) => typeof value === "string"
    ? value.slice(0, max * 2).normalize("NFC").replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/gu, "").trim().slice(0, max) : "";
  const within = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
  const number = (value, min, max, fallback) => typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value))) : fallback;

  function presetForSeed(seed) {
    if (typeof seed !== "string" || !/^(cont|arch|peni|plat)-[0-9]{8}$/u.test(seed)) return null;
    return Object.keys(prefixes).find((preset) => seed.startsWith(prefixes[preset]));
  }

  function randomSeed(preset) {
    const sample = new Uint32Array(1);
    do { crypto.getRandomValues(sample); } while (sample[0] >= 4200000000);
    return `${prefixes[preset]}-${String(sample[0] % 100000000).padStart(8, "0")}`;
  }

  function peakLimit(preset) {
    return atlas.terrain.peakLimit(preset);
  }

  const defaultNamingStyle = (language) => language === "en" ? "en" : "ko";

  function newMapSettings(language) {
    const shapes = Object.keys(presets);
    const [sample] = crypto.getRandomValues(new Uint32Array(1));
    const preset = shapes[sample % shapes.length];
    const style = defaultNamingStyle(language);
    return normalizeSettings({
      preset, seed: randomSeed(preset), style,
      roadDensity: 45, settlementExtent: 100, castleCount: style === "en" ? 2 : 0,
    });
  }

  function legacyDigits(seed) {
    let state = 2166136261;
    for (const character of seed) state = Math.imul(state ^ character.codePointAt(0), 16777619);
    return String((state >>> 0) % 100000000).padStart(8, "0");
  }

  function normalizeInfrastructureEdits(value) {
    const connections = new Map();
    const settlements = new Map();
    const { connections: maxConnections, settlements: maxSettlements, maxRadiusKm } = infrastructureLimits;
    const validId = (id) => Number.isInteger(id) && id >= 0 && id < maxSettlements;
    if (Array.isArray(value?.connections)) {
      for (const entry of value.connections.slice(0, maxConnections)) {
        if (!isObject(entry) || !validId(entry.a) || !validId(entry.b) || entry.a === entry.b) continue;
        const a = Math.min(entry.a, entry.b);
        const b = Math.max(entry.a, entry.b);
        const edit = { a, b };
        if (typeof entry.enabled === "boolean") edit.enabled = entry.enabled;
        if (roadClasses.includes(entry.roadClass)) edit.roadClass = entry.roadClass;
        if (Object.keys(edit).length > 2) {
          const key = a * maxSettlements + b;
          connections.set(key, { ...connections.get(key), ...edit });
        }
      }
    }
    if (Array.isArray(value?.settlements)) {
      for (const entry of value.settlements.slice(0, maxSettlements)) {
        if (!isObject(entry) || !validId(entry.id)) continue;
        const { id, radiusKm, castle, wallRadiusKm } = entry;
        const edit = { id };
        if (within(radiusKm, 0, maxRadiusKm)) edit.radiusKm = radiusKm;
        if (typeof castle === "boolean") edit.castle = castle;
        if (within(wallRadiusKm, 0, maxRadiusKm)) edit.wallRadiusKm = wallRadiusKm;
        if (Object.keys(edit).length > 1) settlements.set(id, edit);
      }
    }
    return { connections: [...connections.values()], settlements: [...settlements.values()] };
  }

  function normalizeSettings(value = {}) {
    const source = isObject(value) ? value : {};
    const { min: minKm, max: maxKm } = atlas.terrain.mapSizeLimits;
    const dims = [
      ["seaLevel", 0, 100], ["relief", 0, 100], ["roughness", 0, 100],
      ["regionCount", 3, 24], ["settlementCount", 4, 36], ["riverCount", 0, 16],
      ["waterLevel", -12000, 12000],
      ["roadDensity", 0, 100], ["roadSlope", 0, 100], ["settlementExtent", 0, 200],
      ["castleCount", 0, 8], ["wallExtent", 0, 200],
    ];
    const seed = safeText(source.seed);
    const settings = {
      title: safeText(source.title),
      seed: seed || defaults.seed,
      style: typeof source.style === "string" && Object.hasOwn(atlas.names.labels, source.style) ? source.style : defaults.style,
      preset: presetForSeed(seed) ||
        (typeof source.preset === "string" && Object.hasOwn(presets, source.preset) ? source.preset : defaults.preset),
      scope: typeof source.scope === "string" && Object.hasOwn(scopes, source.scope) ? source.scope : defaults.scope,
      resolution: ["balanced", "high", "ultra"].includes(source.resolution) ? source.resolution : defaults.resolution,
      mapWidthKm: within(source.mapWidthKm, minKm, maxKm) ? source.mapWidthKm : null,
      mapHeightKm: within(source.mapHeightKm, minKm, maxKm) ? source.mapHeightKm : null,
      bathymetry: typeof source.bathymetry === "boolean" ? source.bathymetry : defaults.bathymetry,
    };
    if (!presetForSeed(seed)) {
      const suffix = seed ? legacyDigits(seed) : defaults.seed.slice(-8);
      settings.seed = `${prefixes[settings.preset]}-${suffix}`;
      if (seed) settings.legacySeed = seed;
    } else if (safeText(source.legacySeed)) {
      settings.legacySeed = safeText(source.legacySeed);
    }
    const maximumPeak = peakLimit(settings.preset);
    settings.peakHeight = number(source.peakHeight, 1000, maximumPeak, maximumPeak);
    for (const [key, min, max] of dims) settings[key] = number(source[key], min, max, defaults[key]);
    const { editLimits, normalizeStroke } = atlas.terrain;
    settings.terrainEdits = Array.isArray(source.terrainEdits) ? source.terrainEdits.slice(0, editLimits.operations).flatMap((edit) => {
      if (!isObject(edit)) return [];
      if (Object.hasOwn(edit, "paths")) {
        const stroke = normalizeStroke(edit);
        return stroke ? [stroke] : [];
      }
      if (!within(edit.x, 0, 1) || !within(edit.y, 0, 1) ||
          !within(edit.radius, 0.01, 0.4) || !within(edit.delta, -1200, 1200) || edit.delta === 0) return [];
      const stamp = { x: edit.x, y: edit.y, radius: edit.radius, delta: edit.delta };
      if (within(edit.brushAspect, minKm / maxKm, maxKm / minKm)) stamp.brushAspect = edit.brushAspect;
      return [stamp];
    }) : [];
    settings.infrastructureEdits = normalizeInfrastructureEdits(source.infrastructureEdits);
    return settings;
  }

  function normalizeView(value = {}) {
    const source = isObject(value) ? value : {};
    const view = { ...displayDefaults };
    if (["2d", "3d"].includes(source.mode)) view.mode = source.mode;
    if (["atlas", "topographic", "parchment"].includes(source.palette)) view.palette = source.palette;
    if ([50, 100, 200, 300, 500].includes(source.contourInterval)) view.contourInterval = source.contourInterval;
    if ([0.5, 1, 1.5, 2, 3].includes(source.exaggeration)) view.exaggeration = source.exaggeration;
    if (["subtle", "standard", "bold"].includes(source.contourStyle)) view.contourStyle = source.contourStyle;
    if (["compact", "normal", "large"].includes(source.viewportSize)) view.viewportSize = source.viewportSize;
    if (["surface", "voxel"].includes(source.terrainStyle)) view.terrainStyle = source.terrainStyle;
    if (["visual", "original"].includes(source.terrainScale)) view.terrainScale = source.terrainScale;
    if (["default", "hiragana", "pinyin", "hanzi"].includes(source.nameScript)) view.nameScript = source.nameScript;
    for (const key of ["voxelBlockSize", "voxelLayerHeight"]) {
      if (within(source[key], Number.MIN_VALUE, 50000000)) view[key] = source[key];
    }
    for (const key of ["contours", "borders", "rivers", "labels", "settlements", "geo", "importedContours", "generated",
      "roads", "settlementAreas", "fortifications"]) {
      if (typeof source[key] === "boolean") view[key] = source[key];
    }
    return view;
  }

  function normalizeRegistration(value = {}) {
    if (!isObject(value)) return { mode: "auto" };
    const { mode, bounds, mapWidthKm, mapHeightKm } = value;
    if (mode === "bounds") return { mode, bounds: atlas.geojsonImport.normalizeBounds(bounds) };
    const { min, max } = atlas.terrain.mapSizeLimits;
    if (mode === "size" && within(mapWidthKm, min, max) && within(mapHeightKm, min, max)) {
      return { mode, mapWidthKm, mapHeightKm };
    }
    return { mode: "auto" };
  }

  function readHeightGrid(value) {
    if (value == null) return null;
    if (!isObject(value) || !Number.isInteger(value.width) || !Number.isInteger(value.height) ||
        !within(value.width, 2, 641) || !within(value.height, 2, 449) ||
        !Array.isArray(value.elevation) || value.elevation.length !== value.width * value.height ||
        value.elevation.some((meters) => !within(meters, -12000, 12000))) {
      throw new Error("작업 파일의 높이맵을 읽을 수 없습니다.");
    }
    return {
      width: value.width, height: value.height, elevation: Float32Array.from(value.elevation),
      title: safeText(value.title, 120),
      encoding: safeText(value.encoding, 20),
      sourceWidth: number(value.sourceWidth, 1, 4096, 161),
      sourceHeight: number(value.sourceHeight, 1, 4096, 113),
      bounds: value.bounds == null ? null : atlas.geojsonImport.normalizeBounds(value.bounds),
    };
  }

  function normalizeLabels(value) {
    if (!Array.isArray(value)) return [];
    const used = new Set();
    return value.slice(0, 128).flatMap((label) => {
      const name = safeText(label?.name);
      if (!name || !Number.isSafeInteger(label.id) || label.id < 1 || label.id > 1000000 || used.has(label.id) ||
          !within(label.x, 0, 1) || !within(label.y, 0, 1)) return [];
      used.add(label.id);
      return [{ id: label.id, x: label.x, y: label.y, name }];
    });
  }

  function normalizeGeoEdits(value) {
    return Array.isArray(value) ? value.slice(0, 8000).flatMap((edit) => {
      if (!isObject(edit) || !Number.isSafeInteger(edit.id) || edit.id < 0) return [];
      const name = typeof edit.name === "string" ? safeText(edit.name) : undefined;
      const level = edit.level === null || within(edit.level, -12000, 12000) ? edit.level : undefined;
      return name !== undefined || level !== undefined ? [{ id: edit.id, name, level }] : [];
    }) : [];
  }

  function normalizeRenames(value) {
    if (!Array.isArray(value)) return [];
    return value.slice(0, 96).flatMap((entry) => {
      if (!isObject(entry) || !placeTypes.includes(entry.type) || !Number.isInteger(entry.id) ||
          entry.id < 0 || entry.id >= 96) return [];
      const name = safeText(entry.name);
      return name ? [{ type: entry.type, id: entry.id, name }] : [];
    });
  }

  async function readProject(file) {
    if (file.size > maxFileBytes) throw new Error("작업 파일은 32 MB 이하여야 합니다.");
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error("JSON 작업 파일을 읽을 수 없습니다.");
    }
    if (!isObject(data) || data.format !== format || ![1, 2].includes(data.version) ||
        !isObject(data.settings) || !safeText(data.settings.seed)) {
      throw new Error("지원하는 Random Map 작업 파일이 아닙니다.");
    }
    const source = isObject(data.source) ? data.source : {};
    return {
      settings: normalizeSettings(data.settings),
      view: normalizeView(data.view),
      renames: normalizeRenames(data.renames),
      source: {
        heightmap: readHeightGrid(source.heightmap),
        geojson: source.geojson == null ? null : atlas.geojsonImport.normalize(source.geojson),
        registration: normalizeRegistration(source.registration),
        labels: normalizeLabels(source.labels),
        geoEdits: normalizeGeoEdits(source.geoEdits),
      },
    };
  }

  function project(settings, view, renames, source) {
    const heightmap = source.heightmap && { ...source.heightmap, elevation: Array.from(source.heightmap.elevation) };
    return new Blob([JSON.stringify({
      format, version: 2, settings: normalizeSettings(settings),
      view: normalizeView(view), renames: normalizeRenames(renames),
      source: {
        heightmap, geojson: source.geojson, registration: normalizeRegistration(source.registration),
        labels: normalizeLabels(source.labels), geoEdits: normalizeGeoEdits(source.geoEdits),
      },
    })], { type: "application/json" });
  }

  function download(blob, title, extension) {
    const stem = safeText(title).replace(/[<>:"/\\|?*]/gu, "_").replace(/^[. ]+|[. ]+$/gu, "");
    const safeStem = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(stem) ? `map-${stem}` : stem;
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `${safeStem || "random-map"}.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function drawCompass(ctx, angle, ratio, heading) {
    ctx.save();
    ctx.translate(51 * ratio, heading + 51 * ratio);
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#f7faf2ee";
    ctx.strokeStyle = "#9eafa4";
    ctx.fillRect(-41, -41, 82, 82);
    ctx.strokeRect(-40.5, -40.5, 81, 81);
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.rotate(angle);
    for (const [direction, color] of [[-1, "#a34c30"], [1, "#56755e"]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, direction * 19);
      ctx.lineTo(-9, 0);
      ctx.lineTo(9, 0);
      ctx.fill();
    }
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [letter, x, y] of [["N", 0, -27], ["E", 27, 0], ["S", 0, 27], ["W", -27, 0]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-angle);
      ctx.fillStyle = letter === "N" ? "#a34c30" : "#203b30";
      ctx.fillText(letter, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function canvasImage(canvas, title, subtitle, compassAngle) {
    const image = document.createElement("canvas");
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);
    const heading = Math.round(58 * ratio);
    image.width = canvas.width;
    image.height = canvas.height + heading;
    const ctx = image.getContext("2d");
    ctx.fillStyle = "#faf9f4";
    ctx.fillRect(0, 0, image.width, heading);
    ctx.textBaseline = "top";
    ctx.fillStyle = "#5e6c5f";
    ctx.font = `${11 * ratio}px "Malgun Gothic", system-ui, sans-serif`;
    ctx.fillText(subtitle, 13 * ratio, 8 * ratio, image.width - 26 * ratio);
    ctx.fillStyle = "#24372e";
    ctx.font = `bold ${24 * ratio}px Georgia, Batang, serif`;
    ctx.fillText(title, 13 * ratio, 23 * ratio, image.width - 26 * ratio);
    ctx.drawImage(canvas, 0, heading);
    if (Number.isFinite(compassAngle)) drawCompass(ctx, compassAngle, ratio, heading);
    return new Promise((resolve, reject) => {
      image.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("지도 이미지를 저장할 수 없습니다."));
      }, "image/png");
    });
  }

  const uint32 = (value) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function pngChunk(type, payload) {
    const body = new Uint8Array(payload.length + 4);
    body.set(utf8.encode(type));
    body.set(payload, 4);
    return [uint32(payload.length), body, uint32(crc32(body))];
  }

  async function zip(files) {
    const entries = files.map((file) => {
      const name = utf8.encode(file.name);
      if (!name.length || name.length > 0xffff || /^\.{1,2}$/u.test(file.name) || /[/\\\u0000]/u.test(file.name)) {
        throw new Error("ZIP에 사용할 수 없는 파일명입니다.");
      }
      return { file, name };
    });
    const archiveSize = entries.reduce((size, { file, name }) => size + 30 + 46 + name.length * 2 + file.size, 22);
    if (entries.length >= 0xffff || archiveSize >= 0xffffffff) throw new Error("ZIP 파일이 너무 큽니다.");

    const localParts = [];
    const directoryParts = [];
    const utf8Flag = 0x0800;
    const dosDate = 0x0021; // ZIP epoch, 1980-01-01.
    let directoryOffset = 0;
    let directorySize = 0;
    for (const { file, name } of entries) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const checksum = crc32(bytes);
      // Store entries without compression.
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, utf8Flag, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, checksum, true);
      local.setUint32(18, bytes.length, true);
      local.setUint32(22, bytes.length, true);
      local.setUint16(26, name.length, true);
      localParts.push(local.buffer, name, bytes);

      const directory = new DataView(new ArrayBuffer(46));
      directory.setUint32(0, 0x02014b50, true);
      directory.setUint16(4, 20, true);
      directory.setUint16(6, 20, true);
      directory.setUint16(8, utf8Flag, true);
      directory.setUint16(14, dosDate, true);
      directory.setUint32(16, checksum, true);
      directory.setUint32(20, bytes.length, true);
      directory.setUint32(24, bytes.length, true);
      directory.setUint16(28, name.length, true);
      directory.setUint32(42, directoryOffset, true);
      directoryParts.push(directory.buffer, name);
      directoryOffset += local.byteLength + name.length + bytes.length;
      directorySize += directory.byteLength + name.length;
    }

    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, directoryOffset, true);
    return new Blob([...localParts, ...directoryParts, end.buffer], { type: "application/zip" });
  }

  function deflateStored(data) {
    const parts = [Uint8Array.of(0x78, 0x01)];
    let adlerA = 1;
    let adlerB = 0;
    for (let start = 0; start < data.length; start += 65535) {
      const length = Math.min(65535, data.length - start);
      const bytes = data.subarray(start, start + length);
      const inverse = 0xffff ^ length;
      parts.push(Uint8Array.of(start + length === data.length ? 1 : 0, length, length >>> 8, inverse, inverse >>> 8), bytes);
      for (const byte of bytes) {
        adlerA = (adlerA + byte) % 65521;
        adlerB = (adlerB + adlerA) % 65521;
      }
    }
    parts.push(uint32((adlerB << 16) | adlerA));
    const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
    let offset = 0;
    for (const part of parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }

  function heightmap(world) {
    const { width, height, elevation } = world;
    let minimum = heightMin;
    let maximum = heightMax;
    for (const meters of elevation) {
      minimum = Math.min(minimum, Math.floor(meters));
      maximum = Math.max(maximum, Math.ceil(meters));
    }
    const stride = width * 2 + 1;
    const rows = new Uint8Array(height * stride);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const value = Math.round((elevation[y * width + x] - minimum) / (maximum - minimum) * 65535);
        rows[y * stride + 1 + x * 2] = value >>> 8;
        rows[y * stride + 2 + x * 2] = value & 255;
      }
    }
    const header = new Uint8Array(13);
    header.set(uint32(width));
    header.set(uint32(height), 4);
    header[8] = 16;
    const bounds = world.bounds;
    const georeference = bounds
      ? pngChunk("tEXt", utf8.encode(`MapBounds\u0000${[bounds.west, bounds.south, bounds.east, bounds.north].join(",")}`)) : [];
    return new Blob([
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      ...pngChunk("IHDR", header),
      ...pngChunk("tEXt", utf8.encode(`ElevationMin\u0000${minimum}`)),
      ...pngChunk("tEXt", utf8.encode(`ElevationMax\u0000${maximum}`)),
      ...pngChunk("tEXt", utf8.encode(`Description\u0000Linear elevation in meters, 0=${minimum} m, 65535=${maximum} m. North is image top.`)),
      ...georeference,
      ...pngChunk("IDAT", deflateStored(rows)),
      ...pngChunk("IEND", new Uint8Array(0)),
    ], { type: "image/png" });
  }

  function mesh(world) {
    const { width, height, elevation, stats } = world;
    const vertices = ["# Random Map terrain", "# Linear units: meters. X=east, Y=up, Z=south. Sea level is Y=0.", "o Terrain"];
    const uv = [];
    const faces = [];
    for (let y = 0; y < height; y++) {
      const v = y / (height - 1);
      for (let x = 0; x < width; x++) {
        const u = x / (width - 1);
        const i = y * width + x;
        vertices.push(`v ${(u * stats.mapWidthKm * 1000).toFixed(2)} ${elevation[i].toFixed(2)} ${(v * stats.mapHeightKm * 1000).toFixed(2)}`);
        uv.push(`vt ${u.toFixed(6)} ${(1 - v).toFixed(6)}`);
        if (x === width - 1 || y === height - 1) continue;
        const a = i + 1;
        const b = a + 1;
        const c = a + width;
        const d = c + 1;
        faces.push(`f ${a}/${a} ${c}/${c} ${b}/${b}`, `f ${b}/${b} ${c}/${c} ${d}/${d}`);
      }
    }
    return new Blob([vertices.join("\n"), "\n", uv.join("\n"), "\ns 1\n", faces.join("\n"), "\n"], { type: "text/plain" });
  }

  function voxelObj(geometry) {
    const { vertices, faces, edges, spanX, spanY, scaleMeters, foundationZ } = geometry;
    const lines = [
      "# Random Map voxel terrain",
      "# Coordinates in displayed model meters. X east, Y up, Z south.",
      "o VoxelTerrain",
      "s off",
    ];
    const coordinate = (value) => Number((value * scaleMeters).toPrecision(14));
    function writeVertex({ x, y, z }) {
      lines.push(`v ${coordinate(x + spanX / 2)} ${coordinate(z)} ${coordinate(y + spanY / 2)}`);
    }
    function writeFace(a, b, c, d) {
      // Swapping Y and Z reverses OBJ face winding.
      lines.push(`f ${a + 1} ${d + 1} ${c + 1} ${b + 1}`);
    }
    vertices.forEach(writeVertex);
    const slabTop = edges.map((edge) => edge[0]);
    const slabBottom = slabTop.map((index, corner) => {
      writeVertex({ ...vertices[index], z: foundationZ });
      return vertices.length + corner;
    });

    for (const [a, b, c, d] of faces) writeFace(a, b, c, d);
    for (let side = 0; side < slabTop.length; side++) {
      const next = (side + 1) % slabTop.length;
      writeFace(slabTop[next], slabTop[side], slabBottom[side], slabBottom[next]);
    }
    writeFace(slabBottom[3], slabBottom[2], slabBottom[1], slabBottom[0]);
    return new Blob([lines.join("\n"), "\n"], { type: "text/plain" });
  }

  function vectors(world, title, contourInterval, includeGenerated = true) {
    const { mapWidthKm, mapHeightKm } = world.stats;
    const bounds = world.bounds;
    // Keep synthetic coordinates inside valid longitude and latitude bounds.
    const kmPerDegree = bounds ? 111.32 : Math.max(111.32, mapWidthKm / 170, mapHeightKm / 170);
    const metadataBounds = bounds || {
      west: -mapWidthKm / (2 * kmPerDegree), south: -mapHeightKm / (2 * kmPerDegree),
      east: mapWidthKm / (2 * kmPerDegree), north: mapHeightKm / (2 * kmPerDegree),
    };
    const { west, south, east, north } = metadataBounds;
    const unwrappedEast = east < west ? east + 360 : east;
    // Keep rounded coordinates inside the declared bounds on re-import.
    const coordinate = (value, min, max) => Math.max(min, Math.min(max, Number(value.toFixed(7))));
    const position = ({ x, y, z }) => {
      const longitude = coordinate(west + x * (unwrappedEast - west), west, unwrappedEast);
      const latitude = coordinate(north - y * (north - south), south, north);
      const coordinates = [longitude === unwrappedEast ? east : longitude > 180 ? longitude - 360 : longitude, latitude];
      if (Number.isFinite(z)) coordinates.push(z);
      return coordinates;
    };
    const features = [];
    function feature(kind, type, coordinates, properties) {
      features.push({ type: "Feature", properties: { kind, ...properties }, geometry: { type, coordinates } });
    }
    function lines(type, paths, properties = {}) {
      const coordinates = paths.filter((path) => path.length > 1).map((path) => path.map(position));
      if (coordinates.length) feature(type, "MultiLineString", coordinates, properties);
    }
    function points(type, places) {
      for (const place of places) {
        const { id, name, nativeName, elevation, population, area, regionId, kind } = place;
        feature(type, "Point", position(place), {
          name, nativeName, placeType: kind, elevation, population, areaKm2: area, regionId,
          settlementId: type === "settlement" ? id : undefined,
        });
      }
    }
    function outerRing(ring) {
      const coordinates = ring.map(position);
      const first = coordinates[0];
      const last = coordinates.at(-1);
      if (first[0] !== last[0] || first[1] !== last[1]) coordinates.push(first);
      let winding = 0;
      let previous = ring.at(-1);
      for (const point of ring) {
        winding += previous.x * point.y - point.x * previous.y;
        previous = point;
      }
      // The map y axis points south, so positive screen winding is clockwise in WGS84.
      return winding > 0 ? coordinates.reverse() : coordinates;
    }
    function infrastructure() {
      if (!world.infrastructure) return;
      const { roads, areas, castles } = world.infrastructure;
      const settlementsById = new Map(world.settlements.map((settlement) => [settlement.id, settlement]));
      for (const { a, b, path, roadClass } of roads) {
        if (path.length > 1) feature("road", "LineString", path.map(position), {
          a, b, roadClass: roadClasses.includes(roadClass) ? roadClass : undefined,
        });
      }
      for (const { id, ring, radiusKm } of areas) {
        if (ring.length >= 3) feature("settlement-area", "Polygon", [outerRing(ring)], {
          settlementId: id, radiusKm,
        });
      }
      for (const castle of castles) {
        const { id, wall, radiusKm } = castle;
        const { name, elevation } = settlementsById.get(id) ?? {};
        const properties = { settlementId: id, radiusKm };
        feature("castle", "Point", position(castle), { ...properties, name, elevation });
        if (wall.length > 1) feature("wall", "LineString", wall.map(position), properties);
      }
    }
    function importedProperties({ name, nameEn, level, a, b, settlementId, radiusKm, placeType, roadClass }) {
      return { name, "name:en": nameEn || undefined, elevation: level, a, b, settlementId, radiusKm, placeType, roadClass };
    }
    lines("coastline", world.coastlines);
    for (const contour of world.contours) lines("contour", contour.paths, { elevation: contour.level });
    if (includeGenerated) {
      lines("region-border", world.borders);
      world.rivers.forEach((path, index) => lines("river", [path], world.riverNames[index]));
      points("region", world.regions);
      points("settlement", world.settlements);
      points("peak", world.peaks);
      infrastructure();
    }
    for (const point of world.geo?.points || []) {
      feature(point.kind, "Point", position(point), importedProperties(point));
    }
    for (const line of world.geo?.lines || []) {
      const properties = importedProperties(line);
      if (["road", "wall"].includes(line.kind)) feature(line.kind, "LineString", line.path.map(position), properties);
      else lines(line.kind, [line.path], properties);
    }
    for (const polygon of world.geo?.polygons || []) {
      feature(polygon.kind, "Polygon", polygon.rings.map((ring) => ring.map(position)), importedProperties(polygon));
    }
    return new Blob([JSON.stringify({
      type: "FeatureCollection",
      metadata: {
        title, fictional: !bounds, bounds: metadataBounds, coordinateOrigin: bounds ? undefined : [0, 0], kmPerDegree,
        widthKm: mapWidthKm, heightKm: mapHeightKm, contourIntervalMeters: contourInterval,
      },
      features,
    })], { type: "application/geo+json" });
  }

  atlas.files = {
    defaults, displayDefaults, infrastructureLimits, roadClasses, presets, scopes, prefixes, presetForSeed, randomSeed, safeText,
    defaultNamingStyle, newMapSettings, peakLimit,
    normalizeSettings, normalizeView, normalizeRenames, normalizeRegistration,
    readProject, project, download, canvasImage, heightmap, mesh, voxelObj, vectors, zip,
  };
})();
