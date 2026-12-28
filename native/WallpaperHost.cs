// 秘境星仪 — Windows 桌面壁纸层挂载（逐行移植自 electron/wallpaper.js，改为直接 P/Invoke）
//
// 目标：把宿主 Form 挂进「桌面图标背后」的壁纸层：无边框、铺满主屏、不占任务栏、
// 不进 Alt-Tab、不抢焦点，桌面图标始终显示在其上方，桌面右键仍是系统菜单。
//
// 桌面结构差异（均在本模块内兼容）：
//   1) raised 结构（Win11 24H2+ 新版桌面，本机实测）：
//      Progman 带 WS_EX_NOREDIRECTIONBITMAP，SHELLDLL_DefView（图标层）与
//      WorkerW（壁纸层）都是 Progman 的直接子窗口；顶层不存在壁纸 WorkerW。
//      做法：窗口以 WS_CHILD 挂为 Progman 的子窗口，插到 SHELLDLL_DefView 正下方，
//      再把 Progman 的子 WorkerW 压到最底。
//   2) 经典结构（Win10 / 早期 Win11）：Progman 收到 0x052C 后创建顶层 WorkerW，
//      位于含 SHELLDLL_DefView 的顶层窗口之后（Z 序下方）；窗口挂为该 WorkerW 子窗口。
//   3) 兜底：可见且铺满主屏的顶层 WorkerW；最后退到 Progman 自身。
//
// 与旧版的差异（规格要求）：不再设置 WS_EX_LAYERED（页面本身不透明，WinForms 子窗口 +
// WebView2 在分层窗口下渲染不可靠），因此 attach 不再调用 SetLayeredWindowAttributes，
// verify 不再检查 layered / alpha。
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using N = MijingXingyi.NativeMethods;

namespace MijingXingyi
{
    internal class RectI
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;

        public RectI(int left, int top, int right, int bottom)
        {
            Left = left;
            Top = top;
            Right = right;
            Bottom = bottom;
        }

        public int Width { get { return Right - Left; } }
        public int Height { get { return Bottom - Top; } }

        public string ToJson()
        {
            return "{\"left\":" + Left + ",\"top\":" + Top + ",\"right\":" + Right + ",\"bottom\":" + Bottom
                + ",\"width\":" + Width + ",\"height\":" + Height + "}";
        }

        public override string ToString()
        {
            return Left + "," + Top + "," + Right + "," + Bottom;
        }
    }

    internal class HostInfo
    {
        public bool Raised;
        public string Kind;
        public IntPtr Progman;
        public IntPtr DefView;
        public IntPtr WorkerW;
        public IntPtr HostHwnd;
        public RectI Target;
    }

    internal class AttachInfo
    {
        public string HostKind;
        public string ParentMode;
        public IntPtr HostHwnd;
        public IntPtr WindowHwnd;
        public IntPtr DefView;
        public IntPtr WorkerW;
        public IntPtr Parent;
        public IntPtr ParentHwnd;
        public string ParentClass;
        public IntPtr Root;
        public string RootClass;
        public RectI Rect;
        public int ScreenWidth;
        public int ScreenHeight;
        public uint PrevStyle;
        public uint PrevExStyle;
        public uint Style;
        public uint ExStyle;
        public bool ParentOk;

        public string ToJson(bool verifyOk, List<string> reasons)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"hostKind\":\"").Append(JsonUtil.Escape(HostKind)).Append("\"");
            sb.Append(",\"parentMode\":\"").Append(JsonUtil.Escape(ParentMode)).Append("\"");
            sb.Append(",\"hostHwnd\":\"").Append(JsonUtil.Hex(HostHwnd)).Append("\"");
            sb.Append(",\"windowHwnd\":\"").Append(JsonUtil.Hex(WindowHwnd)).Append("\"");
            sb.Append(",\"defView\":\"").Append(JsonUtil.Hex(DefView)).Append("\"");
            sb.Append(",\"workerw\":\"").Append(JsonUtil.Hex(WorkerW)).Append("\"");
            sb.Append(",\"parent\":\"").Append(JsonUtil.Hex(Parent)).Append("\"");
            sb.Append(",\"parentClass\":\"").Append(JsonUtil.Escape(ParentClass)).Append("\"");
            sb.Append(",\"root\":\"").Append(JsonUtil.Hex(Root)).Append("\"");
            sb.Append(",\"rootClass\":\"").Append(JsonUtil.Escape(RootClass)).Append("\"");
            sb.Append(",\"prevStyle\":\"").Append(JsonUtil.Hex32(PrevStyle)).Append("\"");
            sb.Append(",\"prevExStyle\":\"").Append(JsonUtil.Hex32(PrevExStyle)).Append("\"");
            sb.Append(",\"style\":\"").Append(JsonUtil.Hex32(Style)).Append("\"");
            sb.Append(",\"exStyle\":\"").Append(JsonUtil.Hex32(ExStyle)).Append("\"");
            sb.Append(",\"rect\":").Append(Rect != null ? Rect.ToJson() : "null");
            sb.Append(",\"screen\":{\"width\":").Append(ScreenWidth).Append(",\"height\":").Append(ScreenHeight).Append("}");
            sb.Append(",\"parentOk\":").Append(ParentOk ? "true" : "false");
            sb.Append(",\"verifyOk\":").Append(verifyOk ? "true" : "false");
            sb.Append(",\"reasons\":[");
            if (reasons != null)
            {
                for (int i = 0; i < reasons.Count; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append("\"").Append(JsonUtil.Escape(reasons[i])).Append("\"");
                }
            }
            sb.Append("]}");
            return sb.ToString();
        }
    }

    internal class VerifyInfo
    {
        public IntPtr Hwnd;
        public string ClassName;
        public bool Raised;
        public string Mode;
        public IntPtr Progman;
        public IntPtr DefView;
        public IntPtr WorkerW;
        public IntPtr Parent;
        public string ParentClass;
        public uint Style;
        public uint ExStyle;
        public bool Visible;
        public RectI Rect;
        public int ScreenWidth;
        public int ScreenHeight;
        public int ZIndex;
        public int ZDefView;
        public int ZWorkerw;
        public int ZCount;
        public bool Attached;

        public string ToJson(List<string> reasons)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("{\"hwnd\":\"").Append(JsonUtil.Hex(Hwnd)).Append("\"");
            sb.Append(",\"className\":\"").Append(JsonUtil.Escape(ClassName)).Append("\"");
            sb.Append(",\"raised\":").Append(Raised ? "true" : "false");
            sb.Append(",\"mode\":\"").Append(JsonUtil.Escape(Mode)).Append("\"");
            sb.Append(",\"progman\":\"").Append(JsonUtil.Hex(Progman)).Append("\"");
            sb.Append(",\"defView\":\"").Append(JsonUtil.Hex(DefView)).Append("\"");
            sb.Append(",\"workerw\":\"").Append(JsonUtil.Hex(WorkerW)).Append("\"");
            sb.Append(",\"parent\":\"").Append(JsonUtil.Hex(Parent)).Append("\"");
            sb.Append(",\"parentClass\":\"").Append(JsonUtil.Escape(ParentClass)).Append("\"");
            sb.Append(",\"style\":\"").Append(JsonUtil.Hex32(Style)).Append("\"");
            sb.Append(",\"exStyle\":\"").Append(JsonUtil.Hex32(ExStyle)).Append("\"");
            sb.Append(",\"visible\":").Append(Visible ? "true" : "false");
            sb.Append(",\"rect\":").Append(Rect != null ? Rect.ToJson() : "null");
            sb.Append(",\"screen\":{\"width\":").Append(ScreenWidth).Append(",\"height\":").Append(ScreenHeight).Append("}");
            sb.Append(",\"z\":{\"index\":").Append(ZIndex).Append(",\"defView\":").Append(ZDefView)
              .Append(",\"workerw\":").Append(ZWorkerw).Append(",\"count\":").Append(ZCount).Append("}");
            sb.Append(",\"attached\":").Append(Attached ? "true" : "false");
            sb.Append(",\"ok\":").Append(reasons != null && reasons.Count == 0 ? "true" : "false");
            sb.Append(",\"reasons\":[");
            if (reasons != null)
            {
                for (int i = 0; i < reasons.Count; i++)
                {
                    if (i > 0) sb.Append(",");
                    sb.Append("\"").Append(JsonUtil.Escape(reasons[i])).Append("\"");
                }
            }
            sb.Append("]}");
            return sb.ToString();
        }
    }

    internal class VerifyResult
    {
        public bool Ok;
        public List<string> Reasons = new List<string>();
        public VerifyInfo Info;
    }

    internal class DesktopHit
    {
        public string Hwnd;
        public string Root;
        public string RootClass;
        public bool IsDesktop;
        public string Error;
    }

    internal static class JsonUtil
    {
        public static string Escape(string s)
        {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        public static string Hex(IntPtr h)
        {
            long v = h.ToInt64();
            if (v == 0) return "0x0";
            return "0x" + v.ToString("x");
        }

        public static string Hex32(uint v)
        {
            return "0x" + v.ToString("x");
        }
    }

    internal static class WallpaperHost
    {
        // 最近一次 attach 的结果信息（verify 用它判断 parentMode）
        private static AttachInfo attachInfo;

        public static bool IsAttached
        {
            get { return attachInfo != null; }
        }

        public static AttachInfo GetAttachInfo
        {
            get { return attachInfo; }
        }

        public static uint GetStyle(IntPtr hwnd)
        {
            IntPtr v = N.GetWindowLongPtrW(hwnd, N.GWL_STYLE);
            return unchecked((uint)(long)v);
        }

        public static uint GetExStyle(IntPtr hwnd)
        {
            IntPtr v = N.GetWindowLongPtrW(hwnd, N.GWL_EXSTYLE);
            return unchecked((uint)(long)v);
        }

        private static void SetStyle(IntPtr hwnd, uint value)
        {
            N.SetWindowLongPtrW(hwnd, N.GWL_STYLE, new IntPtr((long)value));
        }

        private static void SetExStyle(IntPtr hwnd, uint value)
        {
            N.SetWindowLongPtrW(hwnd, N.GWL_EXSTYLE, new IntPtr((long)value));
        }

        public static string GetClassName(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return "";
            StringBuilder sb = new StringBuilder(256);
            int n = N.GetClassNameW(hwnd, sb, sb.Capacity);
            if (n <= 0) return "";
            return sb.ToString(0, n);
        }

        public static RectI GetWindowRect(IntPtr hwnd)
        {
            RECT r;
            if (!N.GetWindowRect(hwnd, out r)) return null;
            return new RectI(r.Left, r.Top, r.Right, r.Bottom);
        }

        public static int ScreenWidth { get { return N.GetSystemMetrics(N.SM_CXSCREEN); } }
        public static int ScreenHeight { get { return N.GetSystemMetrics(N.SM_CYSCREEN); } }

        private static RectI ScreenRect()
        {
            int w = ScreenWidth;
            int h = ScreenHeight;
            return new RectI(0, 0, w, h);
        }

        /** 两个矩形交叠面积是否 ≥ target 面积的 80%。 */
        private static bool CoversAtLeast(RectI r, RectI target, double ratio)
        {
            if (r == null || target == null) return false;
            int x1 = Math.Max(r.Left, target.Left);
            int y1 = Math.Max(r.Top, target.Top);
            int x2 = Math.Min(r.Right, target.Right);
            int y2 = Math.Min(r.Bottom, target.Bottom);
            double inter = (double)Math.Max(0, x2 - x1) * Math.Max(0, y2 - y1);
            double area = Math.Max(1.0, (double)target.Width * target.Height);
            return inter / area >= ratio;
        }

        /** 在 Progman 的直接子窗口中找全尺寸 WorkerW（≥80% 主屏交叠）。 */
        private static IntPtr FindProgmanWorkerW(IntPtr progman, RectI target)
        {
            IntPtr after = IntPtr.Zero;
            IntPtr fallback = IntPtr.Zero;
            for (int i = 0; i < 64; i++)
            {
                IntPtr w = N.FindWindowExW(progman, after, "WorkerW", null);
                if (w == IntPtr.Zero) break;
                if (N.IsWindowVisible(w))
                {
                    if (CoversAtLeast(GetWindowRect(w), target, 0.8)) return w;
                    if (fallback == IntPtr.Zero) fallback = w;
                }
                after = w;
            }
            return fallback;
        }

        /** 在 Progman 直接子窗口中找 SHELLDLL_DefView（图标层）。 */
        private static IntPtr FindDefView(IntPtr progman)
        {
            return N.FindWindowExW(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        }

        private delegate IntPtr IntPtrFactory();

        /** 轮询等待：ms 间隔检查 fn()，最多 attempts 次。 */
        private static IntPtr WaitFor(int attempts, int ms, IntPtrFactory fn)
        {
            for (int i = 0; i < attempts; i++)
            {
                IntPtr v = fn();
                if (v != IntPtr.Zero) return v;
                if (i < attempts - 1) Thread.Sleep(ms);
            }
            return IntPtr.Zero;
        }

        /** 经典结构：找含 SHELLDLL_DefView 的顶层窗口，其 Z 序后方的顶层 WorkerW。 */
        private static IntPtr FindClassicWorkerW(RectI target)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindowsProc cb = delegate(IntPtr h, IntPtr l)
            {
                try
                {
                    if (h == IntPtr.Zero) return true;
                    IntPtr def = N.FindWindowExW(h, IntPtr.Zero, "SHELLDLL_DefView", null);
                    if (def != IntPtr.Zero)
                    {
                        IntPtr below = N.FindWindowExW(IntPtr.Zero, h, "WorkerW", null);
                        if (below != IntPtr.Zero && N.IsWindowVisible(below) && CoversAtLeast(GetWindowRect(below), target, 0.8))
                        {
                            found = below;
                            return false;
                        }
                    }
                }
                catch (Exception)
                {
                    // 回调内不抛异常
                }
                return true;
            };
            N.EnumWindows(cb, IntPtr.Zero);
            return found;
        }

        /** 兜底：可见且铺满主屏的顶层 WorkerW。 */
        private static IntPtr FindTopWorkerW(RectI target)
        {
            IntPtr found = IntPtr.Zero;
            EnumWindowsProc cb = delegate(IntPtr h, IntPtr l)
            {
                try
                {
                    if (h == IntPtr.Zero || !N.IsWindowVisible(h)) return true;
                    if (GetClassName(h) == "WorkerW" && CoversAtLeast(GetWindowRect(h), target, 0.8))
                    {
                        found = h;
                        return false;
                    }
                }
                catch (Exception)
                {
                    // 忽略
                }
                return true;
            };
            N.EnumWindows(cb, IntPtr.Zero);
            return found;
        }

        private static IntPtr CurrentProgman()
        {
            // GetShellWindow() 优先（就是 Progman），FindWindowW 作后备
            IntPtr progman = N.GetShellWindow();
            if (progman == IntPtr.Zero || !N.IsWindow(progman)) progman = N.FindWindowW("Progman", null);
            return progman;
        }

        /** 查找桌面壁纸宿主（移植 findDesktopHost）。 */
        public static HostInfo FindDesktopHost()
        {
            RectI target = ScreenRect();
            IntPtr progman = CurrentProgman();
            if (progman == IntPtr.Zero || !N.IsWindow(progman)) return null;

            bool raised = (GetExStyle(progman) & N.WS_EX_NOREDIRECTIONBITMAP) != 0;
            IntPtr defView = FindDefView(progman);

            if (raised)
            {
                // raised：壁纸层是 Progman 的子 WorkerW。已存在时绝不发 0x052C（Explorer 会重建并销毁已挂窗口）。
                IntPtr shellWorkerW = FindProgmanWorkerW(progman, target);
                if (shellWorkerW == IntPtr.Zero)
                {
                    try
                    {
                        UIntPtr outResult;
                        N.SendMessageTimeoutW(progman, N.MSG_SPAWN_WORKERW, new UIntPtr(0xd), new UIntPtr(0x1),
                            N.SMTO_ABORTIFHUNG, 1000, out outResult);
                    }
                    catch (Exception)
                    {
                        // 忽略，下面仍会尝试挂到 Progman
                    }
                    shellWorkerW = WaitFor(10, 100, delegate { return FindProgmanWorkerW(progman, target); });
                }
                if (defView != IntPtr.Zero || shellWorkerW != IntPtr.Zero)
                {
                    HostInfo hi = new HostInfo();
                    hi.Raised = true;
                    hi.Kind = "raised-progman";
                    hi.Progman = progman;
                    hi.DefView = defView;
                    hi.WorkerW = shellWorkerW;
                    hi.HostHwnd = progman;
                    hi.Target = target;
                    return hi;
                }
            }
            else
            {
                // 经典：先找现成的顶层 WorkerW；找不到才发一次 0x052C 并轮询
                IntPtr classic = FindClassicWorkerW(target);
                if (classic == IntPtr.Zero)
                {
                    try
                    {
                        UIntPtr outResult;
                        N.SendMessageTimeoutW(progman, N.MSG_SPAWN_WORKERW, new UIntPtr(0xd), new UIntPtr(0x1),
                            N.SMTO_ABORTIFHUNG, 1000, out outResult);
                    }
                    catch (Exception)
                    {
                        // 忽略
                    }
                    classic = WaitFor(10, 100, delegate { return FindClassicWorkerW(target); });
                }
                if (classic != IntPtr.Zero)
                {
                    HostInfo hi = new HostInfo();
                    hi.Raised = false;
                    hi.Kind = "classic-workerw";
                    hi.Progman = progman;
                    hi.DefView = defView;
                    hi.WorkerW = classic;
                    hi.HostHwnd = classic;
                    hi.Target = target;
                    return hi;
                }
                IntPtr top = FindTopWorkerW(target);
                if (top != IntPtr.Zero)
                {
                    HostInfo hi = new HostInfo();
                    hi.Raised = false;
                    hi.Kind = "top-workerw";
                    hi.Progman = progman;
                    hi.DefView = defView;
                    hi.WorkerW = top;
                    hi.HostHwnd = top;
                    hi.Target = target;
                    return hi;
                }
                RectI pr = GetWindowRect(progman);
                if (pr != null && CoversAtLeast(pr, target, 0.8))
                {
                    HostInfo hi = new HostInfo();
                    hi.Raised = false;
                    hi.Kind = "progman";
                    hi.Progman = progman;
                    hi.DefView = defView;
                    hi.WorkerW = IntPtr.Zero;
                    hi.HostHwnd = progman;
                    hi.Target = target;
                    return hi;
                }
            }
            return null;
        }

        /** raised 结构挂载：WS_CHILD + WS_EX_TOOLWINDOW + WS_EX_NOACTIVATE（不设 LAYERED），挂到 Progman。 */
        private static AttachInfo AttachRaised(IntPtr hwnd, HostInfo host, string parentOpt)
        {
            string parentMode = (parentOpt == "workerw" && host.WorkerW != IntPtr.Zero) ? "workerw" : "progman";
            IntPtr parentHwnd = parentMode == "workerw" ? host.WorkerW : host.Progman;
            uint prevStyle = GetStyle(hwnd);
            uint prevEx = GetExStyle(hwnd);

            uint style = (prevStyle & ~(N.WS_POPUP | N.WS_CAPTION | N.WS_THICKFRAME | N.WS_SYSMENU
                | N.WS_MINIMIZEBOX | N.WS_MAXIMIZEBOX)) | N.WS_CHILD;
            uint exStyle = (prevEx & ~(N.WS_EX_DLGMODALFRAME | N.WS_EX_COMPOSITED | N.WS_EX_WINDOWEDGE
                | N.WS_EX_CLIENTEDGE | N.WS_EX_STATICEDGE | N.WS_EX_APPWINDOW | N.WS_EX_LAYERED
                | N.WS_EX_TRANSPARENT)) | N.WS_EX_TOOLWINDOW | N.WS_EX_NOACTIVATE;

            SetStyle(hwnd, style);
            SetExStyle(hwnd, exStyle);

            // 目标矩形（物理像素）：主屏矩形
            RectI scr = host.Target;
            RectI t = new RectI(scr.Left, scr.Top, scr.Right, scr.Bottom);

            // ScreenToClient(parent, 左上角)：子窗口坐标按父客户区解释
            POINT pt = new POINT(t.Left, t.Top);
            N.ScreenToClient(parentHwnd, ref pt);
            int x = pt.X;
            int y = pt.Y;

            N.SetParent(hwnd, parentHwnd);

            if (parentMode == "progman")
            {
                // 插到 SHELLDLL_DefView 正下方（Z 序：DefView → 本窗口 → WorkerW）
                IntPtr insertAfter = host.DefView != IntPtr.Zero ? host.DefView : N.HWND_TOP;
                N.SetWindowPos(hwnd, insertAfter, x, y, t.Width, t.Height,
                    N.SWP_NOACTIVATE | N.SWP_FRAMECHANGED | N.SWP_SHOWWINDOW);
                // 壁纸 WorkerW 压到最底
                if (host.WorkerW != IntPtr.Zero)
                {
                    N.SetWindowPos(host.WorkerW, N.HWND_BOTTOM, 0, 0, 0, 0,
                        N.SWP_NOMOVE | N.SWP_NOSIZE | N.SWP_NOACTIVATE);
                }
            }
            else
            {
                N.SetWindowPos(hwnd, N.HWND_TOP, x, y, t.Width, t.Height,
                    N.SWP_NOACTIVATE | N.SWP_FRAMECHANGED | N.SWP_SHOWWINDOW);
            }
            N.ShowWindow(hwnd, N.SW_SHOWNOACTIVATE);

            AttachInfo info = new AttachInfo();
            FillAttachInfo(info, hwnd, parentHwnd);
            info.HostKind = host.Kind + "/" + parentMode;
            info.ParentMode = parentMode;
            info.HostHwnd = host.Progman;
            info.DefView = host.DefView;
            info.WorkerW = host.WorkerW;
            info.PrevStyle = prevStyle;
            info.PrevExStyle = prevEx;
            info.ParentOk = info.Parent == parentHwnd;
            return info;
        }

        /** 经典结构挂载：挂为 WorkerW（或 Progman）的 WS_CHILD 子窗口并置底。 */
        private static AttachInfo AttachClassic(IntPtr hwnd, HostInfo host)
        {
            uint prevStyle = GetStyle(hwnd);
            uint prevEx = GetExStyle(hwnd);
            uint style = (prevStyle & ~(N.WS_POPUP | N.WS_CAPTION | N.WS_THICKFRAME | N.WS_MINIMIZEBOX
                | N.WS_MAXIMIZEBOX | N.WS_SYSMENU | N.WS_BORDER | N.WS_DLGFRAME))
                | N.WS_CHILD | N.WS_VISIBLE | N.WS_CLIPSIBLINGS | N.WS_CLIPCHILDREN;
            uint exStyle = (prevEx & ~(N.WS_EX_APPWINDOW | N.WS_EX_WINDOWEDGE | N.WS_EX_CLIENTEDGE
                | N.WS_EX_STATICEDGE | N.WS_EX_DLGMODALFRAME))
                | N.WS_EX_TOOLWINDOW | N.WS_EX_NOACTIVATE;

            SetStyle(hwnd, style);
            SetExStyle(hwnd, exStyle);
            N.SetParent(hwnd, host.HostHwnd);
            int sw = ScreenWidth;
            int sh = ScreenHeight;
            N.SetWindowPos(hwnd, N.HWND_BOTTOM, 0, 0, sw, sh,
                N.SWP_NOACTIVATE | N.SWP_FRAMECHANGED | N.SWP_SHOWWINDOW | N.SWP_NOOWNERZORDER);

            AttachInfo info = new AttachInfo();
            FillAttachInfo(info, hwnd, host.HostHwnd);
            info.HostKind = host.Kind;
            info.ParentMode = "progman";
            info.HostHwnd = host.HostHwnd;
            info.DefView = host.DefView;
            info.WorkerW = host.WorkerW;
            info.PrevStyle = prevStyle;
            info.PrevExStyle = prevEx;
            info.ParentOk = info.Parent == host.HostHwnd;
            return info;
        }

        private static void FillAttachInfo(AttachInfo info, IntPtr hwnd, IntPtr expectedParent)
        {
            IntPtr parent = N.GetAncestor(hwnd, N.GA_PARENT);
            IntPtr root = N.GetAncestor(hwnd, N.GA_ROOT);
            info.WindowHwnd = hwnd;
            info.Parent = parent;
            info.ParentHwnd = expectedParent;
            info.ParentClass = GetClassName(parent);
            info.Root = root;
            info.RootClass = GetClassName(root);
            info.Rect = GetWindowRect(hwnd);
            info.ScreenWidth = ScreenWidth;
            info.ScreenHeight = ScreenHeight;
            info.Style = GetStyle(hwnd);
            info.ExStyle = GetExStyle(hwnd);
        }

        /**
         * 把窗口挂到桌面壁纸层。调用前窗口句柄已创建（不要求已显示，attach 内部会 SWP_SHOWWINDOW）。
         * parentOpt: "progman"（默认）| "workerw"（仅 raised 且存在子 WorkerW 时生效）。
         */
        public static AttachInfo Attach(IntPtr hwnd, string parentOpt)
        {
            if (hwnd == IntPtr.Zero) throw new InvalidOperationException("窗口句柄为空");
            HostInfo host = FindDesktopHost();
            if (host == null) throw new InvalidOperationException("未找到桌面壁纸宿主窗口（Progman / WorkerW）");
            attachInfo = host.Raised ? AttachRaised(hwnd, host, parentOpt) : AttachClassic(hwnd, host);
            return attachInfo;
        }

        /** 自检：挂载状态是否仍然有效（移植 verify，移除 layered/alpha 检查）。 */
        public static VerifyResult Verify(IntPtr hwnd, string parentModeOverride)
        {
            VerifyResult result = new VerifyResult();
            List<string> reasons = result.Reasons;
            VerifyInfo info = null;
            try
            {
                if (hwnd == IntPtr.Zero || !N.IsWindow(hwnd))
                {
                    reasons.Add("window-not-found");
                    return result;
                }

                IntPtr progman = CurrentProgman();
                if (progman == IntPtr.Zero || !N.IsWindow(progman))
                {
                    reasons.Add("progman-not-found");
                    return result;
                }

                string mode = "progman";
                if (!string.IsNullOrEmpty(parentModeOverride)) mode = parentModeOverride;
                else if (attachInfo != null) mode = attachInfo.ParentMode;

                uint style = GetStyle(hwnd);
                uint exStyle = GetExStyle(hwnd);
                IntPtr parent = N.GetAncestor(hwnd, N.GA_PARENT);
                bool visible = N.IsWindowVisible(hwnd);
                bool raised = (GetExStyle(progman) & N.WS_EX_NOREDIRECTIONBITMAP) != 0;

                // Z 序：从 Progman 子窗口链中取本窗口、DefView、WorkerW 的相对位置
                IntPtr defView = FindDefView(progman);
                IntPtr workerw = FindProgmanWorkerW(progman, ScreenRect());
                List<IntPtr> order = new List<IntPtr>();
                IntPtr cur = N.GetWindow(progman, N.GW_CHILD);
                for (int i = 0; cur != IntPtr.Zero && i < 256; i++)
                {
                    order.Add(cur);
                    cur = N.GetWindow(cur, N.GW_HWNDNEXT);
                }

                int idxHwnd = IndexOf(order, hwnd);
                int idxDef = IndexOf(order, defView);
                int idxWorker = IndexOf(order, workerw);

                if ((style & N.WS_CHILD) != 0)
                {
                    if ((exStyle & N.WS_EX_TOOLWINDOW) == 0) reasons.Add("missing-toolwindow");
                    if ((exStyle & N.WS_EX_NOACTIVATE) == 0) reasons.Add("missing-noactivate");
                    if (raised)
                    {
                        if (mode == "workerw")
                        {
                            if (GetClassName(parent) != "WorkerW" || N.GetAncestor(parent, N.GA_PARENT) != progman)
                            {
                                reasons.Add("parent-not-workerw");
                            }
                        }
                        else if (parent != progman)
                        {
                            reasons.Add("parent-not-progman");
                        }
                        if (!visible) reasons.Add("not-visible");
                        if (mode != "workerw")
                        {
                            if (defView != IntPtr.Zero && idxDef > idxHwnd) reasons.Add("under-defview");
                            if (workerw != IntPtr.Zero && idxWorker != -1 && idxWorker < idxHwnd) reasons.Add("workerw-above");
                        }
                    }
                    else
                    {
                        if (parent != progman && GetClassName(parent) != "WorkerW") reasons.Add("parent-invalid");
                    }
                }
                else
                {
                    reasons.Add("not-child");
                }

                info = new VerifyInfo();
                info.Hwnd = hwnd;
                info.ClassName = GetClassName(hwnd);
                info.Raised = raised;
                info.Mode = mode;
                info.Progman = progman;
                info.DefView = defView;
                info.WorkerW = workerw;
                info.Parent = parent;
                info.ParentClass = GetClassName(parent);
                info.Style = style;
                info.ExStyle = exStyle;
                info.Visible = visible;
                info.Rect = GetWindowRect(hwnd);
                info.ScreenWidth = ScreenWidth;
                info.ScreenHeight = ScreenHeight;
                info.ZIndex = idxHwnd;
                info.ZDefView = idxDef;
                info.ZWorkerw = idxWorker;
                info.ZCount = order.Count;
                info.Attached = attachInfo != null;
                result.Info = info;
                result.Ok = reasons.Count == 0;
                return result;
            }
            catch (Exception ex)
            {
                reasons.Add("exception: " + ex.Message);
                result.Info = info;
                result.Ok = false;
                return result;
            }
        }

        private static int IndexOf(List<IntPtr> list, IntPtr value)
        {
            if (value == IntPtr.Zero) return -1;
            for (int i = 0; i < list.Count; i++)
            {
                if (list[i] == value) return i;
            }
            return -1;
        }

        /**
         * 触发桌面宿主重绘（Progman / SHELLDLL_DefView / 壁纸 WorkerW），
         * 用于壁纸窗口销毁或重建后立即擦掉最后一帧、恢复系统桌面显示。
         */
        public static bool RefreshDesktop()
        {
            try
            {
                IntPtr progman = CurrentProgman();
                if (progman == IntPtr.Zero || !N.IsWindow(progman)) return false;
                List<IntPtr> targets = new List<IntPtr>();
                targets.Add(progman);
                IntPtr defView = FindDefView(progman);
                if (defView != IntPtr.Zero) targets.Add(defView);
                IntPtr workerw = FindProgmanWorkerW(progman, ScreenRect());
                if (workerw != IntPtr.Zero) targets.Add(workerw);
                for (int i = 0; i < targets.Count; i++)
                {
                    try
                    {
                        N.InvalidateRect(targets[i], IntPtr.Zero, true);
                        N.UpdateWindow(targets[i]);
                    }
                    catch (Exception)
                    {
                        // 单个宿主失败不影响其余
                    }
                }
                return true;
            }
            catch (Exception)
            {
                return false;
            }
        }

        /** 判断物理屏幕坐标 (x, y) 处最上层窗口的根窗口是否为桌面（Progman / WorkerW）。 */
        public static DesktopHit DesktopHitAt(int xPhysical, int yPhysical)
        {
            DesktopHit hit = new DesktopHit();
            try
            {
                IntPtr hwnd = N.WindowFromPoint(new POINT(xPhysical, yPhysical));
                if (hwnd == IntPtr.Zero)
                {
                    hit.Hwnd = "0x0";
                    hit.Root = "0x0";
                    hit.RootClass = "";
                    hit.IsDesktop = false;
                    return hit;
                }
                IntPtr root = N.GetAncestor(hwnd, N.GA_ROOT);
                string rootClass = GetClassName(root);
                hit.Hwnd = JsonUtil.Hex(hwnd);
                hit.Root = JsonUtil.Hex(root);
                hit.RootClass = rootClass;
                hit.IsDesktop = rootClass == "Progman" || rootClass == "WorkerW";
                return hit;
            }
            catch (Exception ex)
            {
                hit.Hwnd = "0x0";
                hit.Root = "0x0";
                hit.RootClass = "";
                hit.IsDesktop = false;
                hit.Error = ex.Message;
                return hit;
            }
        }

        /** 物理左键当前是否按下（GetAsyncKeyState 返回 SHORT，最高位为 1 表示按下）。 */
        public static bool IsLeftButtonDown()
        {
            try
            {
                short v = N.GetAsyncKeyState(N.VK_LBUTTON);
                return (v & 0x8000) != 0;
            }
            catch (Exception)
            {
                return false;
            }
        }
    }
}
