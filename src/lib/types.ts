export type Locale = "auto" | "en" | "zh_CN" | "ja" | "ko";

export interface ExtensionConfig {
  hostUrl: string;
  token: string;
  defaultTags: string;
  defaultVisibility: "PRIVATE" | "PROTECTED" | "PUBLIC";
  locale: Locale;
}

export interface ClipData {
  title: string;
  content: string;
  byteLength: number;
}

export interface PageInfo {
  title: string;
  url: string;
  tabId?: number;
}

export interface PendingClip {
  type: "selection";
  text: string;
  url: string;
  title: string;
  tabId?: number;
}

export interface PendingPage extends PageInfo {}

export interface PopupDraft {
  thought: string;
  tags: string;
  includeContent: boolean;
  selectionText: string;
  pageTitle: string;
  pageUrl: string;
  tabId?: number;
  attachments: UploadedAttachment[];
  updatedAt: number;
}

export interface UploadedAttachment {
  name: string;
  filename: string;
  type: string;
  size: number;
}

export interface MemoItem {
  name: string;
  content: string;
  snippet: string;
  pinned: boolean;
  displayTime: string;
  createTime: string;
  tags: string[];
  property?: { title?: string };
}

export interface ListMemosResponse {
  memos: MemoItem[];
  nextPageToken: string;
}

export interface FormatInput {
  thought: string;
  tags: string;
  includeContent: boolean;
  clipData: ClipData | null;
  selectionText: string;
  pageTitle: string;
  pageUrl: string;
}
