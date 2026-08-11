import 'dotenv/config';
import { HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import { executeCommandTool, listDirectoryTool, readFileTool, writeFileTool } from './04-all-tools.mjs';
import chalk from 'chalk';

const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  }
})

const tools = [
  readFileTool,
  writeFileTool,
  executeCommandTool,
  listDirectoryTool,
]

// 绑定工具到模型
const modelWithTools = model.bindTools(tools);

// agent 执行函数
async function runAgentWithTools(query) {
  const messages = [
    // 设定模型行为规则（最高优先级上下文）
    // 不参与对话内容本身，控制模型“角色 / 行为边界 / 输出风格”，通常放在最前
    new SystemMessage( //（系统指令）
      `
        你是一个项目管理助手，使用工具完成任务。
        当前工作目录: ${process.cwd()}
        工具：
        1. read_file: 读取文件
        2. write_file: 写入文件
        3. execute_command: 执行命令（支持 workingDirectory 参数）
        4. list_directory: 列出目录
        重要规则：
        - execute_command 重要规则：
        - workingDirectory 参数会自动切换到指定目录
        - 当使用 workingDirectory 时，绝对不要在 command 中使用 cd
        - 错误示例: { command: "cd react-todo-app && npm install", workingDirectory: "react-todo-app" }
        这是错误的！因为 workingDirectory 已经在 react-todo-app 目录了，再 cd react-todo-app 会找不到目录
        - 正确示例: { command: "npm install", workingDirectory: "react-todo-app" }
        这样就对了！workingDirectory 已经切换到 react-todo-app，直接执行命令即可
        - write_file重要规则：当写入 React 组件文件（如 App.tsx）时，如果存在对应的 CSS 文件（如 App.css），在其他 import 语句后加上这个 css 的导入
        - 
      `
    ),
    // （用户消息）真实用户输入
    new HumanMessage(query)
  ]

  while (true) {
    console.log(chalk.bgGreen(`⏳ 正在等待 AI 思考...`));
    const response = await modelWithTools.invoke(messages);
    // 此时response 是一个 AIMessageChunk 对象，包含 content 和 tool_calls 属性
    // content 是模型生成的文本内容
    // tool_calls 是模型调用的工具列表
    // 将 response 添加到 messages 中
    console.log(response);
    messages.push(response);

    // 检查是否有工具调用
    if(!response.tool_calls || response.tool_calls.length === 0) {
      console.log(`\n✨ AI 最终回复:\n${response.content}\n`);
      return response.content;
    }

    // 执行工具调用
    for(const toolCall of response.tool_calls) {
      const foundTool = tools.find(t => t.name === toolCall.name)
      if (foundTool) {
        const toolResult = await foundTool.invoke(toolCall.args);
        messages.push(
          new ToolMessage({ // （工具返回结果）工具执行结果回传给模型
            content: toolResult,
            tool_call_id: toolCall.id,
          })
        )
      }
    }
  }
  return messages[messages.length - 1].content;
}
// echo 在 windows 可能不支持，可以去掉 echo 试试，不一定需要用户选择，或者换成 windows 的命令写法
const case1 = `
    创建一个功能丰富的 React TodoList 应用：
    1. 创建项目：echo -e "n\nn" | npm create vite react-todo-app --template react-ts
    2. 修改 src/App.tsx，实现完整功能的 TodoList：
    - 添加、删除、编辑、标记完成
    - 分类筛选（全部/进行中/已完成）
    - 统计信息显示
    - localStorage 数据持久化
    3. 添加复杂样式：
    - 渐变背景（蓝到紫）
    - 卡片阴影、圆角
    - 悬停效果
    4. 添加动画：
    - 添加/删除时的过渡动画
    - 使用 CSS transitions
    5. 列出目录确认

    注意：使用 npm，功能要完整，样式要美观，要有动画效果

    之后在 react-todo-app 项目中：
    1. 使用 npm install 安装依赖
    2. 使用 npm run dev 启动服务器
`;

try {
  await runAgentWithTools(case1);
} catch (error) {
  console.error(`\n❌ 错误: ${error.message}\n`);
}

/**
 * 整体流程
1.初始化大模型
2.创建工具函数，并绑定到到模型
3.设定人设以及用户问题
4.执行第一轮调用，并放在历史中，拿到tool_calls，存在则代表大模型想要继续执行
5.循环tool_calls，依次调用对应的工具，并拿到执行的结果
6.将工具执行结果以及工具id存储到历史对话
7.根据历史记录再次进行调用，并输出最终结果
 */