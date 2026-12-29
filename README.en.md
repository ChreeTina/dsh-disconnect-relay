# DSH Disconnect Relay

[简体中文](README.md) · [Installation and compatibility](docs/compatibility.md) · [Download](https://github.com/ChreeTina/dsh-disconnect-relay/releases/latest)

When a model disconnects or runs out of quota halfway through a task, switching models can keep the conversation going. But the new model may lose track of previous progress or revisit approaches that have already been ruled out.

Disconnect Relay passes a handoff prompt and the previous turn's tool records to the new model, helping it review the work and pick up where the original model left off.

## Demo

https://github.com/user-attachments/assets/f69b9578-2b06-4774-96dc-a7b99329f610

[DSH community showcase](https://github.com/deepseek-ai/deepseek-harness/discussions/16743)

## Interface screenshots

![Relay card](https://raw.githubusercontent.com/ChreeTina/dsh-disconnect-relay/v0.3.14/docs/screenshots/relay-card.png)

![Settings](https://raw.githubusercontent.com/ChreeTina/dsh-disconnect-relay/v0.3.14/docs/screenshots/relay-settings.png)

## Installation

Search for `dsh-disconnect-relay` (断线接力) in the DSH plugin marketplace, or download the package from [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases).

Available for DSH Web and Windows Desktop. See [Installation and compatibility](docs/compatibility.md) for instructions and supported versions.

### Install with an AI agent

If you use an AI agent that can work on your computer, copy the following prompt:

```text
Please install DSH Disconnect Relay on this computer: https://github.com/ChreeTina/dsh-disconnect-relay

Identify my current DSH version and platform, install the latest compatible release using the repository's instructions, and verify that the plugin is enabled. Keep my existing conversations, settings and other plugins.
```

## Usage

After a disconnect, timeout, rate limit or exhausted quota, open **断线接力** next to the message box. Choose whether to keep waiting, retry the current model or switch models.

Select a new model and click **换模型继续** (Switch and continue) to hand off the task in the same conversation.

### Wait for instruction after verification

This option (**核对后等待指令**) is enabled by default. In the first handoff turn, the new model reviews the conversation and the current state of the work without making changes. It then reports the progress and suggests what to do next, leaving that decision to you.

If you'd rather have the new model carry on as soon as it has checked the work, simply uncheck the option.

## Settings

Open **Settings → 断线接力** to configure:

- **Favorite sources:** Pin frequently used APIs, gateways or subscription sources. Other sources remain in a collapsed list.
- **Automatic retries:** By default, Relay follows the retry settings in DSH or your subscription plugin. You can set separate retry counts and intervals for temporary failures and exhausted quotas.
- **Wait for instruction after verification:** Change the default or choose individually when switching models.
- **Relay entry:** Set how long the prompt stays open, or hide the entry while idle.

## Handoff prompts

Relay includes a general template and presets for GPT/Codex, Claude, DeepSeek, Gemini, Grok, Kimi, MiMo, GLM, Qwen, Doubao and MiniMax. Templates can also be matched automatically by model name.

In **Settings → 断线接力 → 高级：接力提示词**, you can view, edit, preview or restore presets, and create custom templates.

## Reporting a problem

Report problems through [GitHub Issues](https://github.com/ChreeTina/dsh-disconnect-relay/issues). Use **支持诊断** to copy or download a diagnostic report that you can include with your issue. Reports omit accounts, keys, conversations, prompts and file paths.
