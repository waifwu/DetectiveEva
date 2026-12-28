// How far each letter of Times New Roman reaches, in thousandths of its size. The fonts that take its place on other
// systems have the same measures. So a line breaks at the same word everywhere, also where nothing is drawn.

const LETTERS = {
  180: `'`,
  200: '|',
  250: ' ,.',
  278: '/:;\\ijlt',
  300: '²',
  333: '!()-I[]`fr‘’·',
  350: '•',
  389: 'Js',
  400: '°',
  408: '"',
  444: '?acez“”éèä',
  469: '^',
  480: '{}',
  500: '#$*0123456789_bdghknopquvxy–üöōū',
  541: '~',
  556: 'FPS',
  564: '+<=>×',
  611: 'ELTZÉ',
  667: 'BCR',
  722: 'ADGHKNOQUVXYwŌ',
  750: '½',
  778: '&m',
  833: '%',
  889: 'M',
  921: '@',
  944: 'W',
  1000: '—…',
};

/** The same for the bold ones, in which the labels of the menus are. */
const BOLD = {
  250: ' ,.',
  278: '/il',
  333: '·!()-:;ftj’',
  389: 'Is',
  444: 'cerz',
  500: '0123456789?Jagovxy',
  556: 'Sbdhknpqu',
  570: '=+',
  611: 'FP',
  667: 'BELTZ',
  722: 'ACDNRUVXYw',
  778: 'GHKOQ',
  833: 'm&',
  944: 'M',
  1000: 'W',
};

const byLetter = (widths) => new Map(Object.entries(widths).flatMap(([width, letters]) => (
  [...letters].map((letter) => [letter, width / 1000]))));

/** By letter. The others stand on the grid of the Japanese ones. */
export const ADVANCES = byLetter(LETTERS);
export const BOLD_ADVANCES = byLetter(BOLD);

/** For canvas and style sheet alike. */
export const LATIN_FONT = '"Times New Roman", Times, "Liberation Serif", Tinos, serif';
