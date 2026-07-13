// Opens the welcome / what's-new page automatically after install and update.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install' || details.reason === 'update') {
    const version = chrome.runtime.getManifest().version;
    const url = chrome.runtime.getURL(
      `welcome.html?reason=${details.reason}&v=${encodeURIComponent(version)}`
    );
    chrome.tabs.create({ url });
  }
});
