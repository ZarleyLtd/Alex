# Brief message (this project)

This project uses the shared CursorSites **brief message** pattern.

- **Canonical spec:** [`../../cursor-sites-shared/ui/BRIEF_MESSAGE.md`](../../cursor-sites-shared/ui/BRIEF_MESSAGE.md)
- **Synced utility:** [`../assets/js/utils/brief-message.js`](../assets/js/utils/brief-message.js)
- **Synced styles:** [`../assets/css/brief-message.css`](../assets/css/brief-message.css) (linked from `components/head.html`)

Both files are synced from `cursor-sites-shared` by `scripts/sync-ui.ps1` there: never edit them here.

## Example in this project

"Copied" on invite and reset codes, saved settings, a challenge made on the ladder, and no-ops such as a result that is already recorded use `BriefMessage.show(text, anchorEl)`.
