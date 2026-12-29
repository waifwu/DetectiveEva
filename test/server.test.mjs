// server.mjs, as a browser on this computer asks it, and as one does that a strange page has sent here.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { after, before, test } from 'node:test';

import { HERE } from '../site.mjs';

let port;
let server;

before(async () => {
  const probe = createServer().listen(0, 'localhost');
  await once(probe, 'listening');
  ({ port } = probe.address());
  probe.close();
  await once(probe, 'close');
  server = spawn(process.execPath, [join(HERE, 'server.mjs')], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(server.stdout, 'data'); // it says where it is
});
after(() => server.kill());

/** The status and the text of the answer. `fetch` would put the address and the host in order first. */
async function ask(address, host, method = 'GET') {
  const line = connect(port, 'localhost');
  line.write(`${method} ${address} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
  const answer = await text(line);
  return { status: Number(answer.split(' ')[1]), body: answer.slice(answer.indexOf('\r\n\r\n') + 4) };
}

test('the server answers this computer by each of its names', async () => {
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, 'localhost']) {
    const { status, body } = await ask('/play?es', host);
    assert.equal(status, 200, host);
    assert.match(body, /web\/game\.mjs/, host);
  }
  assert.equal((await ask('/web/style.css', 'localhost')).status, 200);
  assert.equal((await ask('/none', 'localhost')).status, 404);
  assert.equal((await ask('/play', 'localhost', 'POST')).status, 403);
});

test('it refuses a page from elsewhere whose name leads here, however the address is written', async () => {
  for (const address of ['/scripts.json', '//localhost/scripts.json', '/\\localhost/scripts.json', 'http://localhost/scripts.json', '//127.0.0.1/web/game.mjs']) {
    const { status, body } = await ask(address, `evil.example:${port}`);
    assert.equal(status, 403, address);
    assert.ok(body.length < 10, address);
  }
  // The other way round the address changes nothing: it names a file that isn't there.
  assert.equal((await ask('//evil.example/play', 'localhost')).status, 404);
});
