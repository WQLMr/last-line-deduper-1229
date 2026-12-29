import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Keep the last copy of every distinct line, in the order of those
// last occurrences. The input directory holds exactly one file,
// named <id>.in; the answer goes to /output/<id>.out.
//
// Walk the raw bytes from the end of the file backwards, so the
// first time a line is met is its last occurrence. Lines already
// met live in an open-addressing hash table that stores only the
// offset of each distinct line (plus one, so zero means empty).
// A hash hit is always verified byte for byte, so hash collisions
// between different lines can never merge them. Kept lines are
// remembered as byte ranges and copied out in reverse order of
// discovery, which is their original order.
const fileName = readdirSync("/input")[0];
const data = readFileSync("/input/" + fileName);
const size = data.length;

// Sized from the file: distinct lines are at most half the bytes
// (a line is at least one byte plus its line feed), and the table
// doubles if it ever fills past half, so probing stays short.
let capacity = 1024;
while (capacity < size / 3) {
  capacity *= 2;
}
let table = new Int32Array(capacity);
let mask = capacity - 1;
let distinct = 0;

// Ranges of kept lines, as (start, end) pairs, end past the line
// feed, in reverse order of appearance.
let kept = new Int32Array(1 << 16);
let keptCount = 0;
let keptBytes = 0;

// The same hash the main loop computes inline, for rehashing the
// table when it grows: FNV-1a over the line's bytes from last to
// first, then a final mix so the low bits used for the slot are
// well spread even for short lines with a common prefix.
function hashLine(start, end) {
  let hash = 0x811c9dc5 | 0;
  for (let index = end - 1; index >= start; index--) {
    hash = Math.imul(hash ^ data[index], 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x45d9f3b);
  hash ^= hash >>> 16;
  return hash;
}

function growTable() {
  const oldTable = table;
  capacity *= 2;
  mask = capacity - 1;
  table = new Int32Array(capacity);
  for (let index = 0; index < oldTable.length; index++) {
    const stored = oldTable[index];
    if (stored !== 0) {
      const start = stored - 1;
      let end = start;
      while (data[end] !== 10) {
        end++;
      }
      let slot = hashLine(start, end) & mask;
      while (table[slot] !== 0) {
        slot = (slot + 1) & mask;
      }
      table[slot] = stored;
    }
  }
}

// `end` is the index of the current line's line feed, so the line
// itself is data[start..end) once `start` is found.
let end = size - 1;
while (end >= 0) {
  let hash = 0x811c9dc5 | 0;
  let index = end - 1;
  for (; index >= 0; index--) {
    const byte = data[index];
    if (byte === 10) {
      break;
    }
    hash = Math.imul(hash ^ byte, 16777619);
  }
  const start = index + 1;
  const length = end - start;
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x45d9f3b);
  hash ^= hash >>> 16;

  let slot = hash & mask;
  let isNew = true;
  while (true) {
    const stored = table[slot];
    if (stored === 0) {
      table[slot] = start + 1;
      distinct++;
      if (distinct * 2 > capacity) {
        growTable();
      }
      break;
    }
    const otherStart = stored - 1;
    // Same length (the byte after the other line's would-be end is
    // its line feed) and same first byte, then every byte equal:
    // the lines are the same line, and this copy is not the last.
    if (data[otherStart] === data[start] && data[otherStart + length] === 10) {
      let equal = true;
      for (let offset = 1; offset < length; offset++) {
        if (data[otherStart + offset] !== data[start + offset]) {
          equal = false;
          break;
        }
      }
      if (equal) {
        isNew = false;
        break;
      }
    }
    slot = (slot + 1) & mask;
  }

  if (isNew) {
    if (keptCount * 2 >= kept.length) {
      const bigger = new Int32Array(kept.length * 2);
      bigger.set(kept);
      kept = bigger;
    }
    kept[keptCount * 2] = start;
    kept[keptCount * 2 + 1] = end + 1;
    keptCount++;
    keptBytes += length + 1;
  }
  end = index;
}

const answer = Buffer.allocUnsafe(keptBytes);
let position = 0;
for (let line = keptCount - 1; line >= 0; line--) {
  const start = kept[line * 2];
  const stop = kept[line * 2 + 1];
  if (stop - start < 32) {
    for (let index = start; index < stop; index++) {
      answer[position++] = data[index];
    }
  } else {
    data.copy(answer, position, start, stop);
    position += stop - start;
  }
}
writeFileSync("/output/" + fileName.replace(/\.in$/, ".out"), answer);
