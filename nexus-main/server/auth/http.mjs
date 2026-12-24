export function applyAuthResult(res, result) {
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (Array.isArray(result.cookies) && result.cookies.length) res.setHeader('Set-Cookie', result.cookies);
  else if (result.cookie) res.setHeader('Set-Cookie', result.cookie);
  res.end(JSON.stringify(result.body));
}

export function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 20_000) {
        reject(new Error('payload'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
