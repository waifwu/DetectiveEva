// The players of the music. A tune streams if the server gives parts of a file: then it starts at once. Not every one does.
// Cloudflare Pages gives only whole files at its own address (*.pages.dev), and Safari needs parts to play. There the page loads
// the whole tune before it plays.

const stops = new WeakMap(); // by player: ends what it still loads

let parts = null; // a promise: whether the server gives parts of a file
let isStreaming = false; // it does

async function askForPart(url) {
  const stop = new AbortController();
  const { ok, status } = await fetch(url, { headers: { range: 'bytes=0-1' }, cache: 'no-store', signal: stop.signal });
  stop.abort(); // the rest, if it is the whole file after all
  if (!ok) throw new Error(`the server answered ${status}`);
  return status === 206;
}

async function givesParts(url) {
  parts ??= askForPart(url);
  try {
    isStreaming = await parts;
    return isStreaming;
  } catch (error) {
    parts = null; // the next tune asks again
    throw error;
  }
}

/** What a player can take for the tune at `url`: the same, or an address inside the page once all of it is there. */
async function sourceFor(url, signal) {
  try {
    if (await givesParts(url)) return url;
    const answer = await fetch(url, { signal });
    return answer.ok ? URL.createObjectURL(await answer.blob()) : url;
  } catch {
    return url; // the player finds out what is wrong, and says so
  }
}

/**
 * A player that loads the tune at `url`. It may have no `src` yet, and then has a `source` event as soon as it does. Nobody
 * may tell it to play before that: browsers forget it when the `src` comes.
 */
export function playerFor(url) {
  const player = new Audio();
  player.preload = 'auto';
  const stop = new AbortController();
  stops.set(player, stop);
  if (isStreaming) {
    player.src = url;
    return player;
  }
  sourceFor(url, stop.signal).then((source) => {
    const forget = () => { if (source !== url) URL.revokeObjectURL(source); };
    if (stop.signal.aborted) {
      forget();
      return;
    }
    stop.signal.addEventListener('abort', forget);
    player.src = source;
    player.dispatchEvent(new Event('source'));
  });
  return player;
}

/** Ends a player for good. */
export function dropPlayer(player) {
  stops.get(player).abort();
  player.pause();
  player.removeAttribute('src');
  player.load(); // or it goes on loading
}
