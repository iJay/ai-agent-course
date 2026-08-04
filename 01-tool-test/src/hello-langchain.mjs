import dotenv from 'dotenv';
import { ChatOpenAI } from "@langchain/openai";

dotenv.config()

const model = new ChatOpenAI({
  modelName: 'qwen-plus',
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0, // temperature 代表ai的创造性 越小，越稳定，越保守，严格按照指令来不做自己发挥。
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  }
})
const response = await model.invoke("介绍一下你自己");
console.log(response.content);