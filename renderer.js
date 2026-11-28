const { ipcRenderer, clipboard } = require('electron');
const _ = require('lodash');
const fs = require('fs');
const path = require('path');
const filesize = require('filesize');
const crypto = require('crypto');

// Keep the stream key stable across launches so phones/apps keep working.
function loadStreamKey() {
  try {
    const saved = localStorage.getItem('streamKey');
    if (saved) return saved;
    const key = crypto.randomBytes(4).toString('hex');
    localStorage.setItem('streamKey', key);
    return key;
  } catch (e) {
    return crypto.randomBytes(4).toString('hex');
  }
}

const streamKey = loadStreamKey();
const panel = document.getElementById('panel');
const container = document.getElementById('streams');
const statusEl = document.getElementById('status');
const statusDot = document.getElementById('status-dot');
let streamsTemplate = null;
let lastHtml = '';
let copied = { text: null, until: 0 };

function fitWindow() {
  // Natural height = header + full list; the panel itself is capped at 100vh.
  const bar = panel.querySelector('.bar');
  ipcRenderer.send('resize', Math.ceil(bar.offsetHeight + container.scrollHeight));
}

function markCopied() {
  if (Date.now() > copied.until) return;
  container.querySelectorAll('.copy').forEach(btn => {
    btn.classList.toggle('copied', btn.dataset.copy === copied.text);
  });
}

function render(data) {
  const html = streamsTemplate(data);
  if (html === lastHtml) return;
  lastHtml = html;
  const scroll = container.scrollTop;
  container.innerHTML = html;
  container.scrollTop = scroll;
  markCopied();
  fitWindow();
}

function setStatus(count) {
  statusEl.textContent = count ? `${count} live` : 'Idle';
  statusDot.classList.toggle('live', count > 0);
}

async function refresh(port, hls) {
  if (!streamsTemplate) return;
  const lanIp = await ipcRenderer.invoke('lan-ip');
  let res = {};
  try {
    res = await (await fetch(`http://localhost:${port}/api/streams`)).json();
  } catch (err) {
    ipcRenderer.send('error', String(err));
  }
  setStatus(res.live ? Object.keys(res.live).length : 0);
  render(
    Object.assign({}, res, {
      rtmpServer: `rtmp://${lanIp}/live`,
      streamKey,
      httpBase: `http://localhost:${port}`,
      hls,
      tools: { filesize }
    })
  );
}

container.addEventListener('click', e => {
  const btn = e.target.closest('.copy');
  if (!btn) return;
  e.preventDefault();
  clipboard.writeText(btn.dataset.copy);
  copied = { text: btn.dataset.copy, until: Date.now() + 1200 };
  markCopied();
  setTimeout(() => {
    btn.classList.remove('copied');
  }, 1200);
});

document.querySelector('.quit').addEventListener('click', () => {
  ipcRenderer.send('quit');
});

ipcRenderer.on('port-ready', (e, { port, hls }) => {
  refresh(port, hls);
  setInterval(() => refresh(port, hls), 2000);
});

ipcRenderer.invoke('app-path').then(appPath => {
  streamsTemplate = _.template(
    fs.readFileSync(path.join(appPath, 'assets/streams.ejs'), 'utf8'),
    { imports: { _ } }
  );
  ipcRenderer.send('app-ready');
});
