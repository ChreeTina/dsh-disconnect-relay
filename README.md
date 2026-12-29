# DSH 断线接力

[English](README.en.md) · [安装与兼容性](docs/compatibility.md) · [下载插件](https://github.com/ChreeTina/dsh-disconnect-relay/releases/latest)

项目做到一半，模型突然断线或者额度用完了。直接换一个模型虽然也能继续，但新的模型不一定能接上原来的进展，甚至可能重新尝试之前已经排除的方案。

断线接力会在换模时补充接力提示词和上一轮的操作记录，让新模型先核对之前的工作，尽量按照已经定好的方案继续。

## 演示视频

https://github.com/user-attachments/assets/f69b9578-2b06-4774-96dc-a7b99329f610

[DSH 社区展示帖](https://github.com/deepseek-ai/deepseek-harness/discussions/16743)

## 界面实拍

![接力卡](https://raw.githubusercontent.com/ChreeTina/dsh-disconnect-relay/v0.3.14/docs/screenshots/relay-card.png)

![设置页](https://raw.githubusercontent.com/ChreeTina/dsh-disconnect-relay/v0.3.14/docs/screenshots/relay-settings.png)

## 安装

在 DSH 插件市场搜索「断线接力」或 `dsh-disconnect-relay`，也可以从 [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases) 下载插件安装包。

支持 DSH Web 和 Windows 桌面版。安装步骤与支持版本见[安装与兼容性](docs/compatibility.md)。

### 交给 Agent 安装

如果你的 AI 可以操作本机，复制下面这段话交给它即可：

```text
请在这台电脑上安装 DSH 断线接力插件：https://github.com/ChreeTina/dsh-disconnect-relay

识别我正在使用的 DSH 版本和平台，按仓库中的安装说明安装最新兼容版本，并确认插件已成功启用。保留现有对话、设置和其他插件。
```

## 使用方法

遇到断网、超时、限流或额度用完时，在输入框旁打开「断线接力」，可选择继续等待、重试当前模型或换模型继续。

选择新的模型后，点击「换模型继续」，即可在原会话接力。

### 核对后等待指令

插件默认开启「核对后等待指令」功能。接力后的第一轮对话中，新模型只会核对前文和当前工作状态，不会直接执行修改操作。核对完成后，新模型会向你汇报当前进度，并给出建议的后续安排，由你决定下一步怎么做。

如果希望新模型核对完成后直接接着做，取消勾选即可。至于采用哪种方式，完全由你选择。

## 设置

在「设置 → 断线接力」中，可以调整以下功能：

- **常用来源**：将常用的 API、中转或订阅来源置顶，其他来源折叠显示。
- **自动重试**：默认沿用 DSH 或订阅插件的重试设置。临时失败和额度用完的重试次数、间隔可以分别设置。
- **核对后等待指令**：可调整默认状态，也可在每次换模时单独选择。
- **接力入口**：可调整提示展开时间，或隐藏空闲时的入口。

## 接力提示词

插件内置通用模板，以及 GPT/Codex、Claude、DeepSeek、Gemini、Grok、Kimi、MiMo、GLM、Qwen、豆包和 MiniMax 等模型的预设，支持按模型名称自动匹配。

在「设置 → 断线接力 → 高级：接力提示词」中，可以查看、编辑、预览、恢复预设，也可以新建自定义模板。

## 反馈问题

遇到问题，欢迎在 [GitHub Issues](https://github.com/ChreeTina/dsh-disconnect-relay/issues) 反馈。可以通过「支持诊断」复制或下载诊断报告，报告不包含账号、密钥、对话、提示词或文件路径。
