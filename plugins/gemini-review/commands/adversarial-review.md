---
description: Run an adversarial Gemini review that tries to break the change
argument-hint: '[--model pro|flash] [--base <ref>] [--scope auto|working-tree|branch] [--files <glob>] [--dirs <paths>]'
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Bash(node:*), Bash(git:*)
---

Run an adversarial Gemini review -- Gemini actively tries to find reasons the change should not ship.

Raw slash-command arguments:
`$ARGUMENTS`

## Instructions

This command is review-only. Do not fix issues or apply patches.

1. Check that GEMINI_API_KEY is set in the environment. If not, tell the user to run `/gemini:setup`.

2. Parse arguments:
   - `--files` / `--dirs` for file-based review (full content, not diff)
   - `--model pro|flash` for model selection (default: pro for adversarial)
   - `--base` / `--scope` for diff-based review

3. Run the adversarial review:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-review.mjs" --mode adversarial $ARGUMENTS
```

4. Parse the JSON output and present the results:
   - Show the model used and verdict with emphasis (adversarial -- needs-attention is expected)
   - Show the summary
   - For each finding: severity, file, lines, title, body, recommendation, confidence
   - Highlight critical and high severity findings

5. Frame the output as adversarial:
   - "Gemini adversarial review (MODEL) found N issues"
   - Emphasize this review is intentionally aggressive
   - Low-confidence findings (<0.7) should be flagged as "speculative"
