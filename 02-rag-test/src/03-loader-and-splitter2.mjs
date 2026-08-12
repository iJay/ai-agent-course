import "dotenv/config.js"
import "cheerio"
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio"
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters"
import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai"
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory"

// llm模型
const model = new ChatOpenAI({
  model: process.env.MODEL_NAME,
  temperature: 0,
  apiKey: process.env.OPENAI_API_KEY,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL
  }
})

// 嵌入模型
const embeddings = new OpenAIEmbeddings({
  apiKey: process.env.OPENAI_API_KEY,
  model: process.env.EMBEDDINGS_MODEL_NAME,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL
  }
})

// 文档的转化和分割
const cheerioLoader = new CheerioWebBaseLoader(
  'https://juejin.cn/post/7233327509919547452',
  {
    selector: '.main-area p'
  }
)

const documents = await cheerioLoader.load()
console.assert(documents.length === 1)

console.log("documents==============\n", documents[0].pageContent.length);

const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: 400,
  chunkOverlap: 50, // 通常设置为chunk Size的10%-20% 换取模型对上文理解的完整性
  separators: ['。', '！', '？']
})

const splitDocuemnts = await textSplitter.splitDocuments(documents)
console.log("splitDocuemnts==============\n", `文档分割完成${splitDocuemnts.length} 个分块`);

console.log("正在创建向量存储，请稍等...");
const vectorStore = await MemoryVectorStore.fromDocuments(splitDocuemnts, embeddings)
console.log("向量存储创建完成");

const retriever = vectorStore.asRetriever({ k: 2 })

const questions = [
  "父亲的去世对作者的人生态度产生了怎样的根本性逆转？"
]

for (const question of questions) {
  console.log("=".repeat(80));
  console.log(`问题: ${question}`);
  console.log("=".repeat(80));

  // 使用retriever获取文档
  const retrievedDocs = await retriever.invoke(question)

  // 使用similaritySearchWithScore 获取相似度评分
  const scoredResults = await vectorStore.similaritySearchWithScore(question, 2)
  console.log("scoredResults==============\n", scoredResults);

  // 打印用到的文档和相似度评分
  console.log("\n【检索到的文档及相似度评分】");

  retrievedDocs.forEach((doc, i) => {
    const scoredResult = scoredResults.find(([scoredDoc]) => scoredDoc.pageContent === doc.pageContent)
    const score = scoredResult ? scoredResult[1] : null;
    const similarity = score !== null ? (1 - score).toFixed(4) : "N/A";

    console.log(`\n[文档 ${i + 1}] 相似度: ${similarity}`);
    console.log(`内容: ${doc.pageContent}`);
    if (doc.metadata && Object.keys(doc.metadata).length > 0) {
      console.log(`元数据: ${JSON.stringify(doc.metadata)}`);
    }
    console.log("=".repeat(80));
  })
  // 构建prompt
  const context = retrievedDocs.map((doc, i) => `[片段${i + 1}]\n${doc.pageContent}`).join("\n\n━━━━━\n\n")
  const prompt=`你是一个文章辅助阅读助手，根据文章内容来解答：
                文章内容：${context}
                问题：${question}
                你的回答：`
  console.log("In [AI回答]");
  const response = await model.invoke(prompt);
  console.log(response .content);
  console.log("\n");
}