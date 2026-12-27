/**
 * What the hunt does to the screen (DOM over the canvas, no render passes): the red edge that beats with the player's heart, blood on a hit, the flash and black of the
 * last blow, and the card that offers another try. Also the aim: what you are told to do, a mark for the way there, and the card for getting out. Nothing here reads the
 * game; the host tells it what happened.
 */
const Z = 40;   // over the game's canvas, under the pause card

export class HuntOverlay {
  private readonly root: HTMLDivElement;
  private readonly edge: HTMLDivElement;
  private readonly flash: HTMLDivElement;
  private readonly black: HTMLDivElement;
  private readonly card: HTMLDivElement;
  private readonly blood: HTMLCanvasElement;
  private readonly title: HTMLDivElement;
  private readonly again: HTMLDivElement;
  private readonly aim: HTMLDivElement;
  private readonly mark: HTMLDivElement;
  private readonly far: HTMLDivElement;
  private aimFor = 0;
  private aimAge = 0;
  private bloodLevel = 0;
  private bloodHeld = 0;
  private flashLevel = 0;
  private dying = -1;
  private seed = 7;
  /** set once the card is up and will accept a key or click */
  ready = false;

  constructor(parent: HTMLElement = document.body) {
    const div = (css: string): HTMLDivElement => { const d = document.createElement('div'); d.style.cssText = `position:absolute;inset:0;pointer-events:none;${css}`; return d; };
    this.root = div(`position:fixed;z-index:${Z};overflow:hidden`); this.root.dataset['hunt'] = 'overlay';
    this.edge = div('opacity:0;background:radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 45%, rgba(40,0,0,.55) 75%, rgba(70,2,2,.92) 100%)');
    this.blood = document.createElement('canvas'); this.blood.width = 960; this.blood.height = 540; this.blood.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;filter:blur(0.7px)';
    this.flash = div('opacity:0;background:#5a0303;mix-blend-mode:multiply');
    this.black = div('opacity:0;background:#000');
    this.card = div('opacity:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;font-family:Georgia,"Times New Roman",serif;text-align:center');
    const title = (this.title = document.createElement('div')); title.style.cssText = 'color:#8f0d0d;font-size:clamp(34px,7vw,92px);letter-spacing:.22em;text-shadow:0 0 34px rgba(150,0,0,.55)';
    const again = (this.again = document.createElement('div')); again.style.cssText = 'color:#b9b2aa;font-size:clamp(13px,1.3vw,19px);letter-spacing:.12em';
    this.card.append(title, again);
    this.aim = document.createElement('div'); this.aim.dataset['hunt'] = 'aim';
    this.aim.style.cssText = 'position:absolute;left:0;right:0;top:11%;text-align:center;opacity:0;font-family:Georgia,"Times New Roman",serif;font-size:clamp(15px,1.8vw,26px);letter-spacing:.14em;color:#e8ddc9;text-shadow:0 0 12px #000,0 0 3px #000';
    this.mark = document.createElement('div'); this.mark.dataset['hunt'] = 'mark';
    this.mark.style.cssText = 'position:absolute;left:0;top:0;opacity:0;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:5px';
    const dot = document.createElement('div'); dot.style.cssText = 'width:9px;height:9px;transform:rotate(45deg);background:#ffc474;box-shadow:0 0 10px 3px rgba(255,170,80,.55)';
    this.far = document.createElement('div'); this.far.style.cssText = 'font:12px Georgia,serif;letter-spacing:.08em;color:#d9ccb6;text-shadow:0 0 5px #000,0 0 2px #000';
    this.mark.append(dot, this.far);
    this.root.append(this.edge, this.blood, this.mark, this.aim, this.flash, this.black, this.card); parent.appendChild(this.root);
  }

  private rnd(): number { let a = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); return ((a ^ (a >>> 14)) >>> 0) / 4294967296; }

  /**
   * Blood thrown across one side of the view by a blade travelling diagonally: ragged smears where it hit, droplets drawn out along their flight, a fine mist, and
   * a few thin runs. `side` -1 left .. 1 right.
   */
  private splatter(side: number): void {
    const g = this.blood.getContext('2d'); if (!g) return;
    const W = this.blood.width, H = this.blood.height, cx = W * (0.5 + side * 0.4), cy = H * (0.22 + this.rnd() * 0.3);
    const swing = side < 0 ? 0.55 : Math.PI - 0.55;                                              // across the view, downward, from the side it hit
    const red = (a: number, shade = 0): string => `rgba(${Math.floor(62 + this.rnd() * 30 - shade)},${Math.floor(this.rnd() * 5)},${Math.floor(this.rnd() * 4)},${a})`;
    /** a ragged patch, drawn out along `dir`, thick in the middle and thin at the edge */
    const smear = (x: number, y: number, r: number, dir: number, stretch: number, a: number): void => {
      g.save(); g.translate(x, y); g.rotate(dir);
      const fill = g.createRadialGradient(0, 0, 0, 0, 0, r * stretch); fill.addColorStop(0, red(a, 22)); fill.addColorStop(0.55, red(a * 0.8)); fill.addColorStop(1, red(a * 0.15));
      g.fillStyle = fill; g.beginPath();
      for (let i = 0; i <= 36; i++) { const t = (i / 36) * Math.PI * 2, k = r * (0.45 + this.rnd() * 0.55 + (this.rnd() < 0.12 ? this.rnd() * 0.9 : 0)); const px = Math.cos(t) * k * stretch, py = Math.sin(t) * k * 0.62; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.closePath(); g.fill(); g.restore();
    };
    /** one drop in flight: a sharp tail behind a rounder head */
    const drop = (x: number, y: number, w: number, len: number, dir: number, a: number): void => {
      g.save(); g.translate(x, y); g.rotate(dir); g.fillStyle = red(a); g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(-len * 0.2, -w * 0.5, 0, -w); g.quadraticCurveTo(w * 1.4, 0, 0, w); g.quadraticCurveTo(-len * 0.2, w * 0.5, -len, 0); g.fill(); g.restore();
    };
    for (let i = 0; i < 6; i++) smear(cx + (this.rnd() - 0.5) * W * 0.16, cy + (this.rnd() - 0.5) * H * 0.3, 10 + this.rnd() ** 2 * 34, swing + (this.rnd() - 0.5) * 0.5, 1.3 + this.rnd() * 1.4, 0.45 + this.rnd() * 0.35);
    for (let i = 0; i < 130; i++) {
      const dir = swing + (this.rnd() - 0.5) * 1.5, d = (0.04 + this.rnd() ** 1.6 * 0.5) * W, w = 0.6 + this.rnd() ** 3 * 5.5;
      drop(cx + Math.cos(dir) * d, cy + Math.sin(dir) * d * 0.8, w, w * (2 + this.rnd() * 7 * (d / W + 0.3)), dir, 0.5 + this.rnd() * 0.4);
    }
    for (let i = 0; i < 420; i++) { const t = this.rnd() * 6.29, d = this.rnd() ** 0.8 * W * 0.26, r = 0.4 + this.rnd() ** 2 * 1.6; g.fillStyle = red(0.35 + this.rnd() * 0.4); g.beginPath(); g.arc(cx + Math.cos(t) * d, cy + Math.sin(t) * d * 0.7, r, 0, 6.29); g.fill(); }
    for (let i = 0; i < 5; i++) {                                                                // runs: thinning as they go, a small bead at the end
      let x = cx + (this.rnd() - 0.5) * W * 0.18, y = cy + (this.rnd() - 0.4) * H * 0.16; const len = 25 + this.rnd() * 110, w = 1.6 + this.rnd() * 2.6;
      g.lineCap = 'round';
      for (let s = 0; s < len; s += 5) { const nx = x + (this.rnd() - 0.5) * 1.6, ny = y + 5; g.strokeStyle = red(0.6, 8); g.lineWidth = w * (1 - (0.65 * s) / len); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; }
      g.fillStyle = red(0.75, 14); g.beginPath(); g.ellipse(x, y + 1, w * 0.55, w * 0.8, 0, 0, 6.29); g.fill();
    }
  }

  /** The first blow: blood across the lens and a red jolt. It clears slowly. */
  hit(side = this.rnd() < 0.5 ? -1 : 1): void { this.splatter(side); this.bloodLevel = 1; this.bloodHeld = 0.22; this.flashLevel = 0.85; }
  /** What to do, said for a few seconds. */
  objective(text: string, seconds = 7): void { this.aim.textContent = text; this.aimFor = seconds; this.aimAge = 0; }
  /** Where the way out is on the screen (0..1 across, 0..1 down) and how far; null hides the mark. */
  marker(at: { x: number; y: number; metres: number } | null): void {
    this.mark.style.opacity = at && this.dying < 0 ? '0.85' : '0'; if (!at) return;
    this.mark.style.left = `${(at.x * 100).toFixed(2)}%`; this.mark.style.top = `${(at.y * 100).toFixed(2)}%`; this.far.textContent = `${Math.round(at.metres)} m`;
  }
  /** the card says what a click or Enter does (false: an ending's card with the credits to come, which asks nothing) */
  asking = true;
  private heading(text: string, colour: string, glow: string, next: string | null): void { this.asking = next !== null; this.again.textContent = next ? `Click or press Enter to ${next}` : ''; this.title.textContent = text; this.title.style.color = colour; this.title.style.textShadow = `0 0 34px ${glow}`; }
  /** An end card of the caller's own words (play as her): black, then the card; what is on the lens stays until then. */
  end(title: string, colour: string, glow: string, next: string | null): void { this.heading(title, colour, glow, next); this.dying = 0; }
  /** You got inside: black, then the card. */
  escape(next: string | null = 'play again'): void { this.clear(); this.heading('YOU GOT INSIDE', '#d8b98a', 'rgba(255,170,80,.35)', next); this.dying = 0; }
  /** After the credits, without a main menu to go back to: the card asks for the next thing. */
  prompt(next: string): void { this.asking = true; this.again.textContent = `Click or press Enter to ${next}`; }
  /** The Lost ending (caught in the final pursuit): the night starts over. */
  lost(): void { this.heading('THE SAME NIGHT AGAIN', '#8f0d0d', 'rgba(120,0,0,.6)', 'begin again'); this.splatter(-1); this.splatter(1); this.bloodLevel = 1; this.flashLevel = 1; this.dying = 0; }
  /** The last one. */
  death(): void { this.heading('SHE FOUND YOU', '#8f0d0d', 'rgba(120,0,0,.6)', 'try again'); this.splatter(-1); this.splatter(1); this.bloodLevel = 1; this.flashLevel = 1; this.dying = 0; }
  /** Back to a clean view. */
  clear(): void {
    this.dying = -1; this.ready = false; this.bloodLevel = this.bloodHeld = this.flashLevel = 0; this.aimFor = 0; this.aim.style.opacity = this.mark.style.opacity = '0';
    this.blood.getContext('2d')?.clearRect(0, 0, this.blood.width, this.blood.height);
    for (const e of [this.edge, this.blood, this.flash, this.black, this.card]) e.style.opacity = '0';
  }

  /** `fear` 0..1, `beat` 0..1 the heart's push right now, `black` 0..1 extra darkness from the host (the lights going out as the player falls). */
  update(dt: number, fear: number, beat: number, wounded: boolean): void {
    this.edge.style.opacity = String(Math.min(1, Math.max(0, fear - 0.35) * 0.75 + beat * fear * 0.4 + (wounded ? 0.35 + beat * 0.25 : 0)));
    this.bloodLevel = Math.max(wounded ? this.bloodHeld : 0, this.bloodLevel - dt * (wounded ? 0.16 : 0.5));
    if (this.bloodLevel <= 0 && this.blood.style.opacity !== '0') this.blood.getContext('2d')?.clearRect(0, 0, this.blood.width, this.blood.height);
    this.blood.style.opacity = String(this.bloodLevel);
    this.flashLevel = Math.max(0, this.flashLevel - dt * 2.4); this.flash.style.opacity = String(this.flashLevel);
    this.aimAge += dt; this.aimFor = Math.max(0, this.aimFor - dt); this.aim.style.opacity = this.dying < 0 ? String(Math.min(1, this.aimAge / 0.8, this.aimFor / 1.5)) : '0';
    if (this.dying >= 0) {
      this.dying += dt;
      this.black.style.opacity = String(Math.min(1, Math.max(0, (this.dying - 0.15) / 1.1)));
      this.card.style.opacity = String(Math.min(1, Math.max(0, (this.dying - 1.9) / 1.2)));
      this.ready = this.dying > 2.4;
    }
  }

  dispose(): void { this.root.remove(); }
}
