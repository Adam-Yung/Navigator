'use strict';
// Self-contained fixture pages (no external network). Every page records activations on window.__events as {id, type}
// for click and focus, so tests assert by effect and never look inside the extension's closed shadow roots.
const RECORDER = `<script>
window.__events = [];
(function () {
  function idOf(el) {
    if (!el || !el.getAttribute) return '?';
    var named = el.closest('[data-qp]');
    if (named) return named.getAttribute('data-qp');
    return el.getAttribute('href') || el.id || el.getAttribute('aria-label') || el.tagName;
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

// Lens fixture: a small app page with the things the Lens must cope with. Readable link text, icon buttons named
// only by aria-label, an icon named only by its class, a clickable div with no role, a restyled checkbox behind
// its label, look-alike "Reply" links, a link hidden under the sticky header, and a footer far below the fold.
const LENS_CSS = `<style>
 *{box-sizing:border-box} body{margin:0;font:14px/1.45 system-ui,sans-serif;color:#1c1b22;background:#f6f5fa}
 a{color:#4b3fd6;text-decoration:none}
 header{position:sticky;top:0;height:56px;background:#fff;border-bottom:1px solid #e3e1ee;display:flex;align-items:center;gap:22px;padding:0 24px;z-index:5}
 .brand{font-weight:700;font-size:17px;color:#1c1b22;margin-right:8px}
 header nav{display:flex;gap:20px;flex:1} header nav a{color:#44415a;font-weight:500}
 .search{width:220px;height:32px;border:1px solid #d6d3e6;border-radius:8px;padding:0 10px;font:inherit}
 .ico{width:32px;height:32px;border:0;border-radius:8px;background:#efedf8;cursor:pointer;font-size:15px}
 .wrap{display:flex;gap:24px;padding:24px;max-width:1180px;margin:0 auto}
 aside{width:210px;flex:none} aside a{display:block;padding:7px 10px;border-radius:7px;color:#44415a}
 aside h4{margin:18px 10px 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#8a87a0}
 main{flex:1;min-width:0} h1{font-size:22px;margin:0 0 4px}
 .toolbar{display:flex;gap:10px;align-items:center;margin:14px 0 16px}
 .btn{height:32px;padding:0 14px;border-radius:8px;border:1px solid #d6d3e6;background:#fff;font:inherit;cursor:pointer}
 .btn.primary{background:#4b3fd6;border-color:#4b3fd6;color:#fff}
 .chip{padding:5px 12px;border-radius:99px;background:#e9e6f7;color:#3b3690;cursor:pointer;font-size:13px}
 .issue{display:flex;gap:12px;align-items:flex-start;background:#fff;border:1px solid #e3e1ee;border-radius:10px;padding:12px 14px;margin-bottom:8px}
 .issue .title{font-weight:600;font-size:15px;color:#1c1b22} .meta{color:#8a87a0;font-size:12.5px;display:flex;gap:12px;margin-top:3px}
 .check{position:absolute;opacity:0;width:1px;height:1px} .box{display:inline-block;width:18px;height:18px;border:1.5px solid #b9b5d3;border-radius:5px;margin-top:2px;cursor:pointer}
 .check:checked + .box{background:#4b3fd6;border-color:#4b3fd6}
 .under{position:absolute;top:20px;left:300px}
 footer{margin-top:900px;padding:40px 24px;background:#fff;border-top:1px solid #e3e1ee;display:flex;gap:28px}
</style>`;
const ISSUES = [
  ['Sidebar collapses on narrow screens', 'bug', 'Dana'],
  ['Export board as CSV', 'feature', 'Ravi'],
  ['Keyboard shortcuts for triage', 'feature', 'Mina'],
  ['Notifications arrive twice', 'bug', 'Theo'],
  ['Dark theme contrast on badges', 'design', 'Ines'],
  ['Search ignores archived projects', 'bug', 'Omar'],
];
const lens = `<!doctype html><html><head><meta charset="utf-8"><title>Harbor · Issues</title>${LENS_CSS}</head><body>
<header>
 <a class="brand" href="/home">Harbor</a>
 <nav><a href="/projects">Projects</a><a href="/issues">Issues</a><a href="/pull-requests">Pull requests</a><a href="/insights">Insights</a><a href="/settings">Settings</a></nav>
 <input class="search" type="search" placeholder="Search issues" aria-label="Search issues">
 <button class="ico" aria-label="Notifications">&#128276;</button>
 <button class="ico"><i class="icon-inbox"></i>&#9993;</button>
 <a href="/profile"><img alt="Your profile" width="32" height="32" style="border-radius:50%;background:#c9c4ee;display:block" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="></a>
</header>
<a class="under" href="/covered">Covered by header</a>
<div class="wrap">
 <aside>
  <h4>Views</h4><a href="/issues/open">Open</a><a href="/issues/assigned">Assigned to me</a><a href="/issues/mentions">Mentions</a><a href="/issues/closed">Closed</a>
  <h4>Labels</h4><a href="/labels/bug">Bug</a><a href="/labels/feature">Feature</a><a href="/labels/design">Design</a>
 </aside>
 <main>
  <h1>Issues</h1>
  <div class="toolbar">
   <button class="btn primary" id="new-issue">New issue</button>
   <button class="btn" id="filter">Filter</button>
   <button class="btn" id="sort">Sort</button>
   <div class="chip" id="saved-views" onclick="void 0">Saved views</div>
   <div class="chip" id="plain-pointer">Milestones</div>
  </div>
  ${ISSUES.map(
    ([title, label, who], i) => `<div class="issue">
   <label><input class="check" type="checkbox" id="done-${i}" aria-label="Mark ${title} done"><span class="box"></span></label>
   <div><a class="title" href="/issue/${i}">${title}</a>
   <div class="meta"><span>#${140 + i} · ${label}</span><a href="/user/${who.toLowerCase()}">${who}</a><a href="/issue/${i}/reply" data-qp="reply-${i}">Reply</a></div></div>
  </div>`,
  ).join('')}
 </main>
</div>
<footer><a href="/pricing">Pricing</a><a href="/changelog">Changelog</a><a href="/privacy">Privacy policy</a><a href="/status">System status</a></footer>
${RECORDER}
<script>
 document.getElementById('plain-pointer').addEventListener('click', function () {});
 // Bubble-phase listener: it only sees keys the extension did not swallow.
 window.__leaks = [];
 document.body.addEventListener('keydown', function (e) { if (e.key.length === 1) window.__leaks.push(e.key); });
 document.addEventListener('change', function (e) { window.__events.push({ id: e.target.id, type: 'change' }); }, true);
</script></body></html>`;

// Gmail's shape: one-line subject links in role="row" lines, side icons with role="tab", an app panel in a frame from
// another site that takes the keyboard, and a mail view that keeps the toolbars. "Close" hides the panel with the
// keyboard still in it, as Gmail does.
const mail = `<!doctype html><html><head><meta charset="utf-8"><title>mail</title><style>
 body{margin:0;font:14px system-ui}
 #q{position:absolute;top:10px;left:260px;width:400px;height:30px}
 #list{position:absolute;top:80px;left:250px;border-collapse:collapse}
 #list tr{height:36px} #list .subject{width:220px;height:20px;overflow:hidden;white-space:nowrap}
 #side{position:absolute;top:60px;right:0;width:56px} #side div{height:56px}
 #panel{position:absolute;top:60px;right:60px;width:320px;height:500px;border:0}
 #mail{position:absolute;top:80px;left:250px}
</style></head><body>
<input id="q" type="search" aria-label="Search mail">
<table id="list" role="grid"><tbody>${NAMES.map((n, i) => `<tr role="row" tabindex="-1"><td><div class="subject" role="link" data-qp="mail${i}"><span>Subject ${i} from ${n}</span></div></td></tr>`).join('')}</tbody></table>
<div id="mail" hidden><button id="reply">Reply</button></div>
<div id="side" role="tablist">${['Calendar', 'Keep', 'Tasks', 'Contacts', 'Add-ons', 'Maps', 'Notes'].map((n) => `<div role="tab" aria-label="${n}" data-qp="${n}"></div>`).join('')}</div>
<button id="close" style="position:absolute;top:20px;right:70px">Close</button>
<iframe id="panel"></iframe>
${RECORDER}
<script>
 document.getElementById('panel').src = 'http://localhost:' + location.port + '/panel.html';
 window.hidePanel = function () { document.getElementById('panel').style.display = 'none'; };
 window.showMail = function (on) {
   document.getElementById('list').hidden = on;
   document.getElementById('list').style.display = on ? 'none' : '';
   document.getElementById('mail').hidden = !on;
 };
</script></body></html>`;

const panel = `<!doctype html><html><head><meta charset="utf-8"><title>panel</title></head><body>
<button id="blank">Panel</button><input id="field" aria-label="Search contacts"></body></html>`;

module.exports = {
  '/mail.html': mail,
  '/panel.html': panel,
  '/lens.html': lens,
  '/chatlist.html': chatlist,
  '/quirks.html': quirks,
  '/text.html': textfield,
  '/welcome.html': welcome,
  '/headerheavy.html': headerheavy,
};
