---
title: "企业级知识库项目：PostgreSQL+MongoDB 的文档模块数据库设计"
author: "神说要有光"
published: "2026-07-15 23:32"
source: "https://mp.weixin.qq.com/s?__biz=MzYzNzI2MTI2Nw==&mid=2247486645&idx=1&sn=cd2f923ff5c39e08c0735a8fa09cfe30&chksm=f1232d0f7c95697865860cb26d64731913fd9ce8a241d6300edef6b15ca26bda8b53fdd2b2f8#rd"
---

# 企业级知识库项目：PostgreSQL+MongoDB 的文档模块数据库设计
知识库项目会有很多模块，比如用户模块、文档模块、AI 问答模块、知识图谱模块、统计模块等

这节我们先来做一下文档模块。

文档是用户上传的 pdf、txt、音频、视频等文件，解析为文档，用于后续 AI 问答的知识来源。

![文章图片 1](images/image-01.jpg)

针对企业级场景，文档必须有审核流程：

员工上传的文件可能存在内容错误、夹带隐私敏感信息、无效垃圾内容等问题。若不经审核直接入库，脏数据会污染知识库，直接导致 AI 问答输出错误、不合规回复。

因此所有文档必须经管理员审核通过后，才可正式纳入知识检索体系。

基于审核机制，文档设计 4 种生命周期状态：

- 草稿：上传完成、未提交审核，仅上传人可见
- 待审核：用户提交发布申请，等待管理员处理
- 已发布：审核通过，全权限用户可检索调用
- 已驳回：审核不通过，附带驳回原因，支持修改后重新提审

![文章图片 2](images/image-02.jpg)

所有上传的文件，都会转为 markdown 格式。

原始二进制文件（PDF / 视频 / 音频等大体积源文件）：持久存储至 RustFS 对象存储；

文档元数据（标题、上传人、创建时间、审核状态、分类、关联 ID 等轻量信息）：存入 PostgreSQL 关系库；

解析后的完整 Markdown 正文：独立存储于 MongoDB。

![文章图片 3](images/image-03.jpg)

审核通过后，文档成为发布状态，才会做文本切分 Chunk、抽取实体存入 Neo4j 知识图谱、构建 ES 全文索引、生成向量写入向量库。

我们创建下后端项目：

```bash
nest new knowledge-hub-backend

```

![文章图片 4](images/image-04.jpg)

我们先准备一下 docker-compose.yml

（你可以直接从仓库复制）

```text
services:
  # PostgreSQL
postgres:
      image:pgvector/pgvector:pg16
      container_name:knowledge_hub_postgres
      restart:always
      environment:
        POSTGRES_USER:user
        POSTGRES_PASSWORD:123456
        POSTGRES_DB:knowledge_hub
      ports:
        -"5432:5432"
      volumes:
        -${DOCKER_VOLUME_DIRECTORY:-.}/volumes/postgres:/var/lib/postgresql/data
        -./init-scripts/postgresql:/docker-entrypoint-initdb.d
      healthcheck:
        test:["CMD-SHELL","pg_isready -U user -d hello_pg"]
        interval:5s
        timeout:5s
        retries:5

# PostgreSQL GUI (pgAdmin)
pgadmin:
    container_name:knowledge_hub_pgadmin
    image:dpage/pgadmin4:latest
    environment:
      PGADMIN_DEFAULT_EMAIL:admin@admin.com
      PGADMIN_DEFAULT_PASSWORD:admin
    volumes:
      -${DOCKER_VOLUME_DIRECTORY:-.}/volumes/pgadmin:/var/lib/pgadmin
    healthcheck:
      test:["CMD","curl","-f","http://localhost:80/login"]
      interval:30s
      timeout:20s
      retries:3
    ports:
      -"8088:80"
    depends_on:
      -postgres

# MongoDB 主库
mongodb:
    image:mongo:7-jammy
    container_name:knowledge_hub_mongodb
    restart:always
    environment:
      MONGO_INITDB_ROOT_USERNAME:mongo_user
      MONGO_INITDB_ROOT_PASSWORD:mongo_pass123
      MONGO_INITDB_DATABASE:knowledge_hub
    ports:
      -"27017:27017"
    volumes:
      -${DOCKER_VOLUME_DIRECTORY:-.}/volumes/mongo:/data/db
      -./init-scripts/mongodb:/docker-entrypoint-initdb.d
    healthcheck:
      test:["CMD","mongosh","--eval","db.adminCommand('ping')","-u","mongo_user","-p","mongo_pass123","--authenticationDatabase","admin"]
      interval:10s
      timeout:10s
      retries:5

# MongoDB Web GUI: mongo-express
mongo-express:
    image:mongo-express:1.0.2-20-alpine3.19
    container_name:knowledge_hub_mongo_express
    restart:always
    ports:
      -"8081:8081"
    environment:
      # 连接 mongo 数据库账号（和mongodb服务保持一致）
      ME_CONFIG_MONGODB_SERVER:mongodb
      ME_CONFIG_MONGODB_ADMINUSERNAME:mongo_user
      ME_CONFIG_MONGODB_ADMINPASSWORD:mongo_pass123
      ME_CONFIG_MONGODB_ENABLE_ADMIN:"true"
      # mongo-express 网页登录账号（区分数据库账号）
      ME_CONFIG_BASICAUTH_ENABLED:"true"
      ME_CONFIG_BASICAUTH_USERNAME:me_admin
      ME_CONFIG_BASICAUTH_PASSWORD:me_123456
      # 编辑器暗色主题
      ME_CONFIG_OPTIONS_EDITORTHEME:"3024-night"
    # 等待mongodb健康就绪再启动
    depends_on:
      mongodb:
        condition:service_healthy

networks:
default:
    name:common-network

```

用到的 mongodb 的初始化脚本：

```text
db = db.getSiblingDB("knowledge_hub");

db.createUser({
  user: "knowledge_hub_user",
  pwd: "knowledge_hub_password",
  roles: [{ role: "readWrite", db: "knowledge_hub" }],
});

db.createCollection("kh_document");
db.createCollection("kh_chunk");

```

跑一下：

<video src="./videos/1.mp4" controls width="600"></video>

PostgreSql 和 MongoDB 都跑起来了

接下来我们设计下表结构：

![文章图片 5](images/image-05.jpg)

PostgreSQL 存 kh_document 文档元数据

标题、分类、团队、作者、统计数据、状态、权限、版本等。

MongoDB 存 document_content 文档正文

两者通过 content_id 一一绑定

分开存有啥好处呢？

冷热数据分开，刷文档列表只查 PG，速度很快

只有点开详情，才去 Mongo 拉 Markdown 正文

充分利用两个库各自长处：

PG 管筛选、分页、权限、统计，承载全部结构化业务数据

Mongo 专门放长文本，不会拖累列表查询性能

两边读写压力互不干扰，负载隔离

有同学可能会问，MongoDB 单个文档存储上限是 16M，那超了咋办呢？

其实不会的，因为我们会把图片外置，存到 oss，只保留图片链接

纯文字文档很难触达上限，500 万汉字才会占满 16MB

一本完整《红楼梦》也才 70 万字

普通企业技术文档大多几十万字以内，完全不用担心超限

所以这个问题不用担心，在企业级知识库这个场景遇不到

![文章图片 6](images/image-06.jpg)

按照这个设计我们来写一下初始化 sql

```text
-- 文档元数据表
CREATETABLEIFNOTEXISTS kh_document (
    idBIGINT PRIMARY KEY,
    title VARCHARNOTNULL,
    content_id VARCHARNOTNULLUNIQUE,
    summary VARCHAR,
    category_id BIGINT,
    team_id BIGINT,
    author_id BIGINT,
    cover_image VARCHAR,
    tags VARCHAR,
    statusSMALLINTNOTNULLDEFAULT0,
    remark VARCHAR,
    view_count INTNOTNULLDEFAULT0,
    like_count INTNOTNULLDEFAULT0,
    comment_count INTNOTNULLDEFAULT0,
    favourite_count INTNOTNULLDEFAULT0,
    word_count INTNOTNULLDEFAULT0,
    publish_time TIMESTAMP,
    is_public BOOLEANNOTNULLDEFAULTfalse,
    created_at TIMESTAMPNOTNULLDEFAULTNOW(),
    updated_at TIMESTAMPNOTNULLDEFAULTNOW(),
    create_by BIGINT,
    update_by BIGINT,
    deleted BOOLEANNOTNULLDEFAULTfalse
);

```

重新跑一下 docker compose：

<video src="./videos/2.mp4" controls width="600"></video>

然后我们在代码里连接数据库，做一下从接口到写入数据库的流程。

创建一个模块：

```bash
nest g res document --no-spec

```

![文章图片 7](images/image-07.jpg)

安装下依赖：

```bash
pnpm add @nestjs/typeorm typeorm pg @nestjs/mongoose mongoose @nestjs/config class-validator class-transformer snowflake-id

pnpm add -D @types/pg

```

（微信最近不支持复制了，你可以截图让豆包提取文字，代码直接仓库复制）

安装 typeorm、mongoose 依赖，分别用来连接两个数据库

写一下具体的 CRUD 代码：

<video src="./videos/3.mp4" controls width="600"></video>

这样我们就完成了代码里连接 MongoDB、PostgreSQL 并实现了文档的 CRUD 接口。

代码上传了课程仓库： https://github.com/QuarkGluonPlasma/ai-agent-course-code

项目的代码会按照每节加 01、02、03 的后缀，不用担心代码和章节内容对不上，比如这节代码就是 knowledge_hub_01

## 总结

这节我们梳理了模块完整业务设计，包含文档状态流转、发布审核机制，确定了 PostgreSQL+MongoDB 分层存储方案：

存储分层：

PostgreSQL kh_document 表存储文档业务元数据，MongoDB document_content 集合单独存放 Markdown 正文，通过content_id一一关联；

工程初始化：

搭建 NestJS 后端项目，编写 Docker Compose 部署配置、PG/Mongo 初始化脚本，容器启动自动完成建表、建集合与索引；

数据交互：

基于@nestjs/typeorm、@nestjs/mongoose分别实现双库实体映射，完成文档全量 CRUD 接口开发；

完整实现文档从前端接口接收、业务处理到双库分层持久化的全流程闭环。
