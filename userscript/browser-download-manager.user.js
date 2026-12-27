// ==UserScript==
// @name         BDM Browser Download Manager
// @namespace    https://github.com/MrTangLuyao/Browser-Download-Manager
// @version      0.0.1
// @description  浏览器多线程下载，支持批量下载、暂停续传和限速。
// @icon         https://raw.githubusercontent.com/MrTangLuyao/Browser-Download-Manager/main/extension/128.png
// @author       MrTangLuyao
// @license      MIT
// @homepageURL  https://github.com/MrTangLuyao/Browser-Download-Manager
// @supportURL   https://github.com/MrTangLuyao/Browser-Download-Manager/issues
// @updateURL    https://raw.githubusercontent.com/MrTangLuyao/Browser-Download-Manager/main/userscript/browser-download-manager.user.js
// @downloadURL  https://raw.githubusercontent.com/MrTangLuyao/Browser-Download-Manager/main/userscript/browser-download-manager.user.js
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
// ==/UserScript==

(() => {
'use strict'
if (window.top !== window.self) return
const version = "0.0.1"
const panelHTML = "\n<main id=\"manager\">\n  <header>\n    <div class=\"brand\"><img src=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAGdUlEQVR4nO2dv4tjVRTHX5Eif8EFCxEhpUXAaQSxsBfsbGKXSlIKF3WtZgsLWVhShBVktDHCFIILtrFQ2cJqZUlnQLhZHZeJmGHjGHevnOFGs0kmeT/uPefc+86BLwyZl7xzz/eT9+49772ZLAsUSpuG0uZIadNT2gyUNiOlzURpM1PaWNFOzVyNRq5mPVfDRiifvIbSpqm06ShthkqbOYOCpqK5qynUtknt81YobVpKm758u1E0c7VuUfu+Mv5EabNkUJi6aelqjw+CO9QfK20WDApRdy2cFzinBqVNW2kzZjBw0bMCT9qhze/K4Z61wJtuCOMbbuJBPUBRPvW9LR2d+acMBiUqptPKEIj50asaBHLYT0L9suZ3GSQv8qNiE0O31JPZfjpa5l4iuiaPrPPT0zhXs8h1laiTFYXR8SHzW9LeTVqLvdcO3MUF6iRFYXWy79svE7/0tdx5FJA1f63U3zS/WZebOV679Zu9892F/Wn6t724fHol+Bleg99R54ek2TMrAnerEXVSQfXih1P72b0LeyhgG9iWOl8EddYBGDJIKKj59yaXB81fBWxbAwiGK/Mbqd/Aeff+49zmrwLeQ513YM2vLhS5246pkwmmN+88Kmz+KuC91PkH1lHm7j2nTiSYvnmwKA0AvJc6/8DqZe4BBOpEgumv5dPSAMB7qfMPrEHmnkKhTiSIXv7o19LmrwI+g3ocATXK3KNI1IkIADSaZCk3gASAg5plDJIQAAglAAgA9EkIAAKAACAACAACgAAgAAgAAoAAIAAIAAKAACAACAACgAAgAAgAAoAAIAAIAAKAACAACAACgACQBgAv3Xxo3xj8fiX4uW4AYIyfHQDPfzC1N+7+YX9+tNwqNLwGv4NtUgUAe/ysAHj99pn95fyfgwWHbWDb1ACgGD8bAGBA8Bh23oBt4dCYCgAwlqLjx4IgOABwSMtD/q4iVIWAAwBFzV8F1AzjdBAcADivlY2qEFADUNb8VUDtogdg14SnSFSBgBKAquZbNzGMGgBY3viIshBQAeDD/FWEXiIGBQAK4SvKQEABgE/zIXxMhpMAwJaAABsA3+bb2AHwdQpYjyIQYAIQwnwb+ylAeZgE7oq8EGABEMr86CeBquIycF/kgQADgFDm21SWgWUbQXniEAShAQhpfjKNIFWiFVwk9kEQEoCQ5ifVCsYq2C4IQgFAMZboAaAoXAgAUjIfHQDsAvoGIDXzSQDALKRPAFI0nwwArIL6AiBV80kBwIDgnS/PK38OfEaq5pMDEBqC5RMen7ErOJjPAoDQEHAMLuazAaBOEHAynxUAdYCAm/nsAEgZAo7mswQgRQi4ms8WgJQg4Gw+awBSgIC7+ewBiBmCGMyPAoAYIYjF/GgAiAmCmMyPCoAYIIjN/OgA4AxBjOZHCQBHCGI1P1oAOEEQs/lRA8ABgtjNjx4ASghSMD8JACggSMX8ZADAhCAl85MCAAOC1MxPDoCQEKRofpIAhIAgVfOTBcAnBCmbnzQAPiBI3fzkAagCQR3MrwUAZSCoi/m1AUAx/mPN1KoNAIrpn2unVq0AWBeXf9hArdoCIBIARA6AGdXOn3vP2Fdvndm3Pj23b38+q5VgzDB2qAEhADMAYEJh/Ltf/Wl/mDyx96e21oIaQC2IQJgAACPMnb5wY2q/+PGSvPDcBDWB2iADMAIABpg7vf3tY/JicxXUBhmAAQDQw9rhKx+fkReZu6BGiAD0AIAjrB2+//WcvMDcBTVCBOAIAGgobeYYO/zk+wV5gbkLaoRkPnjeyCCUNkMBgIcQARhmq1DadDB2KqeAw0I8BXTWAWhiNIRkEnhYSJNA8LqZrYfSpo9BniwDrxfiMrCfbYbSpqW0WYbeuTSCdguxEQQet7YAcBCcYBAoreD/RdAKPtlp/tpRYIGUiFwMwr8YtLj2278GwTFiQiJcHe81f21FMGaQrMivxlsz/z0QtDEmhCI0gZftXOavQdBlkLjIj7qFzF+DAKU3IAqq7TV/AQDgQtEpg0GIyun0vws+AkHtVN38DQjkdBCP+t7M3wChK6sD1lqWnvAVgKAtfQKWGhde6lWAoOk6hmhtY9G1Wjgv8jV5PIPQcheQ5LSAr6Wr/f7ePiIIfcqnjGqkmas1vfGb4U4NHXePIcqNpjXR3NW0Q3KoLxNu6XjknjsYuCeQJnKU2KuZq9HI1aznauh/SefiX3MhC6Lj4AluAAAAAElFTkSuQmCC\" width=\"28\" height=\"28\" alt=\"\">BDM</div>\n    <nav aria-label=\"下载管理\">\n      <button id=\"addBtn\" aria-controls=\"add\" aria-pressed=\"true\">新建下载</button>\n      <button id=\"homeBtn\" aria-controls=\"home\" aria-pressed=\"false\">任务</button>\n    </nav>\n    <div class=\"utilities\">\n      <button id=\"library\" class=\"icon\" aria-label=\"下载记录\" title=\"下载记录\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3.5 11a8.6 8.6 0 1 1 .9 5M3.5 5.8V11h5.2M12 7.5V12l3 2\"/></svg></button>\n      <button id=\"expand\" class=\"icon\" aria-label=\"独立窗口\" title=\"独立窗口\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 4h7v7m0-7L10 14m0-9H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4\"/></svg></button>\n      <button id=\"settings\" class=\"icon\" aria-label=\"设置\" title=\"设置\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M10 2.9h4l.65 2.35 2.1 1.22 2.35-.57 2 3.4-1.7 1.8v2.1l1.7 1.75-2 3.4-2.35-.59-2.1 1.22L14 21.3h-4l-.65-2.32-2.1-1.22-2.35.59-2-3.4 1.7-1.75v-2.1L2.9 9.3l2-3.4 2.35.57 2.1-1.22L10 2.9zM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0\"/></svg></button>\n      <button id=\"close\" class=\"icon\" aria-label=\"关闭\" title=\"关闭\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 6l12 12M18 6 6 18\"/></svg></button>\n    </div>\n  </header>\n  <div id=\"scroll\">\n    <section id=\"home\" hidden>\n      <div id=\"filters\" hidden>\n        <label class=\"search\"><svg aria-hidden=\"true\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM15.5 15.5 21 21\"/></svg><input id=\"search\" type=\"search\" placeholder=\"搜索文件或来源\" aria-label=\"搜索文件或来源\"></label>\n        <select id=\"state\" aria-label=\"状态\"><option value=\"\">全部状态</option><option value=\"running\">下载中</option><option value=\"waiting\">等待中</option><option value=\"paused\">已暂停</option><option value=\"failed\">失败</option><option value=\"complete\">已完成</option></select>\n        <select id=\"category\" aria-label=\"分类\"><option value=\"\">全部类型</option><option>压缩包</option><option>程序</option><option>文档</option><option>视频</option><option>音频</option><option>图片</option><option>其他</option></select>\n      </div>\n      <div class=\"scrollable\" id=\"taskList\">\n        <div id=\"tasks\"></div>\n        <p id=\"none\" hidden>暂无任务</p>\n      </div>\n      <div id=\"bulk\" hidden>\n        <button id=\"pauseAll\">全部暂停</button><button id=\"resumeAll\">全部继续</button>\n        <button id=\"saveList\" title=\"导出原始链接，可能包含私人访问参数\">导出链接</button><button id=\"clear\">清除已完成</button>\n      </div>\n    </section>\n    <section id=\"add\">\n      <form autocomplete=\"off\">\n        <div class=\"form-page\">\n        <div class=\"scrollable\" id=\"formFields\">\n          <label class=\"field urls\">\n            <textarea id=\"urls\" rows=\"4\" placeholder=\"每行一个链接\" spellcheck=\"false\" required></textarea>\n            <span>下载链接</span>\n          </label>\n          <div class=\"tools\">\n            <button type=\"button\" id=\"grab\"><svg aria-hidden=\"true\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3m8 0h3a1 1 0 0 0 1-1v-3M3 12h18\"/></svg>当前页面</button>\n            <button type=\"button\" id=\"import\"><svg aria-hidden=\"true\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9l-6-6zm0 0v6h6m-7 9v-6m-3 3 3-3 3 3\"/></svg>导入文本</button>\n            <button type=\"button\" id=\"zip\"><svg aria-hidden=\"true\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 4h18v5H3zM5 9v11h14V9m-9 4h4\"/></svg>查看 ZIP</button>\n            <input id=\"textfile\" type=\"file\" accept=\".txt,.lst,.csv\" hidden>\n          </div>\n        </div>\n          <label class=\"field name\"><input id=\"filename\" type=\"text\" maxlength=\"180\" placeholder=\"默认使用原文件名\"><span>文件名</span></label>\n          <details id=\"options\">\n            <summary>下载选项<svg aria-hidden=\"true\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"m6 9 6 6 6-6\"/></svg></summary>\n            <div class=\"option-fields scrollable\">\n              <label class=\"field\"><input id=\"subdir\" type=\"text\" maxlength=\"60\" placeholder=\"跟随设置\"><span>下载子目录</span></label>\n              <label class=\"field\"><input id=\"rate\" type=\"number\" min=\"0\" max=\"1048576\" placeholder=\"0 表示不限速\"><span>单任务限速</span><small>KB/s</small></label>\n              <label class=\"field\"><input id=\"hash\" type=\"text\" spellcheck=\"false\" placeholder=\"仅限单个文件\"><span>SHA256 校验值</span></label>\n            </div>\n          </details>\n        </div>\n        <div class=\"start\">\n          <select id=\"when\" aria-label=\"启动方式\"><option value=\"now\">立即开始</option><option value=\"hold\">暂不开始</option><option value=\"timer\">定时开始</option></select>\n          <input type=\"datetime-local\" id=\"date\" aria-label=\"开始时间\" hidden>\n          <button type=\"submit\" class=\"primary\"><svg aria-hidden=\"true\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 3v12m-5-5 5 5 5-5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2\"/></svg>下载</button>\n        </div>\n      </form>\n    </section>\n    <section id=\"picker\" hidden>\n      <div class=\"tools\">\n        <button id=\"dismiss\" class=\"icon\" aria-label=\"返回\" title=\"返回\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M20 12H4m7-7-7 7 7 7\"/></svg></button>\n        <label class=\"search\"><svg aria-hidden=\"true\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM15.5 15.5 21 21\"/></svg><input type=\"search\" id=\"find\" placeholder=\"搜索链接\" aria-label=\"搜索\"></label>\n        <select id=\"kind\" aria-label=\"链接类型\"><option value=\"\">全部</option><option>文件</option><option>视频</option><option>音频</option><option>图片</option><option>网页</option></select>\n      </div>\n      <div class=\"scrollable\" id=\"choices\"></div>\n      <div class=\"pick-bar\"><button id=\"selectAll\">全选</button><span id=\"count\"></span><button id=\"pick\" class=\"primary\">添加</button></div>\n    </section>\n  </div>\n  <p id=\"message\" class=\"toast\" role=\"alert\" hidden></p>\n</main>\n<template id=\"task\">\n  <article>\n    <div class=\"brief\"><b></b><span></span></div>\n    <div class=\"meter\"><i></i></div>\n    <div class=\"transfer\"><span></span><span></span></div>\n    <div class=\"error\" hidden></div>\n    <div class=\"actions\">\n      <button class=\"details\" aria-expanded=\"false\">详情<svg aria-hidden=\"true\" width=\"15\" height=\"15\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"2\"><path d=\"m6 9 6 6 6-6\"/></svg></button>\n      <button class=\"cmd\"></button><button class=\"front\">优先下载</button><button class=\"native\">浏览器下载</button>\n      <button class=\"speedBtn\">限速</button><button class=\"copy\">复制链接</button><button class=\"cancel\"></button>\n    </div>\n    <div class=\"limitBox\" hidden><label class=\"field\"><input type=\"number\" min=\"0\" max=\"1048576\" required placeholder=\"0 表示不限速\"><span>限速</span><small>KB/s</small></label><button class=\"primary\">应用</button></div>\n    <div class=\"confirm\" hidden><span>取消下载并清理临时文件？</span><button>保留</button><button class=\"danger\">取消下载</button></div>\n  </article>\n</template>\n\n<section id=\"prefs\" aria-label=\"BDM 设置\">\n  <div class=\"settings-layout\">\n    <div class=\"identity\"><img src=\"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAGdUlEQVR4nO2dv4tjVRTHX5Eif8EFCxEhpUXAaQSxsBfsbGKXSlIKF3WtZgsLWVhShBVktDHCFIILtrFQ2cJqZUlnQLhZHZeJmGHjGHevnOFGs0kmeT/uPefc+86BLwyZl7xzz/eT9+49772ZLAsUSpuG0uZIadNT2gyUNiOlzURpM1PaWNFOzVyNRq5mPVfDRiifvIbSpqm06ShthkqbOYOCpqK5qynUtknt81YobVpKm758u1E0c7VuUfu+Mv5EabNkUJi6aelqjw+CO9QfK20WDApRdy2cFzinBqVNW2kzZjBw0bMCT9qhze/K4Z61wJtuCOMbbuJBPUBRPvW9LR2d+acMBiUqptPKEIj50asaBHLYT0L9suZ3GSQv8qNiE0O31JPZfjpa5l4iuiaPrPPT0zhXs8h1laiTFYXR8SHzW9LeTVqLvdcO3MUF6iRFYXWy79svE7/0tdx5FJA1f63U3zS/WZebOV679Zu9892F/Wn6t724fHol+Bleg99R54ek2TMrAnerEXVSQfXih1P72b0LeyhgG9iWOl8EddYBGDJIKKj59yaXB81fBWxbAwiGK/Mbqd/Aeff+49zmrwLeQ513YM2vLhS5246pkwmmN+88Kmz+KuC91PkH1lHm7j2nTiSYvnmwKA0AvJc6/8DqZe4BBOpEgumv5dPSAMB7qfMPrEHmnkKhTiSIXv7o19LmrwI+g3ocATXK3KNI1IkIADSaZCk3gASAg5plDJIQAAglAAgA9EkIAAKAACAACAACgAAgAAgAAoAAIAAIAAKAACAACAACgAAgAAgAAoAAIAAIAAKAACAACAACgACQBgAv3Xxo3xj8fiX4uW4AYIyfHQDPfzC1N+7+YX9+tNwqNLwGv4NtUgUAe/ysAHj99pn95fyfgwWHbWDb1ACgGD8bAGBA8Bh23oBt4dCYCgAwlqLjx4IgOABwSMtD/q4iVIWAAwBFzV8F1AzjdBAcADivlY2qEFADUNb8VUDtogdg14SnSFSBgBKAquZbNzGMGgBY3viIshBQAeDD/FWEXiIGBQAK4SvKQEABgE/zIXxMhpMAwJaAABsA3+bb2AHwdQpYjyIQYAIQwnwb+ylAeZgE7oq8EGABEMr86CeBquIycF/kgQADgFDm21SWgWUbQXniEAShAQhpfjKNIFWiFVwk9kEQEoCQ5ifVCsYq2C4IQgFAMZboAaAoXAgAUjIfHQDsAvoGIDXzSQDALKRPAFI0nwwArIL6AiBV80kBwIDgnS/PK38OfEaq5pMDEBqC5RMen7ErOJjPAoDQEHAMLuazAaBOEHAynxUAdYCAm/nsAEgZAo7mswQgRQi4ms8WgJQg4Gw+awBSgIC7+ewBiBmCGMyPAoAYIYjF/GgAiAmCmMyPCoAYIIjN/OgA4AxBjOZHCQBHCGI1P1oAOEEQs/lRA8ABgtjNjx4ASghSMD8JACggSMX8ZADAhCAl85MCAAOC1MxPDoCQEKRofpIAhIAgVfOTBcAnBCmbnzQAPiBI3fzkAagCQR3MrwUAZSCoi/m1AUAx/mPN1KoNAIrpn2unVq0AWBeXf9hArdoCIBIARA6AGdXOn3vP2Fdvndm3Pj23b38+q5VgzDB2qAEhADMAYEJh/Ltf/Wl/mDyx96e21oIaQC2IQJgAACPMnb5wY2q/+PGSvPDcBDWB2iADMAIABpg7vf3tY/JicxXUBhmAAQDQw9rhKx+fkReZu6BGiAD0AIAjrB2+//WcvMDcBTVCBOAIAGgobeYYO/zk+wV5gbkLaoRkPnjeyCCUNkMBgIcQARhmq1DadDB2KqeAw0I8BXTWAWhiNIRkEnhYSJNA8LqZrYfSpo9BniwDrxfiMrCfbYbSpqW0WYbeuTSCdguxEQQet7YAcBCcYBAoreD/RdAKPtlp/tpRYIGUiFwMwr8YtLj2278GwTFiQiJcHe81f21FMGaQrMivxlsz/z0QtDEmhCI0gZftXOavQdBlkLjIj7qFzF+DAKU3IAqq7TV/AQDgQtEpg0GIyun0vws+AkHtVN38DQjkdBCP+t7M3wChK6sD1lqWnvAVgKAtfQKWGhde6lWAoOk6hmhtY9G1Wjgv8jV5PIPQcheQ5LSAr6Wr/f7ePiIIfcqnjGqkmas1vfGb4U4NHXePIcqNpjXR3NW0Q3KoLxNu6XjknjsYuCeQJnKU2KuZq9HI1aznauh/SefiX3MhC6Lj4AluAAAAAElFTkSuQmCC\" width=\"34\" height=\"34\" alt=\"\"><strong>BDM 设置</strong><small id=\"version\"></small></div>\n    <button id=\"back\" class=\"icon\" title=\"关闭设置\" aria-label=\"关闭设置\"><svg aria-hidden=\"true\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M6 6l12 12M18 6 6 18\"/></svg></button>\n    <nav aria-label=\"设置分类\">\n      <button data-group=\"general\" aria-controls=\"general\" aria-pressed=\"true\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 4l14 6-6 2-2 7zM14 14l5 5\"/></svg>下载接管</button>\n      <button data-group=\"network\" aria-controls=\"network\" aria-pressed=\"false\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 4v16m7-16v16m7-16v16M3 9h4m3 6h4m3-7h4\"/></svg>连接</button>\n      <button data-group=\"limits\" aria-controls=\"limits\" aria-pressed=\"false\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 18a9.5 9.5 0 1 1 16 0H4zm8-4 4-6m-4 6h.01\"/></svg>限速</button>\n      <button data-group=\"files\" aria-controls=\"files\" aria-pressed=\"false\"><svg aria-hidden=\"true\" width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 7V6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zm0 3h18\"/></svg>保存</button>\n    </nav>\n    <button id=\"reset\"><svg aria-hidden=\"true\" width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6\"/></svg>恢复默认</button>\n    <div class=\"settings-body\">\n      <section id=\"general\">\n        <h1>下载接管</h1>\n        <div class=\"group\">\n          <label class=\"switch-row\"><span>启用<small>自动接管文件链接</small></span><input type=\"checkbox\" id=\"auto\" role=\"switch\" aria-label=\"启用\"></label>\n          <label class=\"switch-row\"><span>网页悬浮进度<small>在网页右下角显示下载进度</small></span><input type=\"checkbox\" id=\"floating\" role=\"switch\" aria-label=\"网页悬浮进度\"></label>\n        </div>\n        <h2>接管规则</h2>\n        <label class=\"field\"><input id=\"types\" type=\"text\" maxlength=\"1200\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"例如 pdf mp4 jpg\"><span>额外接管的文件后缀</span></label>\n        <label class=\"field\"><input id=\"skip\" type=\"text\" maxlength=\"1200\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"例如 example.com\"><span>不接管的网站</span></label>\n        <p>多项用空格分隔</p>\n      </section>\n      <section id=\"network\" hidden>\n        <h1>连接</h1>\n        <div class=\"group\">\n          <label class=\"slider\"><span>单文件线程上限</span><output for=\"limit\"></output><span class=\"rail\"><i></i><input id=\"limit\" aria-label=\"单文件线程上限\" type=\"range\" min=\"1\" max=\"32\"></span></label>\n          <label class=\"slider\"><span>同时下载文件数</span><output for=\"simultaneous\"></output><span class=\"rail\"><i></i><input id=\"simultaneous\" aria-label=\"同时下载文件数\" type=\"range\" min=\"1\" max=\"6\"></span></label>\n          <label class=\"slider\"><span>单站任务上限</span><output for=\"perSite\"></output><span class=\"rail\"><i></i><input id=\"perSite\" aria-label=\"单站任务上限\" type=\"range\" min=\"1\" max=\"6\"></span></label>\n          <label class=\"slider\"><span>每段重试次数</span><output for=\"maxRetries\"></output><span class=\"rail\"><i></i><input id=\"maxRetries\" aria-label=\"每段重试次数\" type=\"range\" min=\"0\" max=\"8\"></span></label>\n        </div>\n        <p>刻度表示默认值</p>\n      </section>\n      <section id=\"limits\" hidden>\n        <h1>限速</h1>\n        <label class=\"field\"><input id=\"globalLimit\" type=\"number\" min=\"0\" max=\"1048576\" required placeholder=\"0\"><span>总限速</span><small>KB/s</small></label>\n        <label class=\"field\"><input id=\"speedLimit\" type=\"number\" min=\"0\" max=\"1048576\" required placeholder=\"0\"><span>新任务限速</span><small>KB/s</small></label>\n        <p>总限速由运行中的任务共享，填 0 不限速</p>\n      </section>\n      <section id=\"files\" hidden>\n        <h1>保存</h1>\n        <div class=\"group\">\n          <label class=\"switch-row\"><span>每次询问保存位置</span><input type=\"checkbox\" id=\"saveAs\" role=\"switch\" aria-label=\"每次询问保存位置\"></label>\n          <label class=\"switch-row\"><span>按文件类型分目录</span><input type=\"checkbox\" id=\"sortFiles\" role=\"switch\" aria-label=\"按文件类型分目录\"></label>\n        </div>\n        <h2>下载位置</h2>\n        <label class=\"field\"><input id=\"folder\" type=\"text\" maxlength=\"60\" autocomplete=\"off\" placeholder=\"留空使用浏览器默认目录\"><span>默认下载子目录</span></label>\n        <p id=\"space\"></p>\n      </section>\n    </div>\n    <p id=\"notice\" role=\"status\" class=\"toast\" hidden></p>\n  </div>\n</section>\n"
const panelCSS = ".panel{\n  --accent:#1677e5;--tone:#82bcff;--surface:#222;--input:#292929;\n  --ink:#f2f2f2;--muted:#aaa;--subtle:#919191;--divider:#ffffff12;\n  --hover:#ffffff0e;--chosen:#1677e523;\n  color:var(--ink);background:#161616;color-scheme:dark;\n  font:14px/1.5 \"Segoe UI\",\"Microsoft YaHei UI\",\"Microsoft YaHei\",sans-serif;\n  text-align:left;direction:ltr;letter-spacing:normal;user-select:none\n}\n*,*::before,*::after{box-sizing:border-box}\nbody,p,h1,h2,button,input,textarea,select{margin:0}\nbody{font:inherit}\nbutton>.wave{position:absolute;pointer-events:none;border-radius:50%;background:currentColor;opacity:0}\n[hidden]{display:none!important}\nbutton,input,select,textarea{font:inherit;color:inherit;min-width:0;border:none;outline-offset:3px;accent-color:var(--accent)}\nbutton,select,summary,input[type=range],input[type=checkbox]{cursor:pointer}\nbutton,select{transition:background-color .14s,color .14s}\nbutton{background:transparent;position:relative;display:inline-flex;align-items:center;justify-content:center;gap:7px;overflow:hidden;height:36px;padding:0 12px;border-radius:9px;color:#d0d0d0;white-space:nowrap;flex:none}\nbutton:hover:not(:disabled),select:hover{color:#fff;background-color:var(--hover)}\nbutton:active:not(:disabled){background-color:#ffffff18}\nbutton:disabled{cursor:default;opacity:.45}\nbutton:focus-visible,select:focus-visible,summary:focus-visible,input:focus-visible{outline:2px solid var(--tone)}\nbutton.icon{width:36px;padding:0}\nsvg{display:block;flex:none;pointer-events:none}\nbutton.primary{background:var(--accent);color:#fff;font-weight:500;padding:0 20px}\nbutton.primary:hover:not(:disabled){background:#2584ee}\nbutton.primary:active:not(:disabled){background:#146bd0}\nbutton.primary:disabled{background:#383838;color:#aaa;opacity:1}\nselect{padding:0 12px;height:38px;background-color:var(--input);border-radius:9px}\n.field{\n  --pad:16px;--height:56px;display:flex;align-items:center;position:relative;\n  background:var(--input);min-height:var(--height);min-width:0;border-radius:12px;\n  padding-inline:var(--pad);cursor:text;transition:background-color .16s\n}\n.field:hover{background:#2e2e2e}\n.field:focus-within{background:#213349}\n.field input,.field textarea{\n  flex:1;background:transparent;min-width:0;width:100%;height:var(--height);padding:21px 0 5px;\n  caret-color:var(--tone);color:var(--ink);line-height:22px;outline:none;border-radius:0;user-select:text\n}\n.field input[type=number]{appearance:textfield}\n.field input::-webkit-inner-spin-button,.field input::-webkit-outer-spin-button{appearance:none}\n.field :is(input,textarea)::placeholder{color:var(--subtle);opacity:0}\n.field :is(input,textarea):focus::placeholder{opacity:1;transition:opacity .08s .1s}\n.field>span{\n  position:absolute;left:var(--pad);right:var(--pad);top:calc((var(--height) - 22px)/2);\n  line-height:22px;transform-origin:top left;color:#bcbcbc;pointer-events:none;\n  overflow:hidden;white-space:nowrap;text-overflow:ellipsis;transition:transform .15s,color .15s\n}\n.field :is(input,textarea):is(:focus,:not(:placeholder-shown))~span{transform:translateY(calc(16px - var(--height)/2)) scale(.83);right:0}\n.field:focus-within>span{color:var(--tone)}\n.field small{margin-left:10px;font-size:13px;color:var(--muted)}\n.field:has(:user-invalid){background:#402b2b}\n.field:has(:user-invalid)>span{color:#ffafab}\n.toast{position:absolute;bottom:18px;left:50%;transform:translateX(-50%);z-index:8;width:max-content;\n  max-width:calc(100% - 40px);padding:10px 17px;border-radius:10px;background:#414141;\n  color:#fff;font-size:13px;line-height:20px;overflow-wrap:anywhere;box-shadow:0 4px 20px #0003;pointer-events:none}\n@media(prefers-reduced-motion:reduce){*,*::before,*::after,*::placeholder{transition:none!important;animation:none!important}}\nbody{min-height:100dvh;display:grid;place-items:center;padding:20px}\n#manager{\n  --gutter:22px;position:relative;display:flex;flex-direction:column;overflow:hidden;\n  width:min(620px,calc(100vw - 40px));height:min(552px,calc(100dvh - 40px));min-height:240px;\n  background:#1b1b1b;border-radius:14px;box-shadow:0 16px 54px #0003;\n  container:bdm-panel/size\n}\n.popup,.popup body{width:556px;height:496px;min-height:0;padding:0;overflow:hidden}\n.popup #manager{width:100%;height:100%;border-radius:0;box-shadow:none}\n#manager header,.brand,.utilities,#manager nav,.tools,.start,#filters,.search,#bulk,.pick-bar,.brief,.actions,.limitBox,.confirm{\n  display:flex;align-items:center;gap:8px\n}\n#manager header{padding:0 14px 0 var(--gutter);height:64px;border-bottom:1px solid var(--divider);gap:26px;flex:none}\n.brand{font-size:17px;letter-spacing:.2px;font-weight:650;color:#f4f4f4}\n#manager nav{height:100%;gap:4px}\n#manager nav button{height:100%;padding:0 11px;background:transparent;color:var(--muted);border-radius:0;position:relative}\n#manager nav button:focus-visible{outline-offset:-3px}\n#manager nav button:hover{color:white}\n#manager nav button[aria-pressed=true]{color:var(--tone);font-weight:600}\n#manager nav button[aria-pressed=true]::after{content:\"\";position:absolute;left:10px;right:10px;bottom:0;height:3px;background:var(--accent);border-radius:3px 3px 0 0}\n.utilities{margin-left:auto;gap:1px}\n.utilities button{color:#bbb}\n#scroll,#home,#add,#picker,#manager form{display:flex;flex-direction:column;flex:1;min-height:0}\n#scroll{position:relative}\n#manager .scrollable{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#505050 transparent;overflow-anchor:none}\n.form-page{display:flex;flex:1;flex-direction:column;position:relative;min-height:0}\n#formFields{padding:22px var(--gutter) 0}\n#manager .name{flex:none;margin:0 var(--gutter) 12px}\n#manager .field{--height:52px;--pad:14px;--input:#292929}\n#manager .urls{height:clamp(108px,calc(100cqh - 332px),220px);align-items:stretch;padding:27px 8px 10px 14px}\n#manager .urls textarea{height:100%;padding:0 6px 0 0;resize:none;scrollbar-width:thin;overflow-wrap:anywhere;line-height:22px}\n.urls textarea:not(:focus):placeholder-shown~span{color:#ccc}\n#manager .tools{gap:4px}\n#formFields .tools{margin:7px -9px 16px}\n#manager .tools button{font-size:13px;padding:0 9px;color:#cecece}\n#manager .tools button:hover{background:var(--hover);color:#fff}\n#options{padding:0 var(--gutter) 12px}\n#options summary{display:flex;align-items:center;justify-content:space-between;list-style:none;height:40px;padding:0 4px;color:#bbb;font-size:13px}\n#options summary:hover{color:white}\n#options:not([open]) svg{transform:rotate(180deg)}\n#options[open] summary{color:var(--tone)}\n.option-fields{position:absolute;inset:0 0 116px;display:grid;align-content:start;gap:12px;padding:22px var(--gutter) 14px}\n.form-page:has(#options[open]) #formFields{visibility:hidden}\n.start,.pick-bar,#bulk{padding:14px var(--gutter);flex:none;border-top:1px solid var(--divider)}\n.start .primary,.pick-bar .primary{height:38px;min-width:96px;margin-left:auto}\n#when{background:var(--input);font-size:13px}\n#date{padding:8px 10px;border-radius:9px;background:var(--input);font-size:13px;min-width:0}\n#message.toast{bottom:76px}\n#manager:has(#home:not([hidden])) #message{bottom:auto;top:66px}\n#filters,#picker .tools{gap:10px;padding:16px var(--gutter) 13px;flex:none}\n#filters select,#picker select{font-size:13px;min-width:98px}\n.search{display:flex;min-width:0;flex:1;height:38px;padding:0 12px;border-radius:10px;background:var(--input);color:var(--muted);cursor:text}\n.search:focus-within{background:#213349;color:var(--tone)}\n.search input{flex:1;outline:none;padding:0;background:transparent;color:var(--ink);font-size:13px;user-select:text}\n.search input::placeholder{color:var(--muted)}\n#choices{padding:0 calc(var(--gutter) - 8px)}\n#choices :is(button,label){width:100%;height:58px;display:flex;justify-content:flex-start;gap:12px;align-items:center;cursor:pointer;padding:6px 12px;border-radius:9px;font-size:13px;text-align:left;white-space:nowrap}\n#choices label:hover{background:var(--hover)}\n#choices label:has(:checked){background:var(--chosen)}\n#choices input{width:16px;height:16px;flex:none}\n#choices span{display:block;overflow:hidden;flex:1;min-width:0;text-overflow:ellipsis;color:#eee}\n#choices small{display:block;text-overflow:ellipsis;overflow:hidden;font-size:12px;color:var(--subtle)}\n#choices em,#count{font-style:normal;font-size:12px;color:var(--muted)}\n.pick-bar{min-height:64px}\n#none,.no-results{color:var(--muted);text-align:center;padding:60px 12px;font-size:14px}\n#tasks article{padding:18px var(--gutter);font-size:13px}\n#taskList{scrollbar-gutter:stable}\n#tasks article+article{border-top:1px solid var(--divider)}\n.brief{justify-content:space-between;min-height:26px}\n.brief b{flex:1;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500;unicode-bidi:plaintext}\n.brief span{color:var(--muted);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:53%;font-variant-numeric:tabular-nums}\n.meter{height:6px;background:#3b3b3b;border-radius:3px;margin:9px 0 7px}\n.meter i{display:block;height:100%;border-radius:inherit;background:var(--accent)}\n[data-state=paused] .meter i,[data-state=complete] .meter i{background:#939393}\n.transfer{display:flex;align-items:center;justify-content:space-between;gap:10px;color:#aaa;font-size:12px;font-variant-numeric:tabular-nums;min-height:18px}\n.transfer span:first-child{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\n.transfer span:last-child{flex:none}\n#tasks .metrics{margin:13px 0 4px}\n#tasks .metrics :is(.file,.server,.progress){display:none}\n#tasks .metrics .bar{margin-top:10px}\n#tasks .metrics .toggle{background:transparent;padding-inline:0;color:#bbb}\n.actions,.limitBox,.confirm{justify-content:flex-end;margin-top:10px;flex-wrap:wrap;gap:6px}\n.actions button,.confirm button,.limitBox button{height:32px;padding:0 11px;border-radius:8px;background-color:#323232}\n.actions button:hover,.confirm button:hover{background:#3c3c3c}\n.actions .cmd{color:var(--tone);background-color:var(--chosen)}\n.actions .copy{width:78px}\n.actions .speedBtn[data-limited]{color:var(--tone);background-color:var(--chosen)}\n.actions .details{margin-right:auto;color:#bbb;background:transparent;padding-inline:4px}\n.details[aria-expanded=true] svg{transform:rotate(180deg)}\n.confirm .danger{background:#444;color:#fff}\n.confirm span{margin-right:auto}\n.limitBox .field{max-width:205px}\n.error{margin-top:6px;color:#f1b7ad;overflow-wrap:anywhere}\n#bulk{justify-content:space-between;gap:2px;padding-block:10px}\n#bulk button{font-size:13px;flex:1;padding:0 5px}\n@container bdm-panel (max-width:490px){\n  #manager header{padding:0 10px;gap:12px;height:56px}\n  .brand{font-size:0;gap:0}\n  #manager nav{gap:0}\n  .utilities{gap:0}\n  .utilities button{width:32px}\n  #formFields,#filters,.start,#picker .tools,.pick-bar,#tasks article,#bulk{padding-inline:14px}\n  #formFields .tools{gap:0;margin-inline:-6px}\n  #manager .tools button{padding-inline:6px;gap:4px}\n  #filters{display:grid;grid-template-columns:1fr 1fr}\n  #filters .search{grid-column:1/-1}\n  #bulk{display:grid;grid-template-columns:1fr 1fr}\n  .start{flex-wrap:wrap;gap:8px}\n  #date{order:3;width:100%}\n  #options,.option-fields{padding-inline:14px}\n  #manager .name{margin-inline:14px}\n  .actions{gap:4px}\n  .actions button,.actions .copy{width:auto;min-width:44px;padding:0 7px;font-size:12px}\n  .actions .details{gap:2px}\n  #manager .urls{height:110px}\n}\n@media(max-width:480px), (max-height:440px){\n  body{padding:8px}\n  #manager{width:calc(100vw - 16px);height:calc(100dvh - 16px)}\n}\n@container bdm-panel (max-height:420px){\n  #manager header{height:48px}\n  #formFields,.option-fields{padding-top:12px}\n  #options{padding-bottom:0}\n  .option-fields{bottom:96px}\n  #manager .name{margin-bottom:4px}\n  .start,.pick-bar{padding-block:8px}\n}\n@container bdm-panel (max-height:370px){\n  #manager form,#home{overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}\n  #home #taskList{flex:none;overflow:visible}\n  .form-page{min-height:300px}\n  #bulk{padding-block:4px}\n}\n@container bdm-panel (max-width:355px){\n  #manager header{gap:6px}\n  #manager nav button{padding-inline:7px;font-size:13px}\n  #manager .tools button{font-size:12px}\n  #formFields .tools svg,.brand{display:none}\n  .utilities button{width:29px}\n  .start .primary{min-width:76px;padding-inline:12px}\n  .actions button,.actions .copy{padding-inline:4px;min-width:36px}\n  .actions .copy{width:56px}\n  .actions .details{padding-inline:0}\n  .actions .front{order:1}\n}\n@container bdm-panel (max-width:275px){\n  #manager header{padding:0 4px;gap:2px}\n  #manager .tools button{padding-inline:4px}\n  #manager nav button{padding-inline:5px}\n  #picker select{min-width:76px;padding-inline:4px}\n}\n#prefs{background:#161616;height:100dvh;overflow:auto;scrollbar-width:thin;scrollbar-gutter:stable;overscroll-behavior:contain;color:var(--ink);font-size:15px}\n.settings-layout{\n  display:grid;grid-template-columns:218px minmax(0,1fr) 36px;grid-template-rows:64px auto auto 1fr;\n  grid-template-areas:\"brand . close\" \"nav body body\" \"reset body body\" \". body body\";\n  align-items:start;column-gap:clamp(40px,6vw,92px);max-width:1080px;\n  margin:0 auto;padding:clamp(32px,7vh,90px) 44px 58px\n}\n#prefs .identity{grid-area:brand;display:flex;align-items:center;gap:11px;padding-left:13px;height:40px}\n#prefs strong{font-size:19px;font-weight:600}\n#version{font-size:12px;color:var(--subtle);font-variant-numeric:tabular-nums}\n#prefs #back{grid-area:close;color:var(--muted);margin-top:2px}\n#prefs #back:hover{color:#fff}\n#prefs nav{display:flex;grid-area:nav;gap:5px;flex-direction:column}\n#prefs nav button,#reset{height:46px;border-radius:12px;justify-content:flex-start;gap:16px;padding:0 18px;width:100%}\n#prefs nav button[aria-pressed=true]{background:var(--chosen);color:var(--tone);font-weight:600}\n#prefs #reset{grid-area:reset;color:var(--muted);margin-top:26px}\n#prefs #reset:hover{color:var(--ink)}\n.settings-body{grid-area:body;min-width:0}\n#prefs h1{font-size:26px;line-height:42px;font-weight:600;margin-bottom:24px}\n#prefs h2{font-size:16px;font-weight:500;margin:34px 0 14px}\n#prefs .settings-body p{font-size:13px;color:var(--subtle);margin:12px 0 0 4px;min-height:20px}\n#prefs .group{background:var(--surface);border-radius:14px;padding-inline:22px}\n#prefs .group>label{display:flex;align-items:center;justify-content:space-between;min-height:66px;padding-block:17px;gap:12px;cursor:pointer}\n#prefs .group>label+label{border-top:1px solid var(--divider)}\n#prefs .switch-row small{display:block;color:var(--muted);font-size:13px;margin-top:4px}\n#prefs .field{--input:#252525}\n#prefs .field+.field{margin-top:12px}\n#prefs input[role=switch]{appearance:none;cursor:pointer;background:#505050;width:42px;height:24px;padding:3px;border-radius:12px;flex:none;transition:background-color .16s}\n#prefs input[role=switch]::before{content:\"\";display:block;border-radius:50%;background:white;width:18px;height:18px;transition:transform .16s}\n#prefs input[role=switch]:checked{background:var(--accent)}\n#prefs input[role=switch]:checked::before{transform:translateX(18px)}\n#prefs .group>.slider{display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:8px;cursor:default;padding:18px 0 15px}\n#prefs .rail{grid-column:1/-1;position:relative;height:24px;isolation:isolate}\n#prefs .rail::before,#prefs .rail::after,#prefs .rail i{position:absolute;content:\"\";border-radius:2px;pointer-events:none}\n#prefs .rail::before{inset:10px 0;background:#444}\n#prefs .rail::after{width:2px;height:10px;top:7px;left:calc(6px + (100% - 14px) * var(--origin));background:#898989}\n#prefs .rail i{top:10px;height:4px;background:var(--accent);left:calc(7px + (100% - 14px) * var(--left));right:calc(7px + (100% - 14px) * var(--right))}\n#prefs .rail input{appearance:none;position:absolute;inset:0;z-index:1;height:24px;width:100%;padding:0;background:transparent;outline:none}\n#prefs .rail input::-webkit-slider-runnable-track{height:24px;background:transparent}\n#prefs .rail input::-webkit-slider-thumb{appearance:none;background:#fff;width:14px;height:14px;margin-top:5px;border-radius:50%;box-shadow:0 1px 3px #0005}\n#prefs .rail input:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 2px var(--accent)}\n#prefs output{font-size:14px;text-align:right;font-variant-numeric:tabular-nums;color:#ccc}\n#prefs .changed output{color:var(--tone);font-weight:600}\n#prefs .toast{position:fixed}\n@media(max-width:760px){\n  .settings-layout{padding:20px clamp(16px,5vw,36px) 32px;grid-template-columns:minmax(0,1fr) auto 36px;\n    grid-template-areas:\"brand reset close\" \"nav nav nav\" \"body body body\";grid-template-rows:54px auto auto;column-gap:0}\n  #prefs .identity{padding:0}\n  #prefs .identity img{width:30px;height:30px}\n  #prefs nav{flex-direction:row;background:var(--surface);border-radius:12px;padding:4px;gap:0;margin-bottom:20px}\n  #prefs nav button{padding:0;flex:1;justify-content:center;gap:7px;height:38px;border-radius:9px;font-size:14px}\n  #prefs #reset{margin:2px 4px 0 0;justify-content:center;height:36px;font-size:13px;gap:6px;padding:0 10px;width:auto}\n  #prefs .group{padding-inline:16px}\n  #prefs h1{font-size:21px;line-height:32px;margin:0 0 14px}\n  #prefs h2{margin-top:24px}\n  #prefs .switch-row small{font-size:12px}\n}\n@media(max-width:510px){#prefs nav button svg{display:none}}\n@media(max-width:390px){#prefs #reset svg{display:none}#prefs .identity{gap:7px}#prefs strong{font-size:16px}}\n@media(max-width:305px){#version{display:none}}\n@media(prefers-reduced-motion:reduce){#prefs input[role=switch],#prefs input[role=switch]::before{transition:none}}\n.panel{position:fixed;inset:0;display:grid;place-items:center;background:#0005;z-index:2147483647;overscroll-behavior:contain}\n.panel #manager{width:min(556px,calc(100vw - 24px));height:min(496px,calc(100dvh - 24px));min-height:0;box-shadow:0 8px 48px #0005}\n.panel #library,.panel #expand,.panel #files,.panel label:has(#subdir),.panel [data-state=complete] .cmd{display:none}\n.panel #prefs{position:absolute;inset:0;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}\n.panel .option-fields{grid-template-columns:minmax(0,1fr)}\n.panel #prefs .toast{bottom:20px}"
const defaults = {
  auto:true, limit:32, simultaneous:2, perSite:2, speedLimit:0, globalLimit:0, maxRetries:3,
  sortFiles:false, saveAs:false, folder:'', skip:'', floating:true, types:''
}

function readSettings(msg) {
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
function mountSettings(root, {version, close, send, watch}) {
  const $ = s => root.querySelector(s)
  const tabs = Array.from(root.querySelectorAll('nav button:not([hidden])'))
  const fields = Array.from(root.querySelectorAll('input'))
  const pending = new Set()
  let noticeTimer
  $('#version').textContent = version
  $('#back').onclick = close

  function notify(message) {
    clearTimeout(noticeTimer)
    $('#notice').textContent = message
    $('#notice').hidden = false
    noticeTimer = setTimeout(() => $('#notice').hidden = true, 2600)
  }
  function select(tab) {
    for (const b of tabs) {
      b.setAttribute('aria-pressed',String(b===tab))
      $('#' + b.dataset.group).hidden = b !== tab
    }
    if (tab.dataset.group === 'files' && navigator.storage?.estimate) {
      navigator.storage.estimate().then(({quota,usage}) => {
        $('#space').textContent = '可用临时空间约 ' + BDM.size(quota-usage)
      }).catch(() => {})
    }
  }
  tabs.forEach((b,index) => {
    b.onclick = () => select(b)
    b.onkeydown = e => {
      const step = {ArrowUp:-1,ArrowLeft:-1,ArrowRight:1,ArrowDown:1}[e.key]
      if (!step) return
      e.preventDefault()
      const next = tabs[(index+step+tabs.length)%tabs.length]
      next.focus()
      select(next)
    }
  })
  function paint(el) {
    const span = +el.max - +el.min
    const value = (+el.value - +el.min) / span
    const origin = (defaults[el.id] - +el.min) / span
    const rail = el.parentNode
    rail.style.setProperty('--origin',origin)
    rail.style.setProperty('--left',Math.min(value,origin))
    rail.style.setProperty('--right',1-Math.max(value,origin))
    rail.parentNode.classList.toggle('changed',value !== origin)
    $('output[for="'+el.id+'"]').textContent = el.value
  }
  function apply(values) {
    for (const el of fields) {
      if (!Object.hasOwn(values,el.id) || pending.has(el.id)) continue
      const value = values[el.id] ?? defaults[el.id]
      if (el.type === 'checkbox') el.checked = value
      else if (el.value !== String(value)) el.value = value
      if (el.type === 'range') paint(el)
    }
  }

  async function request(cmd, changes) {
    const result = await send({to:'host',cmd,...changes})
    if (!result || result.error) throw Error(result?.error || '设置不可用')
    return result
  }
  function failed(error) { notify(error.message || '无法保存设置') }
  $('#limit').max = defaults.limit
  for (const el of fields) {
    if (el.type === 'range') el.title = '默认值 ' + defaults[el.id]
    el.oninput = () => {
      pending.add(el.id)
      if (el.type === 'range') paint(el)
    }
    el.onchange = () => {
      if (!el.reportValidity()) return
      const value = el.type==='checkbox' ? el.checked : el.type==='text' ? el.value : +el.value
      pending.delete(el.id)
      request('prefsSet',{[el.id]:value}).catch(failed)
    }
    el.onblur = () => {
      if (el.validity.valid) pending.delete(el.id)
    }
  }
  $('#reset').onclick = async () => {
    try {
      pending.clear()
      apply(await request('reset'))
      notify('已恢复默认设置')
    } catch (e) { failed(e) }
  }
  apply(defaults)
  watch?.(apply)
  return request('prefs').then(apply).catch(failed)
}
function httpUrl(value) {
  if (typeof value !== 'string' || /[\\\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) return '';
  const raw = value.trim();
  const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority || authority.includes('@')) return '';
  try {
    const url = new URL(raw);
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

const reserved = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|(?:com|lpt)[0-9¹²³]) *(?:\.|$)/i;
const encoder = new TextEncoder();

function cleanName(value) {
  let name = String(value ?? '').split(/[\\/]/).pop().toWellFormed().normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/[<>:"|?*]/g, '_').replace(/^[\s.]+|(?<![\s.])[\s.]+$/g, '');
  if (!name) return 'download';
  if (reserved.test(name)) name = '_' + name;

  // 给浏览器追加的重名序号和临时后缀留出空间。
  if (encoder.encode(name).length <= 180) return name;
  const ext = name.match(/(?:\.[^.\s]{1,12}){1,2}$/u)?.[0] ?? '';
  let stem = '', left = 180 - encoder.encode(ext).length;
  for (const char of name) {
    left -= encoder.encode(char).length;
    if (left < 0) break;
    stem += char;
  }
  name = stem.replace(/[\s.]+$/g, '') + ext;
  return reserved.test(name) ? '_' + name : name;
}

function extendedName(raw) {
  const parts = /^(utf-8|iso-8859-1)'[^']*'(.*)$/i.exec(raw);
  if (!parts || /%(?![a-f0-9]{2})/i.test(parts[2])) return '';
  if (parts[1].toLowerCase() === 'iso-8859-1') {
    return parts[2].replace(/%([a-f0-9]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }
  try { return decodeURIComponent(parts[2]); } catch { return ''; }
}

function filename(url, disposition, suggested = '') {
  const params = /(?:^|;)\s*([^;=\s]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;"]*))/g;
  let fallback = '';
  for (const [, key, quoted, bare] of String(disposition ?? '').matchAll(params)) {
    const value = quoted?.replace(/\\(["\\])/g, '$1') ?? bare.trim();
    if (key.toLowerCase() === 'filename*') {
      const decoded = extendedName(value);
      if (decoded.trim()) return cleanName(decoded);
    }
    if (key.toLowerCase() === 'filename' && value.trim()) fallback ||= value;
  }
  if (fallback || suggested) return cleanName(fallback || suggested);
  const address = httpUrl(url);
  if (!address) return 'download';
  const last = new URL(address).pathname.split('/').pop();
  try { return cleanName(decodeURIComponent(last)); } catch { return cleanName(last); }
}
// 会单独传入网页执行，只读取已有元素。
function collectPageLinks() {
  const links = new Map()
  function add(raw, el, hint) {
    if (!raw || links.size >= 500 || raw.length > 32768) return
    raw = raw.trim()
    if (!raw || raw.startsWith('#') || /^(?:null|undefined|about:blank)$/i.test(raw) || /[\p{Cc}\\]|\{\{|\$\{/u.test(raw)) return
    let u
    try { u = new URL(raw, el.baseURI || document.baseURI) } catch { return }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return
    u.hash = ''
    const url = u.href
    if (url.length > 32768) return
    let name = u.pathname.split('/').pop()
    try { name = decodeURIComponent(name) } catch {}
    const ext = /\.([a-z0-9]{1,16})$/i.exec(name)?.[1] || ''
    const kind = hint ||
      (/^(mp4|m4v|mkv|webm|mov|avi|wmv|flv|mpeg|mpg|ts|3gp|ogv)$/i.test(ext) ? '视频' :
       /^(mp3|flac|aac|wav|ogg|opus|m4a|wma|aiff|alac|oga)$/i.test(ext) ? '音频' :
       /^(png|jpe?g|gif|svg|bmp|webp|avif|tiff?|ico|heic|jxl)$/i.test(ext) ? '图片' :
       el.hasAttribute('download') || (ext && !/^(s?html?|xhtml|php\d*|aspx?|jsp|do|action|cgi)$/i.test(ext)) ? '文件' : '网页')
    const old = links.get(url)
    if (old && (old.kind === kind || (!hint && old.kind !== '网页'))) return
    const title = el.getAttribute('download') || el.getAttribute('alt') || el.getAttribute('title') ||
      el.getAttribute('aria-label') || (el.localName === 'a' && el.textContent) || ''
    const label = title.slice(0, 256).replace(/\s+/g, ' ').trim() || old?.label || name || u.hostname
    links.set(url, {url, label:label.slice(0, 160), kind})
  }
  function alternatives(srcset, el) {
    if (!srcset) return
    const token = /[^\s,]\S*/g
    let m
    while (links.size < 500 && (m = token.exec(srcset))) {
      add(m[0].replace(/,+$/, ''), el, '图片')
      if (!m[0].endsWith(',')) {
        const comma = srcset.indexOf(',', token.lastIndex)
        if (comma < 0) break
        token.lastIndex = comma + 1
      }
    }
  }
  function inspect(el) {
    const tag = el.localName
    if (tag === 'a' || tag === 'area') {
      add(el.getAttribute('href'), el)
      return
    }
    const owner = tag === 'source' ? el.parentElement?.localName : tag
    const hint = owner === 'video' ? '视频' : owner === 'audio' ? '音频' :
      owner === 'img' || owner === 'picture' ? '图片' : ''
    if (!hint || tag === 'picture') return
    add(el.currentSrc, el, hint)
    add(el.getAttribute('src'), el, hint)
    if (tag === 'video') add(el.getAttribute('poster'), el, '图片')
    for (const key of ['data-src','data-lazy-src','data-original','data-original-src','data-actualsrc','data-lazy']) {
      const value = el.getAttribute(key)?.trim()
      if (value && /^(?:https?:\/\/|\.{0,2}\/)|^[^\s:?#]+[/.]/i.test(value)) add(value, el, hint)
    }
    if (hint === '图片') {
      for (const key of ['srcset','data-srcset','data-lazy-srcset']) alternatives(el.getAttribute(key), el)
    }
  }

  // 选区先入列，其余仍按页面顺序收集。只访问当前文档和开放的影子树。
  function scan(root, range) {
    if (!document.createTreeWalker) {
      for (const el of root.querySelectorAll('a[href],area[href],video,audio,img,source')) inspect(el)
      return
    }
    const walkers = [document.createTreeWalker(root, 1)]
    if (root.nodeType === 1) inspect(root)
    while (walkers.length && links.size < 500) {
      const el = walkers.at(-1).nextNode()
      if (!el) { walkers.pop(); continue }
      if (range && !range.intersectsNode(el)) continue
      inspect(el)
      if (el.shadowRoot) walkers.push(document.createTreeWalker(el.shadowRoot, 1))
    }
  }
  const selection = document.getSelection?.()
  if (selection?.rangeCount && !selection.isCollapsed) {
    const range = selection.getRangeAt(0)
    const node = range.commonAncestorContainer
    const root = node.nodeType === 3 ? node.parentElement : node
    if (root) scan(root.closest?.('a[href]') || root, range)
  }
  scan(document)
  return [...links.values()]
}

function parseLinks(text) {
  const links = new Set()
  const range = /\[(\d+)-(\d+)\]/
  const tooMany = '每次最多添加 100 个链接'
  for (const [i, raw] of String(text ?? '').split(/\r\n?|\n/).entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const where = '第 ' + (i + 1) + ' 行'
    if (line.length > 32768 || /\s+https?:\/\//i.test(line)) throw new Error(where + '的链接无效')
    if (/\[(?:\d+-|-\d+)\]/.test(line)) throw new Error(where + '的数字范围不完整')
    function add(value) {
      const url = httpUrl(value)
      if (!url || url.length > 32768) throw new Error(where + '的链接无效')
      links.add(url)
      if (links.size > 100) throw new Error(tooMany)
    }
    const match = range.exec(line)
    if (!match) { add(line); continue }
    const [part, first, last] = match
    const after = line.slice(match.index + part.length)
    if (range.test(after)) throw new Error(where + '只能使用一个数字范围')
    if (!Number.isSafeInteger(+first) || !Number.isSafeInteger(+last) || +last < +first)
      throw new Error(where + '的数字范围无效')
    if (+last - +first >= 100) throw new Error(tooMany)
    const width = /^0\d/.test(first) || /^0\d/.test(last) ? Math.max(first.length, last.length) : 0
    const before = line.slice(0, match.index)
    for (let n = +first; n <= +last; n++) add(before + String(n).padStart(width, '0') + after)
  }
  if (!links.size) throw new Error('请先输入下载链接')
  return [...links]
}

const types = new Map()
for (const [type, names] of Object.entries({
  压缩包:'zip rar 7z tar gz tgz bz2 tbz2 xz txz zst lz lzma cab iso',
  程序:'exe msi msix appx apk deb rpm dmg pkg crx jar appimage whl',
  视频:'mp4 m4v mkv webm mov avi wmv flv mpeg mpg ts 3gp ogv',
  音频:'mp3 flac aac wav ogg opus m4a wma aiff alac oga',
  图片:'png jpg jpeg gif svg bmp webp avif tif tiff ico heic jxl',
  文档:'pdf doc docx xls xlsx ppt pptx rtf txt csv md odt ods odp epub mobi azw3'
})) {
  for (const ext of names.split(' ')) types.set(ext, type)
}

function category(name) {
  const ext = /\.([a-z0-9]+)$/i.exec(String(name).split(/[?#]/, 1)[0])?.[1]
  return types.get(ext?.toLowerCase()) || '其他'
}
// SHA-256 仅用于核对已下载文件。按顺序处理字节，保留末尾不足 64 字节的部分。
const K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
])

function rotate(word, n) {
  return (word >>> n) | (word << (32 - n))
}

class Sha256 {
  state = new Uint32Array([
    0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
  ])
  words = new Uint32Array(64)
  tail = new Uint8Array(64)
  length = 0

  block(view, offset) {
    const s = this.state
    const w = this.words
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2]
      const u = rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3)
      const v = rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10)
      w[i] = w[i - 16] + u + w[i - 7] + v
    }
    let a = s[0], b = s[1], c = s[2], d = s[3], e = s[4], f = s[5], g = s[6], h = s[7]
    for (let i = 0; i < 64; i++) {
      const choice = (e & f) ^ (~e & g)
      const majority = (a & b) ^ (b & c) ^ (a & c)
      const t = h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + choice + K[i] + w[i]
      const u = (rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + majority
      h = g
      g = f
      f = e
      e = (d + t) | 0
      d = c
      c = b
      b = a
      a = (t + u) | 0
    }
    s[0] += a
    s[1] += b
    s[2] += c
    s[3] += d
    s[4] += e
    s[5] += f
    s[6] += g
    s[7] += h
  }

  update(bytes) {
    let used = this.length % 64
    this.length += bytes.length
    let offset = 0
    if (used) {
      offset = Math.min(64 - used, bytes.length)
      this.tail.set(bytes.subarray(0, offset), used)
      if (used + offset < 64) return
      this.block(new DataView(this.tail.buffer), 0)
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
    for (; offset + 64 <= bytes.length; offset += 64) this.block(view, offset)
    if (offset < bytes.length) this.tail.set(bytes.subarray(offset))
  }

  finish() {
    const used = this.length % 64
    const view = new DataView(this.tail.buffer)
    this.tail[used] = 0x80
    this.tail.fill(0, used + 1)
    if (used >= 56) {
      this.block(view, 0)
      this.tail.fill(0)
    }
    view.setUint32(56, Math.floor(this.length / 0x20000000))
    view.setUint32(60, this.length * 8)
    this.block(view, 0)
    return Array.from(this.state, n => n.toString(16).padStart(8, '0')).join('')
  }
}
function gmFetch(url, {headers = {}, signal} = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const streaming = typeof GM_info !== 'undefined' && GM_info?.scriptHandler === 'Tampermonkey'
    const cap = 256 * 1024 * 1024
    const range = new Headers(headers).get('Range')
    const match = /^bytes=(\d*)-(\d+)$/.exec(range)
    const requested = match ? +match[2] - Number(match[1]) + (match[1] ? 1 : 0) : Infinity
    const hard = message => Object.assign(new Error(message), {hard:true})
    const tooLarge = () => hard('当前脚本管理器单次缓冲上限为 256 MiB，请改用浏览器下载')
    let handle, stream, reader, sink, done = false, status, finalUrl, responseHeaders

    function finish(abort) {
      done = true
      signal?.removeEventListener('abort', cancel)
      if (abort) {
        reader?.cancel().catch(() => {})
        handle?.abort()
      }
    }
    function fail(error) {
      if (done) return
      if (sink) sink.error(error)
      else reject(error)
      finish(true)
    }
    function cancel() { fail(signal.reason) }

    function receive(r, complete = false) {
      if (done || sink) return
      try {
        if (r.status) status = r.status
        if (r.finalUrl) finalUrl = r.finalUrl
        if (r.responseHeaders) {
          responseHeaders = new Headers()
          for (const line of r.responseHeaders.split(/\r?\n/)) {
            const i = line.indexOf(':')
            if (i > 0 && /^[\t\x20-\xff]+$/.test(line)) responseHeaders.append(line.slice(0,i).trim(), line.slice(i+1).trim())
          }
        }
        if (r.response?.getReader) stream = r.response
        if (!streaming && Math.max(r.loaded || 0, range ? 0 : r.total || 0) > cap) return fail(tooLarge())
        if (!status) {
          if (complete) fail(new Error('下载请求失败'))
          return
        }
        const info = {status, url:finalUrl || url, headers:responseHeaders || new Headers()}
        // 只有第一字节探测可以直接转为单路。其余请求一旦收到整包就停止。
        if ((status === 200 && range && range !== 'bytes=0-0') || status >= 400) {
          resolve({...info, body:new ReadableStream({start(c) { c.close() }})})
          finish(true)
          return
        }
        const length = Number(info.headers.get('Content-Length'))
        if (status === 206 && Math.max(length, r.loaded || 0) > requested) {
          return fail(hard('服务器返回的分段过长，已停止下载'))
        }
        if (!streaming && length > cap) return fail(tooLarge())
        if (!complete && !(stream && responseHeaders)) return
        if (!stream) {
          const data = r.response
          if ((data?.byteLength ?? data?.size) > cap) return fail(tooLarge())
          if (data?.stream) stream = data.stream()
          else if (data?.byteLength != null) {
            const bytes = new Uint8Array(data)
            let at = 0
            stream = new ReadableStream({pull(c) {
              if (at >= bytes.length) return c.close()
              c.enqueue(bytes.subarray(at, at + 65536))
              at += 65536
            }})
          } else return fail(hard('脚本管理器未提供二进制数据，请改用浏览器下载'))
        }
        reader = stream.getReader()
        let read = 0
        info.body = new ReadableStream({
          start(c) { sink = c },
          async pull(c) {
            try {
              const chunk = await reader.read()
              if (done) return
              if (chunk.done) { c.close(); finish(false); return }
              const bytes = chunk.value instanceof Uint8Array ? chunk.value : new Uint8Array(chunk.value)
              read += bytes.byteLength
              if (status === 206 && read > requested) return fail(hard('服务器返回的分段过长，已停止下载'))
              c.enqueue(bytes)
            } catch (error) { fail(error) }
          },
          cancel() { if (!done) finish(true) }
        })
        resolve(info)
      } catch (error) { fail(error) }
    }
    signal?.addEventListener('abort', cancel, {once:true})
    try {
      handle = GM_xmlhttpRequest({
        method:'GET', url, headers, nocache:true,
        anonymous:new URL(url).origin !== location.origin,
        responseType:streaming ? 'stream' : 'arraybuffer',
        onloadstart:r => receive(r), onprogress:r => receive(r),
        onreadystatechange:r => { if (r.readyState >= 2) receive(r) },
        onload:r => receive(r,true),
        onabort:() => fail(new DOMException('请求已取消','AbortError')),
        ontimeout:() => fail(new Error('下载请求超时')),
        onerror:() => fail(new Error('网络请求失败，请检查网络或站点授权'))
      })
      if (done) handle?.abort()
    } catch (error) { fail(error) }
  })
}
const fetch = gmFetch
const tailSize = 65535 + 22
const fileLimit = 64 * 1024 * 1024
const bad = 'ZIP 目录或文件头无效'
const changed = '文件或分段响应已变化，请刷新目录'
function requireZip(ok, message = bad) {
  if (!ok) throw new Error(message)
}

function fields(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  return [p => v.getUint16(p, true), p => v.getUint32(p, true)]
}

async function collect(stream, size, signal) {
  const data = new Uint8Array(size)
  const reader = stream.getReader()
  let pos = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const {done, value} = await reader.read()
      if (done) break
      requireZip(pos + value.length <= size, '文件超出声明大小')
      data.set(value, pos)
      pos += value.length
    }
    requireZip(pos === size, '文件长度不符，请重新读取')
    return data
  } finally {
    reader.cancel().catch(() => {})
  }
}

// 首次读取尾部，后续只接受相同版本、相同来源的精确范围。
async function read(a, start, size, signal, inflateSize) {
  const first = start === null
  const headers = {Range:first ? 'bytes=-' + tailSize : 'bytes=' + start + '-' + (start + size - 1)}
  if (!first) headers['If-Range'] = a.version
  const stop = new AbortController()
  const abort = AbortSignal.any([stop.signal, AbortSignal.timeout(90000), ...(signal ? [signal] : [])])
  try {
    const r = await fetch(a.url, {headers, signal:abort, cache:'no-store', credentials:'include', referrerPolicy:'no-referrer'})
    requireZip(r.status === 206, first ? '服务器不支持预览所需的分段读取' : changed)
    const h = r.headers
    requireZip(!h.has('Content-Encoding') || h.get('Content-Encoding') === 'identity', changed)
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(h.get('Content-Range'))
    requireZip(range, changed)
    if (first) {
      a.total = +range[3]
      requireZip(a.total < 0xffffffff, '不支持超过 4 GiB 的 ZIP')
      requireZip(a.total >= 22)
      size = Math.min(a.total, tailSize)
      start = a.total - size
      const tag = h.get('ETag')
      const date = h.get('Last-Modified')
      if (/^"[^"]*"$/.test(tag || '')) {
        a.header = 'ETag'
        a.version = tag
      } else {
        requireZip(!tag && Date.parse(h.get('Date')) - Date.parse(date) >= 60000, '缺少可靠文件版本，无法预览')
        a.header = 'Last-Modified'
        a.version = date
      }
      a.url = httpUrl(r.url)
      requireZip(a.url, changed)
    }
    requireZip(r.url === a.url && h.get(a.header) === a.version &&
      +range[1] === start && +range[2] === start + size - 1 && +range[3] === a.total &&
      (!h.has('Content-Length') || +h.get('Content-Length') === size), changed)
    if (inflateSize === undefined) return await collect(r.body, size, abort)
    let remaining = size
    const limited = r.body.pipeThrough(new TransformStream({
      transform(bytes, controller) {
        remaining -= bytes.length
        requireZip(remaining >= 0, changed)
        controller.enqueue(bytes)
      },
      flush() { requireZip(!remaining, changed) }
    }))
    return await collect(limited.pipeThrough(new DecompressionStream('deflate-raw')), inflateSize, abort)
  } catch (e) {
    if (signal?.aborted) signal.throwIfAborted()
    if (abort.aborted) throw new Error('预览请求超时')
    if (e instanceof TypeError) throw new Error('网络或解压异常，请下载完整 ZIP')
    throw e
  } finally { stop.abort() }
}

function checkExtra(bytes, start, size) {
  const [word] = fields(bytes)
  const end = start + size
  requireZip(end <= bytes.length)
  for (let p = start; p < end;) {
    requireZip(p + 4 <= end)
    requireZip(word(p) !== 1, '暂不支持 ZIP64')
    p += 4 + word(p+2)
    requireZip(p <= end)
  }
}

function entryPath(raw, utf8) {
  let path
  try { path = new TextDecoder('utf-8', {fatal:true}).decode(raw) }
  catch {
    requireZip(!utf8, 'ZIP 文件名编码无效')
    path = new TextDecoder('gb18030').decode(raw)
  }
  const parts = path.split(/[\\/]/).filter(s => s && s !== '..' && s !== '.')
  requireZip(parts.length && parts.length <= 128)
  return parts.map(cleanName)
}

async function inspectZip(url, signal) {
  const a = {url:httpUrl(url), entries:[]}
  requireZip(a.url, '请提供 ZIP 文件直链')
  const tail = await read(a, null, tailSize, signal)
  const [u16,u32] = fields(tail)
  let pos = tail.length - 22
  while (pos >= 0 && (u32(pos) !== 0x06054b50 || pos+22+u16(pos+20) !== tail.length)) pos--
  requireZip(pos >= 0)
  requireZip(!u16(pos+4) && !u16(pos+6) && u16(pos+8) === u16(pos+10), '不支持分卷 ZIP')
  const count = u16(pos+10), length = u32(pos+12)
  a.directory = u32(pos+16)
  requireZip(count !== 65535 && length !== 0xffffffff && a.directory !== 0xffffffff &&
    (pos < 20 || u32(pos-20) !== 0x07064b50), '暂不支持 ZIP64')
  requireZip(count <= 5000 && length <= 4*1024*1024, 'ZIP 目录超过 4 MB 或 5000 项')
  requireZip(a.directory + length === a.total - tail.length + pos)
  const dir = length <= pos ? tail.subarray(pos-length,pos) : await read(a, a.directory, length, signal)
  const [word,dword] = fields(dir)
  let p = 0
  for (let i = 0; i < count; i++) {
    requireZip(p+46 <= dir.length && dword(p) === 0x02014b50)
    const flags = word(p+8), method = word(p+10)
    const crc = dword(p+16), compressed = dword(p+20), size = dword(p+24)
    const nameSize = word(p+28), extra = word(p+30), offset = dword(p+42)
    const next = p+46+nameSize+extra+word(p+32)
    requireZip(nameSize && nameSize <= 4096 && next <= dir.length)
    requireZip(!word(p+34), '不支持分卷 ZIP')
    requireZip(!(flags & 0x2041), '不支持加密 ZIP')
    requireZip(method === 0 || method === 8, '仅支持存储或 Deflate 压缩')
    requireZip(size !== 0xffffffff && compressed !== 0xffffffff && offset !== 0xffffffff, '暂不支持 ZIP64')
    requireZip(offset+30+nameSize+compressed <= a.directory && (method || compressed === size))
    checkExtra(dir,p+46+nameSize,extra)
    const raw = dir.subarray(p+46,p+46+nameSize)
    if (raw.at(-1) !== 47 && raw.at(-1) !== 92 && !(dword(p+38) & 0x10)) {
      const parts = entryPath(raw, flags & 0x800)
      a.entries.push({name:parts.at(-1), path:parts.join('/'), size, compressed, flags, method, offset, crc, raw})
    }
    p = next
  }
  requireZip(p === dir.length)
  return a
}

const table = Uint32Array.from({length:256}, (_, c) => {
  for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0)
  return c
})

async function extractEntry(a, entry, signal) {
  requireZip(a.entries.includes(entry))
  const {size, compressed, flags, method, offset, crc, raw} = entry
  requireZip(size <= fileLimit && compressed <= fileLimit, '单个文件提取上限为 64 MB')
  const header = await read(a, offset, 30, signal)
  const [word,dword] = fields(header)
  requireZip(dword(0) === 0x04034b50 && word(6) === flags && word(8) === method && word(26) === raw.length)
  for (const [field,value] of [[14,crc],[18,compressed],[22,size]]) {
    requireZip(dword(field) === value || ((flags & 8) && !dword(field)))
  }
  const headerSize = raw.length+word(28)
  const start = offset+30+headerSize
  requireZip(start+compressed <= a.directory)
  const meta = await read(a, offset+30, headerSize, signal)
  requireZip(raw.every((v,i) => meta[i] === v))
  checkExtra(meta,raw.length,word(28))
  requireZip(compressed || (!method && !size))
  const data = compressed ? await read(a,start,compressed,signal,method ? size : undefined) : new Uint8Array()
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8)
  requireZip((~c >>> 0) === crc, '文件校验失败，已停止提取')
  return new Blob([data], {type:'application/octet-stream'})
}
const BDM = (() => {
  const css = `
  .metrics{container:bdm-stats/inline-size;min-width:0;font:13px/1.55 "Segoe UI","Microsoft YaHei UI",sans-serif;color:#e7e7e7;text-align:left;font-variant-numeric:tabular-nums}
  .metrics *{box-sizing:border-box}
  .metrics .file,.metrics .server,.metrics dd,.metrics .line span,.metrics .avg,.metrics .bar button{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .metrics .file{display:block;height:23px;line-height:23px;font-size:15px;font-weight:600;color:#fff;unicode-bidi:plaintext}
  .metrics .server{font-size:12px;line-height:19px;height:19px;color:#b6b6b6;margin:1px 0 10px}
  .metrics .info{display:grid;grid-template-columns:minmax(0,1fr) 35%;gap:14px;align-items:center}
  .metrics dl{display:grid;grid-template-columns:76px minmax(0,1fr);margin:0;line-height:22px}
  .metrics dt{color:#b8b8b8}
  .metrics dd{margin:0}
  .metrics .graph{min-width:0;align-self:end;color:#bcbcbc;font-size:12px}
  .metrics .plot{width:100%;height:57px;display:block;border-radius:6px;background:repeating-linear-gradient(0deg,transparent 0 13px,#ffffff0a 13px 14px),repeating-linear-gradient(90deg,#191919 0 22px,#222 22px 23px)}
  .metrics .scale{display:flex;justify-content:space-between;white-space:nowrap;gap:5px;margin-top:3px}
  .metrics .progress{display:flex;align-items:center;gap:12px;margin:9px 0}
  .metrics .total{flex:1;height:9px;background:#414141;border-radius:3px;overflow:hidden}
  .metrics .total i{height:100%;display:block;background:#1677E5;border-radius:inherit}
  .metrics .percent{width:53px;text-align:right;color:#fff;white-space:nowrap}
  .metrics .bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .metrics .bar button{position:relative;cursor:pointer;background:#383838;color:#eee;border:0;border-radius:8px;font:13px/30px "Microsoft YaHei UI",sans-serif;min-width:60px;max-width:100%;height:30px;padding:0 10px}
  .metrics .bar button:disabled{opacity:.55;cursor:default}
  .metrics .bar button:hover:not(:disabled){background:#454545}
  .metrics .bar .toggle{margin-right:auto;display:flex;align-items:center;justify-content:center;gap:7px}
  .metrics .bar .copy{width:76px}
  .metrics .toggle:after{content:"";width:6px;height:6px;border-left:1px solid;border-top:1px solid;transform:rotate(45deg);margin-top:3px}
  .metrics .toggle[aria-expanded=false]:after{transform:rotate(225deg);margin-top:-3px}
  .metrics .strip{display:flex;gap:1px;height:7px;margin:14px 0 10px;overflow:hidden;border-radius:2px}
  .metrics .strip i{flex:1;background:linear-gradient(to right,#ccc var(--v),#ffffff14 var(--v));border-radius:2px}
  .metrics .table{border-radius:8px;max-height:191px;overflow:auto;scrollbar-width:thin;scrollbar-gutter:stable;background:linear-gradient(#343434 26px,#202020 26px)}
  .metrics .line{display:grid;grid-template-columns:12% 23% 24% 22% 19%;line-height:20px;font-size:12px}
  .metrics .line span{padding:0 8px}
  .metrics .heading{position:sticky;top:0;color:#d5d5d5;background:#343434;line-height:26px}
  .metrics .lines{padding:2px 0 3px}
  .metrics .chunk{display:block;align-self:center;height:5px;margin:0 10px 0 8px;border-radius:2px;overflow:hidden;background:#ffffff14}
  .metrics .chunk:before{content:"";display:block;height:100%;width:var(--v,0%);border-radius:inherit;background:#ccc}
  .metrics [hidden]{display:none!important}
  button>.wave{position:absolute;pointer-events:none;border-radius:50%;background:currentColor;opacity:0}
  @container bdm-stats (max-width:445px){
    .metrics .info{grid-template-columns:minmax(0,1fr)}
    .metrics .graph{display:none}
    .metrics dl{grid-template-columns:68px minmax(0,1fr);line-height:21px}
    .metrics .line{grid-template-columns:36px minmax(0,1fr) minmax(0,1.2fr) 19% 49px}
    .metrics .line span{padding:0 4px}
    .metrics .chunk{margin:0 7px 0 4px}
    .metrics .bar:has(.speedBtn){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
    .metrics .bar:has(.speedBtn) button{min-width:0;width:100%;padding:0 5px}
    .metrics .bar:has(.speedBtn) .toggle{grid-column:1/-1}
  }
  @container bdm-stats (max-width:344px){
    .metrics .bar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
    .metrics .bar button{width:100%;min-width:0;padding:0 5px}
    .metrics .line{grid-template-columns:34px minmax(0,1fr) minmax(0,1.2fr) 46px}
    .metrics .line>*:nth-child(4){display:none}
  }
  @container bdm-stats (max-width:240px){
    .metrics .line{grid-template-columns:34px minmax(0,1fr) minmax(0,1.2fr)}
    .metrics .line>*:last-child{display:none}
    .metrics .bar,.metrics .bar:has(.speedBtn){grid-template-columns:minmax(0,1fr)}
  }
  `
  const status={queued:'排队中',scheduled:'定时下载',running:'下载中',paused:'已暂停',pausing:'正在暂停',
    failed:'下载失败',saving:'正在保存',complete:'已提交保存',stopping:'正在清理'}
  const $=(el,s)=>el.querySelector(s)
  const set=(el,text)=>{if(el.textContent!==text)el.textContent=text}
  const latest=new WeakMap()
  function size(n){
    if(n==null)return '未知'
    let i=0
    while(n>=1024&&i<4){n/=1024;i++}
    return n.toFixed(!i||n>=100?0:i>=3?2:1)+' '+['B','KB','MB','GB','TB'][i]
  }
  function duration(t){
    if(!Number.isFinite(t)||t<0)return '估算中'
    if(t<60)return Math.max(1,Math.ceil(t))+' 秒'
    if(t<3600)return Math.floor(t/60)+' 分 '+Math.floor(t%60)+' 秒'
    return Math.floor(t/3600)+' 小时 '+Math.floor(t/60%60)+' 分'
  }
  function plot(canvas,data=[]){
    const g=canvas.getContext('2d')
    if(!g)return
    const w=canvas.width,h=canvas.height
    g.clearRect(0,0,w,h)
    const samples=data.slice(-30)
    const step=w/29,peak=Math.max(...samples,1)*1.1
    g.beginPath()
    samples.forEach((v,i)=>g.lineTo(w-(samples.length-1-i)*step,h-3-(h-6)*v/peak))
    g.lineWidth=2.5
    g.lineJoin='round'
    g.strokeStyle='#66aaff'
    g.stroke()
  }
  function create(){
    const root=document.createElement('div')
    root.className='metrics'
    root.innerHTML='<div class="file"></div><div class="server"></div>'+
      '<div class="info"><dl><dt>状态</dt><dd class="state"></dd><dt>文件大小</dt><dd class="size"></dd>'+
      '<dt>已下载</dt><dd class="amount"></dd><dt>传输速度</dt><dd class="speed"></dd>'+
      '<dt>剩余时间</dt><dd class="eta"></dd><dt>断点续传</dt><dd class="resume"></dd></dl>'+
      '<div class="graph"><canvas class="plot" width="360" height="114" aria-label="速度曲线"></canvas>'+
      '<div class="scale"><span>平均速度</span><span class="avg"></span></div></div></div>'+
      '<div class="progress"><div class="total" role="progressbar" aria-label="总进度"><i></i></div><span class="percent"></span></div>'+
      '<div class="bar"><button type="button" class="toggle" aria-expanded="true">连接详情</button></div>'+
      '<div class="connections"><div class="strip" title="文件各位置的下载进度"></div><div class="table">'+
      '<div class="line heading"><span>连接</span><span>已下载</span><span>速度</span><span>分段进度</span><span>状态</span></div>'+
      '<div class="lines"></div></div></div>'
    const toggle=$(root,'.toggle'),details=$(root,'.connections')
    const expand=open=>{
      details.hidden=!open
      toggle.setAttribute('aria-expanded',String(open))
      if(open&&latest.has(root))renderConnections(root,latest.get(root))
    }
    // 首次展示时决定是否收起。进度刷新和窗口尺寸变化不覆盖用户的选择。
    if(matchMedia('(max-width:490px), (max-height:460px)').matches)expand(false)
    toggle.onclick=()=>expand(details.hidden)
    return root
  }
  function render(root,j){
    const p=j.progress||{}, paused=j.state==='paused',single=p.mode==='single',multi=p.mode==='multi'
    const write=(key,text)=>{
      const el=$(root,'.'+key)
      set(el,text)
      if(el.title!==text)el.title=text
    }
    write('file',j.name)
    write('server',j.site)
    const detail=p.checking?'正在校验 '+size(p.verified):!single&&!multi?'检查链接':
      (single?'单路下载':'正在接收数据，'+p.active+' 路请求')+(p.retries?'，重试 '+p.retries+' 次':'')
    write('state',j.state==='running'?detail:status[j.state])
    write('size',size(p.total))
    write('amount',size(p.received||0))
    write('speed',size(p.speed||0)+'/s')
    write('avg',size(p.average||0)+'/s')
    write('eta',paused?'已暂停':p.checking?'校验中':p.total&&p.speed?duration((p.total-p.received)/p.speed):'估算中')
    write('resume',single?'不支持，继续时从头下载':multi?'支持':'检测中')
    const percent=p.total?Math.min(p.received>=p.total?100:99.9,(p.received||0)/p.total*100).toFixed(1):null
    write('percent',percent==null?'未知':percent+'%')
    $(root,'.total i').style.width=(percent||0)+'%'
    if(percent!=null)$(root,'.total').setAttribute('aria-valuenow',percent)
    else $(root,'.total').removeAttribute('aria-valuenow')
    plot($(root,'.plot'),j.history)
    latest.set(root,j)
    if(!$(root,'.connections').hidden)renderConnections(root,j)
  }
  function renderConnections(root,j) {
    const p=j.progress||{},paused=j.state==='paused'
    const n=p.mode==='single'?1:j.limit
    const strip=$(root,'.strip'),map=p.map||[]
    if(strip.children.length!==map.length)strip.replaceChildren(...map.map(()=>document.createElement('i')))
    map.forEach((v,i)=>strip.children[i].style.setProperty('--v',v+'%'))
    const lines=$(root,'.lines')
    if(lines.children.length!==n)lines.replaceChildren(...Array.from({length:n},(_,i)=>{
      const d=document.createElement('div')
      d.className='line'
      d.innerHTML='<span>'+(i+1)+'</span><span></span><span></span><i class="chunk"></i><span></span>'
      return d
    }))
    for(let i=0;i<n;i++){
      const row=lines.children[i].children
      set(row[1],size(p.counts?.[i]||0))
      set(row[2],size(paused?0:p.rates?.[i]||0)+'/s')
      row[3].style.setProperty('--v',Math.round((p.lanes?.[i]||0)*100)+'%')
      set(row[4],paused?'已暂停':p.checking?'已完成':p.open?.[i]?'接收中':p.busy?.[i]?'等待中':p.counts?.[i]?'已完成':'空闲')
    }
  }
  function ripple(root){
    root.addEventListener('pointerdown',e=>{
      const b=e.target.closest('button')
      if(!b||b.disabled||matchMedia('(prefers-reduced-motion: reduce)').matches)return
      const r=b.getBoundingClientRect(),d=Math.hypot(r.height,r.width)*2
      const wave=document.createElement('i')
      wave.className='wave'
      Object.assign(wave.style,{width:d+'px',height:d+'px',left:e.clientX-r.left-d/2+'px',top:e.clientY-r.top-d/2+'px'})
      b.append(wave)
      wave.animate([{transform:'scale(0)',opacity:.25},{transform:'scale(1)',opacity:0}],{duration:380,easing:'ease-out'}).onfinish=()=>wave.remove()
    })
  }
  return {css,status,size,create,render,ripple}
})()

function installCapture(chrome) {
(() => {
  const ask = data => chrome.runtime.sendMessage({...data, to:'host'})
  let auto = true, box, mini, label, speed, ring, hideTimer, last, hidden, pop, metrics, latest, floating=true, skip=[], types=[], pause, cancel, confirmTimer
  const direct = /\.(?:zip|7z|rar|tar|gz|bz2|xz|tgz|zst|iso|img|bin|dmg|pkg|deb|rpm|apk|msi|exe|msix|whl|cab|vhdx?|ova|vmdk|crx|jar|gguf|safetensors)$/i

  ask({cmd:'prefs'}).then(config).catch(() => {})
  window.addEventListener('pageshow', e => {
    if (e.persisted && chrome.runtime?.id) {
      box?.remove()
      ask({cmd:'prefs'}).then(config).catch(() => {})
    }
  })

  window.addEventListener('click', e => {
    if (!auto || !chrome.runtime?.id || !e.isTrusted || e.defaultPrevented ||
        e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    const link = e.composedPath().find(x => x instanceof HTMLAnchorElement || x instanceof HTMLAreaElement)
    if (!link || !link.getAttribute('href')?.trim() || link.hasAttribute('onclick') ||
        !/^https?:$/.test(link.protocol) || link.username || link.password ||
        link.hasAttribute('data-bdm-ignore') || link.href.includes('#') || /\.user\.js$/i.test(link.pathname) ||
        (!link.hasAttribute('download') && !direct.test(link.pathname) && !types.some(x=>link.pathname.toLowerCase().endsWith('.'+x)))) return
    if (link.hostname === 'github.com' && link.pathname.includes('/blob/')) return
    if (skip.some(x=>[location.hostname,link.hostname].some(h=>h===x||h.endsWith('.'+x)))) return
    e.preventDefault()
    const url = link.href
    const suggested = link.download
    function fallback() {
      const a = document.createElement('a')
      a.href = url
      if (link.hasAttribute('download')) a.download = suggested
      a.target = link.target
      a.rel = 'noopener'
      a.click()
    }
    ask({cmd:'capture', url, suggested}).then(r => { if (!r?.ok) fallback() }, fallback)
  })


  function config(p) {
    auto=p.auto
    floating=p.floating
    const split=s=>String(s||'').toLowerCase().split(/[\s,，]+/).map(x=>x.replace(/^\./,'')).filter(Boolean)
    skip=split(p.skip)
    types=split(p.types)
    if(!floating) dismiss()
  }

  function resetCancel(){
    clearTimeout(confirmTimer)
    if(!cancel)return
    cancel.textContent='取消'
    delete cancel.dataset.confirm
  }

  function collapse(){
    resetCancel()
    if(!pop)return
    pop.hidden=true
    mini.hidden=false
  }

  function dismiss(){
    clearTimeout(hideTimer)
    collapse()
    box?.remove()
  }

  function mount() {
    box=document.createElement('div')
    box.style.cssText='all:initial!important;position:fixed!important;right:min(18px,4vw)!important;bottom:min(20px,4dvh)!important;z-index:2147483647!important;display:block!important;width:max-content!important;height:auto!important;direction:ltr!important;unicode-bidi:isolate!important'
    const shadow=box.attachShadow({mode:'closed'})
    shadow.innerHTML='<style>'+BDM.css+`
      :host::before,:host::after{display:none!important;content:none!important}
      *{box-sizing:border-box}
      section,aside{font:14px "Segoe UI","Microsoft YaHei UI",sans-serif;background:#191919f5;color:white;border-radius:12px;box-shadow:0 3px 18px #0003;color-scheme:dark;direction:ltr}
      aside{display:flex;align-items:center;width:min(216px,92vw);height:36px;padding:0 4px}
      button{position:relative;overflow:hidden;border:0;border-radius:8px;background:none;color:inherit;cursor:pointer;font:inherit;height:30px;padding:0 9px}
      button:hover{background:#ffffff12}
      aside button{display:flex;align-items:center;gap:8px;font-size:13px;font-variant-numeric:tabular-nums}
      aside button:first-child{flex:1;min-width:0}
      aside span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
      aside .rate{margin-left:auto;color:#ddd}
      i.ring{flex:none;background:conic-gradient(#1677E5 var(--p,0%),#fff3 0);width:17px;height:17px;border-radius:50%;mask:radial-gradient(transparent 48%,black 52%)}
      section{width:min(552px,92vw);max-height:92dvh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;background:#262626;box-shadow:0 5px 28px #0004}
      header{position:sticky;top:0;z-index:1;font-size:13px;line-height:36px;text-align:left;padding-left:17px;background:#303030}
      header button{position:absolute;right:5px;top:3px}
      .metrics{margin:13px 18px 16px}
      .metrics .bar .cancel{min-width:76px}
      svg{width:16px;height:16px;display:block}
      [hidden]{display:none!important}
      @media(max-width:550px),(max-height:550px){.metrics{margin:12px}.metrics .table{max-height:clamp(84px,calc(92dvh - 378px),191px)}}
      </style><aside><button title="下载统计"><i class="ring"></i><span></span><span class="rate"></span></button><button aria-label="隐藏进度"></button></aside>
      <section hidden><header>BDM 下载进度<button aria-label="收起"></button></header></section>`
    mini=shadow.querySelector('aside')
    pop=shadow.querySelector('section')
    label=mini.querySelector('span')
    speed=mini.querySelector('.rate')
    ring=mini.querySelector('.ring')
    metrics=BDM.create()
    pop.append(metrics)
    BDM.ripple(shadow)
    const [expand,hide]=mini.querySelectorAll('button')
    const close=pop.querySelector('header button')
    const manage=document.createElement('button')
    manage.textContent='管理下载'
    pause=document.createElement('button')
    cancel=document.createElement('button')
    cancel.className='cancel'
    cancel.textContent='取消'
    metrics.querySelector('.bar').append(manage,pause,cancel)
    pause.onclick=e=>{
      if(e.isTrusted)ask({cmd:'inline',id:last,action:latest.state==='paused'?'resume':'pause'}).catch(()=>{})
    }
    cancel.onclick=e=>{
      if(!e.isTrusted)return
      if(cancel.dataset.confirm===last){
        ask({cmd:'inline',id:last,action:'remove'}).catch(()=>{})
        return
      }
      cancel.dataset.confirm=last
      cancel.textContent='确认取消'
      confirmTimer=setTimeout(resetCancel,3000)
    }
    hide.innerHTML=close.innerHTML='<svg viewBox="0 0 16 16"><path d="m2 2 12 12M2 14 14 2" stroke="currentColor" stroke-width="1.7"/></svg>'
    expand.onclick=()=>{
      if(!['running','pausing','paused','queued'].includes(latest?.state))return ask({cmd:'show'}).catch(()=>{})
      mini.hidden=true
      pop.hidden=false
      BDM.render(metrics,latest)
    }
    hide.onclick=()=>{hidden=last;dismiss()}
    close.onclick=collapse
    manage.onclick=e=>{if(e.isTrusted)ask({cmd:'show'}).catch(()=>{})}
    shadow.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!pop.hidden){
        collapse()
        expand.focus({preventScroll:true})
      }
    })
    for(const type of ['keydown','keyup','keypress','click'])shadow.addEventListener(type,e=>e.stopPropagation())
  }

  chrome.runtime.onMessage.addListener(m=>{
    if(m.kind==='config')config(m.prefs)
    if(m.kind!=='pill'||!floating||!document.documentElement||hidden===m.id)return
    if(m.state==='removed'&&m.id!==last)return
    clearTimeout(hideTimer)
    if(m.state==='removed')return dismiss()
    if(!box)mount()
    if(m.id!==last)resetCancel()
    latest=m.stats
    last=m.id
    const caption=m.state==='paused'?'继续':'暂停'
    if(pause.textContent!==caption)pause.textContent=caption
    pause.disabled=m.state==='pausing'
    pause.title=latest?.progress?.mode==='single'?'单路任务继续时从头下载':''
    const done=['failed','complete'].includes(m.state)
    if(!pop.hidden) {
      if(latest&&['running','paused','pausing','queued'].includes(m.state))BDM.render(metrics,latest)
      else collapse()
    }
    const running=m.state==='running'&&!latest?.progress?.checking
    label.textContent=running?(m.percent==null?'下载中':m.percent+'%'):m.state==='running'?'校验中':BDM.status[m.state]
    speed.textContent=running?(m.speed?BDM.size(m.speed)+'/s':'正在连接'):''
    ring.style.setProperty('--p',(m.state==='complete'?100:(m.percent??0))+'%')
    if(!box.isConnected)document.documentElement.append(box)
    if(done)hideTimer=setTimeout(dismiss,m.state==='complete'?2300:7500)
  })
})()
}

function installTransfer(self, postMessage, navigator) {
const MiB = 1048576
const bins = 72
const timeout = 30000
const fatal = message => Object.assign(new Error(message), { hard: true })
const changed = () => fatal('文件版本或分段支持已变化，请重新下载')
const invalid = () => fatal('服务器返回的分段与请求不符，已停止合并')
let job, file, writer, group, output, source, validator, total = null, received = 0
let cursor = 0, queued = [], limit, retries = 0, active = 0, running = false
let mode = 'probe', nextSize, cooldown = 0, lastIncrease = 0
let previous, previousBytes, speed = 0
let elapsedMs = 0
let assembled = false, checking = false, verified = 0, hash
let bytesPerMs = 0, budget = 0, updated = 0, throttleTimer
const waiting = []
let counters, samples, rates
const coverage = new Float64Array(bins)
const routes = new Map()

self.onmessage = ({ data }) => {
  if (data.type === 'pause') group?.abort()
  if (data.type === 'speed') setSpeed(data.speedLimit)
  if (data.type === 'start' && !running) {
    job = data
    counters ??= new Float64Array(job.limit)
    samples ??= new Float64Array(job.limit)
    rates ??= new Float64Array(job.limit)
    job.maxRetries = Number.isInteger(data.maxRetries) ? Math.min(8, Math.max(0, data.maxRetries)) : 3
    run()
  }
}

// 同一个任务的所有请求共用一份额度。网络停顿后最多攒下 250 毫秒的额度。
function setSpeed(kib) {
  bytesPerMs = Number.isFinite(kib) && kib > 0 ? kib * 1024 / 1000 : 0
  budget = 0
  updated = performance.now()
  distribute()
}

function distribute(scheduled = false) {
  clearTimeout(throttleTimer)
  throttleTimer = null
  if (group?.signal.aborted) {
    for (const w of waiting.splice(0)) w.reject(group.signal.reason)
    return
  }
  const now = performance.now()
  budget = Math.min(Math.max(1, bytesPerMs * 250), budget + (now - updated) * bytesPerMs)
  updated = now
  while (waiting.length) {
    if (bytesPerMs && budget < 1) break
    if (!scheduled && budget < Math.min(bytesPerMs * 20, waiting[0].want)) break
    const share = bytesPerMs ? Math.max(1, Math.floor(budget / waiting.length)) : Infinity
    const w = waiting.shift()
    const amount = Math.min(w.want, share)
    if (bytesPerMs) budget -= amount
    w.resolve(amount)
  }
  if (waiting.length) throttleTimer = setTimeout(distribute, 40, true)
}

function allowance(want) {
  group.signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    waiting.push({want, resolve, reject})
    if (!throttleTimer) distribute()
  })
}

function report() {
  const now = performance.now()
  const elapsed = now - previous
  if (elapsed >= 200) {
    const current = Math.max(0, received - previousBytes) * 1000 / elapsed
    elapsedMs += elapsed
    for (let i = 0; i < job.limit; i++) {
      const rate = (counters[i] - samples[i]) * 1000 / elapsed
      rates[i] = rates[i] ? rates[i] * 0.46 + rate * 0.54 : rate
      samples[i] = counters[i]
    }
    speed = speed ? speed * 0.62 + current * 0.38 : current
    previous = now
    previousBytes = received
  }
  postMessage({type:'progress', received, total, speed, mode, retries, active, checking, verified,
    average:elapsedMs ? received * 1000 / elapsedMs : 0,
    counts:Array.from(counters.subarray(0,job.limit)),
    busy:Array.from({length:job.limit},(_,i)=>routes.has(i)),
    open:Array.from({length:job.limit},(_,i)=>!!routes.get(i)?.open),
    rates:Array.from(rates.subarray(0, mode === 'multi' ? job.limit : 1)),
    limit: mode === 'multi' ? limit : 1,
    map: total ? Array.from(coverage, x => Math.min(100, Math.round(x * bins * 100 / total))) : [],
    lanes: Array.from({length:mode === 'multi' ? job.limit : 1}, (_,i) => {
      const p = routes.get(i)
      return p?.end ? (p.at - p.start) / (p.end - p.start) : 0
    })
  })
}

function deposit(bytes, at) {
  if (!bytes.length) return
  let n = 0
  try {
    while (n < bytes.length) {
      const done = writer.write(bytes.subarray(n), {at: at + n})
      if (!done) throw new Error()
      n += done
    }
  } catch {
    throw fatal('无法写入临时文件，请检查可用磁盘空间')
  }
  received += n
  if (!total) return
  const width = total / bins
  const end = at + n
  for (let i = Math.floor(at / width); i < bins && i * width < end; i++) {
    coverage[i] += Math.max(0, Math.min(end, (i + 1) * width) - Math.max(at, i * width))
  }
}

function delay(ms, signal) {
  signal.throwIfAborted()
  if (ms <= 0) return
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    function stop() { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', stop, {once:true})
  })
}

function checkStatus(r) {
  if (r.status === 412 || r.status === 416) throw changed()
  if ([408,425,429,500,502,503,504].includes(r.status)) {
    const after = r.headers.get('Retry-After')
    let ms = /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
    if (ms > 120000) throw fatal('服务器要求稍后再试')
    if (r.status === 429 || r.status === 503) {
      limit = Math.max(1, Math.ceil(limit / 2))
      lastIncrease = performance.now()
      cooldown = Math.max(cooldown, Date.now() + (ms > 0 ? ms : 800))
    }
    throw new Error('服务器暂不可用 ' + r.status)
  }
  if (r.status === 401 || r.status === 403) throw fatal('访问被拒绝，请检查登录状态或链接有效期')
  if (![200,206].includes(r.status)) throw fatal('服务器响应异常 ' + r.status)
  if (/^(text\/html|application\/xhtml\+xml)\b/i.test(r.headers.get('Content-Type') || '') &&
      !/^attachment\b/i.test(r.headers.get('Content-Disposition') || '')) {
    throw fatal('链接返回了网页，请使用文件直链')
  }
}

function length(r) {
  const raw = r.headers.get('Content-Length')
  if (raw === null) return null
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(+raw)) throw invalid()
  return +raw
}

function identity(r) {
  return !r.headers.has('Content-Encoding') || /^identity$/i.test(r.headers.get('Content-Encoding'))
}

function version(r) {
  const tag = r.headers.get('ETag')
  if (/^"[^"]*"$/.test(tag || '')) return ['ETag', tag]
  if (tag) return null
  const date = r.headers.get('Last-Modified')
  const age = Date.parse(r.headers.get('Date')) - Date.parse(date)
  return age >= 60000 ? ['Last-Modified', date] : null
}

function checkRange(r, from, end, size) {
  if (r.status !== 206 || !identity(r)) throw changed()
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(r.headers.get('Content-Range') || '')
  if (!m || +m[1] !== from || +m[2] !== end - 1 || +m[3] < end ||
      !Number.isSafeInteger(+m[3]) || (size != null && +m[3] !== size) ||
      (length(r) ?? end - from) !== end - from) throw invalid()
  return +m[3]
}

// The inactivity deadline follows the last byte, not the age of a healthy stream.
async function request(headers, consume) {
  while (active >= limit || cooldown > Date.now()) {
    await delay(Math.max(75, cooldown - Date.now()), group.signal)
  }
  group.signal.throwIfAborted()
  const local = new AbortController()
  const signal = AbortSignal.any([group.signal, local.signal])
  let last = performance.now(), timer, throttled = false
  function check() {
    const left = throttled ? timeout : timeout - (performance.now() - last)
    if (left <= 0) local.abort()
    else timer = setTimeout(check, left)
  }
  check()
  active++
  try {
    const r = await fetch(mode === 'multi' ? source : job.url, {
      signal, headers, cache:'no-store', credentials:'include', referrerPolicy:'no-referrer'
    })
    signal.throwIfAborted()
    last = performance.now()
    return await consume(r, (waiting = false) => {
      throttled = waiting
      last = performance.now()
    })
  } catch (e) {
    if (local.signal.aborted) throw new Error('等待数据超时')
    throw e
  } finally {
    active--
    clearTimeout(timer)
    local.abort()
  }
}

// Keep file offsets exclusive at the upper bound. Never commit a byte beyond it.
async function copy(r, p, tick) {
  const reader = r.body?.getReader()
  if (!reader) throw invalid()
  p.open=true
  const buf = new Uint8Array(256 * 1024)
  let used = 0
  function flush() {
    deposit(buf.subarray(0, used), p.at)
    if (p.id != null) counters[p.id] += used
    p.at += used
    used = 0
  }
  function append(value) {
    if (value.length >= buf.length) {
      flush()
      deposit(value, p.at)
      if (p.id != null) counters[p.id] += value.length
      p.at += value.length
    } else {
      if (used + value.length > buf.length) flush()
      buf.set(value, used)
      used += value.length
      const threshold = bytesPerMs ? Math.min(65536, bytesPerMs * 180 / Math.max(1, active)) : 65536
      if (used >= threshold) flush()
    }
  }
  try {
    for (;;) {
      const {done, value} = await reader.read()
      group.signal.throwIfAborted()
      if (done) break
      if (p.end !== null && p.at + used + value.length > p.end) throw invalid()
      if (!bytesPerMs) append(value)
      else {
        // 每个流只保留当前读取块，分配完额度后才读取下一块。
        tick(true)
        for (let i = 0; i < value.length;) {
          const n = await allowance(value.length - i)
          group.signal.throwIfAborted()
          append(value.subarray(i, i + n))
          i += n
        }
      }
      tick()
    }
  } finally {
    flush()
    p.open=false
    reader.releaseLock()
  }
  if (p.end !== null && p.at !== p.end) throw new Error('网络连接提前中断')
}

async function retry(action) {
  for (let i = 0; ; i++) {
    group.signal.throwIfAborted()
    try {
      return await action()
    } catch (e) {
      group.signal.throwIfAborted()
      if (e.hard || i >= job.maxRetries || e.name === 'QuotaExceededError') throw e
      retries++
      await delay(450 * 2 ** i + Math.random() * 180, group.signal)
    }
  }
}

function nameOf(r) {
  output = job.overrideName?.trim() ? cleanName(job.overrideName) :
    filename(r.url, r.headers.get('Content-Disposition'), job.suggested)
  postMessage({type:'name', name:output})
}

async function checkSpace() {
  if (!total) return
  const {usage, quota} = await navigator.storage.estimate()
  if (total > quota - usage) throw fatal('浏览器临时空间不足，请使用原生下载')
}

async function begin() {
  const probe = mode !== 'single' && job.limit !== 1
  mode = probe ? 'probe' : 'single'
  received = previousBytes = speed = 0
  elapsedMs = 0
  counters.fill(0)
  samples.fill(0)
  rates.fill(0)
  coverage.fill(0)
  writer.truncate(0)
  total = null
  const useFull = await request(probe ? {Range:'bytes=0-0'} : {}, async (r, tick) => {
    if (probe && [400,416].includes(r.status)) return true
    checkStatus(r)
    if (r.status === 206) {
      if (!probe) throw invalid()
      if (!identity(r)) return true
      total = checkRange(r, 0, 1)
      validator = version(r)
      if (!validator || total < MiB || job.limit === 1) return true
      nameOf(r)
      source = r.url
      await checkSpace()
      const p = {id:0, at:0, end:1}
      await copy(r, p, tick)
      cursor = 1
      nextSize = Math.max(MiB / 4, Math.min(4 * MiB, Math.ceil(total / (limit * 3))))
      mode = 'multi'
      report()
      return false
    }
    if (r.headers.has('Content-Range')) throw invalid()
    mode = 'single'
    nameOf(r)
    total = identity(r) ? length(r) : null
    await checkSpace()
    const p = {start:0, at:0, end:total, id:0}
    routes.set(0, p)
    report()
    try { await copy(r, p, tick) } finally { routes.clear() }
    total = received
    return false
  })
  if (useFull) {
    mode = 'single'
    return begin()
  }
}

function take() {
  if (queued.length) return queued.shift()
  if (cursor >= total) return
  const start = cursor
  const share = Math.ceil((total - start) / Math.max(1, limit - routes.size))
  const size = Math.min(nextSize, Math.max(256 * 1024, share))
  cursor = Math.min(total, start + size)
  return {start, at:start, end:cursor}
}

async function lane(id) {
  while (!group.signal.aborted) {
    if (id >= limit) {
      if (cursor === total && !queued.length) return
      await delay(600, group.signal)
      continue
    }
    const p = take()
    if (!p) return
    p.id = id
    routes.set(id, p)
    try {
      await retry(async () => {
        if (p.at === p.end) {
          // All bytes arrived but framing failed. Recheck the final byte.
          p.at--
          received--
          coverage[Math.min(bins - 1, Math.floor(p.at / total * bins))]--
        }
        const from = p.at
        const then = performance.now()
        await request({Range:'bytes=' + from + '-' + (p.end - 1), 'If-Range':validator[1]},
          async (r, tick) => {
            checkStatus(r)
            if (r.url !== source) throw changed()
            checkRange(r, from, p.end, total)
            if (r.headers.get(validator[0]) !== validator[1]) throw changed()
            await copy(r, p, tick)
          })
        const now = performance.now()
        const target = (p.end - from) * 900 / Math.max(1, now - then)
        nextSize = Math.round(Math.min(8 * MiB, Math.max(MiB / 4, nextSize * 0.75 + target * 0.25)))
        if (limit < job.limit && now - lastIncrease > 4000) {
          lastIncrease = now
          limit++
        }
      })
    } catch (err) {
      queued.push(p)
      throw err
    } finally {
      routes.delete(id)
    }
  }
}

function release() {
  try { writer?.close() } finally { writer = null }
}

async function verify() {
  checking = true
  hash ??= new Sha256()
  const block = new Uint8Array(Math.min(MiB, total))
  let lastYield = performance.now()
  report()
  while (verified < total) {
    group.signal.throwIfAborted()
    const count = await writer.read(block, {at:verified})
    if (count <= 0 || count > total - verified) throw fatal('无法读取临时文件进行校验')
    hash.update(block.subarray(0, count))
    verified += count
    if (performance.now() - lastYield >= 35) {
      await delay(1, group.signal)
      lastYield = performance.now()
    }
  }
  group.signal.throwIfAborted()
  const actual = hash.finish()
  checking = false
  if (actual !== job.sha256.toLowerCase()) throw fatal('SHA-256 校验不匹配，已停止保存')
}

async function run() {
  running = true
  group = new AbortController()
  group.signal.addEventListener('abort', distribute, {once:true})
  setSpeed(job.speedLimit)
  limit = job.limit
  previous = performance.now()
  previousBytes = received
  samples.set(counters)
  rates.fill(0)
  speed = 0
  const timer = setInterval(report, 300)
  let lanes = []
  try {
    if (job.sha256 && !/^[0-9a-f]{64}$/i.test(job.sha256)) throw fatal('SHA-256 应为 64 位十六进制值')
    if (!writer) {
      const root = await navigator.storage.getDirectory()
      file = await root.getFileHandle(job.path, {create:true})
      writer = await file.createSyncAccessHandle()
    }
    if (!assembled && mode !== 'multi') await retry(begin)
    if (!assembled && mode === 'multi') {
      lanes = Array.from({length:job.limit}, (_, i) => lane(i))
      await Promise.all(lanes)
    }
    group.signal.throwIfAborted()
    if (received !== total || writer.getSize() !== total || queued.length) throw invalid()
    writer.flush()
    assembled = true
    if (job.sha256) await verify()
    release()
    report()
    postMessage({type:'ready', file:await file.getFile(), name:output})
  } catch (err) {
    const paused = group.signal.aborted
    group.abort()
    await Promise.allSettled(lanes)
    if (paused) {
      report()
      postMessage({type:'paused'})
    } else {
      try { release() } catch {}
      const reason = err.name === 'QuotaExceededError' ? '临时空间不足' :
        err instanceof TypeError ? '无法连接，请检查网络与下载链接' : err.message
      postMessage({type:'failed', error:reason || '下载失败'})
    }
  } finally {
    clearInterval(timer)
    running = false
  }
}
}

function installEngine(chrome, Worker, navigator, crypto, URL) {
const rt = chrome.runtime
const jobs = new Map()
const host = data => rt.sendMessage({...data, to:'host'})
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const active = j => ['running','pausing'].includes(j.state)
const busy = j => active(j) || ['queued','scheduled','saving','paused','stopping'].includes(j.state)
const list = () => Array.from(jobs.values())
const idle = () => !list().some(j => j.state !== 'complete')
let idleTimer, alarm, simultaneous=2, perSite=2, globalLimit=0

function view(j) {
  const {id, name, state, progress, history, error, downloadId, limit} = j
  return {id, name, state, progress, history, error, downloadId, limit,
    averages:j.averages, cached:!!j.blob, site:new URL(j.url).hostname,
    startAt:j.startAt, speedLimit:j.speedLimit, checked:!!j.sha256, category:category(name)}
}

function notify(j, removed = false) {
  if (!removed && !jobs.has(j.id)) return
  const items = list()
  const running = items.filter(busy)
  const errors = items.some(t => t.state === 'failed')
  const badge = running.length ? String(running.length) : errors ? '!' : ''
  const current = running.filter(t => t.tab === j.tab).at(-1)
  const t = current || j
  const {received, total, speed} = t.progress
  host({cmd:'notify', badge, tab:j.tab,
    pill:{id:t.id, state:removed && !current ? 'removed' : t.state,
      speed, percent:total ? Math.floor(received * 100 / total) : null,
      stats:t.tab == null ? null : view(t)}
  }).catch(() => {})
  if (!removed || !jobs.has(j.id)) {
    rt.sendMessage({to:'panel', id:j.id, item:removed ? null : view(j)}).catch(() => {})
  }
  clearTimeout(idleTimer)
  if (idle()) idleTimer = setTimeout(() => host({cmd:'idle'}), jobs.size ? 120000 : 1000)
}

function add(m) {
  const existing = list().find(j => j.url === m.url && busy(j))
  if (existing) {
    if (m.sha256 && m.sha256.toLowerCase()!==existing.sha256?.toLowerCase()) {
      return {error:'已有同一链接的任务，请先移除旧任务再指定校验值'}
    }
    if (m.tab != null && m.tab !== existing.tab) {
      const old = existing.tab
      existing.tab = m.tab
      if (old != null) notify({...existing, tab:old}, true)
    }
    notify(existing)
    return {ok:true, id:existing.id}
  }
  if (jobs.size >= 150) {
    const old = list().find(j => j.state === 'complete')
    if (old) remove(old)
    else return {error:'任务已满，请先清理任务'}
  }
  const id = crypto.randomUUID()
  simultaneous = m.simultaneous
  globalLimit = m.globalLimit || 0
  perSite = m.perSite
  const {speedLimit,sha256,overrideName,maxRetries,folder,sortFiles,saveAs,startAt}=m
  const j = {id, url:m.url, suggested:m.suggested, name:overrideName||filename(m.url, '', m.suggested),
    speedLimit,sha256,overrideName,maxRetries,folder,sortFiles,saveAs,startAt,host:new URL(m.url).hostname,
    limit:m.limit, tab:m.tab, path:'rf-' + id + '.part',
    state:startAt>Date.now()?'scheduled':m.paused?'paused':'queued', history:[], averages:[], progress:{}}
  jobs.set(id, j)
  notify(j)
  pump()
  return {ok:true, id}
}

function distributeRates() {
  const running=list().filter(active).sort((a,b)=>(a.speedLimit||Infinity)-(b.speedLimit||Infinity))
  let left=globalLimit
  running.forEach((j,i)=>{
    const cap=globalLimit?Math.min(j.speedLimit||Infinity,left/(running.length-i)):j.speedLimit
    left-=cap
    if(j.worker&&j.applied!==cap)j.worker.postMessage({type:'speed',speedLimit:cap})
    j.applied=cap
  })
}

function pump() {
  clearTimeout(alarm)
  let next=Infinity
  for (const j of jobs.values()) {
    if(j.state!=='scheduled') continue
    if(j.startAt<=Date.now()){j.state='queued';notify(j)}
    else next=Math.min(next,j.startAt)
  }
  if(next!==Infinity) alarm=setTimeout(pump,Math.min(2147483640,Math.max(1,next-Date.now())))
  let slots = simultaneous - list().filter(active).length
  for (const j of jobs.values()) {
    if (slots<=0) break
    if (j.state !== 'queued' || list().filter(x=>x.host===j.host && active(x)).length>=perSite) continue
    slots--
    j.state = 'running'
    notify(j)
    if (!j.worker) {
      const w = j.worker = new Worker('transfer.js', {type:'module'})
      w.onmessage = ({data:m}) => {
        if (j.worker !== w || !active(j)) return
        switch (m.type) {
          case 'name': j.name = m.name; break
          case 'progress':
            j.progress = m
            j.history.push(m.speed)
            j.averages.push(m.average)
            if (j.averages.length > 90) j.averages.shift()
            if (j.history.length > 90) j.history.shift()
            notify(j)
            break
          case 'paused':
            j.state = 'paused'
            j.progress.speed = 0
            notify(j)
            pump()
            break
          case 'ready':
            stopWorker(j)
            j.name = m.name
            j.blob = URL.createObjectURL(m.file.slice(0, m.file.size, 'application/octet-stream'))
            save(j)
            pump()
            break
          case 'failed': fail(j, m.error); break
        }
      }
      w.onerror = () => { if (j.worker === w) fail(j, '下载进程异常结束') }
    }
    j.applied=j.speedLimit
    j.worker.postMessage({type:'start', url:j.url, path:j.path, limit:j.limit, suggested:j.suggested,
      speedLimit:j.applied,sha256:j.sha256,maxRetries:j.maxRetries,overrideName:j.overrideName})
  }
  distributeRates()
}

function stopWorker(j) {
  j.worker?.terminate()
  j.worker = null
}

async function discard(j) {
  stopWorker(j)
  clearTimeout(j.expiry)
  if (j.blob) URL.revokeObjectURL(j.blob)
  j.blob = null
  const path = j.path
  for (let i = 0; i < 6; i++) {
    try {
      await (await navigator.storage.getDirectory()).removeEntry(path)
      return
    } catch (err) {
      if (err.name === 'NotFoundError') return
      await wait(80 * 2 ** i)
    }
  }
}

async function fail(j, error) {
  j.state = 'stopping'
  await discard(j)
  if (!jobs.has(j.id)) return
  j.state = 'failed'
  j.error = error
  notify(j)
  pump()
}

function saveFailed(j) {
  j.state = 'failed'
  j.error = '保存失败，30 分钟内可重新保存'
  j.expiry = setTimeout(() => {
    if (j.state !== 'failed') return
    discard(j)
    j.error = '临时文件已清理，请重新下载'
    notify(j)
  }, 1800000)
  notify(j)
}

async function save(j) {
  clearTimeout(j.expiry)
  j.state = 'saving'
  j.downloadId = null
  j.progress.speed = 0
  j.error = ''
  notify(j)
  try {
    const result = await host({cmd:'export', name:j.name, url:j.blob,
      folder:j.folder,category:j.sortFiles?category(j.name):'',saveAs:j.saveAs})
    if (result?.id == null) throw new Error(result?.error || '浏览器未接受文件')
    j.downloadId = result.id
    // The completion event can precede the download ID for small files.
    while (j.state === 'saving' && j.downloadId === result.id) {
      const item = await host({cmd:'check', id:result.id}).catch(() => null)
      if (item?.state && item.state !== 'in_progress') {
        saved(result.id, item.state, item.error)
        break
      }
      await wait(4000)
    }
  } catch {
    if (j.state === 'saving') saveFailed(j)
  }
}

async function saved(id, state, error) {
  const j = list().find(t => t.downloadId === id && t.state === 'saving')
  if (!j) return
  if (state === 'interrupted') {
    if (error === 'USER_CANCELED') return remove(j)
    if (['FILE_FAILED','FILE_ACCESS_DENIED','FILE_NO_SPACE','FILE_TRANSIENT_ERROR','FILE_NAME_TOO_LONG'].includes(error)) return saveFailed(j)
    return fail(j, '浏览器保存中断，请检查下载列表与磁盘空间')
  }
  if (state !== 'complete') return
  j.state = 'complete'
  notify(j)
  await discard(j)
}

function remove(j) {
  jobs.delete(j.id)
  notify(j, true)
  discard(j)
  pump()
}

function control(m) {
  const j = jobs.get(m.id)
  if (m.tab!=null && j?.tab!==m.tab) return {error:'任务已结束'}
  if(m.action==='urls') return {urls:list().filter(x=>!m.ids||m.ids.includes(x.id)).map(x=>x.url)}
  if(m.action==='allPause'||m.action==='allResume'){
    for(const x of jobs.values()){
      if(m.action==='allPause'){
        if(x.state==='running'){x.state='pausing';x.worker.postMessage({type:'pause'})}
        else if(x.state==='queued') x.state='paused'
        else continue
      }else if(x.state==='paused') x.state='queued'
      else continue
      notify(x)
    }
    pump()
    return {}
  }
  if (m.action === 'clear') {
    for (const x of list()) if (x.state === 'complete') remove(x)
    return {}
  }
  if (!j) return {error:'任务已结束'}
  if(m.action==='speed' && Number.isInteger(m.value) && m.value>=0 && m.value<=1048576) {
    j.speedLimit=m.value
  }
  if(m.action==='first'&&j.state==='queued'){
    const rest=list().filter(t=>t!==j)
    jobs.clear()
    jobs.set(j.id,j)
    for(const t of rest) jobs.set(t.id,t)
  }
  if(m.action==='now'&&j.state==='scheduled') j.state='queued'
  if (m.action === 'native' && j.state === 'failed') return {native:j.url}
  if (m.action === 'remove' && !['saving','stopping'].includes(j.state)) {
    remove(j)
    return {}
  }
  if (m.action === 'pause') {
    if (j.state === 'running') {
      j.state = 'pausing'
      j.worker.postMessage({type:'pause'})
    } else if (j.state === 'queued') j.state = 'paused'
  }
  if (m.action === 'resume' && j.state === 'paused') j.state = 'queued'
  if (m.action === 'retry' && j.state === 'failed') {
    if (j.blob) { save(j); return {} }
    Object.assign(j, {state:'queued', path:'rf-' + crypto.randomUUID() + '.part',
      history:[], averages:[], progress:{}, error:'', downloadId:null})
  }
  notify(j)
  pump()
  return {}
}

rt.onMessage.addListener((m, sender, reply) => {
  if (m?.to !== 'engine' || sender.id !== rt.id || sender.tab) return
  try {
    switch (m.cmd) {
      case 'add': reply(add(m)); break
      case 'control': reply(control(m)); break
      case 'config':
        simultaneous=m.prefs.simultaneous
        globalLimit=m.prefs.globalLimit||0
        perSite=m.prefs.perSite
        pump()
        reply({})
        break
      case 'list': reply({items:list().map(view)}); break
      case 'saved': saved(m.downloadId, m.state, m.error); reply({}); break
      case 'idle':
        if (idle()) rt.sendMessage({to:'panel',reset:true}).catch(() => {})
        reply({idle:idle()})
        break
    }
  } catch (e) { reply({error:e.message}) }
})
}

async function installPanel(document, chrome) {
const $=(s,root=document)=>root.querySelector(s)
const rt=chrome.runtime
const popup=chrome.extension.getViews({type:'popup'}).includes(window)
if(popup) document.documentElement.classList.add('popup')
$('#expand').hidden=!popup
$('#grab').hidden=!popup && !chrome.inPage
const style=document.createElement('style')
style.textContent=BDM.css
document.head.append(style)
BDM.ripple(document)
const tasks=$('#tasks'), items=new Map(), rows=new Map()
let view, pickerAbort, entries=[], archive, pending=[], messageTimer, pickerVersion=0
function show(message=''){
  const box=$('#message')
  clearTimeout(messageTimer)
  box.hidden=!message
  box.textContent=message
  if(message) messageTimer=setTimeout(()=>box.hidden=true,4800)
}
async function call(cmd,options={}) {
  try {
    const result=await rt.sendMessage({...options,to:'host',cmd})
    if(result?.error) throw new Error(result.error)
    return result
  } catch(err) {show(err.message || '请重新打开扩展')}
}

function change(next) {
  hidePicker()
  show()
  view=next
  if(next==='home'){
    for(const [id,row] of rows)if(row.expanded)draw(items.get(id))
  }
  for(const id of ['home','add']) $('#'+id).hidden=id!==view
  $('#homeBtn').setAttribute('aria-pressed',String(view==='home'))
  $('#addBtn').setAttribute('aria-pressed',String(view==='add'))
}
$('#settings').onclick=()=>rt.openOptionsPage().catch(err=>show(err.message))
$('#addBtn').onclick=()=>{change('add');$('#urls').focus({preventScroll:true})}
$('#homeBtn').onclick=()=>change('home')
$('#close').onclick=()=>{
  if(popup)window.close()
  else chrome.tabs.getCurrent().then(t=>chrome.tabs.remove(t.id))
}
$('#expand').onclick=()=>chrome.tabs.create({url:rt.getURL('panel.html')})
$('#library').onclick=()=>call('downloads')
$('form').addEventListener('invalid',e=>{
  if(e.target.id==='urls')$('#options').open=false
  if(e.target.id==='rate')$('#options').open=true
},true)
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return
  if(!$('#picker').hidden){
    e.preventDefault()
    hidePicker()
    show()
  }
})

const control=(action,id,options)=>call('control',{action,id,...options})
function rowFor(id) {
  const row=document.importNode($('#task').content.firstElementChild,true)
  const find=sel=>$(sel,row)
  const details=find('.details')
  details.onclick=()=>{
    row.expanded=!row.expanded
    details.setAttribute('aria-expanded',String(row.expanded))
    if(!row.metrics){
      row.metrics=BDM.create()
      row.append(row.metrics)
    }
    row.metrics.hidden=!row.expanded
    if(row.expanded)draw(items.get(id))
  }
  const confirm=find('.confirm')
  const limit=find('.limitBox')
  find('.cmd').onclick=async()=>{
    const j=items.get(id)
    if(j.state==='complete')return call('folder',{id:j.downloadId})
    await control(({paused:'resume',failed:'retry',scheduled:'now'})[j.state]||'pause',id)
  }
  find('.cancel').onclick=()=>{
    if(['complete','failed'].includes(items.get(id).state))control('remove',id)
    else confirm.hidden=!confirm.hidden
  }
  $('button',confirm).onclick=()=>confirm.hidden=true
  $('.danger',confirm).onclick=()=>control('remove',id)
  find('.native').onclick=()=>control('native',id)
  find('.front').onclick=async()=>{
    await control('first',id)
    const current=items.get(id)
    const rest=Array.from(items).filter(([key])=>key!==id)
    if(!current)return
    items.clear()
    items.set(id,current)
    for(const [key,j] of rest)items.set(key,j)
    layout()
  }
  find('.copy').onclick=async()=>{
    try{
      const url=(await control('urls',id,{ids:[id]}))?.urls?.[0]
      if(!url)throw new Error()
      await navigator.clipboard.writeText(url)
      find('.copy').textContent='已复制'
      setTimeout(()=>find('.copy').textContent='复制链接',1200)
    }catch{show('复制失败，请检查剪贴板权限')}
  }
  find('.speedBtn').onclick=()=>{
    limit.hidden=!limit.hidden
    $('input',limit).value=items.get(id).speedLimit||0
  }
  $('button',limit).onclick=async()=>{
    const input=$('input',limit)
    if(input.reportValidity()&&await control('speed',id,{value:+input.value}))limit.hidden=true
  }
  rows.set(id,row)
  return row
}
function setText(el,text){
  if(el.firstChild?.nodeType===3) {
    if(el.firstChild.data!==text)el.firstChild.data=text
  } else el.prepend(text)
}
function draw(j) {
  const row=rows.get(j.id)||rowFor(j.id)
  const find=sel=>$(sel,row)
  const {state:s,progress:p}=j
  const done=s==='complete', failed=s==='failed', locked=s==='saving'||s==='stopping'
  const received=done?p.total:p.received||0
  const percent=done?'100':p.total?Math.min(100,100*received/p.total).toFixed(1):'0'
  const size=p.total!=null?BDM.size(received)+' / '+BDM.size(p.total):BDM.size(received)
  const status=done?(j.checked?'校验通过，已提交保存 ':'已提交保存 ')+BDM.size(p.total):
    s==='scheduled'?new Date(j.startAt).toLocaleString('zh-CN',{hour12:false}):
    s==='running'?(p.checking?'校验中':p.mode?BDM.size(p.speed||0)+'/s':'正在连接'):BDM.status[s]
  setText(find('.brief span'),status)
  setText(find('.transfer span'),done||p.total==null&&!received?j.site:size)
  setText(find('.transfer span:last-child'),p.total||done?percent+'%':'')
  find('.meter i').style.width=percent+'%'
  if(row.expanded&&view==='home') BDM.render(row.metrics,j)
  if(row.dataset.name!==j.name){
    row.dataset.name=j.name
    find('b').textContent=j.name
    find('b').title=j.name
  }
  if(row.dataset.state===s && row.rate===j.speedLimit && row.mode===p.mode && row.error===j.error && row.cached===j.cached)return
  row.dataset.state=s
  row.rate=j.speedLimit
  row.mode=p.mode
  row.error=j.error
  row.cached=j.cached
  setText(find('.cmd'),done?'打开文件夹':failed?(j.cached?'重新保存':'重试'):
    s==='paused'?'继续':s==='scheduled'?'立即开始':'暂停')
  find('.cmd').hidden=locked
  find('.cmd').disabled=s==='pausing'
  find('.cmd').title=p.mode==='single'?'单路任务继续时从头下载':''
  find('.front').hidden=s!=='queued'
  find('.native').hidden=!failed || j.checked
  find('.error').hidden=!failed
  if(failed)find('.error').textContent=j.error
  find('.cancel').hidden=locked
  setText(find('.cancel'),done||failed?'移除':'取消')
  find('.speedBtn').hidden=locked||failed||done
  setText(find('.speedBtn'),'限速')
  find('.speedBtn').toggleAttribute('data-limited',!!j.speedLimit)
  find('.speedBtn').title=j.speedLimit?j.speedLimit+' KB/s':'不限速'
  if(done||failed||locked){
    find('.confirm').hidden=true
    find('.limitBox').hidden=true
  }
}
function visible() {
  const query=$('#search').value.trim().toLowerCase(),type=$('#category').value,state=$('#state').value
  return Array.from(items.values()).filter(j=>(!query||(j.name+' '+j.site).toLowerCase().includes(query))&&
    (!type||type===j.category)&&(!state||(state==='waiting'?['scheduled','queued'].includes(j.state):state===j.state)))
}
function layout() {
  const sorted=visible()
  const ids=new Set(sorted.map(x=>x.id))
  for(const [id,row] of rows)if(!ids.has(id))row.remove()
  sorted.forEach((j,i)=>{
    const row=rows.get(j.id)
    if(tasks.children[i]!==row)tasks.insertBefore(row,tasks.children[i]||null)
  })
  $('#none').hidden=sorted.length>0
  $('#none').textContent=items.size?'没有符合条件的任务':'暂无任务'
  $('#filters').hidden=!items.size
  $('#bulk').hidden=items.size<2
  $('#clear').disabled=!Array.from(items.values()).some(j=>j.state==='complete')
  $('#pauseAll').disabled=![...items.values()].some(j=>j.state==='running'||j.state==='queued')
  $('#resumeAll').disabled=![...items.values()].some(j=>j.state==='paused')
}
for(const name of ['search','category','state'])$('#'+name).oninput=layout
function update(m){
  if(m.reset){
    for(const [id,j] of items)if(j.state==='complete')update({id})
    return
  }
  const {id,item}=m
  const old=items.get(id)
  if(!item){items.delete(id);rows.get(id)?.remove();rows.delete(id)}
  else {items.set(id,item);draw(item)}
  if(old?.state!==item?.state||old?.category!==item?.category||old?.name!==item?.name)layout()
}
$('#clear').onclick=()=>control('clear')
$('#pauseAll').onclick=()=>control('allPause')
$('#resumeAll').onclick=()=>control('allResume')
$('#saveList').onclick=async()=>{
  const response=await control('urls',null,{ids:visible().map(j=>j.id)})
  if(response?.urls?.length)downloadBlob(new Blob([response.urls.join('\r\n')],{type:'text/plain'}),'BDM.txt')
}
function downloadBlob(blob,name) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=cleanName(name)
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}

function hidePicker(){
  pickerVersion++
  pickerAbort?.abort()
  pickerAbort=null
  $('#picker').hidden=true
  $('#add').hidden=view!=='add'
  entries=[]
  archive=null
  $('#choices').replaceChildren()
  $('#zip').disabled=false
  $('#grab').disabled=false
}
function refreshSelection(){
  const visible=entries.filter(x=>!x.node.hidden)
  const selected=entries.filter(x=>x.check.checked).length
  $('#selectAll').disabled=!visible.length
  $('#selectAll').textContent=visible.length&&visible.every(x=>x.check.checked)?'取消全选':'全选'
  $('#pick').disabled=!selected
  $('#count').textContent=archive?visible.length+' 个文件':'已选 '+selected+' 项'
  $('.no-results').hidden=!!visible.length
}
function filterPicker(){
  const query=$('#find').value.trim().toLowerCase()
  const kind=$('#kind').value
  for(const {node,data} of entries){
    node.hidden=!!((kind&&kind!==data.kind)||!node.title.toLowerCase().includes(query))
  }
  $('#choices').scrollTop=0
  refreshSelection()
}
$('#kind').oninput=filterPicker
$('#find').oninput=filterPicker
$('#dismiss').onclick=()=>{hidePicker();show()}
$('#selectAll').onclick=()=>{
  const subset=entries.filter(x=>!x.node.hidden)
  const value=!subset.every(x=>x.check.checked)
  for(const e of subset)e.check.checked=value
  refreshSelection()
}
$('#pick').onclick=()=>{
  const links=entries.filter(x=>x.check.checked).map(x=>x.data.url)
  if(!links.length)return show('请先选择链接')
  if(links.length>100)return show('每批最多 100 个链接')
  $('#urls').value=[$('#urls').value.trim(),...links].filter(Boolean).join('\n')
  hidePicker()
  show()
}
function picker(data,zip=false) {
  $('#add').hidden=true
  $('#picker').hidden=false
  $('#find').value=''
  $('#find').placeholder=zip?'搜索压缩包':'搜索文件名或链接'
  $('#kind').value=''
  for(const id of ['kind','pick','selectAll'])$('#'+id).hidden=zip
  const fragment=document.createDocumentFragment()
  entries=data.map(data=>{
    const node=document.createElement(zip?'button':'label')
    const check=document.createElement('input')
    check.type='checkbox'
    const label=document.createElement('span')
    const kind=document.createElement('em')
    if(zip){
      node.type='button'
      node.title=label.textContent=data.path
      kind.textContent=BDM.size(data.size)
      node.append(label,kind)
      node.onclick=async()=>{
        const signal=pickerAbort.signal
        try{
          show('正在提取，请保持面板打开')
          node.disabled=true
          const blob=await extractEntry(archive,data,signal)
          if(!signal.aborted){downloadBlob(blob,data.name);show('已提交保存 '+data.name)}
        }catch(err){if(!signal.aborted)show(err.message)}
        finally{node.disabled=false}
      }
    }else{
      check.onchange=refreshSelection
      node.title=data.label+' '+data.url
      label.textContent=data.label
      const path=document.createElement('small')
      const u=new URL(data.url)
      path.textContent=u.host+u.pathname
      label.append(path)
      kind.textContent=data.kind
      node.append(check,label,kind)
    }
    fragment.append(node)
    return {data,check,node}
  })
  const empty=document.createElement('p')
  empty.className='no-results'
  empty.textContent='没有符合条件的文件'
  fragment.append(empty)
  $('#choices').replaceChildren(fragment)
  $('#choices').scrollTop=0
  refreshSelection()
  $('#find').focus({preventScroll:true})
}
$('#grab').onclick=async()=>{
  hidePicker()
  show()
  const token=pickerVersion
  $('#grab').disabled=true
  const results=await call('page')
  if(token!==pickerVersion)return
  $('#grab').disabled=false
  if(!results)return
  if(!results.length)return show('当前页面没有可用直链')
  picker(results)
}
$('#zip').onclick=async()=>{
  hidePicker()
  const token=pickerVersion
  try {
    const urls=parseLinks($('#urls').value)
    if(urls.length!==1)throw new Error('请输入一个 ZIP 直链')
    pickerAbort=new AbortController()
    $('#zip').disabled=true
    show('正在读取 ZIP 目录')
    const result=await inspectZip(urls[0],pickerAbort.signal)
    if(token!==pickerVersion)return
    archive=result
    picker(archive.entries,true)
    show(archive.entries.length?'点击文件即可单独保存':'压缩包为空')
  }catch(e){if(token===pickerVersion&&e.name!=='AbortError')show(e.message)}
  finally{if(token===pickerVersion)$('#zip').disabled=false}
}
$('#import').onclick=()=>$('#textfile').click()
$('#textfile').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  e.target.value=''
  if(file.size>4*1024*1024)return show('文本文件过大')
  $('#urls').value=await file.text()
}
$('#when').onchange=()=>$('#date').required=!($('#date').hidden=$('#when').value!=='timer')
$('form').onsubmit=async e=>{
  e.preventDefault()
  const submit=$('form button[type=submit]')
  try{
    show()
    const urls=parseLinks($('#urls').value)
    const sha256=$('#hash').value.trim()
    const name=$('#filename').value.trim()
    const rate=$('#rate').value
    if((sha256||name)&&urls.length>1)throw new Error('自定义文件名和校验值仅适用于单个任务')
    if(sha256&&!/^[a-f0-9]{64}$/i.test(sha256))throw new Error('请输入 64 位 SHA256 校验值')
    const timer=$('#when').value==='timer'
    const startAt=timer?Date.parse($('#date').value):0
    if(timer&&!(startAt>Date.now()))throw new Error('请选择未来的开始时间')
    const options={sha256,startAt,overrideName:name?cleanName(name):'',folder:$('#subdir').value.trim(),
      speedLimit:rate===''?null:+rate,paused:$('#when').value==='hold'}
    submit.disabled=true
    const result=urls.length===1?await call('add',{url:urls[0],...options}):await call('batch',{urls,...options})
    if(result?.ok){
      $('form').reset()
      $('#date').hidden=true
      $('#date').required=false
      $('#options').open=false
      for(const id of ['state','category','search'])$('#'+id).value=''
      $('#formFields').scrollTop=0
      $('#taskList').scrollTop=0
      change('home')
      layout()
    }
  }catch(err){show(err.message)}
  finally{submit.disabled=false}
}

rt.onMessage.addListener(m=>{
  if(m?.to!=='panel')return
  if(pending)pending.push(m)
  else update(m)
})
const initial=await call('list')
for(const item of initial?.items||[])update({id:item.id,item})
for(const m of pending)update(m)
pending=null
change(items.size?'home':'add')
layout()
}

// 每个任务独立持有文件分块，不写入来源网站的存储空间。
function createFile() {
  let parts = [], size = 0, blob
  const writer = {
    truncate() { parts = []; size = 0; blob = null },
    write(data, {at}) {
      if (!data.length) return 0
      parts.push({at, data:new Blob([data])})
      size = Math.max(size, at + data.length)
      return data.length
    },
    getSize() { return size },
    flush() {
      if (blob) return
      parts.sort((a,b) => a.at - b.at)
      let end = 0
      const ordered = []
      for (const part of parts) {
        if (part.at > end) throw Error('文件分段不完整')
        const data = part.at < end ? part.data.slice(end - part.at) : part.data
        ordered.push(data)
        end += data.size
      }
      if (end !== size) throw Error('文件长度不符')
      blob = new Blob(ordered, {type:'application/octet-stream'})
      parts = []
    },
    async read(target, {at}) {
      const bytes = await blob.slice(at, at + target.length).arrayBuffer()
      target.set(new Uint8Array(bytes))
      return bytes.byteLength
    },
    close() {}
  }
  return {createSyncAccessHandle:() => writer, getFile:() => blob}
}

// 复用扩展的任务调度。网络请求始终留在脚本管理器的隔离环境内。
class Transfer {
  constructor() {
    const channel = this.channel = {}
    const storage = {
      getDirectory:() => ({getFileHandle:createFile}),
      estimate:() => ({quota:Infinity, usage:0})
    }
    installTransfer(channel, data => queueMicrotask(() => {
      if (this.channel) this.onmessage?.({data})
    }), {storage})
  }
  postMessage(data) { this.channel?.onmessage({data}) }
  terminate() {
    this.postMessage({type:'pause'})
    this.channel = null
  }
}

// 仅在交给浏览器的瞬间创建临时地址。
class FileURL extends URL {
  static createObjectURL(blob) { return blob }
  static revokeObjectURL() {}
}

function handoff(file, name) {
  const link = document.createElement('a')
  if (typeof file === 'string') {
    link.href = file
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  } else {
    link.href = URL.createObjectURL(file)
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
  link.download = cleanName(name)
  link.click()
}

let prefs = {...defaults}, sequence = 0
let overlay, panelReady, lastPill, focusPanel, previousFocus
const listeners = new Map()
function syncCapture() {
  const visible = prefs.floating && !overlay?.isConnected
  const receive = listeners.get('capture')
  receive({kind:'config',prefs:{...prefs, floating:visible}})
  if (visible && lastPill) receive(lastPill)
}
function endpoint(name) {
  return {runtime:{
    id:'bdm',
    getManifest:() => ({version}),
    onMessage:{addListener:fn => listeners.set(name,fn)},
    sendMessage:message => send(message)
  }}
}

function engine(data) {
  return new Promise((resolve, reject) => {
    try { listeners.get('engine')({...data,to:'engine'}, {id:'bdm'}, resolve) }
    catch (error) { reject(error) }
  })
}

function submit(input, options) {
  const url = httpUrl(input)
  if (!url || url.length > 32768) return {error:'请输入有效的文件直链'}
  const {suggested, overrideName, sha256, startAt, paused, speedLimit} = options
  return engine({cmd:'add', url, tab:1, ...prefs, suggested, overrideName, sha256, startAt, paused,
    speedLimit:speedLimit ?? prefs.speedLimit})
}

async function send(m) {
  if (m.to === 'panel') return listeners.get('panel')?.(m)
  switch (m.cmd) {
    case 'prefs': return prefs
    case 'prefsSet':
    case 'reset': {
      prefs = m.cmd === 'reset' ? {...defaults} : {...prefs,...readSettings(m)}
      syncCapture()
      await engine({cmd:'config',prefs})
      return prefs
    }
    case 'list': return engine(m)
    case 'page': return collectPageLinks()
    case 'show': return openPanel()
    case 'capture': return prefs.auto ? submit(m.url,m) : {}
    case 'add': return submit(m.url,m)
    case 'batch': {
      if (m.urls.length > 100) return {error:'每批最多 100 个链接'}
      for (const url of m.urls) {
        const item = await submit(url,m)
        if (item.error) return item
      }
      return {ok:true}
    }
    case 'inline':
    case 'control': {
      const result = await engine({...m,cmd:'control'})
      if (result.native) {
        handoff(result.native, filename(result.native,''))
        return engine({cmd:'control',id:m.id,action:'remove'})
      }
      return result
    }
    case 'notify': {
      const pill = {kind:'pill', ...m.pill}
      lastPill = ['complete','failed','removed'].includes(pill.state) ? null : pill
      if (!overlay?.isConnected) listeners.get('capture')(pill)
      return
    }
    case 'export':
      handoff(m.url,m.name)
      return {id:++sequence}
    case 'check': return {state:'complete'}
    case 'idle':
      if ((await engine({cmd:'idle'})).idle) await engine({cmd:'control',action:'clear'})
      return
  }
}

function openPanel() {
  if (!overlay) {
    overlay = document.createElement('div')
    overlay.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important'
    const root = overlay.attachShadow({mode:'closed'})
    const css = document.createElement('style')
    css.textContent = panelCSS
    const panel = document.createElement('div')
    panel.className = 'panel'
    panel.setAttribute('role','dialog')
    panel.setAttribute('aria-modal','true')
    panel.setAttribute('aria-label','BDM')
    panel.innerHTML = panelHTML
    root.append(css,panel)
    const manager = root.querySelector('#manager')
    const settings = root.querySelector('#prefs')
    focusPanel = () => {
      const target = !settings.hidden ? settings.querySelector('[aria-pressed=true]') :
        !root.querySelector('#picker').hidden ? root.querySelector('#find') :
        manager.querySelector('nav [aria-pressed=true]')
      target?.focus({preventScroll:true})
    }
    settings.hidden = true
    settings.querySelector('[data-group=files]').hidden = true
    function exitSettings() {
      settings.hidden = true
      manager.hidden = false
      root.querySelector('#settings').focus({preventScroll:true})
    }
    const close = () => {
      overlay.remove()
      if (previousFocus?.isConnected) previousFocus.focus?.({preventScroll:true})
      previousFocus = null
      syncCapture()
    }
    panel.addEventListener('click',e => { if (e.target === panel) close() })
    for (const type of ['keyup','keydown','keypress','paste','copy','input','click','submit']) {
      root.addEventListener(type,e => {
        e.stopPropagation()
        if (type === 'keydown' && e.key === 'Tab') {
          const controls = Array.from(root.querySelectorAll('button,input,select,textarea,summary'))
            .filter(el => el.tabIndex >= 0 && !el.disabled && el.checkVisibility({visibilityProperty:true}))
          if (controls.length && root.activeElement === (e.shiftKey ? controls[0] : controls.at(-1))) {
            e.preventDefault()
            controls.at(e.shiftKey ? -1 : 0).focus()
          }
        }
        if (type === 'keydown' && !e.isComposing && e.key === 'Escape') {
          if (!settings.hidden) { e.preventDefault(); exitSettings() }
          else if (root.querySelector('#picker').hidden) close()
        }
      })
    }
    const doc = {
      head:root, documentElement:panel,
      addEventListener:(...args) => root.addEventListener(...args),
      querySelector:s => root.querySelector(s), querySelectorAll:s => root.querySelectorAll(s),
      getElementById:id => root.getElementById(id),
      createElement:tag => document.createElement(tag),
      importNode:node => document.importNode(node,true),
      createDocumentFragment:() => document.createDocumentFragment()
    }
    const api = endpoint('panel')
    api.inPage = true
    api.extension = {getViews:() => []}
    api.tabs = {getCurrent:async() => ({}),remove:close}
    let settingsReady
    api.runtime.openOptionsPage = async () => {
      settingsReady ??= mountSettings(settings,{version,close:exitSettings,send})
      manager.hidden = true
      settings.hidden = false
      settings.scrollTop = 0
      settings.querySelector('[aria-pressed=true]').focus({preventScroll:true})
      return settingsReady
    }
    root.querySelector('#reset').title = '恢复当前页面的默认设置'
    panelReady = installPanel(doc,api)
  }
  if (!overlay.isConnected) {
    previousFocus = document.activeElement
    document.documentElement.append(overlay)
  }
  syncCapture()
  return panelReady.then(() => { if (overlay.isConnected) focusPanel() })
}

installEngine(endpoint('engine'), Transfer, {storage:{getDirectory:() => ({removeEntry() {}})}},
  {randomUUID:() => String(++sequence)}, FileURL)
installCapture(endpoint('capture'))
GM_registerMenuCommand('BDM 下载管理', openPanel)
})()
