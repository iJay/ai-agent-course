---
title: "多模态与 OSS 前端直传实战：AI 画板"
author: "神说要有光"
published: "2026-07-10 10:38"
source: "https://mp.weixin.qq.com/s?__biz=MzYzNzI2MTI2Nw==&mid=2247486598&idx=1&sn=1bbef1dee3b95188619690c08c415b83&chksm=f1138a790877e9edd2d61930bd0ec2dc2b22151531f674cf0aaf53ee24c363af90006c07bca0#rd"
---

# 多模态与 OSS 前端直传实战：AI 画板
之前我们的 Agent 都是输入文字、返回文字。

但平时用的很多 Agent 都支持输入图片、返回图片

![文章图片 1](images/image-01.png)

这是怎么实现的呢？

首先模型要用支持多模态的：

<video src="./videos/1.mp4" controls width="600"></video>

![文章图片 2](images/image-02.png)

然后我们要用 OSS 来存储图片，拿到 url：

<video src="./videos/2.mp4" controls width="600"></video>

![文章图片 3](images/image-03.png)

基于多模态的大模型 + OSS，我们就可以实现支持多模态的 Agent

创建项目：

```bash
mkdir multi-modal-agent
cd multi-modal-agent
npm init -y

```

![文章图片 4](images/image-04.png)

安装依赖：

```bash
pnpm install @langchain/core @langchain/openai dashscope-sdk-official dotenv ali-oss

```

创建 src/image-understanding.mjs

```text
/**
 * 图像理解 — qwen-vl-plus
 * DashScope OpenAI 兼容接口 + ChatOpenAI
 */
import'dotenv/config';
import { ChatOpenAI } from '@langchain/openai';
import { HumanMessage } from '@langchain/core/messages';

const model = new ChatOpenAI({
apiKey: process.env.OPENAI_API_KEY,
model: 'qwen-vl-plus',
configuration: {
    baseURL: process.env.OPENAI_BASE_URL,
  },
});

const response = await model.invoke([
new HumanMessage({
    content: [
      { type: 'text', text: '详细描述这张图片的内容' },
      {
        type: 'image_url',
        image_url: {
          url: 'https://dashscope.oss-cn-beijing.aliyuncs.com/images/dog_and_girl.jpeg',
        },
      },
    ],
  }),
]);

console.log('model: qwen-vl-plus');
console.log(response.content);

```

其余案例代码从仓库复制。

跑一下：

<video src="./videos/3.mp4" controls width="600"></video>

兼容 openai 协议的大模型就可以用 ChatOpenAI 来调用，其余的直接用 dashscope 的 SDK 来调。

这个过程涉及到了 OSS，传入的图片、视频、音频 url、生成的视频、音频、图片的保存等。

![文章图片 5](images/image-05.png)

我们来完整实现下这个流程。

生成图片传到 OSS 直接后端做就行，返回 oss 的 url

但是用户上传视频，有必要先传到我们服务器，再传到 oss 么？

没必要，这种可以用 OSS 直传。

![文章图片 6](images/image-06.png)

阿里云文档里有写：

https://help.aliyun.com/zh/oss/user-guide/uploading-objects-to-oss-directly-from-clients/

（微信最近文章内容不能复制了，代码部分可以直接从仓库复制，文字可以截图让豆包之类的提取）

<video src="./videos/4.mp4" controls width="600"></video>

写一下生成 sts 的代码：

src/sts-gen.mjs

```typescript
import 'dotenv/config';
import OSS from 'ali-oss';

async function main() {

    const config = {
        region: 'oss-cn-beijing',
        bucket: 'agent-bucket123',
        accessKeyId: process.env.OSS_ACCESS_KEY_ID,
        accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET,
    }

    const client = new OSS(config);

    const date = new Date();

    date.setDate(date.getDate() + 1);

    const res = client.calculatePostSignature({
        expiration: date.toISOString(),
        conditions: [
            ["content-length-range", 0, 1048576000], //设置上传文件的大小限制。
        ]
    });

    console.log(res);

    const location = await client.getBucketLocation();

    const host = `http://${config.bucket}.${location.location}.aliyuncs.com`;

    console.log(host);
}

main();

```

创建一个前端的 html

public/index.html

```text
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Document</title>
    <script src="https://unpkg.com/axios@1.6.5/dist/axios.min.js"></script>
</head>
<body>
    <input id="fileInput" type="file"/>

    <script>
        const fileInput = document.getElementById('fileInput');

        asyncfunctiongetOSSInfo() {
            await '请求应用服务器拿到临时凭证';
            return {
                OSSAccessKeyId: '',
                Signature: '',
                policy: '',
                host: ''
            }
        }

        fileInput.onchange = async () => {
            const file = fileInput.files[0];

            const ossInfo = await getOSSInfo();

            const formdata = new FormData()

            formdata.append('key', file.name);
            formdata.append('OSSAccessKeyId', ossInfo.OSSAccessKeyId)
            formdata.append('policy', ossInfo.policy)
            formdata.append('signature', ossInfo.Signature)
            formdata.append('success_action_status', '200')
            formdata.append('file', file)

            const res = await axios.post(ossInfo.host, formdata);
            if(res.status === 200) {

                const img = document.createElement('img');
                img.src = ossInfo.host + '/' + file.name
                document.body.append(img);

                alert('上传成功');
            }
        }
    </script>
</body>
</html>

```

跑一下：

<video src="./videos/5.mp4" controls width="600"></video>

多模态大模型调用、前端直传 OSS 都跑通了，我们来做一个小实战：AI 画板。

![文章图片 7](images/image-07.png)

![文章图片 8](images/image-08.png)

先来写一下后端的接口：

```bash
nest new ai-canvas

```

![文章图片 9](images/image-09.jpg)

进入项目，创建个新模块：

```bash
nest g res ai --no-spec

```

![文章图片 10](images/image-10.jpg)

安装依赖：

```bash
pnpm install dashscope-sdk-official dotenv ali-oss  @nestjs/config @nestjs/serve-static

```

把我们前面写的那个图片修改的逻辑拿过来，放到 service 里：

具体代码从仓库复制。

<video src="./videos/6.mp4" controls width="600"></video>

![文章图片 11](images/image-11.jpg)

![文章图片 12](images/image-12.jpg)

这样我们就把前端直传 OSS，与多模态大模型，综合用了一遍。

## 总结

Agent 很多都支持多模态，比如上传图片识别、生成图片、视频等。

我们用了一下多模态的大模型，阿里的模型有的不支持 openai 协议，需要用 dashscope 的 sdk 来调用。

生成的图片、视频等会放到临时的 oss，有效期大概 24 小时，我们要传到自己的 oss 持久保存。

我们实现了前端直传 OSS，服务端只返回 sts 信息就可以了。

然后把多模态大模型与前端直传 oss 做了一个综合的小实战：AI 画板。

前端直传 OSS + 多模态大模型，会免回经常用到。
