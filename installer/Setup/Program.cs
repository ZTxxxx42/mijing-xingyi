// 秘境星仪 2.0.0 安装引导程序（Setup Launcher）
//
// 背景：Windows 资源管理器对 .msi 文件固定显示系统通用图标（HKCR\Msi.Package\DefaultIcon =
// msiexec.exe,0，且无 IconHandler），MSI 内的 ARPPRODUCTICON / Icon 表只影响「应用和功能」
// 与快捷方式，无法改变 .msi 文件本身的显示图标。
// 本程序把发行版 MSI 作为嵌入资源编译进带金色应用图标的 EXE：
//   - 双击（无参数）：把内嵌 MSI 释放到临时目录，调用 msiexec /i 显示官方安装向导，结束后清理临时文件
//   - /quiet | /qn | /qb | /passive | /norestart：透传给 msiexec，并返回 msiexec 退出码
//   - --extract <目录>：仅释放内嵌 MSI（用于核验），不启动安装
//   - --sha256：输出内嵌 MSI 的 SHA256、字节数与文件名
//   - --help：用法
//
// 编译：scripts\build-setup.ps1（csc.exe，C# 5 语法，.NET Framework 4.x，无第三方依赖）

using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

[assembly: AssemblyTitle("秘境星仪 安装程序")]
[assembly: AssemblyDescription("秘境星仪 2.0.0 安装引导程序（内嵌 MSI 安装包）")]
[assembly: AssemblyCompany("秘境星仪")]
[assembly: AssemblyProduct("秘境星仪")]
[assembly: AssemblyCopyright("Copyright © 2026 秘境星仪")]
[assembly: AssemblyVersion("2.0.0.0")]
[assembly: AssemblyFileVersion("2.0.0.0")]
[assembly: ComVisible(false)]

namespace MijingXingyi.Setup
{
    internal static class NativeMethods
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool AttachConsole(int dwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        internal static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);

        internal const int ATTACH_PARENT_PROCESS = -1;
        internal const uint MB_OK = 0x0;
        internal const uint MB_ICONERROR = 0x10;
        internal const uint MB_SETFOREGROUND = 0x10000;
    }

    internal static class Program
    {
        private const string ResourceName = "MijingXingyiSetup.EmbeddedMsi";
        private const string MsiFileName = "秘境星仪-2.0.0-x64.msi";
        private const string TempMsiFileName = "MijingXingyi-2.0.0-x64.msi";
        private const string AppTitle = "秘境星仪 安装程序";

        [STAThread]
        private static int Main(string[] args)
        {
            bool cli = args.Length > 0;
            if (cli)
            {
                // WinExe 子系统中附加到父控制台，便于命令行查看 --extract / --sha256 输出
                try { NativeMethods.AttachConsole(NativeMethods.ATTACH_PARENT_PROCESS); } catch { }
                // 输出被重定向（管道/脚本调用）时用 UTF-8，避免中文乱码；交互式控制台沿用系统代码页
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
                }
                return Install(args, cli);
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

        private static int Install(string[] args, bool cli)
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
                else
                {
                    string msg = "不支持的参数：" + args[i] + "（可用参数：/quiet、/passive、/norestart、--extract <目录>、--sha256）";
                    if (cli) Console.Error.WriteLine(msg); else ShowError(msg);
                    return 2;
                }
            }

            string tempDir = Path.Combine(Path.GetTempPath(), "MijingXingyiSetup-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempDir);
            int exitCode = 1;
            try
            {
                string msiPath = Path.Combine(tempDir, TempMsiFileName);
                WriteEmbeddedMsi(msiPath);

                string msiexec = Path.Combine(Environment.SystemDirectory, "msiexec.exe");
                if (!File.Exists(msiexec))
                {
                    throw new FileNotFoundException("未找到 msiexec.exe：" + msiexec);
                }

                ProcessStartInfo psi = new ProcessStartInfo(msiexec, "/i \"" + msiPath + "\"" + switches.ToString());
                psi.UseShellExecute = false;
                using (Process p = Process.Start(psi))
                {
                    if (p == null) throw new InvalidOperationException("无法启动 msiexec.exe。");
                    p.WaitForExit();
                    exitCode = p.ExitCode;
                }
            }
            finally
            {
                DeleteDirectoryWithRetry(tempDir);
            }

            // 0 成功；3010 成功需重启；1641 成功已发起重启；1602 用户取消（不视为错误）
            if (exitCode == 0 || exitCode == 3010 || exitCode == 1641 || exitCode == 1602)
            {
                return silent ? exitCode : 0;
            }

            string failMsg = "安装未完成（msiexec 退出码 " + exitCode.ToString() + "）。";
            if (cli) Console.Error.WriteLine(failMsg); else ShowError(failMsg);
            return exitCode;
        }

        private static void PrintUsage()
        {
            Console.WriteLine(AppTitle + " 2.0.0");
            Console.WriteLine("用法：");
            Console.WriteLine("  秘境星仪-2.0.0-x64-安装.exe                启动图形安装向导");
            Console.WriteLine("  秘境星仪-2.0.0-x64-安装.exe /quiet         静默安装（透传 msiexec）");
            Console.WriteLine("  秘境星仪-2.0.0-x64-安装.exe /passive       仅进度条安装");
            Console.WriteLine("  秘境星仪-2.0.0-x64-安装.exe --extract <目录>  仅释放内嵌 MSI，不安装");
            Console.WriteLine("  秘境星仪-2.0.0-x64-安装.exe --sha256       输出内嵌 MSI 的 SHA256");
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
