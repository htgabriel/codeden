# Requested GitHub review: FutJá pilot

Reuse the GitHub sync event and existing server-side formal review publisher. No new credential, merge or deploy path.

1. Route the existing typed GitHub review request using the newly requested login, not the PR author. The pilot is restricted to the enrolled FutJá repository and to PRs outside the factory.
2. Confirm the request, live PR, immutable head and base, and no prior verdict. Send only the complete pinned diff to a tool-less reviewer. Missing context yields no formal review. Do not run PR code or give credentials to the reviewer.
3. Confirm the request and head/base again. Publish a structured verdict through the existing credential and validation, or stop. Concurrent duplicate delivery and replay after publication must not post twice.
4. Verify with a synthetic GitHub transport before any live enablement. Cover matching, skip cases, dedupe, stale heads, malformed results and evidence gaps. Initial sync remains silent; old pending requests are not replayed.

The pilot takes an explicit FutJá PR number via CODEDEN_REQUESTED_REVIEW_PR and is off when unset. It reuses the existing repository allowlist, reviewer account and configured Claude model. It neither installs CodeDen nor changes the GitHub rules.

Rollout: CODEDEN_REQUESTED_REVIEW_REPOS is an explicit comma-separated repository allowlist. It intersects the existing formal-review permission list. Existing assignments are not replayed, and opening or updating a PR alone does not count as a new request. Review does not merge or deploy.

For an already enabled repository, CODEDEN_REQUESTED_REVIEW_LARGE_DIFF_REPOS accepts
comma-separated, exact owner/repository names. Those repositories may submit up
to 120,000 serialized diff characters; all others remain at 60,000. The 30-file
limit and complete-patch checks still apply. A diff above either limit is logged
and needs human review; no patch is omitted and no partial verdict is published.

Factory visibility: display running and recent outcomes as read-only activity, outside the merge pipeline. A manually requested draft is reviewed on the exact commit and receives comment-only feedback, never approval. Once ready, a new request can receive a formal review. An existing factory item retains ownership to avoid a second reviewer.
