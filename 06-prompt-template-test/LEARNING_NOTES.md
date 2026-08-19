# 06｜Prompt Template：把提示词当作可维护的前端组件

> Prompt 不应是一段散落在业务代码里的超长字符串。像维护 React 组件一样，把角色、上下文、任务、示例和输出约束拆成可复用模块，并明确它们的输入与输出。

## 一眼看懂 Prompt 的组成

![一眼看懂 Prompt 的组成](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

Prompt Engineering 不只是“措辞技巧”，更接近 Context Engineering：控制每次模型调用看到哪些指令、数据、工具、历史和输出 schema。

## Demo 地图

| 文件 | 主题 | 前端类比 |
|---|---|---|
| `prompt-template1.mjs` | 字符串模板与变量 | JSX props |
| `chat-prompt-template.mjs` | 用 role/content 元组构造消息模板 | 语义化组件树 |
| `chat-prompt-template2.mjs` | 组合 System/Human 子模板 | 组合后的语义化组件树 |
| `messages-placeholder.mjs` | 注入历史消息 | `children` / slot |
| `fewshot-prompt-template.mjs` | 固定 Few-shot 示例 | Storybook 示例 |
| `fewshot-chat-prompt-template.mjs` | human/ai 示例对 | 交互用例 |
| `example-selector1.mjs` | 按长度动态选择示例 | 响应式内容预算 |
| `pipeline-prompt-template.mjs` | 角色/背景/任务/格式组合 | 组件组合 |
| `pipeline-prompt-template2.mjs` | 复用模块生成季度 OKR 邮件 | 跨页面复用领域组件 |
| `pipeline-prompt-template3.mjs` | Pipeline 输出 ChatPromptValue | 组件组合后生成消息树 |
| `partial.mjs` | 预填固定变量 | `bind` / 高阶组件默认 props |
| `weekly-report-examples-writer-milvus.mjs` | 示例向量化入库 | 为语义 Few-shot 建数据层 |

## 1. `PromptTemplate` 与 `ChatPromptTemplate`

### 字符串模板

```js
const prompt = PromptTemplate.fromTemplate(
  "把 {text} 总结成 {count} 个要点",
);
const formatted = await prompt.format({ text, count: 3 });
```

输出是字符串，适合简单文本任务或流水线中间块。

### 消息模板

```js
const prompt = ChatPromptTemplate.fromMessages([
  ["system", "你是技术负责人，语气：{tone}"],
  ["human", "请根据以下数据写周报：\n{devActivities}"],
]);
const messages = await prompt.formatMessages(input);
```

输出是有角色的消息数组。Chat Model 会区别系统指令、用户输入、AI 历史和工具结果；把所有内容拼成一个 Human 字符串会丢失这种语义。

## 2. 变量就是 Prompt 的 API

| 做法 | 后果 |
|---|---|
| 变量名稳定且有领域含义 | 复用、测试、观测更容易 |
| 把用户内容插入 System 段 | 可能抬高不可信内容的优先级 |
| 未标记数据边界 | 文档中的指令可能被模型当真 |
| 一个变量塞入巨量原文 | token 不可控、相关信息被淹没 |
| 字符串拼接字段 | 漏字段、转义和维护问题 |

System Prompt 不是权限系统。即使写了“不得删除文件”，工具端仍必须做权限校验。

## 3. `MessagesPlaceholder`：给历史留一个插槽

![3. MessagesPlaceholder：给历史留一个插槽](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

Placeholder 接收真正的 Message 数组，保留 role 和 Tool Call 结构。不要先把历史 `JSON.stringify()` 再塞进一个字符串；那会浪费 token 并破坏消息语义。

## 4. Few-shot：给模型看“输入 → 期望输出”

Few-shot 的价值不是补充知识，而是示范任务边界、风格、结构和判定标准。

![4. Few-shot：给模型看“输入 → 期望输出”](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

高质量示例应：覆盖典型和边界情况、彼此一致、与生产输出 schema 相同、避免含敏感信息，并定期用失败案例更新。

示例数量不是越多越好：会占 token、引入冲突和过拟合具体措辞。

## 5. Example Selector：在预算内挑最有用的示例

| Selector | 选择依据 | 适合 | 局限 |
|---|---|---|---|
| `LengthBasedExampleSelector` | 剩余长度预算 | 防止 Prompt 过长 | 不判断语义相关性 |
| `SemanticSimilarityExampleSelector` | 当前输入与示例向量相似度 | 示例库大、场景多 | 需要 Embedding/向量库，可能只挑相似而缺少多样性 |

本目录把周报示例写入 Milvus，为语义选择打基础。向量文本用 `scenario + report_snippet`，意味着检索同时受到场景和输出内容影响；如果目标是按需求选风格，常可只嵌入规范化的 scenario/标签，而把 report 作为返回字段。

## 6. Pipeline Prompt：组合而不是复制

![6. Pipeline Prompt：组合而不是复制](./diagrams/diagram-04.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-04.mmd)</sub>

好处：

- 角色与背景可在“周报”和“季度 OKR 邮件”之间复用。
- 任务、格式可以独立版本化与测试。
- 每块输入变量清晰，减少一处修改牵动整段字符串。
- `finalPrompt` 可以是普通 `PromptTemplate`，也可以是 `ChatPromptTemplate`。

注意：模块越多并不自动更好。每个模块应有单一职责，最终仍需检查是否重复、冲突和超预算。

## 7. `partial()`：预填稳定配置

`partial()` 生成一个预填部分变量的新模板，适合公司名、品牌语气、固定政策等。不适合预填用户隐私或每次都变化的数据。

```js
const tenantPrompt = await pipelinePrompt.partial({
  company_name: tenant.name,
  company_values: tenant.values,
});
```

把静态配置和动态请求分开，类似创建带默认 props 的领域组件。

## 8. Prompt 的测试与版本管理

![8. Prompt 的测试与版本管理](./diagrams/diagram-05.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-05.mmd)</sub>

至少测试：

- 模板能否格式化，所有变量是否齐全。
- 输出是否通过 Zod/schema。
- 对典型、空输入、冲突指令、超长输入和 Prompt Injection 的行为。
- 关键事实是否忠实、拒答是否正确。
- token、延迟、模型版本变化后的回归。

在日志/Tracing 中记录 `prompt_version`、模型、参数和输入数据引用，但对敏感内容脱敏。

## 9. 本目录代码值得注意

1. `example-selector1.mjs` 的 `currentRequirement` 模板字符串中混入了字面量 `' +`，会污染真实需求文本。
2. Length Selector 用字符数估算，中文/英文/token 比例不同；生产可换模型 tokenizer。
3. `pipeline-prompt-template.mjs` 被其他文件 import 时会执行顶层模型初始化和日志；可复用模块最好只导出模板，把 demo 执行放独立入口。
4. `weekly-report-examples-writer-milvus.mjs` 重复运行相同主键可能失败或覆盖行为不明确；索引脚本应幂等。
5. Prompt 要求“引用具体数据”不等于数据真实；必须只使用输入中提供的数据，并在结构化输出里区分事实与建议。

## 10. 复习卡片

> Template 管理变量；ChatPrompt 管理角色；Placeholder 管理消息插槽；Few-shot 管理示范；Selector 管理示例预算；Pipeline 管理组合；Partial 管理稳定默认值。

自测：

1. 为什么历史消息适合 `MessagesPlaceholder` 而不是拼字符串？
2. Few-shot 与 RAG 的目标分别是什么？
3. Length Selector 与 Semantic Selector 各解决什么问题？
4. `partial()` 和直接改模板字符串有什么维护差异？
5. 为什么 System Prompt 不能充当安全权限？

## 官方资料

- [LangChain Reference：Prompts 模块总览](https://reference.langchain.com/javascript/langchain-core/prompts)
- [LangChain Reference：PromptTemplate](https://reference.langchain.com/javascript/langchain-core/prompts/PromptTemplate)
- [LangChain Reference：FewShotPromptTemplate](https://reference.langchain.com/javascript/langchain-core/prompts/FewShotPromptTemplate)
- [LangChain Reference：PipelinePromptTemplate](https://reference.langchain.com/javascript/langchain-core/prompts/PipelinePromptTemplate)
- [LangChain JS：Context engineering](https://docs.langchain.com/oss/javascript/langchain/context-engineering)
- [LangChain JS：Models](https://docs.langchain.com/oss/javascript/langchain/models)
