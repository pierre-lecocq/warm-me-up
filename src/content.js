import styles from "./overlay.css";
import { SOUND_REQUEST } from "./sound.js";
import {
  DEFAULTS, sanitizeSettings, fitRect, minimumSize, createTarget,
  createScore, pauseScore, recordShot, scoreMetrics,
} from "./model.js";

const api = globalThis.browser ?? globalThis.chrome;
const INSTANCE = "__warmMeUpTrainer";

class Trainer {
  constructor() {
    this.host = document.createElement("warm-me-up");
    this.shadow = this.host.attachShadow({ mode: "open" });
    this.shadow.innerHTML = `
      <style>${styles}</style>
      <section class="trainer" role="dialog" aria-label="Warm Me Up cursor trainer">
        <header class="header" tabindex="0" aria-label="Move trainer with arrow keys">
          <span class="title">Warm Me Up</span>
          <button type="button" class="control" data-action="settings" aria-expanded="false">Settings</button>
          <button type="button" class="control" data-action="close" aria-label="Close trainer">X</button>
        </header>
        <div class="session-bar">
          <div class="session-info">
            <div class="start-prompt">Click on a target to start waming up!</div>
            <div class="pause-prompt" role="status" hidden>Paused. Click on the shooting area to resume</div>
            <div class="stats" aria-label="Session statistics" hidden>
              <span>Hits <b data-stat="hits">0</b></span>
              <span>Misses <b data-stat="misses">0</b></span>
              <span>Time <b data-stat="time">0.0s</b></span>
              <span>Targets/s <b data-stat="speed">0.00</b></span>
              <span>Accuracy <b data-stat="accuracy">--</b></span>
            </div>
          </div>
          <button type="button" class="control" data-action="restart">Restart</button>
        </div>
        <div class="play" aria-label="Target play area">
          <div class="notice" role="status" hidden></div>
          <div class="settings" hidden>
            <label>Spheres <input name="count" type="range" min="1" max="10" step="1" aria-label="Spheres"><output data-count-label>3</output></label>
            <label>Target size variation <input name="sizeVariation" type="range" min="10" max="50" step="10" aria-label="Target size variation"><output data-size-variation-label>10%</output></label>
            <label>Sphere color <input name="color" type="color"></label>
            <label>Background opacity <input name="opacity" type="range" min="20" max="100" step="1"></label>
            <label>Sound volume <input name="volume" type="range" min="0" max="100" step="1" aria-label="Sound volume"><output data-volume-label>100%</output></label>
            <p>Changes reset the score. Escape closes the trainer. Configure the activation shortcut in your browser's extension settings.</p>
            <button type="button" class="control" data-action="defaults">Reset to defaults</button>
            <button type="button" class="control" data-action="done">Back to training</button>
          </div>
        </div>
        <button type="button" class="resize" aria-label="Resize trainer with drag or arrow keys"></button>
        <div class="error" role="alert" hidden></div>
      </section>`;
    this.panel = this.shadow.querySelector(".trainer");
    this.play = this.shadow.querySelector(".play");
    this.preferences = this.shadow.querySelector(".settings");
    this.notice = this.shadow.querySelector(".notice");
    this.error = this.shadow.querySelector(".error");
    this.startPrompt = this.shadow.querySelector(".start-prompt");
    this.pausePrompt = this.shadow.querySelector(".pause-prompt");
    this.statistics = this.shadow.querySelector(".stats");
    this.stats = Object.fromEntries([...this.shadow.querySelectorAll("[data-stat]")]
      .map((node) => [node.dataset.stat, node]));
    this.score = createScore();
    this.targets = [];
    this.queue = Promise.resolve();
    this.saveQueue = Promise.resolve();
    this.onEscape = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.close();
      }
    };
    this.onPageHide = () => this.close();
    this.onViewportResize = () => {
      this.rect = fitRect(this.rect, this.viewport());
      this.renderRect();
      this.reset();
      this.save();
    };
    this.bindEvents();
  }

  viewport() {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  toggle() {
    this.enqueue(async () => {
      if (this.host.isConnected) this.close();
      else await this.open();
    }, "The trainer could not open. Close it and try again.");
  }

  enqueue(action, message) {
    this.queue = this.queue.then(action).catch((error) => {
      console.error("Warm Me Up action failed:", error);
      this.showError(message);
    });
  }

  restart() {
    this.enqueue(async () => {
      if (!this.host.isConnected) return;
      this.close();
      await this.open();
    }, "The trainer could not restart. Close it and try again.");
  }

  resetDefaults() {
    this.enqueue(async () => {
      this.preferences.inert = true;
      try {
        await this.saveQueue;
        await api.storage.local.remove([...Object.keys(DEFAULTS), "rect"]);
        this.settings = sanitizeSettings();
        this.rect = fitRect(undefined, this.viewport());
        if (this.host.isConnected) {
          this.error.hidden = true;
          this.renderSettings();
          this.renderRect();
          this.reset();
        }
      } finally {
        this.preferences.inert = false;
      }
    }, "Defaults could not be restored. Please try again.");
  }

  async open() {
    await this.saveQueue;
    let storageError;
    try {
      const stored = await api.storage.local.get([...Object.keys(DEFAULTS), "rect"]);
      this.settings = sanitizeSettings(stored);
    } catch (error) {
      console.error("Warm Me Up could not read preferences:", error);
      storageError = "Saved preferences could not be loaded. Defaults are being used.";
      this.settings = sanitizeSettings();
    }
    this.rect = fitRect(this.settings.rect, this.viewport());
    this.previousFocus = document.activeElement;
    this.preferences.hidden = true;
    this.shadow.querySelector('[data-action="settings"]').setAttribute("aria-expanded", "false");
    this.error.hidden = true;
    this.renderSettings();
    this.renderRect();
    document.documentElement.append(this.host);
    this.reset();
    window.addEventListener("keydown", this.onEscape, true);
    window.addEventListener("resize", this.onViewportResize);
    window.addEventListener("pagehide", this.onPageHide);
    this.interval = window.setInterval(() => this.renderScore(), 100);
    this.shadow.querySelector('[data-action="settings"]').focus({ preventScroll: true });
    if (storageError) this.showError(storageError);
    this.playSound("reload");
  }

  close() {
    if (!this.host.isConnected) return;
    const restoreFocus = document.activeElement === this.host;
    this.finishGesture();
    window.clearInterval(this.interval);
    window.removeEventListener("keydown", this.onEscape, true);
    window.removeEventListener("resize", this.onViewportResize);
    window.removeEventListener("pagehide", this.onPageHide);
    this.host.remove();
    this.targets = [];
    if (restoreFocus && this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
  }

  bindEvents() {
    for (const type of ["click", "dblclick", "pointerdown", "pointerup", "pointermove",
      "mousedown", "mouseup", "contextmenu", "keydown", "keyup", "wheel"]) {
      this.host.addEventListener(type, (event) => event.stopPropagation());
    }
    this.shadow.addEventListener("click", (event) => {
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "close") this.close();
      if (action === "restart") this.restart();
      if (action === "defaults") this.resetDefaults();
      if (action === "settings" || action === "done") {
        this.preferences.hidden = action === "done" || !this.preferences.hidden;
        if (!this.preferences.hidden) {
          this.score = pauseScore(this.score, performance.now());
          this.renderScore();
        }
        this.shadow.querySelector('[data-action="settings"]')
          .setAttribute("aria-expanded", String(!this.preferences.hidden));
      }
    });
    this.play.addEventListener("click", (event) => {
      if (!this.preferences.hidden || !this.notice.hidden || event.button !== 0 || this.gesture) return;
      const button = event.target.closest(".sphere");
      const index = this.targets.findIndex((target) => target.button === button);
      this.playSound(index === -1 ? "missed" : "gunshot");
      this.score = recordShot(this.score, index !== -1, performance.now());
      if (index !== -1) {
        try {
          const target = createTarget(
            this.targets.filter((_, position) => position !== index),
            this.play.clientWidth, this.play.clientHeight,
            this.settings.sizeVariation,
          );
          this.targets[index] = { ...target, button };
          this.positionTarget(this.targets[index]);
        } catch (error) {
          this.placementError(error);
        }
      }
      this.renderScore();
    });
    this.preferences.addEventListener("input", (event) => {
      const input = event.target;
      if (input.name === "count") {
        if (!input.validity.valid || input.value === "") return;
        this.settings.count = Number(input.value);
        this.renderCount();
      } else if (input.name === "color") {
        this.settings.color = input.value;
      } else if (input.name === "opacity") {
        this.settings.opacity = Number(input.value) / 100;
      } else if (input.name === "volume") {
        this.settings.volume = Number(input.value) / 100;
        this.renderVolume();
      } else if (input.name === "sizeVariation") {
        this.settings.sizeVariation = Number(input.value);
        this.renderSizeVariation();
      } else return;
      this.renderColors();
      this.reset();
      this.save({ [input.name]: this.settings[input.name] });
    });
    this.preferences.addEventListener("change", () => this.renderSettings());
    for (const [selector, mode] of [[".header", "move"], [".resize", "resize"]]) {
      const handle = this.shadow.querySelector(selector);
      handle.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || event.target.closest(".control") || this.gesture) return;
        event.preventDefault();
        this.gesture = {
          mode, handle, pointerId: event.pointerId,
          x: event.clientX, y: event.clientY, rect: { ...this.rect }, changed: false,
        };
        this.panel.dataset.interacting = "";
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener("pointermove", (event) => {
        if (!this.gesture || this.gesture.pointerId !== event.pointerId) return;
        const { rect, x, y } = this.gesture;
        const dx = event.clientX - x;
        const dy = event.clientY - y;
        const next = fitRect(mode === "move"
          ? { ...rect, x: rect.x + dx, y: rect.y + dy }
          : { ...rect, width: rect.width + dx, height: rect.height + dy }, this.viewport());
        if (Object.keys(next).every((key) => next[key] === this.rect[key])) return;
        this.gesture.changed = true;
        this.rect = next;
        this.renderRect();
        this.score = createScore();
        this.renderScore();
      });
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        handle.addEventListener(type, () => this.finishGesture());
      }
      handle.addEventListener("keydown", (event) => {
        if (event.target !== handle || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const step = event.shiftKey ? 32 : 8;
        const dx = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
        const dy = event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0;
        this.rect = fitRect(mode === "move"
          ? { ...this.rect, x: this.rect.x + dx, y: this.rect.y + dy }
          : { ...this.rect, width: this.rect.width + dx, height: this.rect.height + dy }, this.viewport());
        this.renderRect();
        this.reset();
        this.save();
      });
    }
  }

  finishGesture() {
    if (!this.gesture) return;
    const { handle, pointerId, changed } = this.gesture;
    this.gesture = null;
    delete this.panel.dataset.interacting;
    if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    if (changed) {
      this.reset();
      this.save();
    }
  }

  renderRect() {
    Object.assign(this.panel.style, {
      left: `${this.rect.x}px`, top: `${this.rect.y}px`,
      width: `${this.rect.width}px`, height: `${this.rect.height}px`,
    });
  }

  renderColors() {
    this.panel.style.setProperty("--opacity", this.settings.opacity);
    this.panel.style.setProperty("--sphere-color", this.settings.color);
  }

  renderSettings() {
    this.renderCount();
    this.shadow.querySelector('[name="color"]').value = this.settings.color;
    this.shadow.querySelector('[name="opacity"]').value = this.settings.opacity * 100;
    this.renderVolume();
    this.renderSizeVariation();
    this.renderColors();
  }

  renderCount() {
    this.shadow.querySelector('[name="count"]').value = this.settings.count;
    this.shadow.querySelector("[data-count-label]").textContent = this.settings.count;
  }

  renderSizeVariation() {
    const label = `${this.settings.sizeVariation}%`;
    const input = this.shadow.querySelector('[name="sizeVariation"]');
    input.value = this.settings.sizeVariation;
    input.setAttribute("aria-valuetext", label);
    this.shadow.querySelector("[data-size-variation-label]").textContent = label;
  }

  renderVolume() {
    const percent = Math.round(this.settings.volume * 100);
    const label = percent === 0 ? "Muted" : `${percent}%`;
    const input = this.shadow.querySelector('[name="volume"]');
    input.value = percent;
    input.setAttribute("aria-valuetext", label);
    this.shadow.querySelector("[data-volume-label]").textContent = label;
  }

  reset() {
    this.score = createScore();
    this.renderScore();
    for (const button of this.play.querySelectorAll(".sphere")) button.remove();
    this.targets = [];
    const minimum = minimumSize(this.viewport());
    this.notice.hidden = this.rect.width >= minimum.width && this.rect.height >= minimum.height;
    if (!this.notice.hidden) {
      this.notice.textContent = "The browser window is too small. Enlarge it to start training.";
      return;
    }
    try {
      for (let index = 0; index < this.settings.count; index++) {
        const target = createTarget(
          this.targets, this.play.clientWidth, this.play.clientHeight, this.settings.sizeVariation,
        );
        const button = document.createElement("button");
        button.type = "button";
        button.className = "sphere";
        button.setAttribute("aria-label", `Target ${index + 1}`);
        const entry = { ...target, button };
        this.positionTarget(entry);
        this.targets.push(entry);
        this.play.append(button);
      }
    } catch (error) {
      this.placementError(error);
    }
  }

  positionTarget({ x, y, diameter, button }) {
    Object.assign(button.style, {
      left: `${x - diameter / 2}px`, top: `${y - diameter / 2}px`,
      width: `${diameter}px`, height: `${diameter}px`,
    });
  }

  placementError(error) {
    console.error("Warm Me Up could not place targets:", error);
    for (const target of this.targets) target.button.remove();
    this.targets = [];
    this.notice.textContent = "Not enough space for targets. Enlarge the trainer or browser window.";
    this.notice.hidden = false;
  }

  renderScore() {
    const started = this.score.startedAt !== null;
    const paused = this.score.pausedAt !== null;
    this.startPrompt.hidden = started;
    this.pausePrompt.hidden = !paused;
    this.statistics.hidden = !started || paused;
    const metrics = scoreMetrics(this.score, performance.now());
    this.stats.hits.textContent = this.score.hits;
    this.stats.misses.textContent = this.score.misses;
    this.stats.time.textContent = `${metrics.elapsed.toFixed(1)}s`;
    this.stats.speed.textContent = metrics.speed.toFixed(2);
    this.stats.accuracy.textContent = metrics.accuracy === null ? "--" : `${metrics.accuracy.toFixed(0)}%`;
  }

  async playSound(sound) {
    try {
      const response = await api.runtime.sendMessage({ type: SOUND_REQUEST, sound });
      if (!response?.ok) throw new Error(response?.error ?? "The sound service did not respond.");
    } catch (error) {
      console.error("Warm Me Up could not play a sound:", error);
      this.showError("Sound playback failed. Check the browser's audio settings.");
    }
  }

  save(changes = { rect: { ...this.rect } }) {
    this.saveQueue = this.saveQueue
      .then(() => api.storage.local.set(changes))
      .catch((error) => {
        console.error("Warm Me Up could not save preferences:", error);
        this.showError("Preferences could not be saved. Your latest changes may be lost.");
      });
  }

  showError(message) {
    this.error.textContent = message;
    this.error.hidden = false;
  }
}

if (!globalThis[INSTANCE]) globalThis[INSTANCE] = new Trainer();
globalThis[INSTANCE].toggle();
