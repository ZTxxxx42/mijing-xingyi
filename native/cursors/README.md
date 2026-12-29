# native/cursors — 高分屏鎏金光标

「秘境星仪 · 黑曜鎏金」桌面指针资源。全部由 `scripts/gen-cursors.js` 以有向距离场（SDF）解析几何 + 每像素 8×8 超采样光栅化生成，**不要手工编辑 `.cur`**，修改几何/配色后重新运行脚本即可（幂等）。

## 生成方式

```bash
node scripts/gen-cursors.js          # 生成 arrow/hand 的 .cur 与参考 .svg，并自检结构/热区
node scripts/gen-cursors.js --check  # 只校验磁盘文件是否与最新几何一致（CI 可用，不写文件）
```

脚本零依赖，仅使用 Node 内置 `fs` / `path`。

## 文件清单

| 文件 | 说明 |
| --- | --- |
| `arrow.cur` | 标准箭头指针，内嵌 32×32 / 48×48 / 64×64 三档 32bpp BGRA + AND mask |
| `hand.cur` | 手型指针（食指伸出指向左上），内嵌 32×32 / 48×48 / 64×64 三档 32bpp BGRA + AND mask |
| `arrow.svg` | 箭头的矢量参考版（同一 SDF 几何按 64px 档位导出轮廓等值线），便于核对与 `app/fx.js` 对齐 |
| `hand.svg` | 手型的矢量参考版（含指缝参考线与食指尖端热区标注） |

两个 `.cur` 均为 30894 字节（3 个目录项 + 3 段图像数据），结构完全符合多分辨率 CUR：

- `ICONDIR`：reserved=0，type=2（CUR），count=3
- `ICONDIRENTRY`（16 字节/项）：width、height、colorCount=0、reserved=0、hotX (u16)、hotY (u16)、bytesInRes、imageOffset
- 图像数据：`BITMAPINFOHEADER`（40 字节，`biHeight = 2*h`）+ 自底向上 BGRA 像素 + 1bpp AND mask（行按 4 字节对齐，不透明 bit=0、透明 bit=1）

## 尺寸与热区

| 光标 | 档位 | hotX / hotY | 图像数据字节 | 备注 |
| --- | --- | --- | --- | --- |
| `arrow.cur` | 32×32 | (0, 0) | 4264 | 箭尖像素严格位于图像最左上角 (0,0) |
| `arrow.cur` | 48×48 | (0, 0) | 9640 | 同上 |
| `arrow.cur` | 64×64 | (0, 0) | 16936 | 同上 |
| `hand.cur` | 32×32 | (8, 2) | 4264 | 食指尖端顶点归一化 (0.24, 0.06)，`round(0.24*S), round(0.06*S)` |
| `hand.cur` | 48×48 | (12, 3) | 9640 | 同上 |
| `hand.cur` | 64×64 | (15, 4) | 16936 | 同上 |

手型指尖位置由几何直接计算，各档尺寸各自准确；指尖轮廓外留 ≥1.6px 边距，热区像素不透明（alpha=255）且不裁切。所有图像均为直通 alpha（非预乘），描边宽度随尺寸自适应（外缘深色描边 ≥0.9px，鎏金描边 ≥1.05px），保证 32px 仍锐利不糊。

## 设计说明（「黑曜鎏金」）

由外到内分层：

1. **外缘深色描边**：近黑带冷紫（`#0D0B14 → #040308`），作为浅色壁纸上的轮廓锚点。
2. **纤细鎏金描边**：沿左上 → 右下渐变 `香槟金 #F6E8C6 / #F1DCAE / #E9D2A2 → 鎏金 #D2A750 / #C99A45 → 暗铜 #7A5A2C / #6B4D24`，受光侧（左上）提亮，背光侧压暗。
3. **黑曜石内芯**：近黑带冷紫蓝调（`#181426 → #0C0A13 → #06050A`），近描边处轻微内阴影，受光侧内缘有一圈克制的香槟金高光。
4. **尖端香槟金高光**：箭尖 / 食指尖端处的径向微光（峰值 alpha 混合约 0.34，不刺眼）。
5. **手型指缝**：食指与蜷曲指节之间、蜷指之间及掌部拇指折痕用暗槽 + 极细香槟金反光勾出，小尺寸下仍能读出指节层次。

配色常量集中在 `scripts/gen-cursors.js` 顶部的 `PALETTE` 与 `GOLD_STOPS`，`app/fx.js` 中 `THEME_PALETTES` 的 `champagne / bronze / obsidian / spark`（及对应的 `*Rgb` 数组）字段与之对应，主题切换时画布特效、宿主交互叠加光效与 CSS 光标 SVG 使用同一套色彩层级。

## 校验

脚本每次生成后会解析磁盘上的 `.cur` 自检：文件大小、目录项数量、各档尺寸、热区、`BITMAPINFOHEADER` 字段（`biSize=40`、`biHeight=2*h`、`biBitCount=32`、`biSizeImage`）以及 `bytesInRes`。`--check` 用相同逻辑校验磁盘文件与新生成结果逐字节一致。

在 Windows 上可选的系统级加载验证（PowerShell）：

```powershell
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class CurCheck {
  [StructLayout(LayoutKind.Sequential)] public struct ICONINFO { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr LoadCursorFromFile(string path);
  [DllImport("user32.dll", SetLastError = true)] public static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO info);
  [DllImport("user32.dll")] public static extern bool DestroyCursor(IntPtr hCursor);
}
'@
$h = [CurCheck]::LoadCursorFromFile((Resolve-Path 'native/cursors/hand.cur'))
$info = New-Object CurCheck+ICONINFO
[void][CurCheck]::GetIconInfo($h, [ref]$info)
"hotspot=($($info.xHotspot),$($info.yHotspot))"
```

预期：`arrow.cur` 加载成功且 hotspot 为 `(0,0)`；`hand.cur` 加载成功且 hotspot 为 `(8,2)`（100% DPI 下系统选择 32px 档）。

> 注意：Windows PowerShell 5.1 的 `System.Drawing.Icon` 在解析 CUR（type=2）时会报「参数“picture”必须是可用作 Icon 的图片」，包括 `C:\Windows\Cursors\aero_arrow.cur` 等系统自带光标也会失败，这是 .NET Framework 对 CUR 的限制，不能作为 .cur 有效性判据；请使用上面的 `LoadCursorFromFile` 或宿主实际加载验证。

## 与宿主/页面的关系

- 构建时两个 `.cur` 以嵌入资源 `mijing.cursor.arrow.cur` / `mijing.cursor.hand.cur` 编译进宿主 exe（`scripts/build-native.ps1` 的 `/resource:` 参数，编译前会检查 `native/cursors/arrow.cur` 与 `hand.cur` 是否存在）。
- 运行时由 `native/CursorManager.cs` 管理：解压到 `%LOCALAPPDATA%\MijingXingyi\cursors\`，用 `LoadCursorFromFileW` + `SetSystemCursor` 替换系统 `OCR_NORMAL`（箭头）/ `OCR_HAND`（手型）；退出、异常或 `--restore-cursors` 时以 `SystemParametersInfoW(SPI_SETCURSORS)` 还原。托盘「黑曜鎏金系统光标」与控制台「鎏金光标」按钮通过 `CursorManager.SetEnabled` 开关（`native/HostContext.cs` 的 `SetCursorEnabled` 统一调用）；测试隔离环境变量 `MIJING_TEST_NO_SYSTEM_CURSOR=1` 时不触碰真实系统光标。
- 页面 `app/fx.js` 的独立模式自绘星盘光标与宿主交互叠加星盘（28 px）在同一主题下使用同一套鎏金层级，切换主题互不干扰。
- 重新生成资源后无需改页面代码；如需核对轮廓，可直接用浏览器打开同目录的 `arrow.svg` / `hand.svg`（几何按 64px 档位绘制，颜色与 `.cur` 一致）。
