import { tool } from "@langchain/core/tools";
import z from "zod";
import fs from 'node:fs/promises';
import path from "node:path";
import { spawn } from "node:child_process";

// 读取文件工具
const readFileTool = tool(
  async ({ filePath }) => {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      console.log(`[工具调用-读取文件] read_file("${filePath}") - 成功读取${content.length}字节`)
      return `文件内容:\n${content}`;
    } catch (error) {
      console.error(`[工具调用-读取文件] read_file("${filePath}") - 错误: ${error.message}`)
      return `读取文件失败: ${error.message}`;
    }
  },
  // 总之这里的第二个参数name、description、schema 是给大模型理解调用工具的
  {
    name: 'read_file',
    // LLM 根本不会阅读你的函数代码 description决定了模型什么时候会选择这个 Tool，所以要在这里描述清楚
    description: '读取指定路径的文件内容',
    schema: z.object({ // 描述参数结构，并在运行时校验参数
      filePath: z.string().describe('文件路径') // 解释每个参数的含义，帮助模型生成正确的参数
    })
  }
)
// 写入文件工具
const writeFileTool = tool(
  async ({ filePath, content}) => {
    try {
      const dir = path.dirname(filePath) // 获取文件所在目录
      await fs.mkdir(dir, { recursive: true }) // 递归创建目录
      await fs.writeFile(filePath, content, 'utf-8') // 写入文件
      console.log(`[工具调用-写入文件] write_file("${filePath}") - 成功写入${content.length}字节`)
      return `写入文件成功: ${filePath}`;
    } catch (error) {
      console.error(`[工具调用-写入文件] write_file("${filePath}") - 错误: ${error.message}`)
      return `写入文件失败: ${error.message}`;
    }
  },
  {
    name: 'write_file',
    description: '向指定路径写入文件内容，自动创建目录',
    schema: z.object({
      filePath: z.string().describe('文件路径'),
      content: z.string().describe('要写入的文件内容')
    })
  }
)
// 执行命令工具（带实时输出）
const executeCommandTool = tool(
  async ({ command, workingDirectory }) => {
    const cwd = workingDirectory || process.cwd();
    console.log(`[工具调用-执行命令] execute_command("${command}")${workingDirectory ? ` - 工作目录: ${workingDirectory}` : ''}`)
    return new Promise((resolve, reject) => {
      // 解析命令和参数
      const [cmd, ...args] = command.split(' ');
      const child = spawn(
        cmd,
        args,
        {
          cwd,
          stdio: 'inherit',
          shell: true
        }
      )
      let errorMsg = '';

      child.on('error', (error) => {
        errorMsg = error.message;
      })

      child.on('close', (code) => {
        if (code === 0) {
          console.log(`[工具调用-执行命令] execute_command("${command}") - 成功执行，退出码: ${code}`)
          const cwdInfo = workingDirectory
            ? `\n\n重要提示：命令在目录 "${workingDirectory}" 中执行成功。如果需要在这个项目目录中继续执行命令，请使用 workingDirectory: "${workingDirectory}" 参数，不要使用 cd 命令。`
            : '';
          resolve(`命令执行成功: ${command}${cwdInfo}`);
        } else {
          console.log(`[工具调用-执行命令] execute_command("${command}") - 执行失败，退出码: ${code}`)
          resolve(`命令执行失败，退出码: ${code}${errorMsg ? '\n错误: ' + errorMsg : ''}`);
        }
      })
    })
  },
  {
    name: 'execute_command',
    description: '执行系统命令，支持制定工作目录，实时显示输出',
    schema: z.object({
      command: z.string().describe('要执行的命令'),
      workingDirectory: z.string().optional().describe('工作目录（推荐指定）')
    })
  }
)

// 列出目录内容工具
const listDirectoryTool = tool(
  async ({ directoryPath }) => {
    try {
      const files = await fs.readdir(directoryPath);
      console.log(`[工具调用-列出目录] list_directory("${directoryPath}") - 成功列出${files.length}个文件和文件夹`)
      return `目录内容:\n${files.map(f => `- ${f}`).join('\n')}`;
    } catch (error) {
      console.error(`[工具调用-列出目录] list_directory("${directoryPath}") - 错误: ${error.message}`)
      return `列出目录失败: ${error.message}`;
    }
  },
  {
    name: 'list_directory',
    description: '列出指定目录下的所有文件和文件夹',
    schema: z.object({
      directoryPath: z.string().describe('目录路径')
    })
  }
)

export { readFileTool, writeFileTool, executeCommandTool, listDirectoryTool };