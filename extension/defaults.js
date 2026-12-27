export const defaults = {
  auto:true, limit:32, simultaneous:2, perSite:2, speedLimit:0, globalLimit:0, maxRetries:3,
  sortFiles:false, saveAs:false, folder:'', skip:'', floating:true, types:''
}

export function readSettings(msg) {
  const changes = {}
  for (const key of ['auto','floating','sortFiles','saveAs']) {
    if (typeof msg[key] === 'boolean') changes[key] = msg[key]
  }
  for (const key of ['skip','types','folder']) {
    if (typeof msg[key] === 'string') changes[key] = msg[key].trim().slice(0,1200)
  }
  for (const [key,min,max] of [['limit',1,defaults.limit],['simultaneous',1,6],['perSite',1,6],
    ['maxRetries',0,8],['speedLimit',0,1048576],['globalLimit',0,1048576]]) {
    if (Number.isInteger(msg[key]) && msg[key] >= min && msg[key] <= max) changes[key] = msg[key]
  }
  return changes
}
