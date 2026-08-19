# 01｜模型、Tool 与 MCP：让 LLM 从“会说”变成“会做”

> 适合读者：有前端基础、会一点 Node.js，正在学习 AI Agent。本文对应本目录全部 demo。

## 一眼看懂本章

普通 LLM 只能根据上下文生成消息；Agent 的关键变化，是让模型在需要时输出结构化的“工具调用意图”，由你的程序真正执行操作，再把结果交回模型。

![一眼看懂本章](./diagrams/diagram-01.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-01.mmd)</sub>

前端类比：`bindTools()` 类似把一组带 TypeScript 类型的回调能力注册给运行时；模型只负责“决定调用哪个函数并生成参数”，真正的副作用仍由 Node.js 执行。

## Demo 地图

| 文件 | 你学到什么 | 看完应能回答 |
|---|---|---|
| `01-hello-langchain.mjs` | `ChatOpenAI`、环境变量、`invoke()`、`temperature` | 模型实例如何得到 `AIMessage`？ |
| `02-tool-file-read.mjs` | `tool()`、Zod schema、`bindTools()`、四类消息 | Tool Call 为什么要回传 `tool_call_id`？ |
| `03-node-exec.mjs` | `child_process.spawn`、cwd、stdio、shell | “模型想执行命令”和“系统执行命令”差在哪？ |
| `04-all-tools.mjs` | 读写文件、列目录、执行命令四种工具 | 一个可用工具的契约包含什么？ |
| `05-mini-cursor.mjs` | 手写 Agent 循环、多步工具使用 | Agent 为什么不是一次 LLM 请求？ |
| `06-my-mcp-server.mjs` | MCP Server、Tool、Resource、stdio | MCP 解决了什么标准化问题？ |
| `07-langchain-mcp-test.mjs` | `MultiServerMCPClient`、工具适配、资源读取 | MCP Tool 如何变成 LangChain Tool？ |
| `08-mcp-test.mjs` | 多 MCP Server、远程 HTTP/本地 stdio 协作 | 多服务器工具如何汇聚给同一个模型？ |

## 1. 最小模型调用

```js
const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: { baseURL: process.env.OPENAI_BASE_URL },
});

const response = await model.invoke("介绍一下你自己");
console.log(response.content);
```

- `invoke(input)`：一次完整调用，返回 `AIMessage`，正文通常在 `content`。
- `temperature`：控制采样随机性，不等于“事实正确率”。工具选择、抽取、代码类任务通常从低值开始。
- `baseURL`：本项目通过 OpenAI 兼容接口连接其他供应商。兼容“请求格式”不代表所有能力都兼容，Tool Calling、流式和结构化输出必须按具体模型验证。
- `.env` 只应保存本地密钥，不能提交版本库，也不能通过 System Prompt 暴露给模型。

## 2. 消息不是普通字符串

| 消息 | 谁产生 | 作用 |
|---|---|---|
| `SystemMessage` | 应用 | 定义角色、边界、流程和长期指令 |
| `HumanMessage` | 用户 | 本轮输入 |
| `AIMessage` | 模型 | 文本回答，也可能携带 `tool_calls` |
| `ToolMessage` | 工具执行器 | 把执行结果交还模型，并用 `tool_call_id` 对应原调用 |

![2. 消息不是普通字符串](./diagrams/diagram-02.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-02.mmd)</sub>

关键规则：必须先把带 `tool_calls` 的 `AIMessage` 放进历史，再追加对应的 `ToolMessage`。并行调用时，每个结果都必须使用各自的 `tool_call_id`，否则模型不知道结果属于哪个请求。

## 3. Tool 是“函数 + 给模型看的说明书”

```js
const readFileTool = tool(
  async ({ filePath }) => fs.readFile(filePath, "utf-8"),
  {
    name: "read_file",
    description: "读取指定路径的 UTF-8 文本文件",
    schema: z.object({
      filePath: z.string().describe("相对工作目录或绝对文件路径"),
    }),
  },
);
```

模型通常看不到函数实现，只看到 `name`、`description` 和参数 schema。因此：

- `name` 要稳定、可区分，建议动词开头。
- `description` 要说明何时用、何时不用、返回什么，而不只是重复函数名。
- schema 同时用于模型生成参数和运行时校验；字段描述、枚举、必填/可选会显著影响可靠性。
- 工具结果应该可读且可判错；失败不要吞掉，返回明确错误或抛出可重试异常。
- `bindTools(tools)` 只是向模型声明能力，不会自动执行工具。

### 手写 Agent 循环的状态机

![手写 Agent 循环的状态机](./diagrams/diagram-03.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-03.mmd)</sub>

生产代码还必须增加：最大迭代次数、超时、取消、工具白名单、参数校验、重试策略、人工审批、审计日志和 token/费用预算。

## 4. 文件与命令工具的安全边界

本目录的 Mini Cursor 能读写文件并执行 shell，因此权限接近当前操作系统用户。模型输出不是可信输入。

| 风险 | demo 中的触发点 | 工程做法 |
|---|---|---|
| 路径穿越 | 任意 `filePath` | `resolve()` 后校验必须位于 workspace |
| 任意命令执行 | `shell: true` + 模型生成 `command` | 命令/参数白名单；高风险操作人工确认 |
| 字符串拆参错误 | `command.split(" ")` | 直接维护 `cmd` 与 `args[]`，不要自己解析 shell 语法 |
| 平台差异 | `echo -e`、路径写死 | 用 `process.platform`、`path` 和配置项适配 |
| 日志泄密 | 打印完整参数/内容 | 对 token、密码、个人信息脱敏 |
| 无限循环 | 模型反复调用工具 | `maxIterations`、每工具调用上限和截止时间 |

`spawn(cmd, args, { shell: false })` 通常更容易控制；只有确实需要管道、重定向等 shell 语法时才开启 `shell`。stdio 中的 `inherit` 会把子进程输出直接交给终端，但工具返回给模型的内容需要另外捕获。

## 5. MCP：工具生态的统一插座

如果每个 Agent 都用自己的方式定义工具，客户端和服务端会强耦合。MCP 用统一协议描述工具、资源和提示词，并通过标准传输连接 Host/Client/Server。

![5. MCP：工具生态的统一插座](./diagrams/diagram-04.png)

<sub>[查看 Mermaid 源码](./diagrams/diagram-04.mmd)</sub>

MCP 三种原语：

| 原语 | 控制者 | 用途 | 本项目 |
|---|---|---|---|
| Tool | 模型主导 | 执行动作、动态查询 | `query_user` |
| Resource | 应用主导 | 为模型提供上下文 | `docs://guide` |
| Prompt | 用户主导 | 可复用交互模板 | 尚未演示 |

传输方式：

- `stdio`：客户端启动本地子进程，通过 stdin/stdout 传 JSON-RPC。stdout 只能写协议消息，日志写 stderr。
- Streamable HTTP：远程服务常用，可处理多个连接；认证、会话、超时和网络安全更重要。

`MultiServerMCPClient.getTools()` 会把各 MCP Tool 适配为 LangChain Tool，之后仍然要 `bindTools()` 或交给 Agent。资源不会自动进入模型上下文；本 demo 通过 `listResources()` + `readResource()` 主动读取，再放进 `SystemMessage`。

## 6. 代码审阅时应特别记住

1. `02-tool-file-read.mjs` 的配置写成了 `describe`，LangChain 常用字段是 `description`；应以实际安装版本的类型/运行结果为准。
2. `07-langchain-mcp-test.mjs` 的 Windows 注释旁使用了 `/Users/...` 绝对路径，换机器会失败；应使用 `new URL(..., import.meta.url)` 或配置文件生成路径。
3. `04-all-tools.mjs` 使用 `shell: true` 且没有 workspace 限制，只适合本地学习，不适合直接上线。
4. 只依赖 Tool 描述不能形成安全边界；服务端必须独立鉴权和校验。
5. `08-mcp-test.mjs` 把 `tool_call_id` 写成了 `too_call_id`，会破坏 ToolMessage 与原调用的关联。
6. `08-mcp-test.mjs` 存在硬编码的第三方访问密钥。即使只是学习项目，也应立即在对应平台撤销/轮换，并从 Git 历史和源码移除，改由 `.env` 注入；文档和日志里都不要复制该值。
7. 当前 `package.json` 使用 MCP SDK 1.x；截至本文整理时官方已有 2.x 稳定线，包拆分和注册 API 有迁移差异。学习本 demo 时按锁定版本运行，升级时单独阅读迁移指南。

## 7. 复习卡片

> Tool Calling = 模型生成“调用哪个工具和什么参数”；Agent Runtime = 真正执行、保存状态并循环；MCP = 让不同应用和工具服务用同一种协议对接。

自测：

1. `bindTools()` 为什么不能代替工具执行器？
2. 为什么 `ToolMessage.tool_call_id` 不能随便填？
3. Resource 为什么不会自动被模型看到？
4. 为何 `shell: true` 是高风险边界？
5. 什么时候用本地 Tool，什么时候值得封装为 MCP Server？

## 官方资料

- [LangChain JS：Models、invoke、stream 与 Tool Calling](https://docs.langchain.com/oss/javascript/langchain/models)
- [LangChain JS：Tools](https://docs.langchain.com/oss/javascript/langchain/tools)
- [LangChain JS：Messages](https://docs.langchain.com/oss/javascript/langchain/messages)
- [LangChain JS：MCP 适配器](https://docs.langchain.com/oss/javascript/langchain/mcp)
- [MCP：Server 原语总览](https://modelcontextprotocol.io/specification/2025-06-18/server/index)
- [MCP：Transport](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)
- [MCP TypeScript SDK Server 指南](https://ts.sdk.modelcontextprotocol.io/server)
- [MCP TypeScript SDK 1.x → 2.x 迁移](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/upgrade-to-v2.md)
