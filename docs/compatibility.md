# 安装与兼容性 / Installation and compatibility

[简体中文](../README.md) · [English](../README.en.md)

## 安装 / Install

从 [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases) 下载 `dsh-disconnect-relay-0.3.12.tgz`，使用安装包的实际路径。

Download `dsh-disconnect-relay-0.3.12.tgz` from Releases and use its actual path.

**DSH Web**

```bash
dsh plugin --profile web add "file:/path/to/dsh-disconnect-relay-0.3.12.tgz"
```

**Windows 桌面版 / Windows Desktop**

打开「添加插件 → 安装第三方插件」，在「包名或地址」中填入本地安装包地址，例如 `file:C:/Downloads/dsh-disconnect-relay-0.3.12.tgz`。

Open Add Plugin → Install third-party plugin and enter the local package address, for example `file:C:/Downloads/dsh-disconnect-relay-0.3.12.tgz`.

## 已支持的历史版本（v0.3.11）/ Previously supported configurations (v0.3.11)

| 平台 / Platform | DSH | 验证内容 / Checks |
| --- | --- | --- |
| Web | `0.2.2-rc.1`–`rc.5`、`0.2.3-alpha.2`–`alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.4` | 单装、混装换模接力。 / Model handoff with and without community plugins installed. |
| Windows Desktop | `0.2.2-rc.1`–`rc.5`、`0.2.3-alpha.2`–`alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.4` | 混装换模接力。 / Model handoff with community plugins installed. |

## 新增支持（v0.3.12）/ Newly supported configuration (v0.3.12)

| 平台 / Platform | DSH | 验证内容 / Checks |
| --- | --- | --- |
| Web | `0.3.0-rc.5` | 单装、混装换模接力及停止生成。 / Handoff and stop, standalone and with community plugins. |
| Windows Desktop | `0.3.0-rc.5` | 正式安装包，单装、9 个社区插件混装，换模接力、继续等待与停止。 / Official Windows installer, standalone and with nine active community plugins; handoff, wait and stop. |

## 插件混装 / Co-installation

在上述测试范围内，与上下文管理、聊天导入、插件市场、订阅接入等功能性插件一同安装时，接力功能正常。

Model handoff worked alongside plugins for context management, chat import, the plugin marketplace, and subscription integration in the mixed configurations above.

同一来源的重试次数和间隔只在一个插件里设置，以免被其他插件覆盖。

Configure retries for each provider in only one plugin to avoid conflicting policies.

Candidate rc.2 checkpoint uses no model-supplied IDs. It requires a successful native read receipt in the immediately preceding step and a matching committed checkpoint receipt. Without these records, direct continuation remains read-only. Real model semantic correctness is not guaranteed.

Candidate rc.3 retains exact bounded host call IDs for receipt matching, including OpenAI Responses composite IDs; abnormal, ambiguous or unmatchable records remain unknown and cannot clear automatic verification. Notice display uses sanitized aliases for opaque IDs.
