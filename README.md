# BD2pineViewer — 棕色尘埃2 技能动画查看器
## 1.5.1 Lite · 服装图鉴与互动预览

[下载 Windows x64 便携版 / Download](https://github.com/AprilDandeline/BD2pineViewer/releases/tag/v1.5.1) · [使用说明](./lite/使用说明.md) · [Lite 源码与构建](./lite/)

下载 **BD2pineViewer-1.5.1-Lite.zip**，完整解压到独立目录，运行 **BD2pineViewer.exe**。在右上角设置中选择 Mod 根目录。完整包带有 206 张小头像和 189 张封面，支持服装分类、约会触点提示、Spine 4.1 / 4.2 预览与分屏对比。替换程序旁的角色 CSV 后按 F5 刷新。

Extract the entire Lite ZIP into a new writable folder and run **BD2pineViewer.exe**. Select your mods folder under Settings. Choose two mods and press Ctrl + Enter to compare them. Use the language menu to switch between Chinese and English.

> Lite 的管理器和预览器都在 [lite](./lite/) 目录中。以下内容保留供使用旧版 Electron 工程的用户查阅。


## 1.3.0 · Spine 4.1 / 4.2 双版本预览

[下载 Windows x64 便携包或增量包](https://github.com/AprilDandeline/BD2pineViewer/releases)

- **首次使用**　解压 `BD2pineViewer-1.3.0-win64.zip`，在 `BD2-Bilingual` 目录运行 `BD2pineViewer.exe`。完整包已包含管理器和预览器。
- **从 1.2.2 升级**　关闭管理器及所有预览窗口，将 `BD2pineViewer-1.2.2-to-1.3.0.zip` 解压到 `BD2pineViewer.exe` 所在目录。合并同名目录，覆盖对应文件。个人配置保持不变。
- **查看版本**　普通预览的标题栏和分屏窗口的每一栏都显示实际骨架版本。JSON 和 SKEL 会自动使用匹配的运行库，支持 4.1 与 4.2 同屏比较。保留原始版本号、同名图集及贴图目录。未知或不支持的版本会提示原因。

Spine 4.1 and 4.2 JSON and SKEL files are detected per model, including in mixed-version comparisons. Use the full Windows x64 ZIP for a new installation. To upgrade from 1.2.2, close all windows and extract the update ZIP next to `BD2pineViewer.exe`.

## 分屏对比与双语界面

搭配 [PyQt6 管理器](https://github.com/AprilDandeline/browndust2-spine-viewer-4.2) 1.2.2 使用。管理器目录下的 `SpineViewer-anosu/SpineViewer.exe` 为预览器入口。请先关闭旧预览器再启动新版。

- 在管理器点 **分屏对比**，依次勾选 2–6 个 Mod，再点 **开始对比**。分屏窗口和普通预览可以同时打开。
- 分屏可同步播放、同名动画和视角。拖动平移、滚轮缩放、双击归位。空格切换播放，左右键逐帧，Home 回到开头。可拖入骨架替换单栏。
- 在预览窗口右上角或管理器的 **更多 → 语言 / Language** 中切换中文或 English。同一安装目录下的窗口共用 `ui-language.txt`，普通预览保留多轨叠加、预设和导出功能。

Choose **English** at the top right of the viewer, or open **更多 → 语言 / Language** in the manager. Select **Compare**, choose 2–6 mods and click **Start comparison**. Use Space to play or pause and the arrow keys to step through frames.

一个用于查看《棕色尘埃2》(Brown Dust 2) 角色技能动画的桌面工具。基于 [anosu/Spine-Viewer](https://github.com/anosu/Spine-Viewer)（MIT）改造，使用官方 [Spine runtime](https://esotericsoftware.com/spine)（spine-webgl 4.1.56 和 4.2.43）渲染。

## 功能特性

- **Spine 动画预览**：加载 `.skel` / `.json` + `.atlas` 骨架文件，拖拽或双击打开
- **多轨叠加播放**：把同一角色的多段动画（如攻击动作 + 特效）层层透明叠加，复现游戏内的叠加型技能动画
- **逐轨控制**：每层独立透明度（α）、独立播放、混合模式
- **叠加预设**：把当前多轨叠加方案保存为预设（按文件名隔离），一键还原；支持导出/导入 JSON 分享
- **Refresh 一键刷新**：用过多轨叠加后，点一下即可回到单一动画查看，无需重新拖入文件
- **动画导出**：导出为 GIF / APNG / MP4
- **背景色 / 皮肤 / 槽位透明度**：完整控制

## 目录结构

```
resources/app/
├── main.js            # Electron 主进程（窗口、CLI、文件关联）
├── preload.js         # 预加载脚本
├── package.json
├── ffmpeg/            # ffmpeg 二进制（占位，需自备，见下）
├── assets/            # 图标等静态资源
└── src/
    ├── index.html     # 主界面
    ├── renderer.js    # 普通预览渲染
    ├── css/           # 样式
    ├── js/
    │   ├── spine-runtime.js     # 版本识别、运行库选择与 WebGL 上下文管理
    │   ├── operator.js          # 动画/叠加/刷新操作
    │   ├── listener.js          # 事件监听
    │   ├── overlay-presets.js   # 叠加预设管理
    │   ├── export.js            # 导出逻辑
    │   └── util.js
    ├── pages/export.html
    └── assets/
        ├── image/otogi.ico
        ├── js/spine-webgl-4.1.56.js
        ├── js/spine-webgl-4.2.43.js
        └── js/SPINE-RUNTIMES-LICENSE.txt
```

## 运行库维护

4.1 运行库由 [Spine 官方 4.1 分支源码](https://github.com/EsotericSoftware/spine-runtimes/tree/77a5db0ec6d16331f5efbaa7662bba9355bd3424/spine-ts) 构建，4.2 沿用已有运行库。每个骨架的图集、解析器、动画状态和渲染器使用同一套运行库。两套脚本已随仓库提供。若需要重新生成 4.1 脚本，使用 Node 24 在本仓库根目录执行 `node maintenance/build41.cjs <对应提交的官方仓库根目录> src/assets/js`。

## 构建（Windows）

```bash
# 1. 安装依赖
npm install

# 2. 准备 ffmpeg（导出视频需要）
#    把 ffmpeg.exe 放到 ffmpeg/ 目录，参考 ffmpeg/readme.md
#    下载：https://www.gyan.dev/ffmpeg/builds/

# 3. 打包为便携版（生成 SpineViewer.exe）
npm run package-portable
```

## 使用

1. 启动 `SpineViewer.exe`
2. 把角色的 `.skel`（或 `.json`）+ `.atlas` 拖进窗口，或双击文件
3. 在 Animation 列表勾选动画（track 0 = 基础层）
4. 切换到 track 1~6，勾选更多动画实现叠加；用 α 滑块调每层透明度
5. 在「叠加预设」里「保存当前方案」，之后可一键还原（预设按文件名隔离，同名文件共享）
6. 用 **Refresh** 回到单一动画查看

## 叠加说明

游戏内的叠加型技能动画（如角色动作 + 技能特效层）是**多个独立骨架实例**在透明背景上逐层渲染的。本工具还原了这种方式：

- track 0 = 基础骨架
- track 1~6 = 各自独立的骨架实例（共享 skeletonData，贴图完整）
- 渲染时按顺序 `drawSkeleton` 多层透明合成
- 每帧把所有叠加层的 `trackTime` 强制锁定到基础层，消除相位漂移和卡顿

## 许可证

本项目基于 MIT 许可的 [anosu/Spine-Viewer](https://github.com/anosu/Spine-Viewer) 修改而来，遵循 MIT 许可（见 `LICENSE`）。

- [Spine runtime](https://esotericsoftware.com/spine) 版权归 Esoteric Software 所有。请参阅 [Spine Runtimes 许可](src/assets/js/SPINE-RUNTIMES-LICENSE.txt)
- 游戏资源（角色动画）版权归 NEOWIZ 所有，本工具不包含任何游戏资源

## 致谢

- [anosu/Spine-Viewer](https://github.com/anosu/Spine-Viewer) — 原始项目
- [Esoteric Software](https://esotericsoftware.com/) — Spine runtime
