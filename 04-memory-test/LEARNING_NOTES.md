# 04｜Memory：上下文、会话历史与长期记忆

> Memory 不是模型大脑里永久保存的信息，而是应用在每次调用前选择并注入的上下文。

## 先建立正确心智模型

![先建立正确心智模型](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

模型每次请求本质上仍是“无状态”的：应用重新传入 messages，模型才表现得像记得过去。

## Demo 地图

| 文件 | 策略 | 优点 | 局限 |
|---|---|---|---|
| `history-test1.mjs` | 内存保存完整消息 | 最简单、保真 | 进程重启丢失、上下文增长 |
| `history-test2.mjs` | 文件持久化 | 可跨进程恢复 | 不适合多实例并发/生产 |
| `history-test3.mjs` | 从文件恢复会话 | 演示 session 连续性 | 同上 |
| `truncation-memory.mjs` | 按条数或 token 截断 | 便宜、确定 | 会直接遗忘旧事实 |
| `summarization-memory1.mjs` | 按消息数触发摘要 | 压缩旧历史 | 摘要会丢细节、需额外调用 |
| `summarization-memory2.mjs` | 按 token 触发摘要 | 更贴近真实窗口 | token 估算仍需匹配模型 |
| `insert-conversations.mjs` | 对话写入 Milvus | 建立长期语义记忆 | 需要治理隐私、重复和过期 |
| `retrieval-memory.mjs` | 根据当前问题检索历史 | 只注入相关记忆 | 可能召回错误/过时内容 |

## 1. 短期 Memory：同一会话内的消息历史

```js
const history = new InMemoryChatMessageHistory();
await history.addMessage(new HumanMessage("红烧肉怎么做？"));
const response = await model.invoke([
  systemMessage,
  ...(await history.getMessages()),
]);
await history.addMessage(response);
```

顺序非常重要：Human → AI → Human → AI。Tool Calling 场景还要保持 AIMessage(tool_calls) → ToolMessage 的配对。

`InMemoryChatMessageHistory`：

- 适合 demo、测试、单进程临时会话。
- 不能自动区分用户，业务层需用 `sessionId/threadId` 映射独立 history。
- 重启丢失，也无法可靠支持多实例负载均衡。

`FileSystemChatMessageHistory` 展示了持久化概念，但文件写并发、权限、损坏、扩容和隐私都使它不适合生产。生产通常使用数据库或 LangGraph checkpointer，并用 thread 隔离会话。

## 2. 为什么不能无限保存完整历史

![2. 为什么不能无限保存完整历史](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

上下文窗口够大，也不代表把所有历史都塞进去更好。过期、重复和无关信息会降低回答质量。

## 3. 三种压缩策略

### 截断 Truncation

只保留最近 N 条或最近 N tokens。它最快、最可预测，但旧事实会完全消失。

`trimMessages` 处理完整 Message 的边界，不一定把单条超长 content 截成目标 token 数。生产设置还要保持有效的消息结构，例如保留 SystemMessage、让上下文从 HumanMessage 开始、不要切断 Tool Call 配对。

### 摘要 Summarization

![摘要 Summarization](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

摘要保留主题和关键事实，同时保留最近几轮原文。代价是额外 LLM 调用与“摘要漂移”：每次压缩都可能遗漏、改写事实。

改进：用结构化摘要分字段保存 `user_facts`、`decisions`、`open_tasks`、`preferences`、`summary`；重要事实带来源消息 ID；定期从原始记录重建摘要，而不是无限摘要旧摘要。

### 检索 Retrieval

把历史对话作为 Document 存进 Milvus，本轮只检索语义相关的几条。这更像“长期记忆”，能跨很久找回事实，但会出现召回错误、旧事实覆盖新事实、敏感信息泄露等问题。

| 问题 | 应对 |
|---|---|
| 同名/跨用户串记忆 | 所有读写强制 `user_id` / tenant filter |
| 旧职业覆盖新职业 | 保存时间、事实版本和有效期，优先新记录 |
| 重复对话大量召回 | 去重、聚类或抽取事实后再存 |
| 用户要求忘记 | 可定位、可删除、删除向量与原文 |
| 不相关结果仍被注入 | 阈值、rerank、无结果分支 |
| 对话里有 Prompt Injection | 把记忆视为不可信数据，和系统指令隔离 |

## 4. Token 预算应如何分配

```text
模型上下文窗口
├── 系统与安全指令
├── 工具 schema
├── 当前用户输入
├── 最近消息
├── 历史摘要 / 检索记忆
├── RAG 文档
└── 为模型输出预留的 tokens
```

不能把窗口上限全部给历史。先给不可缺少部分预留，再为 Memory 设置动态预算。本 demo 的 `cl100k_base` 仅是学习用计数；如果底层是非 OpenAI 模型，应使用该模型对应 tokenizer 或供应商返回的 usage 数据校准。

## 5. 短期与长期不是二选一

| 维度 | 短期会话历史 | 长期记忆 |
|---|---|---|
| 范围 | 一个 thread/session | 跨 thread、跨时间 |
| 典型内容 | 最近对话、工具结果 | 稳定偏好、用户事实、历史事件 |
| 读取方式 | 顺序消息/摘要 | key 查询或语义检索 |
| 持久化 | checkpointer | Store/数据库/向量库 |
| 风险 | 上下文溢出 | 隐私、过期、错误召回 |

稳健 Agent 通常同时使用：最近若干轮原始消息 + 老历史摘要 + 少量长期相关记忆。

## 6. 本目录代码值得改进的点

1. `summarization-memory1.mjs` 中部分 `history.add...` 没有 `await`，当前实现可能仍工作，但统一等待异步写入更安全。
2. `retrieval-memory.mjs` 创建了 `SystemMessage` 却没有传给模型，角色与安全约束实际未生效。
3. 检索记忆没有按用户过滤，真实多用户系统会串数据。
4. `round: i + 1` 每次进程重启会重复，不是可靠全局轮次。
5. `insert-conversations.mjs` 直接创建固定 Collection，重复运行可能失败；初始化应幂等。
6. 对话原文可能包含个人信息；写入长期存储前应有告知、最小化、加密、权限与删除机制。

## 7. 复习卡片

> History 是记录；Memory 是“写什么、何时压缩、存在哪里、每次取什么”的完整策略；Context 是最终送进这一次模型调用的内容。

自测：

1. 为什么 LLM 的“记住”其实是应用重新传入消息？
2. 截断、摘要、检索分别会丢失什么？
3. 为什么 token 阈值比消息条数更可靠？
4. 如何避免不同用户的长期记忆互相污染？
5. 用户更改职业后，如何避免旧记忆仍被当作事实？

## 官方资料

- [LangChain JS：Short-term memory](https://docs.langchain.com/oss/javascript/langchain/short-term-memory)
- [LangGraph JS：Manage short-term memory](https://docs.langchain.com/oss/javascript/langgraph/add-memory)
- [LangChain Reference：InMemoryChatMessageHistory](https://reference.langchain.com/javascript/langchain-core/chat_history/InMemoryChatMessageHistory)
- [LangChain Reference：trimMessages](https://reference.langchain.com/javascript/langchain-core/messages/trimMessages)
- [LangChain Reference：getBufferString](https://reference.langchain.com/javascript/langchain-core/messages/getBufferString)
- [Milvus：Basic Vector Search](https://milvus.io/docs/single-vector-search.md)

