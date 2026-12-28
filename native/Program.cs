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
        private const string APP_VERSION = "2.0.0";
        private const string APP_TITLE = "秘境星仪";
        private const string MUTEX_NAME = "Local\\MijingXingyi_SingleInstance";
        private const string ACTIVATE_EVENT_NAME = "Local\\MijingXingyi_Activate";
        private const string WEBVIEW2_DOWNLOAD_URL = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";
        private const int ACTIVATE_OPEN_RETRY_COUNT = 10;
        private const int ACTIVATE_OPEN_RETRY_DELAY_MS = 100;

        [STAThread]
        private static int Main(string[] args)
        {
            Log.Init();

            bool createdNew;
            bool owned = false;
            bool activateEventHandedToContext = false;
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

                using (HostContext ctx = new HostContext(activateEvent))
                {
                    activateEventHandedToContext = true;
                    Application.Run(ctx);
                }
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

        private static void OnThreadException(object sender, ThreadExceptionEventArgs e)
        {
            Log.Error("[host] unhandled UI exception: " + e.Exception);
        }

        private static void OnUnhandledException(object sender, UnhandledExceptionEventArgs e)
        {
            Log.Error("[host] unhandled exception: " + e.ExceptionObject);
        }
    }
}
