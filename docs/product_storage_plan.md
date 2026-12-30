# 成品牌谱存储改造待办

目标：让大模型能直接理解和调试 `products/` 中的成品牌谱，不需要在脑中模拟命令式脚本。

## 现状问题

- `products/` 下的 `.js` 脚本是命令序列，手牌、牌山、巡目和点数都是隐式运行时状态。
- 演示意图只出现在注释或文件名里。
- 牌山编码（如 `'YYYYYD…'`）和省略参数的命令依赖实现细节。
- 出错只能整段重跑，没有中间状态可对照。

## 方案：三层存储

| 层 | 文件 | 来源 | 用途 |
| --- | --- | --- | --- |
| 意图层 | `*.scene.json` | 手写或大模型起草，经验证器核对 | 描述想要什么，含 `intent` 自然语言说明 |
| 展开层 | `*.trace.jsonl` | 编译器或脚本执行生成，不手改 | 每行一个动作及执行后状态摘要，供阅读和调试 |
| 成品层 | 牌谱 JSON | 由展开层编码生成 | 只给客户端用 |

展开层每行示例：

```json
{"step":12,"round":"东1-0","seat":1,"op":"discard","tile":"8s","riichi":false,"hand":"19m19p19s1234567z","river":["1m","8s"],"wall_left":57,"scores":[35000,35000,35000]}
```

局边界和结算单独成行，番种同时给出 ID 和名称。

## 待办

- [x] 定义 trace JSONL 格式并写进文档。见 [product_trace_format.md](product_trace_format.md)。
- [x] 编写转换脚本：用离线核心执行每个 `.js` 脚本，输出 trace。`tools/product_trace.mjs`，展开逻辑在 `tools/lib/product_trace.mjs`。
- [x] 为全部成品生成 trace，记录执行失败的脚本。201 份全部成功，无重放偏差。trace 合计约 5 MiB，属生成物，写入已忽略的 `tools/.local/traces/`；提交的是 `products/trace_index.json` 中的摘要与 SHA-256。
- [x] 在独立索引 `products/trace_index.json` 中为每个牌谱补充局数、役种、特殊规则、结局和特征标签。`manifest.json` 仅为新增成品补充登记，不改变既有条目。
  - 已完成：索引重写会保留已有人工字段，并为缺少人工内容的条目自动生成中文示范意图、人数/规则/动作/结局标签。201 个条目均有非空 `intent`，标签包含上游目录和机械特征。后续人工润色仍可覆盖自动文本。
- [ ] 为可表达的成品起草意图层 `*.scene.json`，并验证其编译结果与原 trace 一致。部分完成：
  - `products/scenes/4p_sanjia_liuman.scene.json`（`4P/三家流满.js`）逐行一致。原先场景编译器把活牌山上限写成 70 张（应为 69），已修正。
  - 其余成品多为多局、三麻、活动场、多人和牌或依赖 `randomPaishan` 编码，当前仅完成其中一份；场景格式已支持三麻、多局（`rounds`）、多人和牌与主要活动场动作，其余成品可按需继续补充。场景格式已接受 `intent`、`title`、`description` 和 `display` 字段（需 `synthetic` 或 `display` 模式），外层元数据仍用于 `source`、`compare` 和 `known_divergence`。
- [x] CI 一致性检查：`tools/tests/product_trace.test.mjs` 检查索引与清单逐项对应、抽样 6 份重新生成比对 SHA-256、意图层场景比对。全量检查用 `node tools/product_trace.mjs --check --full`（约 7 秒）。
- [x] 文档化调试闭环。见 [product_trace_format.md](product_trace_format.md#调试闭环)。

原始 `.js` 按清单保留作为上游来源，不删除。
