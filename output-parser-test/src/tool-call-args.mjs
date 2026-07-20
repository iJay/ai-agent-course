import 'dotenv/config';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

// 初始化模型
const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
      baseURL: process.env.OPENAI_BASE_URL,
  },
});

// 定义结构化输出的schema
// 定义结构化输出的 schema
const scientistSchema = z.object({
  name: z.string().describe("科学家的全名"),
  birth_year: z.number().describe("出生年份"),
  nationality: z.string().describe("国籍"),
  fields: z.array(z.string()).describe("研究领域列表"),
});

const modelWithTool = model.bindTools([
  {
    name: "extract_scientist_info",
    description: "提取和结构化科学家的详细信息",
    schema: scientistSchema
  }
])

// 调用模型
const response = await modelWithTool.invoke("介绍一下爱因斯坦");
console.log('response.tool_calls:',response.tool_calls)

// 获取结构化结果
const result = response.tool_calls[0].args;
console.log("结构化结果:", JSON.stringify(result, null, 2));
console.log(`\n姓名: ${result.name}`);
console.log(`出生年份: ${result.birth_year}`);
console.log(`国籍: ${result.nationality}`);
console.log(`研究领域: ${result.fields.join(', ')}`);

/**
 * 这种方式比outputparser更好。因为模型训练的时候就保证了生成toolcalls的参数一定是符合格式要求的，
 * 如果不符合，会重新生成。如果只是要求结构化返回数据，用tool就行了。所以，现在获取结构化数据一般会用withStructuredOutput这个api
 * 它会判断模型是否支持toolcalls，支持的话就用tool的方式获取结构化数据，否则用outputparser的方式，不用我们自己去处理。
 * 如果流式打印返回数据的场景，还是需要outputparser的。而且还有一些非json格式的，比如XML、YAML等格式的内容，也要用outputparser。
 */
