---
description: Run a Gemini 3.1 Pro code review against local git state
argument-hint: '[--base <ref>] [--scope auto|working-tree|branch]'
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Bash(node:*), Bash(git:*)
---

Run a Gemini code review on the current changes.

Raw slash-command arguments:
`$ARGUMENTS`

## Instructions

This command is review-only. Do not fix issues or apply patches.

1. Check that GEMINI_API_KEY is set in the environment. If not, tell the user to run `/gemini:setup`.

2. Determine what to review:
   - Parse `--base` and `--scope` from `$ARGUMENTS` if provided
   - Default: auto-detect (staged+unstaged changes, falling back to branch diff)

3. Run the review script:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-review.mjs" --mode review $ARGUMENTS
```

4. Parse the JSON output and present the results:
   - Show the verdict (approve / needs-attention / reject)
   - Show the summary
   - For each finding: severity, file, lines, title, body, recommendation, confidence
   - Format findings clearly with file paths and line numbers

5. If the review found issues (verdict != "approve"):
   - List each finding with its severity
   - Do NOT attempt to fix anything -- just report

6. If the review passed (verdict == "approve"):
   - Report that Gemini found no material issues
