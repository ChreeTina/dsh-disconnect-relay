# 安装与兼容性 / Installation and compatibility

[简体中文](../README.md) · [English](../README.en.md)

## 安装 / Install

从 [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases) 下载 `dsh-disconnect-relay-0.3.10.tgz`，使用安装包的实际路径。

Download `dsh-disconnect-relay-0.3.10.tgz` from Releases and use its actual path.

**DSH Web**

```bash
dsh plugin --profile web add "file:/path/to/dsh-disconnect-relay-0.3.10.tgz"
```

**Windows 桌面版 / Windows Desktop**

打开「添加插件 → 安装第三方插件」，在「包名或地址」中填入本地安装包地址，例如 `file:C:/Downloads/dsh-disconnect-relay-0.3.10.tgz`。

Open Add Plugin → Install third-party plugin and enter the local package address, for example `file:C:/Downloads/dsh-disconnect-relay-0.3.10.tgz`.

## v0.3.10 测试范围 / Tested configurations

| 平台 / Platform | DSH | 验证内容 / Checks |
| --- | --- | --- |
| Web | `0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.4` | 单装、混装换模接力。 / Model handoff with and without community plugins installed. |
| Windows Desktop | `0.2.2-rc.5`、`0.2.3-alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.4` | 安装、设置、来源列表、诊断及混装换模接力。 / Installation, settings, sources, diagnostics, and mixed-plugin model handoff. |

## 插件混装 / Co-installation

在上述测试范围内，与上下文管理、聊天导入、插件市场、订阅接入等功能性插件一同安装时，接力功能正常。

Model handoff worked alongside plugins for context management, chat import, the plugin marketplace, and subscription integration in the mixed configurations above.

同一来源的重试次数和间隔只在一个插件里设置，以免被其他插件覆盖。

Configure retries for each provider in only one plugin to avoid conflicting policies.
