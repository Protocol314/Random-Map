"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const limits = Object.freeze({
    bytes: 12 * 1024 * 1024,
    features: 6000,
    positions: 240000,
    containers: 18000,
    depth: 16,
  });
  const EPSILON = 1e-9;
  const kinds = new Set([
    "place", "region", "settlement", "peak", "river", "contour", "coastline",
    "region-border", "boundary", "road", "water", "line", "area", "settlement-area", "castle", "wall",
  ]);
  const settlementRanks = new Set(["capital", "city", "town", "village"]);
  const roadClasses = new Set(["major", "regular", "trail"]);
  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const bounded = (number, low, high) => typeof number === "number" && Number.isFinite(number) && number >= low && number <= high;

  function text(value, limit = 96) {
    if (typeof value !== "string") return "";
    const clean = value.slice(0, limit * 2).normalize("NFC")
      .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/gu, "").trim();
    return Array.from(clean).slice(0, limit).join("");
  }

  function level(value) {
    if (typeof value === "string" && value.length <= 24 && /^[-+]?[0-9]+(?:\.[0-9]+)?(?:\s*m)?$/iu.test(value.trim())) {
      value = Number(value.trim().replace(/\s*m$/iu, ""));
    }
    return bounded(value, -12000, 20000) ? value : null;
  }

  function span(bounds) {
    return bounds.east >= bounds.west ? bounds.east - bounds.west : 360 + bounds.east - bounds.west;
  }

  function normalizeBounds(bounds) {
    if (!isObject(bounds)) throw new Error("GeoJSON의 경위도 범위를 확인하세요.");
    const { west, south, east, north } = bounds;
    if (!bounded(west, -180, 180) || !bounded(east, -180, 180) ||
        !bounded(south, -90, 90) || !bounded(north, -90, 90) ||
        north - south <= EPSILON || span({ west, east }) <= EPSILON) {
      throw new Error("서쪽·동쪽은 −180~180°, 남쪽·북쪽은 −90~90°이며 각 범위에 폭이 있어야 합니다.");
    }
    return { west, south, east, north };
  }

  function wrap(longitude) {
    return longitude >= -180 && longitude <= 180 ? longitude : ((longitude % 360 + 540) % 360) - 180;
  }

  function autoBounds(longitudes, south, north) {
    longitudes.sort((a, b) => a - b);
    let largestGap = -1;
    let gapStart = 0;
    for (let index = 0; index < longitudes.length; index++) {
      const next = index + 1 < longitudes.length ? longitudes[index + 1] : longitudes[0] + 360;
      const gap = next - longitudes[index];
      if (gap > largestGap) {
        largestGap = gap;
        gapStart = index;
      }
    }
    const width = 360 - largestGap;
    const padX = width <= EPSILON ? 0.01 : Math.min(0.05, width * 0.02);
    const padY = north - south <= EPSILON ? 0.01 : Math.min(0.05, (north - south) * 0.02);
    const start = longitudes[(gapStart + 1) % longitudes.length];
    return {
      west: width + padX * 2 >= 360 ? -180 : wrap(start - padX),
      east: width + padX * 2 >= 360 ? 180 : wrap(start + width + padX),
      south: Math.max(-90, south - padY),
      north: Math.min(90, north + padY),
    };
  }

  function parseBounds(root) {
    if (Array.isArray(root.bbox) && (root.bbox.length === 4 || root.bbox.length === 6)) {
      const shift = root.bbox.length / 2;
      try {
        return normalizeBounds({
          west: root.bbox[0], south: root.bbox[1], east: root.bbox[shift], north: root.bbox[shift + 1],
        });
      } catch {
        // Fit bounds for a degenerate bbox.
      }
    }
    const meta = root.metadata;
    if (!isObject(meta) || meta.fictional !== true) return null;
    if (isObject(meta.bounds)) return normalizeBounds(meta.bounds);
    if (Array.isArray(meta.coordinateOrigin) && bounded(meta.coordinateOrigin[0], -180, 180) &&
        bounded(meta.coordinateOrigin[1], -90, 90) && bounded(meta.kmPerDegree, 10, 300) &&
        bounded(meta.widthKm, 0.01, 18000) && bounded(meta.heightKm, 0.01, 18000)) {
      const x = meta.widthKm / meta.kmPerDegree / 2;
      const y = meta.heightKm / meta.kmPerDegree / 2;
      try {
        return normalizeBounds({
          west: wrap(meta.coordinateOrigin[0] - x), south: Math.max(-90, meta.coordinateOrigin[1] - y),
          east: wrap(meta.coordinateOrigin[0] + x), north: Math.min(90, meta.coordinateOrigin[1] + y),
        });
      } catch {
        // Fit an extent when older projects lack one.
      }
    }
    return null;
  }

  function property(properties, keys) {
    for (const key of keys) {
      if (Object.hasOwn(properties, key) && properties[key] != null && properties[key] !== "") return properties[key];
    }
    return undefined;
  }

  function settlementRank(value) {
    if (typeof value !== "string" || value.length > 24) return undefined;
    const rank = value.trim().toLowerCase();
    return settlementRanks.has(rank) ? rank : undefined;
  }

  function infrastructureProperties(source, kind, type) {
    const validId = (id) => Number.isSafeInteger(id) && id >= 0;
    if (kind === "road") {
      const { a, b, roadClass } = source;
      const info = validId(a) && validId(b) && a !== b ? { a, b } : {};
      if (type === "line" && roadClasses.has(roadClass)) info.roadClass = roadClass;
      return info;
    }
    if (!["settlement", "settlement-area", "castle", "wall"].includes(kind)) return {};
    const info = {};
    if (validId(source.settlementId)) info.settlementId = source.settlementId;
    if (kind !== "settlement" && bounded(source.radiusKm, 0, 50000)) info.radiusKm = source.radiusKm;
    if (kind === "settlement" && type === "point") {
      const rank = settlementRank(source.placeType) ?? settlementRank(source.place);
      if (rank) info.placeType = rank;
    }
    return info;
  }

  function describe(properties, type, fallback = "") {
    const source = isObject(properties) ? properties : {};
    let name = "";
    for (const key of ["name:ko", "name_ko", "NAME_KO", "name", "NAME", "지명", "명칭", "법정동명", "행정구역명",
      "SIG_KOR_NM", "CTP_KOR_NM", "EMD_KOR_NM", "name:en", "name_en", "NAME_EN", "ADMIN", "ADMIN_NAME",
      "label", "title", "display_name"]) {
      name = text(source[key]);
      if (name) break;
    }
    const elevation = level(property(source, ["elevation", "elev", "ele", "level", "height", "height_m", "contour",
      "ELE", "ELEV", "ELEVATION", "CONTOUR", "표고", "고도", "등고선"]));
    const tag = text(property(source, ["kind", "featureType", "feature_type", "class", "type"]), 40).toLowerCase();
    const natural = text(source.natural, 32).toLowerCase();
    let kind = kinds.has(tag) ? tag : "";
    if (type === "point" && !kind) {
      if (natural === "peak" || tag === "summit") kind = "peak";
      else if (source.place) kind = "settlement";
    }
    if (type !== "point" && !kind) {
      if (source.waterway || tag === "stream") kind = "river";
      else if (natural === "coastline") kind = "coastline";
      else if (source.boundary || source.admin_level != null) kind = "region-border";
      else if (source.highway) kind = "road";
      else if (source.water || natural === "water") kind = "water";
      else if (type === "line" && elevation !== null) kind = "contour";
    }
    return {
      name: name || text(fallback),
      nameEn: text(property(source, ["name:en", "name_en", "NAME_EN"])),
      kind: kind || { point: "place", line: "line", polygon: "area" }[type],
      level: elevation,
      properties: source,
    };
  }

  function builder() {
    const features = [];
    const longitudes = [];
    let south = 90;
    let north = -90;

    function position(value) {
      if (!Array.isArray(value) || !bounded(value[0], -180, 180) || !bounded(value[1], -90, 90)) {
        throw new Error("GeoJSON 좌표는 WGS84 경도와 위도의 순서여야 합니다.");
      }
      if (longitudes.length >= limits.positions) throw new Error("GeoJSON 좌표는 최대 24만 개까지 지원합니다.");
      const [lon, lat, z] = value;
      longitudes.push(lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      return bounded(z, -12000, 20000) ? [lon, lat, z] : [lon, lat];
    }

    function line(value, minimum = 2) {
      if (!Array.isArray(value) || value.length < minimum) throw new Error("GeoJSON 선 또는 면에 필요한 좌표가 부족합니다.");
      if (value.length > limits.positions - longitudes.length) throw new Error("GeoJSON 좌표는 최대 24만 개까지 지원합니다.");
      return value.map(position);
    }

    function ring(value) {
      const path = line(value, 3);
      const first = path[0];
      const last = path[path.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) path.push(position(first));
      if (path.length < 4) throw new Error("GeoJSON 면에 필요한 좌표가 부족합니다.");
      return path;
    }

    function add(type, value, info) {
      if (features.length >= limits.features) throw new Error("GeoJSON 도형은 최대 6,000개까지 지원합니다.");
      let points;
      if (type === "point") points = position(value);
      else if (type === "line") points = line(value);
      else {
        if (!Array.isArray(value) || !value.length || value.length > limits.positions / 4) {
          throw new Error("GeoJSON 면의 경계를 읽을 수 없습니다.");
        }
        points = value.map(ring);
      }
      features.push({
        id: features.length, type, points, name: text(info.name), nameEn: text(info.nameEn), kind: info.kind,
        level: info.level ?? (type === "point" ? points[2] ?? null : null),
        ...infrastructureProperties(info.properties, info.kind, type),
      });
    }

    function finish(title, bounds) {
      if (!features.length) throw new Error("GeoJSON에서 표시할 좌표를 찾을 수 없습니다.");
      return { title: text(title) || "GeoJSON 지도", bounds: bounds || autoBounds(longitudes, south, north), features };
    }

    return { add, finish };
  }

  function decode(root, filename) {
    if (!isObject(root)) throw new Error("GeoJSON 최상위 개체의 형식이 잘못되었습니다.");
    const crs = root.crs?.properties?.name;
    if (root.crs != null && (typeof crs !== "string" || !/(?:^|[:/#\s])(?:4326|CRS84)$/iu.test(crs))) {
      throw new Error("WGS84 경위도(EPSG:4326) GeoJSON을 선택하세요.");
    }
    const result = builder();
    const pending = [{ object: root, depth: 0, properties: null, fallback: "" }];
    const primitive = { Point: "point", LineString: "line", Polygon: "polygon" };
    let containers = 1;

    function enqueue(items, parent, properties) {
      if (!Array.isArray(items) || items.length > limits.containers - containers) {
        throw new Error("GeoJSON 도형 목록 형식이나 개수를 확인하세요.");
      }
      containers += items.length;
      for (let index = items.length - 1; index >= 0; index--) {
        pending.push({ object: items[index], depth: parent.depth + 1, properties, fallback: parent.fallback });
      }
    }

    while (pending.length) {
      const frame = pending.pop();
      const { object, properties, fallback, depth } = frame;
      if (!isObject(object) || depth > limits.depth) throw new Error("GeoJSON 도형의 구조를 읽을 수 없습니다.");
      switch (object.type) {
        case "FeatureCollection":
          enqueue(object.features, frame, null);
          break;
        case "Feature":
          if (object.geometry === null) break;
          enqueue([object.geometry], { ...frame, fallback: text(object.name || object.title || fallback) }, object.properties);
          break;
        case "GeometryCollection":
          enqueue(object.geometries, frame, properties);
          break;
        case "Point":
        case "LineString":
        case "Polygon": {
          const type = primitive[object.type];
          result.add(type, object.coordinates, describe(properties ?? object.properties, type, fallback));
          break;
        }
        case "MultiPoint":
        case "MultiLineString":
        case "MultiPolygon": {
          const type = primitive[object.type.slice(5)];
          if (!Array.isArray(object.coordinates) || object.coordinates.length > limits.features) {
            throw new Error("GeoJSON 다중 도형의 형식이나 개수를 확인하세요.");
          }
          const info = describe(properties ?? object.properties, type, fallback);
          for (const points of object.coordinates) result.add(type, points, info);
          break;
        }
        default:
          throw new Error("지원되는 GeoJSON 도형을 찾을 수 없습니다.");
      }
    }

    const title = text(root.metadata?.title) || text(root.name) || text(root.title) || text(filename);
    return result.finish(title, parseBounds(root));
  }

  async function read(file) {
    if (!file || !bounded(file.size, 1, limits.bytes) || typeof file.text !== "function") {
      throw new Error("12 MB 이하의 GeoJSON 파일을 선택하세요.");
    }
    let value;
    try {
      value = JSON.parse((await file.text()).replace(/^\uFEFF/u, ""));
    } catch {
      throw new Error("GeoJSON 파일의 JSON 형식을 확인하세요.");
    }
    return decode(value, (typeof file.name === "string" ? file.name : "").replace(/\.(?:geojson|json)$/iu, ""));
  }

  function normalize(dataset) {
    if (!isObject(dataset) || !Array.isArray(dataset.features) || dataset.features.length > limits.features) {
      throw new Error("저장된 GeoJSON 도형을 읽을 수 없습니다.");
    }
    const result = builder();
    for (const item of dataset.features) {
      if (!isObject(item) || !["point", "line", "polygon"].includes(item.type)) {
        throw new Error("저장된 GeoJSON 도형을 읽을 수 없습니다.");
      }
      result.add(item.type, item.points, {
        name: item.name,
        nameEn: item.nameEn,
        kind: kinds.has(item.kind) ? item.kind : { point: "place", line: "line", polygon: "area" }[item.type],
        level: level(item.level),
        properties: item,
      });
    }
    return result.finish(dataset.title, normalizeBounds(dataset.bounds));
  }

  const unwrapNear = (longitude, target) => longitude + 360 * Math.round((target - longitude) / 360);
  const samePoint = (a, b) => Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON;
  const onMap = (point) => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
  const clamp = (value) => Math.max(0, Math.min(1, value));

  function between(a, b, fraction) {
    const point = { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
    if (typeof a.z === "number" && typeof b.z === "number") point.z = a.z + (b.z - a.z) * fraction;
    else if (fraction === 0 && typeof a.z === "number") point.z = a.z;
    else if (fraction === 1 && typeof b.z === "number") point.z = b.z;
    return point;
  }

  function clipSegment(a, b) {
    if (onMap(a) && onMap(b)) return [a, b];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let start = 0;
    let end = 1;
    const edges = [[-dx, a.x], [dx, 1 - a.x], [-dy, a.y], [dy, 1 - a.y]];
    for (const [direction, distance] of edges) {
      if (direction < 0) start = Math.max(start, distance / direction);
      else if (direction > 0) end = Math.min(end, distance / direction);
      else if (distance < 0) return null;
      if (start > end) return null;
    }
    return [start, end].map((fraction) => {
      const point = between(a, b, fraction);
      return { ...point, x: clamp(point.x), y: clamp(point.y) };
    });
  }

  function clipLine(points) {
    const paths = [];
    let path = null;
    for (let index = 1; index < points.length; index++) {
      const cut = clipSegment(points[index - 1], points[index]);
      if (!cut || samePoint(cut[0], cut[1])) {
        if (!cut) path = null;
        continue;
      }
      if (!path || !samePoint(path[path.length - 1], cut[0])) {
        path = [cut[0]];
        paths.push(path);
      }
      path.push(cut[1]);
    }
    return paths;
  }

  function clipRing(points) {
    let open = points.slice(0, -1);
    const edges = [["x", 0, 1], ["x", 1, -1], ["y", 0, 1], ["y", 1, -1]];
    for (const [axis, limit, direction] of edges) {
      if (!open.length) return [];
      const next = [];
      let previous = open[open.length - 1];
      for (const current of open) {
        const wasInside = (previous[axis] - limit) * direction >= 0;
        const isInside = (current[axis] - limit) * direction >= 0;
        if (wasInside !== isInside) {
          const intersection = between(previous, current, (limit - previous[axis]) / (current[axis] - previous[axis]));
          intersection[axis] = limit;
          next.push(intersection);
        }
        if (isInside) next.push(current);
        previous = current;
      }
      open = next;
    }
    return open.length < 3 ? [] : [...open, open[0]];
  }

  function project(dataset, bounds = dataset.bounds) {
    const box = normalizeBounds(bounds);
    const width = span(box);
    const height = box.north - box.south;
    const center = box.west + width / 2;
    const wrapStep = 360 / width;
    const output = { points: [], lines: [], polygons: [] };

    function point([longitude, latitude, z]) {
      const xy = { x: (longitude - box.west) / width, y: (box.north - latitude) / height };
      if (typeof z === "number") xy.z = z;
      return xy;
    }

    function path(positions, anchor = center) {
      let previous = anchor;
      return positions.map(([longitude, latitude, z]) => {
        previous = unwrapNear(longitude, previous);
        return point([previous, latitude, z]);
      });
    }

    function copies(points) {
      let min = Infinity;
      let max = -Infinity;
      for (const { x } of points) {
        min = Math.min(min, x);
        max = Math.max(max, x);
      }
      // Check the adjacent antimeridian wraps.
      return [0, -wrapStep, wrapStep].filter((shift) => max + shift >= 0 && min + shift <= 1);
    }

    function shifted(points, offset) {
      return offset === 0 ? points : points.map((item) => ({ ...item, x: item.x + offset }));
    }

    for (const item of dataset.features) {
      const { id, type, points, name, nameEn, kind, level: elevation } = item;
      const info = { id, name, nameEn, kind, level: elevation, ...infrastructureProperties(item, kind, type) };
      if (type === "point") {
        const [lon, lat, z] = points;
        const located = point([unwrapNear(lon, center), lat, z]);
        if (onMap(located)) output.points.push({ ...info, ...located });
      } else if (type === "line") {
        const line = path(points);
        for (const offset of copies(line)) {
          for (const part of clipLine(shifted(line, offset))) output.lines.push({ ...info, path: part });
        }
      } else {
        const outer = path(points[0]);
        const anchor = outer[0].x * width + box.west;
        const holes = points.slice(1).map((ring) => path(ring, anchor));
        for (const offset of copies(outer)) {
          const boundary = clipRing(shifted(outer, offset));
          if (!boundary.length) continue;
          const rings = [boundary];
          for (const hole of holes) {
            const clipped = clipRing(shifted(hole, offset));
            if (clipped.length) rings.push(clipped);
          }
          output.polygons.push({ ...info, rings });
        }
      }
    }
    return output;
  }

  function dimensions(bounds) {
    const box = normalizeBounds(bounds);
    const radians = Math.PI / 180;
    const kilometersPerDegree = 6371.0088 * radians;
    const latitude = (box.south + box.north) * 0.5 * radians;
    return {
      mapWidthKm: Math.max(0.001, span(box) * kilometersPerDegree * Math.cos(latitude)),
      mapHeightKm: Math.max(0.001, (box.north - box.south) * kilometersPerDegree),
    };
  }

  atlas.geojsonImport = { read, normalize, normalizeBounds, project, dimensions, limits };
})();
