import 'dotenv/config';
import { ChatOpenAI } from "@langchain/openai";
import { InMemoryChatMessageHistory } from "@langchain/core/chat_history";
import { HumanMessage, SystemMessage, AIMessage, getBufferString } from "@langchain/core/messages";

const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
      baseURL: process.env.OPENAI_BASE_URL,
  },
});

// ========== 总结策略演示（基于会话数量） ==========
// 总结历史对话的函数
async function summarizeHistory(messages) {
  if (messages.length === 0) return "";
  
  // getBufferString本质上就是把 Message[] 转换成一个适合给 LLM 阅读的纯文本字符串
  /**
   * 这里messages在langchain中的内部数据结构如下：
   * [
   * HumanMessage {
    * "content": "我想学做红烧肉，你能教我吗？",
    * "additional_kwargs": {},
    * "response_metadata": {}
    * }
    * AIMessage {
    * "content": "当然可以！红烧肉是一道经典的中式菜肴。首先需要准备五花肉、冰糖、生抽、老抽、料酒等材料。",
    * "additional_kwargs": {},
    * "response_metadata": {},
    * "tool_calls": [],
    * "invalid_tool_calls": []
    * }
    * ...]
   * 把整段历史对话嵌入一条总结 Prompt 的文本里面需要使用 getBufferString 转换成纯文本字符串
   */
  // 转化之前打印一下messages
  console.log("转化之前打印一下messages", messages);
  const conversationText = getBufferString(messages, "用户", "助手"); // 这里如果不替换，默认就是 "Human" 如： Human: 我想学做红烧肉 // 这里如果不替换，默认就是 "AI" 如： AI: 当然可以
  console.log("转化之后打印一下conversationText", conversationText);
  const summaryPrompt = `
    请总结以下对话的核心内容，保留重要信息：${conversationText}
    总结：
  `;
  const summaryResponse = await model.invoke([new SystemMessage(summaryPrompt)]);
  return summaryResponse.content;
}
async function summarizationMemoryDemo () {
  const history = new InMemoryChatMessageHistory();

  const maxMessages = 6 // 超过 6 条消息时触发总结
  const messages = [
    { type: 'human', content: '我想学做红烧肉，你能教我吗？' },
    { type: 'ai', content: '当然可以！红烧肉是一道经典的中式菜肴。首先需要准备五花肉、冰糖、生抽、老抽、料酒等材料。' },
    { type: 'human', content: '五花肉需要切多大块？' },
    { type: 'ai', content: '建议切成3-4厘米见方的块，这样既容易入味，口感也更好。切好后可以用开水焯一下去除血沫。' },
    { type: 'human', content: '炒糖色的时候有什么技巧吗？' },
    { type: 'ai', content: '炒糖色是关键步骤。用小火慢慢炒，等冰糖完全融化变成焦糖色，冒小泡时就可以下肉了。注意不要炒过头，否则会发苦。' },
    { type: 'human', content: '需要炖多长时间？' },
    { type: 'ai', content: '一般需要炖40-60分钟，用小火慢炖，直到肉变得软糯入味。可以用筷子戳一下，能轻松戳透就说明好了。' },
    { type: 'human', content: '最后收汁的时候要注意什么？' },
    { type: 'ai', content: '收汁时要用大火，不断翻动，让汤汁均匀包裹在肉块上。看到汤汁变得浓稠，颜色红亮就可以出锅了。' },
  ];
  // 添加所有消息
  for(const msg of messages) {
    if (msg.type === 'human') {
      history.addUserMessage(new HumanMessage(msg.content));
    } else {
      history.addAIMessage(new AIMessage(msg.content));
    }
  }

  let allMessages = await history.getMessages();

  console.log(`原始消息数量: ${allMessages.length}`);
  console.log("原始消息:", allMessages.map(m => `${m.constructor.name}: ${m.content}`).join('\n  '));

  // 如果消息过多，触发总结
  if (allMessages.length > maxMessages) {
    const keepRecent = 2; // 保留最近2条的消息数量

    // 分离要保留的消息和要总结的消息
    const recentMessages = allMessages.slice(-keepRecent);
    const messagesToSummarize = allMessages.slice(0, -keepRecent);

    console.log("\n💡 历史消息过多，开始总结...");
    console.log(`📝 将被总结的消息数量: ${messagesToSummarize.length}`);
    console.log(`📝 将被保留的消息数量: ${recentMessages.length}`);

    // 总结被丢弃旧消息
    const summary = await summarizeHistory(messagesToSummarize);

    const summaryHistoryMessages = new SystemMessage(`以下是之前聊天的摘要：${summary}`)

    // 清空历史消息 只保留最近的消息
    await history.clear();
    // 把摘要重新存进 history
    history.addMessage(summaryHistoryMessages);
    for (const msg of recentMessages) {
      await history.addMessage(msg);
    }
    console.log(`\n保留消息数量: ${recentMessages.length}`);
    console.log("保留的消息:", recentMessages.map(m => `${m.constructor.name}: ${m.content}`).join('\n  '));
    console.log(`\n总结内容（不包含保留的消息）: ${summary}`);
  } else {
    console.log("\n消息数量未超过阈值，无需总结");
  }
  const question = '我之前问你的糖色有什么技巧？'
  const answer = await model.invoke([...(await history.getMessages()), new HumanMessage(question)]);
  console.log(`\n回答: ${answer.content}`);
}
summarizationMemoryDemo().catch(console.error);
/**
 *             用户和 AI 聊天
                     │
                     ▼
        InMemoryChatMessageHistory
                     │
                     ▼
             当前有多少条消息？
                     │
          ┌──────────┴──────────┐
          │                     │
       <= 6条                  > 6条
          │                     │
       不处理                   ▼
                        拆分历史消息
                             │
                   ┌─────────┴─────────┐
                   │                   │
             老消息 1~8          最近消息 9~10
                   │                   │
                   ▼                   │
          getBufferString()            │
                   │                   │
                   ▼                   │
             文本形式对话              │
                   │                   │
                   ▼                   │
                  LLM                  │
                   │                   │
                   ▼                   │
                 summary               │
                   │                   │
                   └──────────┬────────┘
                              ▼
                       下一轮上下文

                     summary
                        +
                 recentMessages
                        +
                   newMessage
 */