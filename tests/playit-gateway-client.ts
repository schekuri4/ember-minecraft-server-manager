import { request } from 'node:http';

// Match the native daemon's HTTP client. Fetch can reject a valid OS-assigned
// loopback port before the request reaches the test gateway.
export function postToGateway(base: string, path: string, token?: string, body: unknown = {}, origin?: string) {
  const url = new URL(base);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port) {
    throw new Error('Expected an isolated playit test gateway');
  }
  return new Promise<Response>((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port: url.port, path, method: 'POST', agent: false,
      headers: { Authorization: 'Agent-Key ' + token, ...(origin ? { Origin: origin } : {}) },
      signal: AbortSignal.timeout(5000),
    }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(chunk));
      res.once('error', reject);
      res.once('end', () => resolve(new Response(Buffer.concat(chunks), { status: res.statusCode })));
    });
    req.once('error', reject);
    req.end(JSON.stringify(body));
  });
}
