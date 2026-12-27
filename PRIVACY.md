# Privacy Policy — Memos Web Clipper

**Last updated** 2026-12-27

Memos Web Clipper saves your notes and selected web content to the Memos instance you configure. The extension includes no analytics or tracking service.

## Browser storage

- Chrome extension sync storage holds your server URL, personal access token (PAT), default tags, visibility and language. If Chrome Sync is enabled, Chrome may sync this configuration, including the PAT, to other devices. Use a separate, revocable token and choose a trusted HTTPS server.
- Local extension storage holds your draft, including your text, tags, source title and URL, selected text, extracted Markdown when enabled, uploaded attachment references and edit time. It stays in this browser across restarts. Saving successfully or clearing the editor normally removes the draft. A failed save leaves the draft available for editing.
- Session storage temporarily holds a selection, its page title and URL until the popup loads it.

## Network requests

The extension sends the PAT in an Authorization header to your configured server. API requests omit cookies and reject redirects. The following routes are relative to the detected API prefix, `/api` or `/api/v1`.

| Request | Purpose |
|---|---|
| `GET auth/me` | Verify the token and identify the user and API version |
| `GET users/{user}/usage` | Check the current user's memo and upload limits on the new API |
| `GET instance/settings/MEMO_RELATED` | Check the memo limit on the legacy API |
| `GET memos` | Show recent memos and load more pages |
| `POST memos` | Save Markdown, visibility and attachment references |
| `POST attachments` | Upload the filename, type and file contents as soon as you select a file |
| `PATCH memos/{id}` | Pin or unpin a memo |
| `DELETE memos/{id}` | Delete a memo after confirmation |

Removing a file from the draft or abandoning the draft does not delete a previous upload from the server. Memos handles access, retention and deletion according to your instance settings. Images embedded in displayed memos can contact their original hosts. Opening a link visits its destination.

## Permissions

| Permission | Purpose |
|---|---|
| `activeTab` | Read the active page title and URL and capture content on request |
| `storage` | Store configuration, drafts and pending selections |
| `scripting` | Extract an article or the selected text from the active tab |
| `contextMenus` | Offer a right-click action for selected text |
| HTTP and HTTPS host permissions | Reach user-configured Memos instances |

## Source and contact

Report issues through the [project repository](https://github.com/TJKkking/memos-chrome-extension). Never include your token or private notes in an issue.
