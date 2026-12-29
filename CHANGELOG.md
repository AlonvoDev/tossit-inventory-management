# TossIt release notes

## 1.0.0 · 2026-12-29

[Try the walkthrough](https://tossit-portfolio-demo.onrender.com/) · [Read the case study](docs/PORTFOLIO.md)

### Shift handover

- Staff can open a batch, track its expiry and explicitly record whether it was finished or discarded. Partial discards keep their quantity and reason.
- The evening check surfaces expired batches. The morning summary shows which items still need attention and how much was discarded.
- The full PWA supports queued offline actions, retry after reconnection and opt-in Web Push. If a screen fails to load, the user can retry it.

### Portfolio demo

- Explore a five-step Hebrew tour or switch between staff and manager. Change the discarded amount to see its effect at handover.
- The entry film has pause and reduced-motion controls. The walkthrough runs on synthetic data in the current tab without credentials, external data requests or real notifications.

This release covers the source code and the standalone demo. It does not deploy the operational backend. Scheduled delivery to a physical phone and savings in time or money remain unmeasured.
