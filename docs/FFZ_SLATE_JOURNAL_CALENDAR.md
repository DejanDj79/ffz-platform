# FFZ Slate — Journal calendar

The Journal opens on a monthly daily P&L calendar. This is a presentation and navigation change, not a change to financial calculations, database schema, CSV import, permissions or challenge rules.

- Calendar: `/journal`; monthly net P&L, trade count, win rate (existing win-rate definition excludes breakeven trades), winning days, Monday–Sunday week totals, selected-day closed trades and account filter.
- Trades: `/journal/trades`; existing manual entry, history, attachments, edits, deletes, planned trades and discipline review. Closed-month and challenge filters are passed when following a Calendar history link. Clear returns to full history, including incomplete legacy records.
- Existing Analytics, Trade Review, Weekly Review and CSV Import routes retain their existing functionality and entitlement checks; Journal navigation links to them. Global Log trade now opens the existing editor at `/journal/trades`.
- All calendar grouping uses the New York civil date of **closedAt**, consistent with the challenge synchronization date helper. Week totals include only days in the selected month, so their sum equals the monthly P&L. Values use the existing persisted fee-adjusted net P&L (integer cents); incomplete trades and trades without valid closing timestamps or net P&L are excluded from the calendar. A zero P&L trading day differs from an empty day.
- Account filter follows the existing Journal challenge association (including the separate No challenge selection); it does not create a new account model.
- The soft positive/negative/neutral gradient only highlights days containing closed trades; no rounded panels. On phones the calendar shows compact figures for large amounts, with exact amounts in accessible labels and the selected-day panel. Optional table columns remain available on the existing Trade Review page.
- Analytics and dashboard date grouping are not changed by this phase.

Tests: `npm test` (calendar boundary, DST, precision, filtering, empty/breakeven, leap year and month navigation cases), `npm run build`. Browser validation uses synthetic data in an isolated local PostgreSQL database; no production data or configuration changes are required.
