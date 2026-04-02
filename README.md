# Gemini Review Plugin for Claude Code

Use Google Gemini 3.1 Pro from inside Claude Code for multi-model code review.

Get a second opinion on your code from a different model family -- without leaving Claude Code.

## What You Get

- `/gemini:review` -- thorough code review (bugs, security, quality)
- `/gemini:adversarial-review` -- aggressive review that tries to break the change
- `/gemini:setup` -- configure your Gemini API key
- **Review gate** -- optional Stop hook that auto-reviews before session end

## Why Multi-Model Review?

Different model families catch different things. Claude is excellent at reasoning about code, but Gemini brings a different perspective -- different training data, different failure modes, different blind spots.

Running both means:
- Bugs that slip past one model get caught by the other
- Security findings are more credible when two independent models agree
- False positives are easier to filter when you can cross-reference

## Requirements

- **Gemini API key** -- get one at [Google AI Studio](https://aistudio.google.com/apikey)
- **Node.js 18+**
- **Git** (reviews are diff-based)

## Install

Add the marketplace:

```bash
/plugin marketplace add mtarcure/gemini-review-plugin
```

Install the plugin:

```bash
/plugin install gemini-review@gemini-review
```

Reload:

```bash
/reload-plugins
```

Configure:

```bash
/gemini:setup
```

Set your API key in your environment:

```bash
export GEMINI_API_KEY=your-key-here
```

Or add it to your project's `.env` file.

## Usage

### Standard Review

```bash
/gemini:review
```

Reviews staged + unstaged changes. Falls back to branch diff if working tree is clean.

### Adversarial Review

```bash
/gemini:adversarial-review
```

Gemini actively tries to find reasons the change should not ship. More aggressive than a standard review -- looks for edge cases, race conditions, auth bypass, data loss.

### Review Against a Base Branch

```bash
/gemini:review --base main --scope branch
```

### Review Specific Files

```bash
# Review all Python files
/gemini:review --files "**/*.py"

# Review specific directories
/gemini:review --dirs src,lib

# Adversarial review of smart contracts
/gemini:adversarial-review --files "contracts/**/*.sol"
```

File mode sends **full file contents** (not just diffs) to Gemini, using its 1M token context window. This is useful for security audits and architecture reviews where the diff alone doesn't tell the full story.

### Model Selection

```bash
# Deep review with Gemini 3.1 Pro (default)
/gemini:review --model pro

# Fast review with Gemini 3 Flash
/gemini:review --model flash

# Use Gemini 2.5 Pro
/gemini:review --model 2.5-pro
```

| Alias | Model | Best For |
|-------|-------|----------|
| `pro` | gemini-3.1-pro-preview | Deep analysis, security audits, complex logic |
| `flash` | gemini-3-flash-preview | Quick checks, style review, fast iteration |
| `3-pro` | gemini-3-pro-preview | Balanced depth and speed |
| `2.5-pro` | gemini-2.5-pro | Alternative perspective, proven stable |
| `2.5-flash` | gemini-2.5-flash | Fastest option, simple reviews |

Or pass any model name directly: `--model gemini-3.1-pro-preview`

### Review Gate (Auto-Review on Stop)

Enable the review gate to automatically run a Gemini review when Claude finishes work:

```bash
export GEMINI_REVIEW_GATE=1
```

When enabled, the Stop hook runs a Gemini review on working tree changes. If critical/high issues are found, it blocks the stop so Claude can address them first.

> **Warning:** The review gate adds latency and API usage to every session end. Only enable when actively monitoring.

Disable:

```bash
export GEMINI_REVIEW_GATE=0
```

## Review Output

Reviews return structured JSON with:

```json
{
  "verdict": "needs-attention",
  "summary": "Auth bypass in the session middleware allows unauthenticated access to admin routes.",
  "findings": [
    {
      "severity": "critical",
      "file": "src/middleware/auth.ts",
      "line_start": 42,
      "line_end": 48,
      "title": "Missing auth check on admin routes",
      "body": "The middleware skips authentication when...",
      "recommendation": "Add explicit auth validation before...",
      "confidence": 0.92
    }
  ]
}
```

## Pairing with Codex Plugin

For maximum coverage, combine with the [OpenAI Codex plugin](https://github.com/openai/codex-plugin-cc):

```
Claude (writes code)
  --> /codex:adversarial-review (GPT-5.4 review)
  --> /gemini:adversarial-review (Gemini 3.1 Pro review)
  --> Ship with confidence
```

Three model families. Three perspectives. One codebase.

## Configuration

| Env Variable | Description | Default |
|-------------|-------------|---------|
| `GEMINI_API_KEY` | Google AI API key (required) | -- |
| `GEMINI_REVIEW_GATE` | Enable stop hook review gate | `0` (disabled) |

### Command Arguments

| Flag | Description | Example |
|------|-------------|---------|
| `--model <name>` | Model selection (pro, flash, 2.5-pro, 2.5-flash, or full name) | `--model flash` |
| `--base <ref>` | Base branch for diff | `--base main` |
| `--scope <mode>` | Diff scope: auto, working-tree, or branch | `--scope branch` |
| `--files <glob>` | Review matching files (full content, not diff) | `--files "**/*.py"` |
| `--dirs <paths>` | Review all files in directories (comma-separated) | `--dirs src,lib` |

## Plugin Structure

```
gemini-review-plugin/
  .claude-plugin/
    marketplace.json          # Marketplace manifest
  plugins/gemini-review/
    .claude-plugin/
      plugin.json             # Plugin manifest
    commands/
      review.md               # /gemini:review command
      adversarial-review.md   # /gemini:adversarial-review command
      setup.md                # /gemini:setup command
    hooks/
      hooks.json              # Stop hook config (review gate)
    prompts/
      review.md               # Standard review system prompt
      adversarial.md          # Adversarial review system prompt
    scripts/
      gemini-review.mjs       # Core API caller (reads diff, calls Gemini, returns JSON)
      stop-review-gate.mjs    # Stop hook (auto-review gate)
```

## License

MIT

## Built By

[Mtarcure](https://github.com/mtarcure)
