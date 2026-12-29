// 秘境星仪 — 原生宿主入口（.NET Framework 4.8 / C# 5）
//
// 启动顺序：
//   1. 初始化日志（%LOCALAPPDATA%\MijingXingyi\host.log）
//   2. DPI 感知（系统 DPI 感知 → Screen.Bounds 即物理像素）
//   3. 单实例：Mutex 抢锁失败则向已有实例的激活事件发信号后退出
//   4. 检查 WebView2 Runtime；缺失则提示并可选打开官方下载页
//   5. 运行 HostContext 消息循环（托盘 + 壁纸窗口 + 输入转发 + 自检）
using System;
using System.Diagnostics;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace MijingXingyi
{
    internal static class Program
    {
        internal const string APP_VERSION = "2.3.0";
        private const string APP_TITLE = "秘境星仪";
        private const string MUTEX_NAME = "Local\\MijingXingyi_SingleInstance";
        private const string ACTIVATE_EVENT_NAME = "Local\\MijingXingyi_Activate";
        private const string WEBVIEW2_DOWNLOAD_URL = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
        private const int ACTIVATE_OPEN_RETRY_COUNT = 10;
        private const int ACTIVATE_OPEN_RETRY_DELAY_MS = 100;
        private const string RESTORE_CURSORS_ARG = "--restore-cursors";
        private const string CHECK_UPDATE_ARG = "--check-update";

        // 委托保存为静态字段，避免被 GC 回收导致原生回调失效
        private static EventHandler processExitHandler;
        private static ConsoleCtrlDelegate consoleCtrlHandler;

        [STAThread]
        private static int Main(string[] args)
        {
            Log.Init();

            // 仅恢复系统光标后退出：不启动 UI、不抢 Mutex、不弹窗
            if (HasRestoreCursorsArg(args))
            {
                CursorManager.RestoreHard();
                return 0;
            }

            // 更新检查 CLI：不启动 UI、不抢 Mutex、不读写设置、不下载 MSI，仅输出单行 JSON
            if (HasCheckUpdateArg(args))
            {
                return UpdateManager.RunCheckCli(args);
            }

            bool createdNew;
            bool owned = false;
            bool activateEventHandedToContext = false;
            bool cursorInitialized = false;
            Mutex mutex = null;
            EventWaitHandle activateEvent = null;
            try
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                // 系统 DPI 感知：此后 Screen.Bounds / 光标坐标 / GetSystemMetrics 均为物理像素
                try { NativeMethods.SetProcessDPIAware(); }
                catch (Exception ex) { Log.Warn("[host] SetProcessDPIAware failed: " + ex.Message); }

                // ---- 单实例 ----
                mutex = new Mutex(false, MUTEX_NAME, out createdNew);
                try
                {
                    owned = mutex.WaitOne(0, false);
                }
                catch (AbandonedMutexException)
                {
                    owned = true;
                }
                if (!owned)
                {
                    EventWaitHandle ev = OpenActivateEventWithRetry();
                    if (ev != null)
                    {
                        try
                        {
                            ev.Set();
                            Log.Info("[single-instance] activate signal sent to running instance");
                        }
                        catch (Exception ex)
                        {
                            Log.Warn("[single-instance] failed to signal running instance: " + ex.Message);
                        }
                        finally
                        {
                            try { ev.Close(); } catch (Exception) { }
                        }
                    }
                    return 0;
                }

                // 拿到 Mutex 后立即创建并持有激活事件，消除第二实例在 WebView2 检测期间 OpenExisting 失败的窗口
                try
                {
                    activateEvent = new EventWaitHandle(false, EventResetMode.AutoReset, ACTIVATE_EVENT_NAME);
                }
                catch (Exception ex)
                {
                    Log.Warn("[single-instance] create activate event failed: " + ex.Message);
                    activateEvent = null;
                }

                Log.Info("=== " + APP_TITLE + " v" + APP_VERSION + " host startup === exe=" + ResolveExePath()
                    + " os=" + Environment.OSVersion.VersionString + " clr=" + Environment.Version);

                // ---- WebView2 Runtime 检查 ----
                string runtimeVersion = null;
                try
                {
                    runtimeVersion = CoreWebView2Environment.GetAvailableBrowserVersionString(null);
                    if (string.IsNullOrEmpty(runtimeVersion)) throw new InvalidOperationException("empty runtime version");
                    Log.Info("[host] WebView2 Runtime version=" + runtimeVersion);
                }
                catch (Exception ex)
                {
                    Log.Error("[host] WebView2 Runtime not found: " + ex.Message);
                    DialogResult r = MessageBox.Show(
                        "秘境星仪 需要 Microsoft Edge WebView2 运行时才能运行。\n\n是否打开 Microsoft 官方下载页面进行安装？",
                        APP_TITLE, MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                    if (r == DialogResult.Yes)
                    {
                        try
                        {
                            Process.Start(new ProcessStartInfo(WEBVIEW2_DOWNLOAD_URL) { UseShellExecute = true });
                        }
                        catch (Exception ex2)
                        {
                            Log.Warn("[host] open WebView2 download page failed: " + ex2.Message);
                        }
                    }
                    return 0;
                }

                string extraArgs = Environment.GetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS");
                Log.Info("[host] WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=" + (extraArgs ?? "(unset)"));
                if (Environment.GetEnvironmentVariable("XG_TEST_HOOK") == "1")
                {
                    Log.VerboseEnabled = true;
                    Log.Info("[host] XG_TEST_HOOK=1 verbose logging enabled");
                }

                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += OnThreadException;
                AppDomain.CurrentDomain.UnhandledException += OnUnhandledException;

                // 退出 / 崩溃路径恢复系统光标（ProcessExit 与 ConsoleCtrl 回调需保存委托防 GC）
                try
                {
                    processExitHandler = OnProcessExit;
                    AppDomain.CurrentDomain.ProcessExit += processExitHandler;
                }
                catch (Exception ex)
                {
                    Log.Info("[cursor] register ProcessExit failed: " + ex.Message);
                }
                try
                {
                    consoleCtrlHandler = OnConsoleCtrl;
                    NativeMethods.SetConsoleCtrlHandler(consoleCtrlHandler, true);
                }
                catch (Exception ex)
                {
                    Log.Info("[cursor] register ConsoleCtrlHandler failed: " + ex.Message);
                }

                // 系统光标：WebView2 Runtime 检查通过后、进入消息循环前应用持久化设置
                CursorManager.Initialize();
                cursorInitialized = true;

                using (HostContext ctx = new HostContext(activateEvent))
                {
                    activateEventHandedToContext = true;
                    Application.Run(ctx);
                    // Application.Run 正常返回后、释放 HostContext 前先恢复一次（幂等）
                    CursorManager.Restore("main-exit");
                }
                CursorManager.Restore("main-exit");
                Log.Info("=== host shutdown complete ===");
                return 0;
            }
            catch (Exception ex)
            {
                Log.Error("[host] fatal: " + ex);
                return 1;
            }
            finally
            {
                if (cursorInitialized)
                {
                    try { CursorManager.Restore("main-exit"); } catch (Exception) { }
                }
                if (activateEvent != null && !activateEventHandedToContext)
                {
                    try { activateEvent.Close(); } catch (Exception) { }
                }
                if (mutex != null)
                {
                    if (owned)
                    {
                        try { mutex.ReleaseMutex(); } catch (Exception) { }
                    }
                    try { mutex.Dispose(); } catch (Exception) { }
                }
            }
        }

        // 第二实例：OpenExisting 最多重试 10 次 × 100ms（主实例可能刚拿到 Mutex、事件即将创建）
        private static EventWaitHandle OpenActivateEventWithRetry()
        {
            for (int i = 0; i < ACTIVATE_OPEN_RETRY_COUNT; i++)
            {
                try
                {
                    return EventWaitHandle.OpenExisting(ACTIVATE_EVENT_NAME);
                }
                catch (Exception ex)
                {
                    if (i >= ACTIVATE_OPEN_RETRY_COUNT - 1)
                    {
                        Log.Warn("[single-instance] failed to open activate event after "
                            + ACTIVATE_OPEN_RETRY_COUNT + " attempts: " + ex.Message);
                        return null;
                    }
                    Thread.Sleep(ACTIVATE_OPEN_RETRY_DELAY_MS);
                }
            }
            return null;
        }

        private static string ResolveExePath()
        {
            try { return Process.GetCurrentProcess().MainModule.FileName; }
            catch (Exception) { }
            try { return Application.ExecutablePath; }
            catch (Exception) { }
            return "";
        }

        private static bool HasRestoreCursorsArg(string[] args)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], RESTORE_CURSORS_ARG, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static bool HasCheckUpdateArg(string[] args)
        {
            if (args == null) return false;
            for (int i = 0; i < args.Length; i++)
            {
                if (string.Equals(args[i], CHECK_UPDATE_ARG, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static void OnProcessExit(object sender, EventArgs e)
        {
            CursorManager.RestoreHard();
        }

        private static bool OnConsoleCtrl(uint ctrlType)
        {
            CursorManager.RestoreHard();
            return false; // 继续默认处理
        }

        private static void OnThreadException(object sender, ThreadExceptionEventArgs e)
        {
            CursorManager.Restore("thread-exception");
            Log.Error("[host] unhandled UI exception: " + e.Exception);
        }

        private static void OnUnhandledException(object sender, UnhandledExceptionEventArgs e)
        {
            CursorManager.RestoreHard();
            Log.Error("[host] unhandled exception: " + e.ExceptionObject);
        }
    }
}
