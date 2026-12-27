import type { ListMemosResponse, MemoItem, UploadedAttachment } from "./types";

type Session = { prefix: "/api" | "/api/v1"; user: string };
type Limits = { memoContentBytes: number; uploadBytes?: number };

type ErrorKey = "errAuth" | "errServer" | "errContentLimit" | "errUploadLimit" | "errInvalidResponse";

export class ApiError extends Error {
  readonly key: ErrorKey;
  readonly values: string[];

  constructor(key: ErrorKey, ...values: string[]) {
    super(key);
    this.key = key;
    this.values = values;
  }
}

function httpError(status: number) {
  return status === 401 || status === 403
    ? new ApiError("errAuth")
    : new ApiError("errServer", String(status));
}

function resourceName(name: unknown, kind: "users" | "memos" | "attachments"): string {
  const id = typeof name === "string" && name.startsWith(kind + "/") ? name.slice(kind.length + 1) : "";
  if (!/^[\w.-]+$/.test(id) || id === "." || id === "..") {
    throw new ApiError("errInvalidResponse");
  }
  return kind + "/" + id;
}

// Protobuf JSON encodes int64 as decimal strings. Zero and absent usage limits are unlimited.
function byteLimit(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new ApiError("errInvalidResponse");
  }
  return value;
}

export function normalizeToken(token: string): string {
  return token.trim().replace(/^Bearer\s+/i, "");
}

export function createClient(hostUrl: string, token: string) {
  const base = hostUrl.trim().replace(/\/+$/, "");
  const pat = normalizeToken(token);
  let session: Promise<Session> | undefined;

  async function send(path: string, method = "GET", body?: object) {
    if (!/^memos_pat_\S+$/.test(pat)) throw new ApiError("errAuth");
    return fetch(base + path, {
      method,
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${pat}`,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
  }

  // Only this read-only probe may switch API versions. Older routers can serve
  // the web app or return gRPC UNIMPLEMENTED for an unknown REST path.
  async function probe(): Promise<Session> {
    for (const prefix of ["/api", "/api/v1"] as const) {
      const response = await send(prefix + "/auth/me");
      const { status } = response;
      const html = response.ok && response.headers.get("content-type")?.includes("text/html");
      if (prefix === "/api" && (status === 404 || status === 410 || html)) continue;
      if (!response.ok && status !== 501) throw httpError(status);
      const data = await response.json().catch(() => null);
      if (prefix === "/api" && (data?.code === 12 || data?.code === "UNIMPLEMENTED")) continue;
      if (!response.ok) throw httpError(status);
      return { prefix, user: resourceName(data?.user?.name, "users") };
    }
    throw new ApiError("errInvalidResponse");
  }

  function connect() {
    session ??= probe().catch((error) => {
      session = undefined;
      throw error;
    });
    return session;
  }

  async function request(path: string, method = "GET", body?: object) {
    const { prefix } = await connect();
    const response = await send(prefix + "/" + path, method, body);
    if (!response.ok) {
      if ([401, 403, 410].includes(response.status)) session = undefined;
      throw httpError(response.status);
    }
    if (method === "DELETE" && response.status === 204) return;
    const data = await response.json().catch(() => null);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new ApiError("errInvalidResponse");
    return data;
  }

  async function getLimits(): Promise<Limits> {
    const { prefix, user } = await connect();
    if (prefix === "/api/v1") {
      const data = await request("instance/settings/MEMO_RELATED");
      const limit = data.memoRelatedSetting?.contentLengthLimit;
      if (limit == null) throw new ApiError("errInvalidResponse");
      return { memoContentBytes: byteLimit(limit) };
    }
    const { limits } = await request(user + "/usage");
    if (!limits || typeof limits !== "object" || Array.isArray(limits)) throw new ApiError("errInvalidResponse");
    return {
      memoContentBytes: byteLimit(limits.memoContentBytes),
      uploadBytes: byteLimit(limits.uploadBytes),
    };
  }

  async function createMemo(content: string, visibility: string, attachments?: UploadedAttachment[]) {
    const { memoContentBytes } = await getLimits();
    const size = new TextEncoder().encode(content).length;
    if (memoContentBytes && size > memoContentBytes) {
      throw new ApiError("errContentLimit", String(size), String(memoContentBytes));
    }
    const data = await request("memos", "POST", {
      content,
      visibility,
      attachments: attachments?.map(({ name }) => ({ name: resourceName(name, "attachments") })),
    });
    return resourceName(data.name, "memos");
  }

  async function uploadAttachment(file: File): Promise<UploadedAttachment> {
    // The legacy storage settings endpoint is admin-only and can contain secrets.
    if ((await connect()).prefix === "/api") {
      const { uploadBytes } = await getLimits();
      if (uploadBytes && file.size > uploadBytes) {
        throw new ApiError("errUploadLimit", String(file.size), String(uploadBytes));
      }
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 0x8000) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 0x8000)));
    }
    const data = await request("attachments", "POST", {
      filename: file.name,
      type: file.type || "application/octet-stream",
      content: btoa(chunks.join("")),
    });
    return {
      name: resourceName(data.name, "attachments"),
      filename: data.filename || file.name,
      type: data.type || file.type,
      size: Number(data.size ?? file.size),
    };
  }

  async function listMemos(pageSize = 10, pageToken?: string): Promise<ListMemosResponse> {
    const params = new URLSearchParams({
      pageSize: String(pageSize),
      orderBy: "pinned desc, create_time desc",
    });
    if ((await connect()).prefix === "/api") params.set("filter", "parent == null");
    if (pageToken) params.set("pageToken", pageToken);
    const data = await request(`memos?${params}`);
    const memos: MemoItem[] = data.memos ?? [];
    if (!Array.isArray(memos)) throw new ApiError("errInvalidResponse");
    return {
      memos: memos.map((memo) => ({
        ...memo,
        name: resourceName(memo.name, "memos"),
        content: memo.content ?? "",
        tags: memo.tags ?? [],
      })),
      nextPageToken: data.nextPageToken ?? "",
    };
  }

  async function deleteMemo(name: string) {
    await request(resourceName(name, "memos"), "DELETE");
  }

  async function updateMemoPinned(name: string, pinned: boolean) {
    await request(resourceName(name, "memos") + "?updateMask=pinned", "PATCH", { pinned });
  }

  return { connect, getLimits, createMemo, uploadAttachment, listMemos, deleteMemo, updateMemoPinned };
}

export type MemosClient = ReturnType<typeof createClient>;
