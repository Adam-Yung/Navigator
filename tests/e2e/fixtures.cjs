'use strict';
// Self-contained fixture pages (no external network). Every page records activations on window.__events as {id, type}
// for click and focus, so tests assert by effect and never look inside the extension's closed shadow roots.
const RECORDER = `<script>
window.__events = [];
(function () {
  function idOf(el) {
    if (!el || !el.getAttribute) return '?';
    return el.getAttribute('data-qp') || el.getAttribute('href') || el.id || el.getAttribute('aria-label') || el.tagName;
  }
  function rec(type) {
    return function (e) {
      var t = e.target;
      if (t === window || t === document) return;
      if (type === 'click') { var a = t.closest && t.closest('a'); if (a) e.preventDefault(); }
      window.__events.push({ id: idOf(t), type: type, ext: !!(t.closest && t.closest('#navigator-welcome')) });
    };
  }
  window.addEventListener('click', rec('click'), true);
  window.addEventListener('focus', rec('focus'), true);
  window.__keys = [];
  window.addEventListener('keydown', function (e) { window.__keys.push(e.key); }, true);
})();
</script>`;

const CSS = `<style>
 body{margin:0;font:14px system-ui}
 header{position:fixed;top:0;left:0;right:0;height:48px;background:#eee;display:flex;gap:8px;align-items:center;padding:0 12px;z-index:2}
 .list{position:absolute;top:60px;left:0;width:360px}
 .row{position:relative;display:block;box-sizing:border-box;width:360px;height:72px;padding:20px 60px 0 12px;color:#000;text-decoration:none;border-bottom:1px solid #ddd}
 .more{position:absolute;right:10px;top:18px;width:36px;height:36px;border-radius:50%;background:#ddd;text-align:center;line-height:36px}
 .banner{position:absolute;top:50px;left:400px}
 .tool{position:absolute;top:60px;left:400px}
</style>`;

const NAMES = ['Alice', 'Bob', 'Carol', 'Dave', 'Erin', 'Frank', 'Grace', 'Heidi', 'Ivan', 'Judy', 'Mallory', 'Niaj'];

// Messenger shape. Helpers on window: rerender(), bump(i) (row i to top), addBanner(), addTopRow().
const chatlist = `<!doctype html><html><head><meta charset="utf-8"><title>chatlist</title>${CSS}</head><body>
<header>
 <a href="#home" aria-label="Home">M</a>
 <input role="combobox" type="search" aria-label="Search Messenger" placeholder="Search">
 <button aria-label="New message">New</button><button aria-label="Settings">Set</button><button aria-label="Notifications">Bell</button>
</header>
<div class="tool"><button aria-label="Voice call">Call</button><button aria-label="Video call">Video</button></div>
<div id="host"></div>
${RECORDER}
<script>
 var names = ${JSON.stringify(NAMES)};
 var order = names.map(function (n, i) { return i; });
 function rowHtml(i) {
   return '<a role="link" class="row" href="/t/' + i + '" tabindex="0">Chat ' + names[i] +
     '<div role="button" tabindex="0" aria-label="More options for ' + names[i] + '" class="more">...</div></a>';
 }
 function build() {
   var host = document.getElementById('host');
   var tmp = document.createElement('div');
   tmp.innerHTML = '<div class="list" role="navigation" aria-label="Chats">' + order.map(rowHtml).join('') + '</div>';
   host.replaceChildren(tmp.firstChild);
 }
 build();
 window.rerender = build;
 window.bump = function (i) { order = [i].concat(order.filter(function (x) { return x !== i; })); build(); };
 window.addBanner = function () {
   var b = document.createElement('button'); b.className = 'banner'; b.id = 'banner'; b.setAttribute('data-qp', 'banner');
   b.textContent = 'Update available'; document.body.appendChild(b);
 };
 window.addTopRow = function () {
   var l = document.querySelector('.list');
   var d = document.createElement('div'); d.innerHTML = rowHtml(99).replace('Chat undefined', 'Chat New');
   l.insertBefore(d.firstChild, l.firstChild);
 };
</script></body></html>`;

// No doctype (quirks mode) and a tall document with a footer input at y=1200.
const quirks = `<html><head><meta charset="utf-8"><title>quirks</title>
<style>body{margin:0;font:14px system-ui} a{display:block;height:40px} </style></head><body>
<input data-qp="top-input" aria-label="Top search" style="position:absolute;top:10px;left:10px">
<a href="/q/1" style="position:absolute;top:80px;left:10px">Link one</a>
<a href="/q/2" style="position:absolute;top:140px;left:10px">Link two</a>
<button data-qp="top-btn" style="position:absolute;top:200px;left:10px">Visible button</button>
<div style="height:1300px"></div>
<input data-qp="footer-input" aria-label="Footer input" style="position:absolute;top:1200px;left:10px">
<a href="/q/footer" style="position:absolute;top:1260px;left:10px">Footer link</a>
${RECORDER}</body></html>`;

const textfield = `<!doctype html><html><head><meta charset="utf-8"><title>text</title>${CSS}</head><body>
<input id="field" data-qp="field" aria-label="Field" style="position:absolute;top:10px;left:10px">
<a href="/x/1" style="position:absolute;top:60px;left:10px">One</a>
<a href="/x/2" style="position:absolute;top:100px;left:10px">Two</a>
<a href="/x/3" style="position:absolute;top:140px;left:10px">Three</a>
<a href="/x/4" style="position:absolute;top:180px;left:10px">Four</a>
${RECORDER}</body></html>`;

const welcome = `<!doctype html><html><head><meta charset="utf-8"><title>welcome</title></head><body>
<h1>Welcome fixture</h1><a href="/w/1">A</a> <a href="/w/2">B</a> <button>C</button>
${RECORDER}</body></html>`;

// MDN/GitHub shape: 12 header buttons and a main with an article and links.
let hdr = '';
for (let i = 1; i <= 12; i++) hdr += `<button data-qp="hdr-${i}" style="margin-right:6px">Menu ${i}</button>`;
let links = '';
for (let i = 1; i <= 8; i++)
  links += `<p><a href="/doc/${i}">Documentation article ${i}</a> explains topic ${i} in some depth.</p>`;
const headerheavy = `<!doctype html><html><head><meta charset="utf-8"><title>headerheavy</title><style>body{margin:0;font:14px system-ui}</style></head><body>
<header><nav aria-label="Primary" style="padding:10px;border-bottom:1px solid #ccc">${hdr}</nav></header>
<main style="padding:20px;width:700px"><article><h1>Array.prototype.map</h1>${links}</article></main>
${RECORDER}</body></html>`;

module.exports = {
  '/chatlist.html': chatlist,
  '/quirks.html': quirks,
  '/text.html': textfield,
  '/welcome.html': welcome,
  '/headerheavy.html': headerheavy,
};
