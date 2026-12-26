# SSE Tape · 复现流式回复中断

[打开回放台](https://anlan666.github.io/sse-tape/?lang=zh) · [English](README.md) · [示例](examples)

页面右上角可切换中英文。文中的英文按钮名对应英文界面。

试试 **异常 ID 示例**。第 1 条没有 ID，重新请求会从头开始。第 3 条继承第 2 条的 ID，位置不唯一，本地服务返回 409。第 4 条能接着收到第 5 条，最后一条返回 204。点 **下一处续传风险** 逐条检查。[下载这份五条事件的录制](examples/reconnect.sse)。

诊断针对本工具的服务。超长、首尾带空格、非 ASCII 的 ID 在不同客户端中可能发生变化，需要实测。计数报告只包含各类事件数量。

把 UTF-8 格式的 SSE 响应正文拖入网页，也可以粘贴后点 **应用文本**。每条事件末尾保留空行。在 **在第几条后断开** 填 10，点击播放，到第 10 条会暂停。点 **继续** 继续。浏览器只模拟播放进度，命令行可测试真实连接断开。

![断线测试示意](media/replay.svg)

下载源码后打开 `docs/index.html` 可离线使用。运行本地模拟服务需要 Node.js 20+。第一个终端运行

```sh
node cli.js examples/chat.sse --interval 250 --drop-after 10
```

另一个终端运行

```sh
curl -N http://127.0.0.1:8787/events
curl -N -H 'Last-Event-ID: 10' http://127.0.0.1:8787/events
```

首条命令预期出现传输中断。第二条从第 11 条继续。无法唯一识别事件时返回 409，已读完返回 204。按 Ctrl+C 停止服务。可用 `--chunk-bytes 1` 测试 UTF-8 拆分，使用 `node --test` 跑测试。

浏览器文件上限 16 MiB，命令行 32 MiB。回放使用固定间隔，忽略注释和未结束事件。支持几种常见的大模型增量文本结构，其他事件可看原文。服务只监听回环地址，本机其他进程也可能读取内容，请使用合成数据。保存的计数报告不会包含原始正文或事件 ID。

<!-- portable -->

## 打包为单个网页

在仓库根目录用 Node.js 20 或更新版本运行下面的命令。生成的 `sse-tape.html` 自带脚本、样式、图标和 MIT 许可证。可以复制到另一台机器离线使用，外部文档链接仍需要联网。

```sh
node scripts/standalone.js > sse-tape.html
node --test
```

<!-- related -->

## 相关工具

[用 MCP SchemaDiff 检查两个版本的工具接口差异](https://github.com/anlan666/mcp-schemadiff) · [浏览全部十款工具](https://anlan666.github.io/anlan3422/?lang=zh)
