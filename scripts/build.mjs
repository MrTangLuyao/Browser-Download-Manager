import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { Script } from 'node:vm'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g,'\n').trim()
const file = name => read('extension/' + name)
const js = name => file(name + '.js').replace(/^import .*$/gm,'').replace(/^export /gm,'').trim()
function replace(source, from, to) {
  if (source.split(from).length !== 2) throw Error('请检查脚本入口 ' + from)
  return source.replace(from, () => to)
}

const {version} = JSON.parse(file('manifest.json'))
const repo = 'MrTangLuyao/Browser-Download-Manager'
const home = 'https://github.com/' + repo
const raw = 'https://raw.githubusercontent.com/' + repo + '/main/'
const path = 'userscript/browser-download-manager.user.js'
const icon = readFileSync(new URL('../extension/128.png',import.meta.url)).toString('base64')
const body = name => file(name+'.html').split('<body>')[1].split('</body>')[0]
const html = (body('panel')+body('settings')).replaceAll('src="128.png"', 'src="data:image/png;base64,' + icon + '"')
const css = [replace(file('base.css'), ':root{', '.panel{'), file('panel.css'), file('settings.css'), read('scripts/panel.css')].join('\n')
const header = `// ==UserScript==
// @name         BDM Browser Download Manager
// @namespace    ${home}
// @version      ${version}
// @description  浏览器多线程下载，支持批量下载、暂停续传和限速。
// @icon         ${raw}extension/128.png
// @author       MrTangLuyao
// @license      MIT
// @homepageURL  ${home}
// @supportURL   ${home}/issues
// @updateURL    ${raw + path}
// @downloadURL  ${raw + path}
// @match        https://*/*
// @match        http://*/*
// @noframes
// @run-at       document-start
// @grant        GM_info
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      *
// @sandbox      DOM
// @inject-into  content
// ==/UserScript==`

const source = `${header}

(() => {
'use strict'
if (window.top !== window.self) return
const version = ${JSON.stringify(version)}
const panelHTML = ${JSON.stringify(html)}
const panelCSS = ${JSON.stringify(css)}
${js('defaults')}
${js('settings')}
${js('meta')}
${js('links')}
${js('sha256')}
${read('scripts/requests.js')}
const fetch = gmFetch
${js('archive')}
${replace(js('stats'),'globalThis.BDM =','const BDM =').replace("complete:'已保存'","complete:'已提交保存'")}

function installCapture(chrome) {
${js('capture')}
}

function installTransfer(self, postMessage, navigator) {
${replace(js('transfer'), 'const count = writer.read(', 'const count = await writer.read(')}
}

function installEngine(chrome, Worker, navigator, crypto, URL) {
${js('engine')}
}

async function installPanel(document, chrome) {
${js('panel').replaceAll('已保存 ', '已提交保存 ')}
}

${read('scripts/file.js')}

${read('scripts/adapter.js')}
})()
`
new Script(source, {filename:path})
mkdirSync(new URL('../userscript/',import.meta.url), {recursive:true})
writeFileSync(new URL('../' + path,import.meta.url), source)
console.log(path, version)
