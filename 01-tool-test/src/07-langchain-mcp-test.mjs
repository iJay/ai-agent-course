import { HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import { ChatOpenAI } from "@langchain/openai";
import chalk from "chalk";
import 'dotenv/config';

const model = new ChatOpenAI({
  modelName: 'qwen-plus',
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0, // temperature 代表ai的创造性 越小，越稳定，越保守，严格按照指令来不做自己发挥。
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  }
})

const mcpClient = new MultiServerMCPClient({
  mcpServers: {
    'my-mcp-server': {
      command: 'node',
      args: [
        "/Users/hblx2/Desktop/myDoc/ai/ai-agent-course/01-tool-test/src/06-my-mcp-server.mjs" // window环境
        // "/Users/mac/Desktop/iDoc/Programming/code/ai-agent-course/tool-test/src/my-mcp-server.mjs" // mac 环境
      ]
    }
  }
})

const tools = await mcpClient.getTools();
const modelWithTools = model.bindTools(tools);

const res = await mcpClient.listResources()

let resourceContent = ''
for (const [serverName, resources] of Object.entries(res)) {
  for (const resource of resources) {
    const content = await mcpClient.readResource(serverName, resource.uri);
    resourceContent += content[0].text
  }
}

async function runAgentWithTools(query) {
  const messages = [
    // 静态信息可以放到system message里 也可以在human message，总之是作为信息引用的
    new SystemMessage(resourceContent),
    new HumanMessage(query)
  ]

  while(true) {
    console.log(chalk.bgGreen(`⏳ 正在等待 AI 思考...`));
    const response = await modelWithTools.invoke(messages)
    messages.push(response);

    // 检查工具是否调用
    if (!response.tool_calls || response.tool_calls.length === 0) {
      console.log(`\n✨ AI 最终回复:\n${response.content}\n`);
      return response.content
    }

    console.log(chalk.bgBlue(`🔍 检测到 ${response.tool_calls.length} 个工具调用`));
    console.log(chalk.bgBlue(`🔍 工具调用: ${response.tool_calls.map(t => t.name).join(', ')}`));

    for(const toolCall of response.tool_calls) {
      const foundTool = tools.find(t => t.name === toolCall.name)
      if (foundTool) {
        const toolResult = await foundTool.invoke(toolCall.args)
        messages.push(
          new ToolMessage({
            content: toolResult,
            tool_call_id: toolCall.id
          })
        )
      }
    }
  }
  return messages[messages.length - 1].content
}

await runAgentWithTools("查一下用户 002 的信息");
// await runAgentWithTools("MCP server的使用指南是什么？");
// 关闭node my-mcp-server.mjs这个子进程
await mcpClient.close();