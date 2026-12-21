const api = globalThis.browser ?? globalThis.chrome;

api.runtime.onInstalled.addListener(() => api.storage.local.remove("volume").catch((error) => {
  console.error("Warm Me Up could not remove an obsolete preference:", error);
}));

api.action.onClicked.addListener((tab) => toggle(tab).catch((error) => {
  console.error("Warm Me Up could not update its toolbar status:", error);
}));

async function toggle(tab) {
  if (!Number.isInteger(tab.id)) return;
  try {
    await api.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    await api.action.setBadgeText({ tabId: tab.id, text: "" });
    await api.action.setTitle({ tabId: tab.id, title: "Toggle Warm Me Up" });
  } catch (error) {
    console.warn("Warm Me Up could not open on this page:", error);
    await api.action.setBadgeText({ tabId: tab.id, text: "!" });
    await api.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#b42318" });
    await api.action.setTitle({
      tabId: tab.id,
      title: "Warm Me Up is unavailable on this page. Try a regular website.",
    });
  }
}
