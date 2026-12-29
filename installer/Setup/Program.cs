// 秘境星仪 2.3.0 安装引导程序（Setup Launcher）
//
// 背景：Windows 资源管理器对 .msi 文件固定显示系统通用图标（HKCR\Msi.Package\DefaultIcon =
// msiexec.exe,0，且无 IconHandler），MSI 内的 ARPPRODUCTICON / Icon 表只影响「应用和功能」
// 与快捷方式，无法改变 .msi 文件本身的显示图标。
// 本程序把发行版 MSI 作为嵌入资源编译进带金色应用图标的 EXE：
//   - 双击（无参数）：展示黑金星轨风格 3 步自定义安装引导向导（环境检测 → 安装选项 → 安装进度与上手指南）
//   - /quiet | /qn | /qb | /passive | /norestart：透传给 msiexec，并返回 msiexec 退出码
//   - --extract <目录>：仅释放内嵌 MSI（用于核验），不启动安装
//   - --sha256：输出内嵌 MSI 的 SHA256、字节数与文件名
//   - --help：用法
//
// 编译：scripts\build-setup.ps1（csc.exe，C# 5 语法，.NET Framework 4.x，无第三方依赖）

using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("秘境星仪 安装程序")]
[assembly: AssemblyDescription("秘境星仪 2.5.0 安装引导程序（内嵌 MSI 安装包）")]
[assembly: AssemblyCompany("秘境星仪")]
[assembly: AssemblyProduct("秘境星仪")]
[assembly: AssemblyCopyright("Copyright © 2026 秘境星仪")]
[assembly: AssemblyVersion("2.5.0.0")]
[assembly: AssemblyFileVersion("2.5.0.0")]
[assembly: ComVisible(false)]

namespace MijingXingyi.Setup
{
    internal static class NativeMethods
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool AttachConsole(int dwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        internal static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);

        [DllImport("user32.dll")]
        internal static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        internal static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

        internal const int ATTACH_PARENT_PROCESS = -1;
        internal const uint MB_OK = 0x0;
        internal const uint MB_ICONERROR = 0x10;
        internal const uint MB_ICONWARNING = 0x30;
        internal const uint MB_SETFOREGROUND = 0x10000;
        internal const int WM_NCLBUTTONDOWN = 0xA1;
        internal const int HTCAPTION = 0x2;
    }

    internal static class EnvChecker
    {
        private const string WebView2Guid = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

        internal static bool Is64BitOs()
        {
            return Environment.Is64BitOperatingSystem;
        }

        internal static bool HasDotNet48()
        {
            try
            {
                using (RegistryKey key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full"))
                {
                    if (key == null) return false;
                    object rel = key.GetValue("Release");
                    if (rel == null) return false;
                    int val = Convert.ToInt32(rel);
                    return val >= 528040;
                }
            }
            catch
            {
                return false;
            }
        }

        internal static string GetWebView2Version()
        {
            string[] paths = new string[]
            {
                @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\" + WebView2Guid,
                @"SOFTWARE\Microsoft\EdgeUpdate\Clients\" + WebView2Guid
            };
            RegistryKey[] roots = new RegistryKey[] { Registry.LocalMachine, Registry.CurrentUser };
            for (int r = 0; r < roots.Length; r++)
            {
                for (int p = 0; p < paths.Length; p++)
                {
                    try
                    {
                        using (RegistryKey key = roots[r].OpenSubKey(paths[p]))
                        {
                            if (key == null) continue;
                            object pv = key.GetValue("pv");
                            if (pv != null)
                            {
                                string s = pv.ToString();
                                if (!string.IsNullOrEmpty(s) && s != "0.0.0.0") return s;
                            }
                        }
                    }
                    catch { }
                }
            }
            return null;
        }

        internal static string GetDefaultInstallDir()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\MijingXingyi"))
                {
                    if (key != null)
                    {
                        object v = key.GetValue("InstallDir");
                        if (v != null)
                        {
                            string s = v.ToString().Trim().TrimEnd('\\');
                            if (!string.IsNullOrEmpty(s) && Path.IsPathRooted(s)) return s;
                        }
                    }
                }
            }
            catch { }
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            return Path.Combine(local, "Programs", "秘境星仪");
        }

        internal static string NormalizeInstallDir(string chosenPath)
        {
            if (string.IsNullOrEmpty(chosenPath)) return GetDefaultInstallDir();
            string s = chosenPath.Trim();
            if (s.Length == 0) return GetDefaultInstallDir();
            string full = Path.GetFullPath(s);
            string root = Path.GetPathRoot(full);
            if (!string.Equals(full, root, StringComparison.OrdinalIgnoreCase))
            {
                full = full.TrimEnd('\\', '/');
            }
            if (!full.EndsWith("\\秘境星仪", StringComparison.OrdinalIgnoreCase) &&
                !full.EndsWith("/秘境星仪", StringComparison.OrdinalIgnoreCase))
            {
                full = Path.Combine(full, "秘境星仪");
            }
            return full;
        }

        internal static string FormatMsiDirArg(string dir)
        {
            if (string.IsNullOrEmpty(dir)) return "";
            string clean = dir.Trim().Replace("\"", "");
            if (clean.Length == 0) return "";
            string root = Path.GetPathRoot(clean);
            if (string.Equals(clean, root, StringComparison.OrdinalIgnoreCase))
            {
                if (!clean.EndsWith("\\")) clean += "\\";
                return " INSTALLDIR=\"" + clean + "\\\"";
            }
            clean = clean.TrimEnd('\\', '/');
            return " INSTALLDIR=\"" + clean + "\"";
        }
    }

    internal sealed class StarDot
    {
        public float X;
        public float Y;
        public float R;
        public float Phase;
        public float Alpha;
    }

    internal sealed class SetupWizardForm : Form
    {
        private readonly Color bgDark = Color.FromArgb(9, 9, 14);
        private readonly Color bgLeft = Color.FromArgb(13, 12, 18);
        private readonly Color cardBg = Color.FromArgb(20, 19, 28);
        private readonly Color cardBorder = Color.FromArgb(56, 48, 34);
        private readonly Color goldMain = Color.FromArgb(245, 189, 86);
        private readonly Color goldSoft = Color.FromArgb(255, 226, 153);
        private readonly Color goldBorder = Color.FromArgb(156, 122, 62);
        private readonly Color textPrimary = Color.FromArgb(246, 243, 236);
        private readonly Color textMuted = Color.FromArgb(164, 160, 172);
        private readonly Color okGreen = Color.FromArgb(74, 222, 128);
        private readonly Color warnAmber = Color.FromArgb(251, 191, 36);
        private readonly Color errCoral = Color.FromArgb(248, 113, 113);

        private readonly bool osOk;
        private readonly bool netOk;
        private readonly string wv2Version;
        private string installDir;

        private int currentStep; // 0 = 欢迎与环境, 1 = 安装选项, 2 = 安装进度/完成
        private float stepAnim = 1f;
        private float animTime;
        private bool optLaunch = true;
        private bool optQuickSilent = true;

        private bool installing;
        private bool installFinished;
        private bool installSucceeded;
        private bool rebootRequired;
        private bool waitingMsi;
        private string installStatus = "准备安装...";
        private string installError;
        private float progressValue;
        private float targetProgress;

        // 进程退出码：成功/用户取消为 0；失败为 msiexec 返回码（或 1）；需要重启时为 3010/1641
        public int ExitCode = 0;

        private int hoverTarget = -1; // 0=close, 1=min, 2=primary, 3=secondary, 4=chkLaunch, 5=chkSilent, 6=wv2Link, 7=browseDir
        private System.Windows.Forms.Timer animTimer;
        private StarDot[] stars;
        private Icon appIcon;

        private Rectangle rcClose = new Rectangle(722, 14, 26, 26);
        private Rectangle rcMin = new Rectangle(690, 14, 26, 26);
        private Rectangle rcPrimary = new Rectangle(584, 414, 144, 38);
        private Rectangle rcSecondary = new Rectangle(482, 414, 92, 38);
        private Rectangle rcBrowseDir = new Rectangle(646, 159, 64, 26);
        private Rectangle rcChkLaunch = new Rectangle(286, 276, 442, 38);
        private Rectangle rcChkSilent = new Rectangle(286, 322, 442, 38);
        private Rectangle rcWv2Link = new Rectangle(570, 294, 142, 24);

        public SetupWizardForm()
        {
            osOk = EnvChecker.Is64BitOs();
            netOk = EnvChecker.HasDotNet48();
            wv2Version = EnvChecker.GetWebView2Version();
            installDir = EnvChecker.GetDefaultInstallDir();

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(760, 476);
            BackColor = bgDark;
            DoubleBuffered = true;
            Text = "秘境星仪 安装引导";
            Opacity = 0;

            try
            {
                appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (appIcon != null) Icon = appIcon;
            }
            catch { }

            InitStars();

            animTimer = new System.Windows.Forms.Timer();
            animTimer.Interval = 16;
            animTimer.Tick += OnAnimTick;
            animTimer.Start();
        }

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            // 句柄已创建且窗体尺寸已确定后再设置圆角区域，避免构造期尺寸未定导致错位
            InitRoundedRegion();
        }

        private void InitRoundedRegion()
        {
            int r = 18;
            GraphicsPath path = CreateRoundedRect(new Rectangle(0, 0, Width, Height), r);
            Region = new Region(path);
            path.Dispose();
        }

        private void InitStars()
        {
            Random rnd = new Random(2026);
            stars = new StarDot[38];
            for (int i = 0; i < stars.Length; i++)
            {
                StarDot s = new StarDot();
                s.X = (float)(rnd.NextDouble() * 252);
                s.Y = (float)(rnd.NextDouble() * 476);
                s.R = (float)(0.8 + rnd.NextDouble() * 1.4);
                s.Phase = (float)(rnd.NextDouble() * Math.PI * 2);
                s.Alpha = (float)(0.25 + rnd.NextDouble() * 0.55);
                stars[i] = s;
            }
        }

        private void OnAnimTick(object sender, EventArgs e)
        {
            float dt = animTimer.Interval / 1000f;
            animTime += dt;
            if (Opacity < 1.0)
            {
                Opacity = Math.Min(1.0, Opacity + dt * 5.6);
            }
            if (stepAnim < 1f)
            {
                stepAnim = Math.Min(1f, stepAnim + dt * 5.3f);
            }
            if (installing && progressValue < targetProgress)
            {
                progressValue += (targetProgress - progressValue) * 0.08f;
                if (targetProgress - progressValue < 0.002f) progressValue = targetProgress;
            }
            else if (installing && waitingMsi && progressValue < 0.90f)
            {
                // 等待 msiexec 期间缓慢逼近 0.90，退出后由进度回调跳到 0.94 / 完成页 1.0
                progressValue += (0.90f - progressValue) * 0.012f;
                if (progressValue > 0.899f) progressValue = 0.90f;
            }
            // 非安装且无悬停/过渡动画时降低重绘频率；悬停变化由 OnMouseMove/OnMouseLeave 立即 Invalidate 保证响应
            int desired = (installing || hoverTarget >= 0 || Opacity < 1.0 || stepAnim < 1f) ? 16 : 50;
            if (animTimer.Interval != desired) animTimer.Interval = desired;
            Invalidate();
        }

        private void GoToStep(int step)
        {
            currentStep = step;
            stepAnim = 0f;
            Invalidate();
        }

        private void StartInstall()
        {
            if (installing) return;
            installing = true;
            installFinished = false;
            installSucceeded = false;
            rebootRequired = false;
            waitingMsi = false;
            installError = null;
            ExitCode = 0;
            progressValue = 0.04f;
            targetProgress = 0.22f;
            installStatus = "正在释放内嵌安装包…";
            GoToStep(2);

            bool useSilent = optQuickSilent;
            string targetDir = installDir;
            Thread worker = new Thread(delegate()
            {
                try
                {
                    // 勾选「快速静默安装」→ /qn；未勾选 → /passive（仅 msiexec 进度条，不弹官方交互向导，避免双界面）
                    string switches = (useSilent ? " /qn /norestart" : " /passive /norestart") + EnvChecker.FormatMsiDirArg(targetDir);
                    string errText;
                    int code = Program.RunMsiInstall(switches, delegate(string status, float prog)
                    {
                        SafeUi(delegate()
                        {
                            installStatus = status;
                            targetProgress = prog;
                            waitingMsi = (prog >= 0.72f && prog < 0.94f);
                        });
                    }, out errText);

                    SafeUi(delegate()
                    {
                        installing = false;
                        waitingMsi = false;
                        installFinished = true;
                        if (code == 0 || code == 3010 || code == 1641 || (!useSilent && code == 1602))
                        {
                            installSucceeded = (code != 1602);
                            rebootRequired = (code == 3010 || code == 1641);
                            targetProgress = 1f;
                            progressValue = 1f;
                            if (rebootRequired)
                            {
                                installStatus = "安装已完成，需要重启计算机后生效";
                                ExitCode = code;
                            }
                            else if (installSucceeded)
                            {
                                installStatus = "秘境星仪已成功安装";
                                ExitCode = 0;
                            }
                            else
                            {
                                installStatus = "已取消安装";
                                installError = "安装已由用户取消，可随时重新运行安装。";
                                ExitCode = 0;
                            }
                        }
                        else
                        {
                            installSucceeded = false;
                            targetProgress = progressValue;
                            installStatus = "安装未能完成";
                            installError = string.IsNullOrEmpty(errText)
                                ? ("msiexec 退出码：" + code.ToString())
                                : errText;
                            ExitCode = code;
                        }
                        Invalidate();
                    });
                }
                catch (Exception ex)
                {
                    // 后台线程异常不得逃逸（.NET 4 未处理异常会终止进程），保证 UI 退出「正在部署」状态
                    SafeUi(delegate()
                    {
                        installing = false;
                        waitingMsi = false;
                        installFinished = true;
                        installSucceeded = false;
                        rebootRequired = false;
                        installError = ex.Message;
                        installStatus = "安装未能完成";
                        targetProgress = progressValue;
                        ExitCode = 1;
                        Invalidate();
                    });
                }
            });
            // 前台线程：即使主线程意外离开消息循环，也不会强杀正在 WaitForExit 的 worker 导致 msiexec 残留
            worker.IsBackground = false;
            worker.Start();
        }

        private void SafeUi(MethodInvoker action)
        {
            if (IsDisposed || !IsHandleCreated) return;
            try { BeginInvoke(action); } catch { }
        }

        private bool LaunchInstalledApp()
        {
            string exe = Path.Combine(installDir, "秘境星仪.exe");
            if (!File.Exists(exe))
            {
                NativeMethods.MessageBoxW(Handle,
                    "未找到已安装的程序：\n" + exe + "\n\n请确认安装已完成，或重新运行安装程序。",
                    Program.AppTitle,
                    NativeMethods.MB_OK | NativeMethods.MB_ICONWARNING | NativeMethods.MB_SETFOREGROUND);
                return false;
            }
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(exe);
                psi.WorkingDirectory = installDir;
                psi.UseShellExecute = true;
                Process.Start(psi);
                return true;
            }
            catch (Exception ex)
            {
                NativeMethods.MessageBoxW(Handle,
                    "无法启动 秘境星仪：" + ex.Message,
                    Program.AppTitle,
                    NativeMethods.MB_OK | NativeMethods.MB_ICONWARNING | NativeMethods.MB_SETFOREGROUND);
                return false;
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            base.OnFormClosing(e);
            if (installing)
            {
                // 安装进行中拦截用户关闭（标题栏/Alt+F4/任务栏），避免进程退出强杀 worker 导致 msiexec 与临时目录残留
                if (e.CloseReason == CloseReason.UserClosing)
                {
                    e.Cancel = true;
                    return;
                }
                // 非用户关闭（如系统关机）：退出码不误报为成功
                if (ExitCode == 0) ExitCode = 1;
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            int prev = hoverTarget;
            hoverTarget = HitTest(e.Location);
            Cursor = hoverTarget >= 0 ? Cursors.Hand : Cursors.Default;
            if (prev != hoverTarget) Invalidate();
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (hoverTarget != -1)
            {
                hoverTarget = -1;
                Invalidate();
            }
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left) return;
            int hit = HitTest(e.Location);
            if (hit == -1)
            {
                if (e.Y < 56 || e.X < 252)
                {
                    NativeMethods.ReleaseCapture();
                    NativeMethods.SendMessage(Handle, NativeMethods.WM_NCLBUTTONDOWN, NativeMethods.HTCAPTION, 0);
                }
                return;
            }
            HandleClick(hit);
        }

        private int HitTest(Point p)
        {
            if (rcClose.Contains(p)) return 0;
            if (rcMin.Contains(p)) return 1;
            if (currentStep == 0 && string.IsNullOrEmpty(wv2Version) && rcWv2Link.Contains(p)) return 6;
            if (currentStep == 1)
            {
                if (rcBrowseDir.Contains(p)) return 7;
                if (rcChkLaunch.Contains(p)) return 4;
                if (rcChkSilent.Contains(p)) return 5;
            }
            if (!(currentStep == 2 && installing))
            {
                if (rcPrimary.Contains(p)) return 2;
                if ((currentStep == 1 || (currentStep == 2 && installFinished && !installSucceeded)) && rcSecondary.Contains(p)) return 3;
            }
            return -1;
        }

        private void HandleClick(int hit)
        {
            if (hit == 0)
            {
                if (installing) return;
                Close();
            }
            else if (hit == 1)
            {
                WindowState = FormWindowState.Minimized;
            }
            else if (hit == 6)
            {
                try
                {
                    Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/") { UseShellExecute = true });
                }
                catch { }
            }
            else if (hit == 7)
            {
                ChooseInstallDir();
            }
            else if (hit == 4)
            {
                optLaunch = !optLaunch;
                Invalidate();
            }
            else if (hit == 5)
            {
                optQuickSilent = !optQuickSilent;
                Invalidate();
            }
            else if (hit == 3)
            {
                if (currentStep == 1) GoToStep(0);
                else if (currentStep == 2 && installFinished && !installSucceeded) Close();
            }
            else if (hit == 2)
            {
                if (currentStep == 0) GoToStep(1);
                else if (currentStep == 1) StartInstall();
                else if (currentStep == 2 && installFinished)
                {
                    if (installSucceeded)
                    {
                        if (rebootRequired)
                        {
                            // 需重启生效：不启动应用，直接完成（退出码保留 3010/1641）
                            Close();
                        }
                        else if (!optLaunch || LaunchInstalledApp())
                        {
                            Close();
                        }
                    }
                    else
                    {
                        StartInstall();
                    }
                }
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            // 1. 左侧黑金星仪展示栏
            DrawLeftShowcase(g);

            // 2. 右侧引导内容底色
            using (SolidBrush rightBrush = new SolidBrush(bgDark))
            {
                g.FillRectangle(rightBrush, 252, 0, Width - 252, Height);
            }

            // 分隔细线
            using (LinearGradientBrush sep = new LinearGradientBrush(new Point(252, 0), new Point(252, Height),
                Color.FromArgb(16, 245, 189, 86), Color.FromArgb(72, 245, 189, 86)))
            {
                using (Pen sp = new Pen(sep, 1f))
                {
                    g.DrawLine(sp, 252, 0, 252, Height);
                }
            }

            // 3. 顶部步骤条与窗口按钮
            DrawTopBar(g);

            // 4. 步骤内容（带平滑淡入上移）
            float ease = 1f - (float)Math.Pow(1f - stepAnim, 3.0);
            int yOffset = (int)((1f - ease) * 14f);
            int alpha = (int)(255f * ease);
            g.TranslateTransform(0, yOffset);

            if (currentStep == 0) DrawStepWelcome(g, alpha);
            else if (currentStep == 1) DrawStepOptions(g, alpha);
            else DrawStepProgress(g, alpha);

            g.ResetTransform();

            // 5. 底部操作按钮
            DrawFooterButtons(g);

            // 6. 外框柔和金边
            using (GraphicsPath border = CreateRoundedRect(new Rectangle(0, 0, Width - 1, Height - 1), 18))
            using (Pen bp = new Pen(Color.FromArgb(115, goldBorder), 1.2f))
            {
                g.DrawPath(bp, border);
            }
        }

        private void DrawLeftShowcase(Graphics g)
        {
            Rectangle leftRect = new Rectangle(0, 0, 252, Height);
            using (LinearGradientBrush bg = new LinearGradientBrush(leftRect, Color.FromArgb(16, 14, 22), Color.FromArgb(8, 8, 12), 90f))
            {
                g.FillRectangle(bg, leftRect);
            }

            // 背景星尘微光
            for (int i = 0; i < stars.Length; i++)
            {
                StarDot s = stars[i];
                float tw = 0.55f + 0.45f * (float)Math.Sin(animTime * 1.8f + s.Phase);
                int a = Math.Max(0, Math.Min(255, (int)(s.Alpha * tw * 255)));
                using (SolidBrush sb = new SolidBrush(Color.FromArgb(a, 255, 232, 180)))
                {
                    g.FillEllipse(sb, s.X, s.Y, s.R, s.R);
                }
            }

            float cx = 126f;
            float cy = 196f;

            // 中心径向金晕
            using (GraphicsPath gp = new GraphicsPath())
            {
                gp.AddEllipse(cx - 108, cy - 108, 216, 216);
                using (PathGradientBrush pgb = new PathGradientBrush(gp))
                {
                    pgb.CenterColor = Color.FromArgb(56, 245, 189, 86);
                    pgb.SurroundColors = new Color[] { Color.FromArgb(0, 245, 189, 86) };
                    g.FillPath(pgb, gp);
                }
            }

            // 动态浑天仪星环
            DrawOrbitalRing(g, cx, cy, 82f, 34f, animTime * 14f, Color.FromArgb(150, goldMain), 1.6f);
            DrawOrbitalRing(g, cx, cy, 68f, 44f, -animTime * 19f + 54f, Color.FromArgb(120, goldSoft), 1.3f);
            DrawOrbitalRing(g, cx, cy, 52f, 22f, animTime * 26f + 118f, Color.FromArgb(170, goldMain), 1.2f);

            // 外圈刻度虚线环
            using (Pen dashPen = new Pen(Color.FromArgb(72, goldSoft), 1.1f))
            {
                dashPen.DashPattern = new float[] { 4f, 6f };
                g.DrawEllipse(dashPen, cx - 92, cy - 92, 184, 184);
            }

            // 核心金球
            using (GraphicsPath corePath = new GraphicsPath())
            {
                corePath.AddEllipse(cx - 18, cy - 18, 36, 36);
                using (PathGradientBrush cb = new PathGradientBrush(corePath))
                {
                    cb.CenterColor = Color.FromArgb(255, 252, 234);
                    cb.SurroundColors = new Color[] { Color.FromArgb(200, 148, 52) };
                    g.FillPath(cb, corePath);
                }
            }

            // 标题与版本徽章
            using (Font fTitle = new Font("Microsoft YaHei UI", 17f, FontStyle.Bold))
            using (SolidBrush tb = new SolidBrush(textPrimary))
            using (StringFormat sf = new StringFormat())
            {
                sf.Alignment = StringAlignment.Center;
                g.DrawString("秘境星仪", fTitle, tb, new RectangleF(0, 326, 252, 34), sf);
            }
            using (Font fSub = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular))
            using (SolidBrush sb = new SolidBrush(textMuted))
            using (StringFormat sf = new StringFormat())
            {
                sf.Alignment = StringAlignment.Center;
                g.DrawString("3D 动态桌面壁纸", fSub, sb, new RectangleF(0, 360, 252, 22), sf);
            }

            Rectangle badge = new Rectangle(76, 396, 100, 24);
            using (GraphicsPath bp = CreateRoundedRect(badge, 12))
            using (SolidBrush bb = new SolidBrush(Color.FromArgb(30, 245, 189, 86)))
            using (Pen bpen = new Pen(Color.FromArgb(110, goldMain), 1f))
            using (Font fb = new Font("Segoe UI", 8.5f, FontStyle.Bold))
            using (SolidBrush fbt = new SolidBrush(goldSoft))
            using (StringFormat sf = new StringFormat())
            {
                g.FillPath(bb, bp);
                g.DrawPath(bpen, bp);
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString("v2.5.0 · x64", fb, fbt, badge, sf);
            }
        }

        private void DrawOrbitalRing(Graphics g, float cx, float cy, float rx, float ry, float deg, Color col, float width)
        {
            // GraphicsState 在 .NET Framework 中不实现 IDisposable，用 try/finally 保证变换一定还原
            GraphicsState state = g.Save();
            try
            {
                g.TranslateTransform(cx, cy);
                g.RotateTransform(deg);
                using (Pen p = new Pen(col, width))
                {
                    g.DrawEllipse(p, -rx, -ry, rx * 2, ry * 2);
                }
                float rad = animTime * 1.4f + deg * 0.05f;
                float px = (float)Math.Cos(rad) * rx;
                float py = (float)Math.Sin(rad) * ry;
                using (SolidBrush dot = new SolidBrush(goldSoft))
                {
                    g.FillEllipse(dot, px - 2.6f, py - 2.6f, 5.2f, 5.2f);
                }
            }
            finally
            {
                g.Restore(state);
            }
        }

        private void DrawTopBar(Graphics g)
        {
            string[] labels = new string[] { "1  环境准备", "2  安装选项", "3  部署完成" };
            int x = 286;
            using (Font f = new Font("Microsoft YaHei UI", 8.8f, FontStyle.Bold))
            {
                for (int i = 0; i < labels.Length; i++)
                {
                    bool active = (i == currentStep);
                    bool done = (i < currentStep) || (i == 2 && installFinished && installSucceeded);
                    Color c = active ? goldSoft : (done ? okGreen : Color.FromArgb(118, 114, 128));
                    using (SolidBrush b = new SolidBrush(c))
                    {
                        g.DrawString(labels[i], f, b, x, 20);
                    }
                    int barW = active ? 56 : 36;
                    using (SolidBrush bb = new SolidBrush(active ? goldMain : (done ? okGreen : Color.FromArgb(46, 44, 56))))
                    {
                        g.FillRectangle(bb, x, 42, barW, 2.5f);
                    }
                    x += 96;
                }
            }

            // 最小化 & 关闭按钮
            DrawWinButton(g, rcMin, "—", hoverTarget == 1, false);
            DrawWinButton(g, rcClose, "×", hoverTarget == 0, true);
        }

        private void DrawWinButton(Graphics g, Rectangle rc, string text, bool hovered, bool isClose)
        {
            if (hovered)
            {
                using (GraphicsPath gp = CreateRoundedRect(rc, 6))
                using (SolidBrush hb = new SolidBrush(isClose ? Color.FromArgb(180, 190, 58, 58) : Color.FromArgb(35, 255, 255, 255)))
                {
                    g.FillPath(hb, gp);
                }
            }
            using (Font f = new Font("Segoe UI", 11f, FontStyle.Regular))
            using (SolidBrush b = new SolidBrush(hovered ? Color.White : textMuted))
            using (StringFormat sf = new StringFormat())
            {
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(text, f, b, rc, sf);
            }
        }

        private void DrawStepWelcome(Graphics g, int alpha)
        {
            using (Font fH = new Font("Microsoft YaHei UI", 16f, FontStyle.Bold))
            using (SolidBrush bH = new SolidBrush(Color.FromArgb(alpha, textPrimary)))
            {
                g.DrawString("欢迎安装秘境星仪", fH, bH, 286, 76);
            }
            using (Font fDesc = new Font("Microsoft YaHei UI", 9.6f))
            using (SolidBrush bD = new SolidBrush(Color.FromArgb(alpha, textMuted)))
            {
                g.DrawString("轻量化原生宿主（~1.5 MB），铺满桌面图标下方，零任务栏占用，\n完全离线运行 3D 神圣几何星仪动态壁纸。", fDesc, bD, new RectangleF(286, 114, 442, 46));
            }

            // 环境自检卡片
            DrawCard(g, new Rectangle(286, 174, 442, 168), alpha);
            using (Font fCap = new Font("Microsoft YaHei UI", 8.8f, FontStyle.Bold))
            using (SolidBrush bCap = new SolidBrush(Color.FromArgb(alpha, goldSoft)))
            {
                g.DrawString("系统环境准备检查", fCap, bCap, 304, 190);
            }

            DrawCheckRow(g, 304, 222, "操作系统", osOk ? "Windows x64（已就绪）" : "需要 64 位 Windows 10/11", osOk, alpha);
            DrawCheckRow(g, 304, 256, ".NET Framework", netOk ? "4.8 或更高版本（已就绪）" : "建议安装 .NET Framework 4.8", netOk, alpha);
            bool wv2Ok = !string.IsNullOrEmpty(wv2Version);
            DrawCheckRow(g, 304, 290, "WebView2 运行时", wv2Ok ? ("已检测到 v" + wv2Version) : "未检测到（可前往下载）", wv2Ok, alpha);

            if (!wv2Ok)
            {
                using (Font fl = new Font("Microsoft YaHei UI", 8.5f, FontStyle.Underline))
                using (SolidBrush bl = new SolidBrush(hoverTarget == 6 ? goldSoft : goldMain))
                {
                    g.DrawString("下载 WebView2 ↗", fl, bl, rcWv2Link.X, rcWv2Link.Y);
                }
            }
        }

        private void DrawCheckRow(Graphics g, int x, int y, string label, string status, bool ok, int alpha)
        {
            Color dotCol = ok ? okGreen : warnAmber;
            using (SolidBrush db = new SolidBrush(Color.FromArgb(alpha, dotCol)))
            {
                g.FillEllipse(db, x, y + 5, 8, 8);
            }
            using (Font fl = new Font("Microsoft YaHei UI", 9.2f, FontStyle.Bold))
            using (SolidBrush bl = new SolidBrush(Color.FromArgb(alpha, textPrimary)))
            {
                g.DrawString(label, fl, bl, x + 18, y);
            }
            using (Font fs = new Font("Microsoft YaHei UI", 9f))
            using (SolidBrush bs = new SolidBrush(Color.FromArgb(alpha, ok ? textMuted : warnAmber)))
            {
                g.DrawString(status, fs, bs, x + 150, y);
            }
        }

        private void ChooseInstallDir()
        {
            using (FolderBrowserDialog dlg = new FolderBrowserDialog())
            {
                dlg.Description = "请选择 秘境星仪 的安装目录（若末尾不是“秘境星仪”，将自动创建子目录）";
                dlg.ShowNewFolderButton = true;
                try
                {
                    if (Directory.Exists(installDir))
                    {
                        dlg.SelectedPath = installDir;
                    }
                    else
                    {
                        string parent = Path.GetDirectoryName(installDir);
                        if (!string.IsNullOrEmpty(parent) && Directory.Exists(parent))
                        {
                            dlg.SelectedPath = parent;
                        }
                    }
                }
                catch { }

                if (dlg.ShowDialog(this) == DialogResult.OK && !string.IsNullOrEmpty(dlg.SelectedPath))
                {
                    try
                    {
                        installDir = EnvChecker.NormalizeInstallDir(dlg.SelectedPath);
                        Invalidate();
                    }
                    catch (Exception ex)
                    {
                        NativeMethods.MessageBoxW(Handle,
                            "所选目录无效：" + ex.Message,
                            Program.AppTitle,
                            NativeMethods.MB_OK | NativeMethods.MB_ICONWARNING | NativeMethods.MB_SETFOREGROUND);
                    }
                }
            }
        }

        private void DrawStepOptions(Graphics g, int alpha)
        {
            using (Font fH = new Font("Microsoft YaHei UI", 16f, FontStyle.Bold))
            using (SolidBrush bH = new SolidBrush(Color.FromArgb(alpha, textPrimary)))
            {
                g.DrawString("确认安装选项", fH, bH, 286, 76);
            }
            using (Font fDesc = new Font("Microsoft YaHei UI", 9.5f))
            using (SolidBrush bD = new SolidBrush(Color.FromArgb(alpha, textMuted)))
            {
                g.DrawString("当前用户级安装，无需管理员权限。卸载时可干净移除。", fDesc, bD, 286, 114);
            }

            // 安装摘要卡片
            DrawCard(g, new Rectangle(286, 148, 442, 112), alpha);
            DrawInfoLine(g, 304, 164, "安装目录", installDir, alpha, 248);
            DrawInlineButton(g, rcBrowseDir, "更改…", hoverTarget == 7, alpha);
            DrawInfoLine(g, 304, 196, "安装范围", "仅当前用户（免管理员提权）", alpha, 326);
            DrawInfoLine(g, 304, 228, "快捷方式", "自动创建桌面与开始菜单入口", alpha, 326);

            // 可切换选项卡片
            DrawToggleRow(g, rcChkLaunch, optLaunch, "安装完成后立即启动 秘境星仪", hoverTarget == 4, alpha);
            DrawToggleRow(g, rcChkSilent, optQuickSilent, "快速静默安装（使用当前引导界面进度条）", hoverTarget == 5, alpha);
        }

        private void DrawInlineButton(Graphics g, Rectangle rc, string text, bool hovered, int alpha)
        {
            using (GraphicsPath gp = CreateRoundedRect(rc, 6))
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(hovered ? 48 : 26, 245, 189, 86)))
            using (Pen pen = new Pen(Color.FromArgb(Math.Min(alpha, hovered ? 190 : 120), goldMain), 1f))
            using (Font f = new Font("Microsoft YaHei UI", 8.2f, FontStyle.Bold))
            using (SolidBrush tb = new SolidBrush(Color.FromArgb(alpha, goldSoft)))
            using (StringFormat sf = new StringFormat())
            {
                g.FillPath(bg, gp);
                g.DrawPath(pen, gp);
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(text, f, tb, rc, sf);
            }
        }

        private void DrawInfoLine(Graphics g, int x, int y, string k, string v, int alpha, int maxValWidth)
        {
            using (Font fk = new Font("Microsoft YaHei UI", 8.8f))
            using (SolidBrush bk = new SolidBrush(Color.FromArgb(alpha, textMuted)))
            using (Font fv = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold))
            using (SolidBrush bv = new SolidBrush(Color.FromArgb(alpha, textPrimary)))
            using (StringFormat sf = new StringFormat())
            {
                sf.Trimming = StringTrimming.EllipsisPath;
                sf.FormatFlags = StringFormatFlags.NoWrap;
                g.DrawString(k, fk, bk, x, y);
                g.DrawString(v, fv, bv, new RectangleF(x + 86, y - 1, maxValWidth, 22), sf);
            }
        }

        private void DrawToggleRow(Graphics g, Rectangle rc, bool checkedState, string text, bool hovered, int alpha)
        {
            using (GraphicsPath gp = CreateRoundedRect(rc, 10))
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(hovered ? 32 : 20, hovered ? 245 : 255, hovered ? 189 : 255, hovered ? 86 : 255)))
            using (Pen pen = new Pen(Color.FromArgb(checkedState ? 120 : 48, checkedState ? goldMain : cardBorder), 1f))
            {
                g.FillPath(bg, gp);
                g.DrawPath(pen, gp);
            }

            Rectangle box = new Rectangle(rc.X + 14, rc.Y + 11, 16, 16);
            using (GraphicsPath bp = CreateRoundedRect(box, 4))
            {
                if (checkedState)
                {
                    using (SolidBrush fb = new SolidBrush(Color.FromArgb(alpha, goldMain)))
                    {
                        g.FillPath(fb, bp);
                    }
                    using (Pen cp = new Pen(Color.FromArgb(20, 16, 8), 2f))
                    {
                        g.DrawLines(cp, new Point[] {
                            new Point(box.X + 3, box.Y + 8),
                            new Point(box.X + 6, box.Y + 12),
                            new Point(box.X + 13, box.Y + 4)
                        });
                    }
                }
                else
                {
                    using (Pen op = new Pen(Color.FromArgb(140, textMuted), 1.3f))
                    {
                        g.DrawPath(op, bp);
                    }
                }
            }

            using (Font f = new Font("Microsoft YaHei UI", 9.2f))
            using (SolidBrush tb = new SolidBrush(Color.FromArgb(alpha, textPrimary)))
            {
                g.DrawString(text, f, tb, rc.X + 42, rc.Y + 9);
            }
        }

        private void DrawStepProgress(Graphics g, int alpha)
        {
            string title = installing ? "正在部署秘境星仪..." : (installSucceeded ? (rebootRequired ? "安装已完成（需要重启）" : "安装已完成") : "安装未完成");
            using (Font fH = new Font("Microsoft YaHei UI", 16f, FontStyle.Bold))
            using (SolidBrush bH = new SolidBrush(Color.FromArgb(alpha, installFinished && !installSucceeded ? errCoral : textPrimary)))
            {
                g.DrawString(title, fH, bH, 286, 76);
            }

            using (Font fs = new Font("Microsoft YaHei UI", 9.5f))
            using (SolidBrush bs = new SolidBrush(Color.FromArgb(alpha, textMuted)))
            {
                g.DrawString(installStatus, fs, bs, 286, 114);
            }

            // 进度条
            Rectangle barBg = new Rectangle(286, 152, 442, 10);
            using (GraphicsPath bgp = CreateRoundedRect(barBg, 5))
            using (SolidBrush bb = new SolidBrush(Color.FromArgb(40, 255, 255, 255)))
            {
                g.FillPath(bb, bgp);
            }
            int fillW = Math.Max(8, (int)(barBg.Width * Math.Max(0f, Math.Min(1f, progressValue))));
            Rectangle barFill = new Rectangle(barBg.X, barBg.Y, fillW, barBg.Height);
            using (GraphicsPath fgp = CreateRoundedRect(barFill, 5))
            using (LinearGradientBrush lgb = new LinearGradientBrush(barFill,
                installFinished && !installSucceeded ? errCoral : goldMain,
                installFinished && installSucceeded ? okGreen : goldSoft, 0f))
            {
                g.FillPath(lgb, fgp);
            }

            if (installFinished && installSucceeded && rebootRequired)
            {
                DrawCard(g, new Rectangle(286, 188, 442, 128), alpha);
                using (Font fr = new Font("Microsoft YaHei UI", 9.3f, FontStyle.Bold))
                using (SolidBrush br = new SolidBrush(Color.FromArgb(alpha, goldSoft)))
                {
                    g.DrawString("请重启计算机以完成安装", fr, br, 304, 208);
                }
                using (Font fd = new Font("Microsoft YaHei UI", 9f))
                using (SolidBrush bd = new SolidBrush(Color.FromArgb(alpha, textMuted)))
                {
                    g.DrawString("重启后更改才会完全生效。请保存工作后手动重启，\n再从桌面或开始菜单启动 秘境星仪。", fd, bd, new RectangleF(304, 240, 406, 60));
                }
            }
            else if (installFinished && installSucceeded)
            {
                using (Font fTip = new Font("Microsoft YaHei UI", 9f, FontStyle.Bold))
                using (SolidBrush bTip = new SolidBrush(Color.FromArgb(alpha, goldSoft)))
                {
                    g.DrawString("快速上手指南", fTip, bTip, 286, 188);
                }
                DrawMiniGuideCard(g, new Rectangle(286, 214, 140, 142), "拖动旋转", "按住桌面空白处\n拖动即可旋转\n3D 星仪与法阵", alpha);
                DrawMiniGuideCard(g, new Rectangle(437, 214, 140, 142), "滚轮缩放", "桌面空白滚动滚轮\n缩放视角；点击触发\n主题光纹特效", alpha);
                DrawMiniGuideCard(g, new Rectangle(588, 214, 140, 142), "控制台/托盘", "移至右下角唤起\n控制台；托盘可\n自启或碎屏退出", alpha);
            }
            else if (installFinished && !installSucceeded)
            {
                DrawCard(g, new Rectangle(286, 188, 442, 128), alpha);
                using (Font fe = new Font("Microsoft YaHei UI", 9.3f))
                using (SolidBrush be = new SolidBrush(Color.FromArgb(alpha, textMuted)))
                {
                    g.DrawString(installError ?? "安装过程中出现未知错误，请重试或使用命令行查看日志。", fe, be, new RectangleF(304, 208, 406, 92));
                }
            }
            else
            {
                DrawCard(g, new Rectangle(286, 188, 442, 128), alpha);
                using (Font ft = new Font("Microsoft YaHei UI", 9.2f))
                using (SolidBrush bt = new SolidBrush(Color.FromArgb(alpha, textMuted)))
                {
                    g.DrawString("请稍候，安装完成后会自动创建桌面与开始菜单快捷方式。\n如之前已安装旧版本，将保留您的开机自启设置。", ft, bt, new RectangleF(304, 216, 406, 72));
                }
            }
        }

        private void DrawMiniGuideCard(Graphics g, Rectangle rc, string title, string desc, int alpha)
        {
            DrawCard(g, rc, alpha);
            using (SolidBrush dot = new SolidBrush(Color.FromArgb(alpha, goldMain)))
            {
                g.FillEllipse(dot, rc.X + 14, rc.Y + 18, 7, 7);
            }
            using (Font ft = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold))
            using (SolidBrush bt = new SolidBrush(Color.FromArgb(alpha, textPrimary)))
            {
                g.DrawString(title, ft, bt, rc.X + 28, rc.Y + 13);
            }
            using (Font fd = new Font("Microsoft YaHei UI", 8.5f))
            using (SolidBrush bd = new SolidBrush(Color.FromArgb(alpha, textMuted)))
            {
                g.DrawString(desc, fd, bd, new RectangleF(rc.X + 14, rc.Y + 46, rc.Width - 28, 86));
            }
        }

        private void DrawCard(Graphics g, Rectangle rc, int alpha)
        {
            using (GraphicsPath gp = CreateRoundedRect(rc, 12))
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(alpha, cardBg)))
            using (Pen pen = new Pen(Color.FromArgb(alpha, cardBorder), 1f))
            {
                g.FillPath(bg, gp);
                g.DrawPath(pen, gp);
            }
        }

        private void DrawFooterButtons(Graphics g)
        {
            if (currentStep == 2 && installing) return;

            if (currentStep == 1)
            {
                DrawSecondaryBtn(g, rcSecondary, "上一步", hoverTarget == 3);
            }
            else if (currentStep == 2 && installFinished && !installSucceeded)
            {
                DrawSecondaryBtn(g, rcSecondary, "关闭", hoverTarget == 3);
            }

            string primaryText = "下一步";
            if (currentStep == 1) primaryText = "立即安装";
            else if (currentStep == 2 && installFinished)
            {
                if (installSucceeded) primaryText = rebootRequired ? "完成" : (optLaunch ? "启动并完成" : "完成");
                else primaryText = "重试安装";
            }
            DrawPrimaryBtn(g, rcPrimary, primaryText, hoverTarget == 2);
        }

        private void DrawSecondaryBtn(Graphics g, Rectangle rc, string text, bool hovered)
        {
            using (GraphicsPath gp = CreateRoundedRect(rc, 10))
            using (SolidBrush bg = new SolidBrush(Color.FromArgb(hovered ? 38 : 22, 255, 255, 255)))
            using (Pen pen = new Pen(Color.FromArgb(hovered ? 110 : 54, 255, 255, 255), 1f))
            using (Font f = new Font("Microsoft YaHei UI", 9.5f))
            using (SolidBrush tb = new SolidBrush(hovered ? Color.White : textMuted))
            using (StringFormat sf = new StringFormat())
            {
                g.FillPath(bg, gp);
                g.DrawPath(pen, gp);
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(text, f, tb, rc, sf);
            }
        }

        private void DrawPrimaryBtn(Graphics g, Rectangle rc, string text, bool hovered)
        {
            using (GraphicsPath gp = CreateRoundedRect(rc, 10))
            using (LinearGradientBrush bg = new LinearGradientBrush(rc,
                hovered ? Color.FromArgb(255, 206, 108) : goldMain,
                hovered ? Color.FromArgb(238, 174, 58) : Color.FromArgb(218, 152, 42), 25f))
            using (Pen pen = new Pen(Color.FromArgb(140, 255, 240, 200), 1f))
            using (Font f = new Font("Microsoft YaHei UI", 9.8f, FontStyle.Bold))
            using (SolidBrush tb = new SolidBrush(Color.FromArgb(22, 16, 8)))
            using (StringFormat sf = new StringFormat())
            {
                g.FillPath(bg, gp);
                g.DrawPath(pen, gp);
                sf.Alignment = StringAlignment.Center;
                sf.LineAlignment = StringAlignment.Center;
                g.DrawString(text, f, tb, rc, sf);
            }
        }

        private static GraphicsPath CreateRoundedRect(Rectangle rc, int radius)
        {
            GraphicsPath path = new GraphicsPath();
            int d = radius * 2;
            path.AddArc(rc.X, rc.Y, d, d, 180, 90);
            path.AddArc(rc.Right - d, rc.Y, d, d, 270, 90);
            path.AddArc(rc.Right - d, rc.Bottom - d, d, d, 0, 90);
            path.AddArc(rc.X, rc.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && animTimer != null)
            {
                animTimer.Stop();
                animTimer.Dispose();
                animTimer = null;
            }
            base.Dispose(disposing);
            // 先释放基类（窗体可能仍引用图标句柄），再释放 Icon 对象
            if (disposing && appIcon != null)
            {
                try { appIcon.Dispose(); } catch { }
                appIcon = null;
            }
        }
    }

    internal static class Program
    {
        private const string ResourceName = "MijingXingyiSetup.EmbeddedMsi";
        private const string MsiFileName = "秘境星仪-2.5.0-x64.msi";
        private const string TempMsiFileName = "MijingXingyi-2.5.0-x64.msi";
        internal const string AppTitle = "秘境星仪 安装程序";

        internal delegate void ProgressCallback(string status, float progress);

        [STAThread]
        private static int Main(string[] args)
        {
            bool cli = args.Length > 0;
            if (cli)
            {
                try { NativeMethods.AttachConsole(NativeMethods.ATTACH_PARENT_PROCESS); } catch { }
                try
                {
                    if (Console.IsOutputRedirected) Console.OutputEncoding = new UTF8Encoding(false);
                }
                catch { }
            }

            try
            {
                if (cli)
                {
                    string first = args[0].ToLowerInvariant();
                    if (first == "--help" || first == "-h" || first == "/?")
                    {
                        PrintUsage();
                        return 0;
                    }
                    if (first == "--sha256")
                    {
                        byte[] bytes = ReadEmbeddedMsi();
                        Console.WriteLine(ComputeSha256(bytes) + "  " + bytes.Length.ToString() + "  " + MsiFileName);
                        return 0;
                    }
                    if (first == "--extract")
                    {
                        if (args.Length < 2 || string.IsNullOrEmpty(args[1]))
                        {
                            Console.Error.WriteLine("错误：--extract 需要指定输出目录。");
                            return 2;
                        }
                        string dir = Path.GetFullPath(args[1]);
                        Directory.CreateDirectory(dir);
                        string target = Path.Combine(dir, MsiFileName);
                        WriteEmbeddedMsi(target);
                        Console.WriteLine(target);
                        return 0;
                    }
                    return InstallCli(args);
                }

                // 无参数双击启动：展示黑金星轨 3 步自定义安装引导 UI，返回真实退出码
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                SetupWizardForm form = new SetupWizardForm();
                Application.Run(form);
                return form.ExitCode;
            }
            catch (Exception ex)
            {
                if (cli)
                {
                    Console.Error.WriteLine("错误：" + ex.Message);
                }
                else
                {
                    ShowError("无法启动安装程序：" + ex.Message);
                }
                return 1;
            }
        }

        private static int InstallCli(string[] args)
        {
            StringBuilder switches = new StringBuilder();
            bool silent = false;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i].ToLowerInvariant();
                if (a == "/quiet" || a == "/qn" || a == "/s")
                {
                    switches.Append(" /qn");
                    silent = true;
                }
                else if (a == "/qb")
                {
                    switches.Append(" /qb");
                    silent = true;
                }
                else if (a == "/passive")
                {
                    switches.Append(" /passive");
                }
                else if (a == "/norestart")
                {
                    switches.Append(" /norestart");
                }
                else if (a.StartsWith("installdir=") || a.StartsWith("/dir="))
                {
                    int eq = args[i].IndexOf('=');
                    string val = eq >= 0 ? args[i].Substring(eq + 1).Trim().Trim('"') : "";
                    if (string.IsNullOrEmpty(val) || !Path.IsPathRooted(val))
                    {
                        Console.Error.WriteLine("错误：INSTALLDIR 必须是有效的绝对路径。");
                        return 2;
                    }
                    switches.Append(EnvChecker.FormatMsiDirArg(val));
                }
                else
                {
                    string msg = "不支持的参数：" + args[i] + "（可用参数：/quiet、/passive、/norestart、--extract <目录>、--sha256）";
                    Console.Error.WriteLine(msg);
                    return 2;
                }
            }

            string errText;
            int exitCode = RunMsiInstall(switches.ToString(), null, out errText);
            if (exitCode == 0 || exitCode == 3010 || exitCode == 1641 || exitCode == 1602)
            {
                return silent ? exitCode : 0;
            }
            string failMsg = string.IsNullOrEmpty(errText)
                ? ("安装未完成（msiexec 退出码 " + exitCode.ToString() + "）。")
                : errText;
            Console.Error.WriteLine(failMsg);
            return exitCode;
        }

        internal static int RunMsiInstall(string switches, ProgressCallback onProgress, out string errorMessage)
        {
            errorMessage = null;
            string tempDir = null;
            int exitCode = 1;
            try
            {
                tempDir = Path.Combine(Path.GetTempPath(), "MijingXingyiSetup-" + Guid.NewGuid().ToString("N"));
                Directory.CreateDirectory(tempDir);
                if (onProgress != null) onProgress("正在释放内嵌 MSI 安装包…", 0.25f);
                string msiPath = Path.Combine(tempDir, TempMsiFileName);
                WriteEmbeddedMsi(msiPath);

                string msiexec = Path.Combine(Environment.SystemDirectory, "msiexec.exe");
                if (!File.Exists(msiexec))
                {
                    errorMessage = "未找到 msiexec.exe：" + msiexec;
                    return 1;
                }

                if (onProgress != null) onProgress("正在部署 3D 星仪核心与快捷方式…", 0.72f);
                ProcessStartInfo psi = new ProcessStartInfo(msiexec, "/i \"" + msiPath + "\"" + switches);
                psi.UseShellExecute = false;
                using (Process p = Process.Start(psi))
                {
                    if (p == null)
                    {
                        errorMessage = "无法启动 msiexec.exe。";
                        return 1;
                    }
                    p.WaitForExit();
                    exitCode = p.ExitCode;
                }
                if (onProgress != null) onProgress("正在清理临时文件…", 0.94f);
            }
            catch (Exception ex)
            {
                errorMessage = ex.Message;
                return 1;
            }
            finally
            {
                if (tempDir != null) DeleteDirectoryWithRetry(tempDir);
            }
            return exitCode;
        }

        private static void PrintUsage()
        {
            Console.WriteLine(AppTitle + " 2.5.0");
            Console.WriteLine("用法：");
            Console.WriteLine("  秘境星仪-2.5.0-x64-安装.exe                启动黑金星轨安装引导向导");
            Console.WriteLine("  秘境星仪-2.5.0-x64-安装.exe /quiet         静默安装（透传 msiexec）");
            Console.WriteLine("  秘境星仪-2.5.0-x64-安装.exe /passive       仅进度条安装");
            Console.WriteLine("  秘境星仪-2.5.0-x64-安装.exe /quiet /norestart  静默安装且禁止自动重启");
            Console.WriteLine("  秘境星仪-2.5.0-x64-安装.exe --extract <目录>  仅释放内嵌 MSI，不安装");
            Console.WriteLine("  秘境星仪-2.5.0-x64-安装.exe --sha256       输出内嵌 MSI 的 SHA256");
        }

        private static byte[] ReadEmbeddedMsi()
        {
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(ResourceName))
            {
                if (s == null) throw new InvalidOperationException("内嵌 MSI 资源缺失：" + ResourceName);
                using (MemoryStream ms = new MemoryStream())
                {
                    s.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }

        private static void WriteEmbeddedMsi(string targetPath)
        {
            byte[] bytes = ReadEmbeddedMsi();
            if (bytes.Length == 0) throw new InvalidOperationException("内嵌 MSI 资源为空：" + ResourceName);
            using (FileStream fs = new FileStream(targetPath, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                fs.Write(bytes, 0, bytes.Length);
            }
        }

        private static string ComputeSha256(byte[] bytes)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(bytes);
                StringBuilder sb = new StringBuilder(hash.Length * 2);
                for (int i = 0; i < hash.Length; i++) sb.Append(hash[i].ToString("x2"));
                return sb.ToString();
            }
        }

        private static void DeleteDirectoryWithRetry(string dir)
        {
            for (int attempt = 0; attempt < 10; attempt++)
            {
                try
                {
                    if (Directory.Exists(dir)) Directory.Delete(dir, true);
                    return;
                }
                catch
                {
                    Thread.Sleep(250);
                }
            }
        }

        private static void ShowError(string message)
        {
            try
            {
                NativeMethods.MessageBoxW(IntPtr.Zero, message, AppTitle,
                    NativeMethods.MB_OK | NativeMethods.MB_ICONERROR | NativeMethods.MB_SETFOREGROUND);
            }
            catch { }
        }
    }
}
