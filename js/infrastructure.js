"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const maxRoads = 96;
  const ringPoints = 28;
  const roadClasses = new Set(["major", "regular", "trail"]);
  const empty = () => ({ roads: [], areas: [], castles: [] });
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const valid = (value) => typeof value === "number" && Number.isFinite(value);
  const option = (value, fallback, maximum) => valid(value) ? clamp(value, 0, maximum) : fallback;
  const pairKey = (a, b) => Math.min(a, b) + ":" + Math.max(a, b);

  function maxRadiusKm(world) {
    const { mapWidthKm, mapHeightKm } = world?.stats || {};
    return valid(mapWidthKm) && valid(mapHeightKm) ? Math.max(0, Math.min(mapWidthKm, mapHeightKm) * 0.2) : 0;
  }

  function randomSeed(text) {
    let seed = 2166136261;
    for (const ch of text) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
    return seed;
  }

  function noise(seed, id, slot) {
    let value = seed ^ Math.imul(id + 11, 0x9e3779b1) ^ Math.imul(slot + 23, 0x85ebca6b);
    value = Math.imul(value ^ value >>> 16, 0x7feb352d);
    value = Math.imul(value ^ value >>> 15, 0x846ca68b);
    return ((value ^ value >>> 16) >>> 0) / 4294967296;
  }

  function components(grid) {
    const { width, height, elevation, water } = grid;
    const labels = new Int32Array(elevation.length);
    const queue = new Int32Array(labels.length);
    let layer = 0;
    for (let cell = 0; cell < labels.length; cell++) {
      if (labels[cell] || elevation[cell] <= water) continue;
      labels[cell] = ++layer;
      queue[0] = cell;
      let tail = 1;
      for (let head = 0; head < tail; head++) {
        const current = queue[head];
        const x = current % width;
        const y = Math.floor(current / width);
        if (x > 0) add(current - 1);
        if (x < width - 1) add(current + 1);
        if (y > 0) add(current - width);
        if (y < height - 1) add(current + width);
      }
      function add(next) {
        if (labels[next] || elevation[next] <= water) return;
        labels[next] = layer;
        queue[tail++] = next;
      }
    }
    return labels;
  }

  function costGrid(grid, preference) {
    const { width, height, elevation, water, mapWidthKm, mapHeightKm } = grid;
    const stepX = mapWidthKm / (width - 1);
    const stepY = mapHeightKm / (height - 1);
    const diagonal = Math.hypot(stepX, stepY);
    const costs = new Float32Array(elevation.length * 4);
    const dry = (index) => elevation[index] > water;
    function cost(i, j, length) {
      const grade = Math.abs(elevation[i] - elevation[j]) / (length * 1000);
      const penalty = grade * grade;
      return length * (1 + (preference / 100) * 13 * penalty / (0.0196 + penalty));
    }
    for (let i = 0; i < elevation.length; i++) {
      if (!dry(i)) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      const east = x < width - 1 && dry(i + 1);
      const west = x > 0 && dry(i - 1);
      const south = y < height - 1 && dry(i + width);
      if (east) costs[i * 4] = cost(i, i + 1, stepX);
      if (!south) continue;
      costs[i * 4 + 1] = cost(i, i + width, stepY);
      // Require land on both sides of each diagonal to prevent corner crossings.
      if (east && dry(i + width + 1)) costs[i * 4 + 2] = cost(i, i + width + 1, diagonal);
      if (west && dry(i + width - 1)) costs[i * 4 + 3] = cost(i, i + width - 1, diagonal);
    }
    return { costs, stepX, stepY, diagonal };
  }

  function routeFinder(grid, preference) {
    const { width, height, elevation } = grid;
    const { costs, stepX, stepY, diagonal } = costGrid(grid, preference);
    const distance = new Float64Array(elevation.length);
    const parent = new Int32Array(elevation.length);
    const seen = new Uint16Array(elevation.length);
    const closed = new Uint16Array(elevation.length);
    const heap = [];
    let search = 0;
    let remaining = Math.max(200000, Math.min(1500000, elevation.length * 10));

    function push(node, rank) {
      let i = heap.length;
      const entry = { node, rank };
      while (i > 0) {
        const above = (i - 1) >>> 1;
        if (heap[above].rank <= rank) break;
        heap[i] = heap[above];
        i = above;
      }
      heap[i] = entry;
    }

    function pop() {
      const first = heap[0];
      const tail = heap.pop();
      if (!heap.length) return first.node;
      let i = 0;
      for (;;) {
        let child = i * 2 + 1;
        if (child >= heap.length) break;
        if (child + 1 < heap.length && heap[child + 1].rank < heap[child].rank) child++;
        if (heap[child].rank >= tail.rank) break;
        heap[i] = heap[child];
        i = child;
      }
      heap[i] = tail;
      return first.node;
    }

    return (start, end) => {
      if (start === end || remaining <= 0) return [];
      const endX = end % width;
      const endY = Math.floor(end / width);
      function estimate(index) {
        const dx = Math.abs(endX - index % width);
        const dy = Math.abs(endY - Math.floor(index / width));
        const turns = Math.min(dx, dy);
        return 1.12 * (turns * diagonal + (dx - turns) * stepX + (dy - turns) * stepY);
      }
      search++;
      heap.length = 0;
      seen[start] = search;
      distance[start] = 0;
      parent[start] = -1;
      push(start, estimate(start));
      while (heap.length && remaining > 0) {
        const current = pop();
        if (closed[current] === search) continue;
        remaining--;
        if (current === end) {
          const cells = [];
          for (let cell = end; cell >= 0; cell = parent[cell]) cells.push(cell);
          cells.reverse();
          return cells.filter((cell, i) => !i || i === cells.length - 1 || cell - cells[i - 1] !== cells[i + 1] - cell)
            .map((cell) => ({ x: cell % width / (width - 1), y: Math.floor(cell / width) / (height - 1) }));
        }
        closed[current] = search;
        const x = current % width;
        const y = Math.floor(current / width);
        if (x < width - 1) visit(current + 1, costs[current * 4]);
        if (x > 0) visit(current - 1, costs[(current - 1) * 4]);
        if (y < height - 1) {
          visit(current + width, costs[current * 4 + 1]);
          if (x < width - 1) visit(current + width + 1, costs[current * 4 + 2]);
          if (x > 0) visit(current + width - 1, costs[current * 4 + 3]);
        }
        if (y > 0) {
          visit(current - width, costs[(current - width) * 4 + 1]);
          if (x > 0) visit(current - width - 1, costs[(current - width - 1) * 4 + 2]);
          if (x < width - 1) visit(current - width + 1, costs[(current - width + 1) * 4 + 3]);
        }
        function visit(next, length) {
          if (!length || closed[next] === search) return;
          const nextDistance = distance[current] + length;
          if (seen[next] === search && distance[next] <= nextDistance) return;
          seen[next] = search;
          distance[next] = nextDistance;
          parent[next] = current;
          push(next, nextDistance + estimate(next));
        }
      }
      return [];
    };
  }

  function assignRoadClasses(grid, sites, roads, overrides, componentOf) {
    if (!roads.length) return roads;
    const graph = new Map(sites.map((site) => [site.id, []]));
    const byId = new Map(sites.map((site) => [site.id, site]));
    const hubs = new Map();
    const major = new Set();
    const rank = (site) => ({ capital: 3, city: 2, town: 1, village: 0 })[site.kind] ?? 0;

    roads.forEach(({ a, b, path }, edge) => {
      let length = 0;
      for (let i = 1; i < path.length; i++) {
        length += Math.hypot((path[i].x - path[i - 1].x) * grid.mapWidthKm, (path[i].y - path[i - 1].y) * grid.mapHeightKm);
      }
      graph.get(a).push({ to: b, edge, length });
      graph.get(b).push({ to: a, edge, length });
      if (rank(byId.get(a)) >= 2 && rank(byId.get(b)) >= 2) major.add(edge);
    });
    sites.forEach((site, index) => {
      if (rank(site) < 2 || !graph.get(site.id).length) return;
      const component = componentOf(index);
      if (!hubs.has(component)) hubs.set(component, []);
      hubs.get(component).push(site);
    });

    // Promote existing connections to major corridors without changing routing.
    for (const centers of hubs.values()) {
      centers.sort((a, b) => rank(b) - rank(a) || b.population - a.population || a.id - b.id);
      const first = centers[0].id;
      if (centers.length === 1) {
        const outlet = graph.get(first).reduce((best, link) => {
          const prominence = rank(byId.get(link.to)) - rank(byId.get(best.to));
          return prominence > 0 || (!prominence && link.length < best.length) ? link : best;
        });
        major.add(outlet.edge);
        continue;
      }
      const distance = new Map([[first, 0]]);
      const parents = new Map();
      const open = new Set([first]);
      while (open.size) {
        let current = open.values().next().value;
        for (const candidate of open) {
          if (distance.get(candidate) < distance.get(current)) current = candidate;
        }
        open.delete(current);
        for (const { to, edge, length } of graph.get(current)) {
          const next = distance.get(current) + length;
          if (next >= (distance.get(to) ?? Infinity)) continue;
          distance.set(to, next);
          parents.set(to, { from: current, edge });
          open.add(to);
        }
      }
      for (const hub of centers.slice(1)) {
        for (let step = parents.get(hub.id); step; step = parents.get(step.from)) major.add(step.edge);
      }
    }

    return roads.map((road, index) => {
      const { a, b } = road;
      const aVillage = byId.get(a).kind === "village";
      const bVillage = byId.get(b).kind === "village";
      const ruralBranch = (aVillage && (bVillage || graph.get(a).length <= 2)) ||
        (bVillage && graph.get(b).length <= 2);
      const automatic = major.has(index) ? "major" : ruralBranch ? "trail" : "regular";
      return { ...road, roadClass: overrides.get(pairKey(a, b)) ?? automatic };
    });
  }

  function makeRoads(grid, sites, density, preference, edits) {
    if (sites.length < 2 || (!density && !edits.some((edit) => edit?.enabled === true))) return [];
    const labels = components(grid);
    const pairs = [];
    const overrides = new Map();
    const classOverrides = new Map();
    for (const edit of edits) {
      if (!Number.isSafeInteger(edit?.a) || !Number.isSafeInteger(edit.b)) continue;
      const key = pairKey(edit.a, edit.b);
      if (typeof edit.enabled === "boolean") overrides.set(key, edit.enabled);
      if (roadClasses.has(edit.roadClass)) classOverrides.set(key, edit.roadClass);
    }
    for (let i = 0; i < sites.length; i++) {
      const a = sites[i];
      for (let j = i + 1; j < sites.length; j++) {
        const b = sites[j];
        if (a.cell === b.cell || !labels[a.cell] || labels[a.cell] !== labels[b.cell]) continue;
        const key = pairKey(a.id, b.id);
        const override = overrides.get(key);
        if (override === false || (!density && override !== true)) continue;
        const km = Math.hypot((a.x - b.x) * grid.mapWidthKm, (a.y - b.y) * grid.mapHeightKm);
        pairs.push({ i, j, key, km, forced: override === true });
      }
    }
    if (!pairs.length) return [];
    pairs.sort((a, b) => b.forced - a.forced || a.km - b.km || a.i - b.i || a.j - b.j);
    const trace = routeFinder(grid, preference);
    const roots = sites.map((_, i) => i);
    const degree = new Uint8Array(sites.length);
    const roads = [];
    const attempted = new Set();
    function root(i) {
      while (roots[i] !== i) {
        roots[i] = roots[roots[i]];
        i = roots[i];
      }
      return i;
    }
    function add({ i, j, key }) {
      if (roads.length >= maxRoads || attempted.has(key)) return false;
      attempted.add(key);
      const a = sites[i];
      const b = sites[j];
      const path = trace(a.cell, b.cell);
      if (path.length < 2) return false;
      roads.push({ a: a.id, b: b.id, path });
      roots[root(j)] = root(i);
      degree[i]++;
      degree[j]++;
      return true;
    }
    for (const pair of pairs) if (pair.forced) add(pair);
    if (density) {
      for (const pair of pairs) if (root(pair.i) !== root(pair.j)) add(pair);
      let extras = Math.round(sites.length * density / 100);
      for (const pair of pairs) {
        if (!extras || roads.length >= maxRoads) break;
        if (degree[pair.i] >= 5 || degree[pair.j] >= 5) continue;
        if (add(pair)) extras--;
      }
    }
    return assignRoadClasses(grid, sites, roads, classOverrides, root);
  }

  function elevationAt(grid, x, y) {
    const { width, height, elevation, water } = grid;
    const column = Math.min(width - 2, Math.floor(x));
    const row = Math.min(height - 2, Math.floor(y));
    const tx = x - column;
    const ty = y - row;
    const i = row * width + column;
    const upper = elevation[i] * (1 - tx) + elevation[i + 1] * tx;
    const lower = elevation[i + width] * (1 - tx) + elevation[i + width + 1] * tx;
    return upper * (1 - ty) + lower * ty - water;
  }

  function landSegment(grid, a, b) {
    const x = a.x * (grid.width - 1);
    const y = a.y * (grid.height - 1);
    const dx = b.x * (grid.width - 1) - x;
    const dy = b.y * (grid.height - 1) - y;
    const tickX = dx ? 1 / Math.abs(dx) : Infinity;
    const tickY = dy ? 1 / Math.abs(dy) : Infinity;
    let nextX = dx ? ((dx > 0 ? Math.floor(x) + 1 : Math.ceil(x) - 1) - x) / dx : Infinity;
    let nextY = dy ? ((dy > 0 ? Math.floor(y) + 1 : Math.ceil(y) - 1) - y) / dy : Infinity;
    let start = 0;
    let left = elevationAt(grid, x, y);
    if (!(left > 0)) return false;
    while (start < 1) {
      const end = Math.min(1, nextX, nextY);
      const right = elevationAt(grid, x + dx * end, y + dy * end);
      if (!(right > 0)) return false;
      if (end > start) {
        // Along each grid cell, bilinear elevation reduces to a quadratic.
        const middle = (start + end) / 2;
        const midpoint = elevationAt(grid, x + dx * middle, y + dy * middle);
        const curve = 2 * (left + right - 2 * midpoint);
        const incline = right - left - curve;
        if (curve > 0 && incline < 0 && -incline < 2 * curve &&
            left - incline * incline / (4 * curve) <= 0) return false;
      }
      if (nextX <= end) nextX += tickX;
      if (nextY <= end) nextY += tickY;
      start = end;
      left = right;
    }
    return true;
  }

  function landRing(grid, center, radius, seed, wall) {
    if (!(radius > 0)) return [];
    const points = [];
    const blend = (point, t) => ({ x: center.x + (point.x - center.x) * t, y: center.y + (point.y - center.y) * t });
    for (let i = 0; i < ringPoints; i++) {
      const angle = i * Math.PI * 2 / ringPoints;
      const fraction = wall ? 0.91 + noise(seed, center.id, i) * 0.09 : 0.84 + noise(seed, center.id, i) * 0.16;
      const dx = Math.cos(angle) * radius * fraction / grid.mapWidthKm;
      const dy = Math.sin(angle) * radius * fraction / grid.mapHeightKm;
      const limitX = dx ? ((dx > 0 ? 1 : 0) - center.x) / dx : Infinity;
      const limitY = dy ? ((dy > 0 ? 1 : 0) - center.y) / dy : Infinity;
      const limit = Math.min(1, limitX, limitY);
      let endpoint = { x: clamp(center.x + dx * limit, 0, 1), y: clamp(center.y + dy * limit, 0, 1) };
      if (!landSegment(grid, center, endpoint)) {
        let low = 0;
        let high = 1;
        for (let step = 0; step < 8; step++) {
          const middle = (low + high) / 2;
          if (landSegment(grid, center, blend(endpoint, middle))) low = middle;
          else high = middle;
        }
        endpoint = blend(endpoint, low * 0.96);
      }
      points.push(endpoint);
    }
    for (let pass = 0; pass < 5; pass++) {
      let complete = true;
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length;
        if (landSegment(grid, points[i], points[j])) continue;
        points[i] = blend(points[i], 0.65);
        points[j] = blend(points[j], 0.65);
        complete = false;
      }
      if (complete) return [...points, { ...points[0] }];
    }
    return [];
  }

  function makePlaces(grid, sites, settings, edits, seed) {
    const extent = option(settings.settlementExtent, 0, 200) / 100;
    const wallExtent = option(settings.wallExtent, 100, 200) / 100;
    const castleCount = Math.round(option(settings.castleCount, 0, 8));
    const radii = new Map(edits.filter((edit) => Number.isSafeInteger(edit?.id)).map((edit) => [edit.id, edit]));
    const { radiusLimit } = grid;
    const priority = (site) => (site.kind === "capital" ? 2 : 0) + Math.log1p(Math.max(0, site.population || 0)) * 0.32 +
      Math.min(1, Math.max(0, grid.elevation[site.cell] - grid.water) / 1700) * 0.6 + noise(seed, site.id, 31) * 0.6;
    const castleSites = new Set(sites.map((site) => ({ site, score: priority(site) }))
      .sort((a, b) => b.score - a.score || a.site.id - b.site.id).slice(0, castleCount).map(({ site }) => site.id));
    const areas = [];
    const castles = [];
    for (const site of sites) {
      const edit = radii.get(site.id);
      const people = Math.max(80, site.population || 0);
      const density = { capital: 2800, city: 2400, town: 1300, village: 620 }[site.kind] || 1300;
      const base = Math.sqrt(people / (Math.PI * density));
      const radiusKm = option(edit?.radiusKm, Math.min(radiusLimit, base * extent), radiusLimit);
      if (radiusKm > 0) {
        const ring = landRing(grid, site, radiusKm, seed, false);
        if (ring.length) areas.push({ id: site.id, ring, radiusKm });
      }
      const castle = typeof edit?.castle === "boolean" ? edit.castle : castleSites.has(site.id);
      if (!castle) continue;
      const wallRadius = option(edit?.wallRadiusKm, Math.min(radiusLimit, (0.18 + Math.sqrt(base) * 0.36) * wallExtent), radiusLimit);
      const wall = landRing(grid, site, wallRadius, seed ^ 0x2193acb7, true);
      castles.push({ id: site.id, x: site.x, y: site.y, wall, radiusKm: wall.length ? wallRadius : 0 });
    }
    return { areas, castles };
  }

  function generate(world, settings = {}) {
    const scope = world?.scope ?? settings.scope;
    if (!world || scope === "continent" || world.sourceKind === "vectors" || !world.settlements?.length) return empty();
    const { width, height, elevation, stats } = world;
    const { mapWidthKm, mapHeightKm } = stats || {};
    const radiusLimit = maxRadiusKm(world);
    if (!(width >= 2 && height >= 2 && radiusLimit > 0)) return empty();
    const water = world.waterLevel ?? stats.waterLevel ?? 0;
    const grid = { width, height, elevation, water, mapWidthKm, mapHeightKm, radiusLimit };
    const sites = world.settlements.slice(0, 36).map((site) => ({
      ...site, cell: Math.round(site.y * (height - 1)) * width + Math.round(site.x * (width - 1)),
    })).filter((site) => elevation[site.cell] > water).sort((a, b) => a.id - b.id);
    const edits = settings.infrastructureEdits || {};
    const pairs = Array.isArray(edits.connections) ? edits.connections.slice(0, 128) : [];
    const places = Array.isArray(edits.settlements) ? edits.settlements.slice(0, 96) : [];
    const seed = randomSeed(String(settings.legacySeed || settings.seed || "").slice(0, 96));
    const roads = makeRoads(grid, sites, option(settings.roadDensity, 0, 100), option(settings.roadSlope, 65, 100), pairs);
    return { roads, ...makePlaces(grid, sites, settings, places, seed) };
  }

  atlas.infrastructure = { generate, maxRadiusKm };
})();
