# 订阅源、更新日志、llms.txt、站内搜索

```bash
python3 scripts/site/build.py          # 重新生成（只用标准库，结果只取决于内容和 git 历史，重复跑不会变）
python3 scripts/site/build.py --check  # 只检查：有过期的文件就列出来并返回 1
```

改了任何页面内容之后跑一次，把生成的文件和改动放进同一个提交。需要完整的 git 历史（浅克隆会报错）。

| 想做的事 | 改哪里 |
|---|---|
| 收藏夹加文章、雷达加条目 | 照旧改 `collection/index.html`、`radar/index.html`；订阅源和搜索会自己跟上，雷达卡片缺的 `id` 也会补上 |
| 更新日志加一条 | 在 `changelog.json` 最前面加：`url`、`kind`（`new` / `update`）、`zh` 和 `en`（标题、说明），日期写 `commit`（取该提交的日期）或 `date`。加上 `"feed": true` 就同时进订阅源（新板块、新游戏、新攻略用；文章和雷达条目不用，它们会自动进）|
| 新页面 | 加进 `sitemap.xml`（它也是搜索范围），再在 `pages.json` 里写英文标题和一句话说明；标题里没有、但访客可能会搜的词放 `kw` |
| 改 `/changelog/`、`/search/` 的版式 | `templates/` |
| 改搜索的界面或匹配规则 | `search/search.css`、`search/search.js`（这两个是源文件）|

更新日志写给访客看：说清楚能用到什么，不写内部流程，小修小补不写。脚本会提示日志里没提到的新 `feat` 提交，要不要写由人决定。

`noindex` 的页面不进 `sitemap.xml`，因此也不会出现在搜索、订阅源和 `llms.txt` 里。

不要手改：`feed.xml`、`feed.json`、`llms.txt`、`changelog/index.html`、`search/index.html`、`search/index.json`。
`japanese/`、`english/` 页面里的搜索按钮在它们各自的模板里；改了 `search/search.js|css` 后也重跑那两边的 `build.py`，更新链接上的 `?v=`（不跑也能用，只是老访客最多晚 4 小时拿到新版）。
