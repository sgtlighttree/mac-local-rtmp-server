const { ipcRenderer, clipboard } = require('electron');
const template = require('lodash/template');
const fs = require('fs');
const path = require('path');
const filesize = require('filesize');
const crypto = require('crypto');

const randomStreamKey = crypto.randomBytes(6).toString('base64url');
let streamsTemplate = null;
const streamsContainer = document.getElementById('streams');

function fetchStreamInfo(port = 8000) {
  if (!streamsTemplate) return;
  fetch(`http://localhost:${port}/api/streams`)
    .then(res => res.json())
    .then(res => {
      streamsContainer.innerHTML = streamsTemplate(
        Object.assign({}, res, {
          rtmpUri: 'rtmp://127.0.0.1/live',
          randomStreamKey,
          tools: {
            filesize
          }
        })
      );

      [...streamsContainer.querySelectorAll('.copy')].forEach(el => {
        el.addEventListener('click', e => {
          e.preventDefault();
          const text = el.parentElement.querySelector('code').innerText;
          clipboard.writeText(text);
        });
      });
    })
    .catch(err => ipcRenderer.send('error', String(err)));
}

document.querySelector('.quit').addEventListener('click', () => {
  ipcRenderer.send('quit');
});

ipcRenderer.on('port-ready', (e, port) => {
  fetchStreamInfo(port);
  setInterval(() => fetchStreamInfo(port), 5000);
});

ipcRenderer.invoke('app-path').then(appPath => {
  streamsTemplate = template(
    fs.readFileSync(path.join(appPath, 'assets/streams.ejs'), 'utf8')
  );
  ipcRenderer.send('app-ready');
});
