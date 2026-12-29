// Reads the disc's 3D files for the page: characters, places, windows and particles.

/** How long a file may take, in ms. */
export const PATIENCE = 15000;
const KEEP = 200; // pictures, of a few KB each

let list = null;

/** The names of all files there are, so that the page doesn't ask for those the disc doesn't have. */
async function readList() {
  const answer = await fetch('/3d.json', { signal: AbortSignal.timeout(PATIENCE) });
  if (!answer.ok) throw new Error(`the server answered ${answer.status}`);
  return new Set(await answer.json());
}

/** The same list for others. Without it nothing is known to be there. */
export async function filesOnDisc() {
  list ??= readList();
  try {
    return await list;
  } catch {
    list = null;
    return new Set();
  }
}

/**
 * The bytes of a file such as `chr/001/mod/001.rp2`, or null if the disc doesn't have it. For `Assets`. `priority`: 'low'
 * for what is only needed later.
 */
export async function readDisc(path, { priority = 'auto' } = {}) {
  list ??= readList();
  try {
    if (!(await list).has(path)) return null;
  } catch (error) {
    list = null; // the next file tries again
    throw error;
  }
  const answer = await fetch(`/3d/${path}`, { signal: AbortSignal.timeout(PATIENCE), priority });
  if (!answer.ok) throw new Error(`the server answered ${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}

const pictures = new Map(); // by path: a promise of each

/**
 * A picture beside the models as a `Blob`, or null if there is none: its path counts from `d`. Those from elsewhere, such as
 * the English ones, have their own address, which starts with a `/`. It is kept, because every figure of a model asks for the same ones.
 */
export function readPicture(path, { priority = 'auto' } = {}) {
  const known = pictures.get(path);
  if (known) return known;
  const read = async () => {
    const answer = await fetch(path.startsWith('/') ? path : `/3d/${path}`, { priority });
    if (!answer.ok && answer.status !== 404) throw new Error(`the server answered ${answer.status}`);
    return answer.ok ? answer.blob() : null;
  };
  const picture = read();
  pictures.set(path, picture);
  picture.catch(() => pictures.delete(path)); // the next one to ask tries again
  if (pictures.size > KEEP) pictures.delete(pictures.keys().next().value);
  return picture;
}
