# Panelize

<p align="center">
  <a href="README.md"><strong>English</strong></a> |
  <a href="README.zh-CN.md"><strong>简体中文</strong></a> |
  <a href="README.ja.md"><strong>日本語</strong></a>
</p>

<p align="center">
  <img src="assets/screenshots/promo-zh-poster.webp" alt="Panelize演示：一次提问，并排对比ChatGPT、Claude、Gemini、DeepSeek的回答" width="800">
  <br>
  <a href="https://youtu.be/rL9m86Z4f9Y">▶ 观看高清视频</a> · <a href="https://panelize.dev/zh/">🌐 官网panelize.dev</a>
</p>

<p align="center">
  <strong>告别反复切换标签页，一次提问并排对比多个AI回答。</strong>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/v/iokalaafkmjffolodkkgbbccmofbglii?label=Chrome%20Web%20Store&color=4285F4" alt="Chrome Web Store version"></a>
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/users/iokalaafkmjffolodkkgbbccmofbglii?color=brightgreen" alt="Chrome Web Store users"></a>
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/rating/iokalaafkmjffolodkkgbbccmofbglii" alt="Chrome Web Store rating"></a>
  <a href="https://github.com/Manho/Panelize"><img src="https://img.shields.io/github/stars/Manho/Panelize?style=flat" alt="GitHub stars"></a>
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License">
  <a href="https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak"><img src="https://img.shields.io/badge/Microsoft%20Edge-Add--ons-0078D7.svg" alt="Microsoft Edge Add-ons"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/badge/%E5%85%8D%E8%B4%B9%E6%B7%BB%E5%8A%A0%E5%88%B0%20Chrome-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="免费添加到Chrome"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak"><img src="https://img.shields.io/badge/%E5%85%8D%E8%B4%B9%E6%B7%BB%E5%8A%A0%E5%88%B0%20Edge-0078D7?style=for-the-badge" alt="免费添加到Edge"></a>
</p>

<p align="center">
  <sub>Chrome应用商店2,000+用户 · 4.9★（14条评价） · 免费MIT开源 · 无需API Key开箱即用</sub><br>
  <sub>如果Panelize帮你省了时间，点个 ⭐ 能让更多人看到它。</sub>
</p>

---

## 为什么选择Panelize？

Panelize是一个免费、开源的Chrome与Microsoft Edge扩展：一次输入（支持文字、图片与文档），同时发给ChatGPT、Claude、Gemini、DeepSeek、Kimi、豆包等AI，并在同一个窗口里并排显示它们的回答。内置平台直接加载官方网站、复用你已登录的账号，无需API Key，也不用额外订阅。

想接入更多模型？你还可以随时添加几乎任意AI对话网站（`Perplexity`、`Mistral Le Chat`、`Poe`、`HuggingChat`、`muse.ai`、秘塔、`Open WebUI`）或本地/云端OpenAI兼容API（`Ollama`免配CORS跨域直连、`LM Studio`、`vLLM`、`OpenRouter`、`DeepSeek API`、硅基流动），与内置面板同屏对比。

**一个窗口，一次提问，并排对比多个AI回答。**

---

## 核心功能

### 🎯 一次提问，同时对比（支持送达校验）

在底部统一输入栏输入一次内容，即可同时发送到最多12个已选面板（可从14个内置平台—13个AI对话服务+Google AI模式—以及自定义AI网站或API中自由组合）。纯文本**Send All**与**填入**均会校验每个面板的真实送达结果，部分或全部失败时保留输入草稿，并支持只对失败面板一键重试。

### 📎 统一上传PDF、文档与图片

在统一输入栏一次添加**PDF、DOCX、TXT、Markdown、CSV、JSON、YAML、XML、TSV、LOG**与图片，即可同时发给多个模型对比。附件采用明确的**填入→提交**预览校验流程与单面板一键**重试失败**，自动跳过不支持该格式的面板，并为自定义API面板自动内联纯文本内容。详见[多AI同时发PDF与文档指南](https://panelize.dev/zh/guides/send-pdf-to-multiple-ai-models/)。

### 📐 22种布局与窗口内面板管理

支持**22种布局**、最多同屏对比**12个面板**（`1×1`–`1×12`、`2×1`–`2×6`、`3×1`–`3×3`、`4×2`），支持拖拽调整列宽，并提供完整的窗口内协作控制：
- **会话级屏蔽（Mute）：** 临时让某个面板跳过`Send All`、`填入`与`分享`，无需关闭当前对话。
- **单面板最大化（Maximize）：** 一键全窗阅读长回答，随时一键还原，不重载页面。
- **无损拖拽重排（Reorder）：** 拖拽面板标题栏即可通过Chromium原生`Element.prototype.moveBefore()`调整顺序，不重载iframe、不丢自定义API对话，并与设置页自动同步。
- **标签页/弹窗无缝切换与Gemini多账号：** 在标签页模式与独立弹窗模式间切换不刷新正在进行的对话；支持每个Gemini面板独立切换`/u/0`–`/u/9`账号。

<p align="center">
  <img src="assets/screenshots/select-layout.png" alt="布局选择：支持22种布局与最多12个面板" width="600">
</p>

### 🧩 自定义AI网站与OpenAI兼容API

无需等待扩展更新，随时接入你想用的AI服务：
- **绝大多数AI网站与本地/自建网页端：** 直接粘贴`Perplexity`、`Mistral Le Chat`、`Poe`、`HuggingChat`、`muse.ai`、秘塔、`Open WebUI`、`LibreChat`、`LobeChat`等地址，按站点请求运行时权限（HTTPS站点在需要维持登录态时会一并请求配套Cookie同步域名权限）并支持通用输入框发送。
- **OpenAI兼容API：** 直连本地模型服务（`Ollama`免配CORS开箱即连、`LM Studio`、`vLLM`）或云端接口（`OpenRouter`、`DeepSeek API`、硅基流动等），支持在设置中通过`/models`拉取模型列表（点击拉取模型会在保存启用前请求该源权限，并向同源`/models`端点发起请求，若已填写API Key则附带`Authorization: Bearer`请求头）、流式Markdown/代码渲染、图片与纯文本文档附件，以及严格仅存本机`IndexedDB`的API Key。
- 详细配置步骤请查看[自定义AI与API接入指南](https://panelize.dev/zh/guides/add-custom-ai-and-api/)。

<p align="center">
  <img src="assets/screenshots/custom-hybrid.png" alt="Panelize混合同屏对比：ChatGPT官方网页、Perplexity自定义网站与本地Ollama API并排显示" width="800">
</p>

### 📸 分享对比图片

支持将多模型并排回答一键导出为清晰对比图（复制到剪贴板或下载PNG），可编辑顶部提问标题，并支持**当前视图**或自动拼接完整回答的**完整回答**模式。

<p align="center">
  <img src="assets/screenshots/share-zh.webp" alt="Panelize分享对比图示例：DeepSeek、Kimi、豆包与千问并排回答" width="760">
</p>

### 📚 Prompt Library与临时对话

- **Prompt Library：** 保存常用提示词，支持分类、标签、JSON导入导出以及`{topic}`变量占位符。
- **一键临时对话：** 在支持的内置平台（ChatGPT、Claude、Gemini、Grok、元宝、Google AI Studio）及自定义AI网站（如Perplexity）上一键切换临时/无痕对话。

### 🔒 隐私与权限说明

- **无Panelize服务器、无追踪、无统计埋点：** 扩展本身不含中转服务器或数据分析代码，源码按MIT协议完全公开。
- **直接发往你选择的AI服务：** 你发送的提示词与附件由浏览器直接提交到你勾选的AI官网会话或自定义API地址，受对应服务商各自的隐私政策与条款约束。
- **浏览器存储与严格本机的API Key：** 扩展偏好设置使用浏览器托管存储（开启Chrome同步时可能随浏览器同步）；Prompt Library与自定义平台配置保存在本地浏览器存储中；可选填写的自定义API Key**严格仅保存在本机`IndexedDB`**，绝不随Chrome同步、绝不写入JSON备份导出，仅作为`Authorization: Bearer`请求头发往你配置的接口地址（以及在设置中拉取模型列表时发往其同源`/models`发现端点）。
- **按需授权与透明的Cookie/响应头机制：** 可选内置平台与自定义网站/API仅在你主动启用、添加或在设置中点击拉取模型时请求运行时主机权限（保存前拉取模型会请求该API源并查询其同源`/models`端点）。在登录或接口需要时，可选平台还会请求配套主机权限（例如Qwen海外版的`auth.qwen.ai`、Google AI Studio的`alkalimakersuite-pa.clients6.google.com`、智谱清言的配套`http://chatglm.cn/*`，以及非共享托管子域HTTPS自定义网站的配套`http://`或父域通配`https://*.<domain>/*`、`http://*.<domain>/*` Cookie同步权限）。`declarativeNetRequest`用于移除防嵌入响应头（Chrome 145+收窄至仅对Panelize自身页面生效）并在请求本地API（如Ollama）时去掉`chrome-extension://`的`Origin`头以实现免配CORS。`cookies`权限严格仅在本地用于两种明确场景：在顶层Multi-Panel标签页中将已有的`grok.com`会话Cookie仅限当前浏览器会话转发给Grok自身的`wss://grok.com/*` WebSocket连接（并保留你的Grok Cookie偏好选择），以及为智谱清言和用户添加的HTTPS自定义网站将现有顶层非`HttpOnly` Cookie单向镜像到扩展独立CHIPS分区以保持登录态；Cookie值不会保存在Panelize设置中，也绝不会发送给Panelize运营的服务器或任何无关第三方。商店安装版本不会请求GitHub更新检查。完整说明请参阅[PRIVACY.md](PRIVACY.md)。

---

## 支持的AI平台

### 内置平台（14个：13个AI对话服务+Google AI模式）

前8个核心平台开箱即用；带`*`号的6个可选内置平台可在**设置**中按需开启，并仅授予对应平台所需的域名权限（含必要的登录/接口或Cookie配套域名）：

- ChatGPT
- Claude
- Gemini
- Grok
- DeepSeek
- Kimi
- Doubao（豆包）
- Google（AI模式/搜索）
- Qwen（中国版）`*`
- Qwen（海外版）`*`
- Zhipu (China)（智谱清言）`*`
- Z.ai (Global)`*`
- 元宝`*`
- Google AI Studio`*`

### + 自定义AI网站与OpenAI兼容API

在**设置 → 添加自定义AI**（或面板工具栏`+` / `⇄`菜单底部的**添加自定义AI / 更多平台…**）中直接添加：
- **AI网站：** `Perplexity`、`Mistral Le Chat`、`Poe`、`HuggingChat`、`muse.ai`、秘塔等对话网站
- **本地/自建网页端：** `Open WebUI`、`LibreChat`、`LobeChat`、`Dify`等本机或团队自建界面
- **OpenAI兼容API：** `Ollama`（免配CORS）、`LM Studio`、`vLLM`、`OpenRouter`、`DeepSeek API`、硅基流动等兼容`/v1/chat/completions`的服务 — [查看接入指南 ↗](https://panelize.dev/zh/guides/add-custom-ai-and-api/)

<p align="center">
  <img src="assets/screenshots/settings.png" alt="设置与平台管理" width="700">
</p>

---

## 安装

### Chrome Web Store（推荐）

1. 打开[Chrome Web Store页面](https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii)
2. 点击**Add to Chrome**
3. 安装完成后按`Cmd/Ctrl + Shift + E`打开Panelize

### Microsoft Edge加载项商店

1. 打开[Microsoft Edge Add-ons页面](https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak)
2. 点击**获取**（**Get**）
3. 安装完成后按`Cmd/Ctrl + Shift + E`打开Panelize

> **浏览器支持：** Panelize官方支持Chrome与Microsoft Edge（分别提供Chrome Web Store与Microsoft Edge加载项商店安装），同时兼容Brave、Arc等Chromium内核浏览器；目前暂不维护Firefox版本。

<details>
<summary><strong>手动安装（开发者）</strong></summary>

1. 下载本仓库源码
2. 打开`chrome://extensions/`（或`edge://extensions/`）
3. 开启“开发者模式”
4. 点击“加载已解压的扩展程序”，选择项目目录

</details>

---

## 快速开始

1. **先登录各平台账号**：先在普通网页标签页登录ChatGPT、Claude、Gemini等
2. **按`Cmd/Ctrl + Shift + E`**：打开Panelize
3. **选择布局或添加自定义AI**：最多可同屏开启12个面板，也可点`+` → <strong>添加自定义AI / 更多平台…</strong>接入Perplexity、Ollama、OpenRouter等
4. **输入（或添加文档/图片）并发送**：一次发送到所有未屏蔽的面板

---

## 快捷键

| 操作 | 快捷键 |
|------|--------|
| 打开Panelize | `Cmd/Ctrl + Shift + E` |
| 打开Prompt Library | `Cmd/Ctrl + Shift + L` |

可在`chrome://extensions/shortcuts`（或`edge://extensions/shortcuts`）自定义。

---

## 常见问题

**怎样同时问ChatGPT、Claude和DeepSeek同一个问题？**
→ 安装Panelize，按`Cmd/Ctrl + Shift + E`打开，选好AI和布局，输入问题后点**Send All**，每个AI的回答会显示在各自的面板里。

**Panelize免费吗？需要API Key吗？**
→ 免费，MIT开源。内置平台和自定义AI网站都不需要API Key：每个面板直接加载官方网站并使用你平时登录的账号，ChatGPT Plus、Claude Pro等付费套餐照常可用。只有在你主动接入云端OpenAI兼容API（如OpenRouter、DeepSeek API、硅基流动）时才需要填写对应服务的API Key（严格仅保存在本机`IndexedDB`）；本地Ollama等服务无需API Key。

**可以一次把PDF和文档同时发给多个AI对比吗？**
→ 可以。在底部统一输入栏添加PDF、DOCX、TXT、Markdown、CSV、JSON、YAML、XML、TSV、LOG或图片，通过**填入→提交**预览校验与单面板一键**重试失败**确保送达；不支持的面板会自动跳过，自定义API面板会自动内联纯文本内容。详见[多AI同时发PDF与文档指南](https://panelize.dev/zh/guides/send-pdf-to-multiple-ai-models/)。

**可以在不丢对话的前提下临时屏蔽、最大化或拖拽排序吗？**
→ 可以。点击面板**屏蔽**可让当前会话的`Send All`、`填入`与`分享`跳过它而不关闭对话；点击**最大化**可零重载全窗阅读；拖拽面板标题栏即可基于Chromium原生`Element.prototype.moveBefore()`无损重排。

**可以添加Perplexity、本地Ollama或其他AI网站吗？**
→ 可以。打开**设置 → 添加自定义AI**（或在面板`+` / `⇄`菜单中点击**添加自定义AI / 更多平台…**），选择**AI网站**、**本地/自建网页端**或**OpenAI兼容API**即可。详见[自定义AI与API接入指南](https://panelize.dev/zh/guides/add-custom-ai-and-api/)。

**为什么Panelize需要`cookies`和修改响应头权限？**
→ Panelize使用`declarativeNetRequest`移除防嵌入响应头（Chrome 145+仅限Panelize自身页面生效）以在面板内加载AI网站，并在请求本地API（如Ollama）时移除扩展`Origin`头；`cookies`权限严格仅在本地用于两项限定用途：在顶层Multi-Panel标签页中将已有的`grok.com`会话Cookie按会话转发给Grok自身的`wss://grok.com/*` WebSocket连接（并保留Cookie偏好选择），以及为智谱清言和用户添加的HTTPS自定义站点将顶层非`HttpOnly` Cookie单向镜像到扩展独立CHIPS分区。Cookie值不会保存在Panelize设置中，也绝不会发送给Panelize运营的服务器或任何无关第三方。完整说明见[PRIVACY.md](PRIVACY.md)。

**使用Panelize会违反各家AI的服务条款吗？**
→ Panelize是独立开源项目，与任何AI厂商均无关联或背书关系。它仅在你的浏览器中打开各家官网、复用你自己的登录态，并仅在你主动发送时提交内容。由于各家服务条款不同且可能调整，请自行确认你所依赖平台的条款——我们无法对任何第三方平台的条款解释作出保证。

**和ChatHub、ChatALL有什么区别？**
→ ChatHub和ChatALL把多个模型接到同一个聊天界面里；Panelize直接显示各家官网，保留你的订阅套餐、模型选择和聊天记录，同时还支持将自定义AI网站和OpenAI兼容API面板混排对比。

**AI页面显示登录状态或快捷键无效怎么办？**
→ 登录态问题请先在普通标签页登录该平台再刷新Panelize（Qwen海外版需在设置中同时授权`chat.qwen.ai`和`auth.qwen.ai`）；快捷键问题请到`chrome://extensions/shortcuts`检查冲突；更多问题欢迎[提交Issue](https://github.com/Manho/Panelize/issues)。

---

## 贡献

欢迎反馈与贡献：

- 🐛 提交Bug
- 💡 提出功能建议
- 🌍 参与更多语言翻译
- 🔧 提交Pull Request

---

## License

MIT License，详见[LICENSE](LICENSE)。
