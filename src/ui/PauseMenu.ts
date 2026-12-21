import type { CameraSettings, MotionSettings } from '../core/Settings';

/**
 * Pause overlay + camera-comfort controls (vanilla DOM, no framework). Look: near-black, restrained, condensed type,
 * no gradients (DECISIONS Q16). Shown whenever pointer lock is lost (Esc / alt-tab); "Resume" needs a click, which is the
 * user gesture the browser requires to re-lock the mouse.
 */
const CSS = `
#pause{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(4,4,4,.9);color:#cfcfc6;z-index:50;font:400 15px/1.45 "Bahnschrift","Arial Narrow","Franklin Gothic Medium",sans-serif;letter-spacing:.04em}
#pause .card{width:min(560px,92vw);max-height:92vh;overflow:auto;padding:34px 40px;border:1px solid #2b2b28;background:#080808}
#pause h1{margin:0 0 4px;font:400 34px/1.1 "Iowan Old Style","Palatino Linotype",Georgia,serif;letter-spacing:.22em;text-transform:uppercase;color:#e4e2d8}
#pause h2{margin:26px 0 10px;font:400 13px/1 "Bahnschrift","Arial Narrow",sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#8d8d84;border-top:1px solid #222;padding-top:18px}
#pause p{margin:6px 0;color:#9b9b92}
#pause button{font:inherit;letter-spacing:.2em;text-transform:uppercase;color:#d8d6cc;background:#0e0e0d;border:1px solid #3a3a36;padding:11px 22px;margin:8px 10px 0 0;cursor:pointer}
#pause button:hover,#pause button:focus-visible{border-color:#9a3a30;color:#fff;outline:none}
#pause .row{display:grid;grid-template-columns:150px 1fr 44px;gap:12px;align-items:center;margin:7px 0}
#pause input[type=range]{width:100%;accent-color:#8d8d84}
#pause input[type=checkbox]{accent-color:#9a3a30;width:16px;height:16px}
#pause .val{text-align:right;color:#8d8d84;font-variant-numeric:tabular-nums}
#pause .notice{margin:14px 0 4px;padding:10px 14px;border-left:3px solid #9a3a30;background:#120c0b;color:#d8c8c2;display:none}
#pause select{font:inherit;letter-spacing:.08em;color:#d8d6cc;background:#0e0e0d;border:1px solid #3a3a36;padding:6px 8px}
#pause .keys{display:grid;grid-template-columns:auto 1fr;gap:4px 18px;color:#9b9b92}
#pause .keys b{color:#d8d6cc;font-weight:400;letter-spacing:.12em}
`;
const SLIDERS: Array<[keyof Omit<MotionSettings, 'reduceMotion'>, string]> = [['master', 'Camera motion (master)'], ['bob', 'Head bob'], ['sway', 'Sway and lean'], ['roll', 'Roll tilt'], ['breathing', 'Breathing'], ['impacts', 'Impacts and landings']];

export class PauseMenu {
  readonly el: HTMLDivElement;
  onResume: (() => void) | null = null;
  onChange: (() => void) | null = null;
  onExit: (() => void) | null = null;
  private title: HTMLElement; private resumeBtn: HTMLButtonElement;
  private readonly controls = new Map<string, HTMLInputElement>();

  constructor(private readonly motion: MotionSettings, private readonly camera: CameraSettings) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'pause';
    this.el.innerHTML = `<div class="card">
      <h1 id="pm-title">Paused</h1><p id="pm-sub">The mouse is released. Click Resume to continue.</p>
      <p id="pm-notice" class="notice" role="alert"></p>
      <button id="pm-resume">Resume</button><button id="pm-lab">Back to the lab</button>
      <h2>Controls</h2>
      <div class="keys"><b>W A S D</b><span>move</span><b>Mouse</b><span>look</span><b>Shift</b><span>sprint (no stamina)</span><b>F</b><span>flashlight</span><b>Esc</b><span>pause</span></div>
      <h2>Camera look</h2>
      <p>Documentary is a clean film camera. Bodycam is a wide, shaky body-worn lens: fisheye, glow, soft corners.</p>
      <div class="row"><label for="pm-cam">Camera</label><select id="pm-cam"><option value="documentary">Documentary</option><option value="bodycam">Bodycam</option></select><span></span></div>
      <div class="row"><label for="pm-int">Effect strength</label><input id="pm-int" type="range" min="0" max="100" step="1"><span class="val" id="pm-int-v"></span></div>
      <div class="row"><label for="pm-mask">Lens mask</label><span><input id="pm-mask" type="checkbox"> round lens edge (Bodycam)</span><span></span></div>
      <div class="row"><label for="pm-lb">Letterbox</label><span><input id="pm-lb" type="checkbox"> cinema bars (Bodycam)</span><span></span></div>
      <h2>Camera comfort</h2>
      <p>How much the camera moves with your body. Every source can be set to zero.</p>
      <div id="pm-sliders"></div>
      <div class="row"><label for="pm-reduce">Reduce motion</label><span><input id="pm-reduce" type="checkbox"> calmer bob, no sway, tiny roll, no sprint lens effects</span><span></span></div>
    </div>`;
    document.body.appendChild(this.el);
    this.title = this.el.querySelector('#pm-title') as HTMLElement; this.resumeBtn = this.el.querySelector('#pm-resume') as HTMLButtonElement;
    const host = this.el.querySelector('#pm-sliders') as HTMLElement;
    for (const [k, label] of SLIDERS) {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label for="pm-${k}">${label}</label><input id="pm-${k}" type="range" min="0" max="100" step="1"><span class="val"></span>`;
      const input = row.querySelector('input') as HTMLInputElement, val = row.querySelector('.val') as HTMLElement;
      input.value = String(this.motion[k]); val.textContent = input.value + '%';
      input.addEventListener('input', () => { this.motion[k] = Number(input.value); val.textContent = input.value + '%'; this.onChange?.(); });
      this.controls.set(k, input); host.appendChild(row);
    }
    const reduce = this.el.querySelector('#pm-reduce') as HTMLInputElement; reduce.checked = this.motion.reduceMotion;
    reduce.addEventListener('change', () => { this.motion.reduceMotion = reduce.checked; this.onChange?.(); }); this.controls.set('reduceMotion', reduce);
    const sel = this.el.querySelector('#pm-cam') as HTMLSelectElement, inten = this.el.querySelector('#pm-int') as HTMLInputElement, iv = this.el.querySelector('#pm-int-v') as HTMLElement;
    const mask = this.el.querySelector('#pm-mask') as HTMLInputElement, lb = this.el.querySelector('#pm-lb') as HTMLInputElement;
    sel.addEventListener('change', () => { this.camera.preset = sel.value === 'bodycam' ? 'bodycam' : 'documentary'; if (this.camera.preset === 'bodycam' && this.camera.intensity < 60) this.camera.intensity = 100; if (this.camera.preset === 'bodycam') this.camera.circularMask = true; this.sync(); this.onChange?.(); });
    inten.addEventListener('input', () => { this.camera.intensity = Number(inten.value); iv.textContent = inten.value + '%'; this.onChange?.(); });
    mask.addEventListener('change', () => { this.camera.circularMask = mask.checked; this.onChange?.(); });
    lb.addEventListener('change', () => { this.camera.letterbox = lb.checked; this.onChange?.(); });
    this.sync();
    this.resumeBtn.addEventListener('click', () => this.onResume?.());
    (this.el.querySelector('#pm-lab') as HTMLElement).addEventListener('click', () => this.onExit?.());
  }
  /** `first` = true before the player has ever resumed (wording only). */
  show(first = false): void { this.title.textContent = first ? 'The Neverending' : 'Paused'; (this.el.querySelector('#pm-sub') as HTMLElement).textContent = first ? 'Click Play to take control. Esc pauses.' : 'The mouse is released. Click Resume to continue.'; this.resumeBtn.textContent = first ? 'Play' : 'Resume'; this.el.style.display = 'flex'; this.resumeBtn.focus(); }
  /** A visible explanation (e.g. "this window cannot capture the mouse"); null clears it. */
  setNotice(text: string | null): void { const n = this.el.querySelector('#pm-notice') as HTMLElement; n.textContent = text ?? ''; n.style.display = text ? 'block' : 'none'; }
  get notice(): string { return (this.el.querySelector('#pm-notice') as HTMLElement).textContent ?? ''; }
  hide(): void { this.el.style.display = 'none'; }
  get visible(): boolean { return this.el.style.display === 'flex'; }
  /** Re-sync the controls from settings (e.g. after loading). */
  sync(): void {
    const q = (id: string): HTMLInputElement => this.el.querySelector('#' + id) as HTMLInputElement;
    (this.el.querySelector('#pm-cam') as HTMLSelectElement).value = this.camera.preset; q('pm-int').value = String(this.camera.intensity); (this.el.querySelector('#pm-int-v') as HTMLElement).textContent = this.camera.intensity + '%'; q('pm-mask').checked = this.camera.circularMask; q('pm-lb').checked = this.camera.letterbox;
    for (const [k] of SLIDERS) { const i = this.controls.get(k); if (i) { i.value = String(this.motion[k]); (i.nextElementSibling as HTMLElement).textContent = i.value + '%'; } } (this.controls.get('reduceMotion') as HTMLInputElement).checked = this.motion.reduceMotion; }
}
