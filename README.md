# 板差 BoardDelta 0.2

#嘉立创EDA AI生态热身赛

工具生态赛道候选项目，2026 年 12 月 19 日启动。目标是把 PCB 的冗长日志差异压缩成工程师需要复核的变化。先做离线、只读、可重复的检查，输入为嘉立创 EDA 专业版 .eprj3 目录中的 .epcb2 文件。

## 启动时的验收目标

| 需求 | 可复验结果 |
|---|---|
| 能对照两版 PCB 日志 | 识别实际 PCB 文档，跳过内嵌封装与符号，处理后续更改和删除 |
| 分开处理位号、网名和连接 | 重命名不等同于改线，指出受影响焊盘和证据行号 |
| 限定一次改版的范围 | 用显式清单核对获准变化，额外变更阻断 CI，不确定输入不给通过 |
| 工程师和工具都能读懂 | 生成可离线查看的中文报告与结构化 JSON，附三个以上可执行案例 |

参考 [文件格式](https://github.com/easyeda/easyeda-eprj3-format) 与 [V3 日志说明](https://github.com/easyeda/easyeda-client-cli/blob/main/easyeda-format.md)。项目仅检查数据中记录的变更，无法替代硬件审查。

## 0.2 新增能力

此次扩展把同网影响分析、引脚级证据和只读 MCP 工具接入原有比较器。两版仍须来自同一张 PCB。所有逻辑比对均在本地完成。

### 一分钟体验

打开交付目录的「板差-同网影响.html」，无需安装。默认案例只允许 R1 改阻值，意外的 J1.3 换网须另行核对。

1. 在「同网影响」选择 J1.3。改版前的记录在第 6 行，改版后在第 23 行。「失去同网」会看到 R1.2 和 U1.3，「新增同网」会看到 J1.2 和 U1.1。两对减少、两对增加，总共涉及五个引脚、三个元件。
2. 点击成员旁的「追踪」，可继续看该成员的前后网络和保留关系。查询时分别填写位号和焊盘号，位号变化时选对旧版或新版。导出此引脚证据会包含三类成员的全部分页。
3. 切到「网络整体改名」。SDA 改为 I2C_D，清单仍会提示变化，但同网成员保持不变。可查 J1 的 3 脚确认。再切换「焊盘记录消失」查看缺失说明。

### 只读 MCP

由支持本地 stdio 的客户端按需启动 node mcp.js --demo。进程经标准输入输出与宿主通信，不开网络端口，没有监控、轮询或自启动。断开会话时结束。服务启动时读取并固定本次对照，重开才能读取新版本。工具参数不接受文件路径，不写入工程或变更清单。交付包未改动任何客户端设置。

在源码目录执行 node config.js 可打印通用 mcpServers 示例。指定工程时使用 node config.js 旧版.epcb2 新版.epcb2 intent.json，末项可以省略。此命令只向终端打印配置。不同宿主的配置格式可能不同。若宿主调用云端模型，其收到的网名、位号或器件属性可能传给模型服务。商业工程优先用离线页面或本地 CLI。

| 工具 | 输入示例 | 含义 |
|---|---|---|
| boarddelta_summary | {} | 总数、最先需要核对的变更和引脚 |
| boarddelta_changes | {"group":"affected","offset":0,"limit":10} | 选 pending、approved、missing、warnings 或 affected。默认 pending |
| boarddelta_pin | {"ref":"J1","pad":"3","side":"base","relation":"lost"} | 用 base 或 head 定位位号，按 lost、gained、kept 查询同网成员 |

分页默认为 12，最多 50。nextOffset 非空时作为下次 offset。单次工具结果超过 64 KiB 时应减少分页条数或在本地检查报告。引脚号为字符串。工具只呈现记录，不能替代整板复核。建议问「请先概括未匹配的改动，再列出 J1 第 3 脚失去和新增的同网成员，给出前后行号，明确区分日志证据与物理判断」。

### 可复核算法和测试

每个非空网络中的两个不同逻辑脚构成一个无序同网对。比较旧网与新网的成员交集，每个脚保留的同网数等于交集大小减一。分别从旧、新同网数中扣掉保留数，得到失去与新增数。双端分别计数后除二得到全板关系数。空网从不组成同网对。内部 ID 和逻辑脚号用于跨版本对齐，缺失仅表示日志中不再能观察到。网名拆分和合并以跨两个及以上仍有成员的非空网络计算。

影响统计独立于变更许可。即使一项换网已获准，变化仍会出现在影响视图里。CLI 的 report.impact.pins 列出关系发生变化的引脚和计数。未受影响的脚仍可在查询工具中检索。全板不会枚举庞大的所有引脚组合。

    node build.js
    node test.js
    node test-impact.js
    node test-page.js
    python -B test-mcp.py

前三个测试脚本用 Node.js，无第三方依赖。test-page.js 对打包脚本使用内存 DOM 替身，未验证像素布局。可选 test-mcp.py 需已有 Python 3.13、mcp 1.30.0 客户端，用一次性测试进程核验真实协议，不需要模型。样例、自动检查和第三方宿主配置不会自动运行。

## 本地使用

不需要付费服务、外部模型或 npm 依赖。请保留工程原件，先在已保存且停止写入的工程副本上使用。推荐 Node.js 22 或更新版本，实测 26.13.1。

1. 在此目录运行 node build.js，再双击 build/index.html。可直接试用五个内置案例，或者从两个版本的 pcb 子目录分别选取同一板的 .epcb2。
2. 选择一行查看字段与行号。勾选需要核准的事项，导出清单。在下一轮以相同基准板和该清单重新核对。将许可清单纳入人工审阅，避免盲目接受新差异。
3. 命令行运行 node cli.js 旧板.epcb2 新板.epcb2 intent.json。清单可省略，此时每条变化都需复核。前两个参数也可以是只含一张板的工程路径或 .eprj3 文件。标准输出是 JSON。退出码 0 表示范围内匹配，1 需要复核，2 输入不适用。不要将 1 或 2 当作通过。
4. node test.js 运行内置断言。官方案例可额外运行下方集成测试。samples 是可读的最小日志夹具，不是可下单的硬件设计。

| 案例命令 | 结果及验收依据 |
|---|---|
| node cli.js samples/base.epcb2 samples/planned.epcb2 samples/intent.json | 0，R1 的 4.7k 改为 10k，恰好在允许清单 |
| node cli.js samples/base.epcb2 samples/extra.epcb2 samples/intent.json | 1，另有 J1.3 从 SDA 变为 GND，两处证据分别在 6、23 行 |
| node cli.js samples/base.epcb2 samples/rename.epcb2 | 1，同一组 3 个逻辑焊盘整体换名，合并成 1 条同组改名待核 |
| node cli.js samples/base.epcb2 samples/missing.epcb2 | 1，删除了一条焊盘记录，不把缺少数据断言为开路 |
| node cli.js samples/base.epcb2 samples/swapped.epcb2 | 1，两个焊盘互换网络，分开报告两处变化 |

## 官方样板复验

使用官方格式仓库快照，样板本身不随本包再分发。在空目录中准备参考资料，最后一行从本项目根目录运行。

    git clone https://github.com/easyeda/easyeda-eprj3-format.git reference
    git -C reference checkout 211ebee8cb269a7c7b05950e4f9f1d443b293859
    node test.js reference/example/eprj3-example/pcb/PCB1.epcb2

2026 年 12 月 19 日测试得到 12 个元件、24 个逻辑焊盘、2 个有名网络。同文件零差异，在内存副本中改动一条 VCC 网络后精确定位 C1.2。原件不变。此处使用官方格式样例和五组自制变体，尚未连接真实专业版客户端。

## 设计边界

* 以同一 PCB 文档 UUID、元件内部 ID 和逻辑焊盘号对齐，按 ticket 取新记录，同号取较小 client，空值墓碑不计。拒绝多板歧义、跨板 UUID、重复位号、孤立焊盘或同号脚不同网络等不确定输入。
* 相同引脚集合只改网名会合并提示，成组网名互换单独标记。网名本身有含义，仍保留复核要求。许可按板 ID、类别、对象和前后值匹配，多改、漏改和变更值不符均会返回 1。
* 关注 COMPONENT、PAD_NET 和关联 ATTR 的 Designator、Footprint、Device、Value、Supplier Part、Manufacturer Part。其余如封装内部几何、位置与铜走线等不在检查范围。同号同网的多个物理焊盘合为一个逻辑点。底层 ID 全部发生变化时不会自动猜测同一性。
* 仅给出日志记录层面的核对，无电气安全或可制造性保证。保留原厂 DRC 等独立检查。原始数据在本机处理，导出报告可能含网名与零件标识，按工程保密要求分享。

## 演示和贡献

选题、编码和测试由 Codex 协助，开发留痕以仓库提交为准。演示视频简介保留 #嘉立创EDA AI生态热身赛。当前没有接入运行时大模型，不主张多模型兼容分。
