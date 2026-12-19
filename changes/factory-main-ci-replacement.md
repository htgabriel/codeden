---
section: fixed
---

- **Cancelled default-branch CI no longer triggers a false rollback.** The Factory waits for the same checks on a newer default-branch push that includes the older commit. Genuine failures still block. Reverts in repositories with a verification contract get a preflight before the Factory opens the PR.
