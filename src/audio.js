import { AUDIO_REQUEST, VOLUME_REQUEST, createSoundPlayer, registerSoundMessages } from "./sound.js";

const api = globalThis.browser ?? globalThis.chrome;
const play = createSoundPlayer(api);
registerSoundMessages(api, AUDIO_REQUEST, play);
registerSoundMessages(api, VOLUME_REQUEST, (_sound, volume) => play.setVolume(volume));
