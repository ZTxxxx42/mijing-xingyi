// 秘境星仪 — 系统光标管理（黑曜鎏金光标：内嵌 .cur 资源 + 持久化设置）
//
// 职责：
//   - 持久化：%LOCALAPPDATA%\MijingXingyi\cursor-setting.txt（enabled=1 / enabled=0），缺失默认开启
//   - 应用：把内嵌的 arrow.cur / hand.cur 解压到 %LOCALAPPDATA%\MijingXingyi\cursors\ 后
//     LoadCursorFromFileW + SetSystemCursor 替换 OCR_NORMAL(32512) / OCR_HAND(32649)
//   - 恢复：SystemParametersInfoW(SPI_SETCURSORS) 还原系统默认指针方案
//   - 测试隔离：环境变量 MIJING_TEST_NO_SYSTEM_CURSOR=1 时不触碰真实系统光标、不写持久化
using System;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;

namespace MijingXingyi
{
    internal static class CursorManager
    {
        private const string APP_DIR_NAME = "MijingXingyi";
        private const string SETTING_FILE_NAME = "cursor-setting.txt";
        private const string CURSORS_DIR_NAME = "cursors";
        private const string ARROW_FILE_NAME = "arrow.cur";
        private const string HAND_FILE_NAME = "hand.cur";
        private const string ARROW_RESOURCE_NAME = "mijing.cursor.arrow.cur";
        private const string HAND_RESOURCE_NAME = "mijing.cursor.hand.cur";
        private const string TEST_ENV_NAME = "MIJING_TEST_NO_SYSTEM_CURSOR";
        private const int RESTORE_HARD_LOCK_TIMEOUT_MS = 250;

        private static readonly object Sync = new object();
        private static readonly object HardSync = new object();
        private static volatile bool enabled = true;
        private static bool applied;
        private static bool initialized;

        public static bool Enabled
        {
            get { return enabled; }
        }

        private static string BaseDir
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    APP_DIR_NAME);
            }
        }

        private static string SettingPath
        {
            get { return Path.Combine(BaseDir, SETTING_FILE_NAME); }
        }

        private static string CursorsDir
        {
            get { return Path.Combine(BaseDir, CURSORS_DIR_NAME); }
        }

        // 测试隔离：不触碰真实系统光标、不写持久化文件（--restore-cursors / RestoreHard 除外）
        private static bool IsTestNoSystemCursor()
        {
            try
            {
                return Environment.GetEnvironmentVariable(TEST_ENV_NAME) == "1";
            }
            catch (Exception)
            {
                return false;
            }
        }

        // 启动时调用：读取持久化设置，若开启则应用到系统光标
        public static void Initialize()
        {
            lock (Sync)
            {
                if (initialized) return;
                initialized = true;
                enabled = ReadSetting();
                Log.Info("[cursor] initialized enabled=" + (enabled ? "1" : "0"));
                if (enabled)
                {
                    Apply();
                }
            }
        }

        // 统一开关入口：线程安全；状态未变也确保系统状态一致（幂等）
        public static bool SetEnabled(bool want, string source)
        {
            if (string.IsNullOrEmpty(source)) source = "unknown";
            lock (Sync)
            {
                if (!initialized)
                {
                    initialized = true;
                    enabled = ReadSetting();
                    Log.Info("[cursor] initialized enabled=" + (enabled ? "1" : "0"));
                }
                if (want)
                {
                    Apply();
                }
                else
                {
                    Restore(source);
                }
                enabled = want;
                WriteSetting(enabled);
                Log.Info("[cursor] enabled=" + (enabled ? "1" : "0") + " source=" + source);
                return enabled;
            }
        }

        // 恢复系统默认指针方案（幂等、不抛异常；测试隔离开启时只记录日志）
        public static void Restore(string reason)
        {
            if (string.IsNullOrEmpty(reason)) reason = "unknown";
            try
            {
                lock (Sync)
                {
                    RestoreInternal(reason);
                }
            }
            catch (Exception ex)
            {
                Log.Info("[cursor] restore exception: " + ex.Message);
            }
        }

        // 崩溃 / 关机 / 进程退出线程专用：真实调用 SPI_SETCURSORS，不受测试环境变量限制
        public static void RestoreHard()
        {
            bool locked = false;
            try
            {
                try { locked = Monitor.TryEnter(HardSync, RESTORE_HARD_LOCK_TIMEOUT_MS); }
                catch (Exception) { locked = false; }
                try
                {
                    try
                    {
                        NativeMethods.SystemParametersInfoW(NativeMethods.SPI_SETCURSORS, 0, IntPtr.Zero, 0);
                    }
                    catch (Exception)
                    {
                        // 恢复失败不影响退出流程
                    }
                    applied = false;
                    Log.Info("[cursor] restored reason=hard");
                }
                catch (Exception)
                {
                    // 崩溃 / 关机路径绝不抛出
                }
            }
            catch (Exception)
            {
                // 兜底吞异常
            }
            finally
            {
                if (locked)
                {
                    try { Monitor.Exit(HardSync); } catch (Exception) { }
                }
            }
        }

        private static void RestoreInternal(string reason)
        {
            if (IsTestNoSystemCursor())
            {
                applied = false;
                Log.Info("[cursor] test-mode skip-restore reason=" + reason);
                return;
            }
            bool ok = false;
            try
            {
                ok = NativeMethods.SystemParametersInfoW(NativeMethods.SPI_SETCURSORS, 0, IntPtr.Zero, 0);
            }
            catch (Exception)
            {
                ok = false;
            }
            applied = false;
            Log.Info("[cursor] restored reason=" + reason);
            if (!ok)
            {
                Log.Info("[cursor] restore call returned false reason=" + reason);
            }
        }

        private static void Apply()
        {
            if (IsTestNoSystemCursor())
            {
                applied = true;
                Log.Info("[cursor] test-mode skip-apply enabled=1");
                return;
            }
            bool arrowOk = ExtractAndApply(ARROW_RESOURCE_NAME, ARROW_FILE_NAME, NativeMethods.OCR_NORMAL);
            bool handOk = ExtractAndApply(HAND_RESOURCE_NAME, HAND_FILE_NAME, NativeMethods.OCR_HAND);
            applied = arrowOk || handOk;
            Log.Info("[cursor] apply arrow=" + (arrowOk ? "ok" : "skip") + " hand=" + (handOk ? "ok" : "skip"));
        }

        private static bool ExtractAndApply(string resourceName, string fileName, uint cursorId)
        {
            try
            {
                byte[] data = ReadResource(resourceName);
                if (data == null || data.Length == 0)
                {
                    Log.Info("[cursor] resource missing " + resourceName);
                    return false;
                }

                string target = Path.Combine(CursorsDir, fileName);
                bool needWrite = true;
                try
                {
                    if (File.Exists(target))
                    {
                        FileInfo fi = new FileInfo(target);
                        if (fi.Length == data.Length) needWrite = false;
                    }
                }
                catch (Exception)
                {
                    needWrite = true;
                }

                if (needWrite)
                {
                    if (!WriteAtomic(target, data))
                    {
                        Log.Info("[cursor] write cursor failed " + fileName);
                        return false;
                    }
                }

                IntPtr hcur = NativeMethods.LoadCursorFromFileW(target);
                if (hcur == IntPtr.Zero)
                {
                    Log.Info("[cursor] load cursor failed " + fileName);
                    return false;
                }
                if (!NativeMethods.SetSystemCursor(hcur, cursorId))
                {
                    // SetSystemCursor 失败时不会接管句柄，需要主动释放
                    try { NativeMethods.DestroyCursor(hcur); } catch (Exception) { }
                    Log.Info("[cursor] set system cursor failed " + fileName);
                    return false;
                }
                // SetSystemCursor 成功后会接管并销毁该句柄，无需 DestroyCursor
                return true;
            }
            catch (Exception ex)
            {
                Log.Info("[cursor] apply cursor exception: " + ex.Message);
                return false;
            }
        }

        private static byte[] ReadResource(string resourceName)
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream(resourceName))
                {
                    if (s == null) return null;
                    using (MemoryStream ms = new MemoryStream())
                    {
                        s.CopyTo(ms);
                        return ms.ToArray();
                    }
                }
            }
            catch (Exception)
            {
                return null;
            }
        }

        private static bool ReadSetting()
        {
            bool value = true; // 缺失 / 异常一律默认开启
            try
            {
                string path = SettingPath;
                if (!File.Exists(path)) return value;
                string text = File.ReadAllText(path, Encoding.UTF8);
                if (string.IsNullOrEmpty(text)) return value;
                string[] lines = text.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                for (int i = 0; i < lines.Length; i++)
                {
                    string line = lines[i].Trim();
                    if (line.StartsWith("enabled=", StringComparison.OrdinalIgnoreCase))
                    {
                        string v = line.Substring("enabled=".Length).Trim();
                        if (v == "0" || v.Equals("false", StringComparison.OrdinalIgnoreCase)) return false;
                        if (v == "1" || v.Equals("true", StringComparison.OrdinalIgnoreCase)) return true;
                    }
                }
            }
            catch (Exception)
            {
                // 读取异常降级为默认值
            }
            return value;
        }

        private static void WriteSetting(bool value)
        {
            if (IsTestNoSystemCursor()) return;
            try
            {
                string content = value ? "enabled=1" : "enabled=0";
                if (!WriteAtomic(SettingPath, Encoding.UTF8.GetBytes(content)))
                {
                    Log.Info("[cursor] persist setting skipped");
                }
            }
            catch (Exception ex)
            {
                Log.Info("[cursor] persist setting exception: " + ex.Message);
            }
        }

        // 写临时文件再原子替换，避免半截文件
        private static bool WriteAtomic(string path, byte[] data)
        {
            string tmp = path + ".tmp";
            try
            {
                string dir = Path.GetDirectoryName(path);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                File.WriteAllBytes(tmp, data);
                if (File.Exists(path))
                {
                    try
                    {
                        File.Replace(tmp, path, null);
                    }
                    catch (Exception)
                    {
                        File.Delete(path);
                        File.Move(tmp, path);
                    }
                }
                else
                {
                    File.Move(tmp, path);
                }
                return true;
            }
            catch (Exception)
            {
                try { if (File.Exists(tmp)) File.Delete(tmp); } catch (Exception) { }
                return false;
            }
        }
    }
}
