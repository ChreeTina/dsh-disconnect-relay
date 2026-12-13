# DSH Disconnect Relay

[简体中文](README.md) · [Installation and compatibility](docs/compatibility.md)

When a request fails halfway through a task, you can let DSH retry with the counts and delays you set, or hand the work in progress to another model in the same conversation.

## After a failed request

If you hit a disconnect, timeout, rate limit, or quota limit and would rather not wait, open **断线接力** beside the message box. Pick a model and select **换模型继续** (Switch and continue). If you don’t confirm the switch, any scheduled retry runs as planned.

The new model starts a fresh turn in the same conversation and checks which actions completed and which still need verification. The first handoff turn is read-only. File changes and commands can resume on a later turn.

> The quota lookup tool is unavailable on the first handoff turn. The on-screen quota display still works.

## Settings

- **Handoff model list:** In **常用来源**, choose the API, gateway, or subscription sources you want to see first. The rest stay available in a collapsed list. If a refresh fails, Settings keeps the last list it could load.
- **Automatic retries:** Set separate retry counts and delays for temporary failures and exhausted quotas. By default, Relay follows the retry policy from DSH or your subscription plugin.
- **Relay button:** Set how long the prompt stays open, or hide the button when idle. It still appears after a failure that supports handoff.

## Handoff prompts

The generic template is the default. Presets are available for GPT/Codex, Claude, DeepSeek, Gemini, Grok, Kimi, MiMo, GLM, Qwen, Doubao, and MiniMax. (You can also match templates by model name.)

In **Settings → 断线接力 → 高级：接力提示词**, view, edit, preview, or restore a preset, or write your own. Relay combines the prompt and the previous turn’s tool records locally, without an extra model call. The result depends on the model taking over and may differ from what the original model would have produced.

## Reporting a problem

Use **支持诊断** to copy or download a report and attach it to a GitHub issue (reports omit accounts, keys, conversations, prompts, and file paths).
