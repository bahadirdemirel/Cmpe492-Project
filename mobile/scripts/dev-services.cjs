const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Development-only routing over Metro's existing LAN connection. Destinations
// are fixed loopback services; callers cannot use this as an arbitrary proxy.
function createDevelopmentMiddleware(next, {
  apiPort = 8000, rpcPort = 8545,
  apkPath = path.join(__dirname, '../builds/jukebox-android-arm64-development.apk'),
} = {}) {
  return (request, response, nextHandler) => {
    const pathname = new URL(request.url, 'http://metro.local').pathname;
    // Serve only this generated app artifact, never an arbitrary filesystem path.
    if (pathname === '/jukebox-development.apk') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' });
        response.end();
        return;
      }
      fs.stat(apkPath, (error, stat) => {
        if (error || !stat.isFile()) {
          response.writeHead(404, { 'Content-Type': 'text/plain' });
          response.end('The Android development APK has not been prepared.');
          return;
        }
        response.writeHead(200, {
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Length': stat.size,
          'Content-Disposition': 'attachment; filename="jukebox-development.apk"',
          'Cache-Control': 'no-store',
        });
        if (request.method === 'HEAD') { response.end(); return; }
        const stream = fs.createReadStream(apkPath);
        stream.on('error', () => response.destroy());
        response.on('close', () => stream.destroy());
        stream.pipe(response);
      });
      return;
    }
    const api = pathname.startsWith('/api/');
    const rpc = pathname === '/chain-rpc' || pathname === '/chain-rpc/';
    if (!api && !rpc) return next(request, response, nextHandler);

    const rpcSuffix = request.url.slice('/chain-rpc'.length);
    const path = api ? request.url : (rpcSuffix.startsWith('/') ? rpcSuffix : '/' + rpcSuffix);
    const upstream = http.request({
      hostname: '127.0.0.1', port: api ? apiPort : rpcPort,
      path, method: request.method,
      // Preserve Host so Django's signed stream URLs point back through Metro.
      headers: { ...request.headers, connection: 'close' },
    }, result => {
      response.writeHead(result.statusCode || 502, result.headers);
      result.on('error', () => response.destroy());
      result.pipe(response);
    });
    upstream.on('error', () => {
      if (response.headersSent) { response.destroy(); return; }
      response.writeHead(502, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ detail: api ? 'The Django backend could not be reached.' : 'The blockchain node could not be reached.' }));
    });
    request.on('aborted', () => upstream.destroy());
    response.on('close', () => { if (!response.writableFinished) upstream.destroy(); });
    request.pipe(upstream);
  };
}

module.exports = { createDevelopmentMiddleware };
