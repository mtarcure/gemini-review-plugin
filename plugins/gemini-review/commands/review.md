---
description: Run a Gemini code review against local git state or specific files
argument-hint: '[--model pro|flash] [--base <ref>] [--scope auto|working-tree|branch] [--files <glob>] [--dirs <paths>]'
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Bash(node:*), Bash(git:*)
---

Run a Gemini code review on the current changes or specific files/directories.

Raw slash-command arguments:
`$ARGUMENTS`

## Instructions

This command is review-only. Do not fix issues or apply patches.

1. Check that GEMINI_API_KEY is set in the environment. If not, tell the user to run `/gemini:setup`.

2. Determine what to review:
   - `--files "**/*.py"` reviews all matching files (full content, not just diff)
   - `--dirs src,lib` reviews all tracked files in those directories
   - `--base main --scope branch` reviews branch diff against main
   - Default: auto-detect (staged+unstaged changes, falling back to branch diff)

3. Determine which model to use:
   - `--model pro` uses gemini-3.1-pro-preview (deep, thorough — default)
   - `--model flash` uses gemini-3-flash (fast, good for quick checks)
   - `--model 2.5-pro` uses gemini-2.5-pro
   - Default: gemini-3.1-pro-preview

4. Run the review script:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-review.mjs" --mode review $ARGUMENTS
```

5. Parse the JSON output and present the results:
   - Show the model used and verdict (approve / needs-attention / reject)
   - Show the summary
   - For each finding: severity, file, lines, title, body, recommendation, confidence
   - Format findings clearly with file paths and line numbers

6. If the review found issues (verdict != "approve"):
   - List each finding with its severity
   - Do NOT attempt to fix anything -- just report

7. If the review passed (verdict == "approve"):
   - Report that Gemini found no material issues
