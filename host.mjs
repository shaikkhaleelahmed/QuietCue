import http from 'node:http';
import {realpath, readFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openCamera, openSynthetic} from './signals.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const assets = new Map(Object.entries({
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp',
  '.woff2':'font/woff2', '.ico':'image/x-icon', '.jpg':'image/jpeg',
  '.json':'application/json', '.txt':'text/plain; charset=utf-8'
}));

async function staticAsset(root, pathname, res) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  if (!rel || rel.split('/').some(part => !part || part.startsWith('.') ||
    !/^[\w .-]+$/.test(part) || part === 'node_modules')) throw Error();
  const base = ['presage-client.js','presage-terms.html','capture/recorder.js'].includes(rel) ? here : root;
  const file = await realpath(path.join(base, rel));
  const type = assets.get(path.extname(file).toLowerCase());
  if (!file.startsWith(base + path.sep) || !type) throw Error();
  const data = await readFile(file);
  res.writeHead(200, {'Content-Type':type});
  res.end(data);
}

export async function startHost({
  publicDir = './public', port = 4173, synthetic = false, camera = openCamera,
  maxSessionMs = 20*60*1000
} = {}) {
  const root = await realpath(publicDir);
  const source = synthetic ? 'synthetic' : 'presage';
  let active = null;
  let origin;
  let shuttingDown = false;
  async function route(req, res) {
    const reject = code => { res.writeHead(code); res.end(); };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (shuttingDown || 'http://' + req.headers.host !== origin) return reject(403);
    const url = new URL(req.url, origin);
    if (url.origin !== origin) return reject(403);
    if (req.method === 'GET') {
      if (url.pathname === '/presage/mode') {
        res.writeHead(200, {'Content-Type':'application/json'});
        return res.end(JSON.stringify({source}));
      }
      return await staticAsset(root, url.pathname, res);
    }
    if (req.method !== 'POST' || url.pathname !== '/presage/session') return reject(405);
    if (req.headers.origin !== origin ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
        req.headers['content-type'] !== 'application/json') return reject(403);
    if (!(Number(req.headers['content-length']) <= 128)) return reject(413);
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 128) return reject(413);
    }
    let options;
    try { options = JSON.parse(body); } catch { return reject(400); }
    if (options?.consent !== true || options.source !== source) return reject(403);
    if (active || shuttingDown) return reject(409);
    if (res.destroyed) return;
    res.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8'});
    res.flushHeaders();
    let release, deadline, finishing;
    function finish() {
      if (!finishing) {
        clearTimeout(deadline);
        finishing = Promise.resolve().then(() => release?.()).catch(() => {
          // A failed release must not enable another session against an unknown device state.
          shuttingDown = true;
          console.error('Camera cleanup failed. Close and restart the local host.');
        }).finally(() => {
          active = null;
          if (!res.destroyed) res.end();
        });
      }
      return finishing;
    }
    function send(event) {
      if (finishing || res.destroyed) return;
      if (!res.write(JSON.stringify(event) + '\n')) void finish();
    }
    active = finish;
    res.once('close', finish);
    deadline = setTimeout(() => {
      send({source,state:'stopped',message:'Session time limit reached. Restart when ready.'});
      void finish();
    }, maxSessionMs);
    try {
      release = synthetic ? openSynthetic(send) : camera(send, finish);
    } catch {
      send({source,state:'error',message:'Unable to initialize the local signal source.'});
      void finish();
    }
  }
  const server = http.createServer((req, res) => {
    route(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    });
  });
  await new Promise((resolve,reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  return { origin, source,
    async close() {
      shuttingDown = true;
      const closed = new Promise(resolve => server.close(resolve));
      await active?.();
      server.closeAllConnections();
      await closed;
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const {values} = parseArgs({options:{
      public:{type:'string', default:'./public'},
      port:{type:'string', default:'4173'},
      synthetic:{type:'boolean', default:false}
    }});
    const host = await startHost({publicDir:values.public,port:Number(values.port),synthetic:values.synthetic});
    console.log('QuietCue · ' + host.source + ' · ' + host.origin + '/');
    for (const event of ['SIGINT','SIGTERM']) process.once(event, () => void host.close());
  } catch {
    console.error('Check your public folder and port. Run node host.mjs --public ./public --port 4173 [--synthetic]');
    process.exitCode = 1;
  }
}
