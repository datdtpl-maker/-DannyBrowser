// TypeScript (Node.js ESM) — Pure Node Local Auth-Proxy Tunnel (HTTP + SOCKS5) & Live Proxy Checker

import http from 'node:http';
import net from 'node:net';
import type { ProxyRow } from './db.js';

export type RunningProxyTunnel = {
  localHost: string;
  localPort: number;
  proxyUrl: string;
  close: () => Promise<void>;
};

/**
 * Connects to an upstream SOCKS5 proxy (RFC 1928 + RFC 1929 user/pass auth)
 * and opens a TCP tunnel to targetHost:targetPort.
 */
function connectViaSocks5(
  proxy: { host: string; port: number; username?: string; password?: string },
  targetHost: string,
  targetPort: number,
  timeoutMs = 15000,
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: proxy.host, port: proxy.port });
    let stage: 'greeting' | 'auth' | 'connect' | 'done' = 'greeting';
    let buf = Buffer.alloc(0);

    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error('SOCKS5 upstream timeout'));
    }, timeoutMs);

    const fail = (err: Error) => {
      clearTimeout(timer);
      sock.destroy();
      reject(err);
    };

    sock.once('error', fail);
    sock.once('connect', () => {
      const hasAuth = Boolean(proxy.username);
      const methods = hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]);
      sock.write(methods);
    });

    const sendConnectRequest = () => {
      stage = 'connect';
      const hostBuf = Buffer.from(targetHost, 'utf8');
      const req = Buffer.alloc(4 + 1 + hostBuf.length + 2);
      req[0] = 0x05; // VER
      req[1] = 0x01; // CMD CONNECT
      req[2] = 0x00; // RSV
      req[3] = 0x03; // ATYP DOMAINNAME
      req[4] = hostBuf.length;
      hostBuf.copy(req, 5);
      req.writeUInt16BE(targetPort, 5 + hostBuf.length);
      sock.write(req);
    };

    const onData = (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);

      if (stage === 'greeting') {
        if (buf.length < 2) return;
        const ver = buf[0];
        const method = buf[1];
        buf = buf.subarray(2);
        if (ver !== 0x05 || method === 0xff) {
          return fail(new Error(`SOCKS5 handshake rejected (method=${method})`));
        }
        if (method === 0x02) {
          stage = 'auth';
          const u = Buffer.from(proxy.username || '', 'utf8');
          const p = Buffer.from(proxy.password || '', 'utf8');
          const authBuf = Buffer.alloc(3 + u.length + p.length);
          authBuf[0] = 0x01;
          authBuf[1] = u.length;
          u.copy(authBuf, 2);
          authBuf[2 + u.length] = p.length;
          p.copy(authBuf, 3 + u.length);
          sock.write(authBuf);
        } else {
          sendConnectRequest();
        }
      }

      if (stage === 'auth') {
        if (buf.length < 2) return;
        const status = buf[1];
        buf = buf.subarray(2);
        if (status !== 0x00) {
          return fail(new Error('SOCKS5 authentication failed'));
        }
        sendConnectRequest();
      }

      if (stage === 'connect') {
        if (buf.length < 4) return;
        const rep = buf[1];
        const atyp = buf[3];
        let needed = 4;
        if (atyp === 0x01) needed = 4 + 4 + 2;
        else if (atyp === 0x04) needed = 4 + 16 + 2;
        else if (atyp === 0x03) {
          if (buf.length < 5) return;
          needed = 4 + 1 + buf[4] + 2;
        } else {
          return fail(new Error(`SOCKS5 unknown ATYP ${atyp}`));
        }
        if (buf.length < needed) return;
        const extra = buf.subarray(needed);
        buf = Buffer.alloc(0);
        if (rep !== 0x00) {
          return fail(new Error(`SOCKS5 CONNECT failed (rep=${rep})`));
        }
        stage = 'done';
        clearTimeout(timer);
        sock.removeListener('data', onData);
        sock.removeListener('error', fail);
        if (extra.length > 0) sock.unshift(extra);
        resolve(sock);
      }
    };

    sock.on('data', onData);
  });
}

/**
 * Starts a local unauthenticated HTTP proxy tunnel on 127.0.0.1:<ephemeralPort>
 * forwarding all HTTP & HTTPS CONNECT traffic through an authenticated upstream HTTP or SOCKS5 proxy.
 * Chrome NEVER displays a proxy login popup!
 */
export async function startLocalProxyTunnel(proxy: Pick<ProxyRow, 'protocol' | 'host' | 'port' | 'username' | 'password'>): Promise<RunningProxyTunnel> {
  const authHeader =
    proxy.username
      ? 'Basic ' + Buffer.from(`${proxy.username}:${proxy.password || ''}`).toString('base64')
      : '';

  const sockets = new Set<{ destroy: () => void }>();
  const server = http.createServer((clientReq, clientRes) => {
    const rawUrl = clientReq.url || '/';
    let targetUrl: URL;
    try {
      targetUrl = new URL(rawUrl);
    } catch {
      clientRes.writeHead(400);
      clientRes.end('Bad proxy request URL');
      return;
    }

    if (proxy.protocol === 'socks5') {
      const tPort = Number(targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80));
      connectViaSocks5(proxy, targetUrl.hostname, tPort)
        .then((upSock) => {
          sockets.add(upSock);
          upSock.once('close', () => sockets.delete(upSock));
          const path = targetUrl.pathname + targetUrl.search;
          let rawHead = `${clientReq.method || 'GET'} ${path} HTTP/1.1\r\n`;
          for (const [k, v] of Object.entries(clientReq.headers)) {
            if (!v || k.toLowerCase() === 'proxy-connection') continue;
            rawHead += `${k}: ${Array.isArray(v) ? v.join(', ') : v}\r\n`;
          }
          rawHead += 'Connection: close\r\n\r\n';
          upSock.write(rawHead);
          clientReq.pipe(upSock);
          upSock.pipe(clientReq.socket);
        })
        .catch(() => {
          if (!clientRes.headersSent) {
            clientRes.writeHead(502);
            clientRes.end('SOCKS5 upstream error');
          }
        });
      return;
    }

    // Upstream HTTP proxy forward
    const headers: http.OutgoingHttpHeaders = { ...clientReq.headers };
    delete headers['proxy-connection'];
    if (authHeader) headers['proxy-authorization'] = authHeader;

    const upReq = http.request(
      {
        host: proxy.host,
        port: proxy.port,
        method: clientReq.method,
        path: rawUrl,
        headers,
      },
      (upRes) => {
        clientRes.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(clientRes);
      },
    );
    upReq.on('error', () => {
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
        clientRes.end('Upstream HTTP proxy error');
      }
    });
    clientReq.pipe(upReq);
  });

  server.on('connect', (req, clientSock, head) => {
    sockets.add(clientSock);
    clientSock.once('close', () => sockets.delete(clientSock));

    const [targetHost, rawPort] = (req.url || '').split(':');
    const targetPort = Number(rawPort || 443);

    if (proxy.protocol === 'socks5') {
      connectViaSocks5(proxy, targetHost, targetPort)
        .then((upSock) => {
          sockets.add(upSock);
          upSock.once('close', () => sockets.delete(upSock));
          clientSock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
          if (head.length > 0) upSock.write(head);
          upSock.pipe(clientSock);
          clientSock.pipe(upSock);
          upSock.on('error', () => clientSock.destroy());
          clientSock.on('error', () => upSock.destroy());
        })
        .catch(() => {
          try {
            clientSock.write('HTTP/1.1 502 Bad Gateway\r\n\r\n');
          } catch {}
          clientSock.destroy();
        });
      return;
    }

    // Upstream HTTP CONNECT with Proxy-Authorization injection
    const upSock = net.createConnection({ host: proxy.host, port: proxy.port });
    sockets.add(upSock);
    upSock.once('close', () => sockets.delete(upSock));

    let connected = false;
    let respBuf = '';

    upSock.once('connect', () => {
      let connectReq = `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\nHost: ${targetHost}:${targetPort}\r\n`;
      if (authHeader) connectReq += `Proxy-Authorization: ${authHeader}\r\n`;
      connectReq += 'Proxy-Connection: Keep-Alive\r\n\r\n';
      upSock.write(connectReq);
    });

    const onUpData = (chunk: Buffer) => {
      if (connected) return;
      respBuf += chunk.toString('latin1');
      const endIdx = respBuf.indexOf('\r\n\r\n');
      if (endIdx < 0) return;

      const statusLine = respBuf.slice(0, respBuf.indexOf('\r\n'));
      const restStr = respBuf.slice(endIdx + 4);
      upSock.removeListener('data', onUpData);

      if (!/HTTP\/1\.[01]\s+200/i.test(statusLine)) {
        try {
          clientSock.write('HTTP/1.1 502 Bad Gateway\r\n\r\n');
        } catch {}
        clientSock.destroy();
        upSock.destroy();
        return;
      }

      connected = true;
      clientSock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (restStr.length > 0) clientSock.write(Buffer.from(restStr, 'latin1'));
      if (head.length > 0) upSock.write(head);
      upSock.pipe(clientSock);
      clientSock.pipe(upSock);
    };

    upSock.on('data', onUpData);
    upSock.on('error', () => clientSock.destroy());
    clientSock.on('error', () => upSock.destroy());
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const localPort = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    localHost: '127.0.0.1',
    localPort,
    proxyUrl: `http://127.0.0.1:${localPort}`,
    close: async () => {
      for (const s of sockets) {
        try {
          s.destroy();
        } catch {}
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/**
 * Tests a proxy end-to-end by tunneling a live HTTP request through it and measuring latency & exit IP.
 */
export async function checkProxyLive(
  proxy: Pick<ProxyRow, 'protocol' | 'host' | 'port' | 'username' | 'password'>,
): Promise<{ alive: boolean; ip: string; country: string; latencyMs: number; error?: string }> {
  const startedAt = Date.now();
  let tunnel: RunningProxyTunnel | null = null;
  try {
    tunnel = await startLocalProxyTunnel(proxy);
    const body = await new Promise<string>((resolve, reject) => {
      const req = http.request(
        {
          host: tunnel!.localHost,
          port: tunnel!.localPort,
          method: 'GET',
          path: 'http://ip-api.com/json/?fields=status,country,query',
          headers: { Host: 'ip-api.com', 'User-Agent': 'DannyBrowser/1.0' },
          timeout: 12000,
        },
        (res) => {
          let data = '';
          res.on('data', (c) => (data += c));
          res.on('end', () => resolve(data));
        },
      );
      req.on('timeout', () => req.destroy(new Error('Proxy check timeout')));
      req.on('error', reject);
      req.end();
    });
    const latencyMs = Date.now() - startedAt;
    const parsed = JSON.parse(body) as { status?: string; query?: string; country?: string };
    if (parsed.status === 'success' && parsed.query) {
      return { alive: true, ip: parsed.query, country: parsed.country || 'Unknown', latencyMs };
    }
    return { alive: false, ip: '', country: '', latencyMs, error: 'Invalid response from IP check' };
  } catch (err: any) {
    return { alive: false, ip: '', country: '', latencyMs: Date.now() - startedAt, error: err?.message || String(err) };
  } finally {
    if (tunnel) await tunnel.close().catch(() => {});
  }
}

export async function rotateProxyIp(proxy: ProxyRow): Promise<{ ok: boolean; message: string }> {
  if (!proxy.change_ip_url) {
    return { ok: false, message: 'Proxy chưa cấu hình URL xoay IP (change_ip_url)' };
  }
  try {
    const res = await fetch(proxy.change_ip_url, { signal: AbortSignal.timeout(15000) });
    const txt = (await res.text()).slice(0, 200);
    return { ok: res.ok, message: `HTTP ${res.status}: ${txt}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || String(err) };
  }
}
