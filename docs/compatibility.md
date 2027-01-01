# 安装与兼容性 / Installation and compatibility

[简体中文](../README.md) · [English](../README.en.md)

## 安装 / Installation

从 [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases) 下载 `dsh-disconnect-relay-0.3.15.tgz`。

Download `dsh-disconnect-relay-0.3.15.tgz` from GitHub Releases.

### DSH Web

使用 DSH CLI 安装，将示例路径替换为安装包的实际路径。

Install with the DSH CLI, replacing the example path with the actual package path.

```bash
dsh plugin --profile web add "file:/path/to/dsh-disconnect-relay-0.3.15.tgz"
```

### Windows 桌面版 / Windows Desktop

打开「添加插件 → 安装第三方插件」，在「包名或地址」中填入安装包地址，例如 `file:C:/Downloads/dsh-disconnect-relay-0.3.15.tgz`。

Open Add Plugin → Install third-party plugin, and enter the local package address, for example `file:C:/Downloads/dsh-disconnect-relay-0.3.15.tgz`.

## 支持版本 / Supported versions

| 平台 / Platform | DSH 版本 / Versions |
| --- | --- |
| Web | `0.2.2-rc.1`–`rc.5`、`0.2.3-alpha.2`–`alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.5`、`0.4.0-rc.1`–`rc.2` |
| Windows Desktop | `0.2.2-rc.1`–`rc.5`、`0.2.3-alpha.2`–`alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.5`、`0.4.0-rc.1`–`rc.2` |

## 测试记录 / Test results

### v0.3.15

| 平台 / Platform | DSH | 结果 / Result |
| --- | --- | --- |
| Web | `0.4.0-rc.1`、`0.4.0-rc.2` | 单装 20/20 / Standalone 20/20 |
| Windows Desktop | `0.4.0-rc.1`、`0.4.0-rc.2` | RC1 单装、RC2 单装及九插件混装全部通过 / RC1 standalone, RC2 standalone and nine-plugin mixed passed |
| 单元测试 / Unit tests | — | 77/77 |

[Windows CI 测试记录 / Windows CI results](https://github.com/ChreeTina/dsh-disconnect-relay/actions/runs/52657392976) · [正式发布包验证 / Release package verification](https://github.com/ChreeTina/dsh-disconnect-relay/releases/tag/v0.3.15)

### v0.3.14

| 测试版本 / Build | 平台 / Platform | DSH | 结果 / Result |
| --- | --- | --- | --- |
| 0.3.14-rc.1 | Web | `0.3.0-rc.1`–`rc.5`、`0.3.0-alpha.1`、`0.2.3-alpha.4`、`0.2.2-rc.5`、`0.4.0-rc.1` | 78/78（含 0.4 单装、九插件混装与重试、停止专项 / Including standalone, nine-plugin mixed, retry and stop checks on 0.4） |
| 0.3.14-rc.1 | Windows Desktop | `0.3.0-rc.5`、`0.4.0-rc.1` | 四组单装、混装测试通过 / All four standalone and mixed jobs passed |
| 0.3.14-rc.1 | 单元测试 / Unit tests | — | 77/77 |

[Windows CI 测试记录 / Windows CI results](https://github.com/ChreeTina/dsh-disconnect-relay/actions/runs/52415329998) · [正式发布包验证 / Release package verification](https://github.com/ChreeTina/dsh-disconnect-relay/releases/tag/v0.3.14)

### v0.3.13

| 测试版本 / Build | 平台 / Platform | DSH | 结果 / Result |
| --- | --- | --- | --- |
| rc.3 | Web | `0.3.0-rc.1`–`rc.5`、`0.3.0-alpha.1`、`0.2.3-alpha.4`、`0.2.2-rc.5` | 65/65 |
| rc.3 | Windows Desktop | `0.3.0-rc.5` | 单装及九插件混装，26/26 / Standalone and with nine community plugins, 26/26 |
| rc.3 | 单元测试 / Unit tests | — | 77/77 |
| v0.3.13 | Web | `0.3.0-rc.5` | 发布包实装及接力验证通过 / Published package installation and handoff passed |
| v0.3.13 | 单元测试 / Unit tests | — | 77/77 |

[Windows CI 测试记录 / Windows CI results](https://github.com/ChreeTina/dsh-disconnect-relay/actions/runs/52146909560)

Web 与 Windows 回归使用本地模拟服务商。rc.2 另使用 DeepSeek Flash 官方 API 完成了读取、核对、写入和回读的接力测试，未追加用户指令。

Web and Windows regression tests used local simulated providers. A separate test on rc.2 with the official DeepSeek Flash API completed a read, verification, write and read-back in one handoff turn.

### v0.3.12

| 平台 / Platform | DSH | 测试内容 / Checks |
| --- | --- | --- |
| Web | `0.3.0-rc.5` | 单装、混装、换模接力、停止生成 / Standalone and mixed installs, handoff and stop |
| Windows Desktop | `0.3.0-rc.5` | 正式安装包，单装及九插件混装，换模接力、继续等待、停止生成 / Official installer, standalone and nine-plugin mixed installs, handoff, wait and stop |

### v0.3.11

| 平台 / Platform | DSH | 测试内容 / Checks |
| --- | --- | --- |
| Web | `0.2.2-rc.1`–`rc.5`、`0.2.3-alpha.2`–`alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.4` | 单装及混装接力 / Standalone and mixed handoff |
| Windows Desktop | `0.2.2-rc.1`–`rc.5`、`0.2.3-alpha.2`–`alpha.4`、`0.3.0-alpha.1`、`0.3.0-rc.1`–`rc.4` | 混装接力 / Mixed handoff |

## 插件混装 / Co-installation

混装测试覆盖上下文管理、聊天导入、插件市场和订阅接入等社区插件。若同时安装多个重试插件，建议每个来源只在一个插件中设置重试次数及间隔。

Mixed tests cover community plugins for context management, chat import, the plugin marketplace and subscription integration. If you use multiple retry plugins, configure each provider's retry settings in just one of them.
