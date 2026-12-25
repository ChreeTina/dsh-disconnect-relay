# DSH Disconnect Relay

[简体中文](README.md) · [Installation and compatibility](docs/compatibility.md)

If you lose your connection, hit a rate limit, or run out of quota, you can switch models in the same DSH chat. Instead of sending just “continue,” Disconnect Relay tells the new model what’s already done and what still needs checking so it can pick up the original plan. If you’d rather stay with the current model, you can adjust DSH’s default retry count and the delay between retries in seconds.

Supported on DSH Web and Windows Desktop: 0.2.2-rc.1 through rc.5, 0.2.3-alpha.2 through alpha.4, 0.3.0-alpha.1, and 0.3.0-rc.1 through rc.5.

## After a failed request

If you hit a disconnect, timeout, rate limit, or quota limit and would rather not wait, open **断线接力** beside the message box. Pick a model and select **换模型继续** (Switch and continue). If you don’t confirm the switch, any scheduled retry runs as planned.

The new model starts a fresh turn in the same conversation and checks which actions completed and which still need verification. The first handoff turn is read-only. File changes and commands can resume on a later turn.

> The quota lookup tool is unavailable on the first handoff turn. The on-screen quota display still works.

## Settings

- **Handoff model list:** In **常用来源**, choose the API, gateway, or subscription sources you want to see first. The rest stay available in a collapsed list. Slow model-list requests are retried automatically. If a refresh fails, Settings keeps the last list it could load.
- **Automatic retries:** Set separate retry counts and delays for temporary failures and exhausted quotas. By default, Relay follows the retry policy from DSH or your subscription plugin. Configure retries for each provider in only one plugin to avoid conflicting policies.
- **Relay button:** Set how long the prompt stays open, or hide the button when idle. It still appears after a failure that supports handoff.

## Handoff prompts

The generic template is the default. Presets are available for GPT/Codex, Claude, DeepSeek, Gemini, Grok, Kimi, MiMo, GLM, Qwen, Doubao, and MiniMax. (You can also match templates by model name.)

In **Settings → 断线接力 → 高级：接力提示词**, view, edit, preview, or restore a preset, or write your own. Relay combines the prompt and the previous turn’s tool records locally, without an extra model call. The result depends on the model taking over and may differ from what the original model would have produced.

## Reporting a problem

Use **支持诊断** to copy or download a report and attach it to a GitHub issue (reports omit accounts, keys, conversations, prompts, and file paths).
