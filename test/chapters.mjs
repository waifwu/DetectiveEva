/** Where each chapter starts, and the scripts that belong to it. */
export const CHAPTERS = [
  { start: '00/01', scripts: /^adv\/(00\/01|01\/)/ },
  { start: '05/01', scripts: /^adv\/05\// },
  { start: '06/01', scripts: /^adv\/06\// },
  { start: '07/01', scripts: /^adv\/07\// },
  { start: '13/01', scripts: /^adv\/1[3-6]\// },
  { start: '17/01', scripts: /^adv\/17\// },
];

/** What the engine reports when chapter `n` (from 1) is over: the next one's first file, or the ending. */
export const endOf = (n) => (CHAPTERS[n] ? `adv/${CHAPTERS[n].start}` : 'ending');
