# Temporary Invoice test-reset mode

The migration installs the private server-side control disabled. It does not delete or approve existing invoices. Only a database operator may enable it after explicit owner approval.

- When enabled, each newly issued invoice with exactly zero paid amount is automatically approved for the active test session. Existing invoices are never automatically approved. The operator must explicitly identify and approve each confirmed test invoice using its exact document hash and current session ID.
- The existing administrator reset dialog continues to require a five-minute, actor-bound confirmation ticket. Changes to invoices, source revision, generation, or mode session invalidate tickets.
- Any genuine payment, receipt, payment evidence, prepaid entitlement, legacy financial record, or unknown/unapproved invoice blocks the entire reset. Student profiles, attendance, and bookings are never deleted or modified.
- On a successful reset the new Invoice records and lesson links are deleted in one transaction, the generation increments, and each fiscal year's next sequence restarts at 0001 only if no legacy invoice exists. No PDF is permanently stored.
- To disable, acquire the singleton source row lock in a transaction, then set `enabled=false,session_id=gen_random_uuid()` in `swim_billing_private.test_reset_mode`. No client may change this switch. A new session requires explicit reapproval of any surviving prior test invoices.
- Disable before real operations; never reuse a number for a document issued to a real customer. Previously distributed external copies cannot be recalled. Production data is never used for destructive CI tests.

## Hosted database guard regression (2027-01-02)

Hosted PostgreSQL can reject an unconditional DELETE (for example, `DELETE requires a WHERE clause`). The reset function now derives exact current-session, unpaid invoice IDs after validating the confirmation and deletes only associated links, invoices and approvals; it checks the deleted invoice count before advancing generation. Tickets are invalidated by generation. No safe-update restriction is disabled. For an already installed production schema, apply only the revised `CREATE OR REPLACE FUNCTION swim_billing_private.reset_action` definition with its unchanged ACL; do not reinitialize the mode or invoke the reset. The disposable CI test checks for unqualified DELETE statements and verifies linked records, unrelated approval metadata, repeat reset and paid-invoice protection.
