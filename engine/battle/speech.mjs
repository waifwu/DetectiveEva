// What fighters say (the voice manager 0x2f2d70): one queue for all of them. Each request is a voice, a line in
// the Talk window, or both. Without that window nobody ever says anything. Voices and lines are numbers of the
// program's strings (`lines.mjs`).

const TEXT = 1;
const VOICE = 2;
const BOTH = 3;
const INTERRUPTS = 3; // kinds 4, 5 and 6 are the same three, but ask nobody
const AFTER_SOLID = 138; // the centre texts of fights 1 and 4
const MUSIC_GAME = 139;

export class Speech {
  #fight;
  #textWaits = false;
  #voiceWaits = false;
  #closes = false; // the line on the band closes by itself, and hasn't yet
  #waitsForBand = false;
  #noPicture = false;
  #autohide = false;
  #voice = 0;
  #line = 0;
  #speaks = false; // a voice of ours was started and not yet found to be over
  #lastSpeaker = 0;
  #speaker = 0;
  #kind = 0; // of the last thing said
  #isPrepared = false;
  #isClosing = false;
  #delay = 0;
  /** A centre text for when the band has closed: how to get rid of the angel's arms (fight 1). */
  hintsAfter = false;
  /** A centre text at once: how to play the cello (fight 4). */
  hintsNow = false;

  constructor(fight) {
    this.#fight = fight;
  }

  get #window() {
    const { talk } = this.#fight;
    return talk && !talk.closing ? talk : null;
  }

  #string(number) {
    return this.#fight.story.lines[number] ?? '';
  }

  /**
   * `kind` 1 is a text, 2 a voice, 3 both, and 4 to 6 the same without waiting for others. `second`: without the picture,
   * as all the program's own lines of speaker 0. `autohide`: the band closes once the line has been read. Only two lines
   * don't, 159 and 160 (0x31c850). False if it isn't the moment for it (0x2f36f0).
   */
  say({ voice = 0, line = 0, kind, speaker = 0, second = speaker === 0, autohide = true, delay = 0 }) {
    const window = this.#window;
    if (!window || window.scriptHolds) return false;
    if (kind !== VOICE && window.shown && this.#closes) return false;
    if ((kind === TEXT || kind === BOTH) && this.#textWaits) return false;
    if ((kind === VOICE || kind === BOTH) && this.#voiceWaits) return false;
    if (kind <= BOTH && this.speaking(kind, kind === TEXT ? 0 : speaker)) return false;
    const what = kind > INTERRUPTS ? kind - INTERRUPTS : kind;
    if (what !== VOICE) this.#textWaits = true;
    if (what !== TEXT) this.#voiceWaits = true;
    this.#isPrepared = false;
    if (voice) this.#voice = voice;
    if (line) this.#line = line;
    this.#speaker = speaker;
    if (what !== VOICE) {
      this.#noPicture = second;
      this.#delay = delay;
      this.#autohide = autohide;
    }
    return true;
  }

  /** 1 while that can't be said yet (0x2f3910). `what` as in `say`. Another speaker may talk over a voice. */
  speaking(what, speaker = 0) {
    const window = this.#window;
    if (!window) return 0;
    if (what !== TEXT && this.#kind >= VOICE && this.#speaks) {
      if (speaker !== this.#lastSpeaker) return 0;
      if (this.#isHeard()) return 1;
      this.#speaks = false;
    }
    if (what === VOICE || this.#kind === VOICE || !this.#kind || window.state === 'rest') return 0;
    if (this.#closes) return 1;
    return window.state === 'typing' && window.read(this.#dt) ? 0 : 1;
  }

  get #dt() {
    return this.#fight.arena.speed;
  }

  #isHeard() {
    return Boolean(this.#fight.story.audio.speaking?.());
  }

  /** Before the scripts of a step (0x2f2fe0). */
  update() {
    if (!this.#window) return;
    if (this.hintsNow) {
      this.hintsNow = false;
      this.#window.tell(this.#string(MUSIC_GAME));
    }
    if (!this.#start()) return;
    if (this.#waitsForBand && this.#window.state === 'typing') {
      if (this.#kind === BOTH) {
        if (this.#fight.result) return;
        this.#play();
      }
      this.#waitsForBand = false;
    }
    this.#close();
  }

  /** Begins what waits. False if nothing else may happen in this step. */
  #start() {
    if (this.#textWaits) return this.#voiceWaits ? this.#startBoth() : this.#startLine();
    return this.#voiceWaits ? this.#startVoice() : true;
  }

  #startBoth() {
    if (!this.#isPrepared && this.speaking(BOTH)) return false;
    this.#isPrepared = true;
    this.#window.call(this.#speaker);
    this.#showLine(BOTH);
    this.#voiceWaits = false;
    return true;
  }

  /** The picture first, and the text a step later. */
  #startLine() {
    if (this.#isPrepared) {
      this.#showLine(TEXT);
      this.#lastSpeaker = this.#speaker;
      return true;
    }
    if (this.speaking(TEXT)) return false;
    this.#window.call(this.#speaker);
    this.#isPrepared = true;
    return true;
  }

  #showLine(kind) {
    const window = this.#window;
    window.say(this.#string(this.#line));
    window.show(false, this.#noPicture);
    if (this.#delay > 0) window.voiceWait = this.#delay;
    this.#kind = kind;
    this.#textWaits = false;
    this.#waitsForBand = true;
    this.#closes = this.#autohide;
  }

  #startVoice() {
    if (!this.#isPrepared && this.speaking(VOICE, this.#speaker)) return false;
    this.#isPrepared = true;
    if (this.#fight.result) return false;
    this.#play();
    this.#kind = VOICE;
    this.#voiceWaits = false;
    return true;
  }

  #play() {
    const name = this.#string(this.#voice);
    if (name) this.#fight.story.audio.speak?.(name);
    this.#speaks = true;
    this.#lastSpeaker = this.#speaker;
    this.#speaker = 0;
    this.#voice = 0;
  }

  /** The band goes once the line has been read, and then the centre text may come. */
  #close() {
    const window = this.#window;
    if (this.#autohide && !this.#textWaits && !this.#closes && window.read(this.#dt) && window.shown) {
      window.hide();
      this.#isClosing = true;
      this.#closes = true;
    }
    if (!this.#closes) return;
    if (this.#isClosing) {
      if (this.hintsAfter) window.tell(this.#string(AFTER_SOLID));
      this.hintsAfter = false;
      this.#closes = false;
      this.#isClosing = false;
    } else if (window.read(this.#dt)) {
      window.hide();
      this.#isClosing = true;
    }
  }
}
