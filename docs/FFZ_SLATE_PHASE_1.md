# FFZ Slate — phase one

Design approved from the FFZ-Slate.html prototype. This branch migrates the authenticated navigation and Dashboard. Other modules retain their original page layouts and should be migrated in a later phase.

## Shared design tokens

Use src/app/slate.css for the dark background, surface, border, text, muted text, blue accent, profit/loss/warning colors, Inter font, and square corners. Keep controls keyboard accessible, use visible focus, communicate risk states with text as well as color, and prefer thin separators over decorative cards.

## Navigation

Horizontal primary navigation, disclosure groups for Risk Calculator and Journal subpages, Accounts and Creator. Creator retains its existing role check. The account menu retains plan/billing, pricing, legal pages and sign-out. Log trade retains the existing Journal handoff. Mobile navigation collapses into a menu.

## Dashboard

The existing summary, account selection, economic calendar, trade detail modal and actual cash ledger stay in place. The equity chart is shown alongside the primary challenge or funded account. The local-period filter uses the existing performance calculator and defaults to All, matching previous behavior. Only the chart period changes. The rest of the dashboard retains its original aggregation scope. No auth, entitlement, billing, database, or API changes.

## Review checklist before merge

- Desktop and mobile navigation, keyboard access and all dropdowns.
- FREE, PRO, Founder and Creator visibility and billing links.
- Evaluation, funded and no-account Dashboard; recent trade modal; empty/loading/error states.
- Compare dashboard totals with main on the same dataset, confirming Day, Week, Month and All chart totals.
- Existing CI tests and production build must pass.
- Review locally with the test database, not production. No merge or deploy until the owner approves.
