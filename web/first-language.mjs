// Which language a page opens in. It is asked before anything else is loaded, so preloads.mjs also writes this function into the
// head of both pages, as it stands here: it may use nothing from outside.

/**
 * 'en', 'es' or 'ja': the one that the address names (`?es`), or the player's last choice, or the first of the browser's
 * languages that the game has, or English. `kept`: what the browser has stored of the choice, as text, or null.
 * `preferred`: the languages of the browser, the best one first.
 */
export function pickLanguage(search, kept, preferred) {
  const all = ['en', 'es', 'ja'];
  const address = new URLSearchParams(search);
  const named = all.find((one) => address.has(one));
  if (named) return named;
  try {
    const { isSpanish, isJapanese } = JSON.parse(kept) ?? {};
    if (Number.isFinite(isSpanish) || Number.isFinite(isJapanese)) return isSpanish ? 'es' : isJapanese ? 'ja' : 'en';
  } catch {
    // not ours
  }
  return (preferred ?? []).map((one) => String(one).toLowerCase().split('-')[0]).find((one) => all.includes(one)) ?? 'en';
}
