# 17-03 — Scale evidence and customer walkthrough summary

Verified on a disposable local ThingsBoard 4.2.1.1 instance, isolated Postgres and Redis, and the local frontend/backend. No production data was changed. Real Customer A and Customer B sessions showed disjoint map inventories (3 versus 1 devices) and their own customer scope. After adding one local smoke alarm to each customer's device, each Alarms screen showed only its own alarm and originator. A real status filter for `ACTIVE_ACK` excluded A's `ACTIVE_UNACK` alarm. The demo Alarms screen showed two alarms, applied the active/unacknowledged filter, and its pagination controls stayed visible at 390px without horizontal overflow.

Ten sequential warm API calls per endpoint and account, measured on this Windows machine against the four-device local fixture (milliseconds; p95 is the largest of ten observations):

| Account | Endpoint        | Rows |  p50 |   p95 |
| ------- | --------------- | ---: | ---: | ----: |
| A       | Device entities |    3 | 37.4 |  69.8 |
| A       | Fleet summary   |    3 | 40.5 | 736.7 |
| A       | Global alarms   |    0 | 38.0 |  47.8 |
| B       | Device entities |    1 | 26.2 |  31.7 |
| B       | Fleet summary   |    1 | 32.0 |  37.7 |
| B       | Global alarms   |    0 | 33.9 |  45.7 |

The 736.7 ms fleet observation is an outlier. Ten calls and four entities are useful smoke-test evidence, not a production 5,000-device p95 or capacity target. Fixture tests supply request-count evidence at 100/1,000/5,000 entities.

Checks: backend Jest 13 suites/84 tests, frontend Vitest 12 files/104 tests, lint and both typechecks pass. Backend and frontend production builds passed after the final customer-scope fix. The final diff was reviewed before handoff.
