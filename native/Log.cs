// 秘境星仪 — 宿主日志（%LOCALAPPDATA%\MijingXingyi\host.log，超过 512KB 时滚动备份到 host.log.1）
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
        private static string backupPath;
        private static bool initialized;
        private static long currentSize; // 受 Sync 保护：当前日志文件近似字节数，避免每行 FileInfo 查询
        private static StreamWriter writer;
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
                    backupPath = Path.Combine(dir, "host.log.1");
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
                    backupPath = null;
                    currentSize = 0;
                }
                initialized = true;
            }
        }

        private static void CloseWriterLocked()
        {
            if (writer != null)
            {
                try { writer.Flush(); } catch (Exception) { }
                try { writer.Dispose(); } catch (Exception) { }
                writer = null;
            }
        }

        private static bool EnsureWriterLocked()
        {
            if (writer != null) return true;
            if (logPath == null) return false;
            try
            {
                FileStream fs = new FileStream(logPath, FileMode.Append, FileAccess.Write, FileShare.ReadWrite);
                writer = new StreamWriter(fs, Utf8NoBom, 4096);
                writer.AutoFlush = true;
                return true;
            }
            catch (Exception)
            {
                writer = null;
                return false;
            }
        }

        private static void RotateLocked()
        {
            CloseWriterLocked();
            try
            {
                if (logPath != null && File.Exists(logPath))
                {
                    if (backupPath != null)
                    {
                        try
                        {
                            if (File.Exists(backupPath)) File.Delete(backupPath);
                            File.Move(logPath, backupPath);
                        }
                        catch (Exception)
                        {
                            // 若备份文件被占用，退回直接覆盖主日志
                            try { File.WriteAllText(logPath, "", Utf8NoBom); } catch (Exception) { }
                        }
                    }
                }
            }
            catch (Exception)
            {
                // 忽略
            }
            currentSize = 0;
            if (EnsureWriterLocked())
            {
                string reset = FormatLine("INFO", "[log] rotated (>512KB -> host.log.1)") + Environment.NewLine;
                writer.Write(reset);
                currentSize = Utf8NoBom.GetByteCount(reset);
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
                    if (File.Exists(logPath) && new FileInfo(logPath).Length > MAX_LOG_BYTES)
                    {
                        RotateLocked();
                    }
                    else
                    {
                        currentSize = File.Exists(logPath) ? new FileInfo(logPath).Length : 0;
                        EnsureWriterLocked();
                    }
                }
                catch (Exception)
                {
                    // 忽略
                }
            }
        }

        public static void Close()
        {
            lock (Sync)
            {
                CloseWriterLocked();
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
                        RotateLocked();
                    }
                    if (!EnsureWriterLocked()) return;
                    writer.Write(line);
                    currentSize += bytes;
                }
                catch (Exception)
                {
                    CloseWriterLocked();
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
