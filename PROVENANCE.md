# 原创标识与防伪水印（Schvinkk · ZFluentK）

- **项目**：`dsh-xiaokai-token-bank`
- **原创作者**：`Schvinkk · ZFluentK`
- **官方仓库**：<https://github.com/schvinkk/dsh-xiaokai-token-bank>
- **原创标识**：`SZ-TOKENBANK`
- **许可**：`LICENSE`（非商业使用许可 1.0：可免费使用、免费帮人；禁止出售、收费、付费代写；禁止删改水印与署名）

## 三层标识规范

1. **可见标识**：页面页脚 / 生成文档末尾显示
   「原创作者 Schvinkk · ZFluentK · 原创标识 SZ-TOKENBANK · 非商业使用许可：允许免费使用与免费帮人，禁止出售/收费/付费代写 · https://github.com/schvinkk/dsh-xiaokai-token-bank」。
2. **不可见零宽水印**：UTF-8 文本中，`LINGSHU|` 系列的统一方案为帧界 `U+2063`，二进制位用 `U+200B`（0）/ `U+200C`（1）编码；本项目载荷为：
   `SCHVINKK+ZFLUENTK|dsh-xiaokai-token-bank|NONCOMMERCIAL|v1`
3. **文件元数据 / HTML 标记**：
   - `<meta name="generator" content="...(Schvinkk · ZFluentK)">`
   - `<meta name="copyright" content="Schvinkk · ZFluentK — NonCommercial; resale / paid ghost-writing prohibited">`
   - `<!-- SCHVINKK-ZFLUENTK-PROVENANCE dsh-xiaokai-token-bank NONCOMMERCIAL -->`
   - `<footer data-provenance="SZ-TOKENBANK">…</footer>` 或 `.provenance` 隐藏水印节点

## 发现倒卖 / 冒名怎么办

1. 保留对方售卖页面、聊天记录、收款信息与文件原件；
2. 在文件文本中搜索零宽水印（`U+2063` 帧界）即可解出 `dsh-xiaokai-token-bank` 与作者标识；
3. 举报/联系作者：发邮件到 schvinkk@qq.com（主页 https://github.com/schvinkk ），或在 <https://github.com/schvinkk/dsh-xiaokai-token-bank/issues> 公开举证。

## 说明

本项目**不启用兑换码门禁**；标识用于版权归属、防倒卖与溯源。第三方开源项目与数据库仍归各自作者/所有者所有（按其原许可使用），更不得被任何人拿去出售或高价代做。
