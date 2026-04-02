---
description: Run an adversarial Gemini review that tries to break the change
argument-hint: '[--base <ref>] [--scope auto|working-tree|branch]'
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Bash(node:*), Bash(git:*)
---

Run an adversarial Gemini review -- Gemini actively tries to find reasons the change should not ship.

Raw slash-command arguments:
`$ARGUMENTS`

## Instructions

This command is review-only. Do not fix issues or apply patches.

1. Check that GEMINI_API_KEY is set in the environment. If not, tell the user to run `/gemini:setup`.

2. Run the adversarial review:
```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/gemini-review.mjs" --mode adversarial $ARGUMENTS
```

3. Parse the JSON output and present the results:
   - Show the verdict with emphasis (this is adversarial -- needs-attention is expected)
   - Show the summary
   - For each finding: severity, file, lines, title, body, recommendation, confidence
   - Format findings clearly -- highlight critical and high severity

4. Frame the output as adversarial:
   - "Gemini adversarial review found N issues"
   - Emphasize that this review is intentionally aggressive
   - Low-confidence findings should be flagged as "speculative"
