# WIS JavaScript 模块导航

从 [当前开发基线](../AGENT_CONTEXT.md) 确定版本。这里列出定位入口，完整加载顺序见 [index.html](../index.html)。[script-manifest.json](script-manifest.json) 由工具生成。源文件存在不代表主页面或某个 Worker 已加载它。

| 项目 | 当前值 | 说明 |
| --- | --- | --- |
| schemaVersion | `76` | 基础配置，按内容选用的文件版本见下文 |
| 命名空间 | `window.WIS` | [初始化](core/namespace.js) |
| 启动 | [game.js](../game.js) | 启动检查、会话、载入与 UI 连接 |

## 从症状定位

[神秘学体系](../docs/mystic.md) 在 `cultivation/mystic*.js` 中分开处理原理、研究、世界书、挑战、自动化、存档和注册。操作入口见 [ui/mystic.js](ui/mystic.js)，图鉴见 [ui/mystic-guide.js](ui/mystic-guide.js)。

[职业者体系](../docs/adventurer.md) 使用 `cultivation/adventurer*.js` 处理配置、只读模型、动作与注册适配，界面见 [ui/adventurer.js](ui/adventurer.js)。

[科幻体系](../docs/science.md) 的数值配置、报价、状态、动作与注册适配集中在 `cultivation/science*.js`。页面控件见 [ui/science.js](ui/science.js)。

| 问题 | 先读 | 继续追踪 |
| --- | --- | --- |
| 页面启动、版本或缓存错误 | [构建标识](core/build-config.js)、[配置](core/config.js) | [装配与发布](../docs/release.md) |
| 保存失败、进度抢救、诊断复制 | [应急导出](ui/save-rescue.js)、[文件](core/save.js) | [活动槽](simulation/session-store.js)、[会话](simulation/session-client.js) |
| 点击无反馈、展示滞后 | [app](ui/app.js)、[action-view](ui/action-view.js)、[dialog](ui/dialog.js) | [session-client](simulation/session-client.js)、[session-actions](simulation/session-actions.js) |
| 卡片链接、资源收支、跨页返回 | [reading](ui/reading.js)、[dialog](ui/dialog.js)、[source-preview](ui/source-preview.js) | [玩家详情回归](../tests/player-details-browser.test.cjs) |
| 顶部目标、挑战摘要与突破定位 | [progress-goal](ui/progress-goal.js)、[app](ui/app.js)、[reading](ui/reading.js) | [目标判断](../tests/progress-goal.test.cjs)、[实际跳转](../tests/progress-goal-browser.test.cjs) |
| 操作列、标题链接、分组计数与主题 | [app](ui/app.js)、[cards](ui/cards.js)、[样式](../styles.css) | [阅读与布局回归](../tests/reading-layout-browser.test.cjs)、[主题与触控](../tests/plain-touch-browser.test.cjs) |
| 预览、显示精度、长按 | [source-preview](ui/source-preview.js)、[format](ui/format.js)、[training-combo](ui/training-combo.js) | [架构与展示](../docs/architecture.md) |
| 资源串用、重复支付 | [registry](core/registry.js)、[resources](core/resources.js)、[领域资源](cultivation/resources.js) | [runtime](core/runtime.js)、[state](core/state.js) |
| 来源、增益、惩罚 | [sources](core/sources.js)、[effects](core/effects.js)、[penalties](core/penalties.js) | [formulas](core/formulas.js)、[integration](core/integration.js) |
| 余额、尾项、价格、批购 | [amount](core/amount.js)、[普通资源精度](core/amount-precision.js)、[小额收益累计](core/income-pool.js)、[amount-ledger](core/amount-ledger.js)、[closed-form-batch](core/closed-form-batch.js) | [数值与账本](../docs/numeric.md) |
| 高阶比较、G 与 TREE | [rank](core/rank.js)、[rank-certified-math](core/rank-certified-math.js)、[big-numbers](meta/big-numbers.js) | [closed-rank-cost](meta/closed-rank-cost.js)、[closed-rank-settlement](meta/closed-rank-settlement.js) |
| 在线积压、自动化、舍弃 | [loop](simulation/loop.js)、[step](simulation/step.js)、[production-window](simulation/production-window.js)、[automation](simulation/automation.js) | [结算规则](../docs/settlement.md) |
| 离线等待、恢复位置 | [offline](simulation/offline.js)、[fixed-segment](simulation/fixed-segment.js) | [fixed-sources](simulation/fixed-sources.js)、[checkpoint-strategy](simulation/checkpoint-strategy.js) |
| 保存、重载、挑战返回 | [save](core/save.js)、[session-store](simulation/session-store.js)、[challenges](meta/challenges.js) | [存档与恢复](../docs/save.md) |

## 玩法模块

- 战力与量级从 [scale](power/scale.js) 和 [scale-logic](power/scale-logic.js) 查起。修真见 [xiuzhen](cultivation/xiuzhen.js)。
- 仙道从 [immortal](cultivation/immortal.js) 进入 [immortal-logic](cultivation/immortal-logic.js)。探寻和天材地宝另查 [exploration-progress](cultivation/exploration-progress.js) 与 [closed-natural](cultivation/closed-natural.js)。
- 武道配置、数值、动作与显示分别查 [martial-config](cultivation/martial-config.js)、[martial-amount](cultivation/martial-amount.js)、[martial](cultivation/martial.js)、[martial-system](cultivation/martial-system.js) 与 [UI](ui/martial.js)。
- 宝物规则、库存与结算见 [treasure-rules](meta/treasure-rules.js)、[treasures](meta/treasures.js)、[treasure-ledger](meta/treasure-ledger.js)、[closed-treasures](meta/closed-treasures.js)。
- 重置与永久资格要交叉核对 [reset](core/reset.js)、[infinity](meta/infinity.js)、[high-multiverse](meta/high-multiverse.js)、[achievements](meta/achievements.js) 及挑战定义。

## 会话与 Worker

从 [session-client](simulation/session-client.js) 追踪请求，按需检查 [session-controller](simulation/session-controller.js)、[session-engine](simulation/session-engine.js)、[session-delta](simulation/session-delta.js) 和持久化确认。通信与任务失效查 [worker-client](simulation/worker-client.js) 和 [worker-protocol](simulation/worker-protocol.js)。

Worker 入口分别为 [Session](simulation/session-worker-entry.js)、[Offline](simulation/offline-worker-entry.js)、[Online Candidate](simulation/online-candidate-worker-entry.js)、[Math](simulation/math-worker-entry.js)。修改入口或共享依赖后，按 [装配检查](../TESTING.md) 核对生成物。排查源码时排除 `*-bundle.js`，验证实际交付时再检查生成物。

## 13. Save / Recovery

新版写入 sparse-v2，继续读取 sparse-v1 和历史存档。基础 schemaVersion = 76。`Save.envelope` 根据实际数据选择文件格式。挑战返回点、已付批购、分页及待连击都会影响兼容性。会话读取格式独立计算。读取顺序和验证见 [存档](../docs/save.md)。保留此节编号供已有文档检查定位。

## 14. UI 状态边界

渲染读取已确认状态，格式化使用 `UI.Format`。应用分发及原生能力分别见 [app-distribution](ui/app-distribution.js) 和 [native-platform](ui/native-platform.js)。旧模块说明见 [历史索引](../docs/history/README.md)。
