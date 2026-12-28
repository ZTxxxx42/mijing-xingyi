// 秘境星仪 — 壁纸窗口（WinForms Form + WebView2 控件）
//
// 负责：创建无边框窗体、初始化 WebView2 环境（用户数据目录、浏览器参数、设置、权限拒绝）、
// 注入文档创建脚本（window.__XG_ENV__ + preload.js 源码）、虚拟主机映射 app.local → app\ 目录、
// 导航安全校验、导航失败重试、进程崩溃上报、消息通道（PostWebMessageAsJson ↔ WebMessageReceived）。
// 窗口挂载拓扑由 WallpaperHost 负责；本类不自己 Show 窗口（由 attach 的 SetWindowPos/ShowWindow 显示）。
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace MijingXingyi
{
    internal class EnvInfo
    {
        public RectI Bounds;
        public RectI WorkArea;

        public string ToJson()
        {
            string b = Bounds != null
                ? "{\"x\":" + Bounds.Left + ",\"y\":" + Bounds.Top + ",\"width\":" + Bounds.Width + ",\"height\":" + Bounds.Height + "}"
                : "null";
            string w = WorkArea != null
                ? "{\"x\":" + WorkArea.Left + ",\"y\":" + WorkArea.Top + ",\"width\":" + WorkArea.Width + ",\"height\":" + WorkArea.Height + "}"
                : "null";
            return "{\"bounds\":" + b + ",\"workArea\":" + w + "}";
        }
    }

    internal class WallpaperForm : Form
    {
        public const string APP_HOST = "app.local";
        public const string APP_URL = "https://app.local/index.html";
        private const string APP_ORIGIN_PREFIX = "https://app.local/";
        private const string APP_ORIGIN = "https://app.local";
        private const string DOWNLOAD_URL = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

        // 固定浏览器参数：壁纸窗口挂在桌面层（被遮挡/失焦/非前台），必须关闭 Chromium 的遮挡节流，
        // 否则动画会被停画。绝不能禁用 GPU / 硬件加速（桌面层依赖 DComp 合成）。
        private const string FIXED_BROWSER_ARGS =
            "--disable-features=CalculateNativeWinOcclusion"
            + " --disable-background-timer-throttling"
            + " --disable-backgrounding-occluded-windows"
            + " --disable-renderer-backgrounding";

        private const int NAV_RETRY_LIMIT = 2;
        private const int NAV_RETRY_DELAY_MS = 1000;

        private readonly string appDir;
        private readonly string preloadSource;
        private EnvInfo env;

        private WebView2 webView;
        private CoreWebView2 core;
        private bool coreAlive;
        private bool shutdown;
        private string scriptId;
        private int navFailCount;
        private Timer navRetryTimer;

        // 供宿主订阅的事件（都在 UI 线程触发）
        public event Action NavigationStarted;
        public event Action NavigationSucceeded;
        public event Action NavigationFailedPermanently;
        public event Action ProcessFailedEvt;
        public event Action<string> PageMessage;

        public WallpaperForm(EnvInfo initialEnv, string appDir, string preloadSource)
        {
            this.env = initialEnv;
            this.appDir = appDir;
            this.preloadSource = preloadSource;

            Text = "秘境星仪";
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            BackColor = Color.FromArgb(5, 5, 8);
            MinimizeBox = false;
            MaximizeBox = false;
            if (initialEnv != null && initialEnv.Bounds != null)
            {
                Bounds = new Rectangle(initialEnv.Bounds.Left, initialEnv.Bounds.Top,
                    initialEnv.Bounds.Width, initialEnv.Bounds.Height);
            }

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            webView.DefaultBackgroundColor = Color.FromArgb(255, 5, 5, 8);
            Controls.Add(webView);

            navRetryTimer = new Timer();
            navRetryTimer.Interval = NAV_RETRY_DELAY_MS;
            navRetryTimer.Tick += OnNavRetryTimerTick;
        }

        public CoreWebView2 Core
        {
            get { return core; }
        }

        public bool IsCoreAlive()
        {
            if (shutdown || core == null || !coreAlive) return false;
            try
            {
                return core.BrowserProcessId != 0;
            }
            catch (Exception)
            {
                return false;
            }
        }

        public bool IsShutdown
        {
            get { return shutdown; }
        }

        public static string BuildAdditionalBrowserArguments()
        {
            string extra = Environment.GetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS");
            if (!string.IsNullOrEmpty(extra)) return FIXED_BROWSER_ARGS + " " + extra;
            return FIXED_BROWSER_ARGS;
        }

        /**
         * 初始化 WebView2 并导航到 app.local。返回 null 表示成功，否则返回错误信息。
         * 必须在 UI 线程调用；内部通过 await 回到 UI 线程继续（WindowsFormsSynchronizationContext）。
         */
        public async Task<string> InitializeAsync(string userDataDir)
        {
            try
            {
                if (shutdown) return "form already shut down";
                // 强制创建窗体与 WebView2 控件的 HWND（不显示窗体；挂载后才由 WallpaperHost 显示）
                IntPtr formHandle = Handle;
                if (formHandle == IntPtr.Zero) return "form handle not created";
                webView.CreateControl();

                CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions();
                options.AdditionalBrowserArguments = BuildAdditionalBrowserArguments();

                CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, userDataDir, options);
                if (shutdown) return "form shut down during environment creation";
                if (environment == null) return "CoreWebView2Environment.CreateAsync returned null";

                await webView.EnsureCoreWebView2Async(environment);
                if (shutdown) return "form shut down during webview initialization";

                CoreWebView2 c = webView.CoreWebView2;
                if (c == null) return "CoreWebView2 is null after initialization";
                core = c;

                ConfigureCore(c);

                // 先注册文档创建脚本并等待完成，再 Navigate（保证页面脚本执行前 window.__XG_ENV__ 与 preload 已就位）
                await InstallDocumentScriptAsync();
                if (shutdown) return "form shut down during script installation";

                c.SetVirtualHostNameToFolderMapping(APP_HOST, appDir, CoreWebView2HostResourceAccessKind.Allow);
                coreAlive = true;
                Log.Info("[web] webview2 ready; navigating " + APP_URL);
                c.Navigate(APP_URL);
                return null;
            }
            catch (Exception ex)
            {
                // 初始化失败：清理半成品状态，由宿主销毁并按退避重试
                try
                {
                    Log.Error("[web] initialization exception: " + ex.GetType().Name + ": " + ex.Message);
                }
                catch (Exception) { }
                UnsubscribeCore();
                core = null;
                coreAlive = false;
                return ex.GetType().Name + ": " + ex.Message;
            }
        }

        private void ConfigureCore(CoreWebView2 c)
        {
            CoreWebView2Settings s = c.Settings;
            s.AreDefaultContextMenusEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsZoomControlEnabled = false;
            try { s.AreBrowserAcceleratorKeysEnabled = false; }
            catch (Exception) { /* 该属性在旧运行时可能不存在 */ }
            s.AreDevToolsEnabled = false; // 先关闭；ProbeCdpAsync 会验证 CDP 输入通道是否仍可用，不可用则置 true
            s.IsWebMessageEnabled = true;

            c.PermissionRequested += OnPermissionRequested;
            c.NavigationStarting += OnNavigationStarting;
            c.NavigationCompleted += OnNavigationCompleted;
            c.NewWindowRequested += OnNewWindowRequested;
            c.ProcessFailed += OnProcessFailed;
            c.WebMessageReceived += OnWebMessageReceived;
        }

        private void UnsubscribeCore()
        {
            CoreWebView2 c = core;
            if (c == null) return;
            try { c.PermissionRequested -= OnPermissionRequested; } catch (Exception) { }
            try { c.NavigationStarting -= OnNavigationStarting; } catch (Exception) { }
            try { c.NavigationCompleted -= OnNavigationCompleted; } catch (Exception) { }
            try { c.NewWindowRequested -= OnNewWindowRequested; } catch (Exception) { }
            try { c.ProcessFailed -= OnProcessFailed; } catch (Exception) { }
            try { c.WebMessageReceived -= OnWebMessageReceived; } catch (Exception) { }
        }

        /**
         * 注入文档创建脚本：window.__XG_ENV__ = {bounds,workArea}; + preload.js 源码。
         * 重复调用时先移除旧的脚本 id，避免多份 preload 叠加。
         */
        private async Task InstallDocumentScriptAsync()
        {
            CoreWebView2 c = core;
            if (c == null) return;
            if (!string.IsNullOrEmpty(scriptId))
            {
                try { c.RemoveScriptToExecuteOnDocumentCreated(scriptId); }
                catch (Exception) { }
                scriptId = null;
            }
            string envJson = env != null ? env.ToJson() : "{\"bounds\":null,\"workArea\":null}";
            string script = "window.__XG_ENV__ = " + envJson + ";\n" + preloadSource + "\n//# sourceURL=xg.preload.js\n";
            scriptId = await c.AddScriptToExecuteOnDocumentCreatedAsync(script);
            Log.Info("[web] document script installed id=" + (scriptId ?? "null") + " len=" + script.Length);
        }

        /** 显示设置变化：更新 env，重新注入文档脚本（下次导航生效），并向当前页面 post env 消息。 */
        public async Task UpdateEnvAsync(EnvInfo newEnv)
        {
            env = newEnv;
            if (shutdown || core == null) return;
            try
            {
                await InstallDocumentScriptAsync();
                if (shutdown || core == null) return;
                string json = "{\"type\":\"env\"," + env.ToJson().Substring(1);
                PostJson(json);
                Log.Info("[web] env updated -> " + env.ToJson());
            }
            catch (Exception ex)
            {
                Log.Warn("[web] update env failed: " + ex.Message);
            }
        }

        /** 向页面发送宿主消息；失败返回 false（窗口正在销毁/崩溃时不抛异常）。 */
        public bool PostJson(string json)
        {
            if (shutdown || core == null || !coreAlive) return false;
            try
            {
                core.PostWebMessageAsJson(json);
                return true;
            }
            catch (Exception)
            {
                return false;
            }
        }

        public void ReloadPage()
        {
            if (shutdown || core == null || !coreAlive) return;
            try
            {
                navFailCount = 0;
                core.Reload();
            }
            catch (Exception ex)
            {
                Log.Warn("[web] reload failed: " + ex.Message);
            }
        }

        public void SetWebViewVisible(bool visible)
        {
            try
            {
                if (webView != null && !webView.IsDisposed) webView.Visible = visible;
            }
            catch (Exception) { }
        }

        /**
         * 探测 CDP 输入通道：Settings.AreDevToolsEnabled=false 时先试调 Browser.getVersion（浏览器级方法，
         * 不依赖页面执行上下文，避免导航未完成时 Runtime.evaluate 误报失败）；
         * 若被拒绝则置 AreDevToolsEnabled=true（输入转发依赖 CallDevToolsProtocolMethodAsync）并重试。
         */
        public async Task<bool> ProbeCdpAsync()
        {
            if (shutdown || core == null) return false;
            CoreWebView2 c = core;
            try
            {
                await c.CallDevToolsProtocolMethodAsync("Browser.getVersion", "{}");
                Log.Info("[web] CDP input channel available with AreDevToolsEnabled=false");
                return true;
            }
            catch (Exception ex)
            {
                Log.Warn("[web] CDP call failed with AreDevToolsEnabled=false: " + BaseMessage(ex));
            }
            try
            {
                if (shutdown || core == null) return false;
                c.Settings.AreDevToolsEnabled = true;
                await c.CallDevToolsProtocolMethodAsync("Browser.getVersion", "{}");
                Log.Info("[web] AreDevToolsEnabled forced true: CDP input forwarding requires devtools protocol");
                return true;
            }
            catch (Exception ex)
            {
                Log.Error("[web] CDP probe failed even with AreDevToolsEnabled=true: " + BaseMessage(ex));
                return false;
            }
        }

        private static string BaseMessage(Exception ex)
        {
            if (ex == null) return "unknown";
            Exception b = ex.GetBaseException();
            if (b == null) b = ex;
            return b.GetType().Name + ": " + b.Message;
        }

        private static bool IsAppUrl(string uri)
        {
            if (string.IsNullOrEmpty(uri)) return false;
            if (uri.Equals(APP_ORIGIN, StringComparison.OrdinalIgnoreCase)) return true;
            return uri.StartsWith(APP_ORIGIN_PREFIX, StringComparison.OrdinalIgnoreCase);
        }

        private static void OpenExternalIfSafe(string uri)
        {
            try
            {
                if (string.IsNullOrEmpty(uri)) return;
                Uri u;
                if (!Uri.TryCreate(uri, UriKind.Absolute, out u)) return;
                if (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps) return;
                Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
            }
            catch (Exception)
            {
                // 忽略外部打开失败
            }
        }

        // ---- CoreWebView2 事件（UI 线程） ----

        private void OnPermissionRequested(object sender, CoreWebView2PermissionRequestedEventArgs e)
        {
            try
            {
                e.State = CoreWebView2PermissionState.Deny;
                e.Handled = true;
            }
            catch (Exception) { }
        }

        private void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (shutdown) return;
            string uri = null;
            try { uri = e.Uri; } catch (Exception) { }
            if (!IsAppUrl(uri))
            {
                try { e.Cancel = true; } catch (Exception) { }
                Log.Warn("[web] blocked navigation: " + (uri ?? "null"));
                OpenExternalIfSafe(uri);
                return;
            }
            Action h = NavigationStarted;
            if (h != null)
            {
                try { h(); } catch (Exception ex) { Log.Error("[web] NavigationStarted handler failed: " + ex.Message); }
            }
        }

        private void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (shutdown) return;
            bool ok = false;
            string status = "";
            try
            {
                if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled)
                {
                    // OnNavigationStarting 主动取消的外部导航：不计失败、不触发整页重载
                    return;
                }
                ok = e.IsSuccess;
                status = e.IsSuccess ? "ok" : (e.WebErrorStatus.ToString() + "/http=" + e.HttpStatusCode);
            }
            catch (Exception) { }
            if (ok)
            {
                navFailCount = 0;
                Log.Info("[web] navigation completed");
                Action h = NavigationSucceeded;
                if (h != null)
                {
                    try { h(); } catch (Exception ex) { Log.Error("[web] NavigationSucceeded handler failed: " + ex.Message); }
                }
                return;
            }
            navFailCount++;
            Log.Warn("[web] navigation failed (" + navFailCount + "/" + NAV_RETRY_LIMIT + "): " + status);
            if (navFailCount <= NAV_RETRY_LIMIT)
            {
                // 1 秒后重试导航（旧版 did-fail-load 逻辑）
                try
                {
                    navRetryTimer.Stop();
                    navRetryTimer.Start();
                }
                catch (Exception) { }
            }
            else
            {
                navFailCount = 0;
                Action h = NavigationFailedPermanently;
                if (h != null)
                {
                    try { h(); } catch (Exception ex) { Log.Error("[web] NavigationFailedPermanently handler failed: " + ex.Message); }
                }
            }
        }

        private void OnNavRetryTimerTick(object sender, EventArgs e)
        {
            try { navRetryTimer.Stop(); } catch (Exception) { }
            if (shutdown || core == null || !coreAlive) return;
            try
            {
                Log.Info("[web] retrying navigation -> " + APP_URL);
                core.Navigate(APP_URL);
            }
            catch (Exception ex)
            {
                Log.Error("[web] retry navigation threw: " + ex.Message);
                Action h = NavigationFailedPermanently;
                if (h != null)
                {
                    try { h(); } catch (Exception) { }
                }
            }
        }

        private void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            try { e.Handled = true; } catch (Exception) { }
            string uri = null;
            try { uri = e.Uri; } catch (Exception) { }
            if (!IsAppUrl(uri))
            {
                Log.Warn("[web] blocked new window: " + (uri ?? "null"));
                OpenExternalIfSafe(uri);
            }
        }

        private void OnProcessFailed(object sender, CoreWebView2ProcessFailedEventArgs e)
        {
            if (shutdown) return;
            string kind = "";
            int exitCode = 0;
            try
            {
                kind = e.ProcessFailedKind.ToString();
                exitCode = e.ExitCode;
            }
            catch (Exception) { }
            coreAlive = false;
            Log.Error("[web] process failed: kind=" + kind + " exitCode=" + exitCode);
            Action h = ProcessFailedEvt;
            if (h != null)
            {
                try { h(); } catch (Exception ex) { Log.Error("[web] ProcessFailedEvt handler failed: " + ex.Message); }
            }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            if (shutdown) return;
            string json = null;
            try { json = e.WebMessageAsJson; } catch (Exception) { }
            if (string.IsNullOrEmpty(json)) return;
            Action<string> h = PageMessage;
            if (h != null)
            {
                try { h(json); } catch (Exception ex) { Log.Error("[web] PageMessage handler failed: " + ex.Message); }
            }
        }

        /** 停止 WebView2/计时器并释放窗体（幂等，可在任意 UI 线程清理路径调用）。 */
        public void ShutdownAndDispose()
        {
            if (!shutdown)
            {
                shutdown = true;
                coreAlive = false;
                try { navRetryTimer.Stop(); } catch (Exception) { }
                try { navRetryTimer.Tick -= OnNavRetryTimerTick; } catch (Exception) { }
                try { navRetryTimer.Dispose(); } catch (Exception) { }
                UnsubscribeCore();
                core = null;
                try
                {
                    if (webView != null && !webView.IsDisposed)
                    {
                        webView.Dispose();
                    }
                }
                catch (Exception) { }
            }
            try
            {
                if (!IsDisposed) Dispose();
            }
            catch (Exception) { }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                shutdown = true;
                coreAlive = false;
                try
                {
                    if (navRetryTimer != null) navRetryTimer.Dispose();
                }
                catch (Exception) { }
            }
            try { base.Dispose(disposing); } catch (Exception) { }
        }
    }
}
