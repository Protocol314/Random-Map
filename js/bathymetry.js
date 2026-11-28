(() => {
  "use strict";

  const atlas = globalThis.RandomMap ??= {};
  const flatDepth = 1;
  const lakeDepth = 2;
  const unit = (value) => Math.max(0, Math.min(1, value));

  function edgeConnectedWater(elevation, width, height, waterLevel) {
    const ocean = new Uint8Array(elevation.length);
    const pending = new Uint32Array(elevation.length);
    let tail = 0;
    const visit = (index) => {
      if (ocean[index] || elevation[index] > waterLevel) return;
      ocean[index] = 1;
      pending[tail++] = index;
    };
    const bottom = (height - 1) * width;
    for (let x = 0; x < width; x++) {
      visit(x);
      visit(bottom + x);
    }
    for (let row = width; row < bottom; row += width) {
      visit(row);
      visit(row + width - 1);
    }
    for (let head = 0; head < tail; head++) {
      const index = pending[head];
      const x = index % width;
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      if (index >= width) visit(index - width);
      if (index < bottom) visit(index + width);
    }
    return { ocean, oceanCells: tail };
  }

  function nearestLand(elevation, width, height, waterLevel, spacingX, spacingY) {
    const horizontal = new Int32Array(elevation.length).fill(-1);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let land = -1;
      for (let x = 0; x < width; x++) {
        if (elevation[row + x] > waterLevel) land = x;
        if (land !== -1) horizontal[row + x] = land;
      }
      land = -1;
      for (let x = width - 1; x >= 0; x--) {
        if (elevation[row + x] > waterLevel) land = x;
        const left = horizontal[row + x];
        if (land !== -1 && (left === -1 || land - x < x - left)) horizontal[row + x] = land;
      }
    }

    const sites = new Int32Array(elevation.length);
    const rows = new Int32Array(height);
    const costs = new Float64Array(height);
    const divisions = new Float64Array(height + 1);
    const xSquared = spacingX ** 2;
    const ySquared = spacingY ** 2;
    // Use distance envelopes to find the nearest dry cell in kilometers.
    for (let x = 0; x < width; x++) {
      let last = -1;
      for (let y = 0; y < height; y++) {
        const land = horizontal[y * width + x];
        if (land < 0) continue;
        const cost = (x - land) ** 2 * xSquared;
        let division = -Infinity;
        while (last >= 0) {
          const previous = rows[last];
          division = (y + previous) / 2 + (cost - costs[last]) / (2 * (y - previous) * ySquared);
          if (division > divisions[last]) break;
          last--;
        }
        rows[++last] = y;
        costs[last] = cost;
        divisions[last] = last === 0 ? -Infinity : division;
        divisions[last + 1] = Infinity;
      }
      let nearest = 0;
      for (let y = 0; y < height; y++) {
        while (divisions[nearest + 1] < y) nearest++;
        const row = rows[nearest] * width;
        sites[y * width + x] = row + horizontal[row + x];
      }
    }
    return sites;
  }

  function seedNumber(value) {
    if (Number.isFinite(value)) return value | 0;
    let hash = 2166136261;
    if (typeof value === "string") {
      for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    }
    return hash;
  }

  function lattice(x, y, seed) {
    let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }

  function noise(x, y, seed) {
    const col = Math.floor(x), row = Math.floor(y);
    const u = x - col, v = y - row;
    const horizontal = u * u * (3 - 2 * u);
    const vertical = v * v * (3 - 2 * v);
    const top = lattice(col, row, seed) * (1 - horizontal) + lattice(col + 1, row, seed) * horizontal;
    const bottom = lattice(col, row + 1, seed) * (1 - horizontal) + lattice(col + 1, row + 1, seed) * horizontal;
    return top * (1 - vertical) + bottom * vertical;
  }

  function shoreSlope(elevation, site, width, height, waterLevel, spacingX, spacingY) {
    const x = site % width, y = Math.floor(site / width);
    const heightAtShore = elevation[site];
    let slope = (heightAtShore - waterLevel) / Math.max(0.2, (spacingX + spacingY) / 2);
    for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
      for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
        const rise = elevation[row * width + col] - heightAtShore;
        if (rise <= 0) continue;
        slope = Math.max(slope, rise / Math.hypot((col - x) * spacingX, (row - y) * spacingY));
      }
    }
    return unit(slope / 160);
  }

  function oceanDepth(distance, steepness, broad, detail) {
    const shore = 0.6 + 4.4 * steepness + 1.25 * broad;
    const shelfWidth = 41 + 26 * broad - 24 * steepness;
    const shelfDepth = 115 + 60 * steepness + 23 * detail;
    const shelf = shelfDepth * unit(distance / shelfWidth) ** 1.07;
    const slopeWidth = 105 + 48 * broad - 38 * steepness;
    const beyondShelf = Math.max(0, distance - shelfWidth) / slopeWidth;
    const descent = 1 - Math.exp(-0.85 * beyondShelf ** 2);
    const basin = 3630 + 1640 * broad + 550 * detail;
    return shore + shelf + (basin - shelfDepth) * descent;
  }

  function apply(elevation, { width, height, waterLevel = 0, mapWidthKm, mapHeightKm, seed, enabled = true }) {
    if (!(elevation instanceof Float32Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 2 || height < 2 || width * height !== elevation.length || !Number.isFinite(waterLevel)) {
      throw new RangeError("Bathymetry requires a rectangular elevation grid.");
    }
    let wetCells = 0;
    for (const value of elevation) {
      if (!Number.isFinite(value)) throw new RangeError("Bathymetry requires finite elevations.");
      if (value <= waterLevel) wetCells++;
    }
    const { ocean, oceanCells } = edgeConnectedWater(elevation, width, height, waterLevel);
    const lakeCells = wetCells - oceanCells;
    const mapWidth = Number.isFinite(mapWidthKm) && mapWidthKm > 0 ? mapWidthKm : width - 1;
    const mapHeight = Number.isFinite(mapHeightKm) && mapHeightKm > 0 ? mapHeightKm : height - 1;
    const spacingX = mapWidth / (width - 1), spacingY = mapHeight / (height - 1);
    const hasShore = enabled && oceanCells > 0 && wetCells < elevation.length;
    const coast = hasShore ? nearestLand(elevation, width, height, waterLevel, spacingX, spacingY) : null;
    const relief = hasShore ? new Float32Array(elevation.length).fill(-1) : null;
    const scale = Math.max(mapWidth, mapHeight);
    const noiseScale = Math.max(18, scale / 4);
    const coastOffset = Math.hypot(spacingX, spacingY) / 2;
    const noiseSeed = seedNumber(seed);
    let maxDepth = 0;
    for (let i = 0; i < elevation.length; i++) {
      if (!(elevation[i] <= waterLevel)) continue;
      let depth = enabled ? lakeDepth : flatDepth;
      if (enabled && ocean[i]) {
        const x = i % width, y = Math.floor(i / width);
        let distance = 150 + scale * 0.30;
        let steepness = 0;
        if (coast) {
          const site = coast[i];
          const dx = Math.abs(x - site % width);
          const dy = Math.abs(y - Math.floor(site / width));
          distance = dx + dy === 1 ? 0 : Math.max(0, Math.hypot(dx * spacingX, dy * spacingY) - coastOffset);
          if (relief[site] < 0) relief[site] = shoreSlope(elevation, site, width, height, waterLevel, spacingX, spacingY);
          steepness = relief[site];
        }
        const u = x * spacingX / noiseScale, v = y * spacingY / noiseScale;
        const broad = noise(u + 30, v + 20, noiseSeed + 371);
        const detail = noise(3.7 * u + 15, 3.7 * v + 24, noiseSeed + 619);
        depth = oceanDepth(distance, steepness, broad, detail);
      }
      elevation[i] = waterLevel - depth;
      maxDepth = Math.max(maxDepth, waterLevel - elevation[i]);
    }
    return { oceanCells, lakeCells, maxDepth };
  }

  atlas.bathymetry = { apply };
})();
