# AE Deep Glow -> Deep Glow 2 一键替换与改名面板 (`replace_deepglow_to_v2.jsx`)

一个面向 **Adobe After Effects** 的轻量级 ScriptUI 可停靠/浮动面板脚本，用于将工程中的旧版 **Deep Glow** 一键无损迁移替换为 **Deep Glow 2**，并自动统一效果显示名称。

> An Adobe After Effects ScriptUI panel to batch replace legacy **Deep Glow** with **Deep Glow 2** across an entire project while preserving parameters, keyframes, TemporalEase curves, expressions, and effect stack order.

---

## 核心特性

- **全工程自动扫描与无损替换**：扫描项目内所有合成中的旧版 Deep Glow（含已卸载旧插件显示为 `Missing: Deep Glow` 的缺失状态），并按从下往上顺序替换以保持效果堆栈索引与顺序完全不变。
- **高保真动画与参数迁移**：
  - 自动按中英文参数名与别名映射常用参数（`Radius`、`Exposure`、`Threshold`、`Aspect Ratio`、`Gamma`、`Unmult`、`Dither`、`Tint`、`Chromatic Aberration`、`Blend Mode` 等）；
  - 完整迁移**关键帧、插值类型、`TemporalEase` 速度曲线、空间切线、表达式**以及效果合成选项不透明度（`ADBE Effect Opacity`）。
- **统一显示名称与实时回读校验**：默认将所有替换及已有的 Deep Glow 2 效果显示名称统一设为 `Deep Glow 2`，并在修改后立刻回读校验、输出到面板日志框。
- **自动临时解锁锁定图层**：遇到锁定图层时自动临时解锁完成替换/改名，随后恢复原始锁定状态。
- **可控可选安全项**：
  - 可选「替换时保留旧 Deep Glow（仅关闭眼睛）」方便左右对比效果；
  - 可选「同时将图层名中的 "Deep Glow" 改为 "Deep Glow 2"」。
- **标准可停靠面板 + 单步撤销**：打开面板绝不自动修改工程，需点击 **`一键替换 + 改名`** 触发；全部操作包裹在单步 Undo Group 中，采用**先删后加的线性拓扑**并剔除冗余刷新/多余插值写入，彻底解决 `Ctrl+Z` 一键撤回时的内存崩溃问题。
- **高性能扫描与状态精确恢复**：启动时 `O(N)` 缓存 `app.effects` 与模板效果元数据、按默认值 Diff 跳过冗余设参写入；替换并在 `remove()` 后重新抓取效果引用，精确还原旧效果的小眼睛（`enabled`）开关状态。

---

## 兼容性

| 项目 | 支持范围 |
| :--- | :--- |
| **After Effects 版本** | AE CC 2014 ～ AE 2025 / 2026（实际下限取决于本机安装的 Deep Glow 2 插件系统要求） |
| **语言版本** | 中文 / 英文 / 日文等全语言版本（文件采用 UTF-8 with BOM 编码，核心路径使用英文 `matchName`） |
| **操作系统** | Windows & macOS |

---

## 下载与安装使用

### 1. 下载源文件

- 从本仓库 [Releases](https://github.com/leonlowery507-png/ae-deepglow-to-deepglow2/releases) 页面下载 `replace_deepglow_to_v2.jsx`；
- 或直接在仓库根目录打开 [replace_deepglow_to_v2.jsx](./replace_deepglow_to_v2.jsx) 下载 Raw 文件。

### 2. 打开方式（二选一）

- **方式 A（推荐，可停靠面板）**：
  1. 将 `replace_deepglow_to_v2.jsx` 复制到 After Effects 安装目录下的 `Support Files\Scripts\ScriptUI Panels\`（macOS 为 `Scripts/ScriptUI Panels/`）；
  2. 重启 After Effects，在菜单 **`窗口 (Window)`** 底部找到并打开 `replace_deepglow_to_v2.jsx`，可自由停靠到工作区侧边栏。
- **方式 B（临时浮动面板）**：
  1. 在 After Effects 中打开目标工程；
  2. 点击菜单 **`文件 -> 脚本 -> 运行脚本文件...`**，选中 `replace_deepglow_to_v2.jsx` 即可打开面板。

### 3. 执行替换

1. 按需勾选「保留旧 Deep Glow」或「同时修改图层名」（默认均不勾选）；
2. 点击 **`一键替换 + 改名`**，面板日志框将实时输出替换数量、迁移参数/关键帧/表达式数及改名回读校验结果；
3. 如需还原，直接在 After Effects 中按 `Ctrl+Z`（macOS 为 `Cmd+Z`）即可一键撤回全部改动。

---

## 更新日志

### v1.1.0 (2026-11-26)
- **性能大幅优化**：`O(N)` 缓存 `app.effects` 替代高频全量枚举、缓存 Deep Glow 2 模板属性默认元数据、跳过与默认值一致的参数写入，并在关键帧批量写入路径精简冗余 `LINEAR` 缓动调用。
- **修复 `Ctrl+Z` 撤回崩溃**：重构效果替换顺序为「记录原始状态 -> 删除旧效果 -> 原位添加并按实际参数写入 Deep Glow 2」，消除 `moveTo()` 搭配 `Undo Group` 时引发的 AE 撤回崩溃 Bug。
- **修复小眼睛状态恢复**：在 `remove()` 引起 `PropertyGroup` 引用失效后重新按索引获取效果句柄，确保旧版效果原有的启用/关闭状态（`enabled`）精准还原。

### v1.0.0 (2026-11-25)
- 首个正式版本发布：全工程 Deep Glow 无损迁移至 Deep Glow 2（含参数、关键帧、`TemporalEase`、表达式、堆栈顺序、自动临时解锁与统一改名回读校验）。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
