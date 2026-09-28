# Partial returns and staged closing

## Goal
An order stays one order with one agent, but its delivered part and its returned part are closed separately. A returned part only counts (stock, accounts, closing, reports) once it is marked received.

## Current state
- Closing works per whole order: an order is either "not due", "due" or "closed", and a closing picks whole orders.
- Returns are recorded as return records plus agent account entries. A return-state flag already exists on the order, and there is a "receive return" screen.
- Because of this, one pending return blocks closing the delivered money. Once an order is closed, a return that arrives later can't be added to a new closing.

## What changes

1. **Return status is required**
   - Recording a partial (or full) return makes you choose "Not received yet" or "Received". You can't save without choosing.
2. **Returns not received yet**
   - Kept on the order and labeled "Return pending receipt".
   - No stock goes back in, no final account entry, and it isn't counted in received-return reports or closings.
3. **Marking a return received later**
   - A clear "Mark received" action on the order, the agent page and the Returns page.
   - This is its own step. It adds stock back once through the existing stock system and creates the return's account entries. It then becomes due for closing.
   - Money already closed for the delivered part is never recalculated.
4. **Staged closing**
   - Closing picks the parts that are due, not whole orders. Each part is closed once.
   - If everything is due, it all closes in one closing. If not, the delivered part closes now and the return closes later in a new closing.
   - The order counts as fully closed only when all of its parts are closed.
5. **Double-counting guards**
   - Each part can belong to only one closing.
   - Each return can be received and added to stock only once.
   - Repeated clicks on the same action are ignored.
6. **Agent page**
   - Shows delivered value, returned value (received and pending), amount collected, due for closing now, already closed, and amount on hold waiting for returns.
   - Pending returns get a clear "on hold" label. The current design stays as it is.
7. **Accounts, stock, dashboard and reports**
   - Collections come only from delivered parts.
   - Return totals and counts are split into "pending receipt" and "received".
   - Net sales and stock use received returns only.
8. **Existing data**
   - Old returns are treated as received, so current balances and stock don't change.
   - Past closings keep their current records.

## Technical details
- Add `receipt_status` (pending_receipt / received), `received_at` and `received_by` to `order_returns`. A constraint makes the two received fields apply only to received returns. Existing returns are set to received, with no new stock or account entries created for them.
- Return shipping, agent shipping share, commissions and deductions are posted once, when the return is received. Nothing is duplicated across several closings of the same order.
- Move eligibility to the account entry level. An entry for an order is due when it's a delivery/collection entry on a delivered order, or a return entry whose return is received. An entry is closed when it has a row in `agent_closing_entries`. Add a unique constraint on `ledger_entry_id` to block double closing.
- `dafter_create_return`: new `p_receipt_status` parameter. When pending, skip the stock-in and return account entries.
- New `dafter_receive_return(p_return_id, p_idempotency_key)`: locks the row, checks it is pending, adds stock through the existing stock records and creates the return's account entries.
- Update `dafter_closing_preview` and `dafter_create_closing` to take the due, not-yet-closed entries (orders are still used as the grouping). Recalculate `orders.settlement_status`: closed only when nothing is left pending or unclosed. `dafter_reverse_closing` releases only that closing's entries.
- Update the agent balance view and the stats in `delivery.ts` / `delivery-stats.tsx` to use the received / pending split.
- Frontend: required radio group in the return dialog, "Mark received" button in `order-return-receive.tsx` / `agent-returns.tsx`, and new amount cards in `agent-profile-sections.tsx` and `agent-closing.tsx`.
