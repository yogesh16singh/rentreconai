# Failures

## Review notice attached to the wrong payment

The inbox query only returns decisions that are still `suggested` or `needs_review`. After Confirm, the decision becomes `approved` and drops out of that list. The page then did `inbox.find(id) ?? inbox[0]`, so the success notice rendered on the next open payment. A reader could believe a different tenant had been credited.

The requested decision is now loaded on its own, including after it leaves the inbox. `selectReviewTarget` prefers that row, and the inbox is only the fallback when the URL has no id. Regression: `selectReviewTarget` keeps a confirmed decision on screen after it leaves the inbox.

## Candidate balances stayed frozen after a later credit

The matcher stores the open balances it saw when it queued a payment. A later verified credit, such as Kavya Rao's rent reference in the same CSV, reduces her charge, but the review panel kept printing the stored ₹15,000. A reviewer could treat a settled tenant as still owing that amount.

The stored evidence is still the reason the payment was queued. The amounts next to each candidate are read from the current charge row when the page renders. Regression: `currentOutstanding` reads the charge after a later credit, not the amount stored on the decision.

## Unknown-sender draft stayed after the credit

The messages page always built an “S K Sharma” follow-up from that UTR, including after a person confirmed the match and `applyCredit` wrote the ledger. The template then said the ledger had not been updated.

The follow-up is omitted once a ledger row exists for that UTR. Regression: the portfolio seed test checks the unknown-sender situation is present before the credit and gone after it.
