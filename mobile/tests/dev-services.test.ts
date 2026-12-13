import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import devServices from '../scripts/dev-services.cjs';

async function listen(server: http.Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as { port: number }).port;
}
function send(port: number, path: string, body?: unknown) {
  return new Promise<{ status: number; body: Buffer; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method: body ? 'POST' : 'GET',
      headers: { Host: '192.168.1.104:8081', Authorization: 'Token test-token', ...(body ? { 'Content-Type': 'application/json' } : {}) } }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode!, body: Buffer.concat(chunks), headers: res.headers }));
    });
    req.on('error', reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

test('Metro proxy preserves API credentials, request bodies, stream URLs and audio bytes', async t => {
  const audio = Buffer.from('ID3 development audio');
  const api = http.createServer((req, res) => {
    assert.equal(req.headers.host, '192.168.1.104:8081');
    assert.equal(req.headers.authorization, 'Token test-token');
    if (req.url === '/api/plays/1/stream/?token=signed') {
      res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
      res.end(audio);
      return;
    }
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ method: req.method, body: JSON.parse(body), stream_url: `http://${req.headers.host}/api/plays/1/stream/?token=signed` }));
    });
  });
  const apiPort = await listen(api);
  const proxy = http.createServer(devServices.createDevelopmentMiddleware((_, res) => res.end('Metro'), { apiPort }));
  const proxyPort = await listen(proxy);
  t.after(() => { api.close(); proxy.close(); });
  const confirmed = JSON.parse((await send(proxyPort, '/api/plays/1/confirm/', { tx_hash: 'example-hash' })).body.toString());
  assert.deepEqual(confirmed, { method: 'POST', body: { tx_hash: 'example-hash' }, stream_url: 'http://192.168.1.104:8081/api/plays/1/stream/?token=signed' });
  const streamed = await send(proxyPort, '/api/plays/1/stream/?token=signed');
  assert.equal(streamed.headers['content-type'], 'audio/mpeg');
  assert.deepEqual(streamed.body, audio);
  assert.equal((await send(proxyPort, '/index.bundle')).body.toString(), 'Metro');
});

test('Metro proxy routes chain JSON-RPC without changing its body', async t => {
  const rpc = http.createServer((req, res) => {
    assert.equal(req.url, '/');
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      assert.deepEqual(JSON.parse(body), { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x7a69' }));
    });
  });
  const rpcPort = await listen(rpc);
  const proxy = http.createServer(devServices.createDevelopmentMiddleware((_, res) => res.end('Metro'), { rpcPort }));
  const proxyPort = await listen(proxy);
  t.after(() => { rpc.close(); proxy.close(); });
  const result = await send(proxyPort, '/chain-rpc', { jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] });
  assert.equal(JSON.parse(result.body.toString()).result, '0x7a69');
});

test('development APK download serves only the configured generated artifact', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'jukebox-apk-'));
  const apkPath = join(directory, 'app.apk');
  const apk = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  await writeFile(apkPath, apk);
  const proxy = http.createServer(devServices.createDevelopmentMiddleware((_, res) => {
    res.writeHead(404); res.end();
  }, { apkPath }));
  const port = await listen(proxy);
  t.after(async () => { proxy.close(); await rm(apkPath, { force: true }); await rmdir(directory); });
  const downloaded = await send(port, '/jukebox-development.apk');
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers['content-type'], 'application/vnd.android.package-archive');
  assert.equal(downloaded.headers['content-length'], String(apk.length));
  assert.deepEqual(downloaded.body, apk);
  assert.equal((await send(port, '/jukebox-development.apk', { unexpected: true })).status, 405);
  assert.equal((await send(port, '/other-file.apk')).status, 404);
});
