# 成品页回归测试

使用 Python 3.11 或更新版本和 Google Chrome 或 Chromium。在仓库根目录执行以下命令。浏览器依赖只用于测试，运行 `npm run verify` 无需安装 Python 包。

```shell
python -m pip install -r tests/e2e/requirements.txt
npm run verify
python tests/e2e/check_evidence.py
npm run test:e2e
```

最后一行等同于 `python tests/e2e/verify_v2.py`。仅重跑一个用例可用 `python tests/e2e/verify_v2.py Studio.test_demo_history`。在 Windows 上建议使用与浏览器版本匹配的 ChromeDriver。如未指定驱动，Selenium Manager 会查找驱动，首次运行可能需要联网。

| 可选环境变量 | 用途 |
| --- | --- |
| `CHROME_BIN` | Chrome 或 Chromium 可执行文件的完整路径 |
| `CHROMEDRIVER` | ChromeDriver 可执行文件的完整路径 |
| `E2E_DIST` | 成品目录，默认使用仓库根目录下的 `dist`。可指向独立的旧版构建做回归对照 |
| `E2E_ARTIFACTS` | 失败记录目录，默认由系统在临时目录分配，失败时打印实际位置 |
| `E2E_TIMEOUT` | 等待画布、按钮、下载或数据库变化的秒数，默认 8 |

每个用例由 ChromeDriver 建立全新的临时浏览器配置和下载目录。测试从临时回环 HTTP 服务下的 `/image_splice/` 加载构建文件，禁用外部站点请求。用例内切换窗口或刷新时共享该用例的 IndexedDB。剪贴板写入使用内存替身，通过实际生成的 PNG 校验透明度、颜色和尺寸。触控使用 Chromium 触摸事件模拟，真实跨应用剪贴板和真机触控仍须单独验证。

样本 `fixtures/legacy.isplice.json` 与 `fixtures/legacy.draft.json` 来自基线 `5f35b03` 的工程导出与 IndexedDB 保存流程，使用合成底图、两张重叠贴图、序号、文字和笔迹。其他样本由 Pillow 按已知像素值生成。测试失败时保存截图、异常、浏览器日志、画布尺寸、输入文件和已下载的输出。CI 只上传通过测试的同一份 Pages 文件，失败时上传诊断材料并跳过部署。

## 检查错误记录与恢复

`check_evidence.py` 单独启动浏览器，上传合成底图和贴图，下载成图，再触发一个已知的断言失败。它只接受预期的那一次失败，并检查异常、浏览器状态、控制台标记、截图中的贴图、两个输入和实际下载的像素。缺文件、出现其他异常或没有触发断言都会让命令失败。自检使用独立临时目录，正常测试的失败记录仍由 `E2E_ARTIFACTS` 指定。

可用以下命令复验高风险分支。测试中的故障注入只影响该用例的浏览器配置。

```shell
python tests/e2e/verify_v2.py Storage.test_background_paste_failure_is_atomic ClipboardRecovery
python tests/e2e/verify_v2.py ProjectCases Interaction
python tests/e2e/verify_v2.py History.test_overlay_cache_miss_and_retry Editing.test_overlay_drag_repaints_only_intersecting_layers
```

`Storage` 覆盖后台分配失败、连续粘贴、写入中编辑、配额、窗口间删除和改名交错。`ProjectCases` 比对图源、边界、对象标识和旋转后的下载。`Interaction` 以浏览器触摸事件点按导入入口，拦截系统文件选择窗口后由 Selenium 传入合成文件，并验证失捕和切页恢复。

## 在 Linux 上验证原生剪贴板

安装前述测试依赖、Chrome 或 Chromium、匹配的 ChromeDriver，以及系统包 `xvfb`、`xclip`。构建完成后，从仓库根目录运行以下命令。

```bash
python tests/e2e/x11_clipboard.py
```

三项测试使用独立于用户桌面的 Xvfb 显示服务，启动失败直接报错。其中一项通过浏览器写入原生剪贴板，在独立的 xclip 进程中读取 PNG，随后在空页签按 Ctrl+V，比对下载的每个像素。另一项通过 HTTP Permissions-Policy 禁止网页写入剪贴板，检查剪切蓝色选区后应用内粘贴为蓝图，系统粘贴仍是外部程序放入的红图，原页撤销后恢复全部像素。第三项允许系统写入但故意返回尺寸相同、颜色错误的 PNG，核对写入遭拒、蓝色原图仍在，系统剪贴板与应用内原有的红图均可恢复。

常规的 `npm run test:e2e` 保留隔离的剪贴板替身，适用于 Windows 和无图形界面的测试环境。
