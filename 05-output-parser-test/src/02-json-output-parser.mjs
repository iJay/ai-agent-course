import 'dotenv/config';
import { ChatOpenAI } from '@langchain/openai';
import { JsonOutputParser } from '@langchain/core/output_parsers';

// 初始化模型
const model = new ChatOpenAI({
  modelName: 'qwen-plus' || process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
      baseURL: process.env.OPENAI_BASE_URL,
  },
});

const parser = new JsonOutputParser(); // Class for parsing the output of an LLM into a JSON object.

// 简单的问题，要求 JSON 格式返回
// getFormatInstructions()方法， Return a string describing the format of the output.
const question = `请介绍一下爱因斯坦的信息。请以 JSON 格式返回，包含以下字段：name（姓名）、birth_year（出生年份）、nationality（国籍）、major_achievements（主要成就，数组）、famous_theory（著名理论）。${parser.getFormatInstructions()}`;
console.log('question:',question)
try {
  console.log("🤔 正在调用大模型（使用 JsonOutputParser)...\n");
  const response = await model.invoke(question);
  console.log("📤 模型原始响应:\n");
  console.log(response.content);

  // parse方法， Parse the output of an LLM call.
  const jsonResult = await parser.parse(response.content);
  console.log("✅ JsonOutputParser 自动解析的结果:\n");
  console.log(jsonResult);
  console.log(`姓名: ${jsonResult.name}`);
  console.log(`出生年份: ${jsonResult.birth_year}`);
  console.log(`国籍: ${jsonResult.nationality}`);
  console.log(`著名理论: ${jsonResult.famous_theory}`);
  console.log(`主要成就:`, jsonResult.major_achievements);
} catch (error) {
  console.error("❌ 错误:", error.message);
}