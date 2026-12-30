# FFZ Slate — phase two

Phase one introduced the authenticated shell and Dashboard in PR #85. Phase two extends the approved Slate design language to the rest of the platform, preserving existing routes, data, interactions and business logic.

## Design system

- Use `src/app/slate.css` as the shared palette, including muted blue accents, readable form-control borders, restrained semantic colors, square panel corners and Inter typography.
- Replace legacy neon, gradient and decorative panel treatments with dark Slate surfaces, thin separators and restrained states. Preserve distinct meanings for positive, negative, warning, selected and disabled states.
- Keep layout-specific styles with the existing components. Modal surfaces may use a restrained shadow to distinguish them from the page. Charts retain their data and scales while using the shared semantic palette.
- Public and authenticated Risk Calculator share their visual foundation; the authenticated version keeps its compact workspace treatment. Nine result tiles use a balanced desktop matrix and adapt at smaller widths.
- Login, registration and password recovery use the shared authentication stylesheet, removing the duplicate registration stylesheet.

## Coverage

- Daily Trading Desk and Trading Guardrails; Weekly Review and weekly focus.
- Journal, trade review, analytics, performance charts, imports, plans and trading calendar.
- Challenge / Funded accounts, rule presets and prop-firm references; Ledger and Prop Journey.
- Economic Calendar; Creator Episode Builder (brief, story, script, recording and publishing); Scoreboard settings.
- Authentication, public Pricing and Journey, Risk Calculator, Upgrade and legal pages.

Phase-one Dashboard and navigation components remain in place. The standalone OBS Scoreboard broadcast overlay retains its existing overlay-specific stylesheet and layout to avoid changing an active stream composition. Global font and base tokens now follow Slate; check the overlay in OBS before changing its broadcast appearance. No schema, migration, API, auth, entitlement, billing or calculation changes. No new dependencies.

## Validation and release

- Run the existing Vitest suite and production Next.js build.
- Validate desktop and mobile routes on an isolated local database; verify empty and populated data states, form interactions, responsive tables, chart labels, all role/plan states, Creator steps and OBS overlay behavior before production release.
- Do not merge or deploy without owner approval. Use the existing production backup and deployment procedures after approval.

Local checks completed: 53 test files / 240 tests passed; production build passed; 27 route/auth combinations rendered on both 1440px and 390px viewports (54 page loads) with no non-200 responses, uncaught browser errors or document-level horizontal overflow. Browser smoke tests used a freshly migrated, isolated PostgreSQL database and a Creator account without trading history. These checks do not substitute for populated-data or all-plan interaction tests, or a live OBS check.
