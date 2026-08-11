import 'dotenv/config';
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import fs from 'node:fs/promises';
import z from 'zod';
import { tool } from '@langchain/core/tools';

const model = new ChatOpenAI({
  modelName: process.env.MODEL_NAME || 'qwen-coder-turbo',
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0, // temperature 代表ai的创造性 越小，越稳定，越保守，严格按照指令来不做自己发挥。
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  }
})

// tool
const readFileTool = tool(
  async ({ filePath }) => {
    const content = await fs.readFile(filePath, 'utf-8');
    console.log(`  [工具调用] read_file（"${filePath}"）- 成功读取${content.length}字节`)
    return `文字内容：\n${content}`;
  },
  {
    name: 'read_file', // 工具名称
    describe: '用此工具来读取文件内容。当用户要求读取文件、查看代码、分析文件内容时，调用此工具。输入文件路径（可以是相对路径或绝对路径）。', // 工具的描述
    schema: z.object({ // 工具的参数
      filePath: z.string().describe('要读取的文件路径')
    })
  }
)

const tools = [ readFileTool ]

const modelWithTools = model.bindTools(tools);

const messages = [
  new SystemMessage(
    `你是一个代码助手，可以使用工具读取文件并解释代码。
      工作流程：
      1. 用户要求读取文件时，立即调用 read_file 工具
      2. 等待工具返回文件内容
      3. 基于文件内容进行分析和解释

      可用工具：
      - read_file: 读取文件内容（使用此工具来获取文件内容）`
  ),
  new HumanMessage(
    `请读取 ./src/02-tool-file-read.mjs 文件内容并解释代码`
  )
]

let response = await modelWithTools.invoke(messages);
console.log("第一次绑定工具调用后的ai回复：", response);

// 把ai返回的消息放到messages数组里，也就是对话记录。
messages.push(response);

// 循环执行工具，直到没有工具调用为止
while(response.tool_calls && response.tool_calls.length > 0) {
  console.log(`\n检测到 ${response.tool_calls.length} 个工具调用`);

  // 执行所有工具调用
  const toolResults = await Promise.all(
    response.tool_calls.map(async (toolCall) => {
      const tool = tools.find(t => t.name === toolCall.name) // 根据AI返回的tool_call信息查找本地定义的工具
      if (!tool) {
        return `[错误] 未找到工具: ${toolCall.name}`;
      }
      console.log(`开始  [执行工具] ${toolCall.name}(${JSON.stringify(toolCall.args)})`)
      try {
        // 调用查找到的工具，并传入工具的参数
        const result = await tool.invoke(toolCall.args);
        return result;
      } catch (error) {
        console.error(`错误： ${error.message}`);
      }
    })
  )
  // 将工具结果添加到历史
  response.tool_calls.forEach((toolCall, index) => {
    messages.push(
      new ToolMessage({
        content: toolResults[index],
        tool_call_id: toolCall.id, // 这里要用toolCall对应的id来关联执行结果
      })
    )
  })
  console.log("工具调用结果：", toolResults);
  // 再次调用模型，传入所有工具调用的结果
  response = await modelWithTools.invoke(messages);
}

console.log(`\n[最终结果]：`);
console.log(response.content);

/**
 * SystemMessage 设置AI是谁 可以干什么 有什么能力 以及一些回答、行为的规范等
 * HumanMessage 用户输入的信息
 * AIMessage AI回复的消息
 * ToolMessage 调用工具的结果返回
 */
