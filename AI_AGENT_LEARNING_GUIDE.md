# AI Agent 系统学习与总复习指南

> 面向有前端基础、了解少量 Node.js/数据库的学习者。本文汇总本仓库 7 个模块，并给出从 demo 到可上线 Agent 的完整心智模型。

## 0. 怎么使用这套文档

按下面顺序学习；每章先读图和“复习卡片”，再运行 demo，最后回答自测题。

| 顺序 | 模块文档 | 目标 |
|---:|---|---|
| 1 | [模型、Tool 与 MCP](./01-tool-test/LEARNING_NOTES.md) | 理解消息、工具调用和 Agent 循环 |
| 2 | [RAG](./02-rag-test/LEARNING_NOTES.md) | 理解资料如何被加载、切分、检索并进入 Prompt |
| 3 | [Milvus](./03-milvus-test/LEARNING_NOTES.md) | 把向量检索从内存升级到持久化数据库 |
| 4 | [Memory](./04-memory-test/LEARNING_NOTES.md) | 管理会话历史、摘要和长期记忆 |
| 5 | [结构化输出与 Streaming](./05-output-parser-test/LEARNING_NOTES.md) | 得到可验证数据并支持实时 UI |
| 6 | [Prompt Template](./06-prompt-template-test/LEARNING_NOTES.md) | 组件化管理上下文、示例和输出约束 |
| 7 | [Runnable](./07-runnable-test/LEARNING_NOTES.md) | 把所有能力组合为 Chain、分支和 Agent 状态机 |

建议每次复习只做三件事：闭眼画出本章主流程；口述每个对象的输入输出；指出一个 demo 写法在生产环境中的风险。

---

## 1. AI Agent 到底是什么

一句话：**AI Agent 是以模型做决策、以工具影响外部世界、以状态保存过程、由运行时反复编排直到结束的程序。**

![1. AI Agent 到底是什么](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

### 与普通前端应用对照

| 前端/后端概念 | Agent 世界里的对应物 |
|---|---|
| 用户事件 | `HumanMessage` |
| Controller / Reducer | Agent Runtime / Graph Node |
| 第三方 API / Service | Tool 或 MCP Server |
| 类型与表单校验 | Zod tool schema / output schema |
| 应用状态 | messages、工具结果、工作流 state |
| localStorage/数据库 | checkpointer、Store、Milvus |
| 数据请求流水线 | Runnable Chain |
| React 组件组合 | Prompt Template / Runnable composition |
| SSE/ReadableStream | Model / Agent streaming |

LLM 不是整个 Agent。它只是在给定上下文下产生下一条消息；权限、执行、持久化、超时、重试和审计都属于应用代码。

---

## 2. 一次模型调用的数据契约

![2. 一次模型调用的数据契约](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

四条底线：

1. 模型输出是不可信输入，即使通过 schema。
2. Tool Call 只是请求；应用授权后才执行。
3. 工具结果必须以对应 `tool_call_id` 回传。
4. OpenAI-compatible 只表示接口大体兼容；能力和字段仍需对具体模型测试。

---

## 3. Tool、Agent 与 MCP 的层次

![3. Tool、Agent 与 MCP 的层次](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

- Tool：一个能力契约，包含 name、description、schema 和实现。
- Agent Runtime：执行“模型 → 工具 → 模型”的循环，管理状态与终止条件。
- MCP：让工具/资源服务与多种 Host 使用统一协议连接。

何时封装 MCP：工具要被多种 IDE/Agent/语言复用、需要独立部署或权限边界时。只在一个 Node 应用内使用的小函数，先做普通 LangChain Tool 更简单。

生产安全最小集：workspace 路径限制、命令白名单、敏感操作审批、每工具超时、最大循环次数、幂等键、最小权限、密钥脱敏和审计日志。

---

## 4. RAG 与 Memory：都提供上下文，但不是一回事

![4. RAG 与 Memory：都提供上下文，但不是一回事](./diagrams/diagram-04.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-04.mmd)</sub>

| 能力 | 解决的问题 | 数据例子 |
|---|---|---|
| 短期 Memory | 这段会话刚发生了什么 | 最近消息、工具结果 |
| 长期 Memory | 这个用户跨会话有什么稳定信息 | 偏好、重要事实、历史任务 |
| RAG | 外部知识库中与问题有关的证据是什么 | 文档、手册、小说、工单 |

它们都要经过上下文预算，不应无脑全部注入。Memory 需要处理隐私和过期；RAG 需要处理来源权限、召回和引用。

---

## 5. RAG 的完整生命周期

### 离线索引

![离线索引](./diagrams/diagram-05.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-05.mmd)</sub>

### 在线问答

![在线问答](./diagrams/diagram-06.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-06.mmd)</sub>

RAG 调优顺序：

1. 数据是否正确加载，metadata 是否完整。
2. chunk 是否语义完整，大小与 overlap 是否合适。
3. Embedding 模型、维度和预处理是否一致。
4. 相关文档是否进入 Top K；必要时混合检索和 rerank。
5. Prompt 是否要求只基于证据、证据不足时拒答。
6. 输出是否携带可验证引用。

不要只凭几次聊天主观判断。准备一组“问题—期望证据—期望回答”，分别评估 Retrieval 与 Generation。

---

## 6. Milvus 的核心不是 CRUD，而是向量契约

```text
Embedding Model + dimensions + preprocessing
              ↓ 必须一致
Collection vector field + index metric
              ↓ 必须一致
Query embedding + search metric
```

任何一处改变都可能要求重建索引。Collection 还应保存：稳定主键、原文、来源、chunk 序号、文档版本、租户/权限字段、更新时间和 embedding 版本。

`nlist` 是 IVF 建索引时分多少簇；`nprobe` 是搜索时看多少簇。它们是性能—召回权衡，不是越大越好。用真实数据测延迟、吞吐、Recall@K 后再调。

---

## 7. Prompt、Structured Output 与 UI

![7. Prompt、Structured Output 与 UI](./diagrams/diagram-07.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-07.mmd)</sub>

Prompt 的工程目标是可组合、可测试、可版本化：System 负责边界，Human 负责本轮任务，不可信资料要明确作为 data，Few-shot 负责展示映射，schema 负责最终结构。

结构化输出的四层：

1. 格式提示：让模型知道目标格式。
2. 模型/Parser：生成并解析数据。
3. Zod：验证类型和基本约束。
4. 业务校验：验证权限、事实、状态和副作用是否允许。

前端 Streaming 不要把每个 token 直接触发昂贵渲染；分批刷新文本。结构化数据可显示 partial 状态，但只有完整 schema 校验后才能进入业务逻辑。Tool Call 的部分 args 只能预览，不能提前执行。

---

## 8. Runnable 是组合语言，LangGraph 是状态机

![8. Runnable 是组合语言，LangGraph 是状态机](./diagrams/diagram-08.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-08.mmd)</sub>

Runnable 用于固定数据流：串行、并行、分支、字段扩展、重试和降级。每条边都应明确数据形状。

当出现循环、多角色、人工审批、可中断/恢复、长期状态时，把流程提升为 LangGraph 或使用 `createAgent`。不要用无限 `while(true)` 代替状态机的终止、持久化和可观测性。

---

## 9. 从零设计一个可靠 Agent

以“公司知识库客服 + 工单工具”为例：

![9. 从零设计一个可靠 Agent](./diagrams/diagram-09.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-09.mmd)</sub>

实现顺序：

1. 定义结果：用户看到什么、成功/拒答/失败分别是什么。
2. 定义 state：messages、user/tenant、检索证据、工具结果、审批状态、最终输出。
3. 定义工具：最小 schema、权限、幂等、超时和明确错误。
4. 定义知识层：文档来源、切分、Embedding、Milvus Schema、权限过滤和引用。
5. 定义 Prompt/输出 schema：把不可信数据与指令分离。
6. 选择编排：固定链用 Runnable，循环和审批用 Agent/LangGraph。
7. 加 Memory：先短期 thread，再按真实需要增加长期记忆。
8. 加 Streaming：先保证正确，再优化实时体验。
9. 建评估集、Tracing、安全测试和费用预算。
10. 灰度发布，观察工具误调用、拒答、延迟、token 与用户反馈。

---

## 10. 最常见的十个误区

| 误区 | 正确认识 |
|---|---|
| LLM 会自动执行工具 | 它只生成 Tool Call，运行时执行 |
| System Prompt 能保证安全 | 安全依赖权限、校验和隔离 |
| RAG 就是向量数据库 | RAG 还含加载、切分、检索、重排、生成与评估 |
| Top K 都是可信证据 | Top K 只是排序靠前，仍可能不相关 |
| 字符数等于 token 数 | tokenizer、语言和模型都会影响 token |
| 上下文越多越好 | 噪声会增加成本并降低注意力 |
| Memory 是模型永久记住 | 是应用存储并在调用前选择注入 |
| Zod 通过说明内容真实 | 只说明结构满足约束 |
| Retry 能提高所有成功率 | 永久错误和副作用可能被放大 |
| OpenAI-compatible 能力完全相同 | Tool/stream/schema 需要逐模型验证 |

---

## 11. 当前 demo 的关键审阅发现

这些不妨作为 Debug 练习，不在本次文档任务中直接改代码：

- Tool：个别工具配置把 `description` 写成 `describe`；MCP ToolMessage 把 `tool_call_id` 写成了 `too_call_id`；MCP 文件中存在硬编码访问密钥，应撤销/轮换并移入 `.env`；本地路径写成了其他平台绝对路径。
- 命令工具：`shell: true` + 任意命令 + 无 workspace 校验，只适合学习环境。
- RAG：把 score 直接做 `1 - score` 不是通用相似度换算。
- Milvus：`delete.mjs` 使用了未定义的 `conditionResult`；初始化脚本重复执行未完全幂等；大批 chunk 的 `Promise.all` 可能触发限流。
- Memory：检索式记忆未做 user/tenant filter；创建的 SystemMessage 没有实际传入模型。
- Output：`brith_year` 与 `birth_year` 字段不一致；自然语言推算精确生日属于未经标记的推测。
- Prompt：Length Selector 的示例字符串混入字面量拼接符；可复用模块带顶层执行副作用。
- Runnable：电子书 RAG 的无 context 分支没有真正短路；Branch 的顺序会让正偶数先命中 positive。

建议把这些问题逐个写成小测试再修复，比直接照着答案修改更能巩固知识。

---

## 12. 生产质量检查表

### 模型与 Prompt

- [ ] 模型能力、参数和版本有记录。
- [ ] System 指令、不可信上下文和用户输入边界明确。
- [ ] 输出使用 schema，失败路径明确。
- [ ] Prompt 有版本号和回归数据集。

### Tool 与 MCP

- [ ] 工具 schema 最小且字段描述清楚。
- [ ] 服务端独立鉴权，路径/命令/URL 有白名单。
- [ ] 写操作幂等，高风险操作需要审批。
- [ ] 超时、取消、重试、最大循环与关闭连接完整。

### RAG 与 Milvus

- [ ] 文档有 source、version、tenant/ACL 和 chunk ID。
- [ ] Embedding 模型、维度、metric 一致并可追踪。
- [ ] 检索带权限过滤、阈值/重排和无结果分支。
- [ ] 答案带引用，检索和生成分开评估。

### Memory

- [ ] thread/session 隔离，多实例使用持久化 checkpointer。
- [ ] token 预算包含工具 schema、RAG 和输出预留。
- [ ] 长期记忆可更新、过期、删除且不会跨用户。
- [ ] 敏感信息有告知、最小化、加密和审计。

### 可观测与体验

- [ ] 记录每节点延迟、token、工具参数摘要、错误与最终状态。
- [ ] Streaming 支持取消、断线、错误和完成状态。
- [ ] 用户知道模型依据了哪些资料、执行了哪些动作。
- [ ] 失败时有可理解、可恢复的下一步。

---

## 13. 四周复习路线

### 第 1 周：模型与工具

- 手画消息与 Tool Call 时序图。
- 给 `read_file` 加 workspace 路径校验。
- 给 Agent 加 `maxIterations`、工具异常 ToolMessage 和超时。
- 把本地工具注册成 MCP Server，并分别用 stdio/HTTP 解释通信差异。

### 第 2 周：RAG 与 Milvus

- 对同一文档比较 3 种 chunkSize/overlap。
- 创建 15 个问题的检索测试集，计算 Top K 命中。
- 为 Milvus 查询增加 metadata filter 和无结果阈值。
- 答案 UI 展示 source、章节和命中片段。

### 第 3 周：Memory、Prompt 与结构化输出

- 实现最近消息 + 摘要 + 检索记忆的混合 Context。
- 把周报 Prompt 拆成模块并写快照测试。
- 用 Zod 输出 `{summary, risks, nextSteps, evidence}`。
- 实现流式文本与最终结构化对象两阶段 UI。

### 第 4 周：Runnable 与工程化 Agent

- 把电子书 RAG 无结果分支改成真正的 `RunnableBranch`。
- 给网络节点加有条件 Retry、给模型加 Fallback。
- 把手写 Agent 循环画成 state graph，加入审批节点。
- 加 tracing、评估、并发限制和成本统计。

每周最后用一个空白文件，不看代码重新写出最小实现；能写出主流程并解释每条边的数据形状，才算真正掌握。

---

## 14. 术语速查

| 术语 | 一句话 |
|---|---|
| Token | 模型处理文本的基本单位，不等于字符 |
| Context Window | 一次调用可容纳的输入与输出 token 总预算 |
| Message | 带 role 和结构化元数据的模型上下文单元 |
| Embedding | 文本在向量空间中的数值表示 |
| Vector Store | 存储向量并进行相似度搜索的系统 |
| Retriever | 输入查询、返回相关 Documents 的统一接口 |
| RAG | 先检索证据，再让模型基于证据生成 |
| Tool Calling | 模型生成要调用的工具及参数 |
| Agent | 模型、工具、状态与循环组成的目标驱动程序 |
| MCP | AI 应用连接工具和上下文服务的开放协议 |
| Memory | 应用对历史/事实的存取与上下文选择策略 |
| Structured Output | 让模型输出符合 schema 的机器可读数据 |
| Runnable | 可 invoke/batch/stream/组合的统一执行单元 |
| LangGraph | 用图管理循环、状态、持久化和人工介入 |
| Checkpointer | 按 thread 持久化工作流状态，用于恢复执行 |

---

## 15. 官方资料入口

- [LangChain JavaScript 文档](https://docs.langchain.com/oss/javascript/langchain/overview)
- [LangChain JavaScript Models](https://docs.langchain.com/oss/javascript/langchain/models)
- [LangChain JavaScript Tools](https://docs.langchain.com/oss/javascript/langchain/tools)
- [LangChain JavaScript RAG / Knowledge Base](https://docs.langchain.com/oss/javascript/langchain/knowledge-base)
- [LangChain JavaScript Short-term Memory](https://docs.langchain.com/oss/javascript/langchain/short-term-memory)
- [LangChain JavaScript Structured Output](https://docs.langchain.com/oss/javascript/langchain/structured-output)
- [LangChain JavaScript MCP](https://docs.langchain.com/oss/javascript/langchain/mcp)
- [LangChain JavaScript API Reference](https://reference.langchain.com/javascript/)
- [Milvus Documentation](https://milvus.io/docs)
- [Milvus Node SDK Reference](https://milvus.io/api-reference/node/v3.0.x/About.md)
- [Model Context Protocol Specification](https://modelcontextprotocol.io/specification/)
- [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/)

> 整理日期：2026-08-19。仓库 demo 应以各目录锁定的依赖版本为运行依据；官方 API 会演进，升级前先读对应版本迁移指南并跑回归测试。

