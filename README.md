# 板差 BoardDelta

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

## 本地使用 0.1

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

2026 年 12 月 19 日测试得到 12 个元件、24 个逻辑焊盘、2 个有名网络。同文件零差异，在内存副本中改动一条 VCC 网络后精确定位 C1.2。原件不变。实测范围为此样例和五组自制变体，尚未连接真实专业版客户端。

## 设计边界

* 以同一 PCB 文档 UUID、元件内部 ID 和逻辑焊盘号对齐，按 ticket 取新记录，同号取较小 client，空值墓碑不计。拒绝多板歧义、跨板 UUID、重复位号、孤立焊盘或同号脚不同网络等不确定输入。
* 相同引脚集合只改网名会合并提示，成组网名互换单独标记。网名本身有含义，仍保留复核要求。许可按板 ID、类别、对象和前后值匹配，多改、漏改和变更值不符均会返回 1。
* 关注 COMPONENT、PAD_NET 和关联 ATTR 的 Designator、Footprint、Device、Value、Supplier Part、Manufacturer Part。其余如封装内部几何、位置与铜走线等不在检查范围。同号同网的多个物理焊盘合为一个逻辑点。底层 ID 全部发生变化时不会自动猜测同一性。
* 仅给出日志记录层面的核对，无电气安全或可制造性保证。保留原厂 DRC 等独立检查。原始数据在本机处理，导出报告可能含网名与零件标识，按工程保密要求分享。

## 演示和贡献

选题、编码和测试由 Codex 协助，开发留痕以仓库提交为准。演示视频简介保留 #嘉立创EDA AI生态热身赛。当前没有接入运行时大模型，不主张多模型兼容分。
