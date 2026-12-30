# Directory Opus 文件链接

一个面向 **Windows 上的 DeepSeek Harness（DSH）0.3.0-rc.2 至 0.4.x** 的插件：让 DSH 的「在文件夹中显示」和打开目录操作调用 **Directory Opus**，而不是写死的 `explorer.exe`。插件自带设置页和实时开关，不修改系统默认文件管理器，也不修改 Directory Opus 的配置。

> English summary: This Windows-only DSH bundle routes file-manager gestures (“Show in folder” and folder/workspace opening) through Directory Opus. A switch in **Settings → Directory Opus** turns the behavior on or off immediately. Explicit “Open with” application launches and default-application opens of files are left unchanged.

## 功能

- 「在文件夹中显示」：在 Directory Opus 中打开文件所在目录并选中该文件。
- 打开目录或工作区：使用 Directory Opus 打开该目录，而不是资源管理器。
- 设置页开关：**设置 → Directory Opus**。默认开启；关闭后立即恢复 DSH 原生行为，无需重启。
- 开关状态会保存到 DSH 当前 profile 的用户配置层，重启后仍然生效。
- 自动查找 Directory Opus：先查标准安装目录，再查 Windows `App Paths` 注册信息。
- 调用前复用 DSH 自己的路径校验；启动时使用参数数组直接调用 `dopusrt.exe`，不经过 shell。

## 安装

需要 Windows 和已安装的 Directory Opus。本仓库就是可安装的 DSH bundle，无构建步骤、无第三方依赖。

在 DSH 的插件页添加以下安装来源：

```text
github:JamesYasR/dsh-directory-opus
```

也可以在当前 DSH profile 的终端中执行等价命令（以 `desktop` profile 为例）：

```powershell
dsh plugin --profile desktop add github:JamesYasR/dsh-directory-opus
```

安装后确认 bundle **dsh-directory-opus** 已启用。打开 **设置 → Directory Opus**，即可看到开关和当前状态。

## 开关行为

| 操作 | 开启 | 关闭 |
|---|---|---|
| 在文件夹中显示文件 / 在文件管理器中定位文件 | Directory Opus 打开父目录并选中文件 | DSH 原生行为（Windows 上为 Explorer） |
| 打开目录 / 工作区 | Directory Opus 打开目录 | DSH 原生行为（Windows 上为 Explorer） |
| 用关联程序打开文件 | 不变，仍由系统按文件类型关联启动 | 不变 |
| 「打开方式」中指定某个应用 | 不变，仍启动指定应用 | 不变 |

开启时 DSH 会让 Directory Opus 在活动 Lister 中复用已有标签页，或新增标签页显示目标。目标文件会被选中。

## 查找与故障排查

插件按以下顺序寻找 `dopusrt.exe`：

1. `%ProgramFiles%\GPSoftware\Directory Opus\dopusrt.exe`
2. `%ProgramW6432%\GPSoftware\Directory Opus\dopusrt.exe`
3. `%ProgramFiles(x86)%\GPSoftware\Directory Opus\dopusrt.exe`
4. `%LOCALAPPDATA%\Programs\GPSoftware\Directory Opus\dopusrt.exe`
5. `HKLM/HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\dopus.exe` 指向的安装目录（会找到同目录下的 `dopusrt.exe`）。

如果开启后提示无法打开，请先确认 Directory Opus 已安装，且 `dopusrt.exe` 位于上述位置之一。若暂时不想处理，把 **设置 → Directory Opus** 的开关关闭即可立即恢复默认方式。

## 实现说明

DSH 0.3.0-rc.2 与 0.4.0-rc.1 中仍有两处独立的文件管理器调用路径：

1. `desktopFiles` 服务：插件在本进程内包装该服务的 `open` 操作，先调用原服务校验 Host 路径并判断目标类型，再把符合条件的已校验路径交给 `dopusrt.exe`。关闭开关时直接调用原服务。
2. Open in app 的 `explorer` 条目（`POST /open-in-app/open`）：通过 WebServer 的 `webserver/request` 中间件，在完成原 `authorize` 校验、确认调用者是 owner 后，解析原本发给该路由的 JSON；只接管 `app: "explorer"` 且目标是目录的请求。其他请求按原请求体回放给原路由。

Directory Opus 调用参数：

```text
dopusrt.exe /cmd:active Go "<已验证的路径>" NEWTAB=findexisting
```

`Go` 接受文件路径时会在 Opus 中导航到父目录并选中文件；`NEWTAB=findexisting` 使活动 Lister 复用已有标签页或新增标签页。

插件卸载或停用时，两个桥接都会撤销，`desktopFiles.open` 恢复原实现。插件不会写入注册表、不修改 Explorer Replacement 设置，也不改变文件关联。

## 兼容性

- 运行平台：Windows
- DSH：`>=0.3.0-rc.2 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`（`package.json` 的 `engines.dsh`）。保留 0.3.x 支持并覆盖整个 `0.4.x` 系列；`0.5.0` 及以后暂未声明兼容，需先复核插件使用的内部接口。
- Node.js：20 及以上（DSH Desktop 内置运行时满足要求）
- 在实测环境：DSH 0.4.0-rc.1、Directory Opus 13.26、Windows（此前在 0.3.0-rc.2 上验证）

非 Windows 平台不会改变 DSH 的打开行为；开关仍可能显示，但不会生效。

## 开发与测试

在仓库根目录运行：

```powershell
node --test test/*.test.mjs
node --check index.js
node --check client.js
```

测试覆盖参数构造、路径类型与时机的判定、开关与清理、Web 路由鉴权/回放/错误响应，以及包清单和资源。不修改真实系统设置。

## 许可

[MIT](LICENSE)
