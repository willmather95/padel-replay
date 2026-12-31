import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { parseRange } from "./video-worker.mjs";

test("single ranges use inclusive offsets and clamp at the end", () => {
  for (const [value, start, end] of [
    ["bytes=0-0", 0, 0], ["bytes=2-5", 2, 5], ["bytes=8-", 8, 9],
    ["bytes=5-100", 5, 9], ["bytes=-3", 7, 9], ["BYTES=-12", 0, 9],
  ]) {
    assert.deepEqual(parseRange(value, 10), { status: 206, start, end });
  }
});

test("ignore invalid and multipart requests, reject unsatisfiable ranges", () => {
  for (const value of [null, "", "bytes=-", "bytes=8-3", "bytes=a-b", "bytes=1-2,4-5", "pages=1-2"]) {
    assert.equal(parseRange(value, 10).status, 200);
  }
  for (const value of ["bytes=-0", "bytes=10-", "bytes=99-123"]) {
    assert.equal(parseRange(value, 10).status, 416);
  }
  assert.equal(parseRange("bytes=0-", 0).status, 416);
});

test("GET and HEAD carry the same range metadata and asset validators", async () => {
  const env = { ASSETS: { fetch(url, { headers }) {
    assert.equal(headers.has("Range"), false);
    return new Response("0123456789", { headers: {
      ETag: '"test"', "Last-Modified": "Wed, 16 Dec 2026 12:00:00 GMT",
      "Cache-Control": "no-cache", "Content-Type": "video/mp4",
    } });
  } } };
  for (const method of ["HEAD", "GET"]) {
    for (const [range, status, body, contentRange] of [
      ["bytes=1-3", 206, "123", "bytes 1-3/10"],
      ["bytes=10-", 416, "", "bytes */10"],
      ["bytes=1-3,5-6", 200, "0123456789", null],
    ]) {
      const request = new Request("https://example.org/demo.mp4", { method, headers: { Range: range } });
      const result = await worker.fetch(request, env);
      assert.equal(result.status, status);
      assert.equal(result.headers.get("Content-Range"), contentRange);
      assert.equal(result.headers.get("Content-Length"), String(body.length));
      assert.equal(result.headers.get("Accept-Ranges"), "bytes");
      assert.equal(result.headers.get("Last-Modified"), "Wed, 16 Dec 2026 12:00:00 GMT");
      assert.equal(result.headers.get("ETag"), '"test"');
      assert.equal(result.headers.get("Cache-Control"), "no-cache");
      assert.equal(await result.text(), method === "HEAD" ? "" : body);
    }
  }
});

test("every clip the page plays seeks through the worker", async () => {
  const page = readFileSync(new URL("index.html", import.meta.url), "utf8");
  const config = readFileSync(new URL("cloudflare.config.ts", import.meta.url), "utf8");
  const clips = [...new Set([...page.matchAll(/["'(]([\w-]+\.mp4)["')]/g)].map(match => match[1]))];
  assert.ok(clips.includes("contact.mp4"));
  const first = config.match(/runWorkerFirst: \[([^\]]*)\]/)[1];
  const env = { ASSETS: { fetch: () => new Response("0123456789", { headers: { "Content-Type": "video/mp4" } }) } };
  for (const clip of clips) {
    assert.ok(first.includes(`"/${clip}"`), `${clip} skips the worker`);
    const result = await worker.fetch(new Request(`https://example.org/${clip}`, { headers: { Range: "bytes=1-3" } }), env);
    assert.equal(result.status, 206, clip);
    assert.equal(result.headers.get("Content-Range"), "bytes 1-3/10");
    assert.equal(await result.text(), "123");
  }
});
