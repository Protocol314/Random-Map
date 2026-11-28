(() => {
  const atlas = globalThis.RandomMap ??= {};
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const font = '"Malgun Gothic", "Apple SD Gothic Neo", system-ui, sans-serif';
  const contourStyles = { subtle: [0.7, 0.60], standard: [1, 1], bold: [1.65, 1.30] };
  const castleInk = '#482737';
  const capitalInk = '#70372b';
  const settlementAreaInk = '#943e23';
  const settlementAreaHalo = '#fff1cf';
  const wallDash = [2.5, 2.1];
  const roadDrawingOrder = ['trail', 'regular', 'major'];
  const roadStyles = {
    trail: { dash: [2.6, 4.7], strokes: [['#fbf1c9', 2.8], ['#3d553f', 1.35]] },
    regular: { dash: [], strokes: [['#655139', 3.3], ['#f4d78a', 1.75]] },
    major: { dash: [], strokes: [['#5b391d', 5.0], ['#fff0ba', 3.8], ['#be6b22', 2.15]] },
  };
  const settlementRadii = { capital: 5.6, city: 3.65, town: 3.0, village: 1.65 };
  const castleClearance = 6.3;
  const pairedCastleScale = 0.76;
  const infrastructureLayers = new Map([
    ['road', 'roads'], ['settlement-area', 'settlementAreas'], ['castle', 'fortifications'], ['wall', 'fortifications'],
  ]);
  const castleSurface = { kind: 'castle' };
  const areaSurface = { kind: 'settlement-area' };
  const visualFoundationZ = -0.073;
  const detailSettings = {
    balanced: { minimumScale: 1, maxScale: 1.5, maxPixels: 4200000, rasterScale: 2.5, mesh: 84, zoomMesh: 128, voxels: 48, shadingScale: 1 },
    high: { minimumScale: 1.5, maxScale: 2, maxPixels: 6500000, rasterScale: 3.5, mesh: 112, zoomMesh: 168, voxels: 70, shadingScale: 1.25 },
    ultra: { minimumScale: 2, maxScale: 3, densityMultiplier: 1.25, maxPixels: 9000000, rasterScale: 4.5, mesh: 144, zoomMesh: 224, voxels: 96, shadingScale: 1.55 },
  };
  const paletteOptions = {
    atlas: {
      biomes: [[110, 155, 163], [224, 217, 174], [181, 204, 161], [137, 172, 136], [166, 156, 122], [164, 153, 143], [240, 241, 226], [222, 194, 146], [150, 181, 167]],
      deep: [70, 119, 138], sea: [167, 203, 208], shoreline: '#577b73',
      boundary: '#81513f', stream: '#3c839e', contour: '#635849',
      ink: '#233b36', glow: '#e9eddb', base: '#648b90',
      baseDark: '#34545e', surround: '#1c2931', vignette: '#111b24', blank: [212, 222, 214],
    },
    topographic: {
      biomes: [[95, 148, 168], [208, 224, 161], [154, 194, 129], [130, 174, 123], [206, 193, 118], [180, 137, 99], [248, 243, 225], [211, 181, 125], [139, 184, 151]],
      deep: [67, 111, 139], sea: [161, 201, 215], shoreline: '#536952',
      boundary: '#805139', stream: '#307597', contour: '#6c4028',
      ink: '#233522', glow: '#e8efd6', base: '#628591',
      baseDark: '#334f61', surround: '#1d2c34', vignette: '#111c25', blank: [219, 224, 208],
    },
    parchment: {
      biomes: [[166, 161, 135], [229, 205, 150], [213, 191, 133], [179, 168, 119], [195, 158, 113], [175, 141, 111], [238, 218, 177], [230, 193, 135], [184, 174, 129]],
      deep: [146, 140, 121], sea: [195, 190, 153], shoreline: '#795d3e',
      boundary: '#93492f', stream: '#667e75', contour: '#745334',
      ink: '#482e21', glow: '#f6e4b2', base: '#9a825c',
      baseDark: '#574e3c', surround: '#312921', vignette: '#221d19', blank: [228, 220, 197],
    },
  };
  const elevationRamp = [[0, [161, 196, 124]], [400, [183, 201, 128]], [900, [218, 201, 129]], [1600, [201, 164, 111]], [2600, [174, 130, 102]], [3600, [194, 169, 148]], [6000, [247, 241, 224]]];

  function aspect(world) {
    const ratio = world.stats?.mapWidthKm / world.stats?.mapHeightKm;
    return Number.isFinite(ratio) && ratio > 0 ? ratio : (world.width - 1) / (world.height - 1);
  }

  function interpolate(array, width, height, x, y) {
    const ix = Math.min(width - 2, Math.floor(x));
    const iy = Math.min(height - 2, Math.floor(y));
    const index = iy * width + ix;
    return mix(
      mix(array[index], array[index + 1], x - ix),
      mix(array[index + width], array[index + width + 1], x - ix),
      y - iy,
    );
  }

  function elevationAt(world, x, y) {
    return interpolate(world.elevation, world.width, world.height, clamp(x, 0, 1) * (world.width - 1), clamp(y, 0, 1) * (world.height - 1));
  }

  function pixelScale(width, height, desired, maxPixels, maxDimension = 4096) {
    return Math.min(desired, Math.sqrt(maxPixels / (width * height)), maxDimension / Math.max(width, height));
  }

  function terrainColors(world, palette, topographic, buffers) {
    const { width, height, elevation, biomes } = world;
    const waterLevel = world.waterLevel ?? 0;
    const imported = world.sourceKind === 'elevation';
    const vectorOnly = world.sourceKind === 'vectors';
    const waterRange = imported ? clamp(waterLevel - world.stats.minElevation, 20, 2000) : 2000;
    const relief = imported ? clamp(world.stats.maxElevation - world.stats.minElevation, 120, 3800) : 3800;
    const colors = buffers?.colors ?? new Uint8ClampedArray(width * height * 3);
    const texture = buffers?.texture ?? new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const h = elevation[i] - waterLevel;
        const grain = ((Math.imul(x + 27, 73856093) ^ Math.imul(y + 41, 19349663)) >>> 17) % 19 - 9;
        texture[i] = grain + 9;
        const biome = biomes[i];
        const color = palette.biomes[biome];
        if (vectorOnly) {
          for (let c = 0; c < 3; c++) colors[i * 3 + c] = palette.blank[c];
          continue;
        }
        if (!biome) {
          const depth = Math.pow(clamp(Math.abs(h) / waterRange, 0, 1), 0.6);
          const u = x / (width - 1);
          const v = y / (height - 1);
          const surface = Math.sin(u * 22.4 + v * 3.92) * 1.9 + Math.sin(v * 78.4 + u * 16) * 0.9;
          for (let c = 0; c < 3; c++) colors[i * 3 + c] = mix(palette.sea[c], palette.deep[c], depth) + surface + grain * 0.15;
          continue;
        }
        const dx = elevation[y * width + Math.min(x + 1, width - 1)] - elevation[y * width + Math.max(x - 1, 0)];
        const dy = elevation[Math.min(y + 1, height - 1) * width + x] - elevation[Math.max(y - 1, 0) * width + x];
        const localSlope = dx * (width - 1) / 160 * 0.48 + dy * (height - 1) / 112 * 0.72;
        const illumination = clamp(localSlope / (2700 * relief / 3800), -0.19, 0.23);
        let low = elevationRamp[0];
        let high = elevationRamp[1];
        if (topographic) {
          for (let j = 1; j < elevationRamp.length - 1 && h > high[0]; j++) {
            low = high;
            high = elevationRamp[j + 1];
          }
        }
        const rangePosition = topographic ? clamp((h - low[0]) / (high[0] - low[0]), 0, 1) : 0;
        for (let c = 0; c < 3; c++) {
          const base = topographic ? mix(low[1][c], high[1][c], rangePosition) : color[c];
          colors[i * 3 + c] = base * (1 + illumination) + grain * 0.3;
        }
      }
    }
    return { colors, texture };
  }

  function makeRaster(world, colors, texture, scale, buffer) {
    const raster = buffer?.canvas ?? document.createElement('canvas');
    const width = world.width - 1;
    const height = world.height - 1;
    const rasterWidth = Math.floor(width * scale) + 1;
    const rasterHeight = Math.floor(height * scale) + 1;
    if (raster.width !== rasterWidth) raster.width = rasterWidth;
    if (raster.height !== rasterHeight) raster.height = rasterHeight;
    const ctx = raster.getContext('2d');
    const image = buffer?.image?.width === rasterWidth && buffer.image.height === rasterHeight
      ? buffer.image : ctx.createImageData(rasterWidth, rasterHeight);
    if (buffer) {
      buffer.canvas = raster;
      buffer.image = image;
    }
    const strideX = width / (raster.width - 1);
    const strideY = height / (raster.height - 1);
    for (let y = 0; y < raster.height; y++) {
      const gy = y * strideY;
      const sy = Math.min(height - 1, Math.floor(gy));
      const fy = gy - sy;
      for (let x = 0; x < raster.width; x++) {
        const gx = x * strideX;
        const sx = Math.min(width - 1, Math.floor(gx));
        const i = sy * world.width + sx;
        const fx = gx - sx;
        const pixel = (y * raster.width + x) * 4;
        const speckle = (texture[i] + ((x % 3) * 11 + (y % 3) * 7)) % 9 - 4;
        for (let c = 0; c < 3; c++) {
          const channel = i * 3 + c;
          const nextRow = channel + world.width * 3;
          image.data[pixel + c] = mix(mix(colors[channel], colors[channel + 3], fx), mix(colors[nextRow], colors[nextRow + 3], fx), fy) + speckle * 0.35;
        }
        image.data[pixel + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return raster;
  }

  function tracePath(ctx, path, project, stride = 1, feature, detail) {
    let penDown = false;
    let visible = true;
    function trace(point) {
      const screen = project(point, feature);
      if (!screen) {
        penDown = false;
        visible = false;
        return;
      }
      if (penDown) ctx.lineTo(screen.x, screen.y);
      else ctx.moveTo(screen.x, screen.y);
      penDown = true;
    }
    let previous;
    for (let i = 0; i < path.length; i = Math.min(i + stride, path.length - 1)) {
      const point = path[i];
      if (previous && detail?.remaining > 0 && !(Number.isFinite(previous.z) && Number.isFinite(point.z))) {
        const cells = Math.hypot((point.x - previous.x) * detail.width, (point.y - previous.y) * detail.height);
        const pieces = Math.min(detail.remaining + 1, 24, Math.ceil(cells / 2));
        detail.remaining -= Math.max(0, pieces - 1);
        for (let part = 1; part < pieces; part++) {
          trace({ x: mix(previous.x, point.x, part / pieces), y: mix(previous.y, point.y, part / pieces) });
        }
      }
      trace(point);
      if (i === path.length - 1) break;
      previous = point;
    }
    return visible;
  }

  function pathLayer(ctx, paths, project, color, width, opacity = 1, dash = [], density = 1) {
    if (!paths?.length) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = opacity;
    ctx.setLineDash(dash);
    ctx.beginPath();
    let smallPaths = 0;
    for (const path of paths) {
      if (density > 1 && path.length < density * 2 && smallPaths++ % density) continue;
      tracePath(ctx, path, project, density);
    }
    ctx.stroke();
    ctx.restore();
  }

  const sizeCache = new WeakMap();
  const infrastructureCache = new WeakMap();
  const geometrySize = (paths) => paths.reduce((total, path) => total + path.length, 0);

  function countPositions(collection, measure) {
    if (!sizeCache.has(collection)) sizeCache.set(collection, collection.reduce((total, entry) => total + measure(entry), 0));
    return sizeCache.get(collection);
  }

  const customMarker = feature => typeof feature.id === 'string' && feature.id.startsWith('label-');
  const roadClassFor = value => Object.hasOwn(roadStyles, value) ? value : 'regular';

  function visibleFeature(feature, view) {
    const layer = infrastructureLayers.get(feature.kind);
    return (view.geo !== false || customMarker(feature)) && (view.importedContours !== false || feature.kind !== 'contour') &&
      (!layer || view[layer] !== false);
  }

  function infrastructureShapes(infrastructure) {
    if (!infrastructureCache.has(infrastructure)) {
      const polygons = infrastructure.areas.map(area => ({ kind: 'settlement-area', rings: [area.ring] }));
      const lines = infrastructure.roads.map(road => ({ kind: 'road', path: road.path, roadClass: road.roadClass }));
      for (const castle of infrastructure.castles) {
        if (castle.wall.length > 1) lines.push({ kind: 'wall', path: castle.wall });
      }
      infrastructureCache.set(infrastructure, { polygons, lines });
    }
    return infrastructureCache.get(infrastructure);
  }

  function featureStyle(feature, palette, view) {
    if (feature.kind === 'contour') {
      const [width, opacity] = contourStyles[view.contourStyle] || contourStyles.standard;
      return [palette.contour, width * 1.05, opacity * 0.72, [], palette.contour];
    }
    switch (feature.kind) {
      case 'river': return [palette.stream, 1.65, 0.92, [], palette.stream];
      case 'water': return [palette.stream, 1.20, 0.88, [], palette.stream];
      case 'coastline': return [palette.shoreline, 1.75, 0.90, [], palette.stream];
      case 'region':
      case 'region-border':
      case 'boundary': return [palette.boundary, 1.45, 0.86, [4, 3], palette.boundary];
      case 'castle':
        return [castleInk, 1.72, 0.96, [], castleInk];
      default: return [palette.ink, 1.45, 0.82, [], '#8d9c69'];
    }
  }

  function strokePath(ctx, color, width, opacity = 1, dash = []) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = opacity;
    ctx.setLineDash(dash);
    ctx.stroke();
  }

  function drawRoadPath(ctx, roadClass, selected = false) {
    const { dash, strokes } = roadStyles[roadClassFor(roadClass)];
    if (selected) {
      if (dash.length) ctx.lineCap = 'butt';
      strokePath(ctx, '#fff2a7', strokes[0][1] + 2.2, 0.92, dash);
      if (dash.length) ctx.lineCap = 'round';
    }
    for (const [color, width] of strokes) strokePath(ctx, color, width, 1, dash);
  }

  function drawInfrastructurePath(ctx, kind, fillable, selected = false) {
    if (selected) strokePath(ctx, '#fff2a7', 5.6, 0.9);
    if (kind === 'wall') {
      strokePath(ctx, '#f3e0c9', 3.8, 0.94);
      strokePath(ctx, castleInk, 2.65);
      ctx.lineCap = 'butt';
      strokePath(ctx, '#d2b4a6', 0.9, 1, wallDash);
      ctx.lineCap = 'round';
    } else {
      if (fillable) {
        ctx.fillStyle = '#df9d4c';
        ctx.globalAlpha = selected ? 0.36 : 0.24;
        ctx.fill('evenodd');
      }
      strokePath(ctx, settlementAreaHalo, 2.65, 0.9);
      strokePath(ctx, settlementAreaInk, 1.45);
    }
  }

  function drawRoads(ctx, groups, project, selectedId) {
    const batches = new Map();
    for (const { items, synthetic, rate, detail } of groups) {
      for (const feature of items) {
        if (feature.kind !== 'road') continue;
        const roadClass = roadClassFor(feature.roadClass);
        const selected = !synthetic && selectedId != null && feature.id === selectedId;
        const key = selected ? `selected-${roadClass}` : roadClass;
        if (!batches.has(key)) batches.set(key, []);
        batches.get(key).push({ feature, rate, detail });
      }
    }
    // Draw joined casings for each class, with larger routes above smaller crossings.
    for (const selected of [false, true]) {
      for (const roadClass of roadDrawingOrder) {
        const roads = batches.get(selected ? `selected-${roadClass}` : roadClass);
        if (!roads?.length) continue;
        ctx.beginPath();
        for (const { feature, rate, detail } of roads) tracePath(ctx, feature.path, project, rate, feature, detail);
        drawRoadPath(ctx, roadClass, selected);
      }
    }
  }

  function drawShapes(ctx, world, view, palette, project, perspective, polygons) {
    const key = polygons ? 'polygons' : 'lines';
    const generated = view.generated !== false && world.infrastructure ? infrastructureShapes(world.infrastructure)[key] : [];
    const imported = view.geo !== false ? world.geo?.[key] : [];
    if (!generated.length && !imported?.length) return;
    const vectorOnly = world.sourceKind === 'vectors';
    const selectedId = view.selected?.type === 'geo' ? view.selected.id : null;
    const groups = [];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const items of [generated, imported]) {
      if (!items?.length) continue;
      const size = countPositions(items, feature => polygons ? geometrySize(feature.rings) : feature.path.length);
      const rate = Math.max(1, Math.ceil(size / (perspective ? 23000 : 65000)));
      const detail = perspective && !vectorOnly ? { remaining: 9000, width: world.width - 1, height: world.height - 1 } : null;
      groups.push({ items, synthetic: items === generated, rate, detail });
    }
    if (!polygons && view.roads !== false) drawRoads(ctx, groups, project, selectedId);
    for (const { items, synthetic, rate, detail } of groups) {
      for (const feature of items) {
        if (!polygons && feature.kind === 'road') continue;
        if (synthetic ? view[infrastructureLayers.get(feature.kind)] === false : !visibleFeature(feature, view)) continue;
        const selected = !synthetic && selectedId != null && selectedId === feature.id;
        const settlementArea = feature.kind === 'settlement-area';
        ctx.beginPath();
        let fillable = polygons && (!perspective || vectorOnly || settlementArea);
        if (polygons) {
          for (const ring of feature.rings) {
            const stride = Math.min(rate, Math.max(1, Math.floor((ring.length - 1) / 3)));
            const visible = tracePath(ctx, ring, project, stride, feature, detail);
            if (visible) ctx.closePath();
            else fillable = false;
          }
        } else {
          tracePath(ctx, feature.path, project, rate, feature, detail);
        }
        if (feature.kind === 'road') {
          drawRoadPath(ctx, feature.roadClass, selected);
          continue;
        }
        if (settlementArea || feature.kind === 'wall') {
          drawInfrastructurePath(ctx, feature.kind, fillable, selected);
          continue;
        }
        const [color, width, opacity, dash, fill] = featureStyle(feature, palette, view);
        if (fillable) {
          ctx.fillStyle = selected ? '#a9803c' : fill;
          ctx.globalAlpha = selected ? 0.34 : feature.kind === 'water' ? 0.35 : 0.22;
          ctx.fill('evenodd');
        }
        strokePath(ctx, selected ? '#8a491b' : color, selected ? Math.max(2.5, width + 1) : width,
          selected ? 0.98 : Math.min(1, opacity), selected ? [] : dash);
      }
    }
    ctx.restore();
  }

  function drawOverlays(ctx, world, view, palette, project, perspective) {
    drawShapes(ctx, world, view, palette, project, perspective, true);
    if (view.contours) {
      const lines = world.contours || [];
      const [width, opacity] = contourStyles[view.contourStyle] || contourStyles.standard;
      const count = countPositions(lines, layer => geometrySize(layer.paths));
      const rate = Math.max(1, Math.ceil(count / (perspective ? 30000 : 75000)));
      lines.forEach(({ paths, level }, i) => {
        const major = lines.interval ? level % (lines.interval * 5) === 0 : (i + 1) % 5 === 0;
        pathLayer(ctx, paths, project, palette.contour, width * (major ? 1.05 : 0.68), Math.min(1, opacity * (major ? 0.72 : 0.50)), [], rate);
      });
    }
    pathLayer(ctx, world.coastlines, project, palette.shoreline, perspective ? 0.75 : 1.05, 0.80);
    if (view.generated !== false && view.rivers) {
      pathLayer(ctx, world.rivers, project, palette.glow, perspective ? 2 : 2.5, 0.56);
      pathLayer(ctx, world.rivers, project, palette.stream, perspective ? 1.1 : 1.45, 0.92);
    }
    if (view.generated !== false && view.borders) {
      pathLayer(ctx, world.borders, project, palette.boundary, perspective ? 0.85 : 1.25, 0.85, [4, 3]);
    }
    drawShapes(ctx, world, view, palette, project, perspective, false);
  }

  function drawSettlementMarker(ctx, kind, x, y, palette) {
    const radius = settlementRadii[kind];
    const capital = kind === 'capital';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (kind === 'town') {
      strokePath(ctx, palette.glow, 2.8);
      strokePath(ctx, palette.ink, 1.25);
      return;
    }
    ctx.fillStyle = capital ? '#fff0cf' : palette.ink;
    ctx.fill();
    strokePath(ctx, palette.glow, capital ? 2.9 : kind === 'city' ? 1.4 : 0.92);
    if (!capital) return;
    strokePath(ctx, capitalInk, 1.45);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = Math.PI * (i / 5 - 0.5);
      const arm = i % 2 ? 1.52 : 3.72;
      ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(angle) * arm, y + Math.sin(angle) * arm);
    }
    ctx.closePath();
    ctx.fillStyle = capitalInk;
    ctx.fill();
  }

  function drawCastleMarker(ctx, x, y, palette, scale = 1, fortified = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (fortified) {
      ctx.beginPath();
      ctx.moveTo(-6.6, 6.8);
      ctx.lineTo(6.6, 6.8);
      drawInfrastructurePath(ctx, 'wall', false);
    }
    ctx.beginPath();
    ctx.moveTo(-5.5, 4.5);
    ctx.lineTo(-5.5, -5.5);
    ctx.lineTo(-3.3, -5.5);
    ctx.lineTo(-3.3, -2.7);
    ctx.lineTo(-1.15, -2.7);
    ctx.lineTo(-1.15, -5.5);
    ctx.lineTo(1.15, -5.5);
    ctx.lineTo(1.15, -2.7);
    ctx.lineTo(3.3, -2.7);
    ctx.lineTo(3.3, -5.5);
    ctx.lineTo(5.5, -5.5);
    ctx.lineTo(5.5, 4.5);
    ctx.closePath();
    ctx.fillStyle = castleInk;
    ctx.fill();
    strokePath(ctx, palette.glow, 1.45);
    ctx.restore();
  }

  function drawMapSymbol(ctx, kind, x, y, paletteName, roadClass) {
    const palette = Object.hasOwn(paletteOptions, paletteName) ? paletteOptions[paletteName] : paletteOptions.atlas;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (Object.hasOwn(settlementRadii, kind)) {
      drawSettlementMarker(ctx, kind, x, y, palette);
    } else if (kind === 'castle') {
      drawCastleMarker(ctx, x, y, palette);
    } else if (infrastructureLayers.has(kind)) {
      ctx.beginPath();
      if (kind === 'settlement-area') {
        ctx.moveTo(x - 7, y - 3);
        ctx.lineTo(x + 1, y - 5);
        ctx.lineTo(x + 7, y - 2);
        ctx.lineTo(x + 6, y + 4);
        ctx.lineTo(x - 5, y + 4);
        ctx.closePath();
      } else {
        ctx.moveTo(x - 9, y + 2);
        ctx.lineTo(x - 3, y - 1);
        ctx.lineTo(x + 3, y - 1);
        ctx.lineTo(x + 9, y + 1);
      }
      if (kind === 'road') drawRoadPath(ctx, roadClass);
      else drawInfrastructurePath(ctx, kind, kind === 'settlement-area');
    }
    ctx.restore();
  }

  function settlementSymbol(item) {
    const rank = item.placeType || item.kind;
    return Object.hasOwn(settlementRadii, rank) ? rank : null;
  }

  function markerBox(x, y, clearance) {
    return { left: x - clearance, right: x + clearance, top: y - clearance, bottom: y + clearance };
  }

  function boxesOverlap(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  function boxFits(bounds, { left, right, top, bottom }) {
    return left > bounds.left && right < bounds.right && top > bounds.top && bottom < bounds.bottom &&
      (!bounds.contains || (bounds.contains(left, top) && bounds.contains(right, top) && bounds.contains(left, bottom) && bounds.contains(right, bottom)));
  }

  function compactFootprint(path, center, project, feature, radius) {
    if (!path?.length) return false;
    const stride = Math.max(1, Math.floor(path.length / 24));
    let visible = 0;
    for (let i = 0; i < path.length; i += stride) {
      const point = project(path[i], feature);
      if (!point) continue;
      if (Math.hypot(point.x - center.x, point.y - center.y) > radius) return false;
      visible++;
    }
    return visible >= 2;
  }

  function drawAreaPresence(ctx, x, y, radius) {
    ctx.beginPath();
    for (const horizontal of [-1, 1]) {
      for (const vertical of [-1, 1]) {
        const dx = horizontal * radius;
        const dy = vertical * radius;
        ctx.moveTo(x + dx - horizontal * 2.2, y + dy);
        ctx.lineTo(x + dx, y + dy);
        ctx.lineTo(x + dx, y + dy - vertical * 2.2);
      }
    }
    strokePath(ctx, settlementAreaHalo, 1.9, 0.94);
    strokePath(ctx, settlementAreaInk, 1.0);
  }

  function drawLabels(ctx, world, view, palette, project, bounds, perspective, reserved) {
    const occupied = [];
    const points = [];
    const markerCells = new Set();
    const castles = new Map();
    const areas = new Map();
    const imported = world.geo?.points || [];
    const importedCastles = new Map();
    const importedWalls = new Map();
    const importedAreas = new Map();
    const attached = new Set();
    const origin = ({ x, y, z }) => `${x}:${y}:${z ?? ''}`;
    if (view.generated !== false && view.fortifications !== false) {
      for (const castle of world.infrastructure?.castles || []) castles.set(castle.id, castle);
    }
    if (view.generated !== false && view.settlementAreas !== false) {
      for (const area of world.infrastructure?.areas || []) areas.set(area.id, area.ring);
    }
    if (view.geo !== false && view.fortifications !== false) {
      for (const castle of imported) {
        if (castle.kind === 'castle') importedCastles.set(origin(castle), castle);
      }
      if (importedCastles.size) {
        for (const wall of world.geo?.lines || []) {
          if (wall.kind === 'wall' && Number.isInteger(wall.settlementId)) importedWalls.set(wall.settlementId, wall.path);
        }
      }
    }
    if (view.geo !== false && view.settlementAreas !== false && imported.length) {
      for (const area of world.geo?.polygons || []) {
        if (area.kind === 'settlement-area' && Number.isInteger(area.settlementId)) importedAreas.set(area.settlementId, area.rings[0]);
      }
    }
    const selectionMatches = (type, id) => view.selected?.type === type && view.selected.id === id;
    const add = (items, type, drawPoints = false) => {
      for (const item of items || []) {
        let selected = selectionMatches(type, item.id);
        if (type === 'region' && !view.labels && !selected) continue;
        const importedItem = type === 'geo';
        const marker = importedItem ? drawPoints : type !== 'region';
        if (importedItem && (!visibleFeature(item, view) || (!marker && !view.labels && !selected))) continue;
        const symbol = marker ? settlementSymbol(item) : null;
        const site = importedItem && marker && (item.kind === 'settlement' || symbol);
        const fortress = site ? importedCastles.get(origin(item)) : type === 'settlement' ? castles.get(item.id) : null;
        const standalone = type === 'castle' || (importedItem && marker && item.kind === 'castle');
        const castle = Boolean(fortress || standalone);
        const label = type !== 'settlement' || view.settlements || selected;
        if (!label && !castle) continue;
        const base = marker && !standalone && (type !== 'settlement' || label);
        const position = project(fortress || item, castle ? castleSurface : importedItem ? item : undefined);
        if (position && position.x >= bounds.left && position.x <= bounds.right && position.y >= bounds.top && position.y <= bounds.bottom) {
          let namedItem = item;
          if (fortress && importedItem) {
            importedCastles.delete(origin(item));
            attached.add(fortress.id);
            if (selectionMatches('geo', fortress.id)) {
              selected = true;
              namedItem = fortress;
            }
          }
          if (importedItem && marker) {
            const cell = `${Math.floor(position.x / 6)}:${Math.floor(position.y / 6)}`;
            if (markerCells.has(cell) && !selected && !castle && !customMarker(item)) continue;
            markerCells.add(cell);
          }
          if (fortress && !importedItem) castles.delete(item.id);
          const castleItem = fortress || item;
          const wall = importedItem ? importedWalls.get(castleItem.settlementId) : castleItem.wall;
          const fortified = castle && compactFootprint(wall, position, project, castleSurface, 5);
          const wallClearance = fortified ? 8.8 : castleClearance;
          const baseClearance = symbol ? settlementRadii[symbol] + 1.5 : 3;
          const area = type === 'settlement' ? areas.get(item.id) : site ? importedAreas.get(item.settlementId) : undefined;
          const areaPresence = base && compactFootprint(area, position, project, areaSurface, baseClearance + 0.5) &&
            boxFits(bounds, markerBox(position.x, position.y, baseClearance + 2.3));
          const clearance = base ? baseClearance + (areaPresence ? 2.3 : 0) : (castle ? wallClearance : 0);
          points.push({ ...position, item: namedItem, type, selected, castle, label, base, symbol, fortified, wallClearance, clearance,
            areaPresence: areaPresence ? baseClearance + 1.2 : 0 });
          if (marker) occupied.push(markerBox(position.x, position.y, clearance));
        }
      }
    };
    if (view.generated !== false) {
      add(world.regions, 'region');
      if (view.settlements || view.selected?.type === 'settlement' || castles.size) add(world.settlements, 'settlement');
      add(castles.values(), 'castle');
      if (view.labels || view.selected?.type === 'peak') add((world.peaks || []).filter(item => view.labels || selectionMatches('peak', item.id)), 'peak');
    }
    if (world.geo) {
      add(imported.filter(item => item.kind !== 'castle'), 'geo', true);
      add(imported.filter(item => item.kind === 'castle' && !attached.has(item.id)), 'geo', true);
      add((world.geo.labels || []).filter(item => item.geometry !== 'point'), 'geo');
    }
    const priority = (point) => {
      if (point.selected) return 0;
      if (point.symbol === 'capital' || customMarker(point.item)) return 1;
      if (point.type === 'region' || point.item.geometry === 'polygon') return 2;
      if (point.symbol === 'city' || point.item.kind === 'settlement') return 3;
      return point.item.kind === 'contour' ? 6 : 4;
    };
    points.sort((a, b) => priority(a) - priority(b));
    for (const point of points) {
      if (!point.castle || !point.base) continue;
      const clearance = point.wallClearance * pairedCastleScale;
      const gap = point.clearance + clearance + 1.5;
      const candidates = [[gap, -1.5], [-gap, -1.5], [0, -gap], [0, gap]].map(([dx, dy]) => {
        const x = point.x + dx;
        const y = point.y + dy;
        return { x, y, box: markerBox(x, y, clearance) };
      });
      const fitting = candidates.filter(({ box }) => boxFits(bounds, box));
      const available = ({ box }) => !occupied.some(item => boxesOverlap(box, item)) && !reserved.some(item => boxesOverlap(box, item));
      const position = fitting.find(available) || fitting[0] || candidates[0];
      point.castlePosition = position;
      occupied.push(position.box);
    }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const lineLabels = new Set();
    let geometryLabels = 0;
    for (const point of points) {
      const { item, x, y, type, selected, castle, label, base, symbol, fortified, castlePosition } = point;
      if (point.areaPresence) drawAreaPresence(ctx, x, y, point.areaPresence);
      if (selected) {
        ctx.beginPath();
        ctx.strokeStyle = '#f6d482';
        ctx.lineWidth = 2.5;
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
      if (castle) {
        if (castlePosition) drawCastleMarker(ctx, castlePosition.x, castlePosition.y, palette, pairedCastleScale, fortified);
        else drawCastleMarker(ctx, x, y, palette, 1, fortified);
      }
      if (base && symbol) drawSettlementMarker(ctx, symbol, x, y, palette);
      else if (base && (type === 'settlement' || (type === 'geo' && item.kind !== 'peak'))) {
        const pin = customMarker(item);
        const radius = pin ? 3.9 : type === 'geo' ? 2.7 : 2.1;
        ctx.fillStyle = pin ? '#ab6242' : type === 'geo' ? palette.stream : palette.ink;
        ctx.strokeStyle = palette.glow;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        if (pin) {
          ctx.moveTo(x, y - radius * 1.5);
          ctx.lineTo(x + radius * 1.15, y);
          ctx.lineTo(x, y + radius * 1.5);
          ctx.lineTo(x - radius * 1.15, y);
          ctx.closePath();
        } else {
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
      } else if (base && (type === 'peak' || (type === 'geo' && item.kind === 'peak'))) {
        ctx.beginPath();
        ctx.moveTo(x - 4, y + 2.5);
        ctx.lineTo(x, y - 4.5);
        ctx.lineTo(x + 4, y + 2.5);
        ctx.closePath();
        ctx.fillStyle = palette.glow;
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 1;
        ctx.fill();
        ctx.stroke();
      }
      const nameVariant = atlas.names?.displayName?.(item, view.nameScript);
      const name = nameVariant && nameVariant !== item.name
        ? nameVariant : view.language === 'en' && item.nameEn ? item.nameEn : item.name;
      if (!label || (!view.labels && !selected) || !name) continue;
      const lineLabel = type === 'geo' && (item.kind === 'contour' || item.kind === 'coastline')
        ? `${item.kind}:${name}` : null;
      if (lineLabel && !selected && lineLabels.has(lineLabel)) continue;
      if (type === 'geo' && !selected && !customMarker(item) && geometryLabels++ >= 550) continue;
      const region = type === 'region' || item.geometry === 'polygon';
      const compact = bounds.right - bounds.left < 420;
      const size = (region ? (compact ? 13 : 15) : (compact ? 11 : 13)) - (perspective && !selected ? 1 : 0);
      ctx.font = `${region || selected || symbol === 'capital' ? 700 : 560} ${size}px ${font}`;
      const labelWidth = ctx.measureText(name).width;
      const vertical = Math.max(14, point.clearance + size / 2 + 2);
      const horizontal = labelWidth / 2 + Math.max(8, point.clearance + 4);
      const offset = region ? [[0, 0], [0, -17], [0, 17]] : [[0, -vertical], [0, vertical], [horizontal, 0], [-horizontal, 0]];
      for (const [dx, dy] of offset) {
        const box = { left: x + dx - labelWidth / 2 - 3, right: x + dx + labelWidth / 2 + 3,
          top: y + dy - size / 2 - 1, bottom: y + dy + size / 2 + 1 };
        const intersects = item => boxesOverlap(box, item);
        if (!boxFits(bounds, box) || reserved.some(intersects) || (castlePosition && intersects(castlePosition.box)) ||
            (!selected && occupied.some(intersects))) continue;
        occupied.push(box);
        ctx.strokeStyle = palette.glow;
        ctx.lineWidth = region ? 3.6 : 3;
        ctx.fillStyle = palette.ink;
        ctx.strokeText(name, x + dx, y + dy);
        ctx.fillText(name, x + dx, y + dy);
        if (lineLabel) lineLabels.add(lineLabel);
        break;
      }
    }
    ctx.restore();
  }

  function chartGrid(ctx, x, y, width, height) {
    ctx.save();
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = 'rgba(25, 57, 61, 0.18)';
    ctx.setLineDash([2, 5]);
    ctx.beginPath();
    for (let i = 1; i < 10; i++) {
      ctx.moveTo(x + width * i / 10, y);
      ctx.lineTo(x + width * i / 10, y + height);
    }
    for (let i = 1; i < 7; i++) {
      ctx.moveTo(x, y + height * i / 7);
      ctx.lineTo(x + width, y + height * i / 7);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(28, 54, 56, 0.37)';
    if (width >= 1 && height >= 1) ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    ctx.restore();
  }

  function chartScale(ctx, chartWidth, bounds, world) {
    const { left, top, right, bottom } = bounds;
    if (right - left < 140 || bottom - top < 120) return [];
    const worldWidth = world.stats?.mapWidthKm;
    const maxScale = Number.isFinite(worldWidth) && worldWidth > 0 ? worldWidth / chartWidth * 94 : 0;
    const scalePower = Math.pow(10, Math.floor(Math.log10(maxScale)));
    const scale = [5, 2, 1].map(value => value * scalePower).find(value => value > 0 && value <= maxScale);
    if (!scale) return [];
    const length = scale / worldWidth * chartWidth;
    const sx = left + 18;
    const sy = bottom - 23;
    const distance = scale >= 1 ? `${scale} km` : scale >= 0.001 ? `${Math.round(scale * 1000)} m` : `${Math.round(scale * 100000)} cm`;
    ctx.save();
    ctx.font = `700 11px ${font}`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(236, 243, 231, 0.80)';
    ctx.fillRect(sx - 7, sy - 15, length + 27, 26);
    ctx.fillStyle = '#2b4547';
    ctx.textAlign = 'left';
    ctx.fillText('0', sx, sy - 7);
    ctx.textAlign = 'right';
    ctx.fillText(distance, sx + length + 12, sy - 7);
    ctx.fillRect(sx, sy, length, 2);
    ctx.fillRect(sx, sy - 2, 1, 6);
    ctx.fillRect(sx + length - 1, sy - 2, 1, 6);
    ctx.restore();
    return [{ left: sx - 7, top: sy - 15, right: sx + length + 20, bottom: sy + 11 }];
  }

  function viewportLabels(size, perspective) {
    return [
      { left: 6, right: 102, top: 6, bottom: 102 },
      { left: size.width - 53, right: size.width, top: 5, bottom: 119 },
      { left: size.width - (perspective ? 218 : 145), right: size.width, top: size.height - 36, bottom: size.height },
    ];
  }

  function fit2d(size, world) {
    const ratio = aspect(world);
    const margin = Math.min(7, size.width * 0.025, size.height * 0.025);
    return Math.min(size.width - margin * 2, (size.height - margin * 2) * ratio);
  }

  function rotatedExtent(width, height, cos, sin) {
    return {
      width: width * Math.abs(cos) + height * Math.abs(sin),
      height: width * Math.abs(sin) + height * Math.abs(cos),
    };
  }

  function chartOutline(ctx, corners) {
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
  }

  function render2d(ctx, size, world, view, palette, raster, camera) {
    const ratio = aspect(world);
    const fittedWidth = fit2d(size, world);
    const width = fittedWidth * camera.zoom;
    const height = width / ratio;
    const cx = size.width / 2 + camera.x;
    const cy = size.height / 2 + camera.y;
    const cos = Math.cos(camera.angle);
    const sin = Math.sin(camera.angle);
    function project(point) {
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return null;
      const x = (point.x - 0.5) * width;
      const y = (point.y - 0.5) * height;
      return { x: cx + cos * x - sin * y, y: cy + sin * x + cos * y };
    }
    function unproject(x, y) {
      const dx = x - cx;
      const dy = y - cy;
      return { x: (cos * dx + sin * dy) / width + 0.5, y: (-sin * dx + cos * dy) / height + 0.5 };
    }
    function contains(x, y) {
      const point = unproject(x, y);
      return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
    }
    const extent = rotatedExtent(width, height, cos, sin);
    const bounds = {
      left: Math.max(0, cx - extent.width / 2), right: Math.min(size.width, cx + extent.width / 2),
      top: Math.max(0, cy - extent.height / 2), bottom: Math.min(size.height, cy + extent.height / 2), contains,
    };
    ctx.fillStyle = palette.vignette;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.save();
    const corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }].map(project);
    chartOutline(ctx, corners);
    ctx.clip();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(camera.angle);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(raster, -width / 2, -height / 2, width, height);
    chartGrid(ctx, -width / 2, -height / 2, width, height);
    ctx.restore();
    drawOverlays(ctx, world, view, palette, project, false);
    ctx.restore();
    const chartLabels = chartScale(ctx, width, bounds, world);
    drawLabels(ctx, world, view, palette, project, bounds, false, chartLabels.concat(viewportLabels(size, false)));
    return { unproject, corners, width, height, angle: camera.angle, viewportWidth: size.width, viewportHeight: size.height, ratio };
  }

  function verticalModel(world, exaggeration, terrainScale, scaleMeters) {
    const vectorOnly = world.sourceKind === 'vectors';
    const original = terrainScale === 'original';
    if (!original && world.sourceKind !== 'elevation' && !vectorOnly) {
      const scale = exaggeration / 15000;
      const depth = world.bathymetry && world.sourceKind === 'procedural'
        ? Math.max(0, world.stats?.maxDepth ?? -(world.stats?.minElevation ?? 0)) : 0;
      // Compress seabed depth in visual mode.
      const depthScale = depth ? Math.min(1, 2100 / depth) : 0;
      const datum = depth * depthScale;
      return {
        vectorOnly, bathymetry: depth > 0,
        maxHeight: (Math.max(0, world.stats?.maxElevation ?? 0) + datum) * scale,
        elevation: value => Math.max(0, datum + Math.max(0, value) + Math.min(0, value) * depthScale) * scale,
      };
    }
    let min = vectorOnly ? 0 : world.stats.minElevation;
    let max = vectorOnly ? 0 : world.stats.maxElevation;
    if (vectorOnly && world.geo) {
      function include(value) {
        if (!Number.isFinite(value)) return;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      for (const feature of world.geo.points || []) {
        include(feature.z);
        if (feature.kind === 'contour') include(feature.level);
      }
      for (const feature of world.geo.labels || []) {
        include(feature.z);
        if (feature.kind === 'contour') include(feature.level);
      }
      for (const feature of world.geo.lines || []) {
        if (feature.kind === 'contour') include(feature.level);
        for (const point of feature.path) include(point.z);
      }
      for (const feature of world.geo.polygons || []) {
        if (feature.kind === 'contour') include(feature.level);
        for (const ring of feature.rings) {
          for (const point of ring) include(point.z);
        }
      }
    }
    const scale = original ? 1 / scaleMeters : exaggeration / Math.max(150, (max - min) * 3.6);
    return { vectorOnly, maxHeight: (max - min) * scale, elevation: value => (value - min) * scale };
  }

  function makeMesh(world, colors, palette, exaggeration, terrainScale, segments) {
    const model = terrainModel(world, exaggeration, terrainScale);
    const { spanX, spanY, vertical } = model;
    const colCount = Math.min(world.width, segments + 1);
    const rowCount = Math.min(world.height, Math.max(2, Math.round(segments * (world.height - 1) / (world.width - 1)) + 1));
    const vertices = [];
    const faces = [];
    for (let j = 0; j < rowCount; j++) {
      for (let i = 0; i < colCount; i++) {
        const u = i / (colCount - 1);
        const v = j / (rowCount - 1);
        const gx = u * (world.width - 1);
        const gy = v * (world.height - 1);
        const sx = Math.min(world.width - 2, Math.floor(gx));
        const sy = Math.min(world.height - 2, Math.floor(gy));
        const index = (sy * world.width + sx) * 3;
        const next = index + world.width * 3;
        const color = [0, 1, 2].map(channel => mix(
          mix(colors[index + channel], colors[index + channel + 3], gx - sx),
          mix(colors[next + channel], colors[next + channel + 3], gx - sx), gy - sy,
        ));
        const x = (u - 0.5) * spanX;
        const y = (v - 0.5) * spanY;
        const z = vertical.vectorOnly ? 0 : vertical.elevation(interpolate(world.elevation, world.width, world.height, gx, gy));
        vertices.push({ x, y, z, color });
      }
    }
    for (let j = 0; j < rowCount - 1; j++) {
      for (let i = 0; i < colCount - 1; i++) {
        const a = j * colCount + i;
        faces.push([a, a + 1, a + colCount + 1, a + colCount]);
      }
    }
    const edges = [
      Array.from({ length: colCount }, (_, i) => i),
      Array.from({ length: rowCount }, (_, i) => i * colCount + colCount - 1),
      Array.from({ length: colCount }, (_, i) => rowCount * colCount - 1 - i),
      Array.from({ length: rowCount }, (_, i) => (rowCount - 1 - i) * colCount),
    ];
    function heightAt(u, v) {
      const gx = u * (colCount - 1);
      const gy = v * (rowCount - 1);
      const column = Math.min(colCount - 2, Math.floor(gx));
      const row = Math.min(rowCount - 2, Math.floor(gy));
      const dx = gx - column;
      const dy = gy - row;
      const i = row * colCount + column;
      const first = vertices[i].z;
      const opposite = vertices[i + colCount + 1].z;
      return dx >= dy
        ? first * (1 - dx) + vertices[i + 1].z * (dx - dy) + opposite * dy
        : first * (1 - dy) + vertices[i + colCount].z * (dy - dx) + opposite * dx;
    }
    return { ...model, vertices, faces, edges, heightAt, palette, segments };
  }

  function terrainExtent(world) {
    const ratio = aspect(world);
    const spanX = Math.min(1, ratio);
    const spanY = Math.min(1, 1 / ratio);
    const scaleKm = Math.max(world.stats?.mapWidthKm, world.stats?.mapHeightKm);
    const scaleMeters = Number.isFinite(scaleKm) && scaleKm > 0 ? scaleKm * 1000 : 1000;
    return { spanX, spanY, scaleMeters };
  }

  function terrainModel(world, exaggeration, terrainScale) {
    const extent = terrainExtent(world);
    const original = terrainScale === 'original';
    const verticalFactor = original ? 1 : exaggeration;
    const vertical = verticalModel(world, verticalFactor, terrainScale, extent.scaleMeters);
    const foundationZ = original ? -Math.min(0.012, Math.max(vertical.maxHeight * 0.1, 1 / extent.scaleMeters)) : visualFoundationZ;
    const groundZ = original ? foundationZ - Math.min(0.012, -foundationZ + 0.001) : -0.085;
    return { ...extent, vertical, terrainScale, exaggeration: verticalFactor, foundationZ, groundZ };
  }

  function blockCount(span, block) {
    return Math.max(1, Math.ceil(span / block - 1e-9));
  }

  function voxelSettings(world, view = {}) {
    const detail = detailSettings[view.detail || world.resolution] || detailSettings.balanced;
    const { spanX, spanY, scaleMeters } = terrainExtent(world);
    const width = spanX * scaleMeters;
    const height = spanY * scaleMeters;
    const axisBudget = detail.voxels + 32;
    const blockBudget = detail.voxels * axisBudget;
    const maxColumns = Math.max(1, Math.min(world.width - 1, axisBudget));
    const maxRows = Math.max(1, Math.min(world.height - 1, axisBudget));
    const maxBlockSize = scaleMeters;
    let minBlockSize = Math.max(width / maxColumns, height / maxRows, Math.sqrt(width * height / blockBudget));
    if (blockCount(width, minBlockSize) * blockCount(height, minBlockSize) > blockBudget) {
      let low = minBlockSize;
      let high = Math.min(maxBlockSize, minBlockSize + scaleMeters / detail.voxels);
      for (let i = 0; i < 20; i++) {
        const middle = (low + high) / 2;
        if (blockCount(width, middle) * blockCount(height, middle) > blockBudget) low = middle;
        else high = middle;
      }
      minBlockSize = high;
    }

    const original = view.terrainScale === 'original';
    const vertical = world.sourceKind === 'vectors' ? null : verticalModel(world, 1, view.terrainScale, scaleMeters);
    const reliefMeters = (vertical?.maxHeight ?? 0) * scaleMeters;
    const minLayerHeight = original ? Math.max(0.00001, reliefMeters / 16384)
      : Math.max(scaleMeters * 1e-7, reliefMeters / 16384);
    const maxLayerHeight = original ? Math.max(1, reliefMeters) : Math.max(scaleMeters * 0.25, reliefMeters);
    const requestedBlock = Number.isFinite(view.voxelBlockSize) && view.voxelBlockSize > 0
      ? view.voxelBlockSize : scaleMeters / detail.voxels;
    const autoLayer = (original ? reliefMeters * 3.6 : scaleMeters) / detail.voxels;
    const requestedLayer = Number.isFinite(view.voxelLayerHeight) && view.voxelLayerHeight > 0
      ? view.voxelLayerHeight : autoLayer;
    return {
      blockSize: clamp(requestedBlock, minBlockSize, maxBlockSize),
      layerHeight: clamp(requestedLayer, minLayerHeight, maxLayerHeight),
      minBlockSize, maxBlockSize, minLayerHeight, maxLayerHeight,
    };
  }

  function makeVoxelMesh(world, colors, palette, exaggeration, terrainScale, settings) {
    const model = terrainModel(world, exaggeration, terrainScale);
    const { spanX, spanY, scaleMeters, vertical } = model;
    const { blockSize, layerHeight } = settings;
    const cell = blockSize / scaleMeters;
    const columns = blockCount(spanX, cell);
    const rows = blockCount(spanY, cell);
    const step = layerHeight * model.exaggeration / scaleMeters;
    const levels = new Uint16Array(columns * rows);
    const samples = new Uint32Array(levels.length);
    const coordinates = (count, span) => Array.from({ length: count + 1 }, (_, index) =>
      (index === count ? span : index * cell) - span / 2);
    const xs = coordinates(columns, spanX);
    const ys = coordinates(rows, spanY);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const i = row * columns + column;
        const u = (xs[column] + xs[column + 1]) / (2 * spanX) + 0.5;
        const v = (ys[row] + ys[row + 1]) / (2 * spanY) + 0.5;
        levels[i] = Math.max(0, Math.round(vertical.elevation(elevationAt(world, u, v)) / step));
        samples[i] = Math.round(v * (world.height - 1)) * world.width + Math.round(u * (world.width - 1));
      }
    }

    const vertices = [];
    const faces = [];
    const sides = [[0, -1, 3], [1, 0, 4], [0, 1, 4], [-1, 0, 3]];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const i = row * columns + column;
        const level = levels[i];
        const source = samples[i];
        const water = world.biomes[source] === 0;
        const color = [colors[source * 3], colors[source * 3 + 1], colors[source * 3 + 2]];
        const z = level * step;
        const x = xs[column];
        const y = ys[row];
        const east = xs[column + 1];
        const south = ys[row + 1];
        const a = vertices.length;
        // Finish texture tiles on cropped edge blocks.
        vertices.push(
          { x, y, z, color, tileX: column, tileY: row },
          { x: east, y, z, color, tileX: column + 1, tileY: row },
          { x: east, y: south, z, color, tileX: column + 1, tileY: row + 1 },
          { x, y: south, z, color, tileX: column, tileY: row + 1 },
        );
        faces.push([a, a + 1, a + 2, a + 3, water ? 2 : 1]);
        sides.forEach(([dx, dy, tone], side) => {
          const adjacentX = column + dx;
          const adjacentY = row + dy;
          const neighbor = adjacentX < 0 || adjacentX >= columns || adjacentY < 0 || adjacentY >= rows
            ? 0 : levels[adjacentY * columns + adjacentX];
          if (neighbor >= level) return;
          const first = a + side;
          const second = a + (side + 1) % 4;
          const base = vertices.length;
          // One exposed face covers all layers in the stack.
          vertices.push({ ...vertices[second], z: neighbor * step }, { ...vertices[first], z: neighbor * step });
          faces.push([second, first, base + 1, base, water ? tone + 2 : tone]);
        });
      }
    }
    const foundation = vertices.length;
    vertices.push(
      { x: -spanX / 2, y: -spanY / 2, z: 0, color: palette.blank },
      { x: spanX / 2, y: -spanY / 2, z: 0, color: palette.blank },
      { x: spanX / 2, y: spanY / 2, z: 0, color: palette.blank },
      { x: -spanX / 2, y: spanY / 2, z: 0, color: palette.blank },
    );
    const edges = [0, 1, 2, 3].map(i => [foundation + i, foundation + (i + 1) % 4]);
    const voxels = {
      blockSize, layerHeight, cellX: cell, cellY: cell, step, columns, rows,
      heightAt(x, y) {
        const column = clamp(Math.floor(x * spanX / cell), 0, columns - 1);
        const row = clamp(Math.floor(y * spanY / cell), 0, rows - 1);
        return levels[row * columns + column] * step;
      },
    };
    return { ...model, vertices, faces, edges, palette, voxels };
  }

  function projection(size, mesh, camera) {
    const cosYaw = Math.cos(camera.yaw);
    const sinYaw = Math.sin(camera.yaw);
    const cosPitch = Math.cos(camera.pitch);
    const sinPitch = Math.sin(camera.pitch);
    const fit = Math.min(1, Math.hypot(1, 0.7) / Math.hypot(mesh.spanX, mesh.spanY));
    const distance = mesh.terrainScale === 'original' ? 2.75 * Math.max(1, mesh.vertical.maxHeight) : 2.75;
    function cameraSpace(x, y, z) {
      const right = x * cosYaw - y * sinYaw;
      const forward = x * sinYaw + y * cosYaw;
      const depth = forward * cosPitch + z * sinPitch;
      const scale = distance / (distance - depth);
      return { x: right * scale, y: (forward * sinPitch - z * cosPitch) * scale, depth };
    }
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    function measure(x, y, z) {
      const point = cameraSpace(x, y, z);
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
    }
    for (const { x, y, z } of mesh.vertices) measure(x, y, z);
    for (const x of [-mesh.spanX / 2, mesh.spanX / 2]) {
      for (const y of [-mesh.spanY / 2, mesh.spanY / 2]) {
        measure(x, y, mesh.foundationZ);
        if (mesh.vertical.vectorOnly && mesh.vertical.maxHeight > 0) measure(x, y, mesh.vertical.maxHeight);
      }
    }
    const length = Math.min(Math.min(size.width * 0.77, size.height * 0.97) * fit, size.width * 0.94 / (right - left), size.height * 0.89 / (bottom - top)) * camera.zoom;
    const centerX = (size.width - (left + right) * length) / 2 + camera.x;
    const centerY = (size.height - (top + bottom) * length) / 2 + camera.y;
    function project(x, y, z) {
      const point = cameraSpace(x, y, z);
      return { x: centerX + point.x * length, y: centerY + point.y * length, depth: point.depth };
    }
    function unproject(x, y, depth) {
      const scale = length * distance / (distance - depth);
      const right = (x - centerX) / scale;
      const vertical = (y - centerY) / scale;
      const forward = depth * cosPitch + vertical * sinPitch;
      return {
        x: (right * cosYaw + forward * sinYaw) / mesh.spanX + 0.5,
        y: (-right * sinYaw + forward * cosYaw) / mesh.spanY + 0.5,
        z: depth * sinPitch - vertical * cosPitch,
      };
    }
    return { project, unproject, distance, eyeX: distance * cosPitch * sinYaw, eyeY: distance * cosPitch * cosYaw };
  }

  function polygon(ctx, corners, color) {
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function shadeMesh(ctx, mesh, screen, size, distance, buffer, quality, interactive) {
    const { voxels } = mesh;
    const desired = interactive ? Math.min(0.9, quality) : quality;
    const limit = interactive ? 680000 : 1900000;
    const scale = pixelScale(size.width, size.height, desired, limit, 2400);
    const width = Math.max(1, Math.round(size.width * scale));
    const height = Math.max(1, Math.round(size.height * scale));
    const surface = buffer.surface;
    if (surface.width !== width || surface.height !== height || !buffer.image) {
      surface.width = width;
      surface.height = height;
      buffer.image = buffer.context.createImageData(width, height);
      buffer.depth = new Float32Array(width * height);
    }
    const { data } = buffer.image;
    const { depth } = buffer;
    data.fill(0);
    depth.fill(0);
    const scaleX = width / size.width;
    const scaleY = height / size.height;
    const vertices = screen.map((point, index) => {
      const inverseDepth = 1 / (distance - point.depth);
      const vertex = mesh.vertices[index];
      const [red, green, blue] = vertex.color;
      const sample = { x: point.x * scaleX, y: point.y * scaleY, inverseDepth, red: red * inverseDepth, green: green * inverseDepth, blue: blue * inverseDepth };
      if (voxels) {
        sample.tileX = (vertex.tileX ?? 0) * inverseDepth;
        sample.tileY = (vertex.tileY ?? 0) * inverseDepth;
        sample.layer = vertex.z / voxels.step * inverseDepth;
      }
      return sample;
    });
    function triangle(a, b, c, tileKind) {
      const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) - 0.5));
      const right = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x) - 0.5));
      const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y) - 0.5));
      const bottom = Math.min(height - 1, Math.floor(Math.max(a.y, b.y, c.y) - 0.5));
      if (left > right || top > bottom) return;
      const determinant = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (tileKind ? determinant <= 1e-7 : Math.abs(determinant) < 1e-7) return;
      const stepA = (b.y - c.y) / determinant;
      const stepB = (c.y - a.y) / determinant;
      const riseA = (c.x - b.x) / determinant;
      const riseB = (a.x - c.x) / determinant;
      for (let row = top; row <= bottom; row++) {
        const y = row + 0.5 - c.y;
        const x = left + 0.5 - c.x;
        let weightA = stepA * x + riseA * y;
        let weightB = stepB * x + riseB * y;
        let index = row * width + left;
        for (let column = left; column <= right; column++) {
          const weightC = 1 - weightA - weightB;
          if (weightA >= -1e-7 && weightB >= -1e-7 && weightC >= -1e-7) {
            const nearest = weightA * a.inverseDepth + weightB * b.inverseDepth + weightC * c.inverseDepth;
            if (nearest > depth[index]) {
              const pixel = index * 4;
              const correction = 1 / nearest;
              let shade = 1;
              if (tileKind === 1 || tileKind === 2) {
                const gridX = (weightA * a.tileX + weightB * b.tileX + weightC * c.tileX) * correction;
                const gridY = (weightA * a.tileY + weightB * b.tileY + weightC * c.tileY) * correction;
                const seam = Math.min(Math.abs(gridX - Math.round(gridX)), Math.abs(gridY - Math.round(gridY)));
                shade -= (tileKind === 1 ? 0.14 : 0.07) * clamp(1 - seam / 0.065, 0, 1);
              } else if (tileKind) {
                const height = (weightA * a.layer + weightB * b.layer + weightC * c.layer) * correction;
                const tier = Math.floor(height);
                const edge = Math.abs(height - Math.round(height));
                shade = tileKind % 2 ? 0.83 : 0.70;
                if (tileKind > 4) shade += 0.08;
                shade -= (tier % 3) * 0.035 + clamp(1 - edge / 0.10, 0, 1) * 0.13;
              }
              const brightness = correction * shade;
              data[pixel] = (weightA * a.red + weightB * b.red + weightC * c.red) * brightness;
              data[pixel + 1] = (weightA * a.green + weightB * b.green + weightC * c.green) * brightness;
              data[pixel + 2] = (weightA * a.blue + weightB * b.blue + weightC * c.blue) * brightness;
              data[pixel + 3] = 255;
              depth[index] = nearest;
            }
          }
          weightA += stepA;
          weightB += stepB;
          index++;
        }
      }
    }
    for (const [a, b, c, d, tile] of mesh.faces) {
      triangle(vertices[a], vertices[b], vertices[c], tile);
      triangle(vertices[a], vertices[c], vertices[d], tile);
    }
    buffer.context.putImageData(buffer.image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = interactive ? 'low' : 'high';
    ctx.drawImage(surface, 0, 0, size.width, size.height);
    function inverseDepthAt(x, y) {
      const column = Math.floor(x * scaleX);
      const row = Math.floor(y * scaleY);
      return column < 0 || column >= width || row < 0 || row >= height ? 0 : depth[row * width + column];
    }
    const tolerance = mesh.terrainScale === 'original' ? Math.min(0.025, distance * 0.001) : 0.025;
    return {
      visible: point => 1 / (distance - point.depth - tolerance) >= inverseDepthAt(point.x, point.y),
      depthAt(x, y) {
        const inverse = inverseDepthAt(x, y);
        return inverse > 0 ? distance - 1 / inverse : null;
      },
    };
  }

  function render3d(ctx, size, world, view, mesh, camera, buffer, quality, interactive) {
    const { palette, vertices, edges, spanX, spanY, vertical, voxels } = mesh;
    const lens = projection(size, mesh, camera);
    const { project } = lens;
    const gradient = ctx.createRadialGradient(size.width * 0.45, size.height * 0.45, 0, size.width / 2, size.height / 2, size.width * 0.63);
    gradient.addColorStop(0, palette.surround);
    gradient.addColorStop(1, palette.vignette);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.strokeStyle = 'rgba(194, 222, 214, 0.085)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    const ground = mesh.groundZ;
    for (let i = -14; i <= 14; i++) {
      const first = project(i / 12, -1.16, ground);
      const second = project(i / 12, 1.16, ground);
      const third = project(-1.16, i / 12, ground);
      const fourth = project(1.16, i / 12, ground);
      ctx.moveTo(first.x, first.y);
      ctx.lineTo(second.x, second.y);
      ctx.moveTo(third.x, third.y);
      ctx.lineTo(fourth.x, fourth.y);
    }
    ctx.stroke();
    const screen = vertices.map(vertex => project(vertex.x, vertex.y, vertex.z));
    const bottomVertices = edges.map(edge => edge.map(i => project(vertices[i].x, vertices[i].y, mesh.foundationZ)));
    const slabCorners = bottomVertices.map(side => side[0]);
    ctx.save();
    ctx.shadowBlur = 22;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.63)';
    ctx.shadowOffsetY = 10;
    polygon(ctx, slabCorners, palette.baseDark);
    ctx.restore();
    const visibleSide = [lens.eyeY < -spanY / 2, lens.eyeX > spanX / 2, lens.eyeY > spanY / 2, lens.eyeX < -spanX / 2];
    edges.forEach((edge, side) => {
      if (!visibleSide[side]) return;
      const top = edge.map(i => screen[i]);
      const bottom = bottomVertices[side];
      polygon(ctx, top.concat([...bottom].reverse()), side % 2 ? palette.base : palette.baseDark);
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(205, 227, 217, 0.24)';
      ctx.beginPath();
      for (const fraction of [0.35, 0.73]) {
        ctx.moveTo(mix(top[0].x, bottom[0].x, fraction), mix(top[0].y, bottom[0].y, fraction));
        for (let j = 1; j < edge.length; j++) {
          ctx.lineTo(mix(top[j].x, bottom[j].x, fraction), mix(top[j].y, bottom[j].y, fraction));
        }
      }
      ctx.stroke();
    });
    const { visible, depthAt } = shadeMesh(ctx, mesh, screen, size, lens.distance, buffer, quality, interactive);
    const original = mesh.terrainScale === 'original';
    const overlayOffset = original ? Math.min(0.00035, 0.5 / mesh.scaleMeters) : 0.004;
    const surfaceProject = (point, feature) => {
      if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return null;
      let elevation;
      if (voxels) elevation = voxels.heightAt(point.x, point.y);
      else if (!vertical.vectorOnly && (original || vertical.bathymetry || infrastructureLayers.has(feature?.kind))) {
        elevation = mesh.heightAt(point.x, point.y);
      } else {
        const value = vertical.vectorOnly && Number.isFinite(point.z) ? point.z
          : vertical.vectorOnly && feature?.kind === 'contour' && Number.isFinite(feature.level) ? feature.level
            : elevationAt(world, point.x, point.y);
        elevation = vertical.elevation(value);
      }
      const screenPoint = project((point.x - 0.5) * spanX, (point.y - 0.5) * spanY, elevation + overlayOffset);
      return vertical.vectorOnly || visible(screenPoint) ? screenPoint : null;
    };
    const bounds = { left: 0, top: 0, right: size.width, bottom: size.height };
    drawOverlays(ctx, world, view, palette, surfaceProject, true);
    drawLabels(ctx, world, view, palette, surfaceProject, bounds, true, viewportLabels(size, true));
    return { ...lens, surfaceProject, terrainDepthAt: voxels || original || vertical.bathymetry ? depthAt : null };
  }

  function create(canvas2d, canvas3d, callbacks = {}) {
    const ctx2d = canvas2d.getContext('2d');
    const ctx3d = canvas3d.getContext('2d');
    const { brushCanvas } = callbacks;
    const brushContext = brushCanvas?.getContext('2d');
    const surface = document.createElement('canvas');
    const buffer = { surface, context: surface.getContext('2d') };
    const camera2d = { zoom: 1, x: 0, y: 0, angle: 0 };
    const camera3d = { zoom: 1, x: 0, y: 0, yaw: -0.40, pitch: 0.91 };
    const pointers = new Map();
    let world;
    let view;
    let cached;
    let transform;
    let lens;
    let renderedVoxelMesh = null;
    let activeCanvas;
    let request = 0;
    let brushRequest = 0;
    let brushPointer;
    let brushStroke;
    let brushDirty = false;
    let brushScene;
    let gestureMoved = false;
    let interactive = false;
    let settleTimer;

    function paint() {
      if (request) cancelAnimationFrame(request);
      request = 0;
      if (!world || !view) return;
      renderedVoxelMesh = null;
      const perspective = view.mode === '3d';
      const nextCanvas = perspective ? canvas3d : canvas2d;
      if (activeCanvas && activeCanvas !== nextCanvas && activeCanvas.hidden) {
        activeCanvas.width = 1;
        activeCanvas.height = 1;
      }
      activeCanvas = nextCanvas;
      activeCanvas.classList.toggle('is-editing', Boolean(view.editing));
      const ctx = perspective ? ctx3d : ctx2d;
      const bounds = activeCanvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height || !ctx) {
        hideBrush();
        return;
      }
      if (perspective) limitPan(camera3d, bounds);
      else if (transform?.viewportWidth !== bounds.width || transform?.viewportHeight !== bounds.height || transform?.ratio !== aspect(world)) {
        limitPan(camera2d, bounds);
      }
      const detail = detailSettings[view.detail] || detailSettings.balanced;
      const dpr = clamp((globalThis.devicePixelRatio || 1) * (detail.densityMultiplier || 1), detail.minimumScale, detail.maxScale);
      const scale = pixelScale(bounds.width, bounds.height, dpr, detail.maxPixels);
      const width = Math.max(1, Math.round(bounds.width * scale));
      const height = Math.max(1, Math.round(bounds.height * scale));
      if (activeCanvas.width !== width) activeCanvas.width = width;
      if (activeCanvas.height !== height) activeCanvas.height = height;
      ctx.setTransform(width / bounds.width, 0, 0, height / bounds.height, 0, 0);
      const palette = paletteOptions[view.palette] || paletteOptions.atlas;
      if (!cached || cached.world !== world || cached.elevation !== world.elevation || cached.biomes !== world.biomes || cached.palette !== palette || cached.revision !== world.revision) {
        cached = { world, elevation: world.elevation, biomes: world.biomes, palette, revision: world.revision, ...terrainColors(world, palette, view.palette === 'topographic') };
      }
      if (perspective) {
        const terrainScale = view.terrainScale === 'original' ? 'original' : 'visual';
        const exaggeration = terrainScale === 'original' ? 1 : clamp(Number(view.exaggeration) || 1, 0.5, 3);
        if (!cached.meshes || cached.terrainScale !== terrainScale || cached.exaggeration !== exaggeration ||
            cached.geo !== world.geo || cached.bathymetry !== world.bathymetry) {
          cached.meshes = new Map();
          cached.terrainScale = terrainScale;
          cached.exaggeration = exaggeration;
          cached.geo = world.geo;
          cached.bathymetry = world.bathymetry;
        }
        const blockTerrain = view.terrainStyle === 'voxel' && world.sourceKind !== 'vectors';
        const voxel = blockTerrain ? voxelSettings(world, view) : null;
        const segments = Math.min(world.width - 1, interactive ? 76 : camera3d.zoom > 1.6 ? detail.zoomMesh : detail.mesh);
        const layout = voxel ? `voxel:${voxel.blockSize}:${voxel.layerHeight}` : segments;
        if (!cached.meshes.has(layout)) {
          if (cached.meshes.size >= 3) cached.meshes.delete(cached.meshes.keys().next().value);
          const mesh = voxel
            ? makeVoxelMesh(world, cached.colors, palette, exaggeration, terrainScale, voxel)
            : makeMesh(world, cached.colors, palette, exaggeration, terrainScale, segments);
          cached.meshes.set(layout, mesh);
        }
        cached.mesh = cached.meshes.get(layout);
        lens = render3d(ctx, bounds, world, view, cached.mesh, camera3d, buffer, detail.shadingScale, interactive);
        if (voxel) renderedVoxelMesh = cached.mesh;
      } else {
        const oversample = pixelScale(world.width, world.height, detail.rasterScale, 3600000, 3200);
        if (!cached.raster || cached.oversample !== oversample) {
          cached.raster = makeRaster(world, cached.colors, cached.texture, oversample);
          cached.oversample = oversample;
        }
        transform = render2d(ctx, bounds, world, view, palette, cached.raster, camera2d);
      }
      paintBrush();
    }

    function hideBrush() {
      if (brushCanvas) brushCanvas.hidden = true;
    }

    function brushSize(radius, ratio) {
      return Number.isFinite(radius) && radius > 0 && Number.isFinite(ratio) && ratio > 0;
    }

    function prepareBrushScene() {
      if (!brushStroke || !atlas.terrain?.createBrushPreview) return null;
      if (!brushScene || brushScene.committed !== world) {
        brushScene = { committed: world, apply: atlas.terrain.createBrushPreview(world), raster: {} };
        brushDirty = true;
      }
      if (brushDirty) {
        brushScene.map = brushScene.apply(brushStroke);
        brushDirty = false;
      }
      const { map } = brushScene;
      if (!map || map === world) return null;
      const palette = paletteOptions[view.palette] || paletteOptions.atlas;
      const detail = detailSettings[view.detail] || detailSettings.balanced;
      const oversample = pixelScale(map.width, map.height, detail.rasterScale, 300000, 1600);
      if (brushScene.coloredMap !== map || brushScene.revision !== map.revision ||
          brushScene.palette !== palette || brushScene.oversample !== oversample) {
        brushScene.buffers = terrainColors(map, palette, view.palette === 'topographic', brushScene.buffers);
        const { colors, texture } = brushScene.buffers;
        makeRaster(map, colors, texture, oversample, brushScene.raster);
        brushScene.coloredMap = map;
        brushScene.revision = map.revision;
        brushScene.palette = palette;
        brushScene.oversample = oversample;
      }
      return brushScene;
    }

    function paintBrush() {
      if (brushRequest) cancelAnimationFrame(brushRequest);
      brushRequest = 0;
      const radius = view?.brushRadius;
      const ratio = view?.brushAspect;
      if (!brushContext || view?.mode !== '2d' || !view.editing || !transform) {
        hideBrush();
        return;
      }
      const bounds = canvas2d.getBoundingClientRect();
      const x = brushPointer?.x - bounds.left;
      const y = brushPointer?.y - bounds.top;
      const inCanvas = x >= 0 && x <= bounds.width && y >= 0 && y <= bounds.height;
      const point = inCanvas ? transform.unproject(x, y) : null;
      const ring = point && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 && brushSize(radius, ratio);
      const scene = prepareBrushScene();
      if (!ring && !scene) {
        hideBrush();
        return;
      }
      brushCanvas.hidden = false;
      const overlay = brushCanvas.getBoundingClientRect();
      if (!overlay.width || !overlay.height) return;
      const scale = pixelScale(overlay.width, overlay.height, Math.min(globalThis.devicePixelRatio || 1, 2), 1500000);
      const width = Math.max(1, Math.round(overlay.width * scale));
      const height = Math.max(1, Math.round(overlay.height * scale));
      if (brushCanvas.width !== width) brushCanvas.width = width;
      if (brushCanvas.height !== height) brushCanvas.height = height;
      const scaleX = width / overlay.width;
      const scaleY = height / overlay.height;
      const ctx = brushContext;
      ctx.resetTransform();
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.setTransform(scaleX, 0, 0, scaleY, (bounds.left - overlay.left) * scaleX, (bounds.top - overlay.top) * scaleY);
      if (scene) render2d(ctx, bounds, scene.map, view, scene.palette, scene.raster.canvas, camera2d);
      if (ring) {
        chartOutline(ctx, transform.corners);
        ctx.clip();
        ctx.beginPath();
        ctx.ellipse(x, y, transform.width * radius, transform.height * radius * ratio, transform.angle, 0, 2 * Math.PI);
        if (!scene) {
          ctx.fillStyle = 'rgba(248, 223, 163, 0.24)';
          ctx.fill();
        }
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(35, 55, 48, 0.88)';
        ctx.stroke();
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = '#ffedbc';
        ctx.stroke();
      }
      ctx.restore();
    }

    function queueBrush() {
      if (brushContext && !request && !brushRequest) brushRequest = requestAnimationFrame(paintBrush);
    }

    function trackBrush(event) {
      if (!brushContext || event.pointerType === 'touch') return;
      brushPointer = { x: event.clientX, y: event.clientY };
      if (view?.editing) queueBrush();
    }

    function previewBrush(stroke) {
      brushStroke = stroke;
      brushDirty = Boolean(stroke);
      if (!stroke) brushScene = null;
      queueBrush();
    }

    function cancelBrush(pointer) {
      if (!pointer?.brushActive) return false;
      pointer.brushActive = false;
      previewBrush(null);
      callbacks.onBrushCancel?.();
      return true;
    }

    function cancelActiveBrush() {
      for (const pointer of pointers.values()) {
        if (cancelBrush(pointer)) return true;
      }
      return false;
    }

    function cancelPointer(event) {
      const pointer = pointers.get(event.pointerId);
      pointers.delete(event.pointerId);
      if (pointer?.brushActive) {
        brushPointer = undefined;
        cancelBrush(pointer);
      }
    }

    function resize() {
      if (!request) request = requestAnimationFrame(paint);
    }

    function cameraChanged(moving = false) {
      clearTimeout(settleTimer);
      interactive = moving && view?.mode === '3d';
      if (interactive) {
        settleTimer = setTimeout(() => {
          interactive = false;
          resize();
        }, 105);
      }
      resize();
      callbacks.onCameraChange?.();
    }

    function zoom(factor, anchor, moving = false) {
      if (!(factor > 0 && Number.isFinite(factor))) return;
      const perspective = view?.mode === '3d';
      const camera = perspective ? camera3d : camera2d;
      const bounds = (perspective ? canvas3d : canvas2d).getBoundingClientRect();
      const old = camera.zoom;
      camera.zoom = clamp(old * factor, 0.55, perspective ? 7 : 12);
      const ratio = camera.zoom / old;
      const dx = (anchor?.x ?? bounds.width / 2) - bounds.width / 2;
      const dy = (anchor?.y ?? bounds.height / 2) - bounds.height / 2;
      camera.x = mix(dx, camera.x, ratio);
      camera.y = mix(dy, camera.y, ratio);
      limitPan(camera, bounds);
      cameraChanged(moving);
    }

    function limitPan(camera, bounds) {
      let extent = bounds;
      if (camera === camera2d && world) {
        const fitted = fit2d(bounds, world);
        extent = rotatedExtent(fitted, fitted / aspect(world), Math.cos(camera.angle), Math.sin(camera.angle));
      }
      const limitX = Math.max(bounds.width * 0.14, extent.width * camera.zoom / 2 - bounds.width * 0.08);
      const limitY = Math.max(bounds.height * 0.14, extent.height * camera.zoom / 2 - bounds.height * 0.08);
      camera.x = clamp(camera.x, -limitX, limitX);
      camera.y = clamp(camera.y, -limitY, limitY);
    }

    function pan(dx, dy, moving = false) {
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const perspective = view?.mode === '3d';
      const camera = perspective ? camera3d : camera2d;
      camera.x += dx;
      camera.y += dy;
      limitPan(camera, (perspective ? canvas3d : canvas2d).getBoundingClientRect());
      cameraChanged(moving);
    }

    function resetCamera() {
      Object.assign(camera2d, { zoom: 1, x: 0, y: 0, angle: 0 });
      Object.assign(camera3d, { zoom: 1, x: 0, y: 0, yaw: -0.40, pitch: 0.91 });
      cameraChanged();
    }

    function heading() {
      if (view?.mode === '3d') {
        // Project North on the map plane.
        return Math.atan2(Math.sin(camera3d.yaw), Math.cos(camera3d.yaw) * Math.sin(camera3d.pitch));
      }
      return Math.atan2(Math.sin(camera2d.angle), Math.cos(camera2d.angle));
    }

    function northUp() {
      if (view?.mode === '3d') {
        Object.assign(camera3d, { zoom: 1, x: 0, y: 0, yaw: 0 });
      } else {
        Object.assign(camera2d, { zoom: 1, x: 0, y: 0, angle: 0 });
      }
      cameraChanged();
    }

    function pick(clientX, clientY) {
      if (!activeCanvas || !world) return null;
      if (request) paint();
      const bounds = activeCanvas.getBoundingClientRect();
      const x = clientX - bounds.left;
      const y = clientY - bounds.top;
      if (x < 0 || x > bounds.width || y < 0 || y > bounds.height) return null;
      if (view.mode === '3d') {
        if (!lens) return null;
        let marker;
        let near = 10;
        for (const feature of world.geo?.labels || []) {
          if (!visibleFeature(feature, view) || (!view.labels && feature.geometry !== 'point')) continue;
          const position = lens.surfaceProject(feature, feature);
          if (!position) continue;
          const distance = Math.hypot(x - position.x, y - position.y);
          if (distance < near) {
            marker = feature;
            near = distance;
          }
        }
        if (marker) return { x: marker.x, y: marker.y };
        if (lens.terrainDepthAt) {
          const depth = lens.terrainDepthAt(x, y);
          if (depth === null) return null;
          const hit = lens.unproject(x, y, depth);
          return { x: clamp(hit.x, 0, 1), y: clamp(hit.y, 0, 1) };
        }
        const { vertical } = cached.mesh;
        const surface = point => vertical.vectorOnly ? 0 : vertical.elevation(elevationAt(world, point.x, point.y));
        let previous;
        for (let depth = 1.7; depth >= -0.90; depth -= 0.009) {
          const point = lens.unproject(x, y, depth);
          if (point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) {
            previous = undefined;
            continue;
          }
          if (point.z <= surface(point)) {
            if (previous === undefined) return null;
            let upper = previous;
            let lower = depth;
            for (let i = 0; i < 8; i++) {
              const mid = (upper + lower) / 2;
              const probe = lens.unproject(x, y, mid);
              if (probe.z > surface(probe)) upper = mid;
              else lower = mid;
            }
            const hit = lens.unproject(x, y, (upper + lower) / 2);
            return { x: hit.x, y: hit.y };
          }
          previous = depth;
        }
        return null;
      }
      if (!transform) return null;
      const normalized = transform.unproject(x, y);
      return normalized.x >= 0 && normalized.x <= 1 && normalized.y >= 0 && normalized.y <= 1 ? normalized : null;
    }

    function move(canvas, dx, dy, translate = false) {
      if (translate) {
        pan(dx, dy, true);
      } else if (canvas === canvas3d) {
        camera3d.yaw -= dx * 0.007;
        camera3d.pitch = clamp(camera3d.pitch + dy * 0.007, 0.34, 1.46);
        cameraChanged(true);
      } else {
        const angle = (dx + dy * 0.55) * 0.008;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const { x, y } = camera2d;
        camera2d.x = cos * x - sin * y;
        camera2d.y = sin * x + cos * y;
        camera2d.angle = (camera2d.angle + angle) % (Math.PI * 2);
        limitPan(camera2d, canvas.getBoundingClientRect());
        cameraChanged();
      }
    }

    for (const canvas of [canvas2d, canvas3d]) {
      if (canvas === canvas2d && brushContext) {
        canvas.addEventListener('pointerenter', trackBrush);
        canvas.addEventListener('pointerleave', () => {
          brushPointer = undefined;
          if (brushStroke) queueBrush();
          else hideBrush();
        });
      }
      canvas.addEventListener('contextmenu', event => event.preventDefault());
      canvas.addEventListener('pointerdown', event => {
        if (canvas === canvas2d) trackBrush(event);
        const touch = event.pointerType === 'touch';
        if (event.button !== 0 && event.button !== 2) return;
        if (pointers.size >= 2 || (pointers.size && (!touch || !pointers.values().next().value.touch))) return;
        const brush = canvas === canvas2d && view?.mode === '2d' && view.editing && !touch && event.button === 0 && event.shiftKey;
        gestureMoved = pointers.size > 0;
        const pointer = {
          x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
          button: event.button, touch, brush, brushActive: false,
        };
        pointers.set(event.pointerId, pointer);
        canvas.setPointerCapture(event.pointerId);
        if (brush && callbacks.onBrushStart) {
          const point = pick(event.clientX, event.clientY);
          if (point) {
            pointer.brushActive = true;
            if (callbacks.onBrushStart(point) === false) pointer.brushActive = false;
          }
        }
      });
      canvas.addEventListener('pointermove', event => {
        if (canvas === canvas2d) trackBrush(event);
        const pointer = pointers.get(event.pointerId);
        if (!pointer) return;
        if (pointer.brush) {
          if (pointer.brushActive) callbacks.onBrushMove?.(pick(event.clientX, event.clientY));
          return;
        }
        let dx = event.clientX - pointer.x;
        let dy = event.clientY - pointer.y;
        if (pointers.size === 2) {
          const other = [...pointers.values()].find(position => position !== pointer);
          const oldDistance = Math.hypot(other.x - pointer.x, other.y - pointer.y);
          const distance = Math.hypot(other.x - event.clientX, other.y - event.clientY);
          if (oldDistance > 4 && distance > 4) {
            const bounds = canvas.getBoundingClientRect();
            zoom(distance / oldDistance, { x: (other.x + pointer.x) / 2 - bounds.left, y: (other.y + pointer.y) / 2 - bounds.top }, true);
          }
          pan(dx / 2, dy / 2, true);
          gestureMoved = true;
        } else {
          if (!gestureMoved && Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 4) {
            gestureMoved = true;
            dx = event.clientX - pointer.startX;
            dy = event.clientY - pointer.startY;
          }
          if (gestureMoved) move(canvas, dx, dy, pointer.button === 2 || (pointer.touch && canvas === canvas2d));
        }
        pointer.x = event.clientX;
        pointer.y = event.clientY;
      });
      canvas.addEventListener('pointerup', event => {
        const pointer = pointers.get(event.pointerId);
        if (!pointer) return;
        pointers.delete(event.pointerId);
        if (pointer.brush) {
          if (pointer.brushActive) {
            trackBrush(event);
            previewBrush(null);
            callbacks.onBrushEnd?.(pick(event.clientX, event.clientY));
          }
          return;
        }
        if (!pointers.size && !gestureMoved && pointer.button === 0 && event.button === 0) callbacks.onPick?.(pick(event.clientX, event.clientY));
      });
      canvas.addEventListener('pointercancel', cancelPointer);
      canvas.addEventListener('lostpointercapture', cancelPointer);
      canvas.addEventListener('wheel', event => {
        event.preventDefault();
        if (canvas === canvas2d) trackBrush(event);
        const bounds = canvas.getBoundingClientRect();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
        zoom(Math.exp(clamp(-delta * 0.0014, -0.65, 0.65)), { x: event.clientX - bounds.left, y: event.clientY - bounds.top }, true);
      }, { passive: false });
      canvas.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          if (cancelActiveBrush()) event.preventDefault();
          return;
        }
        const direction = { ArrowLeft: [-22, 0], ArrowRight: [22, 0], ArrowUp: [0, -22], ArrowDown: [0, 22] }[event.key];
        if (direction) move(canvas, ...direction, event.shiftKey);
        else if (event.key === '+' || event.key === '=') zoom(1.20);
        else if (event.key === '-' || event.key === '_') zoom(1 / 1.20);
        else if (event.key === '0' || event.key === 'Home') resetCamera();
        else return;
        event.preventDefault();
      });
    }
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(resize);
      observer.observe(canvas2d);
      observer.observe(canvas3d);
    } else {
      globalThis.addEventListener('resize', resize);
    }

    return {
      render(nextWorld, nextView) {
        const changedWorld = world && world !== nextWorld;
        world = nextWorld;
        view = nextView;
        if (changedWorld || view.mode !== '2d' || !view.editing) {
          cancelActiveBrush();
          brushStroke = null;
          brushScene = null;
          brushDirty = false;
        }
        paint();
      },
      previewBrush,
      resetCamera,
      heading,
      northUp,
      zoom,
      pan,
      pick,
      resize,
      voxelGeometry: () => renderedVoxelMesh,
    };
  }

  atlas.renderer = { create, voxelSettings, drawMapSymbol };
})();
