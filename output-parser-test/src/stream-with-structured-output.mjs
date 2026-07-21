import 'dotenv/config';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
      baseURL: process.env.OPENAI_BASE_URL,
  },
});

// 使用 zod 定义结构化输出格式
const schema = z.object({
  name: z.string().describe("姓名"),
  birth_year: z.number().describe("出生年份"),
  death_year: z.number().describe("去世年份"),
  nationality: z.string().describe("国籍"),
  occupation: z.string().describe("职业"),
  famous_works: z.array(z.string()).describe("著名作品列表"),
  biography: z.string().describe("简短传记")
});

// 底层是tool calls 但是这里会在json生成完通过后校验后再返回，所以只有一个chunk包含完整json 这样明显不是真的流式
// 给原始 LLM 增加“结构化输出能力”，返回一个新的 Runnable 模型。
const structuredModel = model.withStructuredOutput(schema);
// 此时 LangChain 内部会做类似：
/*```json
  schema
  |
  +----------------+
  |                |
  v                v
  Tool Schema       Output Parser
  (支持tool模型)    (不支持tool模型)
  根据模型能力选择实现方式。
*/
const prompt = `详细介绍莫扎特的信息。`;

console.log("🌊 流式结构化输出演示（withStructuredOutput）\n");

try {
  const stream = await structuredModel.stream(prompt);
  let chunkCount = 0;
  let result = '';

  console.log("📡 接收流式数据:\n");
  console.log('stream', JSON.stringify(stream, null, 2));

  // stream 是结构化对象的流
  for await (const chunk of stream) {
    chunkCount++;
    result = chunk;
    console.log(`[Chunk ${chunkCount}]`);
    console.log(JSON.stringify(chunk, null, 2));
  }

  console.log(`\n✅ 共接收 ${chunkCount} 个数据块\n`);

  if (result) {
    console.log("📊 最终结构化结果:\n");
    console.log(JSON.stringify(result, null, 2));

    console.log("\n📝 格式化输出:");
    console.log(`姓名: ${result.name}`);
    console.log(`出生年份: ${result.birth_year}`);
    console.log(`去世年份: ${result.death_year}`);
    console.log(`国籍: ${result.nationality}`);
    console.log(`职业: ${result.occupation}`);
    console.log(`著名作品: ${result.famous_works.join(', ')}`);
    console.log(`传记: ${result.biography}`);
}

} catch (error) {
  console.error("\n❌ 错误:", error.message);
}
