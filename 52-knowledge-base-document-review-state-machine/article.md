---
title: "企业级知识库项目：文档审核机制、四种状态流转"
author: "神说要有光"
published: "2026-08-17 21:43"
source: "https://mp.weixin.qq.com/s?__biz=MzYzNzI2MTI2Nw==&mid=2247487193&idx=1&sn=01cad9266150525d99d53f568d2b688a&chksm=f13291a67fe77e719ad833102825176cfd6e4ecc41706195fd0a04ad08e8e323ade90df6175b#rd"
---

# 企业级知识库项目：文档审核机制、四种状态流转
前面完成了文档发布后的流程：

![文章图片 1](images/image-01.png)

分别分块、解析存入向量数据库、全文检索数据库、图数据库。

但我们没有做任何的审核。

发布本身如果缺少门禁，任何草稿都可以直接进索引，对知识库来说风险很大

内容可能带隐私敏感信息、无效垃圾内容等被检索和问答引用。

实际上文档会有 4 种状态：

值枚举含义是否进 RAG / 全文 / 图谱0**Draft** 草稿编辑中，仅作者/协作者可见否1**Published** 已发布正式对外，可被检索与问答**是**（发布后异步建索引）2**Archived** 已归档下线保留，历史可查但不再检索否（归档时清索引）3**PendingReview** 待审核已提交发布，等审核员处理否（审核期间不可被搜到）

只有 Published 会写三套索引

Draft / PendingReview / Archived 状态的文档都不应出现在向量检索、关键词搜索和图谱召回里。

![文章图片 2](images/image-02.jpg)

为了方便测试，我们可以加一个环境变量 DOCUMENT_REQUIRE_APPROVAL 来控制文档发布是否要审批流程

这样，文档状态流转就需要加几个对应的接口：

- **publish 发布文档**

需要审批的话，文档 → PendingReview 状态，不写索引；

不需要审批，文档 → Published 状态，并投递 MQ 建 RAG / 全文 / 图谱三套索引。

- **submit 提交审批**

与需审批场景下的 publish 效果相同：

文档从 Draft / Published → PendingReview 状态

如果之前是 Published，会先清掉旧索引

- **approve 审核通过**

PendingReview → Published，并投递 MQ 重建三套索引。

- **reject 审核驳回**

PendingReview → Draft，需传驳回意见

不进索引，作者改稿后可再次 publish / submit

- **archive 归档**

仅 Published 可归档 → Archived，异步清理三套索引，正文仍保留。

- **save-draft 保存为草稿（下架编辑）**

Published → Draft，清索引后可改内容，再 publish 或 submit 重新走发布/审核。

![文章图片 3](images/image-03.png)

虽然接口多，但你理解了这四个状态就很容易看懂了。

<video src="./videos/1.mp4" controls width="600"></video>

大概理清了整个流程，我们来看一下代码：

首先我们要加一个审核记录的表：

![文章图片 4](images/image-04.jpg)

大概就是哪个文档、谁审批的、审批结果这些就行

docker 跑这个初始化 sql 脚本，只有初次才会跑。

所以我们要删掉数据卷重新跑一下：

<video src="./videos/2.mp4" controls width="600"></video>

接下来我们看下代码的改动：

<video src="./videos/3.mp4" controls width="600"></video>

主要是围绕上面分析的文档状态流转的过程的一些接口

![文章图片 5](images/image-05.png)

把这个流程图看懂就好了

接下来我们测一下：

根据这个 curl 文档来：

```text
# 文档状态流转测试 curl

默认测试环境：`DOCUMENT_REQUIRE_APPROVAL=true`（`.env` 不设置即为 true）。

| status | 名称 | 说明 |
|--------|------|------|
| 0 | Draft | 草稿，不进索引 |
| 1 | Published | 已发布，写入 RAG/Search/KG |
| 2 | Archived | 已归档，清索引、保留正文 |
| 3 | PendingReview | 待审核，不进索引 |

## 状态流转（审核模式）

Draft ──publish/submit──► PendingReview ──approve──► Published
PendingReview ──reject──► Draft
Published ──archive──────► Archived
Published ──save-draft───► Draft
Published ──改内容 + submit──► PendingReview（清旧索引，通过后写新索引）

---

## 一、审核发布主流程

export BASE=http://localhost:3000

### 1. 上传 PDF 并解析为草稿

依赖：RustFS（`docker compose up -d rustfs`）。PDF 解析后写入 Mongo 正文，原文件上传 RustFS，返回 `fileUrl`。

curl -s -X POST "$BASE/documents/upload/parse" \
  -F 'file=@./test-files/02-production-release-sop.pdf' \
  -F 'authorId=10001' \
  -F 'createBy=10001' \
  -F 'tags=审核流测试,SOP' | jq '{documentId, title, status, fileExtension, contentLength, contentPreview}'

DOC_ID='替换成返回的 documentId'

可选：查看解析后的完整正文

curl -s "$BASE/documents/${DOC_ID}" | jq '{id, title, status, contentLength: (.content | length)}'

### 2. 提交发布 → status=3，不投索引

# PUT publish 与 POST reviews/submit 在需审核模式下效果相同
curl -s -X PUT "$BASE/documents/${DOC_ID}/publish" | jq '{id, status}'

### 3. 查看待审任务

curl -s "$BASE/documents/${DOC_ID}/reviews/current" | jq
curl -s "$BASE/documents/reviews/tasks?status=pending" | jq
curl -s "$BASE/documents/reviews/tasks/pending-count" | jq

TASK_ID='替换成 reviews/current 或 tasks 列表里的 id'

### 4. 审核通过 → status=1 + 写入索引

curl -s -X POST "$BASE/documents/reviews/tasks/${TASK_ID}/approve" \
  -H 'Content-Type: application/json' \
  -d '{
    "reviewComment": "内容符合规范，准予发布",
    "reviewerId": "20001",
    "reviewerName": "审核员张三"
  }' | jq '{id, status, publishTime}'

### 5. 已发布文档修改后再提审

curl -s -X PATCH "$BASE/documents/${DOC_ID}" \
  -H 'Content-Type: application/json' \
  -d '{
    "content": "# 生产发布 SOP v2\n\n已发布文档修改后需重新审核。",
    "updateBy": "10001"
  }' | jq '{id, status}'

curl -s -X POST "$BASE/documents/${DOC_ID}/reviews/submit" | jq '{id, status}'

> 已发布文档再次提审时会**清掉旧索引**，审核通过后再写入新索引。

### 6. 审核驳回 → status=0

curl -s "$BASE/documents/reviews/tasks?status=pending" | jq '.items[0].id'
TASK_ID='替换成待审 task id'

curl -s -X POST "$BASE/documents/reviews/tasks/${TASK_ID}/reject" \
  -H 'Content-Type: application/json' \
  -d '{
    "reviewComment": "请补充操作步骤与负责人信息",
    "reviewerId": "20001",
    "reviewerName": "审核员张三"
  }' | jq '{id, status}'

### 7. 审核历史

curl -s "$BASE/documents/${DOC_ID}/reviews/history" | jq

---

## 二、已发布后的状态变更

# 归档 → status=2，清索引
curl -s -X PUT "$BASE/documents/${DOC_ID}/archive" | jq '{id, status}'

# 保存为草稿 → status=0，清索引
curl -s -X PUT "$BASE/documents/${DOC_ID}/save-draft" | jq '{id, status}'

# 软删除（任意状态；已发布会同时清 RAG/Search/KG）
curl -s -X DELETE "$BASE/documents/${DOC_ID}" | jq

---

## 三、边界校验

# status=3 时不可编辑，期望 400
curl -s -X PATCH "$BASE/documents/${DOC_ID}" \
  -H 'Content-Type: application/json' \
  -d '{"title": "试图修改标题"}' | jq

# 按状态筛选列表
curl -s "$BASE/documents?status=3&page=1&pageSize=5" | jq '.items[] | {id, title, status}'

---

## 四、免审模式（可选）

`.env` 设 `DOCUMENT_REQUIRE_APPROVAL=false` 并重启后，`PUT publish` 直接 → Published(1) 并投索引，无审核步骤。一般不必单独测，与主流程差异仅在于 publish 跳过 PendingReview。

curl -s -X PUT "$BASE/documents/${DOC_ID}/publish" | jq '{id, status, publishTime}'

---

未安装 `jq` 时去掉 `| jq` 即可。

本地全新初始化：删除 Postgres 数据卷后 `docker compose up -d`，`init.sql` 会自动创建 `kh_document` 与 `kh_document_review`。

```

测一下：

<video src="./videos/4.mp4" controls width="600"></video>

我们先上传了一篇文档来解析，是 Draft 状态

然后 publish 接口把它提交审核，变为 PendingReview 状态

之后通过 approve 接口通过审核，变为 Published 状态

这个过程会触发三条流水线，分别写入 ElasticSearch、Neo4j

我们测了一下，整个流程都没啥问题：

![文章图片 6](images/image-06.jpg)

然后再测一下修改后重新提审的流程：

<video src="./videos/5.mp4" controls width="600"></video>

我们修改后重新提交审核，之前的索引都会删掉

重新走审核流程

没啥问题。

这样文档的状态流转就完成了。

这节代码在 https://gitcode.com/guang-agent/knowledge-hub-backend 的 v6 分支

## 总结

这节我们完善了文档的 4 个状态：

草稿 Draft、待审核 PendingReview、已发布 Published、已归档 Archived

只有已发布状态的文档才允许进入向量库、全文检索库、图数据库三套 RAG 索引

草稿、待审核、归档文档全部不参与检索召回，避免隐私、垃圾、未审核内容被问答引用。

新增 kh_document_review 审核记录表，持久化每一条审批流水，完整留存审批人、审批结果、审批意见、操作时间，支持追溯历史审核记录。

并且加了一些状态流转的接口

publish、approve、reject、archeive 等

这样，文档的全流程就完成了，覆盖文档上传解析、提交审核、审批流转、修改重审、归档下线全生命周期。
