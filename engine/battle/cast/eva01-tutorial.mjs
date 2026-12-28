// Eva 01 in the tutorial, fight 2 (vtable 0x484d60): her mind hears which blows she really strikes. Addresses are the
// original's, SLPM_665.74.

import { Eva01 } from './eva01.mjs';

export class Eva01InTutorial extends Eva01 {
  /** 0x310ad0. Also those in the air. */
  attack(technique) {
    if (!super.attack(technique)) return false;
    const tutorial = this.world.fight?.tutorial;
    if (tutorial) tutorial.lastAttack = technique;
    return true;
  }

  /** On her way back nobody stops her (0x310b10). */
  touchesCharacter(other, touch) {
    return Boolean(this.world.fight?.tutorial?.isSentBack) || super.touchesCharacter(other, touch);
  }
}
