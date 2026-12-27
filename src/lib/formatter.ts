import type { FormatInput } from "./types";

export function formatMemoContent(input: FormatInput): string {
  const parts: string[] = [];

  const tags = input.tags.trim();
  if (tags) {
    parts.push(tags);
  }

  if (input.thought.trim()) {
    parts.push(input.thought.trim());
  }

  if (input.selectionText.trim()) {
    parts.push(quoteBlock(input.selectionText.trim()));
    if (input.pageUrl) {
      const title = input.pageTitle || input.pageUrl;
      parts.push(`[${title}](${input.pageUrl})`);
    }
  } else if (input.includeContent && (input.clipData || input.pageUrl)) {
    const title = input.clipData?.title || input.pageTitle || input.pageUrl;
    parts.push(`[${title}](${input.pageUrl})`);

    if (input.clipData?.content) {
      parts.push("---");
      parts.push(input.clipData.content);
    }
  }

  return parts.join("\n\n");
}

function quoteBlock(text: string): string {
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}
