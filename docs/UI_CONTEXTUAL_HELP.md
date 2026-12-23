# Contextual help (this project)

This project uses the shared CursorSites **contextual help** pattern: tap **?**, then tap a control, and a popover explains the feature (never a particular player, match or other record).

- **Canonical spec:** [`../../cursor-sites-shared/ui/CONTEXTUAL_HELP.md`](../../cursor-sites-shared/ui/CONTEXTUAL_HELP.md)
- **Engine:** [`../assets/js/components/contextual-help.js`](../assets/js/components/contextual-help.js) (`ContextualHelp.init()` from `main.js`)
- **Styles:** [`../assets/css/contextual-help.css`](../assets/css/contextual-help.css) (linked from `components/head.html`)
- **Catalog:** [`../assets/js/utils/help-catalog.js`](../assets/js/utils/help-catalog.js) (`window.AlexHelpCatalog`)

The **?** button is in the shared header (`components/header.html`, pasted into every page by `scripts/sync-components.mjs`). Topic keys live in `data-help` attributes; each page's `body[data-page]` has a page entry as its fallback. Every new user-facing control gets a `data-help` key and a catalog entry.
