# 07｜Runnable：把 AI 流程写成可组合的数据管道

> Runnable 是 LangChain 的统一执行接口。Prompt、Model、Parser、Retriever，以及你封装的普通函数，都可以像前端数据流算子一样组合成 Chain。

## 从命令式代码到声明式管道

`before.mjs` 手动做三步：格式化 Prompt → 调模型 → 解析输出；`runnable.mjs` 把它组合成：

```js
const chain = promptTemplate.pipe(model).pipe(outputParser);
const result = await chain.invoke(input);
```

![从命令式代码到声明式管道](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

重点不是少写几行，而是每个节点都遵守统一协议，可统一 `invoke`、`batch`、`stream`、重试、fallback、配置、Tracing 和测试。

## Demo 地图

| 文件 | Runnable | 作用 |
|---|---|---|
| `before.mjs` / `runnable.mjs` | `pipe`、`RunnableSequence` | 比较手写步骤与组合 Chain |
| `RunnableLambda.mjs` | `RunnableLambda` | 普通函数适配为节点 |
| `RunnableMap.mjs` | `RunnableMap` | 同一输入并行计算多个字段 |
| `RunnablePassthrough.mjs` | `RunnablePassthrough.assign` | 保留原状态并添加字段 |
| `RunnablePick.mjs` | `RunnablePick` | 只选择需要的字段 |
| `RunnableBranch.mjs` | `RunnableBranch` | 按条件选择第一个匹配分支 |
| `RouterRunnable.mjs` | `RouterRunnable` | 按明确 key 路由 |
| `RunnableEach.mjs` | `RunnableEach` | 对数组每项应用同一节点 |
| `RunnableWithRetry.mjs` | `withRetry` | 暂时性失败重试 |
| `RunnableWithFallbacks.mjs` | 空文件 | 计划学习主链失败后的替代链 |
| `RunnableWithMessageHistory.mjs` | 会话包装 | 按 session 注入和保存历史 |
| `cases/ebooks-reader-rag.mjs` | Runnable RAG | 检索、构建 context、生成 |
| `cases/mcp-test.mjs` | Runnable Agent Step | 状态扩展、分支、Tool 执行 |

## 1. Runnable 的通用调用方式

| 方法 | 输入/输出 | 适用 |
|---|---|---|
| `invoke(input, config?)` | 单输入 → 单输出 | 普通请求 |
| `batch(inputs, config?)` | 多输入 → 多输出 | 独立任务批处理 |
| `stream(input, config?)` | 异步 chunk 流 | 实时 UI |
| `streamEvents(...)` | 节点生命周期事件 | 进度、Tracing、自定义事件 |
| `pipe(next)` | 新 Runnable | 串联节点 |
| `withRetry()` | 包装后的 Runnable | 可重试的暂时性错误 |
| `withFallbacks()` | 包装后的 Runnable | 主实现失败时替代实现 |

配置里常见 `maxConcurrency`、`tags`、`metadata`、`signal` 等。数据流节点最好是可测试的小函数；副作用节点要明确命名、幂等和可审计。

## 2. `RunnableLambda`：适配层

```js
const normalize = RunnableLambda.from((input) => ({
  ...input,
  question: input.question.trim(),
}));
```

适合格式转换、调用现有函数、构造 Prompt 输入和包装 SDK。不要把一个巨大的 Agent 全塞进一个 Lambda，否则组合、观测和重试粒度又退回命令式黑盒。

## 3. 串行、并行与状态扩展

### Sequence：前一个输出必须匹配后一个输入

![Sequence：前一个输出必须匹配后一个输入](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

Chain 最常见 bug 是节点间形状不匹配。建议为每个边写出形状：`{question,k} → {question,retrievedContent} → {question,context} → PromptValue → AIMessage → string`。

### Map：扇出并汇总

![Map：扇出并汇总](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

各分支逻辑独立时可并行，但要设置并发上限；多个 LLM/Embedding 请求会同时消耗配额。

### Passthrough / assign：不可变地扩展状态

`RunnablePassthrough.assign({ response: llmChain })` 类似：

```js
const nextState = { ...state, response: await llmChain.invoke(state) };
```

这是构造 Agent 状态机最实用的模式：保留 `messages/tools`，逐步添加 `response/toolMessages/done/final`。注意同名 key 会被覆盖，且大对象在每步复制/Tracing 中有成本。

### Pick：收窄接口

在进入下一个节点前只保留必要字段，减少耦合和敏感信息传播。它像 TypeScript 的 `Pick<T, K>`，但发生在运行时数据上。

## 4. Branch 与 Router

### Branch：按条件从上到下匹配

![Branch：按条件从上到下匹配](./diagrams/diagram-04.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-04.mmd)</sub>

顺序就是优先级。本 demo 输入 `4` 同时是正数和偶数，但会先走 positive；如果想让 even 优先，必须调整顺序或让条件互斥。

### Router：调用者已明确路由 key

适合前置分类器或业务规则已经产出 `{ key, input }`。未知 key 要有显式错误或 fallback，不能静默返回错路由。

## 5. Each、Batch 和并发

`RunnableEach` 是把一个 Runnable 应用于数组每项；`batch` 是 Runnable 通用的多输入接口。二者都可能并发触发下游调用，应配置 `maxConcurrency`，同时考虑供应商 rate limit、顺序要求与部分失败策略。

## 6. Retry 与 Fallback 的边界

![6. Retry 与 Fallback 的边界](./diagrams/diagram-05.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-05.mmd)</sub>

- Retry 适合超时、限流、短暂网络错误；不适合 schema 永久错误、鉴权失败、内容违规。
- 有副作用的工具重试必须幂等，否则可能重复扣款、发邮件或写多份数据。
- 使用指数退避和 jitter，限制总尝试次数与总截止时间。
- Fallback 可以是备用模型、简化链、缓存答案或明确降级文案；输出形状必须与主链兼容。
- `RunnableWithFallbacks.mjs` 当前为空，可作为练习：主 Lambda 固定抛错，备用 Lambda 返回同类型结果。

## 7. Message History 包装

![7. Message History 包装](./diagrams/diagram-06.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-06.mmd)</sub>

`inputMessagesKey` 和 `historyMessagesKey` 必须与内部 Prompt 的变量一致。本 demo 的 Map 只存在内存，重启会丢；生产使用持久化 checkpointer/store，并隔离租户和 session。

当前 LangChain v1 的新 Agent 体系更倾向通过 LangGraph checkpointer 管理 thread 状态；`RunnableWithMessageHistory` 仍有助于理解和包装普通 Chain。

## 8. Runnable 版 RAG：先画数据形状

```text
{ question, k }
  → milvusSearch
{ question, retrievedContent }
  → buildPromptInput
{ hasContext, question, context }
  → PromptTemplate
PromptValue → Model → StringOutputParser → string
```

`cases/ebooks-reader-rag.mjs` 的无结果分支有逻辑问题：虽然构造了 `fallback/noContext`，后续仍无条件进入 `promptTemplate → model`，所以固定 fallback 不会直接成为最终输出。应使用 `RunnableBranch`：无 context 直接返回 fallback；有 context 才进入生成链。

## 9. Runnable 版 Agent Step

`cases/mcp-test.mjs` 把“一轮 Agent”表示为 Runnable：

![9. Runnable 版 Agent Step](./diagrams/diagram-07.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-07.mmd)</sub>

这是从手写 while 循环迈向图状态机的桥梁。还需补充：未找到工具时生成错误 ToolMessage、工具异常处理、并行安全、超时、审批、最大迭代耗尽时抛明确错误，以及 finally 中关闭 MCP Client。

## 10. 何时继续用 Chain，何时上 LangGraph

| 场景 | 建议 |
|---|---|
| 固定的 Prompt → Model → Parser | Runnable Chain |
| 少量确定性分支/并行 | Runnable Branch/Map |
| 循环、多角色、持久状态、人工审批、可恢复执行 | LangGraph |
| 标准 ReAct 工具 Agent | LangChain `createAgent` |

Runnable 是底层组合语言；Agent 与 LangGraph 并不是替代 Runnable，而是在其上提供更完整的循环、状态和持久化。

## 11. 复习卡片

> Sequence 串行，Map 扇出，Passthrough 保留，assign 扩展，Pick 收窄，Branch 条件路由，Router 按 key 路由，Each 处理集合，Retry 处理暂时失败，Fallback 处理降级。

自测：

1. 为什么每条 Chain 边都应明确输入/输出形状？
2. `RunnableMap` 和 `RunnableSequence` 的数据流差异是什么？
3. Branch 中两个条件都为 true 时会怎样？
4. 为什么有副作用的节点不能随便 `withRetry`？
5. 电子书 RAG 的无结果分支为什么没有真正短路？

## 官方资料

- [LangChain Reference：RunnableSequence](https://reference.langchain.com/javascript/langchain-core/runnables/RunnableSequence)
- [LangChain Reference：RunnablePassthrough](https://reference.langchain.com/javascript/langchain-core/runnables/RunnablePassthrough)
- [LangChain JS：Models 的 invoke、stream、batch](https://docs.langchain.com/oss/javascript/langchain/models)
- [LangChain JS：Event Streaming](https://docs.langchain.com/oss/javascript/langchain/event-streaming)
- [LangChain JS：Short-term memory](https://docs.langchain.com/oss/javascript/langchain/short-term-memory)
- [LangChain JS：LangChain v1 新特性](https://docs.langchain.com/oss/javascript/releases/langchain-v1)

