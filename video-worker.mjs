// A malformed or multipart Range is ignored. Valid but unsatisfiable ranges get 416.
export function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2])) return { status: 200 };
  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Number(last) : size - 1;
  if (first && last && end < start) return { status: 200 };
  if (start >= size) return { status: 416 };
  return { status: 206, start, end: Math.min(end, size - 1) };
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!["/demo.mp4", "/footwork.mp4", "/contact.mp4"].includes(path)) {
      return new Response(null, { status: 404, headers: { "X-Video-Fallback": "1" } });
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      return env.ASSETS.fetch(request);
    }
    const incoming = new Headers(request.headers);
    const range = incoming.get("Range");
    const validator = incoming.get("If-Range");
    incoming.delete("Range");
    incoming.delete("If-Range");
    const asset = await env.ASSETS.fetch(request.url, { headers: incoming });
    const headers = new Headers(asset.headers);
    headers.set("Accept-Ranges", "bytes");
    const head = request.method === "HEAD";
    const matches = !validator || (validator.startsWith('"')
      ? validator === headers.get("ETag")
      : validator === headers.get("Last-Modified"));
    if (asset.status !== 200 || (!head && (!range || !matches))) {
      return new Response(head ? null : asset.body, { status: asset.status, headers });
    }

    // The allowlisted clips are small (under 2 MB). Slice the original bytes.
    const bytes = await asset.arrayBuffer();
    const size = bytes.byteLength;
    const { status, start, end } = parseRange(matches ? range : null, size);
    headers.set("Content-Length", String(size));
    if (status === 416) {
      headers.set("Content-Range", "bytes */" + size);
      headers.set("Content-Length", "0");
      return new Response(null, { status, headers });
    }
    if (status === 206) {
      headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      headers.set("Content-Length", String(end - start + 1));
    }
    const body = status === 206 ? new Uint8Array(bytes, start, end - start + 1) : bytes;
    return new Response(head ? null : body, { status, headers });
  },
};
