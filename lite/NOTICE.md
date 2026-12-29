# 来源与发布检查

- 本版本基于 BD2pineViewer 1.4.7。Viewer、Spine 渲染、互动、分屏和多轨预设沿用原工程或在其基础上适配。Jitsu 的 MIT 声明见源码 web/LICENSE 和发行包 licenses/LICENSE。
- 使用 Spine WebGL 4.1.56 和 4.2.43，随附 Esoteric Software 的 SPINE-RUNTIMES-LICENSE.txt。使用 Lucide 图标，随附 LICENSE-Lucide.txt。这些文件分别保持原许可。
- 1.5.0 的查重和图集检查改编自本地 BD2 Studio 的 library.py。1.5.1 重新实现了文件遍历、指纹计算、图集页匹配与关系索引，保留五档结果、缓存兼容性和原 Viewer 按一级文件夹管理的规则。构建不读取 Studio 或游戏安装目录。
- 角色 CSV 来自原 Viewer 的同名对照表。补充服装资料、缩略图、头像和约会规则来自本地矩阵、BD2DB 缓存、已提供的素材与既有项目。程序不含完整游戏、Mod、用户语音或 FFmpeg。

## 分发说明

第三方许可仅适用于各自的代码和资源。游戏图像和数据的权利归各自权利人所有。源码中的 .gitignore 默认排除可选的角色缩略图与头像。构建程序只收录 Catalog/heads 和 Catalog/portraits 中实际存在的 WebP 图片。再次分发时请分别核对运行库、角色图像、图标、CSV、约会数据和第三方代码的分发范围。
