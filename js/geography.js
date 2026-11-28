"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const limits = Object.freeze({ labels: 128 });
  const scopeWidths = { continent: 2200, country: 480, province: 150, district: 35 };

  function empty() {
    return { heightmap: null, geojson: null, registration: { mode: "auto" }, labels: [], geoEdits: [] };
  }

  function coordinates(source, scope) {
    if (!source.heightmap && !source.geojson) return { bounds: null, dimensions: undefined };
    const registration = source.registration;
    const bounds = registration.mode === "bounds"
      ? registration.bounds
      : source.heightmap?.bounds || source.geojson?.bounds || null;
    if (registration.mode === "size") {
      return { bounds, dimensions: { mapWidthKm: registration.mapWidthKm, mapHeightKm: registration.mapHeightKm } };
    }
    if (bounds) return { bounds, dimensions: atlas.geojsonImport.dimensions(bounds) };
    const width = scopeWidths[scope];
    return {
      bounds,
      dimensions: { mapWidthKm: width, mapHeightKm: Math.min(50000, width * source.heightmap.sourceHeight / source.heightmap.sourceWidth) },
    };
  }

  function generate(settings, source) {
    const { bounds, dimensions } = coordinates(source, settings.scope);
    let elevationSource;
    if (source.heightmap) elevationSource = { ...source.heightmap, ...dimensions, waterLevel: settings.waterLevel };
    else if (source.geojson) elevationSource = { ...dimensions, vectorOnly: true };
    const seed = settings.legacySeed || settings.seed;
    const world = atlas.terrain.generate({ ...settings, seed }, elevationSource);
    world.bounds = bounds;
    if (source.heightmap) {
      world.nativeWidth = source.heightmap.width;
      world.nativeHeight = source.heightmap.height;
    }
    const generatedTitle = atlas.names.apply(world, settings.style, seed, settings.scope).name;
    world.infrastructure = atlas.infrastructure.generate(world, settings);
    const title = source.heightmap?.title || source.geojson?.title || generatedTitle;
    attach(world, source);
    return { world, title };
  }

  function attach(world, source) {
    const geo = source.geojson
      ? atlas.geojsonImport.project(source.geojson, world.bounds)
      : { points: [], lines: [], polygons: [] };
    const edits = new Map(source.geoEdits.map((entry) => [entry.id, entry]));
    const addLabels = new Map();
    function annotate(shape, center, geometry) {
      const edit = edits.get(shape.id);
      if (typeof edit?.name === "string" && edit.name !== shape.name) {
        shape.name = edit.name;
        shape.nameEn = "";
      }
      if (edit && edit.level !== undefined && shape.kind === "contour") {
        shape.level = edit.level;
        if (edit.level !== null && geometry === "line") {
          shape.path = shape.path.map((point) => ({ ...point, z: edit.level }));
          center = { ...center, z: edit.level };
        }
      }
      const score = geometry === "line" ? shape.path.length : geometry === "polygon" ? shape.rings[0].length : 1;
      const previous = addLabels.get(shape.id);
      if (previous && previous.score >= score) return;
      const symbol = {
        id: shape.id, name: shape.name, nameEn: shape.nameEn, kind: shape.kind, level: shape.level, geometry, ...center,
      };
      if (shape.placeType) symbol.placeType = shape.placeType;
      if (shape.roadClass) symbol.roadClass = shape.roadClass;
      addLabels.set(shape.id, { score, symbol });
    }
    for (const point of geo.points) annotate(point, { x: point.x, y: point.y, z: point.z }, "point");
    for (const line of geo.lines) annotate(line, line.path[Math.floor(line.path.length / 2)], "line");
    for (const area of geo.polygons) {
      const ring = area.rings[0];
      const center = ring.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
      annotate(area, { x: center.x / ring.length, y: center.y / ring.length, z: ring[0].z }, "polygon");
    }
    for (const label of source.labels) {
      const point = { ...label, id: `label-${label.id}`, kind: "custom", level: null };
      geo.points.push(point);
      annotate(point, { x: point.x, y: point.y }, "point");
    }
    world.geo = { ...geo, labels: Array.from(addLabels.values(), ({ symbol }) => symbol) };
  }

  function targetType(world) {
    return world.sourceKind === "vectors" ? "geo" : "settlement";
  }

  atlas.geography = { empty, generate, attach, limits, targetType };
})();
