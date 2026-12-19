export const storage = {
  titles: {
    pin: "Pin",
    unpin: "Unpin",
    save: "Save and release",
    returnBox: "Return to pool",
    backupBox: "Back up and delete Box",
    release: "Release",
    finish: "Finish and release",
    retire: "Retire branch",
    wake: "Resume",
    pause: "Pause",
    restore: "Restore",
  },
  reasons: {
    returnBox:
      "Stop this task, verify a Git backup on the server and clear its clean checkout. The paused Box keeps its sign-in, tools and other files for the next trusted task. Storage charges may apply.",
    release:
      "Clean folders will be checked again before removal. Conversations and recovery references stay available.",
    backupBox:
      "Stop the session and save Git history, checkpoints, staged, unstaged and untracked files to the server. Review files for secrets first. This deletes the entire Box after verification. Files outside the checkout, provider history and runtime settings are lost. Restoring starts a new billable Box.",
    save: "This stores staged, unstaged and untracked files as Git objects on this machine. Inspect for secrets before saving. Ignored build output is discarded.",
    retire:
      "Remove the verified local branch and keep its protected recovery reference. Remote branches are untouched.",
    restore: "Recreate the saved checkout and run approved setup commands.",
    wake: "Start this runner. Cloud charges may apply.",
    pause: "Stop this runner and retain its disk.",
    finish: "Stop the session and release its clean checkout. The conversation stays available.",
    pin: "Keep this workspace until unpinned.",
    unpin: "Apply the retention policy to this workspace.",
  },
  other: "Other",
  completed: "{{title}} · {{done}} of {{total}} completed",
  title: "Storage & runners",
  description:
    "Releasing a workspace keeps the conversation. Resume it to restore the saved revision.",
  usedOf: "{{used}} of {{budget}} GiB",
  measuring: "Measuring storage…",
  free: "{{size}} free",
  refresh: "Refresh inventory",
  low: "Storage is running low. Release verified folders before starting more tasks.",
  logical: "Logical size includes shared files. Actual disk recovery can be smaller.",
  breakdown:
    "History {{history}} · Artifacts {{artifacts}} · Trash {{trash}} · Box backups {{backups}}",
  refs: "{{branches}} local task branches · {{checkpoints}} checkpoint references",
  usage: {
    minutes: "{{backend}} · {{minutes}} min this month",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a dollar sign before an i18next placeholder
    estimated: " · estimated ${{usd}}",
    noRate: " · no cost rate set",
    cpu: " · {{seconds}} observed CPU seconds",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a dollar sign before an i18next placeholder
    observed: " · observed compute ${{usd}}",
    incomplete: " · incomplete billing data",
  },
  boxes: {
    current: "Upstash · {{count}} current Boxes · lifetime",
    cpuNone: "CPU unavailable",
    cpu: "{{seconds}} CPU seconds",
    costNone: "compute cost unavailable",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a dollar sign before an i18next placeholder
    cost: "reported compute ${{usd}}",
    removed: "Box removed.",
    removeFailed: "Could not remove Box.",
    title: "Private Boxes",
    description:
      "New tasks get a dedicated Box by default. Enable reuse only for trusted repositories. Each task gets a fresh checkout, but other files, tools and sign-ins on that disk can survive.",
    intro:
      "Archive a clean personal task or return it from the workspace list. With cleanup on, archived trusted builds return automatically to a separate factory pool that requires server credentials. Paused disks may cost money. Turning reuse off keeps existing Boxes.",
    addProject: "Add a GitHub project to choose where to reuse Boxes.",
    personal: "Personal",
    trusted: "Trusted builds",
    checked: " · checked {{at}}",
    held: "Inspect this Box in Upstash before deleting it. CodeDen could not verify a safe handoff.",
    outdated: "This Box runs an earlier version. Delete it to free capacity for a new runner.",
    confirm:
      "Permanently delete the whole Box, including remaining files and its sign-in? Server backups stay available.",
    delete: "Delete permanently",
    deleteBox: "Delete Box…",
  },
  unknown: "{{count}} unverified resources kept",
  aria: {
    scope: "Project and backend",
    state: "Workspace state",
    sort: "Sort workspaces",
  },
  filter: {
    allProjects: "All projects",
    live: "On disk",
    ready: "Ready to release",
    protected: "Protected",
    saved: "Saved",
    all: "All",
    size: "Largest",
    time: "Oldest",
    reason: "Reason",
  },
  freeVerified: "Free verified space ({{count}})",
  noMatch: "No workspaces match this view.",
  showMore: "Show more",
  recent: {
    title: "Recent releases",
    description: "The last ten released workspaces that have not been restored.",
    backup: "Git backup · ",
  },
  row: {
    noBranch: "No branch",
    copyBranch: "Copy branch",
    branchCopied: "Branch copied",
    signIn: "Sign in to Codex on {{name}}",
    signInHelp:
      "In the Upstash Console, open this Box and select Terminal. Run the command below and follow the OpenAI link. Keep the code private. This task starts automatically after sign-in.",
    commandCopied: "Command copied",
    copyCommand: "Copy sign-in command",
    eligible: " · Eligible {{at}}",
    history: "Cleanup history",
    inspect: "Inspect changes",
    pathCopied: "Path copied",
    copyPath: "Copy path",
  },
  preview: {
    restoreBox:
      "Create a new Upstash Box and restore the saved Git checkout. Cloud charges may apply. CodeDen keeps this conversation. The provider starts a fresh session.",
    cancel: "Cancel",
    working: "Working…",
  },
  policy: {
    fields: {
      afterDays: "Release clean workspaces after inactivity (days)",
      mergedMinutes: "Grace period after merge (minutes)",
      budgetGiB: "Local workspace budget (GiB)",
      reserveGiB: "Free disk reserve (GiB)",
      idleMinutes: "Pause idle runners after (minutes)",
      maxRunners: "Concurrent runners per backend",
      poolSize: "Boxes per project, provider and pool",
      maxRetained: "Retained runners per backend",
      hourlyUsd: "Estimated Box cost per hour (USD)",
      monthlyUsd: "Monthly Box limit for new starts (USD, zero disables)",
    },
    title: "Retention and execution",
    description:
      "CodeDen checks every five minutes. Open pull requests keep their branches. Pinned or uncertain work stays on disk.",
    cleanup: "Release inactive workspaces",
    cleanupHelp: "Archiving still attempts an immediate safe release.",
    retire: "Retire merged local branches",
    retireHelp:
      "After {{days}} days, only CodeDen-created branches with a verified recovery reference qualify.",
    deviceLogin: "Allow device sign-in on a private Box",
    deviceLoginHelp:
      "For manually started Codex tasks without a delegated key. Use Sign in in the task or under Private Boxes. The login remains on that Box until logout or deletion. Anyone with Box access can use it. Each new Box needs its own sign-in.",
    backups: "Back up and delete clean factory Boxes",
    backupsHelp:
      "With cleanup enabled, archive finished factory tasks to the server and delete their Box after a verified restore rehearsal. Files outside Git and provider sessions are lost. Other idle Boxes pause and keep their disks.",
    remoteOnly: "Require a runner for all roles",
    remoteOnlyHelp:
      "Applies to the orchestrator, project managers and agents. Existing tasks on other backends cannot run. Configure provider credentials on the server. Cloud usage may incur charges.",
    backend: "Required backend",
    defaults: "Project defaults",
  },
} as const;
