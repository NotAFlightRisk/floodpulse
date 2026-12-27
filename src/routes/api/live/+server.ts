import { liveBody } from '#lib/server/data.js';

export async function GET() {
  const body = await liveBody();
  const fetchedAt = body?.match(/"fetchedAt":"(.+?)"/)?.[1];
  return new Response(body, {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'public, max-age=60',
      ...(fetchedAt && { etag: `"${fetchedAt}"` })
    }
  });
}
