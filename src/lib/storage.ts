import type { ExtensionConfig, PopupDraft } from "./types";

const STORAGE_KEY = "memos_clipper_config";
const POPUP_DRAFT_KEY = "memos_clipper_popup_draft";

const DEFAULT_CONFIG: ExtensionConfig = {
  hostUrl: "",
  token: "",
  defaultTags: "#webclipper",
  defaultVisibility: "PRIVATE",
  locale: "auto",
};

export async function loadConfig(): Promise<ExtensionConfig> {
  const result = await chrome.storage.sync.get(STORAGE_KEY);
  return { ...DEFAULT_CONFIG, ...result[STORAGE_KEY] };
}

export async function saveConfig(config: ExtensionConfig): Promise<void> {
  await chrome.storage.sync.set({ [STORAGE_KEY]: config });
}

export async function loadPopupDraft(): Promise<PopupDraft | null> {
  const result = await chrome.storage.local.get(POPUP_DRAFT_KEY);
  const draft = result[POPUP_DRAFT_KEY] as PopupDraft | undefined;
  return draft ?? null;
}

export async function savePopupDraft(draft: Omit<PopupDraft, "updatedAt">): Promise<void> {
  await chrome.storage.local.set({
    [POPUP_DRAFT_KEY]: {
      ...draft,
      updatedAt: Date.now(),
    },
  });
}

export async function clearPopupDraft(): Promise<void> {
  await chrome.storage.local.remove(POPUP_DRAFT_KEY);
}
