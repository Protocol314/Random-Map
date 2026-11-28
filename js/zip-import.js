"use strict";

(() => {
  const atlas = globalThis.RandomMap ??= {};
  const mib = 1024 * 1024;
  const maxArchiveSize = 45 * mib;
  const fileTypes = Object.freeze({
    png: { result: "heightmapFile", type: "image/png", limit: 32 * mib },
    geojson: { result: "geojsonFile", type: "application/geo+json", limit: 12 * mib },
  });
  const signatures = Object.freeze({
    local: 0x04034b50, central: 0x02014b50, end: 0x06054b50, descriptor: 0x08074b50,
  });
  const messages = Object.freeze({
    TOO_LARGE: "ZIP 파일은 45 MiB 이하여야 합니다.",
    INVALID: "ZIP 파일을 읽을 수 없습니다.",
    CONTENTS: "ZIP에는 최상위의 PNG 한 개와 GeoJSON 한 개가 있어야 합니다.",
    UNSUPPORTED: "암호화, 분할, ZIP64 형식의 ZIP은 지원하지 않습니다.",
    METHOD: "이 ZIP의 압축 방식을 지원하지 않습니다.",
    BROWSER: "이 브라우저에서는 압축된 ZIP을 풀 수 없습니다.",
    MEMBER_LIMIT: "ZIP 안의 PNG는 32 MiB, GeoJSON은 12 MiB 이하여야 합니다.",
    FILENAME: "ZIP에 사용할 수 없는 파일명이 있습니다.",
    CHECKSUM: "ZIP 파일이 손상되었거나 무결성 검사를 통과하지 못했습니다.",
  });
  const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const cp437 =
    "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒ" +
    "áíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐" +
    "└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀" +
    "αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0";
  const crcTable = Uint32Array.from({ length: 256 }, (_, number) => {
    let crc = number;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    return crc;
  });

  class ZipError extends Error {
    constructor(reason) {
      super(messages[reason]);
      this.code = "ZIP_" + reason;
    }
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function offsetOfEnd(view) {
    const endLength = 22;
    const last = view.byteLength - endLength;
    const first = Math.max(0, last - 0xffff);
    for (let offset = last; offset >= first; offset--) {
      if (view.getUint32(offset, true) === signatures.end &&
          offset + endLength + view.getUint16(offset + 20, true) === view.byteLength) return offset;
    }
    throw new ZipError("INVALID");
  }

  function findDirectory(view) {
    const end = offsetOfEnd(view);
    const disk = view.getUint16(end + 4, true);
    const directoryDisk = view.getUint16(end + 6, true);
    const diskCount = view.getUint16(end + 8, true);
    const count = view.getUint16(end + 10, true);
    const size = view.getUint32(end + 12, true);
    const offset = view.getUint32(end + 16, true);
    if (disk || directoryDisk || diskCount !== count || count === 0xffff ||
        size === 0xffffffff || offset === 0xffffffff) throw new ZipError("UNSUPPORTED");
    if (count !== 2) throw new ZipError("CONTENTS");
    if (!offset || offset + size !== end) {
      if (end >= 20 && view.getUint32(end - 20, true) === 0x07064b50) throw new ZipError("UNSUPPORTED");
      throw new ZipError("INVALID");
    }
    return { offset, end, count };
  }

  function validateExtras(view, begin, end) {
    for (let offset = begin; offset < end;) {
      if (offset + 4 > end) throw new ZipError("INVALID");
      const id = view.getUint16(offset, true);
      const size = view.getUint16(offset + 2, true);
      if (id === 0x0001 || id === 0x9901) throw new ZipError("UNSUPPORTED");
      offset += 4 + size;
      if (offset > end) throw new ZipError("INVALID");
    }
  }

  function fileName(bytes, flags) {
    if (!bytes.length || bytes.length > 255) throw new ZipError("FILENAME");
    let name;
    if (flags & 0x0800) {
      try {
        name = utf8.decode(bytes);
      } catch {
        throw new ZipError("FILENAME");
      }
    } else {
      name = Array.from(bytes, (byte) => byte < 128 ? String.fromCharCode(byte) : cp437[byte - 128]).join("");
    }
    if (/[\x00-\x1f\x7f-\x9f\\/:*?"<>|\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(name) ||
        /^[. ]|[. ]$/u.test(name) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/iu.test(name)) {
      throw new ZipError("FILENAME");
    }
    return name;
  }

  function fileMetadata(view, bytes, offset, directory) {
    const headerSize = 46;
    const begin = offset + headerSize;
    if (begin > directory.end || view.getUint32(offset, true) !== signatures.central) throw new ZipError("INVALID");
    const system = view.getUint8(offset + 5);
    const version = view.getUint16(offset + 6, true);
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const size = view.getUint32(offset + 24, true);
    const nameSize = view.getUint16(offset + 28, true);
    const extraSize = view.getUint16(offset + 30, true);
    const commentSize = view.getUint16(offset + 32, true);
    const disk = view.getUint16(offset + 34, true);
    const attributes = view.getUint32(offset + 38, true);
    const local = view.getUint32(offset + 42, true);
    const extra = begin + nameSize;
    const next = extra + extraSize + commentSize;
    if (next > directory.end) throw new ZipError("INVALID");
    if (disk || flags & 0x2041 || [compressedSize, size, local].includes(0xffffffff)) {
      throw new ZipError("UNSUPPORTED");
    }
    if (method !== 0 && method !== 8) throw new ZipError("METHOD");
    const allowedFlags = 0x0808 | (method === 8 ? 0x0006 : 0);
    if (flags & ~allowedFlags) throw new ZipError("METHOD");
    const mode = (system === 3 || system === 19) ? (attributes >>> 16) & 0xf000 : 0;
    if (attributes & 0x0010 || (mode !== 0 && mode !== 0x8000)) throw new ZipError("FILENAME");
    const nameBytes = bytes.subarray(begin, extra);
    const name = fileName(nameBytes, flags);
    const extension = name.split(".").pop().toLowerCase();
    if (!name.includes(".") || !Object.hasOwn(fileTypes, extension)) throw new ZipError("CONTENTS");
    const kind = fileTypes[extension];
    if (size > kind.limit) throw new ZipError("MEMBER_LIMIT");
    if (!size || !compressedSize || local >= directory.offset || (method === 0 && size !== compressedSize)) {
      throw new ZipError("INVALID");
    }
    validateExtras(view, extra, extra + extraSize);
    return { name, nameBytes, kind, version, flags, method, crc, compressedSize, size, local, next };
  }

  function validateLocal(view, bytes, entry, limit) {
    const offset = entry.local;
    const begin = offset + 30;
    if (begin > limit || view.getUint32(offset, true) !== signatures.local ||
        view.getUint16(offset + 4, true) !== entry.version ||
        view.getUint16(offset + 6, true) !== entry.flags ||
        view.getUint16(offset + 8, true) !== entry.method) throw new ZipError("INVALID");
    const nameSize = view.getUint16(offset + 26, true);
    const extraSize = view.getUint16(offset + 28, true);
    const extra = begin + nameSize;
    const data = extra + extraSize;
    const end = data + entry.compressedSize;
    if (end > limit || nameSize !== entry.nameBytes.length ||
        !entry.nameBytes.every((byte, index) => bytes[begin + index] === byte)) throw new ZipError("INVALID");
    validateExtras(view, extra, data);
    const localCrc = view.getUint32(offset + 14, true);
    const localCompressedSize = view.getUint32(offset + 18, true);
    const localSize = view.getUint32(offset + 22, true);
    if (entry.flags & 0x0008) {
      if ((localCrc && localCrc !== entry.crc) || (localCompressedSize && localCompressedSize !== entry.compressedSize) ||
          (localSize && localSize !== entry.size)) throw new ZipError("INVALID");
      // Use descriptor length to distinguish a signature from a matching CRC.
      const length = limit - end;
      const signed = length === 16 && view.getUint32(end, true) === signatures.descriptor;
      if (length !== 12 && !signed) throw new ZipError("INVALID");
      const fields = signed ? end + 4 : end;
      if (view.getUint32(fields, true) !== entry.crc || view.getUint32(fields + 4, true) !== entry.compressedSize ||
          view.getUint32(fields + 8, true) !== entry.size) throw new ZipError("INVALID");
    } else if (end !== limit || localCrc !== entry.crc ||
               localCompressedSize !== entry.compressedSize || localSize !== entry.size) {
      throw new ZipError("INVALID");
    }
    return bytes.subarray(data, end);
  }

  async function inflate(bytes, size) {
    let decompressor;
    try {
      decompressor = new DecompressionStream("deflate-raw");
    } catch {
      throw new ZipError("BROWSER");
    }
    let compressedOffset = 0;
    // Limit compressed input per step to bound expansion.
    const compressed = new ReadableStream({
      pull(controller) {
        const end = Math.min(compressedOffset + 8192, bytes.length);
        controller.enqueue(bytes.subarray(compressedOffset, end));
        compressedOffset = end;
        if (end === bytes.length) controller.close();
      },
    });
    const reader = compressed.pipeThrough(decompressor).getReader();
    const unpacked = new Uint8Array(size);
    let offset = 0;
    let done = false;
    try {
      while (!done) {
        const result = await reader.read();
        done = result.done;
        if (done) break;
        if (offset + result.value.length > size) throw new ZipError("CHECKSUM");
        unpacked.set(result.value, offset);
        offset += result.value.length;
      }
      if (offset !== size) throw new ZipError("CHECKSUM");
      return unpacked;
    } catch {
      throw new ZipError("CHECKSUM");
    } finally {
      if (!done) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  async function read(file) {
    try {
      if (!file || typeof file.arrayBuffer !== "function") throw new ZipError("INVALID");
      if (file.size > maxArchiveSize) throw new ZipError("TOO_LARGE");
      const buffer = await file.arrayBuffer();
      if (buffer.byteLength > maxArchiveSize) throw new ZipError("TOO_LARGE");
      const view = new DataView(buffer);
      const bytes = new Uint8Array(buffer);
      const directory = findDirectory(view);
      const entries = [];
      let pointer = directory.offset;
      for (let i = 0; i < directory.count; i++) {
        const entry = fileMetadata(view, bytes, pointer, directory);
        entries.push(entry);
        pointer = entry.next;
      }
      if (pointer !== directory.end) throw new ZipError("INVALID");
      if (entries[0].kind === entries[1].kind) throw new ZipError("CONTENTS");
      entries.sort((a, b) => a.local - b.local);
      if (entries[0].local !== 0) throw new ZipError("INVALID");
      const packed = entries.map((entry, index) =>
        validateLocal(view, bytes, entry, entries[index + 1]?.local ?? directory.offset));
      const result = {};
      for (const [index, entry] of entries.entries()) {
        const data = entry.method === 8 ? await inflate(packed[index], entry.size) : packed[index];
        if (crc32(data) !== entry.crc) throw new ZipError("CHECKSUM");
        result[entry.kind.result] = new File([data], entry.name, { type: entry.kind.type });
      }
      return result;
    } catch (error) {
      if (error instanceof ZipError) throw error;
      throw new ZipError("INVALID");
    }
  }

  atlas.zipImport = { read };
})();
