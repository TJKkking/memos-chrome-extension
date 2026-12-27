import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "../src/lib/api.ts";
import { formatMemoContent } from "../src/lib/formatter.ts";
import { loadPopupDraft, submitPopupDraft } from "../src/lib/storage.ts";

const user = { user: { name: "users/test-user" } };
const memo = { name: "memos/abc", content: "测试", pinned: false };
const upload = { name: "attachments/a", size: "3" };
const usage = { limits: { memoContentBytes: "524288", uploadBytes: "104857600" } };
const settings = { memoRelatedSetting: { contentLengthLimit: "524288" } };
const file = new File(["文"], "a.txt", { type: "text/plain" });
const draft = {
  thought: "想法", tags: "#clip", includeContent: true,
  clipData: { title: "Title", content: "🌍".repeat(120000), byteLength: 480000 },
  selectionText: "", pageTitle: "Page", pageUrl: "https://example.org", attachments: [upload],
};

function setup(t, ...responses) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const { pathname, searchParams } = new URL(url);
    const { method, body } = options;
    calls.push({ path: pathname, method, searchParams, body: body && JSON.parse(body) });
    assert.equal(options.headers.Authorization, "Bearer memos_pat_test");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.ok(responses.length, "unexpected request");
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next instanceof Response ? next : Response.json(next);
  });
  const client = createClient("https://memos.invalid/subdir///", "  Bearer memos_pat_test  ");
  return { client, calls };
}

for (const prefix of ["/api", "/api/v1"]) {
  test(prefix + " routes all seven operations, preserves Markdown and encodes query parameters", async (t) => {
    const modern = prefix === "/api";
    const { client, calls } = setup(t,
      ...(modern ? [user, usage] : [Response.json({ code: 12 }, { status: 501 }), user]),
      upload, modern ? usage : settings, memo,
      { memos: [memo], nextPageToken: "more" }, memo, {},
    );
    const [session, other] = await Promise.all([client.connect(), client.connect()]);
    assert.equal(session.prefix, prefix);
    assert.equal(session, other);
    const attached = await client.uploadAttachment(file);
    assert.equal(attached.size, 3);
    const content = formatMemoContent(draft);
    assert.equal(content, "#clip\n\n想法\n\n[Title](https://example.org)\n\n---\n\n" + draft.clipData.content);
    const name = await client.createMemo(content, "PRIVATE", [attached]);
    const result = await client.listMemos(10, "a/b=+");
    assert.equal(result.nextPageToken, "more");
    assert.deepEqual(result.memos[0].tags, []);
    await client.updateMemoPinned(name, true);
    await client.deleteMemo(name);

    const root = "/subdir" + prefix;
    const limit = modern ? "/users/test-user/usage" : "/instance/settings/MEMO_RELATED";
    assert.deepEqual(calls.map(({ method, path }) => method + " " + path), [
      "GET /subdir/api/auth/me",
      modern ? "GET " + root + limit : "GET " + root + "/auth/me",
      "POST " + root + "/attachments", "GET " + root + limit, "POST " + root + "/memos",
      "GET " + root + "/memos", "PATCH " + root + "/memos/abc", "DELETE " + root + "/memos/abc",
    ]);
    assert.deepEqual(calls[2].body, { filename: "a.txt", type: "text/plain", content: "5paH" });
    assert.deepEqual(calls[4].body, { content, visibility: "PRIVATE", attachments: [{ name: upload.name }] });
    assert.deepEqual(Object.fromEntries(calls[5].searchParams), {
      pageSize: "10", pageToken: "a/b=+", orderBy: "pinned desc, create_time desc",
      ...(modern && { filter: "parent == null" }),
    });
    assert.equal(calls[6].searchParams.get("updateMask"), "pinned");
    assert.deepEqual(calls[6].body, { pinned: true });
  });
}

for (const response of [
  new Response(null, { status: 404 }),
  new Response(null, { status: 410 }),
  new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } }),
  Response.json({ code: 12 }),
]) {
  test("only probe falls back on " + response.status + " " + response.headers.get("content-type"), async (t) => {
    const { client, calls } = setup(t, response, user);
    assert.equal((await client.connect()).prefix, "/api/v1");
    assert.equal(calls.length, 2);
  });
}

for (const status of [401, 403, 429, 500, 502]) {
  test("auth/me " + status + " stops without fallback or server body disclosure", async (t) => {
    const { client, calls } = setup(t, Response.json({ message: "sensitive" }, { status }));
    await assert.rejects(client.createMemo("private", "PRIVATE"), { message: status < 429 ? "errAuth" : "errServer" });
    assert.equal(calls.length, 1);
  });
}

test("anonymous or malformed auth response cannot enable writes", async (t) => {
  const { client, calls } = setup(t, {}, { user: { name: "users/../other" } }, new Error("offline"));
  for (let i = 0; i < 3; i++) await assert.rejects(client.listMemos());
  await assert.rejects(createClient("https://memos.invalid", "jwt").connect(), /errAuth/);
  assert.equal(calls.length, 3);
});

for (const limit of [0, "0", undefined]) {
  test("unlimited usage " + JSON.stringify(limit) + " preserves a large memo", async (t) => {
    const { client, calls } = setup(t, user, { limits: { memoContentBytes: limit } }, memo);
    const content = "🌍".repeat(135000);
    await client.createMemo(content, "PRIVATE");
    assert.equal(calls.at(-1).body.content, content);
  });
}

test("UTF-8 byte boundary counts tags, separators and emoji", async (t) => {
  const limits = { limits: { memoContentBytes: 14 } };
  const { client, calls } = setup(t, user, limits, memo, limits);
  const content = formatMemoContent({ ...draft, thought: "文🌍", includeContent: false });
  await client.createMemo(content, "PRIVATE");
  await assert.rejects(client.createMemo(content + "a", "PRIVATE"), { key: "errContentLimit", values: ["15", "14"] });
  assert.equal(calls.filter((call) => call.method === "POST").length, 1);
});

test("upload limit rejects before reading a file", async (t) => {
  const { client, calls } = setup(t, user, usage);
  await assert.rejects(client.uploadAttachment({ size: 104857601 }), { key: "errUploadLimit" });
  assert.equal(calls.length, 2);
});

for (const response of [{}, { limits: { memoContentBytes: "-1" } }, new Response(null, { status: 404 })]) {
  test("unavailable or invalid limits block a write " + JSON.stringify(response), async (t) => {
    const { client, calls } = setup(t, user, response);
    await assert.rejects(client.createMemo("full", "PRIVATE"));
    assert.equal(calls.length, 2);
  });
}

for (const [operation, responses, write] of [
  ["upload", [usage], (client) => client.uploadAttachment(file)],
  ["create", [usage], (client) => client.createMemo("test", "PRIVATE")],
  ["update", [], (client) => client.updateMemoPinned(memo.name, true)],
  ["delete", [], (client) => client.deleteMemo(memo.name)],
]) {
  test(operation + " failure never replays the write against another API version", async (t) => {
    const { client, calls } = setup(t, user, ...responses, Response.json({ code: 12 }, { status: 410 }));
    await assert.rejects(write(client));
    assert.equal(calls.length, 2 + responses.length);
    assert.equal(calls.filter((call) => call.method !== "GET").length, 1);
  });
}

test("draft survives quota refusal and an ambiguous network failure, clears only on success", async (t) => {
  const { client, calls } = setup(t, user, { limits: { memoContentBytes: 8192 } }, usage, new Error("offline"), usage, memo);
  const store = {};
  globalThis.chrome = { storage: { local: {
    set: async (items) => Object.assign(store, structuredClone(items)),
    get: async () => store,
    remove: async (key) => { delete store[key]; },
  } } };
  t.after(() => { delete globalThis.chrome; });
  const submit = () => submitPopupDraft(draft, () => client.createMemo(formatMemoContent(draft), "PRIVATE"));
  for (const message of [/errContentLimit/, /offline/]) {
    await assert.rejects(submit(), message);
    const { updatedAt, ...saved } = await loadPopupDraft();
    assert.ok(updatedAt > 0);
    assert.deepEqual(saved, draft);
  }
  assert.equal(calls.filter((call) => call.method === "POST").length, 1);
  assert.equal(await submit(), true);
  assert.equal(await loadPopupDraft(), null);
  chrome.storage.local.remove = async () => { throw new Error("storage unavailable"); };
  assert.equal(await submitPopupDraft(draft, async () => memo), false);
});

test("failed draft persistence prevents a write", async (t) => {
  globalThis.chrome = { storage: { local: { set: async () => { throw new Error("quota"); } } } };
  t.after(() => { delete globalThis.chrome; });
  const submit = t.mock.fn();
  await assert.rejects(submitPopupDraft(draft, submit));
  assert.equal(submit.mock.calls.length, 0);
});
