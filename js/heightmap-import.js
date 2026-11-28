"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const nativeLimits = atlas.terrain?.nativeLimits ?? Object.freeze({ width: 641, height: 449 });
  const maxFileSize = 32 * 1024 * 1024;
  const maxSideLength = 4096;
  const altitudeLimit = 12000;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  const colorFormats = {
    0: { channels: 1, depths: [1, 2, 4, 8, 16] },
    2: { channels: 3, depths: [8, 16] },
    3: { channels: 1, depths: [1, 2, 4, 8] },
    4: { channels: 2, depths: [8, 16] },
    6: { channels: 4, depths: [8, 16] },
  };
  const crcTable = Uint32Array.from({ length: 256 }, (_, initial) => {
    let crc = initial;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    return crc;
  });
  const textDecoder = new TextDecoder("iso-8859-1");
  const decimalPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  function numericText(text) {
    const value = text?.trim();
    return value && decimalPattern.test(value) ? Number(value) : NaN;
  }

  function withinRange(meters) {
    return Number.isFinite(meters) && Math.abs(meters) <= altitudeLimit;
  }

  function validRange(min, max) {
    return withinRange(min) && withinRange(max) && min < max;
  }

  function parseBounds(value) {
    const fields = value?.split(",");
    if (fields?.length !== 4) return null;
    const [west, south, east, north] = fields.map(numericText);
    if (![west, south, east, north].every(Number.isFinite) ||
        Math.abs(west) > 180 || Math.abs(east) > 180 || Math.abs(south) > 90 || Math.abs(north) > 90 ||
        south >= north || west === east || west - east === 360) return null;
    return { west, south, east, north };
  }

  function crc32(bytes, begin, end) {
    let crc = 0xffffffff;
    for (let i = begin; i < end; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function parseHeader(payload) {
    if (payload.length !== 13) throw new Error("PNG 헤더를 읽을 수 없습니다.");
    const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const sourceWidth = view.getUint32(0);
    const sourceHeight = view.getUint32(4);
    const [depth, color, compression, filter, interlace] = payload.subarray(8);
    if (sourceWidth < 2 || sourceHeight < 2 || sourceWidth > maxSideLength || sourceHeight > maxSideLength) {
      throw new Error("높이맵 PNG의 가로와 세로는 각각 2~4,096픽셀이어야 합니다.");
    }
    if (!colorFormats[color]?.depths.includes(depth) || compression !== 0 || filter !== 0 || interlace > 1) {
      throw new Error("지원하지 않는 PNG 형식입니다.");
    }
    if (interlace === 1) throw new Error("인터레이스가 해제된 PNG로 저장해 주세요.");
    const { channels } = colorFormats[color];
    const bitsPerPixel = channels * depth;
    return {
      sourceWidth, sourceHeight, depth, color, channels,
      strides: Math.ceil(sourceWidth * bitsPerPixel / 8),
      bytesPerPixel: Math.ceil(bitsPerPixel / 8),
    };
  }

  function parseImage(buffer) {
    const bytes = new Uint8Array(buffer);
    if (!signature.every((byte, i) => bytes[i] === byte)) throw new Error("PNG 높이맵 파일을 선택하세요.");
    const view = new DataView(buffer);
    const idat = [];
    const tags = new Map();
    let header;
    let palette;
    let transparency;
    let ended = false;
    let idatEnded = false;
    let offset = signature.length;
    let chunkCount = 0;
    while (offset < bytes.length) {
      if (offset + 12 > bytes.length || ++chunkCount > 4096) throw new Error("PNG 청크 구조를 읽을 수 없습니다.");
      const length = view.getUint32(offset);
      const begin = offset + 8;
      const end = begin + length;
      if (end + 4 > bytes.length || crc32(bytes, offset + 4, end) !== view.getUint32(end)) {
        throw new Error("PNG 파일이 잘렸거나 손상되었습니다.");
      }
      const type = String.fromCharCode(...bytes.subarray(offset + 4, begin));
      if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type)) throw new Error("PNG 청크 이름이 올바르지 않습니다.");
      const payload = bytes.subarray(begin, end);
      if (!header && type !== "IHDR") throw new Error("PNG 헤더가 없습니다.");
      if (idat.length && type !== "IDAT") idatEnded = true;
      offset = end + 4;
      if (type === "IHDR") {
        if (header) throw new Error("PNG 헤더가 중복되어 있습니다.");
        header = parseHeader(payload);
      } else if (type === "PLTE") {
        if (idat.length || palette || length < 3 || length > 768 || length % 3 !== 0) {
          throw new Error("PNG 색상표가 올바르지 않습니다.");
        }
        palette = payload;
      } else if (type === "tRNS") {
        if (idat.length || transparency) throw new Error("PNG 투명도 청크가 올바르지 않습니다.");
        transparency = payload;
      } else if (type === "IDAT") {
        if (idatEnded) throw new Error("PNG 이미지 청크 구조가 올바르지 않습니다.");
        idat.push(payload);
      } else if (type === "tEXt" && length <= 1024) {
        const separator = payload.indexOf(0);
        if (separator > 0 && separator <= 79) {
          const name = textDecoder.decode(payload.subarray(0, separator));
          if (["ElevationMin", "ElevationMax", "MapBounds", "Description"].includes(name)) {
            tags.set(name, textDecoder.decode(payload.subarray(separator + 1)));
          }
        }
      } else if (type === "IEND") {
        if (length !== 0 || offset !== bytes.length || !idat.length) throw new Error("PNG 이미지가 완전하지 않습니다.");
        ended = true;
        break;
      } else if (/^[A-Z]/.test(type)) {
        throw new Error("지원하지 않는 필수 PNG 청크가 있습니다.");
      }
    }
    if (!ended) throw new Error("PNG 이미지가 완전하지 않습니다.");
    if (header.color === 3 && (!palette || palette.length / 3 > 2 ** header.depth)) {
      throw new Error("PNG 색상표가 없거나 허용 범위를 초과합니다.");
    }
    if (transparency && !(
      (header.color === 0 && transparency.length === 2) ||
      (header.color === 2 && transparency.length === 6) ||
      (header.color === 3 && transparency.length > 0 && transparency.length <= palette.length / 3)
    )) throw new Error("PNG 투명도 정보가 올바르지 않습니다.");
    return { ...header, idat, palette, transparency, tags };
  }

  function metersDecoder(image, options) {
    const requested = options?.encoding ?? "auto";
    if (!["auto", "linear", "terrain-rgb", "terrarium"].includes(requested)) throw new Error("높이 인코딩을 확인하세요.");
    const encoding = requested === "auto" ? "linear" : requested;
    const { depth, color, channels, palette, transparency, tags } = image;
    if (encoding !== "linear" && !(color === 3 || ((color === 2 || color === 6) && depth === 8))) {
      throw new Error("Terrain-RGB와 Terrarium에는 8비트 RGB 색상이 필요합니다.");
    }

    let min = options?.minElevation ?? 0;
    let max = options?.maxElevation ?? 3000;
    if (requested === "auto") {
      const tagged = [numericText(tags.get("ElevationMin")), numericText(tags.get("ElevationMax"))];
      if (validRange(...tagged)) {
        [min, max] = tagged;
      } else {
        const description = tags.get("Description");
        const legacy = description?.match(/Linear elevation in meters,\s*0=([+-]?[\d.]+)\s*m,\s*65535=([+-]?[\d.]+)\s*m/i);
        if (legacy && validRange(numericText(legacy[1]), numericText(legacy[2]))) {
          min = numericText(legacy[1]);
          max = numericText(legacy[2]);
        }
      }
    }
    if (encoding === "linear" && !validRange(min, max)) {
      throw new Error("고도 범위는 -12,000~12,000m이며 최저 고도가 최고 고도보다 낮아야 합니다.");
    }
    const denominator = 2 ** depth - 1;
    const step = depth === 16 ? 2 : 1;
    const channel = step === 2
      ? (bytes, i) => bytes[i] * 256 + bytes[i + 1]
      : (bytes, i) => bytes[i];
    const transparencySample = (i) => transparency ? transparency[i * 2] * 256 + transparency[i * 2 + 1] : -1;
    const packedSample = (row, x) => depth >= 8 ? channel(row, x * channels * step)
      : (row[Math.floor(x * depth / 8)] >>> (8 - depth - (x * depth % 8))) & denominator;
    const decodeColor = (red, green, blue, range) => {
      if (encoding === "terrain-rgb") return (red * 65536 + green * 256 + blue) / 10 - 10000;
      if (encoding === "terrarium") return red * 256 + green + blue / 256 - 32768;
      if (red !== green || red !== blue) {
        throw new Error("컬러 PNG입니다. Terrain-RGB 또는 Terrarium 형식을 선택하세요.");
      }
      return min + red / range * (max - min);
    };

    function value(row, x) {
      if (color === 0 || color === 4) {
        const gray = packedSample(row, x);
        if (color === 0 ? gray === transparencySample(0) : channel(row, x * 2 * step + step) === 0) return NaN;
        return min + gray / denominator * (max - min);
      }
      if (color === 3) {
        const index = packedSample(row, x);
        const i = index * 3;
        if (i + 2 >= palette.length) throw new Error("PNG 색상표 인덱스가 올바르지 않습니다.");
        if (transparency?.[index] === 0) return NaN;
        return decodeColor(palette[i], palette[i + 1], palette[i + 2], 255);
      }
      const i = x * channels * step;
      const red = channel(row, i);
      const green = channel(row, i + step);
      const blue = channel(row, i + step * 2);
      if (color === 6 ? channel(row, i + step * 3) === 0 : (
        red === transparencySample(0) && green === transparencySample(1) && blue === transparencySample(2)
      )) return NaN;
      return decodeColor(red, green, blue, denominator);
    }
    return { encoding, value, calibration: encoding === "linear" ? { min, max } : null };
  }

  function paeth(left, top, corner) {
    const estimate = left + top - corner;
    const a = Math.abs(estimate - left);
    const b = Math.abs(estimate - top);
    const c = Math.abs(estimate - corner);
    if (a <= b && a <= c) return left;
    return b <= c ? top : corner;
  }

  function restoreRow(row, previous, bytesPerPixel) {
    const filter = row[0];
    if (filter === 0) return;
    if (filter > 4) throw new Error("PNG 행 필터가 올바르지 않습니다.");
    for (let i = 1; i < row.length; i++) {
      const left = i > bytesPerPixel ? row[i - bytesPerPixel] : 0;
      const top = previous[i];
      const corner = i > bytesPerPixel ? previous[i - bytesPerPixel] : 0;
      if (filter === 1) row[i] += left;
      else if (filter === 2) row[i] += top;
      else if (filter === 3) row[i] += (left + top) >>> 1;
      else row[i] += paeth(left, top, corner);
    }
  }

  async function unpackRows(image, onRow) {
    if (typeof DecompressionStream !== "function") throw new Error("이 브라우저에서는 높이맵 PNG 압축을 풀 수 없습니다.");
    const rowLength = image.strides + 1;
    const expected = rowLength * image.sourceHeight;
    const reader = new Blob(image.idat).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    let row = new Uint8Array(rowLength);
    let previous = new Uint8Array(rowLength);
    let rowOffset = 0;
    let number = 0;
    let total = 0;
    let done = false;
    try {
      while (!done) {
        let result;
        try {
          result = await reader.read();
        } catch {
          throw new Error("PNG 이미지의 압축 데이터가 손상되었습니다.");
        }
        done = result.done;
        if (done) break;
        const data = result.value;
        total += data.length;
        if (total > expected) throw new Error("PNG 압축 해제 크기가 헤더와 일치하지 않습니다.");
        let offset = 0;
        while (offset < data.length) {
          const copied = Math.min(data.length - offset, rowLength - rowOffset);
          row.set(data.subarray(offset, offset + copied), rowOffset);
          offset += copied;
          rowOffset += copied;
          if (rowOffset === rowLength) {
            restoreRow(row, previous, image.bytesPerPixel);
            onRow(row.subarray(1), number++);
            [row, previous] = [previous, row];
            rowOffset = 0;
          }
        }
      }
      if (total !== expected) throw new Error("PNG 압축 해제 크기가 헤더와 일치하지 않습니다.");
    } finally {
      if (!done) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  function getTaps(sourceSize, destSize) {
    return Array.from({ length: destSize }, (_, dest) => {
      const sample = dest * (sourceSize - 1) / (destSize - 1);
      const a = Math.floor(sample);
      return { a, b: Math.min(sourceSize - 1, a + 1), weight: sample - a };
    });
  }

  function fillMissing(elevation, width) {
    const queue = new Int32Array(elevation.length);
    let tail = 0;
    for (let i = 0; i < elevation.length; i++) if (Number.isFinite(elevation[i])) queue[tail++] = i;
    if (!tail) throw new Error("높이맵에 사용할 수 있는 고도 값이 없습니다.");
    const missingSamples = elevation.length - tail;
    const add = (from, to) => {
      if (Number.isFinite(elevation[to])) return;
      elevation[to] = elevation[from];
      queue[tail++] = to;
    };
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      const col = i % width;
      if (col > 0) add(i, i - 1);
      if (col + 1 < width) add(i, i + 1);
      if (i >= width) add(i, i - width);
      if (i + width < elevation.length) add(i, i + width);
    }
    return missingSamples;
  }

  async function resample(image, value, width, height) {
    const xTaps = getTaps(image.sourceWidth, width);
    const yTaps = getTaps(image.sourceHeight, height);
    const rows = new Map(yTaps.flatMap(({ a, b }) => [[a, null], [b, null]]));
    await unpackRows(image, (row, index) => {
      if (!rows.has(index)) return;
      const meters = new Float64Array(width);
      const coverage = new Float32Array(width);
      xTaps.forEach(({ a, b, weight }, col) => {
        const left = value(row, a);
        const right = weight ? value(row, b) : NaN;
        const wa = withinRange(left) ? 1 - weight : 0;
        const wb = withinRange(right) ? weight : 0;
        meters[col] = (wa ? left * wa : 0) + (wb ? right * wb : 0);
        coverage[col] = wa + wb;
      });
      rows.set(index, { meters, coverage });
    });
    const elevation = new Float32Array(width * height);
    yTaps.forEach(({ a, b, weight }, index) => {
      const top = rows.get(a);
      const bottom = rows.get(b);
      for (let col = 0; col < width; col++) {
        const coverage = top.coverage[col] * (1 - weight) + bottom.coverage[col] * weight;
        elevation[index * width + col] = coverage ? (
          top.meters[col] * (1 - weight) + bottom.meters[col] * weight
        ) / coverage : NaN;
      }
    });
    const missingSamples = fillMissing(elevation, width);
    let minElevation = Infinity;
    let maxElevation = -Infinity;
    for (const meters of elevation) {
      minElevation = Math.min(minElevation, meters);
      maxElevation = Math.max(maxElevation, meters);
    }
    return { elevation, minElevation, maxElevation, missingSamples };
  }

  async function read(file, options) {
    if (!file || file.size > maxFileSize) throw new Error("높이맵 PNG 파일은 32MB 이하여야 합니다.");
    const buffer = await file.arrayBuffer();
    if (buffer.byteLength > maxFileSize) throw new Error("높이맵 PNG 파일은 32MB 이하여야 합니다.");
    const image = parseImage(buffer);
    const decoder = metersDecoder(image, options);
    const scale = Math.min(1, (nativeLimits.width - 1) / (image.sourceWidth - 1), (nativeLimits.height - 1) / (image.sourceHeight - 1));
    const width = Math.max(2, Math.round((image.sourceWidth - 1) * scale) + 1);
    const height = Math.max(2, Math.round((image.sourceHeight - 1) * scale) + 1);
    const data = await resample(image, decoder.value, width, height);
    const fileName = typeof file.name === "string" ? file.name.replace(/\.png$/i, "") : "";
    const title = atlas.files?.safeText(fileName) || fileName.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64) || "높이맵";
    return {
      width, height, ...data, title,
      sourceWidth: image.sourceWidth, sourceHeight: image.sourceHeight, encoding: decoder.encoding,
      calibration: decoder.calibration, bounds: parseBounds(image.tags.get("MapBounds")),
    };
  }

  atlas.heightmapImport = { read };
})();
