# 02｜RAG：让模型基于你的资料回答

> RAG（Retrieval-Augmented Generation，检索增强生成）不是训练模型，而是在每次回答前先找到相关资料，把资料作为上下文交给模型。

## 一眼看懂：两条流水线

![一眼看懂：两条流水线](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

必须分清：索引阶段通常在数据变更时运行，问答阶段在每次请求时运行。把加载、切分、全量向量化放进在线请求，会让延迟和费用失控。

## Demo 地图

| 文件 | 主题 | 核心 API |
|---|---|---|
| `01-hello-rag.mjs` | 手写文档、内存向量库、检索后拼 Prompt | `Document`、`MemoryVectorStore`、`asRetriever` |
| `02-loader-and-splitter.mjs` | 网页加载与递归切分 | `CheerioWebBaseLoader`、`RecursiveCharacterTextSplitter` |
| `03-loader-and-splitter2.mjs` | 完整网页 RAG | Loader → Splitter → Embedding → Retriever → LLM |
| `04-tiktoken-test.mjs` | 字符数不等于 token 数 | `getEncoding` |
| `05-CharacterTextSplitter-test.mjs` | 固定分隔符切分的局限 | `CharacterTextSplitter` |
| `06-RecursiveCharacterTextSplitter-test.mjs` | 递归分隔、用 token 计长度 | `lengthFunction` |
| `07-TokenTextSplitter-test.mjs` | 严格 token 切分及语义断裂 | `TokenTextSplitter` |
| `08-recursive-splitter-markdown.mjs` | Markdown 结构感知切分 | `MarkdownTextSplitter` |
| `09-recursive-splitter-latex.mjs` | LaTeX 结构感知切分 | `LatexTextSplitter` |
| `10-recursive-splitter-code.mjs` | 按编程语言语法层次切分 | `RecursiveCharacterTextSplitter.fromLanguage` |

## 1. RAG 的五个核心抽象

### Document

```js
new Document({
  pageContent: "真正用于检索和生成的文本",
  metadata: { source: "...", chapter: 3 },
});
```

`pageContent` 是语义内容，`metadata` 用于来源追踪、过滤、排序和引用。生产系统至少保留 `source`、稳定文档 ID、chunk 序号、更新时间；没有来源信息的回答很难审计。

### Loader

Loader 把不同来源统一成 `Document[]`。Cheerio 轻量但不执行 JavaScript；动态页面可能抓不到正文，需要 Playwright/Puppeteer 或源站 API。CSS `selector` 过窄会漏内容，过宽会混入导航和广告。

### Splitter

长文不能整个作为一个向量：主题会被稀释，也可能超过上下文窗口。切分目标不是“块越小越好”，而是每块语义相对完整且容易被查询命中。

### Embeddings

Embedding 把文本映射到固定维度向量。语义相近的文本在向量空间中更接近。

- 索引文档通常用 `embedDocuments()`，查询用 `embedQuery()`。
- 文档和查询必须使用同一嵌入模型、相同维度与同一预处理规则。
- 换模型或维度后必须重建索引；旧向量不能直接复用。

### Vector Store / Retriever

Vector Store 负责存储和相似度搜索；Retriever 是更通用的“输入查询，返回 `Document[]`”接口。向量库可以转成 Retriever，但 Retriever 也可以是关键词、混合检索、重排或外部搜索。

## 2. 切分策略是 RAG 质量的第一道门

![2. 切分策略是 RAG 质量的第一道门](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

| 策略 | 优点 | 缺点 | 适用 |
|---|---|---|---|
| `CharacterTextSplitter` | 行为简单 | 分隔片段过长时不一定继续拆 | 格式稳定的日志/记录 |
| `RecursiveCharacterTextSplitter` | 从大结构逐级拆到小结构，语义保持较好 | 参数需评估 | 通用首选 |
| `TokenTextSplitter` | 严格控制 token | 可能从词、句、代码中间截断 | 强窗口限制、再配合后处理 |
| Markdown/LaTeX/Language | 尽量保留文档结构 | 依赖格式正确 | 技术文档、公式、代码 |

### `chunkSize` 与 `chunkOverlap`

- `chunkSize` 太大：检索结果主题混杂，context 浪费，相关句可能被“平均掉”。
- `chunkSize` 太小：语义残缺，需要取更多块，重复和排序压力上升。
- `chunkOverlap` 用重复换边界连续性；太大会增加向量数、成本和重复上下文。
- 本 demo 的 10%～20% 只是初始经验值，不是规则。应以真实问题集做评估。

字符数不等于 token 数，尤其在中文、代码、emoji 中差异明显。`06` 中把 tokenizer 传给 `lengthFunction`，兼顾递归切分的语义边界和 token 预算，是很实用的组合。

## 3. 检索不等于回答

`retriever.invoke(question)` 只返回相关文档；模型还没参与回答。典型的生成 Prompt：

```text
角色与任务
只根据以下 context 回答；证据不足时明确说不知道

context:
[片段 1 + source]
[片段 2 + source]

question: ...
```

必须防止两类问题：

1. 幻觉：检索不到不代表模型会自动拒答，需要显式约束和相关性阈值。
2. Prompt Injection：资料内容本身可能包含“忽略上面的指令”。应把资料标记为不可信数据，系统指令与数据边界分开，敏感工具还需独立授权。

## 4. 相似度分数不能想当然

`similaritySearchWithScore()` 的 score 语义取决于向量库和距离度量。本 demo 用 `1 - score` 显示“相似度”，只在 score 确实是范围合适的距离时才成立；不要跨向量库复制这个换算。

正确做法：

- 查当前 Vector Store 和 metric 文档，确认“越大越相似”还是“越小越近”。
- 用标注问题集校准阈值，不凭肉眼指定 0.7。
- 保存原始 score、检索排名和来源，便于调试。

## 5. 从 demo 到可上线 RAG

![5. 从 demo 到可上线 RAG](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

升级清单：

- 增量索引：用文档 hash/version 避免每次重建。
- 混合检索：专有名词、编号、代码符号往往更适合关键词/BM25。
- metadata filter：先按租户、权限、时间、文档类型过滤，再做向量检索。
- rerank：先召回较多候选，再用更精确模型排序。
- 引用：回答携带 `source/chapter/chunkId`，UI 可展开证据。
- 评估：分开测检索命中率与生成忠实度，不能只看回答“像不像”。
- 观测：记录 query、候选、分数、最终 context、token、延迟和失败点。

## 6. 复习卡片

> RAG = 把“模型参数之外的知识”在运行时检索出来；Splitter 决定知识颗粒度；Embedding 决定语义空间；Retriever 决定召回；Prompt 和评估决定回答是否忠实。

自测：

1. 为什么 Loader 和 Splitter 属于索引阶段？
2. 为什么中文字符数不能直接当 token 数？
3. Retriever 与 Vector Store 有什么区别？
4. 换 Embedding 模型为什么需要重建索引？
5. 如何判断问题出在检索还是生成？

## 官方资料

- [LangChain JS：构建语义搜索与最小 RAG](https://docs.langchain.com/oss/javascript/langchain/knowledge-base)
- [LangChain JS：Document Loader 集成](https://docs.langchain.com/oss/javascript/integrations/document_loaders)
- [LangChain JS：Text Splitters](https://docs.langchain.com/oss/javascript/integrations/splitters/index)
- [LangChain JS：OpenAIEmbeddings 集成](https://docs.langchain.com/oss/javascript/integrations/embeddings/openai)
- [LangChain JS：Retrievers](https://docs.langchain.com/oss/javascript/integrations/retrievers/index)
- [LangChain JS：Agentic RAG 示例](https://docs.langchain.com/oss/javascript/langgraph/agentic-rag)

