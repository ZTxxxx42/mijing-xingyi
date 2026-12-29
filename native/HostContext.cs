// 秘境星仪 — 宿主控制器（对齐 electron/main.js 的 whenReady 流程）
//
// 职责：
//   - 启动顺序：同步开机自启路径 → 创建托盘 → 创建壁纸窗口（初始化 WebView2）→ 挂载 → 4 秒自检 → 全局滚轮钩子
//   - 壁纸窗口生命周期：初始化失败指数退避重试、挂载重试（800ms/1000ms）、verify 失败 / 进程崩溃 / 导航失败 → 600ms 节流重建
//   - 输入转发：16ms 轮询计时器驱动 InputForwarder；页面 state 消息更新面板命中区
//   - 显示设置变化（SystemEvents.DisplaySettingsChanged）→ 更新 env、重挂载；锁屏（SessionSwitch）→ 暂停输入与渲染
//   - 托盘（开机自启 / 重新加载 / 退出）、单实例激活气泡
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using N = MijingXingyi.NativeMethods;
using Timer = System.Windows.Forms.Timer;

namespace MijingXingyi
{
    internal class HostContext : ApplicationContext
    {
        private const string APP_TITLE = "秘境星仪";
        private const string RUN_KEY = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RUN_VALUE = "秘境星仪";
        private const string TRAY_TOOLTIP = "秘境星仪（壁纸层运行中，鼠标移到右下角可显示控制台）";
        private const string BALLOON_TEXT = "已在桌面壁纸层运行。将鼠标移到屏幕右下角可显示控制台。";
        private const string SINGLE_INSTANCE_ACTIVATE = "Local\\MijingXingyi_Activate";

        private const int VERIFY_INTERVAL_MS = 4000;
        private const int REBUILD_DELAY_MS = 600;
        private const int REBUILD_DELAY_MAX_MS = 10000;
        private const int REBUILD_FAIL_LOG_THROTTLE_MS = 10000;
        private const int WHEEL_RETRY_INTERVAL_TICKS = 3; // verify 周期 4s → 约 12s 重试一次钩子
        private const int ATTACH_DELAY_MS = 120;
        private const int ATTACH_RETRY_UNVERIFIED_MS = 800;
        private const int ATTACH_RETRY_ERROR_MS = 1000;
        private const int ATTACH_MAX_UNVERIFIED_RETRIES = 10;
        private const int ATTACH_MAX_ERROR_RETRIES = 20;
        private const int INIT_RETRY_FIRST_MS = 1000;
        private const int INIT_RETRY_MAX_MS = 5000;
        private const int TRAY_CLICK_DELAY_MS = 500;
        private const int FULLSCREEN_INTERVAL_MS = 800;
        private const int FULLSCREEN_TOLERANCE_PX = 2;

        private readonly string exePath;
        private readonly string appDir;
        private readonly string userDataDir;
        private readonly string preloadSource;
        private readonly Icon appIcon;
        private readonly MemoryStream iconStream;
        private readonly Control uiInvoker;
        private readonly InputForwarder input;
        private readonly WheelHook wheelHook = new WheelHook();
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();

        private EventWaitHandle activateEvent;
        private RegisteredWaitHandle activateWait;

        private NotifyIcon tray;
        private ContextMenuStrip trayMenu;
        private ToolStripMenuItem loginMenuItem;
        private ToolStripMenuItem cursorMenuItem;
        private ToolStripMenuItem pauseMaximizedItem;
        private ToolStripMenuItem pauseBatteryItem;
        private Timer trayClickTimer;
        private bool pauseOnMaximized;
        private bool pauseOnBattery;
        private string powerSettingPath;

        // 自动更新
        private UpdateManager updateManager;
        private bool updateStatusSent;
        private ToolStripSeparator updateSepTop;
        private ToolStripMenuItem updateActionItem;
        private ToolStripMenuItem checkUpdateItem;
        private ToolStripMenuItem autoCheckItem;
        private ToolStripMenuItem autoInstallItem;
        private ToolStripSeparator updateSepBottom;
        private string lastTrayUpdateText;
        private string lastTrayUpdateState;
        private string lastTrayUpdateVersion;
        private string lastAvailableBalloonVersion;
        private string lastReadyBalloonVersion;
        private bool installStarted;

        private WallpaperForm form;
        private bool attached;
        private string parentMode = "progman";
        private bool isQuitting;
        private bool exitShatterPending;
        private Timer exitFallbackTimer;
        private bool locked;
        private bool cleanedUp;
        private int attachRetries;
        private int initFailCount;
        private int rebuildFailCount;
        private int wheelRetryCountdown;
        private readonly Dictionary<string, int> logThrottle = new Dictionary<string, int>();
        private bool cdpProbed;
        private bool cdpFallbackEnabled;
        private EnvInfo env;

        private Timer verifyTimer;
        private Timer rebuildTimer;
        private Timer attachTimer;
        private Timer initRetryTimer;
        private Timer startupTimer;
        private Timer inputTimer;
        private Timer fullscreenTimer;

        // 全屏应用检测 / 页面状态补发标记
        private readonly int currentPid;
        private bool fullscreenActive;
        private bool fullscreenSent;
        private bool cursorSettingSent;
        private IntPtr fullscreenHwnd;
        private string fullscreenClass = "";

        public HostContext(EventWaitHandle sharedActivateEvent)
        {
            json.MaxJsonLength = int.MaxValue;
            try { currentPid = Process.GetCurrentProcess().Id; }
            catch (Exception) { currentPid = 0; }

            exePath = ResolveExePath();
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            appDir = Path.Combine(baseDir, "app");
            string localAppDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MijingXingyi");
            userDataDir = Path.Combine(localAppDir, "WebView2");
            powerSettingPath = Path.Combine(localAppDir, "power-setting.txt");
            LoadPowerSettings();
            preloadSource = LoadPreload();

            Icon loadedIcon = null;
            MemoryStream loadedStream = null;
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                loadedStream = new MemoryStream();
                using (Stream s = asm.GetManifestResourceStream("mijing.icon.ico"))
                {
                    if (s != null) s.CopyTo(loadedStream);
                }
                if (loadedStream.Length > 0)
                {
                    loadedStream.Position = 0;
                    loadedIcon = new Icon(loadedStream);
                }
            }
            catch (Exception ex)
            {
                Log.Warn("[tray] load embedded icon failed: " + ex.Message);
            }
            if (loadedIcon == null)
            {
                loadedIcon = SystemIcons.Application;
                if (loadedStream != null) loadedStream.Dispose();
                loadedStream = null;
            }
            appIcon = loadedIcon;
            iconStream = loadedStream;

            // UI 线程调度器（隐藏 Control）：跨线程回调统一走 BeginInvoke
            uiInvoker = new Control();
            uiInvoker.CreateControl();
            if (SynchronizationContext.Current == null)
            {
                try { SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext()); }
                catch (Exception) { }
            }

            env = BuildEnv();

            input = new InputForwarder(
                delegate
                {
                    WallpaperForm f = form;
                    return attached && !Exiting && !locked && f != null && !f.IsDisposed && !f.IsShutdown && f.IsCoreAlive();
                },
                delegate
                {
                    WallpaperForm f = form;
                    return f != null ? f.Core : null;
                },
                delegate { return GetPrimaryBounds(); },
                delegate(bool inside)
                {
                    PostToPage("{\"type\":\"hover\",\"inside\":" + (inside ? "true" : "false") + "}");
                },
                OnCdpError,
                delegate(string msg) { Log.Verbose(msg); });
            input.WheelHook = wheelHook;

            // 单实例：等待第二实例的信号（由 Program 在拿到 Mutex 后立即创建并传入，避免竞态窗口）
            if (sharedActivateEvent != null)
            {
                activateEvent = sharedActivateEvent;
            }
            else
            {
                activateEvent = new EventWaitHandle(false, EventResetMode.AutoReset, SINGLE_INSTANCE_ACTIVATE);
            }
            activateWait = ThreadPool.RegisterWaitForSingleObject(activateEvent, OnActivateSignaled, null, Timeout.Infinite, false);

            inputTimer = new Timer();
            inputTimer.Interval = InputForwarder.POLL_INTERVAL_MS;
            inputTimer.Tick += OnInputTick;

            verifyTimer = new Timer();
            verifyTimer.Interval = VERIFY_INTERVAL_MS;
            verifyTimer.Tick += OnVerifyTick;

            try { SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged; }
            catch (Exception ex) { Log.Warn("[host] subscribe DisplaySettingsChanged failed: " + ex.Message); }
            try { SystemEvents.SessionSwitch += OnSessionSwitch; }
            catch (Exception ex) { Log.Warn("[host] subscribe SessionSwitch failed: " + ex.Message); }

            // 等消息循环启动后按旧版 whenReady 顺序启动
            startupTimer = new Timer();
            startupTimer.Interval = 10;
            startupTimer.Tick += OnStartupTick;
            startupTimer.Start();
        }

        // ---- 基础工具 ----

        private static string ResolveExePath()
        {
            string p = null;
            try { p = Assembly.GetExecutingAssembly().Location; } catch (Exception) { }
            if (string.IsNullOrEmpty(p)) { try { p = Application.ExecutablePath; } catch (Exception) { } }
            if (string.IsNullOrEmpty(p)) { try { p = System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName; } catch (Exception) { } }
            if (string.IsNullOrEmpty(p)) return "";
            try { return Path.GetFullPath(p); } catch (Exception) { return p; }
        }

        private static string LoadPreload()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream s = asm.GetManifestResourceStream("xg.preload.js"))
            {
                if (s == null) throw new InvalidOperationException("嵌入资源 xg.preload.js 缺失（构建脚本需 /resource:native\\web\\preload.js,xg.preload.js）");
                using (StreamReader r = new StreamReader(s, new UTF8Encoding(false), true))
                {
                    return r.ReadToEnd();
                }
            }
        }

        private static RectI GetPrimaryBounds()
        {
            try
            {
                Rectangle r = Screen.PrimaryScreen.Bounds;
                return new RectI(r.Left, r.Top, r.Right, r.Bottom);
            }
            catch (Exception)
            {
                return new RectI(0, 0, WallpaperHost.ScreenWidth, WallpaperHost.ScreenHeight);
            }
        }

        private static RectI GetPrimaryWorkArea()
        {
            try
            {
                Rectangle r = Screen.PrimaryScreen.WorkingArea;
                return new RectI(r.Left, r.Top, r.Right, r.Bottom);
            }
            catch (Exception)
            {
                return GetPrimaryBounds();
            }
        }

        private static EnvInfo BuildEnv()
        {
            EnvInfo e = new EnvInfo();
            e.Bounds = GetPrimaryBounds();
            e.WorkArea = GetPrimaryWorkArea();
            return e;
        }

        // 统一退出判据：正常退出中或碎屏退出等待窗口内，均不得再重建窗口/重启输入/显示托盘
        private bool Exiting
        {
            get { return isQuitting || exitShatterPending; }
        }

        private void UiPost(Action a)
        {
            if (a == null) return;
            Control inv = uiInvoker;
            if (inv == null || inv.IsDisposed) return;
            try
            {
                if (inv.InvokeRequired) inv.BeginInvoke(a);
                else a();
            }
            catch (Exception ex)
            {
                if (!Exiting) Log.Error("[host] ui post failed: " + ex.Message);
            }
        }

        // 始终异步投递到 UI 消息队列（即使当前已在 UI 线程），避免在 WebView2 消息回调内同步销毁控件
        private void PostFinishQuit()
        {
            Control inv = uiInvoker;
            if (inv == null || inv.IsDisposed) return;
            try
            {
                inv.BeginInvoke((MethodInvoker)delegate { FinishQuit(); });
            }
            catch (Exception ex)
            {
                Log.Warn("[host] async finish quit post failed: " + ex.Message);
            }
        }

        private bool IsCurrent(WallpaperForm f)
        {
            return f != null && ReferenceEquals(form, f) && !f.IsDisposed && !f.IsShutdown && !Exiting;
        }

        private bool PostToPage(string jsonStr)
        {
            WallpaperForm f = form;
            if (f == null) return false;
            return f.PostJson(jsonStr);
        }

        private void SendShown()
        {
            PostToPage("{\"type\":\"shown\"}");
        }

        // 页面刷新 / 重建后重置已发送标记，下一次 state 时补发宿主状态
        private void ResetPageStateFlags()
        {
            cursorSettingSent = false;
            fullscreenSent = false;
            updateStatusSent = false;
        }

        // 页面 state 到达时补发宿主状态（cursorSetting / fullscreenApp）
        private void SendHostStateToPage()
        {
            if (!cursorSettingSent)
            {
                if (PostToPage("{\"type\":\"cursorSetting\",\"enabled\":" + (CursorManager.Enabled ? "true" : "false") + "}"))
                {
                    cursorSettingSent = true;
                }
            }
            if (!fullscreenSent)
            {
                if (PostToPage("{\"type\":\"fullscreenApp\",\"active\":" + (fullscreenActive ? "true" : "false") + "}"))
                {
                    fullscreenSent = true;
                }
            }
            if (!updateStatusSent && updateManager != null)
            {
                PushUpdateStatus();
            }
        }

        // 统一光标开关入口（托盘 / 页面共用）
        private void SetCursorEnabled(bool enabled, string source)
        {
            bool actual = CursorManager.SetEnabled(enabled, source);
            if (cursorMenuItem != null)
            {
                try { cursorMenuItem.Checked = actual; } catch (Exception) { }
            }
            if (PostToPage("{\"type\":\"cursorSetting\",\"enabled\":" + (actual ? "true" : "false") + "}"))
            {
                cursorSettingSent = true;
            }
        }

        // ---- 全屏应用检测 ----

        private void StartFullscreenTimer()
        {
            if (Exiting) return;
            if (fullscreenTimer == null)
            {
                fullscreenTimer = new Timer();
                fullscreenTimer.Interval = FULLSCREEN_INTERVAL_MS;
                fullscreenTimer.Tick += OnFullscreenTick;
            }
            if (!fullscreenTimer.Enabled) fullscreenTimer.Start();
        }

        private void OnFullscreenTick(object sender, EventArgs e)
        {
            if (Exiting) return;
            bool active = DetectForegroundFullscreen();
            if (active == fullscreenActive) return;
            fullscreenActive = active;
            if (active)
            {
                string hwndText = "";
                try { hwndText = "0x" + fullscreenHwnd.ToInt64().ToString("X"); }
                catch (Exception) { hwndText = "0x0"; }
                Log.Info("[fullscreen] active=1 hwnd=" + hwndText + " class=" + fullscreenClass);
            }
            else
            {
                Log.Info("[fullscreen] active=0");
            }
            SendFullscreenState();
        }

        private void SendFullscreenState()
        {
            if (PostToPage("{\"type\":\"fullscreenApp\",\"active\":" + (fullscreenActive ? "true" : "false") + "}"))
            {
                fullscreenSent = true;
            }
        }

        private bool DetectForegroundFullscreen()
        {
            if (!attached || locked || Exiting) return false;
            try
            {
                IntPtr hwnd = N.GetForegroundWindow();
                if (hwnd == IntPtr.Zero) return false;
                uint pid;
                N.GetWindowThreadProcessId(hwnd, out pid);
                if (currentPid != 0 && pid == (uint)currentPid) return false;
                if (!N.IsWindowVisible(hwnd)) return false;
                string cls = ReadWindowClass(hwnd);
                if (IsShellSurfaceClass(cls)) return false;
                RECT wr;
                if (!N.GetWindowRect(hwnd, out wr)) return false;
                Rectangle mb = Screen.FromHandle(hwnd).Bounds;
                if (pauseOnBattery && IsOnBatteryPower())
                {
                    fullscreenHwnd = IntPtr.Zero;
                    fullscreenClass = "BatteryPower";
                    return true;
                }
                if (wr.Left <= mb.Left + FULLSCREEN_TOLERANCE_PX
                    && wr.Top <= mb.Top + FULLSCREEN_TOLERANCE_PX
                    && wr.Right >= mb.Right - FULLSCREEN_TOLERANCE_PX
                    && wr.Bottom >= mb.Bottom - FULLSCREEN_TOLERANCE_PX)
                {
                    fullscreenHwnd = hwnd;
                    fullscreenClass = cls;
                    return true;
                }
                if (pauseOnMaximized && N.IsZoomed(hwnd) && Screen.FromHandle(hwnd).Primary)
                {
                    fullscreenHwnd = hwnd;
                    fullscreenClass = cls + "(Maximized)";
                    return true;
                }
                return false;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private static bool IsOnBatteryPower()
        {
            try
            {
                return SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Offline;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private void LoadPowerSettings()
        {
            pauseOnMaximized = false;
            pauseOnBattery = false;
            try
            {
                if (string.IsNullOrEmpty(powerSettingPath) || !File.Exists(powerSettingPath)) return;
                string[] lines = File.ReadAllLines(powerSettingPath, new UTF8Encoding(false));
                for (int i = 0; i < lines.Length; i++)
                {
                    string line = lines[i].Trim();
                    if (line.StartsWith("pauseOnMaximized=", StringComparison.OrdinalIgnoreCase))
                    {
                        string v = line.Substring("pauseOnMaximized=".Length).Trim();
                        pauseOnMaximized = (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase));
                    }
                    else if (line.StartsWith("pauseOnBattery=", StringComparison.OrdinalIgnoreCase))
                    {
                        string v = line.Substring("pauseOnBattery=".Length).Trim();
                        pauseOnBattery = (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase));
                    }
                }
            }
            catch (Exception) { }
        }

        private void SavePowerSettings()
        {
            try
            {
                if (string.IsNullOrEmpty(powerSettingPath)) return;
                string dir = Path.GetDirectoryName(powerSettingPath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                string content = "pauseOnMaximized=" + (pauseOnMaximized ? "1" : "0") + Environment.NewLine
                    + "pauseOnBattery=" + (pauseOnBattery ? "1" : "0") + Environment.NewLine;
                File.WriteAllText(powerSettingPath, content, new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Log.Warn("[power] save power-setting failed: " + ex.Message);
            }
        }

        private static bool IsShellSurfaceClass(string cls)
        {
            if (string.IsNullOrEmpty(cls)) return false;
            return string.Equals(cls, "Progman", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cls, "WorkerW", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cls, "Shell_TrayWnd", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cls, "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase)
                || string.Equals(cls, "Windows.UI.Core.CoreWindow", StringComparison.OrdinalIgnoreCase);
        }

        private static string ReadWindowClass(IntPtr hwnd)
        {
            try
            {
                StringBuilder sb = new StringBuilder(256);
                int len = N.GetClassNameW(hwnd, sb, sb.Capacity);
                return len > 0 ? sb.ToString() : "";
            }
            catch (Exception)
            {
                return "";
            }
        }

        // 同类日志节流：首次必打，之后 intervalMs 内同 key 抑制
        private bool ShouldLog(string key, int intervalMs)
        {
            int now = Environment.TickCount;
            int last;
            if (logThrottle.TryGetValue(key, out last))
            {
                if (unchecked(now - last) < intervalMs) return false;
            }
            logThrottle[key] = now;
            return true;
        }

        private void StopAndDisposeTimer(ref Timer t)
        {
            Timer timer = t;
            t = null;
            if (timer == null) return;
            try { timer.Stop(); } catch (Exception) { }
            try { timer.Dispose(); } catch (Exception) { }
        }

        // ---- 启动 ----

        private void OnStartupTick(object sender, EventArgs e)
        {
            try { startupTimer.Stop(); } catch (Exception) { }
            try { startupTimer.Tick -= OnStartupTick; } catch (Exception) { }
            try { startupTimer.Dispose(); } catch (Exception) { }
            startupTimer = null;
            if (Exiting) return;

            Log.Info("[host] startup exe=" + exePath + " appDir=" + appDir + " userDataDir=" + userDataDir);
            // 对齐旧 whenReady 顺序：syncLoginItemPath → createTray → createWallpaperWindow → startVerifyLoop → startWheelHook
            SyncLoginItemPath();
            CreateTray();
            updateManager = new UpdateManager(this);
            updateManager.Initialize();
            SyncUpdateTray();
            CreateWallpaperWindow();
            StartVerifyLoop();
            StartFullscreenTimer();
            wheelHook.Start();
        }

        // ---- 壁纸窗口生命周期 ----

        private void CreateWallpaperWindow()
        {
            if (Exiting || form != null) return;
            EnvInfo e = BuildEnv();
            env = e;
            WallpaperForm f = new WallpaperForm(e, appDir, preloadSource);
            f.PageMessage += OnPageMessage;
            f.NavigationStarted += OnNavigationStarted;
            f.NavigationSucceeded += OnNavigationSucceeded;
            f.NavigationFailedPermanently += OnNavigationFailedPermanently;
            f.ProcessFailedEvt += OnProcessFailed;
            form = f;
            attached = false;
            parentMode = "progman";
            attachRetries = 0;
            cdpProbed = false;
            cdpFallbackEnabled = false;
            ResetPageStateFlags();
            Log.Info("[wallpaper] creating wallpaper window");
            StartInitAsync(f);
        }

        private async void StartInitAsync(WallpaperForm f)
        {
            string err = null;
            try
            {
                err = await f.InitializeAsync(userDataDir);
            }
            catch (Exception ex)
            {
                err = ex.GetType().Name + ": " + ex.Message;
            }
            if (Exiting || !IsCurrent(f)) return;
            if (err != null)
            {
                Log.Error("[wallpaper] webview2 init failed: " + err);
                initFailCount++;
                int delay = InitRetryDelay(initFailCount);
                DestroyWallpaperWindow();
                if (Exiting) return;
                ScheduleInitRetry(delay);
                return;
            }
            initFailCount = 0;
            Log.Info("[wallpaper] webview2 initialized; scheduling attach");
            if (!cdpProbed)
            {
                cdpProbed = true;
                StartProbeCdp(f);
            }
            ScheduleAttach(ATTACH_DELAY_MS);
        }

        private static int InitRetryDelay(int failCount)
        {
            int delay = INIT_RETRY_FIRST_MS;
            for (int i = 1; i < failCount && delay < INIT_RETRY_MAX_MS; i++)
            {
                delay *= 2;
            }
            if (delay > INIT_RETRY_MAX_MS) delay = INIT_RETRY_MAX_MS;
            return delay;
        }

        private async void StartProbeCdp(WallpaperForm f)
        {
            bool ok = false;
            try
            {
                ok = await f.ProbeCdpAsync();
            }
            catch (Exception ex)
            {
                Log.Warn("[web] CDP probe exception: " + ex.Message);
            }
            if (!IsCurrent(f)) return;
            Log.Info("[web] CDP input channel probe: " + (ok ? "ok" : "unavailable"));
        }

        private void ScheduleInitRetry(int delay)
        {
            if (Exiting) return;
            if (initRetryTimer == null)
            {
                initRetryTimer = new Timer();
                initRetryTimer.Tick += OnInitRetryTick;
            }
            initRetryTimer.Stop();
            initRetryTimer.Interval = delay < 1 ? 1 : delay;
            initRetryTimer.Start();
            Log.Info("[wallpaper] retry webview2 init in " + delay + "ms");
        }

        private void OnInitRetryTick(object sender, EventArgs e)
        {
            try { initRetryTimer.Stop(); } catch (Exception) { }
            if (Exiting) return;
            if (form != null) return;
            Log.Info("[wallpaper] retrying webview2 initialization");
            CreateWallpaperWindow();
        }

        private void ScheduleAttach(int delay)
        {
            if (Exiting) return;
            if (attachTimer == null)
            {
                attachTimer = new Timer();
                attachTimer.Tick += OnAttachTimerTick;
            }
            attachTimer.Stop();
            attachTimer.Interval = delay < 1 ? 1 : delay;
            attachTimer.Start();
            Log.Verbose("[wallpaper] attach scheduled in " + delay + "ms");
        }

        private void OnAttachTimerTick(object sender, EventArgs e)
        {
            try { attachTimer.Stop(); } catch (Exception) { }
            AttachNow();
        }

        private void AttachNow()
        {
            if (Exiting) return;
            WallpaperForm f = form;
            if (f == null || f.IsDisposed || f.IsShutdown) return;
            if (!f.IsCoreAlive()) return;

            if (attached)
            {
                VerifyResult cur = WallpaperHost.Verify(f.Handle, parentMode);
                if (cur.Ok) return;
            }

            try
            {
                AttachInfo info = WallpaperHost.Attach(f.Handle, "progman");
                parentMode = string.IsNullOrEmpty(info.ParentMode) ? "progman" : info.ParentMode;
                VerifyResult v = WallpaperHost.Verify(f.Handle, parentMode);
                attached = v.Ok;
                if (v.Ok)
                {
                    attachRetries = 0;
                    rebuildFailCount = 0;
                    StartInput();
                    SendShown();
                    StartFullscreenTimer();
                    // 不在此处重置补发标记：新文档 preload 的首次 state 可能早于 attach 到达并已完成下发，
                    // 再次重置会导致下一次 state（如控制台自动隐藏）重复下发 cursorSetting / fullscreenApp
                    Log.Info("[wallpaper] attach " + info.ToJson(true, v.Reasons));
                }
                else
                {
                    StopInput("attach-unverified");
                    Log.Warn("[wallpaper] attach " + info.ToJson(false, v.Reasons));
                    if (attachRetries < ATTACH_MAX_UNVERIFIED_RETRIES)
                    {
                        attachRetries++;
                        ScheduleAttach(ATTACH_RETRY_UNVERIFIED_MS);
                    }
                    else
                    {
                        Log.Warn("[wallpaper] attach unverified after retries; rebuilding");
                        ScheduleRebuild();
                    }
                }
            }
            catch (Exception ex)
            {
                attached = false;
                StopInput("attach-failed");
                Log.Error("[wallpaper] attach failed: " + ex.Message);
                if (attachRetries < ATTACH_MAX_ERROR_RETRIES)
                {
                    attachRetries++;
                    ScheduleAttach(ATTACH_RETRY_ERROR_MS);
                }
                else
                {
                    ScheduleRebuild();
                }
            }
        }

        private static int RebuildDelay(int failCount)
        {
            int delay = REBUILD_DELAY_MS;
            for (int i = 0; i < failCount && delay < REBUILD_DELAY_MAX_MS; i++)
            {
                delay *= 2;
                if (delay > REBUILD_DELAY_MAX_MS) delay = REBUILD_DELAY_MAX_MS;
            }
            return delay;
        }

        private void ScheduleRebuild()
        {
            if (Exiting) return;
            if (rebuildTimer != null && rebuildTimer.Enabled) return;
            int delay = RebuildDelay(rebuildFailCount);
            if (rebuildFailCount < 30) rebuildFailCount++;
            if (rebuildTimer == null)
            {
                rebuildTimer = new Timer();
                rebuildTimer.Tick += OnRebuildTimerTick;
            }
            rebuildTimer.Interval = delay;
            rebuildTimer.Start();
            if (ShouldLog("rebuild-sched", REBUILD_FAIL_LOG_THROTTLE_MS))
            {
                Log.Info("[wallpaper] rebuild scheduled in " + delay + "ms (consecutive=" + rebuildFailCount + ")");
            }
            else
            {
                Log.Verbose("[wallpaper] rebuild scheduled in " + delay + "ms (consecutive=" + rebuildFailCount + ")");
            }
        }

        private void OnRebuildTimerTick(object sender, EventArgs e)
        {
            try { rebuildTimer.Stop(); } catch (Exception) { }
            if (Exiting) return;
            if (ShouldLog("rebuild-run", REBUILD_FAIL_LOG_THROTTLE_MS))
            {
                Log.Info("[wallpaper] rebuilding wallpaper window (backoff=" + RebuildDelay(rebuildFailCount) + "ms)");
            }
            else
            {
                Log.Verbose("[wallpaper] rebuilding wallpaper window");
            }
            DestroyWallpaperWindow();
            CreateWallpaperWindow();
        }

        private void DestroyWallpaperWindow()
        {
            WallpaperForm f = form;
            form = null;
            attached = false;
            StopInput("destroy");
            input.ResetPanelState();
            ResetPageStateFlags();
            if (f != null)
            {
                try
                {
                    f.PageMessage -= OnPageMessage;
                    f.NavigationStarted -= OnNavigationStarted;
                    f.NavigationSucceeded -= OnNavigationSucceeded;
                    f.NavigationFailedPermanently -= OnNavigationFailedPermanently;
                    f.ProcessFailedEvt -= OnProcessFailed;
                }
                catch (Exception) { }
                try { WallpaperHost.RefreshDesktop(); } catch (Exception) { }
                try { f.ShutdownAndDispose(); } catch (Exception ex) { Log.Warn("[wallpaper] dispose failed: " + ex.Message); }
                try { WallpaperHost.RefreshDesktop(); } catch (Exception) { }
            }
        }

        private void StartInput()
        {
            if (Exiting || locked) return;
            if (inputTimer != null && !inputTimer.Enabled) inputTimer.Start();
            input.Start();
        }

        private void StopInput(string reason)
        {
            if (inputTimer != null && inputTimer.Enabled) inputTimer.Stop();
            input.Stop(reason);
        }

        private void OnInputTick(object sender, EventArgs e)
        {
            if (Exiting || locked) return;
            try
            {
                input.Tick();
                Timer t = inputTimer;
                if (t != null)
                {
                    int want = input.RecommendedIntervalMs;
                    if (t.Interval != want) t.Interval = want;
                }
            }
            catch (Exception ex)
            {
                Log.Error("[input] tick failed: " + ex.Message);
            }
        }

        // ---- 自检 ----

        private void StartVerifyLoop()
        {
            if (verifyTimer == null)
            {
                verifyTimer = new Timer();
                verifyTimer.Interval = VERIFY_INTERVAL_MS;
                verifyTimer.Tick += OnVerifyTick;
            }
            verifyTimer.Start();
            Log.Info("[wallpaper] verify loop started (" + VERIFY_INTERVAL_MS + "ms)");
        }

        private void OnVerifyTick(object sender, EventArgs e)
        {
            if (Exiting || locked) return;
            RetryWheelHookIfNeeded();
            WallpaperForm f = form;
            if (f == null || f.IsDisposed || !N.IsWindow(f.Handle))
            {
                if (ShouldLog("verify-window", REBUILD_FAIL_LOG_THROTTLE_MS))
                {
                    Log.Warn("[wallpaper] verify failed: window missing");
                }
                ScheduleRebuild();
                return;
            }
            if (!f.IsCoreAlive())
            {
                if (ShouldLog("verify-core", REBUILD_FAIL_LOG_THROTTLE_MS))
                {
                    Log.Warn("[wallpaper] verify failed: webview2 not alive");
                }
                ScheduleRebuild();
                return;
            }
            if (!attached) return;

            VerifyResult v = WallpaperHost.Verify(f.Handle, parentMode);
            RectI r = v.Info != null ? v.Info.Rect : null;
            int sw = v.Info != null ? v.Info.ScreenWidth : WallpaperHost.ScreenWidth;
            int sh = v.Info != null ? v.Info.ScreenHeight : WallpaperHost.ScreenHeight;
            bool rectOk = r != null && r.Left == 0 && r.Top == 0 && r.Width == sw && r.Height == sh;
            if (!v.Ok || !rectOk)
            {
                if (ShouldLog("verify-attach", REBUILD_FAIL_LOG_THROTTLE_MS))
                {
                    string infoJson = v.Info != null ? v.Info.ToJson(v.Reasons) : "{\"reasons\":[" + JoinReasons(v.Reasons) + "]}";
                    Log.Warn("[wallpaper] verify failed: " + infoJson + " rectOk=" + (rectOk ? "true" : "false"));
                }
                ScheduleRebuild();
            }
        }

        // 滚轮钩子失败后按 verify 周期节流重试（非阻塞 Start，线程内自行清理失败状态）
        private void RetryWheelHookIfNeeded()
        {
            if (wheelHook.IsActive) return;
            if (wheelRetryCountdown > 0)
            {
                wheelRetryCountdown--;
                return;
            }
            wheelRetryCountdown = WHEEL_RETRY_INTERVAL_TICKS - 1;
            if (ShouldLog("wheel-retry", REBUILD_FAIL_LOG_THROTTLE_MS))
            {
                Log.Info("[wheel] hook inactive; retrying start");
            }
            wheelHook.Start();
        }

        private static string JoinReasons(List<string> reasons)
        {
            if (reasons == null || reasons.Count == 0) return "";
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < reasons.Count; i++)
            {
                if (i > 0) sb.Append(",");
                sb.Append("\"").Append(JsonUtil.Escape(reasons[i])).Append("\"");
            }
            return sb.ToString();
        }

        // ---- 页面消息 ----

        private void OnNavigationStarted()
        {
            // 对应旧 did-start-loading
            input.ResetPanelState();
            // 页面刷新 / 重建：下一轮 state 重新补发宿主状态
            ResetPageStateFlags();
        }

        private void OnNavigationSucceeded()
        {
            // 成功导航：重置重建退避计数
            rebuildFailCount = 0;
            // 不在此处重置补发标记：新文档 preload 的首次 state 可能早于导航完成事件到达，
            // 此时宿主已完成下发；若再次重置，下一次 state 会重复下发 cursorSetting / fullscreenApp
            //（导致页面合成全屏类被移除、光标事件重复派发等状态抖动）。补发标记仅在导航开始 / 重建时重置。
            // 对应旧 did-finish-load：若已挂载则再次触发页面控制台显示计时
            if (attached && !Exiting && IsCurrent(form)) SendShown();
        }

        private void OnNavigationFailedPermanently()
        {
            if (ShouldLog("nav-failed", REBUILD_FAIL_LOG_THROTTLE_MS))
            {
                Log.Warn("[wallpaper] navigation failed permanently; scheduling rebuild");
            }
            ScheduleRebuild();
        }

        private void OnProcessFailed()
        {
            if (ShouldLog("process-failed", REBUILD_FAIL_LOG_THROTTLE_MS))
            {
                Log.Warn("[wallpaper] process failed event; scheduling rebuild");
            }
            ScheduleRebuild();
        }

        private void OnPageMessage(string rawJson)
        {
            if (isQuitting) return;
            Dictionary<string, object> msg = null;
            try
            {
                msg = json.DeserializeObject(rawJson) as Dictionary<string, object>;
            }
            catch (Exception ex)
            {
                Log.Warn("[page] invalid message json: " + ex.Message);
                return;
            }
            if (msg == null) return;
            object typeObj;
            msg.TryGetValue("type", out typeObj);
            string type = typeObj as string;
            if (type == "exitShatterDone")
            {
                if (!exitShatterPending)
                {
                    Log.Info("[host] ignore stale exitShatterDone (not in exit shatter)");
                    return;
                }
                Log.Info("[host] exit shatter completed");
                PostFinishQuit();
                return;
            }
            if (type == "state")
            {
                OnPageState(msg);
            }
            else if (type == "setCursor")
            {
                object enabledObj;
                if (msg.TryGetValue("enabled", out enabledObj) && enabledObj is bool)
                {
                    SetCursorEnabled((bool)enabledObj, "page");
                }
            }
            else if (type == "checkUpdate")
            {
                if (updateManager != null) updateManager.RequestCheck(true);
            }
            else if (type == "downloadUpdate")
            {
                if (updateManager != null) updateManager.RequestDownload();
            }
            else if (type == "installUpdate")
            {
                if (updateManager != null) updateManager.RequestInstall();
            }
            else if (type == "setUpdateSetting")
            {
                string key = null;
                bool value = false;
                object keyObj;
                object valObj;
                if (msg.TryGetValue("key", out keyObj)) key = keyObj as string;
                if (msg.TryGetValue("value", out valObj) && valObj is bool) value = (bool)valObj;
                if (updateManager != null)
                {
                    if (key == "autoCheck") updateManager.SetAutoCheck(value);
                    else if (key == "autoInstall") updateManager.SetAutoInstall(value);
                }
            }
            else if (type == "openUpdateNotes")
            {
                OpenUpdateNotes();
            }
            else if (type == "log")
            {
                string level = null;
                string message = null;
                object o;
                if (msg.TryGetValue("level", out o)) level = o as string;
                if (msg.TryGetValue("message", out o)) message = o as string;
                if (message == null) message = "";
                if (level == "error") Log.Warn("[renderer:error] " + message);
                else if (level == "warn") Log.Warn("[renderer:warn] " + message);
                else Log.Verbose("[renderer] " + message);
            }
        }

        private void OnPageState(Dictionary<string, object> msg)
        {
            bool visible = true;
            bool collapsed = false;
            object o;
            if (msg.TryGetValue("visible", out o) && o is bool) visible = (bool)o;
            if (msg.TryGetValue("collapsed", out o) && o is bool) collapsed = (bool)o;

            List<RectD> rects = new List<RectD>();
            if (msg.TryGetValue("hitRects", out o))
            {
                object[] arr = o as object[];
                if (arr != null)
                {
                    for (int i = 0; i < arr.Length; i++)
                    {
                        Dictionary<string, object> d = arr[i] as Dictionary<string, object>;
                        if (d == null) continue;
                        double x, y, w, h;
                        if (TryNum(d, "x", out x) && TryNum(d, "y", out y) && TryNum(d, "w", out w) && TryNum(d, "h", out h))
                        {
                            rects.Add(new RectD(x, y, w, h));
                        }
                    }
                }
            }

            bool hasHot = false;
            RectD hot = new RectD();
            if (msg.TryGetValue("hotRect", out o))
            {
                Dictionary<string, object> hd = o as Dictionary<string, object>;
                if (hd != null)
                {
                    double x, y, w, h;
                    if (TryNum(hd, "x", out x) && TryNum(hd, "y", out y) && TryNum(hd, "w", out w) && TryNum(hd, "h", out h))
                    {
                        hasHot = true;
                        hot = new RectD(x, y, w, h);
                    }
                }
            }

            double vw = 0;
            double vh = 0;
            if (msg.TryGetValue("viewport", out o))
            {
                Dictionary<string, object> vd = o as Dictionary<string, object>;
                if (vd != null)
                {
                    TryNum(vd, "w", out vw);
                    TryNum(vd, "h", out vh);
                }
            }

            input.UpdatePanelState(visible, collapsed, rects, hasHot, hot, vw, vh);
            SendHostStateToPage();
        }

        private static bool TryNum(Dictionary<string, object> d, string key, out double value)
        {
            value = 0;
            if (d == null) return false;
            object o;
            if (!d.TryGetValue(key, out o) || o == null) return false;
            try
            {
                if (o is int) value = (int)o;
                else if (o is long) value = (long)o;
                else if (o is double) value = (double)o;
                else if (o is float) value = (float)o;
                else if (o is decimal) value = (double)(decimal)o;
                else return false;
            }
            catch (Exception)
            {
                return false;
            }
            return !double.IsNaN(value) && !double.IsInfinity(value);
        }

        // ---- CDP 失败降级 ----

        private void OnCdpError(string message)
        {
            Log.Warn("[input][cdp] " + message);
            UiPost(EnableCdpFallback);
        }

        private void EnableCdpFallback()
        {
            if (Exiting || cdpFallbackEnabled) return;
            WallpaperForm f = form;
            if (f == null || f.Core == null) return;
            try
            {
                if (!f.Core.Settings.AreDevToolsEnabled)
                {
                    f.Core.Settings.AreDevToolsEnabled = true;
                    cdpFallbackEnabled = true;
                    Log.Info("[web] AreDevToolsEnabled forced true: CDP input forwarding requires devtools protocol");
                }
            }
            catch (Exception ex)
            {
                Log.Warn("[web] enabling devtools failed: " + ex.Message);
            }
        }

        // ---- 显示设置 / 会话切换 ----

        private void OnDisplaySettingsChanged(object sender, EventArgs e)
        {
            Log.Info("[display] DisplaySettingsChanged event");
            UiPost(HandleDisplayChanged);
        }

        private void HandleDisplayChanged()
        {
            if (Exiting) return;
            EnvInfo newEnv = BuildEnv();
            Log.Info("[display] settings changed bounds=" + newEnv.Bounds.Width + "x" + newEnv.Bounds.Height
                + "@" + newEnv.Bounds.Left + "," + newEnv.Bounds.Top
                + " workArea=" + newEnv.WorkArea.Width + "x" + newEnv.WorkArea.Height);
            env = newEnv;
            WallpaperForm f = form;
            if (f == null || f.IsDisposed || f.IsShutdown)
            {
                ScheduleRebuild();
                return;
            }
            UpdateEnvAsync(f, newEnv);
            if (!attached)
            {
                try
                {
                    f.Bounds = new Rectangle(newEnv.Bounds.Left, newEnv.Bounds.Top, newEnv.Bounds.Width, newEnv.Bounds.Height);
                }
                catch (Exception) { }
                ScheduleAttach(50);
                return;
            }
            try
            {
                AttachInfo info = WallpaperHost.Attach(f.Handle, "progman");
                parentMode = string.IsNullOrEmpty(info.ParentMode) ? "progman" : info.ParentMode;
                VerifyResult v = WallpaperHost.Verify(f.Handle, parentMode);
                attached = v.Ok;
                if (!attached)
                {
                    Log.Warn("[display] re-attach unverified: " + info.ToJson(false, v.Reasons));
                    StopInput("display-unverified");
                    ScheduleRebuild();
                    return;
                }
                rebuildFailCount = 0;
                Log.Info("[display] re-attached " + info.ToJson(true, v.Reasons));
                if (!locked) StartInput();
            }
            catch (Exception ex)
            {
                Log.Warn("[display] re-attach failed: " + ex.Message);
                attached = false;
                StopInput("display-attach-failed");
                ScheduleRebuild();
            }
        }

        private async void UpdateEnvAsync(WallpaperForm f, EnvInfo newEnv)
        {
            try
            {
                await f.UpdateEnvAsync(newEnv);
            }
            catch (Exception ex)
            {
                Log.Warn("[display] env update failed: " + ex.Message);
            }
        }

        private void OnSessionSwitch(object sender, SessionSwitchEventArgs e)
        {
            SessionSwitchReason reason = e.Reason;
            UiPost(delegate { HandleSessionSwitch(reason); });
        }

        private static bool IsLockReason(SessionSwitchReason r)
        {
            return r == SessionSwitchReason.SessionLock
                || r == SessionSwitchReason.RemoteDisconnect
                || r == SessionSwitchReason.ConsoleDisconnect;
        }

        private static bool IsUnlockReason(SessionSwitchReason r)
        {
            return r == SessionSwitchReason.SessionUnlock
                || r == SessionSwitchReason.RemoteConnect
                || r == SessionSwitchReason.ConsoleConnect;
        }

        private void HandleSessionSwitch(SessionSwitchReason reason)
        {
            if (Exiting) return;
            if (IsLockReason(reason))
            {
                if (locked) return;
                locked = true;
                if (updateManager != null) updateManager.OnSessionLocked();
                StopInput("session-lock");
                WallpaperForm f = form;
                if (f != null && !f.IsDisposed)
                {
                    try { f.SetWebViewVisible(false); } catch (Exception) { }
                }
                // 锁屏 / 断开时视为非全屏并通知页面
                if (fullscreenActive)
                {
                    fullscreenActive = false;
                    Log.Info("[fullscreen] active=0");
                }
                if (PostToPage("{\"type\":\"fullscreenApp\",\"active\":false}"))
                {
                    fullscreenSent = true;
                }
                Log.Info("[session] paused (" + reason + ")");
            }
            else if (IsUnlockReason(reason))
            {
                if (!locked) return;
                locked = false;
                if (updateManager != null) updateManager.OnSessionUnlocked();
                WallpaperForm f = form;
                if (f == null || f.IsDisposed || f.IsShutdown || !N.IsWindow(f.Handle) || !f.IsCoreAlive())
                {
                    Log.Info("[session] resumed (" + reason + ") but window/webview unavailable; scheduling rebuild");
                    ScheduleRebuild();
                    return;
                }
                try { f.SetWebViewVisible(true); } catch (Exception) { }
                if (attached)
                {
                    VerifyResult v = WallpaperHost.Verify(f.Handle, parentMode);
                    if (v.Ok)
                    {
                        StartInput();
                    }
                    else
                    {
                        Log.Warn("[session] verify failed after resume: " + (v.Info != null ? v.Info.ToJson(v.Reasons) : "info=null"));
                        ScheduleRebuild();
                    }
                }
                else
                {
                    ScheduleAttach(50);
                }
                ResetPageStateFlags();
                Log.Info("[session] resumed (" + reason + ")");
            }
        }

        // ---- 托盘（黑曜鎏金暗色菜单渲染器） ----

        private sealed class MijingMenuColorTable : ProfessionalColorTable
        {
            private static readonly Color Bg = Color.FromArgb(16, 15, 22);
            private static readonly Color Border = Color.FromArgb(118, 88, 42);
            private static readonly Color HoverBg = Color.FromArgb(42, 34, 24);
            private static readonly Color HoverBorder = Color.FromArgb(204, 158, 72);

            public override Color ToolStripDropDownBackground { get { return Bg; } }
            public override Color ImageMarginGradientBegin { get { return Bg; } }
            public override Color ImageMarginGradientMiddle { get { return Bg; } }
            public override Color ImageMarginGradientEnd { get { return Bg; } }
            public override Color MenuBorder { get { return Border; } }
            public override Color MenuItemBorder { get { return HoverBorder; } }
            public override Color MenuItemSelected { get { return HoverBg; } }
            public override Color MenuItemSelectedGradientBegin { get { return HoverBg; } }
            public override Color MenuItemSelectedGradientEnd { get { return HoverBg; } }
            public override Color SeparatorDark { get { return Color.FromArgb(56, 212, 168, 82); } }
            public override Color SeparatorLight { get { return Color.Transparent; } }
        }

        private sealed class MijingMenuRenderer : ToolStripProfessionalRenderer
        {
            private static readonly Color BgColor = Color.FromArgb(16, 15, 22);
            private static readonly Color BorderColor = Color.FromArgb(124, 92, 44);
            private static readonly Color HoverFill = Color.FromArgb(46, 37, 24);
            private static readonly Color HoverStroke = Color.FromArgb(185, 144, 68);
            private static readonly Color GoldAccent = Color.FromArgb(255, 192, 78);
            private static readonly Color CheckBadgeFill = Color.FromArgb(38, 255, 186, 66);
            private static readonly Color TextNormal = Color.FromArgb(236, 232, 222);
            private static readonly Color TextHover = Color.FromArgb(255, 244, 214);
            private static readonly Color TextDisabled = Color.FromArgb(122, 118, 132);
            private static readonly Color SepColor = Color.FromArgb(52, 224, 178, 92);

            public MijingMenuRenderer() : base(new MijingMenuColorTable())
            {
                RoundedEdges = false;
            }

            protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
            {
                using (SolidBrush b = new SolidBrush(BgColor))
                {
                    e.Graphics.FillRectangle(b, e.AffectedBounds);
                }
            }

            protected override void OnRenderImageMargin(ToolStripRenderEventArgs e)
            {
                using (SolidBrush b = new SolidBrush(BgColor))
                {
                    e.Graphics.FillRectangle(b, e.AffectedBounds);
                }
            }

            protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
            {
                Rectangle r = new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1);
                using (Pen p = new Pen(BorderColor, 1f))
                {
                    e.Graphics.DrawRectangle(p, r);
                }
            }

            protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
            {
                Graphics g = e.Graphics;
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                Rectangle rect = new Rectangle(6, 2, e.Item.Width - 12, e.Item.Height - 4);
                if (e.Item.Selected && e.Item.Enabled)
                {
                    using (System.Drawing.Drawing2D.GraphicsPath path = CreateRoundedRect(rect, 6))
                    using (SolidBrush fill = new SolidBrush(HoverFill))
                    using (Pen border = new Pen(HoverStroke, 1f))
                    {
                        g.FillPath(fill, path);
                        g.DrawPath(border, path);
                    }
                }
                else
                {
                    using (SolidBrush bg = new SolidBrush(BgColor))
                    {
                        g.FillRectangle(bg, new Rectangle(0, 0, e.Item.Width, e.Item.Height));
                    }
                }
            }

            protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
            {
                e.Graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
                if (!e.Item.Enabled) e.TextColor = TextDisabled;
                else if (e.Item.Selected) e.TextColor = TextHover;
                else e.TextColor = TextNormal;
                base.OnRenderItemText(e);
            }

            protected override void OnRenderItemCheck(ToolStripItemImageRenderEventArgs e)
            {
                Graphics g = e.Graphics;
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
                Rectangle box = new Rectangle(e.ImageRectangle.X + 2, e.ImageRectangle.Y + 2,
                    Math.Max(14, e.ImageRectangle.Width - 4), Math.Max(14, e.ImageRectangle.Height - 4));
                using (System.Drawing.Drawing2D.GraphicsPath badge = CreateRoundedRect(box, 4))
                using (SolidBrush fill = new SolidBrush(CheckBadgeFill))
                {
                    g.FillPath(fill, badge);
                }
                PointF p1 = new PointF(box.Left + box.Width * 0.24f, box.Top + box.Height * 0.54f);
                PointF p2 = new PointF(box.Left + box.Width * 0.44f, box.Top + box.Height * 0.74f);
                PointF p3 = new PointF(box.Left + box.Width * 0.78f, box.Top + box.Height * 0.30f);
                using (Pen pen = new Pen(GoldAccent, 1.8f))
                {
                    pen.StartCap = System.Drawing.Drawing2D.LineCap.Round;
                    pen.EndCap = System.Drawing.Drawing2D.LineCap.Round;
                    pen.LineJoin = System.Drawing.Drawing2D.LineJoin.Round;
                    g.DrawLines(pen, new PointF[] { p1, p2, p3 });
                }
            }

            protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
            {
                int y = e.Item.Height / 2;
                using (Pen p = new Pen(SepColor, 1f))
                {
                    e.Graphics.DrawLine(p, 12, y, e.Item.Width - 12, y);
                }
            }

            private static System.Drawing.Drawing2D.GraphicsPath CreateRoundedRect(Rectangle bounds, int radius)
            {
                int d = radius * 2;
                System.Drawing.Drawing2D.GraphicsPath path = new System.Drawing.Drawing2D.GraphicsPath();
                path.AddArc(bounds.Left, bounds.Top, d, d, 180, 90);
                path.AddArc(bounds.Right - d, bounds.Top, d, d, 270, 90);
                path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
                path.AddArc(bounds.Left, bounds.Bottom - d, d, d, 90, 90);
                path.CloseFigure();
                return path;
            }
        }

        private static void ApplyDarkRoundedMenuStyle(ContextMenuStrip menu)
        {
            if (menu == null || !menu.IsHandleCreated) return;
            try
            {
                int dark = 1;
                NativeMethods.DwmSetWindowAttribute(menu.Handle, NativeMethods.DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
                int corner = NativeMethods.DWMWCP_ROUND;
                NativeMethods.DwmSetWindowAttribute(menu.Handle, NativeMethods.DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
            }
            catch (Exception)
            {
                // Win10 等不支持圆角属性的环境静默降级
            }
        }

        private void CreateTray()
        {
            if (tray != null) return;
            trayMenu = new ContextMenuStrip();
            trayMenu.Renderer = new MijingMenuRenderer();
            trayMenu.ShowImageMargin = true;
            trayMenu.ShowCheckMargin = false;
            trayMenu.BackColor = Color.FromArgb(16, 15, 22);
            trayMenu.ForeColor = Color.FromArgb(236, 232, 222);
            trayMenu.Padding = new Padding(4, 6, 4, 6);
            try { trayMenu.Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular); }
            catch (Exception) { }
            trayMenu.HandleCreated += delegate { ApplyDarkRoundedMenuStyle(trayMenu); };

            loginMenuItem = new ToolStripMenuItem("开机自启");
            loginMenuItem.CheckOnClick = true;
            loginMenuItem.Click += OnLoginMenuClick;

            cursorMenuItem = new ToolStripMenuItem("黑曜鎏金系统光标");
            cursorMenuItem.CheckOnClick = false;
            cursorMenuItem.Click += OnCursorMenuClick;

            updateSepTop = new ToolStripSeparator();
            updateActionItem = new ToolStripMenuItem("检查更新");
            updateActionItem.Visible = false;
            updateActionItem.Click += OnUpdateActionMenuClick;
            checkUpdateItem = new ToolStripMenuItem("检查更新");
            checkUpdateItem.Click += delegate
            {
                if (updateManager != null) updateManager.RequestCheck(true);
            };
            autoCheckItem = new ToolStripMenuItem("自动检查更新");
            autoCheckItem.CheckOnClick = false;
            autoCheckItem.Click += delegate
            {
                if (updateManager == null) return;
                updateManager.SetAutoCheck(!updateManager.AutoCheck);
            };
            autoInstallItem = new ToolStripMenuItem("自动安装更新");
            autoInstallItem.CheckOnClick = false;
            autoInstallItem.Click += delegate
            {
                if (updateManager == null) return;
                updateManager.SetAutoInstall(!updateManager.AutoInstall);
            };
            updateSepBottom = new ToolStripSeparator();

            ToolStripMenuItem reloadItem = new ToolStripMenuItem("重新加载");
            reloadItem.Click += delegate { ReloadCurrent(); };

            ToolStripMenuItem quitItem = new ToolStripMenuItem("退出");
            quitItem.Click += delegate { QuitApp(); };

            pauseMaximizedItem = new ToolStripMenuItem("窗口最大化时暂停");
            pauseMaximizedItem.CheckOnClick = false;
            pauseMaximizedItem.Checked = pauseOnMaximized;
            pauseMaximizedItem.Click += delegate
            {
                pauseOnMaximized = !pauseOnMaximized;
                SavePowerSettings();
                Log.Info("[power] pauseOnMaximized=" + (pauseOnMaximized ? "1" : "0"));
                OnFullscreenTick(null, EventArgs.Empty);
            };

            pauseBatteryItem = new ToolStripMenuItem("使用电池时暂停");
            pauseBatteryItem.CheckOnClick = false;
            pauseBatteryItem.Checked = pauseOnBattery;
            pauseBatteryItem.Click += delegate
            {
                pauseOnBattery = !pauseOnBattery;
                SavePowerSettings();
                Log.Info("[power] pauseOnBattery=" + (pauseOnBattery ? "1" : "0"));
                OnFullscreenTick(null, EventArgs.Empty);
            };

            trayMenu.Items.Add(loginMenuItem);
            trayMenu.Items.Add(cursorMenuItem);
            trayMenu.Items.Add(pauseMaximizedItem);
            trayMenu.Items.Add(pauseBatteryItem);
            trayMenu.Items.Add(updateSepTop);
            trayMenu.Items.Add(updateActionItem);
            trayMenu.Items.Add(checkUpdateItem);
            trayMenu.Items.Add(autoCheckItem);
            trayMenu.Items.Add(autoInstallItem);
            trayMenu.Items.Add(updateSepBottom);
            trayMenu.Items.Add(reloadItem);
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add(quitItem);
            foreach (ToolStripItem mi in trayMenu.Items)
            {
                ToolStripMenuItem item = mi as ToolStripMenuItem;
                if (item != null) item.Padding = new Padding(4, 4, 14, 4);
            }
            trayMenu.Opening += delegate
            {
                try
                {
                    ApplyDarkRoundedMenuStyle(trayMenu);
                    if (loginMenuItem != null) loginMenuItem.Checked = IsLoginItemEnabled();
                    if (cursorMenuItem != null) cursorMenuItem.Checked = CursorManager.Enabled;
                    if (pauseMaximizedItem != null) pauseMaximizedItem.Checked = pauseOnMaximized;
                    if (pauseBatteryItem != null) pauseBatteryItem.Checked = pauseOnBattery;
                    SyncUpdateTray();
                }
                catch (Exception) { }
            };

            trayClickTimer = new Timer();
            trayClickTimer.Interval = TRAY_CLICK_DELAY_MS;
            trayClickTimer.Tick += OnTrayClickTimerTick;

            tray = new NotifyIcon();
            tray.Icon = appIcon;
            tray.Text = TRAY_TOOLTIP;
            tray.ContextMenuStrip = trayMenu;
            tray.MouseClick += OnTrayMouseClick;
            tray.Visible = true;
            Log.Info("[tray] created");
        }

        private void OnTrayMouseClick(object sender, MouseEventArgs e)
        {
            if (Exiting) return;
            if (e.Button == MouseButtons.Left)
            {
                if (trayClickTimer == null) return;
                if (trayClickTimer.Enabled) return; // 等待期间重复左键点击忽略
                trayClickTimer.Stop();
                trayClickTimer.Start();
            }
            else if (e.Button == MouseButtons.Right)
            {
                // 右键：取消挂起的左键延迟弹出；ContextMenuStrip 由 NotifyIcon 自动弹出
                if (trayClickTimer != null) trayClickTimer.Stop();
                Log.Info("[tray] right-click -> popup menu");
            }
        }

        private void OnTrayClickTimerTick(object sender, EventArgs e)
        {
            try { trayClickTimer.Stop(); } catch (Exception) { }
            if (Exiting || tray == null || trayMenu == null) return;
            Log.Info("[tray] click -> popup menu");
            try
            {
                trayMenu.Show(Cursor.Position);
            }
            catch (Exception ex)
            {
                Log.Warn("[tray] show menu failed: " + ex.Message);
            }
        }

        private void ReloadCurrent()
        {
            Log.Info("[tray] reload wallpaper");
            WallpaperForm f = form;
            if (f == null || f.IsDisposed || f.IsShutdown)
            {
                ScheduleRebuild();
                return;
            }
            input.ResetPanelState();
            ResetPageStateFlags();
            f.ReloadPage();
        }

        // ---- 开机自启（HKCU Run，对齐旧版 loginItemSettings） ----

        private static string QuotePath(string path)
        {
            return "\"" + path + "\"";
        }

        private string ReadLoginItemValue()
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RUN_KEY, false))
                {
                    if (k == null) return null;
                    object v = k.GetValue(RUN_VALUE);
                    return v as string;
                }
            }
            catch (Exception ex)
            {
                Log.Warn("[tray] read login item failed: " + ex.Message);
                return null;
            }
        }

        private bool IsLoginItemEnabled()
        {
            string v = ReadLoginItemValue();
            return !string.IsNullOrEmpty(v);
        }

        private void SetLoginItem(bool want)
        {
            string expected = QuotePath(exePath);
            try
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(RUN_KEY))
                {
                    if (k == null) throw new InvalidOperationException("无法打开 Run 注册表键");
                    if (want) k.SetValue(RUN_VALUE, expected, RegistryValueKind.String);
                    else k.DeleteValue(RUN_VALUE, false);
                }
            }
            catch (Exception ex)
            {
                Log.Error("[tray] login item update failed: " + ex.Message);
            }
            bool actual = IsLoginItemEnabled();
            if (actual != want)
            {
                Log.Warn("[tray] login item: not applied (want=" + (want ? "true" : "false")
                    + " actual=" + (actual ? "true" : "false") + ") exe=" + exePath);
            }
            else
            {
                Log.Info("[tray] login item: " + (want ? "enabled" : "disabled") + " exe=" + exePath);
            }
            if (loginMenuItem != null)
            {
                try { loginMenuItem.Checked = actual; } catch (Exception) { }
            }
        }

        private void OnLoginMenuClick(object sender, EventArgs e)
        {
            bool want = loginMenuItem != null && loginMenuItem.Checked;
            SetLoginItem(want);
        }

        private void OnCursorMenuClick(object sender, EventArgs e)
        {
            SetCursorEnabled(!CursorManager.Enabled, "tray");
        }

        // ---- 自动更新（宿主侧集成） ----

        private void OnUpdateActionMenuClick(object sender, EventArgs e)
        {
            if (updateManager == null) return;
            if (updateManager.StateName == "ready")
            {
                updateManager.RequestInstall();
            }
            else
            {
                updateManager.RequestCheck(true);
            }
        }

        internal void PushUpdateStatus()
        {
            if (updateManager == null) return;
            if (PostToPage(updateManager.StatusJson())) updateStatusSent = true;
        }

        // UpdateManager 后台线程回调：统一投递到 UI 线程
        internal void NotifyUpdateStateChanged()
        {
            UiPost(delegate { OnUpdateStateChanged(); });
        }

        private void OnUpdateStateChanged()
        {
            if (Exiting) return;
            PushUpdateStatus();
            SyncUpdateTray();
            UpdateBalloons();
        }

        private static string TruncateTrayText(string text)
        {
            if (text == null) return "";
            if (text.Length <= 40) return text;
            return text.Substring(0, 39) + "…";
        }

        private static void SetItemVisible(ToolStripItem item, bool visible)
        {
            if (item == null) return;
            try { item.Visible = visible; } catch (Exception) { }
        }

        private void SetUpdateMenuVisible(bool visible)
        {
            SetItemVisible(updateSepTop, visible);
            SetItemVisible(updateActionItem, visible);
            SetItemVisible(checkUpdateItem, visible);
            SetItemVisible(autoCheckItem, visible);
            SetItemVisible(autoInstallItem, visible);
            SetItemVisible(updateSepBottom, visible);
        }

        private void SyncUpdateTray()
        {
            if (updateActionItem == null && checkUpdateItem == null) return;
            UpdateManager um = updateManager;
            if (um == null || !um.Enabled)
            {
                SetUpdateMenuVisible(false);
                lastTrayUpdateText = null;
                lastTrayUpdateState = null;
                lastTrayUpdateVersion = null;
                return;
            }
            SetUpdateMenuVisible(true);

            string state = um.StateName;
            string ver = um.CurrentUpdateVersion ?? "";
            string actionText = "";
            bool actionVisible = true;
            bool actionEnabled = false;
            string actionKey;

            if (state == "checking")
            {
                actionText = "正在检查更新…";
                actionEnabled = false;
            }
            else if (state == "available" || state == "downloading" || state == "verifying")
            {
                int pct = um.CurrentProgress;
                if (pct < 0) pct = 0;
                if (pct > 100) pct = 100;
                actionText = "发现新版本 v" + ver + "（下载中 " + pct + "%）";
                actionEnabled = false;
            }
            else if (state == "ready")
            {
                actionText = "发现新版本 v" + ver + "，点击安装更新";
                actionEnabled = true;
            }
            else if (state == "error" && !string.IsNullOrEmpty(ver))
            {
                actionText = "更新 v" + ver + " 失败，点击重试";
                actionEnabled = true;
            }
            else if (state == "installing")
            {
                actionText = "正在安装更新…";
                actionEnabled = false;
            }
            else
            {
                actionVisible = false;
            }

            // 文案去重日志：downloading 进度变化不刷日志；同一状态+文案只打印一次
            actionKey = actionVisible ? actionText : "";
            string logKey = state == "downloading" || state == "available" || state == "verifying"
                ? "progress"
                : actionKey;
            if (updateActionItem != null)
            {
                try
                {
                    updateActionItem.Visible = actionVisible;
                    if (actionVisible)
                    {
                        updateActionItem.Text = TruncateTrayText(actionText);
                        updateActionItem.Enabled = actionEnabled;
                    }
                }
                catch (Exception) { }
            }
            bool loggingChanged = logKey != lastTrayUpdateText
                || state != lastTrayUpdateState
                || ver != lastTrayUpdateVersion;
            if (loggingChanged)
            {
                if (state == "downloading" || state == "available" || state == "verifying")
                {
                    if (lastTrayUpdateState != state || ver != lastTrayUpdateVersion)
                    {
                        Log.Info("[tray] update item: " + TruncateTrayText(actionText));
                    }
                }
                else if (actionVisible)
                {
                    Log.Info("[tray] update item: " + TruncateTrayText(actionText));
                }
                else if (lastTrayUpdateText != null)
                {
                    // 动态项隐藏时不刷日志（例如 idle / up_to_date）
                }
                lastTrayUpdateText = logKey;
                lastTrayUpdateState = state;
                lastTrayUpdateVersion = ver;
            }

            bool checking = state == "checking";
            bool installing = state == "installing";
            if (checkUpdateItem != null)
            {
                try
                {
                    checkUpdateItem.Text = checking ? "正在检查更新…" : "检查更新";
                    checkUpdateItem.Enabled = !checking && !installing;
                }
                catch (Exception) { }
            }
            if (autoCheckItem != null)
            {
                try
                {
                    autoCheckItem.Checked = um.AutoCheck;
                    autoCheckItem.Enabled = !installing;
                }
                catch (Exception) { }
            }
            if (autoInstallItem != null)
            {
                try
                {
                    autoInstallItem.Checked = um.AutoInstall;
                    autoInstallItem.Enabled = !installing;
                }
                catch (Exception) { }
            }

            // 同步已发送到页面的状态（托盘打开时也保证页面最新）
            if (!updateStatusSent && form != null) PushUpdateStatus();
        }

        private void UpdateBalloons()
        {
            UpdateManager um = updateManager;
            if (um == null || !um.Enabled || tray == null) return;
            string state = um.StateName;
            string ver = um.CurrentUpdateVersion ?? "";
            if (string.IsNullOrEmpty(ver)) return;

            if (state == "available" && !um.AutoInstall && lastAvailableBalloonVersion != ver)
            {
                lastAvailableBalloonVersion = ver;
                ShowUpdateBalloon(6000,
                    "发现新版本 v" + ver + "，正在下载；完成后可点击「立即更新」。");
                Log.Info("[tray] balloon: update available v" + ver);
            }
            if (state == "ready")
            {
                if (um.AutoInstall && lastReadyBalloonVersion != ver)
                {
                    lastReadyBalloonVersion = ver;
                    ShowUpdateBalloon(4000, "正在安装 v" + ver + " 更新，应用将自动重启。");
                    Log.Info("[tray] balloon: update ready v" + ver);
                }
                else if (!um.AutoInstall && lastReadyBalloonVersion != ver && !um.IsInstallRequested)
                {
                    lastReadyBalloonVersion = ver;
                    ShowUpdateBalloon(6000,
                        "v" + ver + " 已下载并校验完成，点击托盘图标或在控制台选择「立即更新」即可安装。");
                    Log.Info("[tray] balloon: update ready v" + ver);
                }
            }
        }

        private void ShowUpdateBalloon(int timeoutMs, string text)
        {
            NotifyIcon t = tray;
            if (t == null) return;
            try
            {
                t.ShowBalloonTip(timeoutMs, APP_TITLE + " · 更新", text, ToolTipIcon.Info);
            }
            catch (Exception ex)
            {
                Log.Info("[tray] balloon failed: " + ex.GetType().Name);
            }
        }

        private void OpenUpdateNotes()
        {
            UpdateManager um = updateManager;
            if (um == null) return;
            if (um.IsMockMode)
            {
                Log.Info("[update] open notes skipped (mock mode)");
                return;
            }
            string url = um.CurrentNotesUrl ?? "";
            Uri uri;
            if (!Uri.TryCreate(url, UriKind.Absolute, out uri) || !UpdateManager.IsAllowedUrl(uri, false, false))
            {
                Log.Info("[update] open notes skipped (invalid url)");
                return;
            }
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                Log.Info("[update] open notes url=" + url);
            }
            catch (Exception ex)
            {
                Log.Info("[update] open notes failed: " + ex.GetType().Name);
            }
        }

        internal void PostBeginInstallUpdate(string version, string msiPath)
        {
            UiPost(delegate { BeginInstallUpdate(version, msiPath); });
        }

        private void BeginInstallUpdate(string version, string msiPath)
        {
            if (isQuitting || exitShatterPending || installStarted) return;
            UpdateManager um = updateManager;
            if (um == null) return;
            if (um.IsMockMode)
            {
                Log.Info("[update] install blocked (mock mode)");
                um.OnInstallBlockedMock();
                return;
            }
            if (string.IsNullOrEmpty(msiPath) || !File.Exists(msiPath))
            {
                Log.Warn("[update] launch installer failed: msi missing");
                um.OnInstallLaunchFailed();
                return;
            }
            installStarted = true;
            um.MarkInstalling();

            // 必须在任何 taskkill 可能发生之前恢复系统光标
            try { CursorManager.Restore("update-install"); } catch (Exception) { }

            string restartExe = exePath;
            try
            {
                string regDir = null;
                using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\MijingXingyi"))
                {
                    if (k != null)
                    {
                        object v = k.GetValue("InstallDir");
                        if (v != null) regDir = v.ToString().Trim();
                    }
                }
                if (!string.IsNullOrEmpty(regDir))
                {
                    string regExe = Path.Combine(regDir, "秘境星仪.exe");
                    if (File.Exists(regExe)) restartExe = regExe;
                }
                else
                {
                    string installedExe = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "Programs", "秘境星仪", "秘境星仪.exe");
                    if (File.Exists(installedExe)) restartExe = installedExe;
                }
            }
            catch (Exception) { }
            string logPath = Path.Combine(um.UpdatesDir, "install.log");
            if (StartInstallerHelper(msiPath, restartExe, version, logPath))
            {
                QuitApp();
            }
            else
            {
                installStarted = false;
                um.OnInstallLaunchFailed();
            }
        }

        private static string QuoteWinArg(string arg)
        {
            if (arg == null) return "\"\"";
            string s = arg.Replace("\"", "\\\"");
            if (s.EndsWith("\\")) s += "\\";
            return "\"" + s + "\"";
        }

        private bool StartInstallerHelper(string msiPath, string restartExePath, string version, string logPath)
        {
            try
            {
                string msi = Path.GetFullPath(msiPath);
                string restartExe = Path.GetFullPath(restartExePath);
                string log = Path.GetFullPath(logPath);
                string ver = version ?? "";

                // 复制自身到更新目录独立运行 --install-update（不占用安装目录文件、无需 cmd.exe 拼接）
                string helperDir = Path.GetDirectoryName(log);
                if (string.IsNullOrEmpty(helperDir)) helperDir = Path.GetTempPath();
                Directory.CreateDirectory(helperDir);
                string helperExe = Path.Combine(helperDir, "updater-helper.exe");
                File.Copy(exePath, helperExe, true);

                string args = "--install-update " + currentPid.ToString()
                    + " " + QuoteWinArg(msi)
                    + " " + QuoteWinArg(restartExe)
                    + " " + QuoteWinArg(ver)
                    + " " + QuoteWinArg(log);

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = helperExe;
                psi.Arguments = args;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                psi.WorkingDirectory = helperDir;
                using (Process p = Process.Start(psi))
                {
                    int pid = 0;
                    try { pid = p.Id; } catch (Exception) { }
                    Log.Info("[update] managed installer helper launched pid=" + pid + " version=" + version
                        + " msi=" + Path.GetFileName(msiPath));
                }
                return true;
            }
            catch (Exception ex)
            {
                Log.Warn("[update] launch installer helper failed: " + ex.GetType().Name + ": " + ex.Message);
                return false;
            }
        }

        private void SyncLoginItemPath()
        {
            if (!IsLoginItemEnabled()) return;
            string expected = QuotePath(exePath);
            string actual = ReadLoginItemValue();
            if (actual == expected) return;
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(RUN_KEY, true))
                {
                    if (k != null) k.SetValue(RUN_VALUE, expected, RegistryValueKind.String);
                }
                Log.Info("[tray] login item path synced exe=" + exePath);
            }
            catch (Exception ex)
            {
                Log.Warn("[tray] login item path sync failed: " + ex.Message);
            }
        }

        // ---- 单实例 ----

        private void OnActivateSignaled(object state, bool timedOut)
        {
            if (timedOut || Exiting) return;
            Log.Info("[single-instance] second launch detected");
            UiPost(delegate
            {
                if (Exiting) return;
                try
                {
                    if (tray != null) tray.ShowBalloonTip(5000, APP_TITLE, BALLOON_TEXT, ToolTipIcon.Info);
                }
                catch (Exception ex)
                {
                    Log.Warn("[single-instance] balloon failed: " + ex.Message);
                }
            });
        }

        // ---- 退出 ----

        private void QuitApp()
        {
            if (isQuitting) return;
            if (exitShatterPending) return;
            Log.Info("[host] quit requested");

            WallpaperForm f = form;
            bool canShatter = attached && !locked && f != null && !f.IsDisposed && !f.IsShutdown && f.IsCoreAlive();
            if (canShatter)
            {
                exitShatterPending = true;
                // 立即隐藏托盘图标与停止输入轮询，让用户感知响应并播放碎屏退出动画
                try { input.Stop("exit-shatter"); } catch (Exception) { }
                try { wheelHook.Stop("exit-shatter"); } catch (Exception) { }
                StopAndDisposeTimer(ref inputTimer);
                StopAndDisposeTimer(ref verifyTimer);
                StopAndDisposeTimer(ref rebuildTimer);
                StopAndDisposeTimer(ref attachTimer);
                StopAndDisposeTimer(ref initRetryTimer);
                StopAndDisposeTimer(ref startupTimer);
                StopAndDisposeTimer(ref fullscreenTimer);
                // 投递 exitShatter 之前恢复系统光标
                CursorManager.Restore("quit-shatter");
                if (tray != null)
                {
                    try { tray.Visible = false; } catch (Exception) { }
                }
                // 先建兜底定时器再投递 exitShatter；3000ms 须大于 app/fx.js 碎屏动画 T_TOTAL=1.66s 并留足余量
                exitFallbackTimer = new Timer();
                exitFallbackTimer.Interval = 3000;
                exitFallbackTimer.Tick += delegate
                {
                    StopAndDisposeTimer(ref exitFallbackTimer);
                    Log.Info("[host] exit shatter fallback timeout reached");
                    FinishQuit();
                };
                exitFallbackTimer.Start();
                if (!PostToPage("{\"type\":\"exitShatter\"}"))
                {
                    Log.Warn("[host] exit shatter message not delivered; finishing quit");
                    FinishQuit();
                    return;
                }
                return;
            }

            FinishQuit();
        }

        private void FinishQuit()
        {
            if (isQuitting) return;
            isQuitting = true;
            CursorManager.Restore("finish-quit");
            StopAndDisposeTimer(ref exitFallbackTimer);
            Cleanup();
            try { ExitThread(); } catch (Exception) { }
        }

        private void Cleanup()
        {
            if (cleanedUp) return;
            cleanedUp = true;

            // 退出清理最早期恢复系统光标（幂等）
            try { CursorManager.Restore("cleanup"); } catch (Exception) { }

            StopAndDisposeTimer(ref verifyTimer);
            StopAndDisposeTimer(ref rebuildTimer);
            StopAndDisposeTimer(ref attachTimer);
            StopAndDisposeTimer(ref initRetryTimer);
            StopAndDisposeTimer(ref inputTimer);
            StopAndDisposeTimer(ref startupTimer);
            StopAndDisposeTimer(ref exitFallbackTimer);
            StopAndDisposeTimer(ref fullscreenTimer);

            try { SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged; } catch (Exception) { }
            try { SystemEvents.SessionSwitch -= OnSessionSwitch; } catch (Exception) { }

            try { input.Stop("quit"); } catch (Exception) { }
            try { wheelHook.Stop("quit"); } catch (Exception) { }

            try { DestroyWallpaperWindow(); } catch (Exception) { }

            UpdateManager um = updateManager;
            updateManager = null;
            if (um != null)
            {
                try { um.Dispose(); } catch (Exception) { }
            }

            if (trayClickTimer != null)
            {
                try { trayClickTimer.Stop(); } catch (Exception) { }
                try { trayClickTimer.Tick -= OnTrayClickTimerTick; } catch (Exception) { }
                try { trayClickTimer.Dispose(); } catch (Exception) { }
                trayClickTimer = null;
            }
            if (tray != null)
            {
                try { tray.Visible = false; } catch (Exception) { }
                try { tray.MouseClick -= OnTrayMouseClick; } catch (Exception) { }
                try { tray.Icon = null; } catch (Exception) { }
                try { tray.Dispose(); } catch (Exception) { }
                tray = null;
            }
            if (trayMenu != null)
            {
                try { trayMenu.Dispose(); } catch (Exception) { }
                trayMenu = null;
                loginMenuItem = null;
                cursorMenuItem = null;
                updateSepTop = null;
                updateActionItem = null;
                checkUpdateItem = null;
                autoCheckItem = null;
                autoInstallItem = null;
                updateSepBottom = null;
            }

            try { if (activateWait != null) activateWait.Unregister(null); } catch (Exception) { }
            activateWait = null;
            try { if (activateEvent != null) activateEvent.Close(); } catch (Exception) { }
            activateEvent = null;

            try { WallpaperHost.RefreshDesktop(); } catch (Exception) { }

            if (appIcon != null && !ReferenceEquals(appIcon, SystemIcons.Application))
            {
                try { appIcon.Dispose(); } catch (Exception) { }
            }
            if (iconStream != null)
            {
                try { iconStream.Dispose(); } catch (Exception) { }
            }
            Log.Info("[host] exit");
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && !cleanedUp)
            {
                isQuitting = true;
                try { Cleanup(); }
                catch (Exception ex) { Log.Error("[host] cleanup exception: " + ex.Message); }
            }
            if (disposing && uiInvoker != null && !uiInvoker.IsDisposed)
            {
                try { uiInvoker.Dispose(); } catch (Exception) { }
            }
            try { base.Dispose(disposing); } catch (Exception) { }
        }
    }
}
