import { DEFAULTS, sanitizeVolume } from "./model.js";

export const SOUND_REQUEST = "warm-me-up:play-sound";
export const AUDIO_REQUEST = "warm-me-up:audio";
export const VOLUME_REQUEST = "warm-me-up:volume";
export const SOUND_FILES = Object.freeze({
  reload: "sfx/reload01.wav",
  gunshot: "sfx/gunshot01.wav",
  missed: "sfx/missed01.wav",
});

function soundFile(name) {
  if (!Object.hasOwn(SOUND_FILES, name)) throw new Error("Unknown sound effect.");
  return SOUND_FILES[name];
}

export function createSoundPlayer(api, AudioClass = globalThis.Audio) {
  const active = new Set();
  const applyVolume = (value) => {
    const volume = sanitizeVolume(value);
    for (const audio of active) audio.volume = volume;
  };
  const play = async (name, requestedVolume = DEFAULTS.volume) => {
    const file = soundFile(name);
    const volume = sanitizeVolume(requestedVolume);
    applyVolume(volume);
    const audio = new AudioClass(api.runtime.getURL(file));
    audio.loop = false;
    audio.volume = volume;
    active.add(audio);
    audio.addEventListener("ended", () => active.delete(audio), { once: true });
    audio.addEventListener("error", () => {
      active.delete(audio);
      console.error("Warm Me Up sound playback failed:", audio.error);
    }, { once: true });
    try {
      await audio.play();
    } catch (error) {
      active.delete(audio);
      throw error;
    }
  };
  play.setVolume = applyVolume;
  return play;
}

export function createSoundService(api, makePlayer = () => createSoundPlayer(api)) {
  let creating;
  let player;
  let volume = DEFAULTS.volume;
  let revision = 0;

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !Object.hasOwn(changes, "volume")) return;
    revision++;
    volume = sanitizeVolume(changes.volume.newValue);
    updateActiveVolume().catch((error) => {
      console.error("Warm Me Up could not update active sound volume:", error);
    });
  });

  async function sendAudioMessage(message) {
    const response = await api.runtime.sendMessage(message);
    if (!response?.ok) throw new Error(response?.error ?? "The audio document did not respond.");
  }

  async function updateActiveVolume() {
    if (!api.offscreen) {
      player?.setVolume(volume);
      return;
    }
    if (creating) await creating;
    const contexts = await audioContexts();
    if (contexts.length > 0) await sendAudioMessage({ type: VOLUME_REQUEST, volume });
  }

  function audioContexts() {
    return api.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [api.runtime.getURL("audio.html")],
    });
  }

  async function ensureAudioDocument() {
    if (creating) return creating;
    creating = (async () => {
      const contexts = await audioContexts();
      if (contexts.length === 0) {
        await api.offscreen.createDocument({
          url: "audio.html",
          reasons: ["AUDIO_PLAYBACK"],
          justification: "Play local reload, gunshot, and miss effects during cursor warm-ups.",
        });
      }
    })();
    try {
      await creating;
    } finally {
      creating = undefined;
    }
  }

  return async (name) => {
    soundFile(name);
    const requestedRevision = revision;
    const stored = await api.storage.local.get("volume");
    // A slider change takes precedence over an older in-flight storage read.
    if (requestedRevision === revision) volume = sanitizeVolume(stored.volume);
    if (!api.offscreen) {
      player ??= makePlayer();
      await player(name, volume);
      return;
    }
    await ensureAudioDocument();
    await sendAudioMessage({ type: AUDIO_REQUEST, sound: name, volume });
  };
}

export function registerSoundMessages(api, type, play) {
  api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== type) return false;
    Promise.resolve().then(() => play(message.sound, message.volume)).then(
      () => sendResponse({ ok: true }),
      (error) => {
        console.error("Warm Me Up could not play a sound:", error);
        sendResponse({ ok: false, error: "Sound playback failed. Check the browser's audio settings." });
      },
    );
    return true;
  });
}

