(function () {
  'use strict';

  const app = globalThis.RandomMap ??= {};
  const RESOLUTIONS = Object.freeze({
    balanced: Object.freeze({ width: 161, height: 113 }),
    high: Object.freeze({ width: 321, height: 225 }),
    ultra: Object.freeze({ width: 481, height: 337 })
  });
  const NATIVE_LIMITS = Object.freeze({ width: 641, height: 449 });
  const DIRECTIONS = [-1, 0, 1];
  const PEAK_LIMITS = Object.freeze({ continent: 7000, archipelago: 5500, peninsula: 5500, highlands: 7000 });
  const MAP_SIZE_LIMITS = Object.freeze({ min: 0.001, max: 50000 });
  const EDIT_LIMITS = Object.freeze({ operations: 24, strokePoints: 256 });
  const strokeCache = new Map();
  const brushModels = new WeakMap();
  const SCOPES = {
    continent: {
      mapWidthKm: 2200, mapHeightKm: 1540, regionKind: 'country', density: [2.2, 28],
      populations: { capital: [500000, 3600000], city: [165000, 1200000], town: [18000, 120000], village: [1300, 13500] },
      placeKinds: { capital: 'continental-capital', city: 'metropolis', town: 'city', village: 'town' }
    },
    country: {
      mapWidthKm: 480, mapHeightKm: 336, regionKind: 'province', density: [1.6, 10],
      populations: { capital: [78000, 630000], city: [13500, 135000], town: [950, 14500], village: [90, 1800] },
      placeKinds: { capital: 'capital', city: 'city', town: 'town', village: 'village' }
    },
    province: {
      mapWidthKm: 150, mapHeightKm: 105, regionKind: 'district', density: [5.5, 52],
      populations: { capital: [29000, 205000], city: [5300, 51000], town: [450, 8700], village: [35, 1200] },
      placeKinds: { capital: 'provincial-capital', city: 'city', town: 'town', village: 'village' }
    },
    district: {
      mapWidthKm: 35, mapHeightKm: 24.5, regionKind: 'neighborhood', density: [12, 115],
      populations: { capital: [2300, 25000], city: [1100, 10500], town: [180, 2350], village: [15, 400] },
      placeKinds: { capital: 'district-seat', city: 'urban-center', town: 'neighborhood-center', village: 'hamlet' }
    }
  };
  const MIN_IMPORTED_HEIGHT = -12000;
  const MAX_IMPORTED_HEIGHT = 12000;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function createGrid({ width, height }) {
    const scale = (width - 1) / (RESOLUTIONS.balanced.width - 1);
    function coordinates(index) {
      return { x: index % width / (width - 1), y: Math.floor(index / width) / (height - 1) };
    }
    function distanceSquared(a, b) {
      const dx = a % width - b % width;
      const dy = Math.floor(a / width) - Math.floor(b / width);
      return dx * dx + dy * dy;
    }
    function textureIndex(index) {
      const x = Math.round((index % width) / scale);
      const y = Math.round(Math.floor(index / width) / scale);
      return y * RESOLUTIONS.balanced.width + x;
    }
    function eachNeighbor(index, callback) {
      const x = index % width;
      const y = Math.floor(index / width);
      for (const dy of DIRECTIONS) {
        if (y + dy < 0 || y + dy >= height) continue;
        for (const dx of DIRECTIONS) {
          if ((!dx && !dy) || x + dx < 0 || x + dx >= width) continue;
          callback(index + dy * width + dx, dx && dy ? Math.SQRT2 : 1);
        }
      }
    }
    return { width, height, length: width * height, scale, coordinates, distanceSquared, eachNeighbor, textureIndex };
  }

  const grids = Object.fromEntries(Object.entries(RESOLUTIONS).map(([key, size]) => [key, createGrid(size)]));

  function resolutionKey(value) {
    return typeof value === 'string' && Object.hasOwn(grids, value) ? value : 'balanced';
  }

  function seedNumber(seed) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    return hash | 0;
  }

  function cellNoise(x, y, seed) {
    let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }

  function noise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const dx = x - ix;
    const dy = y - iy;
    const sx = dx * dx * (3 - 2 * dx);
    const sy = dy * dy * (3 - 2 * dy);
    const a = cellNoise(ix, iy, seed);
    const b = cellNoise(ix + 1, iy, seed);
    const c = cellNoise(ix, iy + 1, seed);
    const d = cellNoise(ix + 1, iy + 1, seed);
    return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + c * (1 - sx) * sy + d * sx * sy;
  }

  function fractal(x, y, seed, persistence) {
    let total = 0;
    let weight = 1;
    let sum = 0;
    for (let oct = 0; oct < 5; oct++) {
      total += noise(x, y, seed + 127 * oct) * weight;
      sum += weight;
      x *= 2.07;
      y *= 2.07;
      weight *= persistence;
    }
    return total / sum;
  }

  function finiteNumber(value, fallback, min, max) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
    const number = Number(value);
    return Number.isFinite(number) ? clamp(number, min, max) : fallback;
  }

  function isPreset(preset) {
    return typeof preset === 'string' && Object.hasOwn(PEAK_LIMITS, preset);
  }

  function peakLimit(preset) {
    return PEAK_LIMITS[isPreset(preset) ? preset : 'continent'];
  }

  function scopeKey(value) {
    return typeof value === 'string' && Object.hasOwn(SCOPES, value) ? value : 'country';
  }

  function scopeSize(value) {
    const { mapWidthKm, mapHeightKm } = SCOPES[scopeKey(value)];
    return { mapWidthKm, mapHeightKm };
  }

  function landShape(preset, x, y, islands) {
    if (preset === 'archipelago') {
      let shape = -1;
      for (const island of islands) {
        shape = Math.max(shape, 1 - Math.hypot((x - island.x) / island.rx, (y - island.y) / island.ry));
      }
      return shape * 0.47 - 0.035;
    }
    if (preset === 'peninsula') {
      const spine = Math.sin(x * 3.8) * 0.13 + 0.09;
      const head = 1 - Math.hypot((x + 0.46) / 0.69, (y - spine) / 0.57);
      const west = 1 - Math.hypot((x + 0.97) / 0.53, (y + 0.05) / 1.08);
      const arm = 1 - Math.hypot((x - 0.02) / 0.48, (y - 0.35 - x * 0.58) / 0.27);
      return Math.max(head, west, arm) * 0.60;
    }
    if (preset === 'highlands') {
      const westernMass = 1 - Math.hypot((x + 0.22) / 1.07, (y + 0.2) / 1.07);
      const easternMass = 1 - Math.hypot((x - 0.50) / 0.62, (y - 0.17) / 0.82);
      return Math.max(westernMass, easternMass) * 0.60 + 0.045;
    }
    const angle = Math.atan2(y, x);
    const radius = 0.93 + 0.09 * Math.cos(3 * angle) + 0.07 * Math.sin(5 * angle);
    return (radius - Math.hypot(x * 0.96, y * 1.04)) * 0.56;
  }

  function createHeightfield(grid, settings) {
    const { length, coordinates } = grid;
    const { preset, seed, seaLevel, relief, roughness, peakHeight } = settings;
    const fields = new Float32Array(length);
    const mountains = new Float32Array(length);
    const islands = [];
    const jitter = (index) => cellNoise(index, 731, seed);
    for (let i = 0; i < 8 && preset === 'archipelago'; i++) {
      const angle = i * Math.PI * 2 / 8 + (jitter(i) - 0.5) * 0.52;
      const distance = 0.35 + jitter(i + 10) * 0.34;
      islands.push({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
        rx: 0.20 + jitter(i + 20) * 0.22,
        ry: 0.17 + jitter(i + 30) * 0.20
      });
    }
    const angle = preset === 'peninsula' ? (jitter(39) - 0.5) * 1.0 : jitter(39) * Math.PI * 2;
    const mirror = preset === 'peninsula' && jitter(43) > 0.5 ? -1 : 1;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const persistence = 0.35 + 0.38 * roughness;

    for (let i = 0; i < length; i++) {
      const point = coordinates(i);
      const u = 2 * point.x - 1;
      const v = 2 * point.y - 1;
      const x = (u * cos - v * sin) * mirror;
      const y = u * sin + v * cos;
      const wx = x + (noise(3 * x + 30, 3 * y + 24, seed + 59) - 0.5) * 0.40;
      const wy = y + (noise(3 * x + 34, 3 * y + 19, seed + 71) - 0.5) * 0.40;
      const detail = fractal(4.2 * wx + 15, 4.2 * wy + 27, seed + 89, persistence) - 0.5;
      fields[i] = landShape(preset, wx, wy, islands) + detail * (0.38 + roughness * 0.36);

      const ridge = 1 - Math.abs(2 * fractal(3.0 * wx + 41, 3.0 * wy + 42, seed + 131, persistence) - 1);
      const range = fractal(2.7 * wx + 54, 3.7 * wy + 55, seed + 107, persistence);
      const spine = Math.exp(-Math.pow((wy - 0.20 * Math.sin(3.7 * wx)) * 2.35, 2));
      const rangeMask = preset === 'highlands' ? 0.68 + spine * 0.32 : 0.28 + spine * 0.72;
      mountains[i] = clamp(range * 0.84 + Math.pow(ridge, 2.4) * 0.29 + detail * 0.24, 0, 1) * rangeMask;
    }

    const sorted = fields.slice().sort();
    const sea = clamp((seaLevel - 46) * 0.0048, sorted[length * 0.03 | 0], sorted[length * 0.95 | 0]);
    const availableHeight = sorted[length - 1] - sea;
    const elevation = new Float32Array(length);
    let highest = 0;
    for (let i = 0; i < length; i++) {
      const land = fields[i] - sea;
      const inland = clamp(land / availableHeight, 0, 1);
      const foothills = Math.pow(inland, 1.5) * (0.13 + relief * 0.18);
      const mountain = Math.pow(mountains[i], 1.45) * relief * Math.pow(inland, 0.59) * 1.16;
      elevation[i] = land > 0
        ? Math.max(0.01, (foothills + mountain) * peakHeight)
        : Math.min(-0.01, land * 2550);
      highest = Math.max(highest, elevation[i]);
    }
    if (highest > peakHeight) {
      const scale = peakHeight / highest;
      for (let i = 0; i < length; i++) if (elevation[i] > 0) elevation[i] *= scale;
    }
    return elevation;
  }

  function validBrushAspect(value) {
    return typeof value === 'number' && value >= MAP_SIZE_LIMITS.min / MAP_SIZE_LIMITS.max &&
      value <= MAP_SIZE_LIMITS.max / MAP_SIZE_LIMITS.min;
  }

  function normalizeStroke(entry) {
    const inRange = (value, min, max) => typeof value === 'number' && value >= min && value <= max;
    if (!entry || !inRange(entry.radius, 0.01, 0.4) || !inRange(entry.delta, -1200, 1200) ||
        !entry.delta || !validBrushAspect(entry.brushAspect) || !Array.isArray(entry.paths) ||
        !entry.paths.length || entry.paths.length > EDIT_LIMITS.strokePoints) return null;
    const paths = [];
    let remaining = EDIT_LIMITS.strokePoints;
    for (const path of entry.paths) {
      if (!Array.isArray(path) || !path.length || path.length > remaining) return null;
      const points = [];
      for (const point of path) {
        if (!point || !inRange(point.x, 0, 1) || !inRange(point.y, 0, 1)) return null;
        points.push({ x: point.x, y: point.y });
      }
      paths.push(points);
      remaining -= path.length;
    }
    return { paths, radius: entry.radius, delta: entry.delta, brushAspect: entry.brushAspect };
  }

  function segmentTree(segments) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const line of segments) {
      minX = Math.min(minX, line.minX);
      minY = Math.min(minY, line.minY);
      maxX = Math.max(maxX, line.maxX);
      maxY = Math.max(maxY, line.maxY);
    }
    const bounds = { minX, minY, maxX, maxY };
    if (segments.length <= 8) return { ...bounds, segments };
    if (maxX - minX >= maxY - minY) segments.sort((a, b) => a.minX + a.maxX - b.minX - b.maxX);
    else segments.sort((a, b) => a.minY + a.maxY - b.minY - b.maxY);
    const middle = segments.length >>> 1;
    return { ...bounds, left: segmentTree(segments.slice(0, middle)), right: segmentTree(segments.slice(middle)) };
  }

  function boxDistance(node, x, y) {
    const dx = Math.max(0, node.minX - x, x - node.maxX);
    const dy = Math.max(0, node.minY - y, y - node.maxY);
    return dx * dx + dy * dy;
  }

  function segmentDistance({ x0, y0, dx, dy, inverseLength }, x, y) {
    const u = x - x0;
    const v = y - y0;
    const t = clamp((u * dx + v * dy) * inverseLength, 0, 1);
    const a = u - dx * t;
    const b = v - dy * t;
    return a * a + b * b;
  }

  function nearestSegment(node, x, y, best) {
    if (node.segments) {
      for (const segment of node.segments) best = Math.min(best, segmentDistance(segment, x, y));
      return best;
    }
    let first = node.left;
    let second = node.right;
    let lowerFirst = boxDistance(first, x, y);
    let lowerSecond = boxDistance(second, x, y);
    if (lowerFirst > lowerSecond) {
      [first, second] = [second, first];
      [lowerFirst, lowerSecond] = [lowerSecond, lowerFirst];
    }
    if (lowerFirst < best) best = nearestSegment(first, x, y, best);
    if (lowerSecond < best) best = nearestSegment(second, x, y, best);
    return best;
  }

  function brushMetrics(grid, stroke) {
    const xMax = grid.width - 1;
    const yMax = grid.height - 1;
    const radius = stroke.radius * xMax;
    const yScale = xMax / (yMax * stroke.brushAspect);
    return { xMax, yMax, radius, yScale, cutoff: radius * radius };
  }

  function newStrokeSegments(stroke, { xMax, yMax, yScale }, seen, previous) {
    const segments = [];
    function addLine(a, b) {
      const forward = a.x < b.x || (a.x === b.x && a.y <= b.y);
      const first = forward ? a : b;
      const last = forward ? b : a;
      const signature = [first.x, first.y, last.x, last.y].join(',');
      if (seen.has(signature)) return;
      seen.add(signature);
      const x = first.x * xMax;
      const y = first.y * yMax;
      const dx = last.x * xMax - x;
      const dy = last.y * yMax - y;
      // Split long segments to tighten distance bounds.
      const parts = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 32));
      for (let i = 0; i < parts; i++) {
        const x0 = x + dx * i / parts;
        const y0 = (y + dy * i / parts) * yScale;
        const x1 = x + dx * (i + 1) / parts;
        const y1 = (y + dy * (i + 1) / parts) * yScale;
        const sx = x1 - x0;
        const sy = y1 - y0;
        const squareLength = sx * sx + sy * sy;
        // Treat subpixel segments as taps to avoid reciprocal overflow.
        segments.push({
          x0, y0, dx: sx, dy: sy, inverseLength: squareLength > 1e-16 ? 1 / squareLength : 0,
          minX: Math.min(x0, x1), maxX: Math.max(x0, x1),
          minY: Math.min(y0, y1), maxY: Math.max(y0, y1),
        });
      }
    }
    for (const [index, path] of stroke.paths.entries()) {
      const start = previous?.paths[index]?.length ?? 0;
      if (path.length === 1 && !start) addLine(path[0], path[0]);
      for (let i = Math.max(1, start); i < path.length; i++) addLine(path[i - 1], path[i]);
    }
    return segments;
  }

  function strokeBounds(box, { xMax, yMax, radius, yScale }) {
    return {
      left: Math.max(0, Math.floor(box.minX - radius)),
      right: Math.min(xMax, Math.ceil(box.maxX + radius)),
      top: Math.max(0, Math.floor((box.minY - radius) / yScale)),
      bottom: Math.min(yMax, Math.ceil((box.maxY + radius) / yScale)),
    };
  }

  function strokeOffset(distance, radius, delta) {
    const falloff = 1 - Math.sqrt(distance) / radius;
    return delta * falloff * falloff * (3 - 2 * falloff);
  }

  function strokeFootprint(grid, stroke) {
    const key = grid.width + 'x' + grid.height + ':' + JSON.stringify(stroke);
    const cached = strokeCache.get(key);
    if (cached) {
      strokeCache.delete(key);
      strokeCache.set(key, cached);
      return cached;
    }
    const metrics = brushMetrics(grid, stroke);
    const { radius, yScale, cutoff } = metrics;
    const index = segmentTree(newStrokeSegments(stroke, metrics, new Set()));
    const { left, right, top, bottom } = strokeBounds(index, metrics);
    const stride = right - left + 1;
    const values = new Float32Array(stride * (bottom - top + 1));
    for (let row = top; row <= bottom; row++) {
      const y = row * yScale;
      for (let x = left; x <= right; x++) {
        const distance = nearestSegment(index, x, y, cutoff);
        if (distance < cutoff) values[(row - top) * stride + x - left] = strokeOffset(distance, radius, stroke.delta);
      }
    }
    const footprint = { left, top, stride, values };
    strokeCache.set(key, footprint);
    if (strokeCache.size > EDIT_LIMITS.operations) strokeCache.delete(strokeCache.keys().next().value);
    return footprint;
  }

  function editOffsets(grid, entries) {
    const { width, height, length } = grid;
    const offsets = new Float32Array(length);
    const xMax = width - 1;
    const yMax = height - 1;
    for (const entry of entries.slice(0, EDIT_LIMITS.operations)) {
      if (!entry || typeof entry !== 'object') continue;
      if (Object.hasOwn(entry, 'paths')) {
        const stroke = normalizeStroke(entry);
        if (!stroke) continue;
        const { left, top, stride, values } = strokeFootprint(grid, stroke);
        const rows = values.length / stride;
        for (let row = 0; row < rows; row++) {
          const gridStart = (top + row) * width + left;
          const source = row * stride;
          for (let column = 0; column < stride; column++) offsets[gridStart + column] += values[source + column];
        }
        continue;
      }
      const x = finiteNumber(entry.x, NaN, 0, 1) * xMax;
      const y = finiteNumber(entry.y, NaN, 0, 1) * yMax;
      const radius = finiteNumber(entry.radius, NaN, 0.01, 0.4) * xMax;
      const delta = finiteNumber(entry.delta, NaN, -1200, 1200);
      if (![x, y, radius, delta].every(Number.isFinite) || !delta) continue;
      // Keep legacy stamps circular in grid units.
      const aspect = entry.brushAspect;
      const radiusY = validBrushAspect(aspect) ? radius / xMax * yMax * aspect : radius;
      const yScale = radius / radiusY;
      const top = Math.max(0, Math.floor(y - radiusY));
      const bottom = Math.min(yMax, Math.ceil(y + radiusY));
      const left = Math.max(0, Math.floor(x - radius));
      const right = Math.min(xMax, Math.ceil(x + radius));
      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          const falloff = Math.max(0, 1 - Math.hypot(column - x, (row - y) * yScale) / radius);
          offsets[row * width + column] += delta * falloff * falloff * (3 - 2 * falloff);
        }
      }
    }

    return offsets;
  }

  function applyTerrainEdits(elevation, baseElevation, offsets, peakHeight, imported, bathymetry) {
    const length = elevation.length;
    if (imported) {
      for (let i = 0; i < length; i++) {
        elevation[i] = clamp(baseElevation[i] + offsets[i], MIN_IMPORTED_HEIGHT, MAX_IMPORTED_HEIGHT);
      }
      return 1;
    }

    const minimum = Math.ceil(length * 0.02);
    function retainsLandAndWater(scale) {
      let land = 0;
      for (let i = 0; i < length; i++) if (baseElevation[i] + offsets[i] * scale > 0) land++;
      return land >= minimum && land <= length - minimum;
    }
    let scale = 1;
    if (!retainsLandAndWater(scale)) {
      let low = 0;
      let high = 1;
      for (let i = 0; i < 12; i++) {
        const middle = (low + high) / 2;
        if (retainsLandAndWater(middle)) low = middle;
        else high = middle;
      }
      scale = low;
    }
    const minimumElevation = bathymetry ? MIN_IMPORTED_HEIGHT : -3000;
    for (let i = 0; i < length; i++) {
      elevation[i] = clamp(baseElevation[i] + offsets[i] * scale, minimumElevation, peakHeight);
    }
    return scale;
  }

  function extendsStroke(previous, next) {
    if (!previous || previous.radius !== next.radius || previous.delta !== next.delta ||
        previous.brushAspect !== next.brushAspect || previous.paths.length > next.paths.length) return false;
    for (const [index, path] of previous.paths.entries()) {
      const extended = next.paths[index];
      // Replace the tap when its path gains a segment.
      if (path.length > extended.length || (path.length === 1 && extended.length > 1)) return false;
      for (let i = 0; i < path.length; i++) {
        if (path[i].x !== extended[i].x || path[i].y !== extended[i].y) return false;
      }
    }
    return true;
  }

  function previewBiome(height, previous) {
    if (height <= 0) return 0;
    if (height > 3200) return 6;
    if (height > 1790 || (previous === 5 && height > 820)) return 5;
    if (height > 970) return 4;
    if (!previous) return height < 76 ? 1 : 2;
    if (previous >= 4 && previous <= 6) return 2;
    return previous;
  }

  function createBrushPreview(world) {
    const model = brushModels.get(world);
    if (!model || model.operationCount >= EDIT_LIMITS.operations) return () => world;
    const { grid, baseElevation, priorOffsets, peakHeight, imported, bathymetry } = model;
    const { width, length } = grid;
    const { waterLevel } = world;
    const draft = {
      ...world, elevation: new Float32Array(length), biomes: new Uint8Array(length),
      stats: { ...world.stats },
    };
    const distances = new Float64Array(length);
    const offsets = new Float32Array(length);
    const seen = new Set();
    let previous;

    return (entry) => {
      const stroke = normalizeStroke(entry);
      if (!stroke) return world;
      const metrics = brushMetrics(grid, stroke);
      const { cutoff, yScale, radius } = metrics;
      const extending = extendsStroke(previous, stroke);
      if (!extending) {
        distances.fill(cutoff);
        if (priorOffsets) offsets.set(priorOffsets);
        else offsets.fill(0);
        seen.clear();
      }
      const segments = newStrokeSegments(stroke, metrics, seen, extending ? previous : null);
      previous = stroke;
      if (!segments.length) return draft;

      // Index rewritten or batched paths.
      const indexed = !extending || segments.length > 16;
      const shapes = indexed ? [segmentTree(segments)] : segments;
      for (const shape of shapes) {
        const { left, right, top, bottom } = strokeBounds(shape, metrics);
        for (let row = top; row <= bottom; row++) {
          const y = row * yScale;
          for (let x = left, i = row * width + left; x <= right; x++, i++) {
            const best = distances[i];
            if (!best) continue;
            const distance = indexed ? nearestSegment(shape, x, y, best) : segmentDistance(shape, x, y);
            if (distance >= best) continue;
            distances[i] = distance;
            const added = Math.fround(strokeOffset(distance, radius, stroke.delta));
            offsets[i] = (priorOffsets ? priorOffsets[i] : 0) + added;
          }
        }
      }

      draft.stats.terrainEditScale = applyTerrainEdits(draft.elevation, baseElevation, offsets, peakHeight, imported, bathymetry);
      let minimum = Infinity;
      let maximum = -Infinity;
      let land = 0;
      for (let i = 0; i < length; i++) {
        const value = draft.elevation[i];
        const relative = waterLevel ? Math.fround(value - waterLevel) : value;
        minimum = Math.min(minimum, value);
        maximum = Math.max(maximum, value);
        if (relative > 0) land++;
        draft.biomes[i] = value === world.elevation[i] ? world.biomes[i] : previewBiome(relative, world.biomes[i]);
      }
      draft.stats.minElevation = minimum;
      draft.stats.maxElevation = maximum;
      draft.stats.maxDepth = Math.max(0, waterLevel - minimum);
      draft.stats.landPercent = land / length * 100;
      draft.stats.landArea = land / length * draft.stats.mapWidthKm * draft.stats.mapHeightKm;
      draft.coastlines = levelPaths(draft, waterLevel);
      draft.revision = (draft.revision || 0) + 1;
      return draft;
    };
  }

  class MinHeap {
    items = [];

    push(index, priority) {
      const items = this.items;
      let i = items.length;
      const item = { index, priority };
      items.push(item);
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (items[parent].priority <= priority) break;
        items[i] = items[parent];
        i = parent;
      }
      items[i] = item;
    }

    pop() {
      const items = this.items;
      const root = items[0];
      const end = items.pop();
      if (!items.length) return root;
      let i = 0;
      let child = 1;
      while (child < items.length) {
        const right = child + 1;
        if (right < items.length && items[right].priority < items[child].priority) child = right;
        if (end.priority <= items[child].priority) break;
        items[i] = items[child];
        i = child;
        child = 2 * i + 1;
      }
      items[i] = end;
      return root;
    }
  }

  function buildDrainage(grid, elevation, fillSinks, maxElevation = Infinity) {
    const { width, height, length, scale, eachNeighbor } = grid;
    const order = [];
    const flowTo = new Int32Array(length).fill(-1);
    const visited = new Uint8Array(length);
    const distance = new Uint32Array(length);
    const flow = new Uint32Array(length);
    const heap = new MinHeap();
    for (let i = 0; i < length; i++) {
      const x = i % width;
      const y = Math.floor(i / width);
      if (elevation[i] > 0 && x > 0 && x < width - 1 && y > 0 && y < height - 1) continue;
      visited[i] = 1;
      flow[i] = elevation[i] > 0 ? 1 : 0;
      heap.push(i, elevation[i]);
    }

    // Connect natural basins at their lowest spill point.
    while (heap.items.length) {
      const { index, priority } = heap.pop();
      order.push(index);
      eachNeighbor(index, (next, step) => {
        if (visited[next]) return;
        visited[next] = 1;
        flowTo[next] = index;
        distance[next] = distance[index] + 1;
        flow[next] = 1;
        const spill = Math.min(maxElevation, Math.max(elevation[next], priority + step * 0.02 / scale));
        if (fillSinks) elevation[next] = spill;
        heap.push(next, spill);
      });
    }
    for (let i = order.length - 1; i >= 0; i--) {
      const index = order[i];
      const downstream = flowTo[index];
      if (downstream >= 0) flow[downstream] += flow[index];
    }
    return { distance, flow, flowTo };
  }

  function softenRiver(path, world) {
    const points = [path[0]];
    let previous = sample(world, path[0].x, path[0].y);
    for (let i = 1; i < path.length - 1; i++) {
      const a = path[i - 1];
      const b = path[i];
      const c = path[i + 1];
      const entry = { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 };
      const exit = { x: c.x * 0.25 + b.x * 0.75, y: c.y * 0.25 + b.y * 0.75 };
      const entryHeight = sample(world, entry.x, entry.y);
      const exitHeight = sample(world, exit.x, exit.y);
      const nextHeight = sample(world, c.x, c.y);
      if (entryHeight <= previous && exitHeight <= entryHeight && nextHeight <= exitHeight) {
        points.push(entry, exit);
        previous = exitHeight;
      } else {
        points.push(b);
        previous = sample(world, b.x, b.y);
      }
    }
    points.push(path.at(-1));
    return points;
  }

  function traceRivers(grid, elevation, drainage, count) {
    const { width, height, length, scale, coordinates } = grid;
    const { distance, flow, flowTo } = drainage;
    const candidates = [];
    const rivers = [];
    const wet = new Uint8Array(length);
    if (!count) return { rivers, wet };
    const surface = { width, height, elevation };
    for (let i = 0; i < length; i++) {
      if (distance[i] < 6 * scale || flow[i] < 5 * scale * scale || elevation[i] <= 0) continue;
      const score = Math.pow(flow[i], 0.56) * Math.pow(distance[i], 0.96) * Math.pow(20 + elevation[i], 0.14);
      candidates.push({ index: i, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const candidate of candidates) {
      const path = [];
      let cell = candidate.index;
      while (cell >= 0 && !wet[cell] && elevation[cell] > 0) {
        const downstream = flowTo[cell];
        if (downstream >= 0 && elevation[downstream] > elevation[cell] + 0.05) break;
        path.push(cell);
        cell = downstream;
      }
      if (path.length < 7 * scale || (cell >= 0 && !wet[cell] && elevation[cell] > 0)) continue;
      if (elevation[path[0]] - elevation[cell >= 0 ? cell : path.at(-1)] < 3) continue;
      for (const i of path) wet[i] = 1;
      if (cell >= 0) path.push(cell);
      rivers.push(softenRiver(path.map(coordinates), surface));
      if (rivers.length >= count) break;
    }
    return { rivers, wet };
  }

  function classify(grid, elevation, wet, seed) {
    const { width, length, scale, coordinates, eachNeighbor } = grid;
    const biomes = new Uint8Array(length);
    const coastDistance = new Float32Array(length).fill(Infinity);
    const slope = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      if (elevation[i] <= 0) {
        coastDistance[i] = 0;
        continue;
      }
      eachNeighbor(i, (next, step) => {
        slope[i] = Math.max(slope[i], Math.abs(elevation[i] - Math.max(0, elevation[next])) / step * scale);
      });
      if (i % width) coastDistance[i] = Math.min(coastDistance[i], coastDistance[i - 1] + 1);
      if (i >= width) coastDistance[i] = Math.min(coastDistance[i], coastDistance[i - width] + 1);
    }
    for (let i = length - 1; i >= 0; i--) {
      if (i % width < width - 1) coastDistance[i] = Math.min(coastDistance[i], coastDistance[i + 1] + 1);
      if (i < length - width) coastDistance[i] = Math.min(coastDistance[i], coastDistance[i + width] + 1);
    }
    for (let i = 0; i < length; i++) {
      if (elevation[i] <= 0) continue;
      const { x, y } = coordinates(i);
      const height = elevation[i];
      const coast = coastDistance[i] / scale;
      const rain = fractal(x * 5.3 + 22, y * 5.3 + 32, seed + 709, 0.55) + Math.exp(-coast / 13) * 0.12;
      const temperature = 0.74 + y * 0.22 + 0.15 * noise(x * 3.9, y * 3.9, seed + 771);
      if (height > 2250 + temperature * 1150) biomes[i] = 6;
      else if (height > 1790 || (height > 820 && slope[i] > 200)) biomes[i] = 5;
      else if (height > 970) biomes[i] = 4;
      else if (height < 95 && wet[i] && rain > 0.55) biomes[i] = 8;
      else if (coast <= 2 && height < 76 && slope[i] < 110) biomes[i] = 1;
      else if (rain > 0.53) biomes[i] = 3;
      else if (rain < 0.34 && temperature > 0.83) biomes[i] = 7;
      else biomes[i] = 2;
    }
    return { biomes, coastDistance, slope };
  }

  function selectSites(grid, land, count, suitability, separation, options = {}) {
    const { length, distanceSquared } = grid;
    const sites = [];
    const nearest = new Float32Array(length).fill(Infinity);
    for (let i = 0; i < count; i++) {
      let best = -1;
      let bestScore = -Infinity;
      for (const cell of land) {
        if (nearest[cell] <= (options.minDistance ?? 0)) continue;
        const spread = sites.length ? Math.sqrt(nearest[cell]) / separation : 1;
        const score = suitability[cell] * Math.min(options.maxSpread ?? 2.5, spread) + (options.bonus?.(cell) ?? 0);
        if (score <= bestScore) continue;
        best = cell;
        bestScore = score;
      }
      if (best < 0) break;
      sites.push(best);
      options.onSelect?.(best);
      for (const cell of land) nearest[cell] = Math.min(nearest[cell], distanceSquared(cell, best));
    }
    return sites;
  }

  function divideRegions(grid, elevation, land, sites, settings) {
    const { length, scale, coordinates, distanceSquared, eachNeighbor } = grid;
    const { seed, mapWidthKm, mapHeightKm, admin } = settings;
    const regionIds = new Int16Array(length).fill(-1);
    const distances = new Float32Array(length).fill(Infinity);
    const surface = new Float32Array(length);
    const heap = new MinHeap();
    for (const cell of land) {
      const { x, y } = coordinates(cell);
      surface[cell] = 0.72 + fractal(9 * x, 9 * y, seed + 900, 0.56) * 0.75;
    }
    sites.forEach((cell, id) => {
      distances[cell] = 0;
      regionIds[cell] = id;
      heap.push(cell, 0);
    });
    while (heap.items.length) {
      const { index, priority } = heap.pop();
      if (priority > distances[index]) continue;
      eachNeighbor(index, (next, step) => {
        if (elevation[next] <= 0) return;
        const climb = Math.abs(elevation[next] - elevation[index]) * scale / 590;
        const cost = Math.fround(priority + step * (surface[next] + climb));
        if (cost >= distances[next]) return;
        distances[next] = cost;
        regionIds[next] = regionIds[index];
        heap.push(next, cost);
      });
    }

    const counts = new Uint32Array(sites.length);
    for (const cell of land) {
      if (regionIds[cell] < 0) {
        let closest = Infinity;
        sites.forEach((site, id) => {
          const distance = distanceSquared(cell, site);
          if (distance >= closest) return;
          closest = distance;
          regionIds[cell] = id;
        });
      }
      counts[regionIds[cell]]++;
    }
    const areaPerCell = mapWidthKm * mapHeightKm / length;
    const regions = sites.map((cell, id) => ({
      id, ...coordinates(cell), kind: admin.regionKind, area: counts[id] * areaPerCell, population: 0
    }));
    return { regionIds, regions };
  }

  function createPlaces(grid, elevation, relative, land, geography, administrative, wet, settings) {
    const { length, scale, coordinates, eachNeighbor, textureIndex } = grid;
    const { biomes, slope, coastDistance } = geography;
    const { regionIds, regions } = administrative;
    const quality = new Float32Array(length);
    for (const cell of land) {
      const distance = coastDistance[cell] / scale;
      const coast = distance >= 2 && distance < 12 ? 0.30 : 0;
      let nearWater = 0;
      eachNeighbor(cell, (next) => { if (wet[next]) nearWater = 0.32; });
      const soil = [0, 0.61, 1.12, 0.92, 0.65, 0.48, 0.37, 0.64, 0.65][biomes[cell]];
      const elevationPenalty = Math.min(0.50, relative[cell] / 4500);
      const slopePenalty = Math.min(0.36, slope[cell] / 370);
      const jitter = cellNoise(textureIndex(cell), 1153, settings.seed) * 0.14;
      quality[cell] = Math.max(0.12, soil + coast + nearWater + jitter - elevationPenalty - slopePenalty - (wet[cell] ? 0.45 : 0));
    }
    const represented = new Uint16Array(regions.length);
    const count = settings.settlementCount;
    const separation = Math.sqrt(land.length / count) * 0.75;
    const selected = selectSites(grid, land, count, quality, separation, {
      minDistance: 8 * scale * scale,
      maxSpread: 2,
      bonus: (cell) => represented[regionIds[cell]] ? 0 : 0.65,
      onSelect: (cell) => { represented[regionIds[cell]]++; }
    });

    const { admin, mapWidthKm, mapHeightKm } = settings;
    const extentRatio = (mapWidthKm * mapHeightKm) / (admin.mapWidthKm * admin.mapHeightKm);
    const populationScale = clamp(Math.sqrt(extentRatio), 0.02, 3);
    const settlements = selected.map((cell, id) => {
      const kind = id === 0 ? 'capital' : id <= count * 0.13 ? 'city' : id <= count * 0.56 ? 'town' : 'village';
      const [min, max] = admin.populations[kind];
      const fraction = Math.pow(cellNoise(textureIndex(cell), 1213, settings.seed), 1.8);
      const population = Math.max(1, Math.round((min + (max - min) * fraction) * populationScale));
      const regionId = regionIds[cell];
      regions[regionId].population += population;
      return { id, ...coordinates(cell), elevation: elevation[cell], regionId, population, kind, placeKind: admin.placeKinds[kind] };
    });
    const [minDensity, maxDensity] = admin.density;
    for (const region of regions) {
      const density = minDensity + cellNoise(region.id, 1241, settings.seed) * (maxDensity - minDensity);
      region.population += Math.round(region.area * density);
    }
    return settlements;
  }

  function findPeaks(grid, elevation, relative, land, maxRelativeElevation) {
    const { scale, coordinates, eachNeighbor, distanceSquared } = grid;
    const candidates = [];
    for (const index of land) {
      if (relative[index] < maxRelativeElevation * 0.40) continue;
      let highest = true;
      let raised = false;
      eachNeighbor(index, (next) => {
        if (elevation[next] > elevation[index] || (next < index && elevation[next] === elevation[index])) highest = false;
        if ((elevation[index] - elevation[next]) * scale > 1) raised = true;
      });
      if (highest && raised) candidates.push(index);
    }
    candidates.sort((a, b) => elevation[b] - elevation[a]);
    const selected = [];
    for (const index of candidates) {
      if (selected.some((other) => distanceSquared(index, other) < 13 * 13 * scale * scale)) continue;
      selected.push(index);
      if (selected.length >= 10) break;
    }
    return selected.map((index, id) => ({ id, ...coordinates(index), elevation: elevation[index] }));
  }

  function stitchPaths(points, segments) {
    const adjacent = new Map();
    segments.forEach(([a, b], id) => {
      if (!adjacent.has(a)) adjacent.set(a, []);
      if (!adjacent.has(b)) adjacent.set(b, []);
      adjacent.get(a).push(id);
      adjacent.get(b).push(id);
    });
    const paths = [];
    const visited = new Uint8Array(segments.length);
    function trace(first, firstSegment) {
      const path = [points.get(first)];
      let endpoint = first;
      let segment = firstSegment;
      while (segment !== undefined) {
        visited[segment] = 1;
        const [a, b] = segments[segment];
        endpoint = endpoint === a ? b : a;
        path.push(points.get(endpoint));
        const next = adjacent.get(endpoint);
        segment = next.length === 2 ? next.find((id) => !visited[id]) : undefined;
      }
      paths.push(path);
    }
    for (const [endpoint, around] of adjacent) {
      if (around.length !== 2) for (const id of around) if (!visited[id]) trace(endpoint, id);
    }
    segments.forEach(([a], id) => { if (!visited[id]) trace(a, id); });
    return paths;
  }

  function levelPaths(world, level) {
    const { width, height, elevation } = world;
    const points = new Map();
    const segments = [];
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width - 1; x++) {
        const index = y * width + x;
        const a = elevation[index] - level;
        const b = elevation[index + 1] - level;
        const c = elevation[index + width + 1] - level;
        const d = elevation[index + width] - level;
        const inside = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
        if (inside === 0 || inside === 15) continue;
        const crossings = [];
        function cross(id, px, py) {
          points.set(id, { x: px / (width - 1), y: py / (height - 1) });
          crossings.push(id);
        }
        if ((a > 0) !== (b > 0)) cross(2 * index, x + a / (a - b), y);
        if ((b > 0) !== (c > 0)) cross(2 * (index + 1) + 1, x + 1, y + b / (b - c));
        if ((d > 0) !== (c > 0)) cross(2 * (index + width), x + d / (d - c), y + 1);
        if ((a > 0) !== (d > 0)) cross(2 * index + 1, x, y + a / (a - d));
        if (crossings.length === 2) segments.push(crossings);
        else if ((a * c - b * d) >= 0) segments.push([crossings[0], crossings[1]], [crossings[2], crossings[3]]);
        else segments.push([crossings[0], crossings[3]], [crossings[1], crossings[2]]);
      }
    }
    return stitchPaths(points, segments);
  }

  function borderPaths(grid, regionIds) {
    const { width, height } = grid;
    const points = new Map();
    const segments = [];
    const stride = 2 * width;
    function point(x, y) {
      const id = (y + 1) * stride + x + 1;
      points.set(id, {
        x: clamp(x / (2 * (width - 1)), 0, 1),
        y: clamp(y / (2 * (height - 1)), 0, 1)
      });
      return id;
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const region = regionIds[index];
        if (region < 0) continue;
        const east = regionIds[index + 1];
        const south = regionIds[index + width];
        if (x < width - 1 && east >= 0 && east !== region) {
          segments.push([point(2 * x + 1, 2 * y - 1), point(2 * x + 1, 2 * y + 1)]);
        }
        if (y < height - 1 && south >= 0 && south !== region) {
          segments.push([point(2 * x - 1, 2 * y + 1), point(2 * x + 1, 2 * y + 1)]);
        }
      }
    }
    return stitchPaths(points, segments);
  }

  function importedElevation(grid, source) {
    const { width, height, length } = grid;
    if (source.vectorOnly) return new Float32Array(length);
    if (!Number.isInteger(source.width) || source.width < 2 || source.width > NATIVE_LIMITS.width ||
        !Number.isInteger(source.height) || source.height < 2 || source.height > NATIVE_LIMITS.height) {
      throw new Error('높이맵 원본 격자의 크기가 올바르지 않습니다.');
    }
    if (!(source.elevation instanceof Float32Array) || source.elevation.length !== source.width * source.height ||
        !source.elevation.every((value) => value >= MIN_IMPORTED_HEIGHT && value <= MAX_IMPORTED_HEIGHT)) {
      throw new Error('가져온 고도는 −12,000~12,000 m 범위의 숫자여야 합니다.');
    }
    if (source.width === width && source.height === height) return source.elevation.slice();
    const elevation = new Float32Array(length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        elevation[y * width + x] = sample(source, x / (width - 1), y / (height - 1));
      }
    }
    return elevation;
  }

  function generate(options = {}, source) {
    const resolution = resolutionKey(options.resolution);
    const grid = grids[resolution];
    const { width, height, length, scale, textureIndex } = grid;
    const scope = scopeKey(options.scope);
    const admin = SCOPES[scope];
    const sourceKind = source ? (source.vectorOnly ? 'vectors' : 'elevation') : 'procedural';
    const preset = isPreset(options.preset) ? options.preset : 'continent';
    const maximumPeak = peakLimit(preset);
    const waterLevel = sourceKind === 'elevation'
      ? finiteNumber(source.waterLevel, finiteNumber(options.waterLevel, 0, MIN_IMPORTED_HEIGHT, MAX_IMPORTED_HEIGHT), MIN_IMPORTED_HEIGHT, MAX_IMPORTED_HEIGHT)
      : 0;
    const { min, max } = MAP_SIZE_LIMITS;
    const settings = {
      admin,
      mapWidthKm: finiteNumber(source ? source.mapWidthKm : options.mapWidthKm, admin.mapWidthKm, min, max),
      mapHeightKm: finiteNumber(source ? source.mapHeightKm : options.mapHeightKm, admin.mapHeightKm, min, max),
      seed: seedNumber(typeof options.seed === 'string' ? options.seed.slice(0, 96) : 'atlas-2026'),
      preset,
      seaLevel: finiteNumber(options.seaLevel, 46, 0, 100),
      relief: finiteNumber(options.relief, 62, 0, 100) / 100,
      roughness: finiteNumber(options.roughness, 48, 0, 100) / 100,
      regionCount: Math.round(finiteNumber(options.regionCount, 8, 3, 24)),
      settlementCount: Math.round(finiteNumber(options.settlementCount, 17, 4, 36)),
      riverCount: Math.round(finiteNumber(options.riverCount, 8, 0, 16)),
      peakHeight: finiteNumber(options.peakHeight, maximumPeak, 1000, maximumPeak)
    };
    const { mapWidthKm, mapHeightKm } = settings;
    const elevation = source ? importedElevation(grid, source) : createHeightfield(grid, settings);
    const bathymetry = !source && options.bathymetry !== false;
    const world = { width, height, elevation, scope, sourceKind, waterLevel, resolution, bathymetry };
    if (sourceKind === 'vectors') {
      return {
        ...world, biomes: new Uint8Array(length).fill(2), regionIds: new Int16Array(length).fill(-1),
        regions: [], settlements: [], peaks: [], rivers: [], coastlines: [], borders: [],
        stats: { scope, waterLevel, landPercent: 0, landArea: 0, minElevation: 0, maxElevation: 0, maxDepth: 0,
          mapWidthKm, mapHeightKm, terrainEditScale: 1, population: 0 }
      };
    }

    let drainage = source ? null : buildDrainage(grid, elevation, true, settings.peakHeight);
    const hasEdits = Array.isArray(options.terrainEdits) && options.terrainEdits.length;
    const generatedCoast = !source && !hasEdits ? levelPaths(world, waterLevel) : null;
    if (!source) {
      if (app.bathymetry) {
        app.bathymetry.apply(elevation, {
          width, height, waterLevel, mapWidthKm, mapHeightKm, seed: settings.seed, enabled: bathymetry,
        });
      } else if (!bathymetry) {
        for (let i = 0; i < length; i++) if (elevation[i] <= waterLevel) elevation[i] = waterLevel - 1;
      }
    }
    const imported = Boolean(source);
    const baseElevation = hasEdits ? elevation.slice() : elevation;
    const priorOffsets = hasEdits ? editOffsets(grid, options.terrainEdits) : null;
    const terrainEditScale = priorOffsets
      ? applyTerrainEdits(elevation, baseElevation, priorOffsets, settings.peakHeight, imported, bathymetry) : 1;
    const relative = waterLevel ? elevation.map((height) => height - waterLevel) : elevation;
    if (!drainage || hasEdits) drainage = buildDrainage(grid, relative, false);
    const { rivers, wet } = traceRivers(grid, relative, drainage, settings.riverCount);
    const geography = classify(grid, relative, wet, settings.seed);
    const land = [];
    const suitability = new Float32Array(length);
    let minElevation = Infinity;
    let maxElevation = -Infinity;
    for (let i = 0; i < length; i++) {
      minElevation = Math.min(minElevation, elevation[i]);
      maxElevation = Math.max(maxElevation, elevation[i]);
      if (relative[i] <= 0) continue;
      land.push(i);
      suitability[i] = 0.85 + cellNoise(textureIndex(i), 923, settings.seed) * 0.25 + Math.min(12, geography.coastDistance[i] / scale) * 0.025;
    }
    const regionSites = selectSites(grid, land, settings.regionCount, suitability, Math.sqrt(land.length / settings.regionCount));
    const administrative = divideRegions(grid, relative, land, regionSites, settings);
    const settlements = createPlaces(grid, elevation, relative, land, geography, administrative, wet, settings);
    const peaks = findPeaks(grid, elevation, relative, land, maxElevation - waterLevel);
    const stats = {
      scope,
      waterLevel,
      landPercent: land.length / length * 100,
      minElevation,
      maxElevation,
      maxDepth: Math.max(0, waterLevel - minElevation),
      landArea: land.length / length * mapWidthKm * mapHeightKm,
      mapWidthKm,
      mapHeightKm,
      terrainEditScale,
      population: administrative.regions.reduce((total, region) => total + region.population, 0)
    };
    const committed = {
      ...world, biomes: geography.biomes, ...administrative, settlements, rivers, peaks, stats,
      coastlines: generatedCoast ?? levelPaths(world, waterLevel), borders: borderPaths(grid, administrative.regionIds)
    };
    brushModels.set(committed, {
      grid, baseElevation, priorOffsets, imported, bathymetry, peakHeight: settings.peakHeight,
      operationCount: Math.min(hasEdits || 0, EDIT_LIMITS.operations),
    });
    return committed;
  }

  function crossingCount(world, step) {
    const { width, height, elevation } = world;
    let count = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const band = Math.ceil(elevation[index] / step);
        if (x + 1 < width) count += Math.abs(band - Math.ceil(elevation[index + 1] / step));
        if (y + 1 < height) count += Math.abs(band - Math.ceil(elevation[index + width] / step));
      }
    }
    return count;
  }

  function contours(world, interval) {
    const requested = Math.round(finiteNumber(interval, 250, 50, 2000));
    let step = requested;
    const includeDepth = world.sourceKind === 'elevation' || world.bathymetry;
    if (includeDepth || resolutionKey(world.resolution) !== 'balanced') {
      // Coarsen dense contours to fit the vector budget.
      const budget = 450000;
      let crossings = crossingCount(world, step);
      while (crossings > budget) {
        step *= Math.max(2, Math.ceil(crossings / budget));
        crossings = crossingCount(world, step);
      }
    }
    const lines = [];
    const first = includeDepth ? (Math.floor(world.stats.minElevation / step) + 1) * step : step;
    for (let level = first; level < world.stats.maxElevation; level += step) {
      if (level === world.waterLevel) continue;
      const paths = levelPaths(world, level);
      if (paths.length) lines.push({ level, paths });
    }
    Object.defineProperty(lines, 'interval', { value: step });
    return lines;
  }

  function sample(world, x, y) {
    const { elevation, width, height } = world;
    const px = clamp(x, 0, 1) * (width - 1);
    const py = clamp(y, 0, 1) * (height - 1);
    const x0 = Math.floor(px);
    const x1 = Math.min(width - 1, x0 + 1);
    const y0 = Math.floor(py);
    const y1 = Math.min(height - 1, y0 + 1);
    const u = px - x0;
    const v = py - y0;
    const a = elevation[y0 * width + x0] * (1 - u) + elevation[y0 * width + x1] * u;
    const b = elevation[y1 * width + x0] * (1 - u) + elevation[y1 * width + x1] * u;
    return a * (1 - v) + b * v;
  }

  app.terrain = {
    generate, contours, sample, peakLimit, scopeSize, mapSizeLimits: MAP_SIZE_LIMITS,
    normalizeStroke, editLimits: EDIT_LIMITS,
    createBrushPreview,
    resolutions: RESOLUTIONS, nativeLimits: NATIVE_LIMITS, ...RESOLUTIONS.balanced
  };
}());
