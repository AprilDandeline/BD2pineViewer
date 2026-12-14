# BD2pineViewer — 棕色尘埃2 技能动画查看器

一个用于查看《棕色尘埃2》(Brown Dust 2) 角色技能动画的桌面工具。基于 [anosu/Spine-Viewer](https://github.com/anosu/Spine-Viewer)（MIT）改造，使用官方 [Spine runtime](https://esotericsoftware.com/spine)（spine-webgl 4.2.43）渲染。

## 功能特性

- **Spine 动画预览**：加载 `.skel` / `.json` + `.atlas` 骨架文件，拖拽或双击打开
- **多轨叠加播放**：把同一角色的多段动画（如攻击动作 + 特效）层层透明叠加，复现游戏内的叠加型技能动画
- **逐轨控制**：每层独立透明度（α）、独立播放、混合模式
- **叠加预设**：把当前多轨叠加方案保存为预设（按文件名隔离），一键还原；支持导出/导入 JSON 分享
- **Refresh 一键刷新**：用过多轨叠加后，点一下即可回到单一动画查看，无需重新拖入文件
- **动画导出**：导出为 GIF / WebM / 视频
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
    ├── renderer.js    # 渲染核心（spine-webgl 4.2.43）
    ├── css/           # 样式
    ├── js/
    │   ├── operator.js          # 动画/叠加/刷新操作
    │   ├── listener.js          # 事件监听
    │   ├── overlay-presets.js   # 叠加预设管理
    │   ├── export.js            # 导出逻辑
    │   └── util.js
    ├── pages/export.html
    └── assets/
        ├── image/otogi.ico
        └── js/spine-webgl-4.2.43.js
```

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

- [Spine runtime](https://esotericsoftware.com/spine) 版权归 Esoteric Software 所有
- 游戏资源（角色动画）版权归 NEOWIZ 所有，本工具不包含任何游戏资源

## 致谢

- [anosu/Spine-Viewer](https://github.com/anosu/Spine-Viewer) — 原始项目
- [Esoteric Software](https://esotericsoftware.com/) — Spine runtime
