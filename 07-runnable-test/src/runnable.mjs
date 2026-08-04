// runnable可以让我们声明式的写代码，从写逻辑变成组装chain
import 'dotenv/config';
import { StructuredOutputParser } from "@langchain/core/output_parsers";
import { PromptTemplate } from "@langchain/core/prompts";
import { ChatOpenAI } from "@langchain/openai";
import { RunnableSequence } from "@langchain/core/runnables";
import { z } from "zod";

const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  },
});

const outputParser = StructuredOutputParser.fromZodSchema(z.object({
  translation: z.string().describe("翻译后的英文文本"),
  keywords: z.array(z.string()).length(3).describe("3个关键词")
}));

const promptTemplate = PromptTemplate.fromTemplate(
  `
    将以下文本翻译成英文，然后总结为3个关键词。\n\n文本：{text}\n\n{format_instructions}
  `
);

// const chain = RunnableSequence.from(
//   [
//     promptTemplate,
//     model,
//     outputParser
//   ]
// )

// 还可以直接pipe链式调用
const chain = promptTemplate.pipe(model).pipe(outputParser)

const input = {
  text: 'LangChain 是一个强大的 AI 应用开发框架',
  format_instructions: outputParser.getFormatInstructions()
}

const result = await chain.invoke(input);

console.log('✅ 最终结果:');
console.log(result);