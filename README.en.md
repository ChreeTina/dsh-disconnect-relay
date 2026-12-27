# DSH Disconnect Relay

[简体中文](README.md) · [Installation and compatibility](docs/compatibility.md)

If you lose your connection, hit a rate limit, or run out of quota, you can switch models in the same DSH chat. Instead of sending just “continue,” Disconnect Relay tells the new model what’s already done and what still needs checking so it can pick up the original plan. If you’d rather stay with the current model, you can adjust DSH’s default retry count and the delay between retries in seconds.

v0.3.13 keeps the previous DSH Web and Windows Desktop compatibility range: 0.2.2-rc.1 through rc.5, 0.2.3-alpha.2 through alpha.4, 0.3.0-alpha.1, and 0.3.0-rc.1 through rc.5. See [compatibility](docs/compatibility.md) for the versions tested for this release. DSH 0.4 support is not added.

## After a failed request

If you hit a disconnect, timeout, rate limit, or quota limit and would rather not wait, open **断线接力** beside the message box. Pick a model and select **换模型继续** (Switch and continue). If you don’t confirm the switch, any scheduled retry runs as planned.

The new model starts a fresh turn in the same conversation and checks which actions completed and which still need verification. By default, it reports what it found and waits for the next user message. Uncheck **核对后等待指令** (Wait for instruction after verification) to let it continue the original task in the same turn after verification. Both modes require the user to confirm the model switch.

Direct continuation does not skip the read-only verification stage. Any further non-read-only tool work requires a successful inspection with the read tool, followed in the next model step by the Relay checkpoint called alone with an empty object. The plugin validates the actual read receipt internally, so the model need not copy opaque IDs; ordinary DSH permissions still apply. Unconfirmed potential mutations, missing evidence, or actions outside the original authorization require stopping for the user. Relay cannot guarantee the model understands the task correctly.

> The quota lookup tool is unavailable in the first handoff turn in waiting mode, or before the verification checkpoint succeeds in direct continuation mode. The on-screen quota display still works.

## Settings

- **Handoff model list:** In **常用来源**, choose the API, gateway, or subscription sources you want to see first. The rest stay available in a collapsed list. Slow model-list requests are retried automatically. If a refresh fails, Settings keeps the last list it could load.
- **Automatic retries:** Set separate retry counts and delays for temporary failures and exhausted quotas. By default, Relay follows the retry policy from DSH or your subscription plugin. Configure retries for each provider in only one plugin to avoid conflicting policies.
- **Wait for instruction after verification:** On by default. Change the default in Settings or choose individually when switching models; same-model manual retries still use the original read-only waiting flow.
- **Relay button:** Set how long the prompt stays open, or hide the button when idle. It still appears after a failure that supports handoff.

## Handoff prompts

The generic template is the default. Presets are available for GPT/Codex, Claude, DeepSeek, Gemini, Grok, Kimi, MiMo, GLM, Qwen, Doubao, and MiniMax. (You can also match templates by model name.)

In **Settings → 断线接力 → 高级：接力提示词**, view, edit, preview, or restore a preset, or write your own. Relay combines the prompt and the previous turn’s tool records locally, without opening another model session or automatically sending another user message. Verification and continuation still use normal model requests and tool steps, which consume model quota. The optional flow saves a follow-up user instruction, not necessarily tokens. The result depends on the model taking over and may differ from what the original model would have produced.

## Reporting a problem

Use **支持诊断** to copy or download a report and attach it to a GitHub issue (reports omit accounts, keys, conversations, prompts, and file paths).
