---
title: "企业级知识库项目：全文检索链路"
author: "神说要有光"
published: "2026-08-07 21:29"
source: "https://mp.weixin.qq.com/s?__biz=MzYzNzI2MTI2Nw==&mid=2247487118&idx=1&sn=72238127b50111da90fc4d3c4a520bbc&chksm=f154c5503b1b1d1e4ac4f647bc6b430f455d780813977875a4eaf2ab0f3dab4e99320ac1da52#rd"
---

# 企业级知识库项目：全文检索链路
文档发布后，会给 RabbitMQ 发消息

然后有三条消费者链路：

- **RAG**：分块 → 向量化 → ES kh_chunk（语义检索）
- **Search**：文档快照 → ES kh_document（关键词检索）
- **KG**：分块 → 抽实体关系 → Neo4j（图谱关联查询）

![文章图片 1](images/image-01.jpg)

文档快照就是通过消息传递的文档关键字段

上节实现了向量化那条链路

这节来实现下全文检索链路

首先，我们要加一个 search 的消息队列和交换机：

![文章图片 2](images/image-02.jpg)

topic 类型的交换机就是这种：

![文章图片 3](images/image-03.jpg)

然后加一下往这个队列发消息的逻辑：

![文章图片 4](images/image-04.jpg)

文档发布成功后，并行往着两个队列发消息：

![文章图片 5](images/image-05.jpg)

然后消费者那边也加一个：

![文章图片 6](images/image-06.jpg)

具体的消费者逻辑在 pipeline 模块：

![文章图片 7](images/image-07.jpg)

![文章图片 8](images/image-08.jpg)

就是基于这个文档快照，创建索引。

整体流程还是很清晰的。

![文章图片 9](images/image-09.jpg)

具体涉及到这些代码的改动：

![文章图片 10](images/image-10.jpg)

document 模块要加一下正文的消息传递，之前只传了 doc_id

mq 模块加了 search 的交换机和队列，以及消费者

pipeline 模块加了新的流水线，处理收到消息后的存储、删除逻辑。

我们来具体看一下代码：

<video src="./videos/1.mp4" controls width="600"></video>

就是多了一个队列、一个消费者、一条管道来处理新的消息。

然后额外处理了下删除文档时的逻辑。

然后我们测一下：

```text
---

GET /_cat/indices?

GET /kh_document/_search
{
  "size": 100,
  "query": {
    "match_all": {}
  }
}

GET /kh_chunk/_search
{
  "size": 100,
  "query": {
    "match_all": {}
  }
}

POST /kh_document/_delete_by_query
{
  "query": {
    "match_all": {}
  }
}

POST /kh_chunk/_delete_by_query
{
  "query": {
    "match_all": {}
  }
}

```

<video src="./videos/2.mp4" controls width="600"></video>

一条管道通往 kh_chunk 索引表，用来语义检索。

一条管道通往 kh_document 索引表，用于全文检索。

我们清空数据，然后重新跑了下 publish

可以看到这俩表都有数据了，证明两条管道都没问题了。

最后说一下仓库的问题

仓库在 https://gitcode.com/guang-agent/knowledge-hub-backend

（可以加我微信 guangguangsunlight 开权限）

按照 v1、v2、v3、v4 的分支来放每节代码：

![文章图片 11](images/image-11.jpg)

你可以切换到对应的分支来看代码，比如这节代码在 v4 分支

## 总结

这节我们跑通了发布后的另一条链路：全文检索表的存储

现在 publish 之后，会走两条链路：

- 分块 → 向量化 → ES kh_chunk
- 文档快照 → ES kh_document

并且也做了文档删除时的同步处理。

还剩最后一条抽取实体、关系，存到图数据库的链路，下节继续实现。
