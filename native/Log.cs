// 秘境星仪 — 宿主日志（%LOCALAPPDATA%\MijingXingyi\host.log，超过 512KB 时截断重写）
using System;
using System.IO;
using System.Text;

namespace MijingXingyi
{
    internal static class Log
    {
        private const long MAX_LOG_BYTES = 512 * 1024;
        private static readonly object Sync = new object();
        private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(false);
        private static string logPath;
        private static bool initialized;
        private static long currentSize; // 受 Sync 保护：当前日志文件近似字节数，避免每行 FileInfo 查询
        public static volatile bool VerboseEnabled;

        public static string LogPath
        {
            get { EnsureInit(); return logPath; }
        }

        private static void EnsureInit()
        {
            if (initialized) return;
            lock (Sync)
            {
                if (initialized) return;
                try
                {
                    string dir = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "MijingXingyi");
                    Directory.CreateDirectory(dir);
                    logPath = Path.Combine(dir, "host.log");
                    try
                    {
                        currentSize = File.Exists(logPath) ? new FileInfo(logPath).Length : 0;
                    }
                    catch (Exception)
                    {
                        currentSize = 0;
                    }
                }
                catch (Exception)
                {
                    logPath = null;
                    currentSize = 0;
                }
                initialized = true;
            }
        }

        public static void Init()
        {
            EnsureInit();
            lock (Sync)
            {
                try
                {
                    if (logPath == null) return;
                    // 每次启动追加；超过上限时截断重写
                    if (File.Exists(logPath) && new FileInfo(logPath).Length > MAX_LOG_BYTES)
                    {
                        string reset = FormatLine("INFO", "[log] truncated (>512KB)") + Environment.NewLine;
                        File.WriteAllText(logPath, reset, Utf8NoBom);
                        currentSize = Utf8NoBom.GetByteCount(reset);
                    }
                    else
                    {
                        currentSize = File.Exists(logPath) ? new FileInfo(logPath).Length : 0;
                    }
                }
                catch (Exception)
                {
                    // 忽略
                }
            }
        }

        private static string FormatLine(string level, string message)
        {
            return DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + " [" + level + "] " + message;
        }

        private static void Write(string level, string message)
        {
            EnsureInit();
            lock (Sync)
            {
                try
                {
                    if (logPath == null) return;
                    string line = FormatLine(level, message) + Environment.NewLine;
                    int bytes = Utf8NoBom.GetByteCount(line);
                    if (currentSize > 0 && currentSize + bytes > MAX_LOG_BYTES)
                    {
                        // 运行期超过上限：截断重写（保留截断标记 + 当前行）
                        string reset = FormatLine("INFO", "[log] truncated (>512KB)") + Environment.NewLine + line;
                        File.WriteAllText(logPath, reset, Utf8NoBom);
                        currentSize = Utf8NoBom.GetByteCount(reset);
                        return;
                    }
                    File.AppendAllText(logPath, line, Utf8NoBom);
                    currentSize += bytes;
                }
                catch (Exception)
                {
                    // 日志写入失败不影响主流程
                }
            }
        }

        public static void Info(string message)
        {
            Write("INFO", message);
        }

        public static void Warn(string message)
        {
            Write("WARN", message);
        }

        public static void Error(string message)
        {
            Write("ERROR", message);
        }

        public static void Verbose(string message)
        {
            if (VerboseEnabled) Write("DEBUG", message);
        }
    }
}
