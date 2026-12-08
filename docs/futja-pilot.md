# CodeDen FutJá pilot

The fork keeps upstream main as the reference. The pilot branch combines the pt-BR
commit series, the upstream update and the formal GitHub review patch. Maintain
the localization and review-backed merge changes separately. Merge later upstream
updates into an integration branch and run typecheck, tests and build before
rotating the running version. Do not run two factory instances against the same
project or reuse the live database for a pilot.

## Optional formal review

Configure both server environment values on an isolated instance:
- CODEDEN_FORMAL_REVIEW_REPO: comma-separated list of exact owner/repository entries, e.g. htgabriel/FutJa,htgabriel/olhonolance (a single entry still works)
- CODEDEN_FORMAL_REVIEW_LOGIN: expected reviewer, e.g. htgabriel-reviewer

Set the dedicated github.reviewerToken through the authenticated local secrets API
(PUT /api/secrets/github.reviewerToken with the normal secret body). Use an OS
keychain-backed store and a repository-scoped credential with Pull requests:
write. Never put the value in this fork, an agent session, a shared shell log or
the builder's GitHub credential. This credential does not need Contents: write.
The GitHub account needs the repository access required by the branch rules, and
the dedicated credential must have Pull requests: write on each opted-in repository.

An opted-in trusted PR waits for an independent verdict for its current commit.
When only CI remains, the server may publish approval on GitHub as the configured
reviewer. The merge attempt still requires green CI and confirms the review again. Request changes is published before the revision round.
If GitHub rejects the review or it cannot be confirmed, no merge request is made and
the merge retry budget is untouched. Content or SHA updates need the current review;
the existing merge call still carries the expected SHA and GitHub rules still apply.
Untrusted work continues to require a human decision. No configuration affects
projects outside the exact configured repositories.

Trusted PRs touching protected paths also receive the formal review once CI is
green, but still go to a person for a merge decision. The handoff includes
outstanding checks (for example, missing visual evidence). The Factory does not
automatically merge protected PRs, even after review has passed.

## Pilot before replacing the running instance

Use a disposable repository with the same protection and separate builder and
reviewer accounts. Prove: no review or failed publication does not merge; a green
PR with formal approval does merge; request changes posts and blocks; a new head
invalidates the previous approval; the next ready PR can proceed. Check automated
review identity and review/merge commit IDs in GitHub. Do not attempt a live upgrade
until this evidence is recorded. Retain the prior version and its database backup
for rollback. Do not relax any GitHub rules or put the reviewer on a bypass list.
