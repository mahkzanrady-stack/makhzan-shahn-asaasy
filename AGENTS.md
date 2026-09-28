<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep agent order-status display labels separate from stored order workflow states, because the database tracks more granular operational states.
- Closing unit is the ledger entry (agent_closing_entries UNIQUE ledger_entry_id); agent_closing_items is only a per-(closing, order) summary, so an order may appear in several closings. Why: delivered and returned parts of one order close in separate stages.
- Order settlement: due = open ledger entries exist; held = only pending-receipt returns remain. Why: pending returns must never appear as closable.
- Stock value comes only from the DB view product_stock_value (max(total_qty,0) × current purchase_price, warehouse + custody); pages must not recompute it. Why: one source per financial figure.
- Keep agents and shipping zones in two matching top-level accordions and the operations archive in one, with row-level actions inside; manage shipping rates only from each agent's page. Why: compact navigation without duplicating rate controls.
- Render the Dafter identity through the shared BrandLogo component, using the full logo on public/auth screens and the compact symbol in app chrome. Why: one consistent source for brand placement and sizing.
- Keep the existing Cairo typography and layout; use the balanced Dafter palette (#145DA0, #3B82A0, #21AFA1, #F3F7F8) through semantic tokens. Why: preserve familiarity while reducing glare.
- Serve brand images from public/brand/ (local files), never CDN asset pointers, so the logo works on self-hosted deploys like Vercel. Why: /__l5e/assets-v1/ URLs only resolve on Lovable hosting.
- Show the Add to Home Screen banner across browser pages and hide it only in standalone display mode or after successful installation. Why: installation is a website shortcut, not a native mobile app.
