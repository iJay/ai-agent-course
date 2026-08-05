import 'dotenv/config';
import { ChatOpenAI } from '@langchain/openai';
import { PipelinePromptTemplate, PromptTemplate } from '@langchain/core/prompts';

// 一个prompt可能按角色、背景、任务、格式等拆分管理prompt。

// 初始化模型
const model = new ChatOpenAI({
  modelName: process.env.OPENAI_MODEL_NAME,
  apiKey: process.env.OPENAI_API_KEY,
  temperature: 0,
  configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  },
});

// 通过模块化prompt可以更方便的组合prompt，并且可以更方便的修改prompt。

// A. 人设模块
export const personPrompt = PromptTemplate.fromTemplate(
  `
  你是一名资深工程团队负责人，写作风格：{tone}。你擅长把枯燥的技术细节写得既专业又有温度。\n
  `
)

// B. 背景模块
export const contextPrompt = PromptTemplate.fromTemplate(
  `
  公司：{company_name}
  部门：{team_name}
  直接汇报对象：{manager_name}
  本周时间范围：{week_range}
  本周部门核心目标：{team_goal}\n
  `
)

// C. 任务模块
const taskPrompt = PromptTemplate.fromTemplate(
  `
    以下是本周团队的开发活动（Git / Jira 汇总）：
    {dev_activities}

    请你从这些原始数据中提炼出：
    1. 本周整体成就亮点
    2. 潜在风险和技术债
    3. 下周重点计划建议\n
  `
)

// D. 格式模块
const formatPrompt = PromptTemplate.fromTemplate(
  `
  请用 Markdown 输出周报，结构包含：
  1. 本周概览（2-3 句话的 Summary）
  2. 详细拆分（按模块或项目分段）
  3. 关键指标表格，表头为：模块 | 亮点 | 风险 | 下周计划

  注意：
  - 尽量引用一些具体数据（如提交次数、完成的任务编号）
  - 语气专业，但可以偶尔带一点轻松的口吻，符合 {company_values}。
  `
)

// E. 最终组合prompt
const finalWeeklyPrompt = PromptTemplate.fromTemplate(`
  {person_prompt}
  {context_prompt}
  {task_prompt}
  {format_prompt}
  现在请生成本周的最终周报：
`)

export const pipelinePrompt = new PipelinePromptTemplate({
  pipelinePrompts: [ // pipelinePrompts是所说的流水线，每个环节的prompt
    { name: 'person_prompt', prompt: personPrompt }, //  这里的name是prompt的名称，prompt是prompt的实例
    { name: 'context_prompt', prompt: contextPrompt },
    { name: 'task_prompt', prompt: taskPrompt },
    { name: 'format_prompt', prompt: formatPrompt },
  ],
  finalPrompt: finalWeeklyPrompt
})

const pipelineFormatted = await pipelinePrompt.format({
  tone: '专业、清晰、略带幽默',
  company_name: '星航科技',
  team_name: 'AI 平台组',
  manager_name: '王总',
  week_range: '2025-02-03 ~ 2025-02-09',
  team_goal: '完成智能周报 Agent 的 MVP 版本，并打通 Git / Jira 数据源。',
  dev_activities:
      '- Git: 58 次提交，3 个主要分支合并\n' +
      '- Jira: 完成 12 个 Story，关闭 7 个 Bug\n' +
      '- 关键任务：完成智能周报 Pipeline 设计、实现 Prompt 拆分、接入 ExampleSelector',
  company_values: '「极致、开放、靠谱」的价值观'
})

console.log('PipelinePromptTemplate 组合后的 Prompt：');
console.log(pipelineFormatted);