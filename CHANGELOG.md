# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 格式，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [1.8.0] - 2027-01-01

### Added

- 命令行别名 `pwb`：`package.json` 的 `bin` 同时提供 `pwb` 与完整名 `pi-weixin-bridge`（指向同一入口），帮助、提示语与 README 示例改用 `pwb`。npm 包名、配置目录 `~/.pi-weixin-bridge`、计划任务名与快捷方式文件名不变，旧命令仍可用。
- 微信管理员命令 `/update`：在微信里检查并在线更新到 npm 最新版。先回复当前与最新版本，有新版本时由独立更新助手执行与 `pwb update` 相同的流程（停后台 → npm 安装最新版 → 重启），回复送达后才启动助手，日志写入状态目录 `daemon/update.log`。仅在后台 daemon 运行且为 npm 全局安装时执行；前台运行、非全局安装或非管理员会得到明确提示。`/update check` 只检查不更新。
- CLI 新增 `pwb update --check`：只报告当前版本与 npm 最新版本，不安装也不停止后台。

## [1.7.7] - 2027-01-01

### Changed

- 升级 pi 核心 `@earendil-works/pi-coding-agent` 1.10.0 → 1.12.0（经过 1.11.0，两个版本均无 Breaking Changes）。继承上游改进：`models.json` 可用 `type` 声明决策与图像模型；新增 Claude Opus 5.6 / Sonnet 5.6、Gemini Helium 等模型；长会话与长提示词的渲染提速；Markdown 文件路径变为可点击链接；文件工具按原样保留路径前的 `@` 和 Unicode 空格。`bindExtensions({})` 补调经实测仍需保留。
- 退出时改用 SDK 1.11.0 新增的 `ModelRuntime.dispose()`：先停止后台模型目录刷新与鉴权解析，不再发起新的 OAuth 刷新，再等待已开始的凭据写入落盘（此前只等写入完成）。
- `send_weixin_image` 与 `send_weixin_file` 还原模型放在路径前的 `@`：SDK 1.11.0 起内置工具不再替自定义工具剥离 `@`，路径原样传入，桥接工具自行处理。
- 精简内部实现：删除实测零调用的死代码（未接通的视频消息构建与上传、未被使用的 markdown 工具函数、重复的路径与 PID 读取辅助），合并重复的短前缀匹配、回复封套与错误分类逻辑。命令、协议与消息行为不变。
- 测试补充属性测试与不变量用例，覆盖状态读取降级、定时任务取消、附件上限、任务队列串行、文本分块等历史修复类别；全量测试耗时由约 45 秒降至约 17 秒。
- 依赖链继续使用 `undici@8.12.4`；pi 核心固定的 `semver` 升到 `7.8.6`，修复版本范围解析的 moderate ReDoS 公告（GHSA-rfgr-cjwv-66j6）。`npm audit --omit=dev` 报告 pi 固定依赖 `minimatch@11.0.13` 的 2 项 moderate 上游公告，完整审计 12 项（含开发依赖）。

### Fixed

- 修正过期确认编号属性测试：在超时前捕获真实确认编号并挂上拒绝断言。原用例在过期清理后取编号得到空串而空过，且等待期间超时拒绝无人处理，导致 vitest 报未处理拒绝、CI 三平台测试失败。

## [1.7.6] - 2026-11-27

### Changed

- 升级 pi 核心 `@earendil-works/pi-coding-agent` 1.4.0 → 1.6.1：继承上游更严格的工具参数校验、find 工具路径按搜索目录解析、OpenAI 兼容供应方不再发送空 `tools` 数组、Anthropic 消息线程与更完整的自动重试。桥接侧接口无改动，只新增退出时的凭据写入等待。
- 生产依赖链 `undici` 由 8.10.2 升到 8.12.4，README 记录的审计已知问题解除；`npm audit --omit=dev` 报告 0 项。

### Fixed

- 退出前等 pi SDK 把后台刷新轮换的 OAuth 令牌写入磁盘，再释放会话与实例锁；写入失败只记警告，不影响停止流程。避免重启后鉴权失效。

## [1.7.5] - 2026-11-09

### Changed

- 停止改为先温和后强杀：supervisor 收到停止请求后先发 SIGTERM，桥接可中断模型请求、发送中断通知并释放实例锁；子进程宽限 6 秒、supervisor 宽限 8 秒仍未退出才升级强杀。遗留桥接进程（supervisor 已死）同样先发 SIGTERM。
- 扫码登录响应退出信号：二维码获取、状态轮询、过期刷新、配对码输入与轮询间隔都可被 Ctrl+C/SIGTERM 立即中断，不必等满 35 秒长轮询。

### Fixed

- 退出兜底：第二次退出信号立即结束进程（SIGINT 130 / SIGTERM 143）；首次退出后 30 秒仍有未释放句柄时强制退出，避免模型或网络调用挂起导致无法停止。
- 状态读取不再用 `existsSync` 预检：EACCES/EMFILE/EISDIR 等错误中止本次操作，而不是返回空快照覆盖原文件；损坏文件无法隔离时同样中止并保留现场。
- 任务记录、资料、定时任务、用量与项目偏好补结构校验：合法 JSON 但形状不符时隔离降级，不再抛 TypeError 让功能或整个服务起不来。
- `config.json` 损坏时命令入口仍可加载：`daemon stop`、`login` 等运维命令按可解析的路径字段工作，服务启动与配置读取明确拒绝；`saveSettings` 增加跨进程写锁。
- 模型配置读取、扫码登录、HTTP 响应与附件下载：损坏的 models.json、非 JSON 响应、非零 `ret` 与超限附件给出真实原因；附件上限同时受配置值与 64MiB 服务器硬上限约束。
- 定时任务：用户 `/stop` 不再误报投递失败或停用周期任务；cron 无法计算下次时间时先释放任务再停用；中断的单次任务不会再次触发。
- 会话与资料：会话创建窗口内 `/stop` 与配置修改可见 busy；`/sessions` 只读查看当前会话，不再改写索引；转换完成回调异常不再删除已生成产物。
- 空模型回复只发送一条结束语；切换项目保留已选模型；macOS PID 身份采集固定 UTC；Windows supervisor 停止失败会重试；安装向导拒绝状态目录与工作目录重叠，并使用独占随机探针。
- 测试残留清理按脚本位置定位 `tmp/` 并拒绝符号链接；npm 令牌检查校验到期日并把网络故障与鉴权失效区分开；上下文令牌写入按 250ms 合并，退出前落盘。
- `package-lock.json` 根版本号与 `package.json` 同步（此前停留在 1.7.2）。

## [1.7.4] - 2026-10-26

### Changed

- 同步中英文 README 与 1.7.3 实现对齐：项目结构补齐 `features/` 全层与 `fs-atomic`、`pid-identity` 等 14 个文件的说明；功能清单补状态损坏降级、PID 身份校验、附件流式限额、空闲会话淘汰与字素簇分块；开发段注明 typecheck 覆盖范围与 `tsx` 运行时依赖的原因。
- 故障排查表补损坏隔离、PID 复用、`.reclaim` 残留与附件超限调整四条；环境变量表补 `LOG_LEVEL`、`PI_CODING_AGENT_DIR`、`PI_WEIXIN_MODEL` 并说明程序不读取 `.env` 文件。

## [1.7.3] - 2026-10-26

### Added

- 新增 `src/fs-atomic.ts` 共享原子写（循环写满 + fsync 文件与父目录 + 失败清理临时文件），`config` / `account` / `state` / `context-store` 四处重复实现收敛为一。
- 新增 `src/daemon/pid-identity.ts`：PID 文件保持纯数字（满足 systemd `PIDFile=` 契约），启动时间写入旁路 `.start` 文件，杀进程前校验进程身份，PID 被系统复用时拒绝发信号。
- 新增 `test/pid-lock.test.ts` 14 例，覆盖 PID 文件解析、复用识别、锁回收与原子写。
- typecheck 切换为 `tsconfig.check.json`，测试代码纳入类型检查（此前 0 个测试文件参与）。

### Changed

- 文档转换工作进程改为原子写并输出 sidecar 元数据（输入指纹 + 输出大小/哈希），父进程复用前校验完整性，截断产物不再被永久复用；转换超时与文件损坏分开提示。
- 附件下载改为流式读取并按 `Content-Length` 预检、边读边计数；图片纳入同一上限；超限走 `MediaTooLargeError` 向用户透传具体字节数。
- `chunkText` 改用 `Intl.Segmenter` 按字素簇切分，ZWJ 组合、肤色修饰、区域指示符国旗不再被拆散。
- 空闲会话淘汰（上限 32、空闲 30 分钟，处理中的会话永不淘汰），会话已持久化，淘汰后重开不丢上下文。
- 权限类型收紧：新增 `ResolvedProfile`（permission 必填），`configure()` 与内部缓存改用，漏传在编译期报错。
- `supervisor.log` 加入与 `bridge.log` 一致的 5MB 轮转；`.gitignore` 排除附件目录防误提交用户隐私。
- 清理测试残留目录的 `clean-tmp.mjs` 挂入 `pretest` 与 `test:watch`，前缀对齐全量测试目录并加尾分隔符，`lstat` 拒绝符号链接。

### Fixed

- 状态文件损坏只降级不再瘫痪服务：`readJson` 隔离 `.corrupt-*` 备份并回退空值，覆盖任务记录、资料、定时任务三个模块；语法合法但结构不符同样降级。
- `readJson` 瞬时 IO 错误（EACCES/EIO）改为抛出：原先返回空值会让调用方随后的 `set()` 用残缺快照覆盖原文件。
- 进程锁容错：非法内容按无锁处理，`.reclaim` 残留可回收，重读加间隔并保守处理读取失败，防删活锁与双实例。
- `daemonStatus()` 引入 PID 身份校验，PID 被复用时 stop / start 不再双双卡死。
- `context.json` 存明文 `context_token` 却按 umask 落盘（0664），改为 0600 原子写；`account.json` 临时文件改随机名 + 0600。
- 通知不再"只有开头没有结尾"：接入 `isProcessable` 判定、无内容消息显式回复、`finish()` 兜底结束文案；进度消息不再可能排到结束语之后。
- `/stop` 在"出队后、prompt 开跑前"的窗口补第二次 abort 检查，SDK 对空闲 agent 的 abort 空转不再导致任务跑完才报"已停止"。
- 末条 assistant 消息无文本（只调工具）时不再回退到上一轮旁白。
- `journal` 有界化（500 条上限，running 优先保留）；`library` 去重限定当前项目目录并校验文件存在；检索预算倒序，新上传资料优先入索引。
- `catalog`：skill 名与路径拼入模型指令前清洗换行/控制字符并限长，堵住磁盘元数据到提示词的注入面；`mcpServers` 逐条结构校验。
- `account.loadState` 结构校验，畸形内容隔离备份并视为未登录；`usage.add` 对 NaN / Infinity / 负数按 0 记账。
- `parser` 对畸形字段安全降级（`item_list` 非数组、字段类型不符不再抛 TypeError 丢消息）；归一化数组供媒体下载消费。
- 明确错误不再被折叠成"请检查模型配置"：`UserFacingError` / `MediaTooLargeError` 透传"附件超过大小上限""此命令仅管理员可用"等真实原因。
- `/schedule add` 逐字段校验 JSON 类型与时区有效性，不再以裸 TypeError 暴露给用户。
- Windows 自启注册失败返回明确信息；任务不存在时卸载按未注册处理。

## [1.7.2] - 2026-10-26

对应 PR：[#3 升级 pi-coding-agent 0.82.0 → 1.4.0 并修复 Homebrew 布局 npm 入口查找](https://github.com/ReachForStar/pi-weixin-bridge/pull/3)

### Changed

- 升级 pi-coding-agent 0.82.0 → 1.4.0：桥接引用的 API 在 1.4.0 兼容，无需改动调用代码；`engines.node` 随之上调为 `>=22.19.0`。
- `npmCommand()` 与 CI 运行器增加 Homebrew 分离 formula 布局的 npm 入口候选路径，修复该布局下解析 npm 失败。

### Fixed

- `fast-xml-parser` 改为自身 devDependency：pi 核心 1.4.0 依赖树不再携带该包，Windows 测试原先借用的传递依赖失效导致模块找不到。
- 依赖锁文件 `resolved` 主机统一为 `registry.npmjs.org`，避免 npm 12 远程来源限制导致安装被拒。

## [1.7.1] - 2026-10-01

### Added

- 完善 Windows、macOS、Linux 适配：增加 macOS LaunchAgent 自启，Windows 使用 Node 原生 COM 绑定调用 WMI 与任务计划程序接口，不调用 PowerShell 或 cmd，统一新安装默认目录，三平台 CI 验证。

- 增加 pi-weixin-bridge config：交互配置与 show/get/set/unset/models/model，管理路径、默认模型、访问权限、项目、文件上限和日预算。

### Fixed

- Windows 快捷方式与登录任务直接运行 Node，支持包含空格和中文的 npm 安装路径，保存配置并传递退出码；npm 包不再包含 PowerShell 脚本，更新命令直接运行 npm JavaScript 入口。进程统计改用 WMI，修复 Windows CI 的默认测试超时。
- Windows 登录自启使用实际进程账户 SID 和空 COM 密码参数，修复 0x8007052e 注册失败；中文快捷方式使用 Unicode 保存接口和短启动参数，避免文件名乱码与参数截断。
- Windows 进程运行时间明确使用 UTC 转换，修复非 UTC 时区显示为 0 秒；CI 固定 windows-2022，安装时验证 winax 原生模块是否可用。
- 配置写入前统一校验，使用临时文件原子替换；无效模型、权限、预算、时区或项目不改写原配置。
- 修改路径前要求停止后台，显示环境变量覆盖与状态目录不迁移提示；升级后缺失默认模型可直接 config model 配置，无需重新扫码或完整安装。


## [1.7.0] - 2026-09-30

### Added

- 扫码后从 pi models.json 选择供应方及默认模型；/model 会话独立切换并持久保存，完善 CLI 与微信帮助。
- 文件回传、历史会话切换命名与 HTML 导出、附件去重资料库及本地全文检索。
- 白名单、管理员与只读权限、项目工作目录和工具/技能限制、逐项工具执行确认。
- 持久任务记录与消息编号去重、经确认人工重试、支持时区的持久定时任务。
- 扫描 PDF 逐文件确认云端 OCR，保存受支持办公文档内嵌图片；按日用量预算与只读诊断。

- 固定依赖 anydoc 0.2.4，入站 PDF 与受支持办公文档本地转换为 Markdown，保留原件并将转换结果交给 pi；扫描 PDF 提示需 OCR，不自动上传。

- 按账号、工作目录和微信对话保存 pi 会话，重启后恢复上下文；/new 持久切换新对话并保留历史记录。
- 任务开始确认、长任务每 30 秒进度、任务失败与停止通知；通知仅包含阶段和耗时，不包含工具参数或原始错误。

### Changed

- 用户安装和更新统一从 npm 获取，全局安装后运行 install；移除 GitHub 源安装、npx 安装和 Git 拉取更新入口，GitHub 保存源码与 CI。

- 发布流程仅在 main 推送前后版本号变化且检查通过时执行；发布前由维护者确认版本修改与推送，npm 已发布时可补建 Release，Release 指向本次检查的提交。
- 将本地知识库纳入版本管理。

### Fixed

- 后台异步等待就绪、独占实例与 supervisor 进程锁、停止长运行子进程、关闭日志描述符，区分等待扫码与运行状态。
- Windows 自启使用绝对可执行路径、保留安装参数并传播启动退出码；Linux unit 保存路径并配置 ExecStop。
- /reload 保留会话模型选择，历史会话列表展示完整 UUID，拒绝损坏访问配置。
- 文件与图片上传支持任务取消和 120 秒超时。

- 入站文件名移除目录分隔符与非法字符，随机前缀和独占写入防止路径逃逸及并发覆盖。

- 串行队列中图片回复上下文按实际执行任务绑定，避免后续排队消息覆盖前一个任务的回复目标；/new 与对话共用队列，避免重置竞态。

- 桥接轮询退避可被退出信号中断；后台重登等待不再累积退出监听器。
- HTTP 超时覆盖响应正文读取，已中断的请求不再继续发送，正文网络错误按网络错误分类。
- 文本分块拒绝非法长度，硬切时保持 Unicode 代理对完整。

## [1.6.1] - 2026-09-16

### Changed

- **PM2 移除**：内置 daemon 成为唯一后台常驻方案；删除 `ecosystem.config.cjs`、`pm2` 开发依赖与 `npm run pm2:*` 脚本。曾用 PM2 运行请先 `pm2 stop pi-weixin-bridge` 再 `daemon start`（避免两实例同轮询一账号）。
- CI 加固：job 最小权限 `permissions` + `timeout-minutes` + `concurrency`（同分支串行、不中断进行中的发布）；Release 步骤版本号经 `env` 传入（防表达式注入）且幂等（npm 已发但 Release 创建失败时重跑可补建）。

### Fixed

- 斜杠命令抛错时回复“⚠️ 命令执行失败：…”（此前静默吞错无反馈）；MCP 列表加 100 条上限。
- `/usage` 在模型服务未返回 usage（tokens 全 0 但有助手消息，如部分 OpenAI 兼容代理/自建 vllm）时提示“未返回用量数据”，不再让 0 值看起来像统计故障。
- `account.json` 原子写（tmp+rename，进程中途被杀不损坏）；读取/解析失败打 warn（不再静默视为未登录）。
- skill 目录逐个 try/catch（单目录坏文件不拖垮列表）；mcp.json 损坏打 warn。
- `bin` 入口、`extract-changelog.mjs`（正则转义/CWD 无关/段落缺失报错）、PowerShell 脚本（启动/快捷方式/自启守卫与参数校验）、`.gitignore`（`.env*`/密钥证书类）健壮性加固。
- `main` 字段指向包内真实存在的 `src/index.ts`（CLI 包经 bin 运行，不经 main）。

## [1.6.0] - 2026-09-16

### Added

- `status` 命令 pm2 list 风格表格：supervisor / 桥接两行的 id、name、mode、重启次数、状态、CPU%（两次采样差值）、内存、运行时长；未运行时显示 offline 表格；重启次数由 supervisor 持久化（每次启动归零、崩溃重启递增）。
- `/reload` 斜杠命令：重载模型运行时配置（`ModelRuntime.refresh()` 只读本地 models.json，不走网络），并把当前模型重新应用到所有现有会话；models.json 改动无需重启服务。
- **修复** bridge 会话中用户 hooks（wiki-memory/safe-guard/task-flow/tmp-guard 等订阅 `session_start` 的扩展）不生效：SDK 的 `createAgentSession` 不会触发 `session_start` 事件（仅交互式 CLI 的 `bindExtensions` 会），会话创建后补调 `session.bindExtensions({})`。

## [1.5.3] - 2026-09-16

### Fixed

- 文件/视频接收：CDN 下载增加超时（120s）与重试（3 次递增退避）——瞬断（如 undici terminated）自动重拉；4xx（签名/参数错误）不重试；下载失败日志带重试轨迹。

## [1.5.2] - 2026-09-16

### Changed

- `update` 命令重写：全局安装（`npm i -g`）从 **npm registry** 拉取最新版（`npm install -g pi-weixin-bridge@latest`）并重启 daemon；git 安装走 pull + install + 重启；npx 临时安装提示重跑 `npx -y pi-weixin-bridge install`（npm registry，不再指向 GitHub 仓库）。

## [1.5.1] - 2026-09-16

### Fixed

- package.json 中重复的 `engines` 字段（头部新加 `>=22`、尾部遗留 `>=18`，JSON 后值覆盖前值）导致 npm 发布包声明为旧值；已去重，正确声明 `node >=22`。

## [1.5.0] - 2026-09-16

### Added

- **模型命令**：`/model` 查看当前模型、`/model <provider/modelId>` 切换（应用到所有进行中会话并保存为默认，重启后保持）、`/model list` 列出可用模型（只列 models.json 注册的 provider，避免内置目录上千个模型淹没）；默认模型 `amax/qwen-3.8-27B`，可用 `PI_WEIXIN_MODEL` 环境变量覆盖；未注册的模型引用回退 pi 默认模型（不阻塞服务启动）。
- **斜杠命令完善**（共 9 个）：`/help`（markdown 样式）、`/status`（版本 / 模型 / 工作目录 / 运行时长 / 会话数）、`/new`、`/model`、`/usage`（当前对话消息 / Token / 成本 / 上下文占用）、`/stop`（中断进行中的任务）、`/ping`。
- **skill / MCP 命令**：`/skill`（列出 agentDir + ~/.agents/skills 的 skill 与说明）、`/skill <名称>`（下一条消息按该 skill 处理，pi 先读 SKILL.md 执行）；`/mcp`（列出 mcp.json 的 server）、`/mcp <名称>`（下一条消息调用该 server 工具）。实现为一次性指令（per 会话，消费一次即清除）。
- **回复 markdown 化**：所有命令输出改为 markdown 列表格式——微信 PC 端按 markdown 渲染文本，单 `\n` 被折成空格（之前 /status 显示成一行），列表项才是硬换行。
- 安装向导：`install` 交互式选择保存路径（状态目录 / pi 工作目录，回车默认、`--yes` 非交互）；结果写入 `~/.pi-weixin-bridge/config.json`，后续所有进程（含 daemon 子进程）自动生效。
- 配置三级解析：环境变量 > config.json > 平台默认；pi 工作目录默认按平台区分（Windows `D:\pi_weixin_project`，其他 `~/pi-weixin-project`）。
- 凭据权限加固：POSIX 下状态目录自动收紧 700、账号文件 600（不受 umask 影响）；目录选择前实际探针校验可写。
- 跨平台支持（Linux / macOS）：daemon 杀进程树按平台适配；Linux `daemon install-boot` 注册 systemd 用户服务（免 root，附 linger 提示）；快捷方式步骤仅 Windows。
- `runInstallWizard` 支持注入输入流与显式 interactive 覆盖；行读取器缓存快速管道输入（不丢答案），EOF 优雅回退默认。

### Changed

- **Node 版本要求提升为 22+**：pi-coding-agent SDK 及其内置 undici 在 Node 20 下导入即崩（`webidl.markAsUncloneable is not a function`）；CI 矩阵改为仅 Node 22，package.json 增加 `engines.node >=22`。
- `install` 流程调整为四步（选路径 → 扫码 → daemon → 快捷方式）；路径非默认时带 env 重执行自身，保证登录/daemon 子进程生效新路径。
- `waitForAccountChange` 与 supervisor 退避等待均可被信号打断（SIGTERM 后无需睡满轮询/退避窗口）。
- 退出信号导致的重登等待中断不再记为“致命错误”。

### Fixed

- 未登录场景下状态目录权限不收紧（此前仅 saveState 执行后才收紧）。

## [1.4.0] - 2026-09-16

### Added

- 内置后台 daemon 管理器（`src/daemon/`，零第三方依赖，替代 PM2 硬依赖）：`daemon start/stop/status/restart/logs`。supervisor 进程崩溃自动重启（指数退避 3s→60s 封顶、存活超 60s 重置），PID/日志落在 `~/.pi-weixin-bridge/daemon/`（npx 临时目录被清理不受影响），日志超 5MB 自动轮转。
- 开机自启：`daemon install-boot / uninstall-boot`（每用户登录计划任务，免管理员、隐藏窗口）。
- 后台重登（headless）：后台模式下会话过期不再阻塞在 stdin 等待扫码，日志提示在终端运行 `login` 重新扫码，`account.json` 更新后服务自动恢复。
- 新增 `start`/`status` 等命令兼容（原仅 pm2 路径）。

### Changed

- `install` / `stop` / `status` / `update` / `uninstall` 从 PM2 切换为内置 daemon；PM2 降级为可选路径（`npm run pm2:*` 仍可用）。
- 快捷方式脚本（start/stop-service.ps1）改调 `daemon start/stop`。
- npm 包分发新增 `scripts/` 与 `*.ps1`（开机自启脚本随包发布）。

## [1.3.1] - 2026-07-26

### Added

- `update` 命令：更新到最新版（git 安装走 git pull + npm install + pm2 restart；npx 安装提示重跑安装命令）。

## [1.3.0] - 2026-07-26

### Added

- 斜杠命令（`src/command.ts`）：`/help`（帮助）、`/status`（状态）、`/new`（新对话，清空会话上下文）；未知斜杠命令交由 pi 处理。
- `PiSessionManager.resetSession`（供 /new 重置会话）。
- 斜杠命令单元测试。

## [1.2.0] - 2026-07-26

### Added

- context_token / typing ticket 持久化（`ContextStore`，重启可恢复，支持主动推送）。
- 分级日志（`src/logger/`，info/warn/error/debug + ISO 时间戳，`LOG_LEVEL` 控制）。
- 错误类型分类（`src/ilink/errors.ts`：Network/Auth/Protocol/SessionTimeout），鉴权失效（401/403）自动触发重登。
- 出站媒体：泛型 `uploadMedia` + 文件/视频上传，`builder` 新增文件/视频消息构造。
- markdown 辅助（`src/message/markdown.ts`：格式化/转义/长文本分块），回复超长自动分块发送。
- 消息构造/解析模块化（`src/message/builder.ts` + `parser.ts`）。
- 文档：`docs/architecture.md`、`docs/protocol.md`；示例 `examples/echo-bot.ts`。
- 新增模块单元测试（parser/builder/markdown/context-store）。

## [1.1.0] - 2026-07-26

### Added

- 新增 NOTICE 文件，补充腾讯 MIT 版权声明（iLink 客户端衍生自 Tencent/openclaw-weixin），满足 MIT 衍生归属要求。

### Changed

- LICENSE 注明衍生关系；NOTICE 纳入 npm 包分发；README 许可章节补充归属说明。

## [1.0.1] - 2026-07-26

> 已发布到 npm：[`pi-weixin-bridge`](https://www.npmjs.com/package/pi-weixin-bridge)，可 `npx -y pi-weixin-bridge install` 一键安装。

### Added

- 微信 ClawBot ↔ pi 桥接服务核心：iLink 协议直连（扫码登录、长轮询收消息、发消息）。
- 入站媒体处理：图片解密转 base64 供 pi 视觉理解，语音用服务端转文字，文件/视频解密落盘。
- 出站图片：pi 经 `send_weixin_image` 工具上传发送本地图片（CDN + AES-128-ECB）。
- 「正在输入」状态提示（getconfig + sendtyping）。
- pi 多会话管理：按微信会话隔离 + 串行化。
- CLI：`install` / `login` / `start` / `stop` / `status` / `uninstall` / `help`，支持 `npx` 一键安装。
- PM2 常驻部署（fork 模式，经 bin 包装器进程内运行 tsx，避免 Windows 启动弹控制台框）。
- 隐藏窗口启动/停止快捷方式生成（PowerShell）。
- 单元测试（vitest：AES 加解密、消息提取、iLink 请求构造）与 GitHub Actions CI。
- 发布流程自动化：push 到 main 测试通过后，自动发布 npm 并从 CHANGELOG 提取 notes 创建 GitHub Release。
- 仓库增加 GitHub topics（wechat / ai-agent / chatbot 等 12 个）。
- 新增 `scripts/extract-changelog.mjs`（CI 提取版本 release notes）。
- 英文版 README（README_en.md），与中文版互加切换链接。

### Changed

- npm 包描述改为中英双语，扩充 keywords，提升可发现性。
