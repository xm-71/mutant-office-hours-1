const MOUSE_SENS = 0.0022; // radians per pixel
const TOUCH_SENS = 0.006;
const STICK_RADIUS = 55;

/**
 * Keyboard + mouse (pointer lock) and touch (floating left stick, right-side
 * drag to look, on-screen buttons) folded into one per-frame snapshot.
 */
export class Input {
  moveX = 0;
  moveY = 0;
  firing = false;
  enabled = false;

  private keys = new Set<string>();
  private mouseDown = false;
  private touchFire = false;
  /** A FIRE press that hasn't been seen by poll() yet, so a quick tap still shoots. */
  private fireTapped = false;
  private dashQueued = false;
  private reloadQueued = false;
  private swapQueued = false;
  private lookYaw = 0;
  private lookPitch = 0;

  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickVec = { x: 0, y: 0 };
  private lookIds = new Map<number, { x: number; y: number }>();

  constructor(
    private canvas: HTMLCanvasElement,
    private stickBase: HTMLElement,
    private stickKnob: HTMLElement,
    buttons: { fire: HTMLElement; dash: HTMLElement; reload: HTMLElement; swap: HTMLElement },
  ) {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.dashQueued = true;
        if (e.code === 'KeyR') this.reloadQueued = true;
        if (e.code === 'KeyQ' || e.code === 'Digit1' || e.code === 'Digit2') this.swapQueued = true;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });
    window.addEventListener('wheel', (e) => {
      if (this.enabled && Math.abs(e.deltaY) > 20) this.swapQueued = true;
    }, { passive: true });

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || document.pointerLockElement !== canvas) return;
      this.lookYaw -= e.movementX * MOUSE_SENS;
      this.lookPitch -= e.movementY * MOUSE_SENS;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseDown = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // The fire button also aims: dragging a thumb on it turns the camera.
    buttons.fire.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touchFire = true;
      this.fireTapped = true;
      this.lookIds.set(e.pointerId, { x: e.clientX, y: e.clientY });
      buttons.fire.setPointerCapture(e.pointerId);
    });
    const fireUp = (e: PointerEvent) => {
      this.touchFire = false;
      this.lookIds.delete(e.pointerId);
    };
    buttons.fire.addEventListener('pointerup', fireUp);
    buttons.fire.addEventListener('pointercancel', fireUp);
    buttons.fire.addEventListener('pointermove', (e) => this.onMove(e));
    const tap = (el: HTMLElement, fn: () => void) =>
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    tap(buttons.dash, () => (this.dashQueued = true));
    tap(buttons.reload, () => (this.reloadQueued = true));
    tap(buttons.swap, () => (this.swapQueued = true));

    // iOS Safari ignores user-scalable=no, so quick repeated taps on FIRE
    // (or the play area) zoom the page. Cancelling the touch events stops
    // double-tap and pinch zoom; pointer events above still fire.
    const noZoom = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };
    for (const el of [canvas, buttons.fire.parentElement!]) {
      el.addEventListener('touchstart', noZoom, { passive: false });
      el.addEventListener('touchend', noZoom, { passive: false });
    }
    document.addEventListener('gesturestart', noZoom, { passive: false });
    document.addEventListener('dblclick', noZoom);
  }

  async lockPointer(): Promise<boolean> {
    try {
      await this.canvas.requestPointerLock();
      return true;
    } catch {
      return false;
    }
  }

  releasePointer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Call once per frame. */
  poll(): void {
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (this.stickId !== null) {
      x = this.stickVec.x;
      y = -this.stickVec.y;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.moveX = this.enabled ? x : 0;
    this.moveY = this.enabled ? y : 0;
    this.firing = this.enabled && (this.mouseDown || this.touchFire || this.fireTapped);
    this.fireTapped = false;
  }

  consumeLook(): { yaw: number; pitch: number } {
    const out = { yaw: this.lookYaw, pitch: this.lookPitch };
    this.lookYaw = 0;
    this.lookPitch = 0;
    return out;
  }

  consume(which: 'dash' | 'reload' | 'swap'): boolean {
    const key = `${which}Queued` as const;
    const v = this[key] && this.enabled;
    this[key] = false;
    return v;
  }

  /** Drop all held input, e.g. when an overlay opens. */
  reset(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.touchFire = this.fireTapped = false;
    this.stickId = null;
    this.stickBase.hidden = true;
    this.lookIds.clear();
    this.dashQueued = this.reloadQueued = this.swapQueued = false;
    this.consumeLook();
  }

  private onDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' || !this.enabled) return;
    e.preventDefault();
    if (e.clientX < window.innerWidth * 0.45 && this.stickId === null) {
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.stickVec = { x: 0, y: 0 };
      this.stickBase.style.left = `${e.clientX}px`;
      this.stickBase.style.top = `${e.clientY}px`;
      this.stickKnob.style.transform = '';
      this.stickBase.hidden = false;
    } else {
      this.lookIds.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      let dx = e.clientX - this.stickOrigin.x;
      let dy = e.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx *= STICK_RADIUS / len;
        dy *= STICK_RADIUS / len;
      }
      this.stickVec = { x: dx / STICK_RADIUS, y: dy / STICK_RADIUS };
      this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      return;
    }
    const last = this.lookIds.get(e.pointerId);
    if (!last) return;
    this.lookYaw -= (e.clientX - last.x) * TOUCH_SENS;
    this.lookPitch -= (e.clientY - last.y) * TOUCH_SENS;
    last.x = e.clientX;
    last.y = e.clientY;
  }

  private onUp(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.stickVec = { x: 0, y: 0 };
      this.stickBase.hidden = true;
    }
    this.lookIds.delete(e.pointerId);
  }
}
