// 秘境星仪 — 壁纸层鼠标输入转发（逐行移植自 electron/input.js，改用 CDP Input.dispatchMouseEvent）
//
// 壁纸窗口挂在桌面图标层（SHELLDLL_DefView）之下，收不到真实鼠标事件。
// 宿主在 UI 线程以约 60Hz 轮询：
//   - GetCursorPos()（物理像素，窗口铺满主屏原点 → 除以缩放比得到页面 CSS 坐标）
//   - GetAsyncKeyState(VK_LBUTTON) 做左键边沿检测
//   - WindowFromPoint + GetAncestor(GA_ROOT) 判断光标下方确实是桌面层
// 然后把拖拽旋转 / 控制台点击拖动通过 CoreWebView2.CallDevToolsProtocolMethodAsync
// ("Input.dispatchMouseEvent") 转发给页面：
//   - 桌面空白处按住左键移动超过 3px：先补发 mousePressed（在越过阈值的位置），再发 mouseMoved，松开 mouseReleased
//   - 单次点按（无位移）不转发，避免误触
//   - 光标位于页面可见命中区（控制台面板 / 圆形按钮 / 首次引导卡片，矩形由 preload 按可见性裁剪上报）内：
//     转发 mousePressed/mouseMoved/mouseReleased
//   - 命中区之外按桌面空白处理（单击忽略，位移超过阈值才判定拖拽旋转）
//   - 滚轮由全局钩子（WheelHook）入队，tick 中消费 handleWheel（仅当光标位于桌面层时转发）
//
// 系统指针说明：壁纸层窗口不拥有/不拦截系统鼠标指针，宿主不隐藏也不替换 Windows 系统鼠标指针
// （无 ShowCursor / SetSystemCursor / SetCursor 等系统级指针操作）。cursor 消息中的 interactive
// 仅表示光标位于页面交互命中区（panel.HitRects：控制台面板 / 圆形按钮 / 首次引导卡片），供页面在前端
// 叠加主题星光标视觉；系统指针在窗口失焦 / 光标移出 / 退出时天然不受影响。
//
// 只在壁纸窗口 attached 期间运行；窗口销毁 / 退出 / reload 时由宿主调用 stop()/resetPanelState()。
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using N = MijingXingyi.NativeMethods;

namespace MijingXingyi
{
    internal struct RectD
    {
        public double X;
        public double Y;
        public double W;
        public double H;

        public RectD(double x, double y, double w, double h)
        {
            X = x;
            Y = y;
            W = w;
            H = h;
        }

        public string ToJson()
        {
            return "{\"x\":" + InputForwarder.F(X) + ",\"y\":" + InputForwarder.F(Y)
                + ",\"w\":" + InputForwarder.F(W) + ",\"h\":" + InputForwarder.F(H) + "}";
        }
    }

    internal class InputForwarder
    {
        public const int POLL_INTERVAL_MS = 16; // ~60Hz（活跃桌面态）
        public const int IDLE_POLL_INTERVAL_MS = 100; // ~10Hz（非桌面遮挡且指针静止时的退避轮询）
        private const int IDLE_BACKOFF_TICKS = 30; // 连续 ~0.5s 非桌面且静止后退避
        private const int DRAG_THRESHOLD_PX = 3; // 超过该位移（CSS px）才判定为拖拽旋转
        private const int DRAG_THRESHOLD_SQ = DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX;
        private const int WHEEL_DELTA_PER_NOTCH = 120; // 一格滚轮的 DOM deltaY 幅度

        private class PanelState
        {
            public bool Visible;
            public bool Collapsed;
            public List<RectD> HitRects = new List<RectD>();
            public bool HasHotRect;
            public RectD HotRect;
            public double ViewportW;
            public double ViewportH;
        }

        private enum PressMode
        {
            Idle,
            None,
            Pending,
            Drag,
            Panel
        }

        private readonly Func<bool> canPoll;
        private readonly Func<CoreWebView2> getCore;
        private readonly Func<RectI> getBounds; // 主屏物理矩形
        private readonly Action<bool> onHover;
        private readonly Action<string> onCdpError;
        private readonly Action<string> verbose;

        private WheelHook wheelHook;

        private bool polling;
        private bool prevDown;
        private int lastCursorX = -1;
        private int lastCursorY = -1;
        private bool lastCursorInside;
        private double lastFxX = -999;
        private double lastFxY = -999;
        private bool lastFxInside;
        private bool lastFxInteractive;
        private bool hover;
        private bool? lastOverDesktop;
        private int idleTicks;
        private int recommendedIntervalMs = POLL_INTERVAL_MS;

        public int RecommendedIntervalMs
        {
            get { return recommendedIntervalMs; }
        }

        private PanelState panel = new PanelState();

        private PressMode pressMode = PressMode.Idle;
        private double pressStartX;
        private double pressStartY;
        private double pressLastX;
        private double pressLastY;

        // mouseMoved 背压：同一时刻最多一个 in-flight，期间仅保留最新坐标（拖拽 60Hz 不堆积任务）
        private Task<string> moveTask;
        private bool movePending;
        private double movePendingX;
        private double movePendingY;

        private int statTicks;
        private int statHoverEnters;
        private int statDragStarts;
        private int statDragMoves;
        private int statDragEnds;
        private int statClicksIgnored;
        private int statPanelDowns;
        private int statPanelMoves;
        private int statPanelUps;
        private int statNonDesktopPresses;
        private int statWheelForwards;
        private int statWheelBlocked;
        private int statWheelPanel;
        private int statSendErrors;

        public InputForwarder(Func<bool> canPoll, Func<CoreWebView2> getCore, Func<RectI> getBounds,
            Action<bool> onHover, Action<string> onCdpError, Action<string> verbose)
        {
            this.canPoll = canPoll;
            this.getCore = getCore;
            this.getBounds = getBounds;
            this.onHover = onHover;
            this.onCdpError = onCdpError;
            this.verbose = verbose;
        }

        public WheelHook WheelHook
        {
            get { return wheelHook; }
            set { wheelHook = value; }
        }

        public static string F(double v)
        {
            return v.ToString("0.###", CultureInfo.InvariantCulture);
        }

        private static bool IsFinite(double v)
        {
            return !double.IsNaN(v) && !double.IsInfinity(v);
        }

        private static bool PointInRect(double x, double y, RectD r)
        {
            return x >= r.X && x <= r.X + r.W && y >= r.Y && y <= r.Y + r.H;
        }

        private static bool PointInRects(double x, double y, List<RectD> rects)
        {
            if (rects == null) return false;
            for (int i = 0; i < rects.Count; i++)
            {
                if (PointInRect(x, y, rects[i])) return true;
            }
            return false;
        }

        private void ResetPress()
        {
            pressMode = PressMode.Idle;
            pressStartX = 0;
            pressStartY = 0;
            pressLastX = 0;
            pressLastY = 0;
            movePending = false;
        }

        /** 物理像素 → CSS 像素比例：scale = 窗口物理宽 / state.viewport.w（等价 DPR）。 */
        private double CssScale(RectI bounds)
        {
            double vw = panel.ViewportW;
            if (vw > 0 && bounds != null && bounds.Width > 0)
            {
                double s = bounds.Width / vw;
                if (s > 0 && IsFinite(s)) return s;
            }
            return 1.0;
        }

        private void SendCdp(CoreWebView2 core, string json, string kind)
        {
            try
            {
                Task<string> task = core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", json);
                if (task == null)
                {
                    Interlocked.Increment(ref statSendErrors);
                    return;
                }
                // fire-and-forget：ContinueWith 观察异常，避免 UnobservedTaskException
                task.ContinueWith(delegate(Task<string> t)
                {
                    if (t.IsFaulted)
                    {
                        int errs = Interlocked.Increment(ref statSendErrors);
                        Exception baseEx = t.Exception != null ? t.Exception.GetBaseException() : null;
                        string msg = baseEx != null ? baseEx.Message : "unknown";
                        if (errs <= 3 && onCdpError != null)
                        {
                            try { onCdpError("dispatchMouseEvent(" + kind + ") failed: " + msg + " json=" + json); }
                            catch (Exception) { }
                        }
                    }
                    else if (t.IsCanceled)
                    {
                        Interlocked.Increment(ref statSendErrors);
                    }
                });
            }
            catch (Exception ex)
            {
                int errs = Interlocked.Increment(ref statSendErrors);
                if (errs <= 3 && onCdpError != null)
                {
                    try { onCdpError("CallDevToolsProtocolMethod threw (" + kind + "): " + ex.Message + " json=" + json); }
                    catch (Exception) { }
                }
            }
        }

        private void SendMouseDown(CoreWebView2 core, double x, double y)
        {
            string json = "{\"type\":\"mousePressed\",\"x\":" + F(x) + ",\"y\":" + F(y)
                + ",\"button\":\"left\",\"buttons\":1,\"clickCount\":1}";
            SendCdp(core, json, "down");
        }

        private void SendMouseMove(CoreWebView2 core, double x, double y)
        {
            if (moveTask != null && !moveTask.IsCompleted)
            {
                // 上一个 mouseMoved 尚未完成：合并到最新坐标，待其完成后由 FlushPendingMove 补发
                movePending = true;
                movePendingX = x;
                movePendingY = y;
                return;
            }
            StartMove(core, x, y);
        }

        private void StartMove(CoreWebView2 core, double x, double y)
        {
            string json = "{\"type\":\"mouseMoved\",\"x\":" + F(x) + ",\"y\":" + F(y)
                + ",\"button\":\"left\",\"buttons\":1}";
            Task<string> task = null;
            try
            {
                task = core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", json);
            }
            catch (Exception ex)
            {
                moveTask = null;
                int errs = Interlocked.Increment(ref statSendErrors);
                if (errs <= 3 && onCdpError != null)
                {
                    try { onCdpError("CallDevToolsProtocolMethod threw (move): " + ex.Message + " json=" + json); }
                    catch (Exception) { }
                }
                return;
            }
            if (task == null)
            {
                Interlocked.Increment(ref statSendErrors);
                moveTask = null;
                return;
            }
            moveTask = task;
            task.ContinueWith(delegate(Task<string> t)
            {
                if (t.IsFaulted)
                {
                    int errs = Interlocked.Increment(ref statSendErrors);
                    Exception baseEx = t.Exception != null ? t.Exception.GetBaseException() : null;
                    string msg = baseEx != null ? baseEx.Message : "unknown";
                    if (errs <= 3 && onCdpError != null)
                    {
                        try { onCdpError("dispatchMouseEvent(move) failed: " + msg + " json=" + json); }
                        catch (Exception) { }
                    }
                }
                else if (t.IsCanceled)
                {
                    Interlocked.Increment(ref statSendErrors);
                }
            });
        }

        // 在 UI 线程 tick 中调用：上一个 mouseMoved 完成后补发挂起的最新坐标
        private void FlushPendingMove(CoreWebView2 core)
        {
            if (moveTask == null || !moveTask.IsCompleted) return;
            moveTask = null;
            if (!movePending) return;
            movePending = false;
            double x = movePendingX;
            double y = movePendingY;
            StartMove(core, x, y);
        }

        private void SendMouseUp(CoreWebView2 core, double x, double y)
        {
            string json = "{\"type\":\"mouseReleased\",\"x\":" + F(x) + ",\"y\":" + F(y)
                + ",\"button\":\"left\",\"buttons\":0,\"clickCount\":1}";
            SendCdp(core, json, "up");
        }

        private static void PostFxMessage(CoreWebView2 core, string json)
        {
            if (core == null) return;
            try
            {
                core.PostWebMessageAsJson(json);
            }
            catch (Exception)
            {
                // 特效消息为尽力而为，忽略偶发销毁竞态
            }
        }

        public void Start()
        {
            if (polling) return;
            polling = true;
            idleTicks = 0;
            recommendedIntervalMs = POLL_INTERVAL_MS;
            prevDown = WallpaperHost.IsLeftButtonDown();
            lastOverDesktop = null;
            lastFxInside = false;
            lastFxInteractive = false;
            lastFxX = -999;
            lastFxY = -999;
            ResetPress();
            DiscardWheel();
            Log.Info("[input] polling started (" + POLL_INTERVAL_MS + "ms)");
        }

        // 未轮询（未挂载 / 锁屏 / 销毁）期间的滚轮到 tick 时应直接丢弃，避免恢复后补发陈旧缩放
        private void DiscardWheel()
        {
            if (wheelHook == null) return;
            int dummy;
            while (wheelHook.TryDequeue(out dummy)) { }
        }

        public void Stop(string reason)
        {
            if (polling)
            {
                polling = false;
                Log.Info("[input] polling stopped" + (string.IsNullOrEmpty(reason) ? "" : " (" + reason + ")"));
            }
            ResetPress();
            hover = false;
            lastOverDesktop = null;
            lastFxInside = false;
            lastFxInteractive = false;
            lastFxX = -999;
            lastFxY = -999;
            DiscardWheel();
        }

        /** reload / 新建窗口时清空 preload 上报的控制台状态。 */
        public void ResetPanelState()
        {
            panel = new PanelState();
            hover = false;
            lastFxInside = false;
            lastFxInteractive = false;
            lastFxX = -999;
            lastFxY = -999;
            ResetPress();
        }

        public void UpdatePanelState(bool visible, bool collapsed, List<RectD> hitRects,
            bool hasHotRect, RectD hotRect, double viewportW, double viewportH)
        {
            PanelState p = new PanelState();
            p.Visible = visible;
            p.Collapsed = collapsed;
            // hitRects 已由 preload 按元素可见性裁剪（控制台隐藏时仍可含首次引导卡片矩形）
            if (hitRects != null)
            {
                for (int i = 0; i < hitRects.Count; i++)
                {
                    RectD r = hitRects[i];
                    if (IsFinite(r.X) && IsFinite(r.Y) && IsFinite(r.W) && IsFinite(r.H))
                    {
                        p.HitRects.Add(r);
                    }
                }
            }
            if (hasHotRect && IsFinite(hotRect.X) && IsFinite(hotRect.Y) && IsFinite(hotRect.W) && IsFinite(hotRect.H))
            {
                p.HasHotRect = true;
                p.HotRect = hotRect;
            }
            p.ViewportW = IsFinite(viewportW) ? viewportW : 0;
            p.ViewportH = IsFinite(viewportH) ? viewportH : 0;
            panel = p;
            if (Log.VerboseEnabled && verbose != null)
            {
                verbose("[input] panel state visible=" + (p.Visible ? "1" : "0")
                    + " collapsed=" + (p.Collapsed ? "1" : "0")
                    + " hitRects=" + p.HitRects.Count
                    + " hotRect=" + (p.HasHotRect ? p.HotRect.ToJson() : "null")
                    + " viewport=" + F(p.ViewportW) + "x" + F(p.ViewportH));
            }
        }

        public void Tick()
        {
            if (canPoll == null || !canPoll())
            {
                DiscardWheel();
                return;
            }
            CoreWebView2 core = getCore != null ? getCore() : null;
            if (core == null)
            {
                DiscardWheel();
                return;
            }

            // 先补发挂起的最新 mouseMoved，再消费全局滚轮钩子入队的滚轮事件
            FlushPendingMove(core);
            DrainWheel(core);

            statTicks++;
            POINT cp;
            if (!N.GetCursorPos(out cp)) return;
            RectI bounds = getBounds();
            int px = cp.X - bounds.Left;
            int py = cp.Y - bounds.Top;
            bool inside = px >= 0 && py >= 0 && px < bounds.Width && py < bounds.Height;
            bool cursorMoved = (px != lastCursorX || py != lastCursorY || inside != lastCursorInside);
            lastCursorX = px;
            lastCursorY = py;
            lastCursorInside = inside;

            double scale = CssScale(bounds);
            double cssX = px / scale;
            double cssY = py / scale;

            // ---- 悬停热区（控制台浮现）----
            bool hoverNow = inside && panel.HasHotRect && PointInRect(cssX, cssY, panel.HotRect);
            if (hoverNow != hover)
            {
                hover = hoverNow;
                if (hover) statHoverEnters++;
                if (onHover != null)
                {
                    try { onHover(hover); }
                    catch (Exception) { /* 窗口正在销毁，忽略 */ }
                }
            }

            // ---- 桌面层判定（每 tick 一次 WindowFromPoint；窗口内也用于按下判定）----
            DesktopHit hit = inside ? WallpaperHost.DesktopHitAt(cp.X, cp.Y) : null;
            bool overDesktop = hit != null && hit.IsDesktop;
            lastOverDesktop = overDesktop;

            // ---- 运行时鼠标光轨 / 微准星位置同步（仅坐标变化 >=2px 或进出/交互区变化时发送）----
            // 注意：宿主不隐藏/不替换 Windows 系统鼠标指针；interactive 仅表示光标位于页面交互命中区，
            // 供页面在前端叠加主题星光标（壁纸层窗口本身无系统光标所有权，移出/失焦/退出天然不受影响）。
            bool fxInside = inside && (hit != null && hit.IsDesktop);
            bool fxInteractive = fxInside && PointInRects(cssX, cssY, panel.HitRects);
            if (fxInside != lastFxInside || fxInteractive != lastFxInteractive
                || (fxInside && (Math.Abs(cssX - lastFxX) >= 2.0 || Math.Abs(cssY - lastFxY) >= 2.0)))
            {
                lastFxInside = fxInside;
                lastFxInteractive = fxInteractive;
                lastFxX = cssX;
                lastFxY = cssY;
                PostFxMessage(core, "{\"type\":\"cursor\",\"x\":" + F(cssX) + ",\"y\":" + F(cssY)
                    + ",\"inside\":" + (fxInside ? "true" : "false")
                    + ",\"interactive\":" + (fxInteractive ? "true" : "false") + "}");
            }

            // ---- 左键边沿检测与转发 ----
            bool down = WallpaperHost.IsLeftButtonDown();
            if (cursorMoved || overDesktop || down || pressMode != PressMode.Idle)
            {
                idleTicks = 0;
                recommendedIntervalMs = POLL_INTERVAL_MS;
            }
            else
            {
                if (idleTicks < IDLE_BACKOFF_TICKS) idleTicks++;
                if (idleTicks >= IDLE_BACKOFF_TICKS) recommendedIntervalMs = IDLE_POLL_INTERVAL_MS;
            }
            bool downEdge = down && !prevDown;
            bool upEdge = !down && prevDown;
            prevDown = down;

            if (downEdge)
            {
                ResetPress();
                if (!inside)
                {
                    pressMode = PressMode.None;
                }
                else
                {
                    DesktopHit pressHit = hit != null ? hit : WallpaperHost.DesktopHitAt(cp.X, cp.Y);
                    if (!pressHit.IsDesktop)
                    {
                        pressMode = PressMode.None;
                        statNonDesktopPresses++;
                    }
                    else
                    {
                        // 每次桌面点击均触发视觉波纹/星火/晶屑特效（不影响单击忽略防误触逻辑）
                        PostFxMessage(core, "{\"type\":\"clickEffect\",\"x\":" + F(cssX) + ",\"y\":" + F(cssY) + "}");
                        if (PointInRects(cssX, cssY, panel.HitRects))
                        {
                            pressMode = PressMode.Panel;
                            pressStartX = pressLastX = cssX;
                            pressStartY = pressLastY = cssY;
                            SendMouseDown(core, cssX, cssY);
                            statPanelDowns++;
                            if (verbose != null)
                            {
                                verbose("[input] panel down x=" + F(cssX) + " y=" + F(cssY));
                            }
                        }
                        else
                        {
                            pressMode = PressMode.Pending;
                            pressStartX = cssX;
                            pressStartY = cssY;
                        }
                    }
                }
            }
            else if (down)
            {
                if (pressMode == PressMode.Pending)
                {
                    double dx = cssX - pressStartX;
                    double dy = cssY - pressStartY;
                    if (dx * dx + dy * dy > DRAG_THRESHOLD_SQ)
                    {
                        pressMode = PressMode.Drag;
                        pressLastX = cssX;
                        pressLastY = cssY;
                        SendMouseDown(core, cssX, cssY);
                        SendMouseMove(core, cssX, cssY);
                        statDragStarts++;
                        if (verbose != null)
                        {
                            verbose("[input] drag start x=" + F(cssX) + " y=" + F(cssY));
                        }
                    }
                }
                else if (pressMode == PressMode.Drag)
                {
                    if (cssX != pressLastX || cssY != pressLastY)
                    {
                        pressLastX = cssX;
                        pressLastY = cssY;
                        SendMouseMove(core, cssX, cssY);
                        statDragMoves++;
                    }
                }
                else if (pressMode == PressMode.Panel)
                {
                    if (cssX != pressLastX || cssY != pressLastY)
                    {
                        pressLastX = cssX;
                        pressLastY = cssY;
                        SendMouseMove(core, cssX, cssY);
                        statPanelMoves++;
                    }
                }
            }
            else if (upEdge)
            {
                if (pressMode == PressMode.Drag)
                {
                    SendMouseUp(core, pressLastX, pressLastY);
                    statDragEnds++;
                    if (verbose != null)
                    {
                        verbose("[input] drag end x=" + F(pressLastX) + " y=" + F(pressLastY) + " moves=" + statDragMoves);
                    }
                }
                else if (pressMode == PressMode.Panel)
                {
                    SendMouseUp(core, pressLastX, pressLastY);
                    statPanelUps++;
                    if (verbose != null)
                    {
                        verbose("[input] panel up x=" + F(pressLastX) + " y=" + F(pressLastY) + " moves=" + statPanelMoves);
                    }
                }
                else if (pressMode == PressMode.Pending)
                {
                    // 单次点按（位移未超过阈值）：不转发给页面（忽略，避免误触）
                    statClicksIgnored++;
                }
                ResetPress();
            }
        }

        private void DrainWheel(CoreWebView2 core)
        {
            if (wheelHook == null) return;
            int raw;
            while (wheelHook.TryDequeue(out raw))
            {
                HandleWheelRaw(core, raw);
            }
        }

        /**
         * 全局滚轮事件入口（rawDelta：Windows MSLLHOOKSTRUCT.mouseData 高 16 位有符号值，
         * 向上滚/远离用户 = +120，向下滚 = -120）。
         * Windows 原始值正=向上，旧 uiohook rotation 向上为负 → rotation = -rawDelta / 120。
         * 仅当光标位于桌面层时才转发；面板上的滚轮按旧版 1:1 继续转发（由面板自身滚动 / 页面处理），
         * 并计入 wheelPanel 统计。
         */
        private void HandleWheelRaw(CoreWebView2 core, int rawDelta)
        {
            if (rawDelta == 0) return;
            if (canPoll == null || !canPoll()) return;

            double rotation = -(rawDelta / 120.0);
            if (rotation == 0 || !IsFinite(rotation)) return;

            POINT cp;
            if (!N.GetCursorPos(out cp)) return;
            RectI bounds = getBounds();
            int px = cp.X - bounds.Left;
            int py = cp.Y - bounds.Top;
            if (px < 0 || py < 0 || px >= bounds.Width || py >= bounds.Height)
            {
                statWheelBlocked++;
                return;
            }
            if (pressMode == PressMode.Drag)
            {
                // 拖拽旋转过程中不缩放，避免与 OrbitControls 状态冲突
                statWheelBlocked++;
                return;
            }
            DesktopHit hit = WallpaperHost.DesktopHitAt(cp.X, cp.Y);
            if (!hit.IsDesktop)
            {
                statWheelBlocked++;
                return;
            }

            double scale = CssScale(bounds);
            double cssX = px / scale;
            double cssY = py / scale;
            bool overPanel = panel.Visible && PointInRects(cssX, cssY, panel.HitRects);

            // rotation 为“刻度”单位（一格 = 1）：向上滚为负 → 拉近；向下滚为正 → 拉远。
            // 旧版经 Electron sendInputEvent 转发（其 deltaY 与页面 WheelEvent.deltaY 符号相反）：
            //   旧转发值 = -round(rotation * 120) → 页面收到 deltaY = +round(rotation * 120)。
            // CDP Input.dispatchMouseEvent(mouseWheel).deltaY 与 DOM WheelEvent.deltaY 同号
            // （负 = 向上 = three.js OrbitControls 拉近），因此直接发送 round(rotation * 120)
            // （即 -rawDelta）。
            int pageDeltaY = (int)Math.Round(rotation * WHEEL_DELTA_PER_NOTCH, MidpointRounding.AwayFromZero);
            string json = "{\"type\":\"mouseWheel\",\"x\":" + F(cssX) + ",\"y\":" + F(cssY)
                + ",\"deltaX\":0,\"deltaY\":" + pageDeltaY.ToString(CultureInfo.InvariantCulture) + "}";
            SendCdp(core, json, "wheel");
            statWheelForwards++;
            if (overPanel) statWheelPanel++;
            if (verbose != null)
            {
                verbose("[input] wheel {\"rotation\":" + F(rotation) + ",\"rawDelta\":" + rawDelta + ",\"pageDeltaY\":" + pageDeltaY
                    + ",\"x\":" + F(cssX) + ",\"y\":" + F(cssY) + ",\"rawPx\":" + px + ",\"rawPy\":" + py
                    + ",\"scale\":" + F(scale) + ",\"rootClass\":\"" + JsonUtil.Escape(hit.RootClass)
                    + "\",\"overPanel\":" + (overPanel ? "true" : "false") + "}");
            }
        }
    }
}
