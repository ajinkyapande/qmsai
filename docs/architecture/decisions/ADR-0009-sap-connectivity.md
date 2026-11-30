# ADR-0009 — SAP (ERP) connectivity

**Status:** Open. Depends on Q-002 (is it SAP Business One, how is it reached), Q-046 (write-back allowed) and Q-048 (login errors).

## Fixed
- SAP stays the system of record for vendor master, item master, PO, GRPO, landed cost and inventory (CLAUDE.md).
- The QMS consumes ERP data only through kernel ports (`ErpPartnerSource`, `ErpItemSource`, `ErpPurchaseSource`, `ErpReceiptSource`). Write-back (`ErpQualityWriteback`) is optional and off by default.
- No SAP call happens inside a user request. Data lands in a per-tenant `erp_inbox`, processed idempotently by SAP document number + line.

## Transport options
| Option | How | Pros | Cons |
|---|---|---|---|
| (a) Push relay (preferred) | Small agent on the customer's network reads the SAP B1 Service Layer / DI API on a schedule and pushes signed batches to `/api/ingest/erp` | No inbound firewall opening at the customer; works with RDP-only SAP | An agent to install, update and validate at each customer |
| (b) Pull through tunnel | Service Layer exposed via VPN/secure tunnel with IP allow-list; a scheduled QMS job pulls | No agent | Opening SAP to the internet; IT approval unlikely |
| (c) File drop | Scheduled CSV export from SAP to the file store | Simplest | Latency, format fragility, manual failure modes |

## Interim
Until a transport is chosen, users enter ERP codes (BP code, item code, PO/GRPO numbers) manually. The ports have a "manual" implementation.
