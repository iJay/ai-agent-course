# 03｜Milvus：把 RAG 的向量从内存搬到数据库

> `02-rag-test` 用内存向量库理解原理；本章学习持久化、Schema、索引、CRUD、搜索以及电子书 RAG。

## 一眼看懂 Milvus 在系统中的位置

![一眼看懂 Milvus 在系统中的位置](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

Milvus 不负责“理解并回答”，它负责高效保存向量和标量字段，并找出最近邻。Embedding 模型定义向量空间，LLM 负责生成。

## Demo 地图

| 文件 | 学习目标 | 数据流 |
|---|---|---|
| `01-insert.mjs` | 建集合、建 IVF_FLAT 索引、加载、批量插入 | 日记 → embedding → Milvus |
| `02-query.mjs` | Query embedding、COSINE 搜索、`output_fields` | 问题 → Top K 日记 |
| `update.mjs` | `upsert` 更新内容与向量 | 新文本 → 新向量 → 覆盖主键 |
| `delete.mjs` | 按主键、列表、条件删除 | filter → delete |
| `03-rag.mjs` | 日记 RAG | search → context → LLM |
| `ebook-write.mjs` | EPUB Loader、分章、二次切分、批量入库 | EPUB → chunks → vectors |
| `ebook-query.mjs` | 电子书向量搜索 | 问题 → 小说片段 |
| `ebook-reader-rag.mjs` | 完整电子书问答 | 搜索 → Prompt → 回答 |

## 1. Collection、Field、Entity

前端类比：Collection 近似一张表，Field 近似列，Entity 近似一行。但向量字段可建立近似最近邻索引。

```text
ai_diary
├── id: VarChar, primary key
├── vector: FloatVector, dim = 1024
├── content: VarChar
├── date: VarChar
├── mood: VarChar
└── tags: Array<VarChar>
```

设计要点：

- 主键必须稳定且可重复生成，便于幂等写入和更新。
- `FloatVector.dim` 必须等于 Embedding 输出维度。本 demo 是 1024；改模型或 `dimensions` 后 Schema 也要改。
- `VarChar.max_length` 是数据约束，切分后仍要防止超长。
- `content` 和来源 metadata 与向量一起保存，搜索后才能把原文交给 LLM。
- 高频用于过滤的标量字段可考虑标量索引。

## 2. 建库、索引、加载、写入的顺序

![2. 建库、索引、加载、写入的顺序](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

- Schema 规定合法数据形状。
- Vector index 加速搜索；创建索引不等于模型 Embedding。
- Collection 需要处于 loaded 状态才能搜索。与其通过错误字符串判断 “already loaded”，更稳妥的是查询 load state 或让初始化逻辑幂等。
- 批量生成 Embedding 要限制并发、按批提交、对失败批次重试；`Promise.all` 对大书可能瞬间发出过多请求。

## 3. COSINE、L2、IP 不要混用

| Metric | 直觉 | 常见前提 |
|---|---|---|
| COSINE | 看方向夹角，忽略向量长度 | 文本语义检索常用 |
| L2 | 欧氏距离，越小越近 | 距离几何有意义 |
| IP | 内积，越大越相似 | 常与归一化向量搭配 |

建索引与查询应使用一致 metric。UI 上叫“Score”不代表固定范围，也不能默认 `1 - score`；必须按当前 SDK 返回字段和 metric 解释。

## 4. IVF_FLAT 的直觉

全量暴力比较很准但慢。IVF_FLAT 先把空间分成多个簇，搜索时只扫描一部分簇。

![4. IVFFLAT 的直觉](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

- `nlist`：建索引时的簇数量。更大通常让簇更细，但建索引成本更高；不等于“固定越大越准确”。
- `nprobe`：搜索时扫描的簇数。增加一般提高召回，同时增加延迟。
- 本 demo 直接使用 `nlist: 1024`，对只有 5 条日记的数据没有调优意义。小数据学习可用 FLAT/AUTOINDEX；真实数据应根据规模用召回率—延迟测试选择参数。

## 5. 搜索请求拆解

```js
await client.search({
  collection_name: COLLECTION_NAME,
  vector: queryVector,
  limit: 5,
  metric_type: MetricType.COSINE,
  output_fields: ["id", "content", "chapter_num"],
  // filter: 'book_id == "1"',
});
```

- `vector`：查询文本由同一个 Embedding 模型生成。
- `limit`：候选数量，不是最低相关度阈值。
- `output_fields`：不写通常只返回主键/分数；RAG 需要正文和来源字段。
- `filter`：先限制租户、权限、书籍、日期等标量条件，避免跨边界检索。
- 多向量字段的 Collection 应显式指定目标向量字段（当前 API 中常见为 `anns_field`）。

## 6. CRUD 的语义

### Insert

新实体必须符合 Schema。生产中用批次 ID、内容 hash 或确定性主键实现幂等，防止重跑索引任务生成重复数据。

### Upsert

更新 `content` 时必须同时重新计算 `vector`，否则“搜索到的语义”仍是旧内容。`upsert` 是按主键插入或覆盖，不是前端对象的浅合并；应发送完整必需字段。

### Delete

Milvus filter 表达式不是 JavaScript 表达式。字符串引号、数组表达式和字段类型要按官方语法构造，外部输入不能直接字符串拼接。

本 demo 有两个值得排查的错误：

- 条件删除结果赋给了 `collectionResult`，日志却访问 `conditionResult`，会触发 `ReferenceError`。
- 批量删除示例使用单引号，而同文件注释强调字符串应使用双引号；应按当前 Milvus 版本的过滤表达式文档统一并实测。

## 7. EPUB 入库：真实索引任务的雏形

![7. EPUB 入库：真实索引任务的雏形](./diagrams/diagram-04.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-04.mmd)</sub>

改进方向：

- `embedDocuments(chunks)` 往往比对每块调用 `embedQuery()` 更符合接口语义且便于批量化。
- 限制 Embedding 并发并处理 rate limit。
- 保存 `embedding_model`、维度、chunk 策略、文档版本。
- 入库完成后做抽样搜索、数量核对和失败批次清单。
- 重新索引同一本书时用版本化 Collection/partition 或 upsert + 删除旧 chunk，避免新旧片段混杂。

## 8. Milvus RAG 的可靠性边界

Milvus 返回“向量上最相似”的片段，不保证足以回答问题。应用层还应：设置或校准拒答阈值、做混合检索/重排、去重相邻 chunk、带来源生成、限制 context token，并分别评估召回与生成。

### 复习卡片

> Embedding 模型决定坐标系；Milvus Schema 决定数据形状；Index 决定搜索效率；Metric 决定“近”的含义；Retriever/应用逻辑决定哪些证据进入 LLM。

自测：

1. 为什么向量维度必须与 Collection Schema 完全一致？
2. `nlist` 和 `nprobe` 分别在哪个阶段生效？
3. 更新正文时为什么必须更新向量？
4. `limit: 5` 为什么不等于“返回 5 个可信证据”？
5. 大型 EPUB 为什么不应对所有 chunk 直接 `Promise.all`？

## 官方资料

- [Milvus：Create Collection 与 Schema](https://milvus.io/docs/create-collection.md)
- [Milvus：Schema Explained](https://milvus.io/docs/schema.md)
- [Milvus：IVF_FLAT、nlist 与 nprobe](https://milvus.io/docs/ivf-flat.md)
- [Milvus：Basic Vector Search](https://milvus.io/docs/single-vector-search.md)
- [Milvus Node SDK：search API](https://milvus.io/api-reference/node/v3.0.x/Vector/search.md)
- [LangChain JS：Document Loaders](https://docs.langchain.com/oss/javascript/integrations/document_loaders)
- [LangChain JS：OpenAIEmbeddings](https://docs.langchain.com/oss/javascript/integrations/embeddings/openai)
