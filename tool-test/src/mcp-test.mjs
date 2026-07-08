import { HumanMessage, ToolMessage } from "@langchain/core/messages";
import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import { ChatOpenAI } from "@langchain/openai";
import chalk from "chalk";
import dotenv from 'dotenv';

dotenv.config()

const model = new ChatOpenAI({
  modelName: 'qwen-plus',
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  }
})

const mcpClient = new MultiServerMCPClient({
  mcpServers: {
    "my-mcp-server": {
      command: "node",
      args: [
        "/Users/mac/Desktop/iDoc/Programming/code/ai-agent-course/tool-test/src/my-mcp-server.mjs"
      ]
    },
    // "amap-maps-streamableHTTP": {
    //   url: "https://mcp.amap.com/mcp?key=18ed267c14cf0e602091493de6705113"
    // }
  }
})

const tools = await mcpClient.getTools();
const modelWithTools = model.bindTools(tools);

async function runAgentwithTools(query) {
  const messages = [
    new HumanMessage(query)
  ]

  while(true) {
    console.log(chalk.bgGreen(`正在等待AI思考...`))
    const response = await modelWithTools.invoke(messages);
    messages.push(response);

    // 检查是否有工具调用
    if (!response.tool_calls || response.tool_calls.length === 0) {
      console.log(`\n AI最终回复： \n${response.content}\n`)
      return response.content;
    }

    console.log(chalk.bgBlue(`🔍 检测到 ${response.tool_calls.length} 个工具调用`));
    console.log(chalk.bgBlue(`🔍 工具调用: ${response.tool_calls.map(t => t.name).join(', ')}`));

    for (const toolCall of response.tool_calls) {
      const foundTool = tools.find(t => t.name === toolCall.name)
      if (foundTool) {
        const toolResult = await foundTool.invoke(toolCall.args);
        messages.push(
          new ToolMessage(
            {
              content: toolResult,
              too_call_id: toolCall.id
            }
          )
        )
      }
    }
  }
  return messages[messages.length - 1].content;
}

await runAgentwithTools('北京南站附近的酒店，以及去的路线')
await mcpClient.close();