import { getEncoding, getEncodingNameForModel } from "js-tiktoken"

const modelName = 'gpt-4'
const encodingName = getEncodingNameForModel(modelName)
console.log(encodingName)

const enc = getEncoding("cl100k_base")
console.log('apple', enc.encode('apple').length)
console.log('pineapple', enc.encode('pineapple').length)
console.log('苹果', enc.encode('苹果').length)
console.log('吃饭', enc.encode('吃饭').length)
console.log('一二三', enc.encode('一二三').length)

/**
 * cl100k_base
 * apple 1
 * pineapple 2
 * 苹果 3     
 * 吃饭 5     
 * 一二三 3 
 * 从上述结果来看， 字符和token数量没有一个确定的关系，与不同模型的分词器有关
 */