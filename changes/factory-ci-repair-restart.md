---
section: fixed
---

- **Interrupted CI repairs can resume.** If CodeDen restarts before delivering a CI-only repair, it can retry once on the same still-failing pull request and commit, without spending another repair round or duplicating a queued turn.
