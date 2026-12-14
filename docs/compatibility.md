# 安装与兼容性 / Installation and compatibility

[简体中文](../README.md) · [English](../README.en.md)

## 安装 / Install

从 [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases) 下载 `dsh-disconnect-relay-0.3.9.tgz`。使用已安装的 DSH CLI，把示例路径换成安装包的绝对路径。

Download `dsh-disconnect-relay-0.3.9.tgz` from Releases and replace the example path with the absolute path to the downloaded package.

**DSH Web**

```bash
dsh plugin --profile web add "file:/path/to/dsh-disconnect-relay-0.3.9.tgz"
```

**Windows 桌面版 / Windows Desktop**

先退出 DSH，再用桌面版随附的 `dsh.cmd` 安装到 `desktop` 配置。实际 CLI 路径随桌面版的安装目录变化。Quit DSH first, then run the bundled CLI against the desktop profile. Adjust both paths before running this PowerShell example.

```powershell
& "C:\path\to\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "file:C:/Downloads/dsh-disconnect-relay-0.3.9.tgz"
```

## v0.3.9 测试范围 / Tested configurations

| DSH | 验证内容 / Checks |
| --- | --- |
| Web `0.2.2-rc.5`、`0.3.0-rc.1` | 安装、诊断超时后重试、简要报告下载、列表刷新失败后的保留与恢复。 / Install, diagnostic retry, partial report download, and list retention and recovery. |
| Windows Desktop `0.2.2-rc.5` | 隔离配置验证桌面转发与诊断重试；合装 `dsh-codex-subscription@3.3.0` 和 `dsh-plugin-subscriptions@0.10.0` 时能读取来源。 / Desktop forwarding and diagnostic retry in an isolated profile; source listing with the two named subscription plugins loaded. |
| Web `0.2.3-alpha.4`、`0.3.0-alpha.1` | 两版均安装并启动；设置、来源、模板、诊断四个接口和未授权访问检查各通过 5 项。浏览器流程尚未完整跑通。 / Both installed and started; five checks per version passed for settings, sources, templates, diagnostics and unauthenticated access. Full browser flows remain unverified. |

另在 Colab Linux（Node.js `22.23.5`、T4 实例）通过 42 项单元测试。这部分未启动 DSH 宿主，测试本身在 CPU 上执行。

Colab Linux passed 42 unit tests on Node.js `22.23.5` in a T4 runtime. These CPU tests did not start a DSH host.

使用模拟模型接口测试，没有用真实订阅账号或付费 API。模板是面向模型系列的预设，不是各款模型的接力效果测评。

Tests used simulated model endpoints, not live subscription accounts or paid APIs. The template list describes the presets included, not benchmark results for individual models.

## 插件混装 / Co-installation

断线接力与上下文管理、聊天导入、插件市场、订阅接入等插件一同安装时，未发现安装冲突。

No installation conflicts were found when Disconnect Relay was installed alongside plugins for context management, chat import, the plugin marketplace, and subscription integration.

DSH Web `0.3.0-rc.1` 混装后，模型请求失败时，输入框旁正常显示接力入口和重试倒计时。如果页面弹出账单兼容性提示，先关闭提示，再打开接力卡。

In the mixed setup on DSH Web `0.3.0-rc.1`, the relay button and retry countdown appeared after a model request failed. If the billing compatibility dialog opens, dismiss it before opening the relay card.

## 诊断报告 / Diagnostic reports

如果第一次读取诊断超时，插件会重试一次。后端仍不可用时，可下载简要报告；报告会标明缺少运行环境与近期故障记录。

If the first diagnostic request times out, Relay retries once. If the backend is still unavailable, you can download a partial report that marks runtime information and recent events as unavailable.
