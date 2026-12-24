# Management Center overview

Operators need to see whether the gateway is connected, how many accounts are active, and which accounts are running out of quota before investigating traffic or editing configuration.

Keep the first screen compact. Show connection state separately from request success and account availability. Use a table with aligned numbers, short labels, and restrained color. Preserve status text and percentages on small screens.

Use the panel's cached Claude and Codex readings until the operator requests a refresh. A dash means no usable reading. Zero means the reported window is exhausted. Never use filenames, emails, or credentials as account labels on the overview. Numbered labels identify rows within the current list only.

## Spending and pace

With the `cpa-usage-statistics` plugin, the overview answers three questions in order: what has been spent, whether each quota window will last until its reset, and when most of the use happens. Without the plugin it falls back to the remaining-quota table.

- Pace compares the used share with the elapsed share of the window. Below 85% projected use is too slow, 85% to 105% is on pace, and above that it runs out early. Never project from the first 5% of a window.
- Show the projection from the last 24 hours beside the verdict, not instead of it.
- Amounts are equivalent API cost. Always say so, and never present them as a bill.
- Hours without recorded history are blank, not zero, and periods without full history have no comparison.
- Highlight a reset only when a window is used up or will run out early. Reset lists are read on request.

## Higgsfield

The tailnet dashboard proxy can add Higgsfield credits at `/host/higgsfield`. Other gateways answer 404 and the section stays hidden.

- Show credits, never a money amount: their price depends on the plan.
- Use is spending less refunds. Grants and deductions are plan renewals and do not count.
- Its plan month is a row in the quota and pace list, read like a Claude or Codex window. Higgsfield reports no reset date: it is one month after the last "Subscription Credits" grant.
- The used share is spent credits over spent plus remaining, so top-ups count as available.
- Never show the account's email.
