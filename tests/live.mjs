// Run only against an isolated, disposable loopback server with a test PAT on stdin.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "../src/lib/api.ts";

const url = new URL(process.env.MEMOS_TEST_URL);
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
const expected = process.env.MEMOS_TEST_API;
assert.ok(["/api/v1", "/api"].includes(expected));
const client = createClient(url.href, readFileSync(0, "utf8"));
assert.equal((await client.connect()).prefix, expected);
const limits = await client.getLimits();
console.log("Authenticated", expected, limits);

const id = crypto.randomUUID();
const content = "#clipper-test\n\n" + id + "\n\n" +
  "测试🌍".repeat(limits.memoContentBytes && limits.memoContentBytes < 65536 ? 20 : 5000);
const file = new File(["clipper-test"], id + ".txt", { type: "text/plain" });
const attachment = await client.uploadAttachment(file);
const name = await client.createMemo(content, "PRIVATE", [attachment]);
try {
  await client.updateMemoPinned(name, true);
  const { memos } = await client.listMemos(100);
  const found = memos.filter((memo) => memo.name === name);
  assert.equal(found.length, 1);
  assert.ok(found[0].content === content);
  assert.ok(found[0].pinned);
  assert.ok(found[0].attachments.some((item) => item.name === attachment.name));
  assert.ok(memos.every((memo) => !memo.parent));
  await client.updateMemoPinned(name, false);
} finally {
  await client.deleteMemo(name);
}
assert.ok((await client.listMemos(100)).memos.every((memo) => memo.name !== name));
console.log("PASS upload, create, pin, list, unpin, delete", new TextEncoder().encode(content).length, "UTF-8 bytes");
