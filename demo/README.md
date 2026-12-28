# TossIt · Portfolio walkthrough

Run `npm ci`, `npm run build:demo`, then `npm run preview:demo`. Serve only `demo/dist/` on a separate static origin. No environment file or authentication is needed.

1. Enter as staff. At 23:00 two bar batches are overdue.
2. Mark the 250 ml lemon juice as discarded. Advance to 23:20. Only the unresolved soy milk remains in the reminder.
3. Jump to the manager's 08:00 view. Check the unresolved batch and discarded volume. Reset to compare with direct manager entry.
4. Optional: open another lemon juice at 23:00. Its one-day inclusive shelf life ends at midnight in Jerusalem, so it becomes a new exception by morning.

All fixtures and changes live in memory. This simulates a reminder preview, without scheduling or sending Web Push. Staff and manager are example perspectives, not authentication. The full application enforces access separately. The demo shares the inventory card, quantity validation, expiry calculation, list filters and display status with the application. Quantities here are in millilitres only. No measured cost savings are claimed.
