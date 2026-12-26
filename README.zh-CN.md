# Pi Skin

[English](README.md) · [使用手册](docs/guide.zh-CN.md) · [更新记录](CHANGELOG.md) · [MIT](LICENSE)

给 [Pi 编程助手](https://github.com/earendil-works/pi) 换一个可以点的首页。直接输入就能开始新会话，点「恢复会话」找回上次的项目，也可以摸摸小狐狸。

![Kitty 实拍，白狐、四个快捷入口和可点击的模型栏](docs/home.png)

- **首页**可以换立绘、调字标配色、挪菜单、调整前四个快捷入口。第五项固定为「退出」。终端无法显示图片时，白狐会切换成字符画。
- **对话**里可以收藏消息、跨当前会话的分支查书签，放大本地图片，复制公式时取回 LaTeX 原文。
- **底栏**可以直接点供应商、模型和思考等级。自定义面板支持简体中文和英文，能选居中、下方或侧边布局，也能切换实心与透明。

<details>
<summary>看看设置面板和白狐动画</summary>

![侧边设置面板](docs/settings.png)

![戴紫围巾的白狐](docs/fox-preview.gif)

</details>

## 安装

已在 **Linux、Pi 1.10.0、1.11.0 或 1.12.0、Node.js 26** 下测试。先用 `pi --version` 确认版本。还需要 npm、Git、Bash、GNU tar、coreutils 和 flock。推荐 Kitty 搭配 Nerd Font。

关闭 Pi，在存放源码的目录中执行以下命令。

```sh
git clone https://github.com/Asanilo/pi-skin.git
cd pi-skin
npm run setup
```

重启 Pi，打开 **Settings → Language** 即可切到简体中文。也可以输入 `/skin-settings`。请保留源码目录，后续在这里更新和回滚。

想先独立试用，把最后一行换成 `npm run setup -- --agent-dir "$HOME/.pi-demo/agent"`，再用 `pi --agent-dir "$HOME/.pi-demo/agent"` 启动。后续维护命令也要传同一个目录。

安装脚本先测试当前提交，再把运行文件装到 `~/.pi/agent/local/pi-skin`，原配置备份在 `local/.pi-skin-setup-*`。安装会开启全屏、pi-slate 主题和精简启动页，将全局 npm 版 pi-open-tui、pi-tidy、pi-better-render 的加载项替换为套件。项目配置、Git 来源和手动加载的同名扩展需自行检查，避免重复。新配置默认使用英文和动态白狐，已有偏好会保留。

安装和部署时会预先构建三个扩展。Pi 加载小入口，Node 按内容哈希加载对应的模块。切换前，脚本会用独立的离线配置验证命令注册。部署后用 `/reload` 加载新版，依赖有变化时重启 Pi。直接从源码目录开发仍使用 TypeScript。

## 常用操作

| 想做什么 | 怎么操作 |
| --- | --- |
| 恢复会话 | 点「恢复会话」，Ctrl+A 切换目录范围。重命名或删除用原生 `/resume`。 |
| 查看更新 | 打开「扩展」后选「官方」或「扩展」。按 Enter 只检查，选中有 ↑ 的包后点击「更新」或按 U 单独安装。更新后按提示重启或重载。 |
| 阅读更新日志 | 「扩展」旁的 ● 表示有未读日志，↑ 表示待升级数量。选「官方」或具体扩展，点「更新日志」或按 L。阅读时收起立绘，给正文留出更多空间。滚轮浏览，← → 切换版本，Esc 返回。`/changelog` 仍可查看 Pi 完整历史。 |
| 收藏回答 | 点消息上的图钉，或用 `/bookmark`。输入 `/bookmarks` 搜索、编辑和移除。 |
| 看大图 | 点缩略图或输入 `/images`。滚轮缩放，0 适应窗口，1 原尺寸，Esc 退出。 |
| 换立绘和签名 | 在「首页与外观」调整布局。图片路径和签名列表写进 `~/.pi/agent/pi-skin.json`，见[示例](docs/guide.zh-CN.md)。 |

## 更新、回滚和卸载

关闭 Pi，在没有未提交改动的源码目录运行。三个 npm 命令都能追加 `-- --dry-run` 试跑。操作后重启 Pi。

| 命令 | 效果 |
| --- | --- |
| `git pull --ff-only && npm run deploy` | 验证并替换运行副本，旧版放在 `local/.pi-skin-backups/`。 |
| `npm run rollback` | 切回最近一次备份，同时保留当前版本。 |
| `npm run remove-skin` | 恢复被替换的插件和设置，保留后续偏好、会话和立绘。移出的副本保存在 `local/.pi-skin-removed-*`。 |

「官方」执行 `pi update --self`，共用这份安装的实例都会升级。「扩展」列出配置中的包和已加载的单文件、目录扩展，包含未注册命令的工具和钩子。Pi Skin、OpenTUI 和 Tidy 合为一行。用滚轮或 ↑/↓ 浏览，右下角显示当前位置。对未固定版本的 npm 和 Git 包，更新只执行 `pi update --extension <来源>`。

安装 [pi-extensions 管理器](https://github.com/Asanilo/pi-extensions#readme) 后，「检查」还会比对总仓发布版本，试打新版上游补丁。有 ↑ 才能单独更新，选中带 ! 的条目可查看原因。更新前自动备份，完成后重启 Pi。未接入管理器的本地文件只读。命令列表可从「扩展 → 命令」或「设置 → 高级 → 扩展」打开。

部署和回滚只换代码。手动加载的旧实例没有安装记录，需手动移除三个路径并恢复原主题和 OpenTUI 的 Header。其他 npm 和 Git 扩展仍用 `pi update --extensions`。运行 `npm run upstream -- --diff` 可查看套件内三个上游发布包的变化，不会自动合并。

## 数据与兼容性

助手回复里的 Markdown 预览只读取工作目录、Downloads、Pictures 和受支持的 Pi 临时截图。远程图片和裸路径保留为文本。预览不会额外写入会话，Pi 本身可能保存实际附件和工具结果。书签使用会话树标签。配置备份请留在本机。

公式需要中日韩字体时，渲染器可能从 jsDelivr 下载并校验 Noto 字体，可用 `PI_BETTER_RENDER_FONT_DOWNLOAD=0` 关闭。用 `PI_BETTER_RENDER_TEX=off` 关闭外部 TeX 回退。Mermaid 仅在设置 `PI_BETTER_RENDER_MERMAID_INSTALL=1` 后才允许自动安装。

部分功能依赖 Pi 内部接口。安装时会校验版本。如果单独升级 Pi 导致版本不匹配，增强渲染、消息钩子、更新提示接管和滚轮适配会暂停。

[开发指南](AGENTS.md) · [交互检查](docs/interaction.md) · [上游来源与许可](THIRD_PARTY.md)
