// Numbers as the game writes them: in the names of its files, and in its texts.

/** 07 */
export const twoDigits = (n) => String(n).padStart(2, '0');

/** 007 */
export const threeDigits = (n) => String(n).padStart(3, '0');

/** ０７：３０ Digits, and the signs between them, as wide as the Japanese letters around them. */
export const widen = (text) => String(text).replace(/[/-:]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0xfee0));
