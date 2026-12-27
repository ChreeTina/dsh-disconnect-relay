# 安装与兼容性 / Installation and compatibility

[简体中文](../README.md) · [English](../README.en.md)

## 安装 / Install

从 [GitHub Releases](https://github.com/ChreeTina/dsh-disconnect-relay/releases) 下载 `dsh-disconnect-relay-0.3.13.tgz`，使用安装包的实际路径。

Download `dsh-disconnect-relay-0.3.13.tgz` from Releases and use its actual path.

**DSH Web**

```bash
dsh plugin --profile web add "file:/path/to/dsh-disconnect-relay-0.3.13.tgz"
```

**Windows 桌面版 / Windows Desktop**

打开「添加插件 → 安装第三方插件」，在「包名或地址」中填入本地安装包地址，例如 `file:C:/Downloads/dsh-disconnect-relay-0.3.13.tgz`。

Open Add Plugin → Install third-party plugin and enter the local package address, for example `file:C:/Downloads/dsh-disconnect-relay-0.3.13.tgz`.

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

## v0.3.13 验证范围 / v0.3.13 validation scope

正式包生产逻辑沿用最终候选 v0.3.13-rc.3，仅调整版本号、版本显示和文档。

The stable package retains the final v0.3.13-rc.3 candidate's production logic, with only the version, displayed version and documentation updated.

| 平台 / Platform | 实测宿主 / Tested hosts | 验证 / Result |
| --- | --- | --- |
| Web | `0.3.0-rc.1`–`rc.5`, `0.3.0-alpha.1`, `0.2.3-alpha.4`, `0.2.2-rc.5` | 候选精确包，本地模拟模型，65/65；alpha 由隔离环境验证。 / Exact candidate, local simulated models, 65/65; alpha hosts tested in isolation. |
| Windows Desktop | `0.3.0-rc.5` | 官方签名安装包、真实 Electron；单装及 9 个社区插件混装，两组 26/26。 / Signed official installer, native Electron, standalone and nine community plugins active, 26/26 across both jobs. |
| Unit | — | 77/77 |

[Windows CI 证据 / Windows CI results](https://github.com/ChreeTina/dsh-disconnect-relay/actions/runs/52146909560)

- 真实官方 DeepSeek Flash 的一次受控文件任务在较早候选 rc.2 完成：读取、空参数核对、写入、回读，同一原会话，没有第二条人工指令。rc.3 的复合 ID 安全修复使用真实宿主与本地模拟模型验证，未重新消耗真实 API；不能据此说正式包或 rc.3 已实测真实模型，也不能保证所有模型理解和执行正确。
- One controlled real DeepSeek Flash file task succeeded on the earlier rc.2 candidate: read, empty-argument checkpoint, write and read-back in the original conversation without a second user instruction. The rc.3 composite-ID safety fix was tested in real hosts with local simulated models, not another paid API call. This does not establish real-model testing for rc.3 or the stable package, nor correctness for every model.
- 无法关联的异常工具记录、未确认的副作用仍保守停止；内部回执校验不能机械证明语义理解。兼容声明沿用上一正式版，未把全部历史宿主或插件功能重新验收，不新增 DSH 0.4 支持。
- Unmatchable tool records and unconfirmed side effects still require stopping. Receipt validation cannot establish semantic understanding. The previous stable host range is retained, not every historical host or plugin function was retested, and DSH 0.4 support is not added.
