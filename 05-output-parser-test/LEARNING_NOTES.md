# 05｜结构化输出与 Streaming：把模型回答变成可用数据

> 对前端开发者而言，结构化输出的价值很直接：不要把模型的一大段字符串直接塞进 UI，而是得到可验证的数据，再渲染成卡片、表格、表单或写入数据库。

## 一眼看懂四层可靠性

![一眼看懂四层可靠性](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

越往右，格式通常越可靠，但任何模型输出都仍然是不可信输入。schema 校验只证明“形状正确”，不证明事实、权限和业务语义正确。

## Demo 地图

| 文件 | 主题 | 关键结论 |
|---|---|---|
| `01-normal.mjs` | Prompt 约束 JSON | 可能返回 Markdown fence，`JSON.parse` 会失败 |
| `02-json-output-parser.mjs` | `JsonOutputParser` | 能解析 JSON，但字段类型约束较弱 |
| `03-structured-output-parser.mjs` | 名称/描述结构 | 注意 schema 字段拼写 |
| `04-structured-output-parser2.mjs` | Zod 嵌套 schema | 解析并运行时验证 |
| `05-tool-call-args.mjs` | 从 `tool_calls[].args` 取结构 | Tool Call 是模型请求，不等于工具已执行 |
| `06-with-structured-output.mjs` | 高层 `withStructuredOutput` | 优先用于模型支持的结构化数据 |
| `07-stream-normal.mjs` | 文本流 | `AIMessageChunk` 逐块到达 |
| `08-stream-with-structured-output.mjs` | 结构化输出流 | 常要等对象完整后才可通过最终校验 |
| `09-stream-structured-partial.mjs` | 先流文本、结束后解析 | UI 实时显示与最终数据是两个阶段 |
| `10-stream-tool-calls-raw.mjs` | 原始 `tool_call_chunks` | 参数 JSON 会分片到达 |
| `11-stream-tool-calls-parser.mjs` | `JsonOutputToolsParser` | 累积解析部分 Tool Call |
| `12-xml-output-parser.mjs` | XML Parser | 非 JSON 格式仍需 Parser |
| `test/all-tools.mjs` | Mini Cursor 的工具集合 | 结构化参数最终会进入真实副作用 |
| `test/create-table.mjs` | 初始化 MySQL 表 | 为结构化抽取准备数据层 |
| `test/mini-cursor.mjs` | 流式预览工具参数 | 预览不能代替最终参数和审批 |
| `test/smart-import.mjs` | 自然语言抽取 → MySQL | 结构化输出的真实业务链路 |

## 1. 为什么“请返回 JSON”不够

模型可能返回：Markdown 代码块、解释文字、字段遗漏、字符串数字、尾逗号或完全不同的结构。`temperature: 0` 只能降低随机性，不能提供格式保证。

![1. 为什么“请返回 JSON”不够](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

## 2. Parser 与 `withStructuredOutput`

### Output Parser

Parser 通常做两件事：`getFormatInstructions()` 生成格式说明；`parse()`/`invoke()` 把模型输出转成目标数据。

```js
const parser = StructuredOutputParser.fromZodSchema(schema);
const prompt = `${task}\n${parser.getFormatInstructions()}`;
const message = await model.invoke(prompt);
const value = await parser.parse(message.content);
```

适合：兼容不支持结构化能力的模型、XML 等非 JSON 格式、希望直接控制文本 Prompt、或需要“先流文本，结束后统一解析”。

### `withStructuredOutput(schema)`

```js
const structuredModel = model.withStructuredOutput(schema);
const value = await structuredModel.invoke("介绍一下爱因斯坦");
```

LangChain 会根据模型/供应商能力使用函数调用、JSON Schema、JSON mode 等实现；不要假设所有模型都采用同一路径。Zod 是推荐的 schema 表达之一，并可做运行时验证。

适合：应用最终需要 JSON 对象、卡片/表格渲染、工作流节点输入、数据库前置抽取。

## 3. Zod 只验证“形状”，schema 设计决定质量

```js
const schema = z.object({
  name: z.string().min(1).describe("文本中明确出现的姓名"),
  birthYear: z.number().int().min(1800).max(2100),
  company: z.string().nullable(),
  sourceText: z.string().describe("支持该结论的原文片段"),
});
```

设计原则：

- 字段名清晰稳定，描述数据来源和含义，而不只翻译字段名。
- 用 `enum`、`nullable`、`optional`、范围和长度表达真实约束。
- “缺失”与“空字符串”不同；无法确定的信息不要让模型编造。
- 高风险抽取保留 evidence/source，便于人工复核。
- schema 不要无限嵌套；过大 schema 会消耗上下文并降低生成稳定性。

本 demo 的细节：`03-structured-output-parser.mjs` 定义了 `brith_year`，后面却读取 `birth_year`，会得到 `undefined`。结构化输出最怕字段名漂移；TypeScript 类型推导和测试能尽早发现。

## 4. Tool Calling 与结构化输出的关系

二者都可利用 schema，但语义不同：

| 能力 | 模型输出表示 | 应用下一步 |
|---|---|---|
| Tool Calling | “请调用这个工具，参数如下” | 校验权限后真正执行工具，再回传 ToolMessage |
| Structured Output | “最终答案就是这个对象” | 校验后展示/存储/进入下一节点 |

`response.tool_calls[0].args` 是调用参数，不是工具结果。用于纯抽取时可以把“虚拟工具”当传输载体，但业务代码应优先使用高层结构化输出 API；用于真实副作用时必须执行工具并回传结果。

## 5. Streaming 的真实数据形态

### 文本流

![文本流](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

必须处理：取消请求、网络中断、错误状态、空 chunk、多模态 content、最终 usage，以及 React 中避免每 token 一次重渲染（可按时间/字符批量刷新）。

### Tool Call 参数流

工具参数可能这样到达：

```text
chunk 1: name = write_file, args = "{\"filePath\":\"src/App"
chunk 2: name = "",         args = ".tsx\",\"content\":\"impor"
chunk 3: name = "",         args = "t ...\"}"
```

部分 JSON 不是可执行参数。应累积 `AIMessageChunk.concat()` 得到最终 `AIMessage`，以最终 `tool_calls` 调用工具。像 Mini Cursor 那样展示部分 `content` 只能作为预览：未完成参数可能后续改变，不能提前写文件。

### 结构化数据为什么难以逐字段实时显示

完整 Zod 验证通常要等对象结束。可选方案：

1. 流自由文本，结束后解析成结构化对象。
2. 使用支持 partial JSON 的累计 Parser，在 UI 中把字段标为“生成中”，最终再完整校验。
3. 改为事件流：模型/工作流逐条输出已完成的领域事件，而不是一个超大 JSON。

## 6. 自然语言入库不是一步完成

`test/smart-import.mjs` 展示“文本 → schema → MySQL”，但生产链路应是：

![6. 自然语言入库不是一步完成](./diagrams/diagram-04.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-04.mmd)</sub>

- “30 出头”推算生日是推测，不能伪装成精确事实；应保存 `estimated` 或允许 null。
- 手机号、微信号属于个人信息，需最小权限与合规处理。
- LLM 输出不能决定数据库名、表名和 SQL 结构。
- demo 中 `connection.query('USE hello')` 没有 `await`；应等待数据库切换完成或直接在连接配置里指定 database。
- 写库应使用参数化查询、事务、唯一性规则和幂等键。

## 7. 错误处理策略

| 错误 | 应对 |
|---|---|
| JSON 不完整 | 只在流结束后最终解析，或用 partial parser |
| schema 不匹配 | 将精简的验证错误反馈给模型有限次修复 |
| 事实不确定 | 返回 null/unknown + evidence，不强行补齐 |
| 工具调用多个 | 按 ID 独立累积、验证和执行 |
| 模型不支持指定方法 | 换 provider 方法或回退 Parser，不静默假装成功 |
| 解析成功但业务危险 | 独立权限、业务校验、人工审批 |

## 8. 复习卡片

> Parser 解决“把文本解析成数据”；schema 解决“数据形状”；模型结构化能力提高格式可靠性；业务校验解决“数据是否允许被使用”。这四层不能互相替代。

自测：

1. `temperature: 0` 为什么不能保证合法 JSON？
2. `tool_calls[].args` 为什么不等于工具已执行？
3. 流式 Tool Call 为什么不能看到 `filePath` 就立刻写文件？
4. Zod 校验通过为何仍不能直接写入生产数据库？
5. 什么场景更适合 Output Parser，而不是 `withStructuredOutput`？

## 官方资料

- [LangChain JS：Models——Streaming、Tool Calling、Structured Output](https://docs.langchain.com/oss/javascript/langchain/models)
- [LangChain JS：Structured output](https://docs.langchain.com/oss/javascript/langchain/structured-output)
- [LangChain Reference：Output Parsers](https://reference.langchain.com/javascript/langchain-core/output_parsers)
- [LangChain JS：Messages 与 Tool Calls](https://docs.langchain.com/oss/javascript/langchain/messages)
- [LangChain JS：Event Streaming](https://docs.langchain.com/oss/javascript/langchain/event-streaming)
