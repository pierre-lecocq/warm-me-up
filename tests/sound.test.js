import { test } from "node:test";
import assert from "node:assert/strict";
import { AUDIO_REQUEST, SOUND_REQUEST, VOLUME_REQUEST, createSoundPlayer, createSoundService, registerSoundMessages } from "../src/sound.js";

function playerApi(volume = 1) {
  let listener;
  return {
    runtime: { getURL: (file) => `extension://${file}` },
    storage: {
      local: { get: async () => ({ volume }) },
      onChanged: { addListener: (value) => { listener = value; } },
    },
    changeVolume(value) {
      volume = value;
      listener({ volume: { newValue: value } }, "local");
    },
  };
}

test("each sound gets one non-looping playback and rapid shots can overlap", async () => {
  const instances = [];
  class FakeAudio {
    constructor(url) {
      this.url = url;
      this.plays = 0;
      instances.push(this);
    }
    addEventListener() {}
    async play() { this.plays++; }
  }
  const play = createSoundPlayer(playerApi(), FakeAudio);
  await Promise.all([play("reload"), play("gunshot"), play("gunshot"), play("missed"), play("missed")]);
  assert.deepEqual(instances.map((audio) => audio.url), [
    "extension://sfx/reload01.wav", "extension://sfx/gunshot01.wav", "extension://sfx/gunshot01.wav",
    "extension://sfx/missed01.wav", "extension://sfx/missed01.wav",
  ]);
  assert.ok(instances.every((audio) => audio.plays === 1 && audio.loop === false));
  await assert.rejects(play("../other.wav"), /Unknown sound/);
  assert.equal(instances.length, 5);
});

test("audio playback rejection is propagated", async () => {
  class BlockedAudio {
    addEventListener() {}
    async play() { throw new Error("Playback blocked"); }
  }
  const play = createSoundPlayer(playerApi(), BlockedAudio);
  await assert.rejects(play("reload"), /Playback blocked/);
});

test("saved volume applies to all effects and slider changes immediately adjust active sounds", async () => {
  const instances = [];
  class FakeAudio {
    constructor() { instances.push(this); }
    addEventListener() {}
    async play() {}
  }
  const play = createSoundPlayer(playerApi(), FakeAudio);
  await play("reload", 0.35);
  assert.equal(instances[0].volume, 0.35);
  play.setVolume(0);
  assert.equal(instances[0].volume, 0);
  await play("gunshot", 0);
  assert.equal(instances[1].volume, 0);
  play.setVolume(1);
  assert.ok(instances.every((audio) => audio.volume === 1));
  await play("missed");
  assert.equal(instances[2].volume, 1);
});

test("a stale volume read cannot undo a more recent mute change", async () => {
  let resolveRead;
  let audio;
  class FakeAudio {
    constructor() { audio = this; }
    addEventListener() {}
    async play() {}
  }
  const api = playerApi();
  api.storage.local.get = () => new Promise((resolve) => { resolveRead = resolve; });
  const play = createSoundService(api, () => createSoundPlayer(api, FakeAudio));
  const pending = play("reload");
  api.changeVolume(0);
  resolveRead({ volume: 1 });
  await pending;
  assert.equal(audio.volume, 0);
});

test("concurrent Chrome requests share one offscreen document and each play once", async () => {
  const creations = [];
  const messages = [];
  let exists = false;
  const api = {
    storage: playerApi().storage,
    runtime: {
      getURL: (file) => `extension://${file}`,
      getContexts: async () => exists ? [{}] : [],
      sendMessage: async (message) => { messages.push(message); return { ok: true }; },
    },
    offscreen: {
      createDocument: async (details) => { creations.push(details); exists = true; },
    },
  };
  const play = createSoundService(api);
  await Promise.all([play("reload"), play("gunshot"), play("gunshot")]);
  assert.equal(creations.length, 1);
  assert.deepEqual(creations[0].reasons, ["AUDIO_PLAYBACK"]);
  assert.deepEqual(messages, ["reload", "gunshot", "gunshot"]
    .map((sound) => ({ type: AUDIO_REQUEST, sound, volume: 1 })));
  await play("gunshot");
  assert.equal(creations.length, 1);
  exists = false;
  await play("reload");
  assert.equal(creations.length, 2);
});

test("Chrome sends live volume changes to the existing offscreen player without replaying audio", async () => {
  const api = playerApi(0.5);
  const messages = [];
  api.offscreen = {};
  api.runtime.getContexts = async () => [{}];
  api.runtime.sendMessage = async (message) => { messages.push(message); return { ok: true }; };
  const play = createSoundService(api);
  await play("reload");
  api.changeVolume(0);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(messages, [
    { type: AUDIO_REQUEST, sound: "reload", volume: 0.5 },
    { type: VOLUME_REQUEST, volume: 0 },
  ]);
});

test("Firefox applies saved and live volume using its background player without offscreen APIs", async () => {
  const api = playerApi();
  const calls = [];
  const volumeUpdates = [];
  let players = 0;
  const fakePlayer = async (name, volume) => calls.push([name, volume]);
  fakePlayer.setVolume = (volume) => volumeUpdates.push(volume);
  const play = createSoundService(api, () => {
    players++;
    return fakePlayer;
  });
  await play("reload");
  api.changeVolume(0);
  await play("gunshot");
  assert.equal(players, 1);
  assert.deepEqual(calls, [["reload", 1], ["gunshot", 0]]);
  assert.deepEqual(volumeUpdates, [0]);
});

test("offscreen creation and playback failures are not swallowed", async () => {
  const api = {
    storage: playerApi().storage,
    runtime: {
      getURL: (file) => file,
      getContexts: async () => [],
      sendMessage: async () => ({ ok: false, error: "Playback blocked" }),
    },
    offscreen: { createDocument: async () => { throw new Error("Creation failed"); } },
  };
  const play = createSoundService(api);
  await assert.rejects(play("reload"), /Creation failed/);
  api.offscreen.createDocument = async () => {};
  await assert.rejects(play("reload"), /Playback blocked/);
});

test("sound message listeners ignore unrelated traffic and reply once after playback", async () => {
  let listener;
  const played = [];
  const replies = [];
  registerSoundMessages(
    { runtime: { onMessage: { addListener: (value) => { listener = value; } } } },
    SOUND_REQUEST, async (sound) => played.push(sound),
  );
  assert.equal(listener({ type: "unrelated" }, {}, (value) => replies.push(value)), false);
  assert.equal(listener({ type: SOUND_REQUEST, sound: "reload" }, {}, (value) => replies.push(value)), true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(played, ["reload"]);
  assert.deepEqual(replies, [{ ok: true }]);
});
