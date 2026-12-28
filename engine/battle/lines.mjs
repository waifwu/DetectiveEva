// The program's own strings (0x352e90): what fighters say, the names of their voices, chapters and tunes.
// They are read from the user's program file, an ELF with one segment.

const TABLE = 0x450df0;
const COUNT = 164;
const PROGRAM_START = 0x100000 - 0x80; // a file offset is its address less this
const MOST_BYTES = 1024;

/** All strings by number. One that lies outside of the file is empty. */
export function readLines(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const japanese = new TextDecoder('shift_jis');
  return Array.from({ length: COUNT }, (_, i) => {
    const at = TABLE - PROGRAM_START + i * 4;
    const start = at + 4 <= bytes.length ? view.getUint32(at, true) - PROGRAM_START : -1;
    if (start < 0 || start >= bytes.length) return '';
    const end = bytes.subarray(start, start + MOST_BYTES).indexOf(0);
    return end < 0 ? '' : japanese.decode(bytes.subarray(start, start + end));
  });
}
