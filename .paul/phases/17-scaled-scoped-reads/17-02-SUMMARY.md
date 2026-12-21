# 17-02 — Global alarm query summary

Implemented ThingsBoard Alarm Query requests over authorized Device/Asset ID batches of at most 100. The global Alarms screen asks for 50 rows per page and exposes Previous/Next controls; severity and exact four-state status filters retain their meaning. Every Alarm Query response is checked against the batch's allowed originators and rejects an out-of-scope row.

The current ThingsBoard Cloud tenant accepted broad `ACTIVE` and `CLEARED` searches but returned HTTP 500 for exact combined statuses. Exact status filtering therefore reads its broad partition and filters locally. Unfiltered paginated requests count partitions, then fetch only pages intersecting the requested window. The backend's unpaginated callers retain the full-result contract.

Verification: boundary, filtering, empty-session and out-of-scope tests pass. Fixtures of 100, 1,000 and 5,000 authorized devices used 2, 20 and 100 Alarm Query count requests respectively, rather than one REST request per entity. Two alarms were created only in the disposable local ThingsBoard container. Both local customer accounts rendered their own alarm and originator, with no cross-customer row or authorization error.

Deviation from plan: Overview and dashboard alarm widgets still request all alarms and calculate their counts and charts from the complete result. They need a separate aggregate/query design before their reads can be bounded without displaying incorrect totals. Alarm Query still requires enumerating authorized entity IDs; exact status filters still scan their broad partition. These remain scale follow-ups.
