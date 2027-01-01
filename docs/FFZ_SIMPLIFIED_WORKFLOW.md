# FFZ Slate — simplified trading workflow

The active application is designed for discretionary trading and scalping, including variable mini/micro position sizes.

- Trading Desk shows realized daily P&L, trade count, instrument breakdown, optional selected prop-account metrics and USD high-impact news. It does not enforce personal trade-count, loss-count, profit/loss targets, time-to-reentry or per-trade risk limits.
- The Journal calendar and CSV import remain unchanged. Trade review offers optional editable notes, charts and objective analytics instead of discipline/mindset grading. Reserved historical tags are not displayed as user tags, but are preserved on edit.
- Weekly Review shows financial statistics, daily P&L, setups, instrument breakdown and recorded trade notes. It retains Creator handoff, uses the existing all-account weekly date/filter semantics, and no longer displays behavior warnings or weekly commitments. A separate persistent weekly conclusion is not added in this phase.
- Risk calculator sizes positions from the explicitly entered stop/risk budget and applicable real prop-account loss/drawdown/contract limits; it does not approve or reject trade entries based on personal guardrails.
- New Creator suggestions and generated scripts focus on recorded results, setup patterns, chart examples and trade notes. Existing saved scripts and episodes are untouched.

Compatibility: no database migration, no removal of stored trade or discipline metadata, no billing changes. Legacy guardrail/focus data, API endpoints and calculations remain for backward compatibility; the former guardrail page redirects to the risk calculator. The calendar and Trading Desk use closed-trade dates in New York, while Weekly Review retains its existing local-date week definition.
