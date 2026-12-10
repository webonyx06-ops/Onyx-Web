export async function dispatch(request, handle) {
  const url = new URL(request.url);
  const result = await handle({
    httpMethod: request.method,
    path: url.pathname,
    requestOrigin: url.origin,
    headers: Object.fromEntries(request.headers),
    queryStringParameters: Object.fromEntries(url.searchParams),
    body: request.method === 'POST' ? await request.text() : undefined,
  });
  return new Response(result.body, { status: result.statusCode, headers: result.headers });
}
