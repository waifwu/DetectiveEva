// The page's pictures when the server or the way to it fails for a moment.
import assert from 'node:assert/strict';
import test from 'node:test';

import { useTexts } from '../engine/translation.mjs';
import { readPicture } from '../web/disc.mjs';
import { Pictures } from '../web/pictures.mjs';

test('a picture beside the models is asked for again after an error of the server, but not if there is none', async (t) => {
  const asked = [];
  let status = 503;
  t.mock.method(globalThis, 'fetch', async (url) => {
    asked.push(url);
    return { ok: status === 200, status, blob: async () => 'the picture' };
  });
  await assert.rejects(readPicture('chr/001/tex/a.png'), /503/);
  status = 200;
  assert.equal(await readPicture('chr/001/tex/a.png'), 'the picture');
  status = 404;
  for (let i = 0; i < 2; i += 1) assert.equal(await readPicture('chr/001/tex/b.png'), null);
  assert.equal(asked.length, 3);
});

/** Stands in for the browser's `Image`: those whose address is in `broken` don't load. */
function useImages(t, broken) {
  globalThis.Image = class {
    naturalWidth = 640;
    naturalHeight = 480;
    async decode() { if (broken.has(this.src)) throw new Error('not loaded'); }
  };
  t.after(() => {
    delete globalThis.Image;
    useTexts(null);
  });
}

test('a picture that does not come in the other language stays as it is, and is asked for again', async (t) => {
  const path = 'cg/997'; // the title
  const address = `/en/tex/${path}.png`;
  const broken = new Set([address]);
  useImages(t, broken);
  const pictures = new Pictures();
  const shown = pictures.get(path);
  await shown.loaded;
  const { image } = shown;

  useTexts({ language: 'en', pictures: { en: [`tex/${path}`] } });
  pictures.changeLanguage();
  await shown.loaded;
  assert.deepEqual([shown.image === image, shown.ready, shown.missing], [true, true, false]);

  broken.clear();
  await pictures.load(path);
  assert.equal(pictures.get(path).image.src, address);
});
