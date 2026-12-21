# 17-01 — Customer-scoped pagination summary

Implemented on `feat/scoped-query-and-alarms` after PR #10 merged. Scoped Device and Asset pages now count each authorized customer with a one-row ThingsBoard request, fetch only the upstream pages intersecting the requested window, and enrich only selected rows. Searches and page metadata are preserved. Calls without `pageSize` retain the existing fetch-all behavior.

Real customer users cannot call ThingsBoard's tenant-wide `/api/customers` endpoint. On that specific 403, scope resolution uses only the session's own customer ID. The Customers list fetches that customer's own record. This fails closed for descendants that the customer token cannot enumerate; tenant-admin impersonation retains descendant enumeration.

Verification: boundary, deep-page, empty-page, search and scope tests pass. Fixtures of 100, 1,000 and 5,000 devices each used three upstream requests for a deep five-row page across two scoped customers. Local ThingsBoard 4.2.1.1 browser walkthrough: Customer A saw three devices and its own Customer record; Customer B saw one different device. Both Maps pages loaded. The fixture proves bounded data reads, not production p95 at scale. Count calls still grow with the number of scoped customers.
