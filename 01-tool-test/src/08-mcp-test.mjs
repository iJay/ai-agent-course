import { HumanMessage, ToolMessage, SystemMessage } from "@langchain/core/messages";
import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import { ChatOpenAI } from "@langchain/openai";
import chalk from "chalk";
import 'dotenv/config';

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
        "/Users/hblx2/Desktop/myDoc/ai/ai-agent-course/01-tool-test/src/06-my-mcp-server.mjs" // window环境
        // "/Users/mac/Desktop/iDoc/Programming/code/ai-agent-course/tool-test/src/my-mcp-server.mjs" // mac 环境
      ]
    },
    "amap-maps-streamableHTTP": {
      url: "https://mcp.amap.com/mcp?key=18ed267c14cf0e602091493de6705113"
    },
    "filesystem": {
      command: "npx",
      "args": [
        "-y",
        "@modelcontextprotocol/server-filesystem",
        ...(process.env.ALLOWED_PATHS.split(',') || '')
      ]
    },
    "chrome-devtools": {
      "command": "npx",
      "args": [
        "-y",
        "chrome-devtools-mcp@latest"
      ]
    }
  }
})

const tools = await mcpClient.getTools();
const modelWithTools = model.bindTools(tools);
const res = await mcpClient.listResources();
let resourceContent = ''
for (const [serverName, resources] of Object.entries(res)) {
  for (const resource of resources) {
    const content = await mcpClient.readResource(serverName, resource.uri);
    resourceContent += content[0].text
  }
}

async function runAgentwithTools(query) {
  const messages = [
    new SystemMessage(resourceContent),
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

        // 确保content是字符串类型
        let contentStr = ''
        if (typeof toolResult === 'string') {
          contentStr = toolResult
        } else if (toolResult && toolResult.text) {
          // FuleSystem MCP封装的这些tool返回的是对象。有text属性
          contentStr = toolResult.text
        }
        messages.push(
          new ToolMessage(
            {
              content: contentStr,
              too_call_id: toolCall.id
            }
          )
        )
      }
    }
  }
  return messages[messages.length - 1].content;
}
// await runAgentWithTools("北京南站附近的5个酒店，以及去的路线");
// await runAgentWithTools('北京南站附近的5个酒店，以及去的路线，路线规划生成文档保存到 /Users/hblx2/Desktop/myDoc/ai/ai-agent-course/01-tool-test/src 的一个 md 文件');

await runAgentwithTools('上海虹桥动车站点附近的3个酒店，如果有图片的话拿到酒店图片，打开浏览器，展示酒店的图片，每个 tab 一个 url 展示，并且在把那个页面标题改为酒店名。')
await mcpClient.close();