import "dotenv/config.js"
import "cheerio"
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio"
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters"

const cheerioLoader = new CheerioWebBaseLoader(
  'https://juejin.cn/post/7233327509919547452',
  {
    selector: '.main-area p'
  }
)

const documents = await cheerioLoader.load()
console.log("documents==============\n", documents);

const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: 400, // 每个分块的字符数
  chunkOverlap: 50, // 分块重叠的字符数
  separators: ['。', '！', '？'] // 分隔符，分割符是段落分割优先其次。！？
})

const splitDocuemnts = await textSplitter.splitDocuments(documents)
console.log("splitDocuemnts==============\n", splitDocuemnts);


