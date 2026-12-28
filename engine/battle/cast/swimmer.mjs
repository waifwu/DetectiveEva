// Shinji without clothes, 5, whom the player has in the LCL of fight 15 (vtable 0x486000). Addresses are the
// original's, SLPM_665.74.

import { RESULT } from '../combat.mjs';
import { Fighter } from '../fighter.mjs';

const VOICE = { guarded: 73, hurt: 74 };
const TO_SAY = 2; // only a voice

export class Swimmer extends Fighter {
  /** He cries out whatever came of the blow, unless he does it already (0x31be40). */
  takeHit(attacker, mask) {
    const result = super.takeHit(attacker, mask);
    const { fight } = this.world;
    if (!fight?.speaking()) fight?.say({ voice: result === RESULT.guarded ? VOICE.guarded : VOICE.hurt, kind: TO_SAY });
    return result;
  }
}
