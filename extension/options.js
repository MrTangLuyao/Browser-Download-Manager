import { mountSettings } from './settings.js'

BDM.ripple(document)
mountSettings(document.querySelector('#prefs'), {
  version:chrome.runtime.getManifest().version,
  close:async () => {
    const tab = await chrome.tabs.getCurrent()
    if (tab) chrome.tabs.remove(tab.id)
    else window.close()
  },
  send:data => chrome.runtime.sendMessage(data),
  watch:apply => chrome.storage.onChanged.addListener((changes,area) => {
    if (area==='session') apply(Object.fromEntries(Object.entries(changes).map(([k,v]) => [k,v.newValue])))
  })
})
