# 16-01 — Bounded fleet map reads

## Delivered

- Added `GET /fleet/summary` with a validated 100-entity maximum page. It enriches only IDs returned by the existing customer-scoped entity list.
- Batched position and connectivity with ThingsBoard Entity Data Query, and active alarm severity with Alarm Query. Alarm pagination preserves the highest severity for each visible entity.
- Replaced per-marker list, telemetry-key, latest-telemetry and connectivity requests on the Maps screen with a shared React Query summary. Full telemetry loads only after opening a marker popup.
- Added visible page controls and a mobile device/asset selector. The demo serves the same route without network access.
- Removed the old per-entity fleet hooks.

## Verification

- Baseline code path: approximately three per-device browser reads for keys, latest telemetry and `active` attributes, plus one global alarms request whose backend visited entities individually. The new Maps path makes one summary request per page before popup interaction.
- Backend fleet tests: 6 passed, including 100, 1,000 and 5,000 entity fixtures, empty pages, out-of-scope rows and multi-page alarms.
- Backend build and lint passed. Frontend demo tests, typecheck, lint and production build passed.
- Playwright CLI demo walkthrough: Maps shows 5 devices and 2 assets; mobile selector works at 390px; popup telemetry loads and stays open; the map style switch disappears while the popup is open and returns when it closes. No browser console errors.
- ThingsBoard Cloud Entity Data Query was checked read-only against one visible device. Alarm Query payload matches the current official API documentation, but has not been executed against the live tenant.

## Limits and next action

- Fixture tests prove bounded request count for the enrichment layer; they do not prove p95 latency or memory performance at 1,000 or 5,000 live devices.
- For customer users with descendant customers, `EntitiesService.list` still enumerates each scoped customer's pages before slicing a page. That upstream cost should be measured and then replaced with a paginated customer-aware query.
- The global Alarms page still uses its earlier per-entity path; migrate it in a separate slice.
- No Prisma migration is needed. Production deployment follows the branch review.
