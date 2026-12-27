import {test} from 'node:test';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {startHost} from '../host.mjs';
import {createPresage} from '../presage-client.js';

async function harness(t, options = {}) {
  let calls = 0, releases = 0;
  const host = await startHost({
    publicDir:fileURLToPath(new URL('.',import.meta.url)),port:0,
    camera(send) {
      calls++;
      send({source:'presage',state:'waiting',message:'Synthetic test double.'});
      return () => { releases++; };
    }, ...options
  });
  t.after(() => host.close());
  const {source,origin} = host;
  const post = (body = {consent:true,source}, extra = {}, controller) =>
    fetch(origin+'/presage/session',{
      method:'POST',signal:controller?.signal,
      headers:{origin,'content-type':'application/json',...extra},
      body:JSON.stringify(body)
    });
  return {source,origin,post,calls:()=>calls,releases:()=>releases};
}

async function until(check) {
  for (let i=0;i<100 && !check();i++) await wait(10);
  assert.ok(check());
}

test('Static app routes are separate from camera startup', async t => {
  const h = await harness(t);
  const response = await fetch(h.origin+'/presage/mode');
  assert.deepEqual(await response.json(),{source:'presage'});
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(response.headers.get('referrer-policy'),'same-origin');
  assert.match(response.headers.get('permissions-policy'),/microphone=\(\)/);
  assert.equal((await fetch(h.origin+'/presage-client.js')).status,200);
  assert.equal((await fetch(h.origin+'/presage-terms.html')).status,200);
  assert.equal((await fetch(h.origin+'/.env')).status,404);
  assert.equal((await fetch(h.origin+'/presage/session')).status,404);
  assert.equal(h.calls(),0);
});

test('Origin, source, content type and affirmative consent are checked before camera access', async t => {
  const h = await harness(t);
  assert.equal((await h.post({consent:false,source:'presage'})).status,403);
  assert.equal((await h.post({consent:true,source:'synthetic'})).status,403);
  assert.equal((await h.post(undefined,{origin:'https://example.invalid'})).status,403);
  assert.equal((await h.post(undefined,{'content-type':'text/plain'})).status,403);
  assert.equal((await h.post({unused:'x'.repeat(256)})).status,413);
  assert.equal(h.calls(),0);
});

test('A single client holds the session and disconnect releases it',async t=>{
  const h = await harness(t);
  const control = new AbortController();
  const response = await h.post(undefined,{},control);
  assert.equal(response.status,200);
  assert.equal((await h.post()).status,409);
  assert.equal(h.calls(),1);
  control.abort();
  await until(() => h.releases() === 1);
});

test('Time limit terminates the stream and releases capture',async t=>{
  const h = await harness(t, {maxSessionMs:30});
  const text = await (await h.post()).text();
  assert.match(text,/"state":"stopped"/);
  assert.equal(h.releases(),1);
});

test('Synthetic mode streams labeled data and never touches the real adapter',async t=>{
  const h = await harness(t,{synthetic:true,maxSessionMs:120});
  const events = (await (await h.post()).text()).trim().split('\n').map(JSON.parse);
  assert.equal(h.calls(),0);
  assert.ok(events.every(e => e.source==='synthetic'));
  assert.ok(events.some(e => e.talking === false));
});

test('Browser connector requires consent, consumes real HTTP chunks and stops when hidden',async t=>{
  const h = await harness(t,{synthetic:true});
  const original = globalThis.fetch;
  globalThis.document = new EventTarget();
  globalThis.window = new EventTarget();
  document.hidden = false;
  let posts = 0;
  globalThis.fetch = (path, opts) => {
    if (opts.method==='POST') posts++;
    return original(h.origin + path, {...opts,headers:{...opts.headers,origin:h.origin}});
  };
  const flags = [], states = [];
  const client = createPresage({onSignal:e=>flags.push(e),onStatus:e=>states.push(e.state)});
  t.after(() => {
    client.destroy();
    globalThis.fetch = original;
    delete globalThis.window;
    delete globalThis.document;
  });
  assert.equal(await client.start(),false);
  assert.equal(posts,0);
  assert.equal(await client.start({consent:true}),true);
  assert.equal(await client.start({consent:true}),false);
  await until(()=>flags.length > 0);
  assert.equal(posts,1);
  assert.equal(flags[0].source,'synthetic');
  assert.ok(states.includes('ready'));
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  const count = flags.length;
  await wait(120);
  assert.equal(flags.length,count);
  assert.equal(states.at(-1),'stopped');
  client.destroy();
  assert.equal(await client.start({consent:true}),false);
});
