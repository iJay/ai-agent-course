// import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
// import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
// import { z } from "zod";

// // 数据库
// const database = {
//   users: {
//     '001': { id: '001', name: '张三', email: 'zhangsan@example.com', role: 'admin' },
//     '002': { id: '002', name: '李四', email: 'lisi@example.com', role: 'user' },
//     '003': { id: '003', name: '王五', email: 'wangwu@example.com', role: 'user' },
//   }
// };

// // 创建MCP Server
// // name和version是MCP Server的唯一标识符，用于在MCP Client中识别MCP Server
// const server = new McpServer({
//   name: 'my-mcp-server',
//   version: '1.0.0',
// })

// // 注册工具：查询用户信息
// server.registerTool(
//   'query_user',
//   {
//     description: '查询数据库中的用户信息。输入用户 ID，返回该用户的详细信息（姓名、邮箱、角色）。',
//     inputSchema: {
//       userId: z.string().describe('用户 ID，例如: 001, 002, 003')
//     }
//   },
//   async ({ userId }) => {
//     console.error('query_user', userId);
//     const user = database.users[userId];
//     if (!user) {
//       return {
//         content: [
//           {
//             type: 'text',
//             text: `用户 ID ${userId} 不存在。可用的 ID: 001, 002, 003`
//           }
//         ]
//       }
//     }
//     return {
//       content: [
//         {
//           type: 'text',
//           text: `用户信息：\n- ID: ${user.id}\n- 姓名: ${user.name}\n- 邮箱: ${user.email}\n- 角色: ${user.role}`
//         }
//       ]
//     }
//   }
// )

// // 注册资源：使用指南 这里的registerResource是注册资源，资源是一些静态文件，比如使用指南、API文档等
// // 资源是一个URI，URI是一个唯一的标识符，URI的格式是：docs://<resource-name>
// server.registerResource(
//   '使用指南',
//   'docs://guide',
//   {
//     description: 'MCP Server 使用文档',
//     mimeType: 'text/plain',
//   },
//   async () => {
//     return {
//       contents: [
//         {
//           uri: 'docs://guide',
//           mimeType: 'text/plain',
//           text: `
//             MCP Server 使用指南
//             功能：提供用户查询等工具。
//             使用：在 Cursor 等 MCP Client 中通过自然语言对话，Cursor 会自动调用相应工具。
//           `,
//         }
//       ]
//     }
//   }
// )

// // StdioServerTransport是提供了标准输入输出流，用于与MCP Client进行交互
// const transport = new StdioServerTransport();
// await server.connect(transport);
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

// 数据库
const database = {
  users: {
    '001': { id: '001', name: '张三', email: 'zhangsan@example.com', role: 'admin' },
    '002': { id: '002', name: '李四', email: 'lisi@example.com', role: 'user' },
    '003': { id: '003', name: '王五', email: 'wangwu@example.com', role: 'user' },
  }
};

const server = new McpServer({
  name: 'my-mcp-server',
  version: '1.0.0',
});


// 注册工具：查询用户信息
server.registerTool('query_user', {
  description: '查询数据库中的用户信息。输入用户 ID，返回该用户的详细信息（姓名、邮箱、角色）。',
  inputSchema: {
    userId: z.string().describe('用户 ID，例如: 001, 002, 003'),
  },
}, async ({ userId }) => {
  const user = database.users[userId];

  if (!user) {
    return {
      content: [
        {
          type: 'text',
          text: `用户 ID ${userId} 不存在。可用的 ID: 001, 002, 003`,
        },
      ],
    };
  }

  return {
    content: [
      {
        type: 'text',
        text: `用户信息：\n- ID: ${user.id}\n- 姓名: ${user.name}\n- 邮箱: ${user.email}\n- 角色: ${user.role}`,
      },
    ],
  };
});


server.registerResource('使用指南', 'docs://guide', {
  description: 'MCP Server 使用文档',
  mimeType: 'text/plain',
}, async () => {
  return {
    contents: [
      {
        uri: 'docs://guide',
        mimeType: 'text/plain',
        text: `MCP Server 使用指南

功能：提供用户查询等工具。

使用：在 Cursor 等 MCP Client 中通过自然语言对话，Cursor 会自动调用相应工具。`,
      },
    ],
  };
});


const transport = new StdioServerTransport();
await server.connect(transport);    