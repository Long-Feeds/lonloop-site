# /mcp 接口

`https://lonloop.com/mcp` 是本站的公开只读 MCP 接口，说明页在 `/mcp/`。

| 文件 | 作用 |
|---|---|
| `functions/mcp.js` | 接口本体（Cloudflare Pages Function，无依赖、无状态） |
| `functions/mcp-data.json` | 接口唯一的数据来源，**由脚本生成，不要手改** |
| `scripts/mcp/build.py` | 从已发布页面生成上面的 JSON（只用 Python 标准库） |
| `scripts/mcp/test.mjs` | 协议测试（只用 Node 标准库） |

改了首页项目、`/radar/`、`/collection/`、`/games/` 或 `sitemap.xml` 之后，重新生成并提交：

```bash
python3 scripts/mcp/build.py           # 重新生成
python3 scripts/mcp/build.py --check   # 只检查是否过期，过期则退出码为 1
```

不重跑不会报错，只是接口会继续回答旧内容。

```bash
npx wrangler pages dev . --port 8788                      # 本地起站点
node scripts/mcp/test.mjs http://127.0.0.1:8788 --burst   # 测本地
node scripts/mcp/test.mjs https://lonloop.com             # 测线上（不带 --burst）
```

收录规则：只收 `sitemap.xml` 里的页面；收藏夹里标「读书笔记」的是自己写的，给全文，其他标签一律按他人作品处理，只给摘要、作者和原文链接。写入前会检查邮箱、电话和本机路径，查到就中止。
