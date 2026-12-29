// 秘境星仪 — 自动更新管理（检查 / 校验 / 下载 / 安装委托）
//
// 职责：
//   - 设置持久化：%LOCALAPPDATA%\MijingXingyi\update-setting.txt（autoCheck / autoInstall / lastCheckUtc）
//   - 后台单线程工作队列：启动延迟后自动检查 + 周期检查；手动检查/重试下载/安装请求入队
//   - GitHub Releases API 检查（semver 严格比较防降级、仅纯三段 tag）、资产精确命名、URL 白名单与手动重定向
//   - 先取 SHA256SUMS.txt 校验映射 → 下载 MSI 到 .part → SHA256 校验 → 原子改名 .msi
//   - 状态机与 updateStatus JSON（唯一页面下行消息），经 HostContext.OnUpdateStateChanged 推送
//   - 安装委托：复验 SHA 后经 HostContext.BeginInstallUpdate 启动 cmd 守候并优雅退出
//   - 测试隔离：MIJING_TEST_NO_UPDATE=1 彻底禁用；MIJING_UPDATE_API + MIJING_UPDATE_DIR 进入 mock 模式（禁安装/禁开浏览器）
//   - CLI：--check-update 一次性检查（不建 UI、不抢 Mutex、不写设置、不下载资产）
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace MijingXingyi
{
    internal sealed class Semver
    {
        public int Major;
        public int Minor;
        public int Patch;
        public string[] Pre;   // null 或 1+ 个预发布标识符
        public string Raw;     // 去掉 v 前缀后的原始版本（含预发布/build）
        public string Core;    // "major.minor.patch"
    }

    internal sealed class UpdateManager : IDisposable
    {
        public const string UPDATES_FOLDER = "updates";
        public const string SETTING_FILE = "update-setting.txt";

        private const string API_PATH = "/repos/ZTxxxx42/mijing-xingyi/releases/latest";
        private const string API_URL = "https://api.github.com" + API_PATH;
        private const string REPO_RELEASES_URL = "https://github.com/ZTxxxx42/mijing-xingyi/releases";
        private const string MSI_PREFIX = "MijingXingyi-";
        private const string MSI_SUFFIX = "-x64.msi";
        private const string SUMS_NAME = "SHA256SUMS.txt";
        private const string INSTALL_LOG_NAME = "install.log";
        private const long MAX_MSI_BYTES = 64L * 1024 * 1024;
        private const int MAX_SUMS_BYTES = 64 * 1024;
        private const int MAX_API_BYTES = 2 * 1024 * 1024;
        private const int MAX_REDIRECTS = 4;
        private const int DEFAULT_STARTUP_DELAY_MS = 20000;
        private const int DEFAULT_INTERVAL_MS = 86400000;
        private const int DEFAULT_RETRY_DELAY_MS = 2000;
        private const int MIN_TIMER_MS = 200;
        private const int API_TIMEOUT_MS = 15000;
        private const int DOWNLOAD_HEADER_TIMEOUT_MS = 20000;
        private const int DOWNLOAD_READ_TIMEOUT_MS = 20000;
        private const long DOWNLOAD_TOTAL_TIMEOUT_MS = 5 * 60 * 1000;
        private const int CLI_BUDGET_MS = 18000;
        private const int OP_CHECK = 1;
        private const int OP_DOWNLOAD = 2;
        private const int OP_INSTALL = 3;

        private static readonly Regex SemverRegex = new Regex(
            @"^(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$",
            RegexOptions.CultureInvariant);
        private static readonly Regex Hex64Regex = new Regex(
            "^[0-9a-fA-F]{64}$",
            RegexOptions.CultureInvariant);

        private readonly HostContext host;
        private readonly bool suppressLog;
        private readonly bool cliMode;
        private readonly bool testDisabled;
        private readonly bool mockMode;
        private readonly bool mockDirMissing;
        private readonly string apiBase;
        private readonly string rootDir;
        private readonly string settingPath;
        private readonly string updatesDir;
        private readonly string dirDisplay;
        private readonly int startupDelayMs;
        private readonly int intervalMs;
        private readonly int retryDelayMs;
        private readonly JavaScriptSerializer serializer = new JavaScriptSerializer();
        private readonly object stateLock = new object();
        private readonly object queueLock = new object();
        private readonly object settingsLock = new object();
        private readonly Queue<Op> queue = new Queue<Op>();
        private readonly AutoResetEvent wake = new AutoResetEvent(false);

        private Thread worker;
        private volatile bool disposing;
        private int disposedFlag;
        private int revision;

        // 以下状态字段受 stateLock 保护
        private string state = "idle";
        private string version = "";
        private string tag = "";
        private string notesUrl = "";
        private string assetName = "";
        private string error = "";
        private string errorCode = "";
        private string lastCheckUtc = "";
        private long downloaded;
        private long total;
        private int progress;
        private bool autoCheck = true;
        private bool autoInstall;
        private string expectedSha = "";
        private string msiPath = "";
        private string candidateTag = "";
        private string candidateNotesUrl = "";
        private string candidateAsset = "";
        private string candidateMsiUrl = "";
        private string candidateSumsUrl = "";
        private long candidateDeclaredSize;
        private bool installRequested;
        private string installSource = "";
        private bool installDispatched;
        private bool autoInstallAttempted;
        private bool pendingInstallAfterUnlock;
        private bool scheduleDirty;
        private long nextAutoCheckAt;
        private volatile bool sessionLocked;
        private bool configBad;

        private sealed class Op
        {
            public int Kind;
            public bool Manual;
        }

        private sealed class Outcome
        {
            public bool Cancelled;
            public string Kind;        // up_to_date / available / error / cancelled
            public string LatestDisplay;
            public string Version;
            public string Tag;
            public string NotesUrl;
            public string Asset;
            public string MsiUrl;
            public string SumsUrl;
            public string Sha256;
            public long DeclaredSize;
            public string ErrorCode;
            public long RateLimitDelayMs;
        }

        private sealed class UpdateFailureException : Exception
        {
            public string Code;
            public string StageDetail;
            public UpdateFailureException(string code, string detail) : base(code)
            {
                Code = code;
                StageDetail = detail;
            }
        }

        private sealed class HttpOpenResult
        {
            public HttpWebResponse Response;
            public int Status;
        }

        private sealed class HttpSmallResult
        {
            public int Status;
            public byte[] Body;
            public string RetryAfter;
            public string RateLimitReset;
        }

        public UpdateManager(HostContext host)
        {
            this.host = host;
            serializer.MaxJsonLength = 4 * 1024 * 1024;
            startupDelayMs = ReadIntEnv("MIJING_UPDATE_STARTUP_DELAY_MS", DEFAULT_STARTUP_DELAY_MS, MIN_TIMER_MS);
            intervalMs = ReadIntEnv("MIJING_UPDATE_INTERVAL_MS", DEFAULT_INTERVAL_MS, MIN_TIMER_MS);
            retryDelayMs = ReadIntEnv("MIJING_UPDATE_RETRY_DELAY_MS", DEFAULT_RETRY_DELAY_MS, 0);

            testDisabled = SafeEnv("MIJING_TEST_NO_UPDATE") == "1";
            string apiEnv = SafeEnv("MIJING_UPDATE_API");
            mockMode = apiEnv.Length > 0;
            apiBase = mockMode ? apiEnv.TrimEnd('/') : "";

            string dirEnv = SafeEnv("MIJING_UPDATE_DIR");
            mockDirMissing = mockMode && dirEnv.Length == 0;

            string localApp = "";
            try { localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData); }
            catch (Exception) { }
            if (dirEnv.Length > 0)
            {
                rootDir = dirEnv;
                dirDisplay = "<MIJING_UPDATE_DIR>";
            }
            else
            {
                rootDir = Path.Combine(localApp, "MijingXingyi");
                dirDisplay = "<localappdata>\\MijingXingyi";
            }
            settingPath = Path.Combine(rootDir, SETTING_FILE);
            updatesDir = Path.Combine(rootDir, UPDATES_FOLDER);

            if (testDisabled || mockDirMissing)
            {
                state = "disabled";
                autoCheck = false;
                autoInstall = false;
            }
        }

        private UpdateManager(bool cli) : this(null)
        {
            cliMode = true;
            suppressLog = true;
        }

        // ---- 公共只读属性 ----

        public bool Enabled
        {
            get { return !testDisabled && !mockDirMissing; }
        }

        public bool AutoCheck
        {
            get { lock (stateLock) { return autoCheck; } }
        }

        public bool AutoInstall
        {
            get { lock (stateLock) { return autoInstall; } }
        }

        public string CurrentVersion
        {
            get { return Program.APP_VERSION; }
        }

        public bool IsMockMode
        {
            get { return mockMode; }
        }

        public string UpdatesDir
        {
            get { return updatesDir; }
        }

        public string StateName
        {
            get { lock (stateLock) { return state; } }
        }

        public string CurrentUpdateVersion
        {
            get { lock (stateLock) { return version; } }
        }

        public int CurrentProgress
        {
            get { lock (stateLock) { return progress; } }
        }

        public string CurrentNotesUrl
        {
            get { lock (stateLock) { return notesUrl; } }
        }

        public bool IsInstallRequested
        {
            get { lock (stateLock) { return installRequested; } }
        }

        // ---- 生命周期 ----

        public void Initialize()
        {
            if (testDisabled)
            {
                LogI("[update] disabled (MIJING_TEST_NO_UPDATE=1)");
                return;
            }
            if (mockDirMissing)
            {
                LogI("[update] mock mode requires MIJING_UPDATE_DIR");
                return;
            }
            try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; }
            catch (Exception) { }
            LoadSettings();
            if (mockMode)
            {
                if (!ValidateMockApiBase())
                {
                    LogI("[update] url rejected host=" + SafeHostFromString(apiBase));
                }
                LogI("[update] mock mode api=" + apiBase + " dir=" + dirDisplay + " installBlocked=true");
            }
            LogI("[update] init version=" + CurrentVersion
                + " enabled=true autoCheck=" + (autoCheck ? "true" : "false")
                + " autoInstall=" + (autoInstall ? "true" : "false")
                + " dir=" + dirDisplay);

            if (!PrepareUpdatesDirOnInit())
            {
                lock (stateLock)
                {
                    state = "error";
                    errorCode = "io";
                    error = ErrorTextFor("io");
                }
                LogI("[update] io failed op=mkdir");
            }

            if (autoCheck)
            {
                lock (stateLock)
                {
                    nextAutoCheckAt = NowMs() + startupDelayMs;
                    scheduleDirty = false;
                }
                LogI("[update] startup check scheduled delayMs=" + startupDelayMs);
            }
            else
            {
                LogI("[update] autoCheck=false skip schedule");
            }

            worker = new Thread(WorkerLoop);
            worker.IsBackground = true;
            worker.Name = "mj-update";
            worker.Start();
        }

        public void Dispose()
        {
            if (Interlocked.Exchange(ref disposedFlag, 1) != 0) return;
            disposing = true;
            try { wake.Set(); } catch (Exception) { }
            Thread t = worker;
            if (t != null)
            {
                try { t.Join(200); } catch (Exception) { }
            }
            if (Enabled) LogI("[update] disposed");
        }

        public string StatusJson()
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            lock (stateLock)
            {
                d["type"] = "updateStatus";
                d["state"] = state;
                d["currentVersion"] = CurrentVersion;
                d["version"] = version ?? "";
                d["tag"] = tag ?? "";
                d["notesUrl"] = notesUrl ?? "";
                d["asset"] = assetName ?? "";
                d["progress"] = progress;
                d["downloaded"] = downloaded;
                d["total"] = total;
                d["error"] = error ?? "";
                d["errorCode"] = errorCode ?? "";
                d["autoCheck"] = autoCheck;
                d["autoInstall"] = autoInstall;
                d["lastCheckUtc"] = lastCheckUtc ?? "";
            }
            return serializer.Serialize(d);
        }

        // ---- UI 线程入口：线程安全入队 ----

        public void RequestCheck(bool manual)
        {
            if (!Enabled) return;
            lock (stateLock)
            {
                if (state == "installing") return;
            }
            Interlocked.Increment(ref revision);
            Enqueue(OP_CHECK, manual);
        }

        public void RequestDownload()
        {
            if (!Enabled) return;
            lock (stateLock)
            {
                if (state != "error" && state != "available") return;
                if (string.IsNullOrEmpty(version)) return;
            }
            Enqueue(OP_DOWNLOAD, true);
        }

        public void RequestInstall()
        {
            if (!Enabled) return;
            bool enqueue = false;
            lock (stateLock)
            {
                if (state == "installing") return;
                if (state == "ready")
                {
                    installRequested = true;
                    installSource = "user";
                    enqueue = true;
                }
                else if (state == "available" || state == "downloading" || state == "verifying")
                {
                    installRequested = true;
                    installSource = "user";
                }
                else
                {
                    return;
                }
            }
            if (enqueue) Enqueue(OP_INSTALL, true);
        }

        public void SetAutoCheck(bool value)
        {
            if (!Enabled) return;
            lock (stateLock)
            {
                autoCheck = value;
                scheduleDirty = true;
            }
            LogI("[update] setting autoCheck=" + (value ? "1" : "0"));
            SaveSettings();
            try { wake.Set(); } catch (Exception) { }
            if (host != null) host.NotifyUpdateStateChanged();
        }

        public void SetAutoInstall(bool value)
        {
            if (!Enabled) return;
            bool trigger = false;
            lock (stateLock)
            {
                autoInstall = value;
                if (value)
                {
                    autoInstallAttempted = false;
                    if (state == "ready")
                    {
                        installRequested = true;
                        installSource = "auto";
                        trigger = true;
                    }
                }
            }
            LogI("[update] setting autoInstall=" + (value ? "1" : "0"));
            SaveSettings();
            if (trigger) Enqueue(OP_INSTALL, false);
            if (host != null) host.NotifyUpdateStateChanged();
        }

        public void OnSessionLocked()
        {
            sessionLocked = true;
        }

        public void OnSessionUnlocked()
        {
            sessionLocked = false;
            if (!Enabled) return;
            bool pending = false;
            lock (stateLock)
            {
                if (state == "ready" && (installRequested || pendingInstallAfterUnlock))
                {
                    pending = true;
                    installRequested = true;
                    if (string.IsNullOrEmpty(installSource)) installSource = "auto";
                    pendingInstallAfterUnlock = false;
                }
            }
            if (pending) Enqueue(OP_INSTALL, false);
        }

        // 宿主侧回调：版本校验通过后开始启动守候进程
        public void MarkInstalling()
        {
            lock (stateLock)
            {
                state = "installing";
                error = "";
                errorCode = "";
            }
            NotifyHost();
        }

        public void OnInstallBlockedMock()
        {
            lock (stateLock)
            {
                installRequested = false;
                installDispatched = false;
                pendingInstallAfterUnlock = false;
                installSource = "";
            }
        }

        public void OnInstallLaunchFailed()
        {
            lock (stateLock)
            {
                installDispatched = false;
                installRequested = false;
                pendingInstallAfterUnlock = false;
                autoInstallAttempted = true;
                state = "error";
                errorCode = "launch_failed";
                error = ErrorTextFor("launch_failed");
            }
            NotifyHost();
        }

        // ---- 后台工作线程 ----

        private void WorkerLoop()
        {
            try
            {
                while (!disposing)
                {
                    Op op = null;
                    lock (queueLock)
                    {
                        if (queue.Count > 0) op = queue.Dequeue();
                    }
                    if (op != null)
                    {
                        try
                        {
                            HandleOp(op);
                        }
                        catch (Exception ex)
                        {
                            LogI("[update] worker error: " + ex.GetType().Name);
                        }
                        continue;
                    }
                    long now = NowMs();
                    long next;
                    lock (stateLock)
                    {
                        if (!autoCheck)
                        {
                            nextAutoCheckAt = 0;
                            scheduleDirty = false;
                            next = 0;
                        }
                        else if (scheduleDirty)
                        {
                            scheduleDirty = false;
                            nextAutoCheckAt = now + intervalMs;
                            next = nextAutoCheckAt;
                        }
                        else
                        {
                            next = nextAutoCheckAt;
                        }
                    }
                    if (next > 0 && next <= now)
                    {
                        lock (stateLock) { nextAutoCheckAt = 0; }
                        RunAutoCheck();
                        continue;
                    }
                    int waitMs = 1000;
                    if (next > 0)
                    {
                        long delta = next - now;
                        if (delta < 1) delta = 1;
                        if (delta < waitMs) waitMs = (int)delta;
                    }
                    wake.WaitOne(waitMs);
                }
            }
            catch (Exception ex)
            {
                LogI("[update] worker error: " + ex.GetType().Name);
            }
        }

        private void HandleOp(Op op)
        {
            if (op.Kind == OP_CHECK)
            {
                RunCheckFlow(op.Manual);
            }
            else if (op.Kind == OP_DOWNLOAD)
            {
                RunDownloadRetryFlow();
            }
            else if (op.Kind == OP_INSTALL)
            {
                RunInstallFlow();
            }
        }

        private void RunAutoCheck()
        {
            long rateDelay = 0;
            try
            {
                int rev = CurrentRevision();
                string beforeState;
                string beforeVersion;
                lock (stateLock)
                {
                    if (state == "installing") return;
                    beforeState = state;
                    beforeVersion = version;
                    state = "checking";
                    error = "";
                    errorCode = "";
                    progress = 0;
                    downloaded = 0;
                    total = 0;
                }
                NotifyHost();
                Outcome o = PerformCheck(rev);
                if (o.Cancelled) return;
                rateDelay = o.RateLimitDelayMs;
                ApplyCheckOutcome(o, false, beforeState, beforeVersion, rev);
            }
            catch (Exception ex)
            {
                LogI("[update] worker error: " + ex.GetType().Name);
            }
            finally
            {
                lock (stateLock)
                {
                    if (autoCheck)
                    {
                        long delay = intervalMs;
                        if (rateDelay > 0)
                        {
                            delay = rateDelay < intervalMs ? rateDelay : intervalMs;
                            if (delay < MIN_TIMER_MS) delay = MIN_TIMER_MS;
                        }
                        nextAutoCheckAt = NowMs() + delay;
                    }
                }
            }
        }

        private void RunCheckFlow(bool manual)
        {
            int rev = CurrentRevision();
            string beforeState;
            string beforeVersion;
            lock (stateLock)
            {
                if (state == "installing") return;
                beforeState = state;
                beforeVersion = version;
                state = "checking";
                error = "";
                errorCode = "";
                progress = 0;
                downloaded = 0;
                total = 0;
            }
            NotifyHost();
            Outcome o = PerformCheck(rev);
            if (o.Cancelled) return;
            ApplyCheckOutcome(o, manual, beforeState, beforeVersion, rev);
        }

        private void ApplyCheckOutcome(Outcome o, bool manual, string beforeState, string beforeVersion, int rev)
        {
            if (o.Kind == "available")
            {
                bool versionChanged;
                lock (stateLock)
                {
                    versionChanged = !string.Equals(version, o.Version, StringComparison.Ordinal);
                    state = "available";
                    version = o.Version;
                    tag = o.Tag;
                    notesUrl = o.NotesUrl;
                    assetName = o.Asset;
                    expectedSha = o.Sha256;
                    candidateTag = o.Tag;
                    candidateNotesUrl = o.NotesUrl;
                    candidateAsset = o.Asset;
                    candidateMsiUrl = o.MsiUrl;
                    candidateSumsUrl = o.SumsUrl;
                    candidateDeclaredSize = o.DeclaredSize;
                    msiPath = "";
                    total = o.DeclaredSize;
                    downloaded = 0;
                    progress = 0;
                    error = "";
                    errorCode = "";
                    lastCheckUtc = NowUtcString();
                    if (versionChanged)
                    {
                        installRequested = false;
                        installSource = "";
                        autoInstallAttempted = false;
                        pendingInstallAfterUnlock = false;
                    }
                    installDispatched = false;
                }
                LogI("[update] check ok state=available current=" + CurrentVersion
                    + " latest=" + o.Version + " asset=" + o.Asset);
                SaveSettings();
                NotifyHost();
                if (cliMode) return;
                if (IsCancelled(rev)) return;
                DoDownload(o.Version, o.Tag, o.NotesUrl, o.Asset, o.MsiUrl, o.SumsUrl, o.Sha256, o.DeclaredSize, rev);
                return;
            }
            if (o.Kind == "up_to_date")
            {
                lock (stateLock)
                {
                    state = "up_to_date";
                    version = "";
                    tag = "";
                    notesUrl = "";
                    assetName = "";
                    expectedSha = "";
                    msiPath = "";
                    candidateTag = "";
                    candidateNotesUrl = "";
                    candidateAsset = "";
                    candidateMsiUrl = "";
                    candidateSumsUrl = "";
                    candidateDeclaredSize = 0;
                    total = 0;
                    downloaded = 0;
                    progress = 0;
                    error = "";
                    errorCode = "";
                    lastCheckUtc = NowUtcString();
                    installRequested = false;
                    installSource = "";
                    autoInstallAttempted = false;
                    pendingInstallAfterUnlock = false;
                    installDispatched = false;
                }
                LogI("[update] check ok state=up_to_date current=" + CurrentVersion + " latest=" + o.LatestDisplay);
                CleanPackageFiles();
                SaveSettings();
                NotifyHost();
                return;
            }
            ApplyCheckFailure(o, manual, beforeState, beforeVersion);
        }

        private void ApplyCheckFailure(Outcome o, bool manual, string beforeState, string beforeVersion)
        {
            lock (stateLock)
            {
                if (!string.IsNullOrEmpty(o.Version))
                {
                    version = o.Version;
                    if (!string.IsNullOrEmpty(o.Tag)) tag = o.Tag;
                    if (!string.IsNullOrEmpty(o.NotesUrl)) notesUrl = o.NotesUrl;
                    if (!string.IsNullOrEmpty(o.Asset)) assetName = o.Asset;
                    if (!string.IsNullOrEmpty(o.Sha256)) expectedSha = o.Sha256;
                    candidateTag = tag;
                    candidateNotesUrl = notesUrl;
                    candidateAsset = assetName;
                    if (!string.IsNullOrEmpty(o.MsiUrl)) candidateMsiUrl = o.MsiUrl;
                    if (!string.IsNullOrEmpty(o.SumsUrl)) candidateSumsUrl = o.SumsUrl;
                    if (o.DeclaredSize > 0) candidateDeclaredSize = o.DeclaredSize;
                }
                if (manual)
                {
                    state = "error";
                    errorCode = o.ErrorCode;
                    error = ErrorTextFor(o.ErrorCode);
                    progress = 0;
                    downloaded = 0;
                }
                else
                {
                    error = "";
                    errorCode = "";
                    progress = 0;
                    downloaded = 0;
                    if (beforeState == "ready" && !string.IsNullOrEmpty(msiPath) && File.Exists(msiPath)) state = "ready";
                    else if (beforeState == "up_to_date") state = "up_to_date";
                    else state = "idle";
                }
                lastCheckUtc = NowUtcString();
            }
            SaveSettings();
            NotifyHost();
        }

        private void FailDownload(string code, long declaredSize, string ver)
        {
            lock (stateLock)
            {
                state = "error";
                errorCode = code;
                error = ErrorTextFor(code);
                progress = 0;
                downloaded = 0;
                if (total <= 0 && declaredSize > 0) total = declaredSize;
                if (!string.IsNullOrEmpty(ver) && string.IsNullOrEmpty(version)) version = ver;
            }
            NotifyHost();
        }

        // ---- 检查 ----

        private Outcome PerformCheck(int rev)
        {
            if (configBad)
            {
                LogI("[update] url rejected host=" + SafeHostFromString(apiBase));
                return ErrorOutcome("url_not_allowed");
            }
            string apiUrl = mockMode ? (apiBase + API_PATH) : API_URL;
            Uri apiUri;
            if (!TryParseUri(apiUrl, out apiUri))
            {
                LogI("[update] url rejected host=invalid");
                return ErrorOutcome("url_not_allowed");
            }
            if (mockMode && !IsLoopbackUri(apiUri))
            {
                LogI("[update] url rejected host=" + SafeHost(apiUri));
                return ErrorOutcome("url_not_allowed");
            }
            if (!IsAllowedUrl(apiUri, mockMode, true))
            {
                LogI("[update] url rejected host=" + SafeHost(apiUri));
                return ErrorOutcome("url_not_allowed");
            }
            LogI("[update] check url=" + apiUrl);

            long deadline = cliMode ? NowMs() + CLI_BUDGET_MS : 0;
            HttpSmallResult res;
            try
            {
                res = HttpGetBytes(apiUri, "application/vnd.github+json", true, MAX_API_BYTES,
                    API_TIMEOUT_MS, API_TIMEOUT_MS, 2, deadline, rev);
            }
            catch (UpdateFailureException ex)
            {
                return CheckFailureFromException(ex, "check");
            }
            if (IsCancelled(rev) || res == null) return CancelledOutcome();

            if (res.Status == 404)
            {
                Outcome up404 = new Outcome();
                up404.Kind = "up_to_date";
                up404.LatestDisplay = "none";
                return up404;
            }
            if (res.Status == 403 || res.Status == 429)
            {
                if (!mockMode)
                {
                    Outcome webFallback = TryCheckViaWebRedirect(rev, deadline);
                    if (webFallback != null) return webFallback;
                }
                long retryAfterSec;
                long delayMs = ComputeRateLimitDelayMs(res, out retryAfterSec);
                LogI("[update] rate limited retryAfterSec=" + retryAfterSec);
                Outcome rate = ErrorOutcome("rate_limited");
                rate.RateLimitDelayMs = delayMs;
                return rate;
            }
            if (res.Status != 200)
            {
                LogI("[update] http status=" + res.Status + " api=check");
                return ErrorOutcome("http");
            }

            string text = "";
            try { text = Encoding.UTF8.GetString(res.Body); }
            catch (Exception) { text = ""; }
            if (text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            Dictionary<string, object> root = null;
            try { root = serializer.DeserializeObject(text) as Dictionary<string, object>; }
            catch (Exception) { root = null; }
            if (root == null)
            {
                LogI("[update] parse failed field=json");
                return ErrorOutcome("parse");
            }

            object oo;
            if (root.TryGetValue("draft", out oo) && oo is bool && (bool)oo)
            {
                Outcome upDraft = new Outcome();
                upDraft.Kind = "up_to_date";
                upDraft.LatestDisplay = "draft";
                return upDraft;
            }
            if (root.TryGetValue("prerelease", out oo) && oo is bool && (bool)oo)
            {
                Outcome upPre = new Outcome();
                upPre.Kind = "up_to_date";
                upPre.LatestDisplay = "prerelease";
                return upPre;
            }
            if (!root.TryGetValue("tag_name", out oo) || !(oo is string))
            {
                LogI("[update] parse failed field=tag_name");
                return ErrorOutcome("parse");
            }
            string tagName = ((string)oo).Trim();
            Semver cand;
            if (!TryParseSemver(tagName, out cand))
            {
                LogI("[update] parse failed field=tag_name");
                return ErrorOutcome("parse");
            }
            Outcome up = new Outcome();
            up.Kind = "up_to_date";
            up.LatestDisplay = cand.Raw;
            // 发布 tag 仅接受纯三段数字（拒绝 prerelease/build）
            if (cand.Pre != null || !string.Equals(cand.Raw, cand.Core, StringComparison.Ordinal))
            {
                return up;
            }
            Semver cur;
            if (!TryParseSemver(CurrentVersion, out cur))
            {
                return up;
            }
            if (CompareSemver(cand, cur) <= 0)
            {
                return up;
            }

            string core = cand.Core;
            string expectedMsi = MSI_PREFIX + core + MSI_SUFFIX;
            string notes = ResolveNotesUrl(root, tagName);
            string msiUrl = null;
            string sumsUrl = null;
            long declaredSize = 0;
            int msiCount = 0;
            int sumsCount = 0;
            string sizeBadDetail = null;
            object assetsObj;
            if (root.TryGetValue("assets", out assetsObj))
            {
                object[] arr = assetsObj as object[];
                if (arr != null)
                {
                    for (int i = 0; i < arr.Length; i++)
                    {
                        Dictionary<string, object> ad = arr[i] as Dictionary<string, object>;
                        if (ad == null) continue;
                        object no, uo;
                        if (!ad.TryGetValue("name", out no) || !(no is string)) continue;
                        if (!ad.TryGetValue("browser_download_url", out uo) || !(uo is string)) continue;
                        string aname = (string)no;
                        string aurl = (string)uo;
                        if (IsAssetNameValid(aname, core))
                        {
                            msiCount++;
                            msiUrl = aurl;
                            object so;
                            if (ad.TryGetValue("size", out so) && so != null)
                            {
                                long sz;
                                if (!TryToInt64(so, out sz) || sz <= 0 || sz > MAX_MSI_BYTES)
                                {
                                    sizeBadDetail = "expected=" + MAX_MSI_BYTES + " actual=" + so.ToString();
                                }
                                else
                                {
                                    declaredSize = sz;
                                }
                            }
                        }
                        else if (string.Equals(aname, SUMS_NAME, StringComparison.Ordinal))
                        {
                            sumsCount++;
                            sumsUrl = aurl;
                        }
                    }
                }
            }
            if (msiCount != 1)
            {
                LogI("[update] asset missing expected=" + expectedMsi);
                Outcome e0 = ErrorOutcome("asset_missing");
                AttachCandidate(e0, core, tagName, notes, expectedMsi, "", "", 0);
                return e0;
            }
            if (sumsCount != 1)
            {
                LogI("[update] asset missing expected=" + SUMS_NAME);
                Outcome e1 = ErrorOutcome("asset_missing");
                AttachCandidate(e1, core, tagName, notes, expectedMsi, "", "", 0);
                return e1;
            }
            if (sizeBadDetail != null)
            {
                LogI("[update] size mismatch " + sizeBadDetail);
                Outcome e2 = ErrorOutcome("size_mismatch");
                AttachCandidate(e2, core, tagName, notes, expectedMsi, msiUrl ?? "", sumsUrl ?? "", 0);
                return e2;
            }
            Uri msiUri, sumsUri;
            if (!TryParseUri(msiUrl, out msiUri) || !IsAllowedUrl(msiUri, mockMode, false))
            {
                LogI("[update] url rejected host=" + SafeHostFromString(msiUrl));
                Outcome e3 = ErrorOutcome("url_not_allowed");
                AttachCandidate(e3, core, tagName, notes, expectedMsi, "", "", 0);
                return e3;
            }
            if (!TryParseUri(sumsUrl, out sumsUri) || !IsAllowedUrl(sumsUri, mockMode, false))
            {
                LogI("[update] url rejected host=" + SafeHostFromString(sumsUrl));
                Outcome e4 = ErrorOutcome("url_not_allowed");
                AttachCandidate(e4, core, tagName, notes, expectedMsi, "", "", 0);
                return e4;
            }

            string sha;
            Outcome sumsFail = FetchSums(sumsUri, expectedMsi, rev, deadline, out sha);
            if (sumsFail != null)
            {
                if (sumsFail.Kind == "cancelled") return sumsFail;
                AttachCandidate(sumsFail, core, tagName, notes, expectedMsi, msiUrl, sumsUrl, declaredSize);
                return sumsFail;
            }

            Outcome avail = new Outcome();
            avail.Kind = "available";
            avail.Version = core;
            avail.Tag = tagName;
            avail.NotesUrl = notes;
            avail.Asset = expectedMsi;
            avail.MsiUrl = msiUrl;
            avail.SumsUrl = sumsUrl;
            avail.DeclaredSize = declaredSize;
            avail.Sha256 = sha;
            avail.LatestDisplay = core;
            return avail;
        }

        private Outcome TryCheckViaWebRedirect(int rev, long deadline)
        {
            // 当 API 接口触发未认证 IP 限流时，改走发布页 latest 302 重定向解析最新 tag
            Uri latestUri;
            if (!TryParseUri(REPO_RELEASES_URL + "/latest", out latestUri)) return null;
            if (!IsAllowedUrl(latestUri, false, false)) return null;
            LogI("[update] api rate-limited; fallback to web redirect");
            try
            {
                if (IsCancelled(rev)) return CancelledOutcome();
                int tmo = API_TIMEOUT_MS;
                if (deadline > 0)
                {
                    long rem = deadline - NowMs();
                    if (rem <= 200) return ErrorOutcome("timeout");
                    if (rem < tmo) tmo = (int)rem;
                }
                HttpWebRequest req = CreateRequest(latestUri, "text/html", false, tmo, tmo);
                HttpWebResponse resp = null;
                try { resp = (HttpWebResponse)req.GetResponse(); }
                catch (WebException we) { resp = we.Response as HttpWebResponse; }
                if (resp == null) return null;
                int status = (int)resp.StatusCode;
                string loc = null;
                try { loc = resp.Headers["Location"]; } catch (Exception) { }
                try { resp.Close(); } catch (Exception) { }
                if (IsCancelled(rev)) return CancelledOutcome();

                if (status == 404)
                {
                    Outcome up404 = new Outcome();
                    up404.Kind = "up_to_date";
                    up404.LatestDisplay = "none";
                    return up404;
                }
                if ((status != 301 && status != 302 && status != 303 && status != 307 && status != 308) || string.IsNullOrEmpty(loc))
                {
                    LogI("[update] web fallback unexpected status=" + status);
                    return null;
                }
                Uri targetUri;
                try { targetUri = new Uri(latestUri, loc); }
                catch (Exception) { return null; }
                if (!IsAllowedUrl(targetUri, false, false)) return null;

                string absPath = targetUri.AbsolutePath ?? "";
                int idx = absPath.IndexOf("/releases/tag/", StringComparison.OrdinalIgnoreCase);
                if (idx < 0)
                {
                    if (absPath.EndsWith("/releases", StringComparison.OrdinalIgnoreCase))
                    {
                        Outcome upNone = new Outcome();
                        upNone.Kind = "up_to_date";
                        upNone.LatestDisplay = "none";
                        return upNone;
                    }
                    return null;
                }
                string tagName = Uri.UnescapeDataString(absPath.Substring(idx + "/releases/tag/".Length).Trim('/'));
                Semver cand;
                if (!TryParseSemver(tagName, out cand)) return null;

                Outcome up = new Outcome();
                up.Kind = "up_to_date";
                up.LatestDisplay = cand.Raw;
                if (cand.Pre != null || !string.Equals(cand.Raw, cand.Core, StringComparison.Ordinal))
                {
                    return up;
                }
                Semver cur;
                if (!TryParseSemver(CurrentVersion, out cur)) return up;
                if (CompareSemver(cand, cur) <= 0)
                {
                    LogI("[update] web fallback up_to_date latest=" + cand.Core);
                    return up;
                }

                string core = cand.Core;
                string expectedMsi = MSI_PREFIX + core + MSI_SUFFIX;
                string notes = REPO_RELEASES_URL + "/tag/" + Uri.EscapeDataString(tagName);
                string msiUrl = REPO_RELEASES_URL + "/download/" + Uri.EscapeDataString(tagName) + "/" + expectedMsi;
                string sumsUrl = REPO_RELEASES_URL + "/download/" + Uri.EscapeDataString(tagName) + "/" + SUMS_NAME;

                Uri msiUri, sumsUri;
                if (!TryParseUri(msiUrl, out msiUri) || !IsAllowedUrl(msiUri, false, false)) return null;
                if (!TryParseUri(sumsUrl, out sumsUri) || !IsAllowedUrl(sumsUri, false, false)) return null;

                string sha;
                Outcome sumsFail = FetchSums(sumsUri, expectedMsi, rev, deadline, out sha);
                if (sumsFail != null)
                {
                    if (sumsFail.Kind == "cancelled") return sumsFail;
                    AttachCandidate(sumsFail, core, tagName, notes, expectedMsi, msiUrl, sumsUrl, 0);
                    return sumsFail;
                }

                Outcome avail = new Outcome();
                avail.Kind = "available";
                avail.Version = core;
                avail.Tag = tagName;
                avail.NotesUrl = notes;
                avail.Asset = expectedMsi;
                avail.MsiUrl = msiUrl;
                avail.SumsUrl = sumsUrl;
                avail.DeclaredSize = 0;
                avail.Sha256 = sha;
                avail.LatestDisplay = core;
                LogI("[update] web fallback available version=" + core);
                return avail;
            }
            catch (Exception ex)
            {
                LogI("[update] web fallback error=" + ex.GetType().Name);
                return null;
            }
        }

        private void AttachCandidate(Outcome o, string core, string tagName, string notes, string asset, string msiUrl, string sumsUrl, long declaredSize)
        {
            o.Version = core;
            o.Tag = tagName;
            o.NotesUrl = notes;
            o.Asset = asset;
            o.MsiUrl = msiUrl;
            o.SumsUrl = sumsUrl;
            o.DeclaredSize = declaredSize;
        }

        private Outcome FetchSums(Uri sumsUri, string expectedMsi, int rev, long deadline, out string sha)
        {
            sha = "";
            HttpSmallResult res;
            try
            {
                res = HttpGetBytes(sumsUri, "text/plain", false, MAX_SUMS_BYTES,
                    API_TIMEOUT_MS, API_TIMEOUT_MS, 2, deadline, rev);
            }
            catch (UpdateFailureException ex)
            {
                return CheckFailureFromException(ex, "sums");
            }
            if (IsCancelled(rev)) return CancelledOutcome();
            if (res == null) return CancelledOutcome();
            if (res.Status != 200)
            {
                LogI("[update] http status=" + res.Status + " api=sums");
                return ErrorOutcome("http");
            }
            string text = "";
            try { text = Encoding.UTF8.GetString(res.Body); }
            catch (Exception) { text = ""; }
            Dictionary<string, string> map = ParseChecksums(text);
            string expected;
            if (map == null || !map.TryGetValue(expectedMsi, out expected))
            {
                LogI("[update] sha entry missing file=" + expectedMsi);
                return ErrorOutcome("sha_missing");
            }
            sha = expected;
            return null;
        }

        private Outcome CheckFailureFromException(UpdateFailureException ex, string apiTag)
        {
            if (ex.Code == "url_not_allowed")
            {
                LogI("[update] url rejected " + ex.StageDetail);
                return ErrorOutcome("url_not_allowed");
            }
            if (ex.Code == "timeout")
            {
                LogI("[update] check failed code=timeout");
                return ErrorOutcome("timeout");
            }
            if (ex.Code == "http")
            {
                LogI("[update] http " + ex.StageDetail + " api=" + apiTag);
                return ErrorOutcome("http");
            }
            if (ex.Code == "size_mismatch")
            {
                LogI("[update] size mismatch " + ex.StageDetail);
                return ErrorOutcome("size_mismatch");
            }
            LogI("[update] check failed code=network ex=" + ex.StageDetail);
            return ErrorOutcome("network");
        }

        private static string ResolveNotesUrl(Dictionary<string, object> root, string tagName)
        {
            string fallback = REPO_RELEASES_URL + "/tag/" + Uri.EscapeDataString(tagName ?? "");
            object o;
            string html = null;
            if (root != null && root.TryGetValue("html_url", out o) && o is string) html = ((string)o).Trim();
            if (!string.IsNullOrEmpty(html))
            {
                try
                {
                    Uri u = new Uri(html, UriKind.Absolute);
                    if (string.Equals(u.Scheme, "https", StringComparison.OrdinalIgnoreCase)
                        && string.Equals(u.Host, "github.com", StringComparison.OrdinalIgnoreCase)
                        && u.IsDefaultPort
                        && string.IsNullOrEmpty(u.UserInfo)
                        && u.AbsolutePath.StartsWith("/ZTxxxx42/mijing-xingyi/releases", StringComparison.OrdinalIgnoreCase))
                    {
                        return u.AbsoluteUri;
                    }
                }
                catch (Exception) { }
            }
            return fallback;
        }

        // ---- 下载 ----

        private void DoDownload(string ver, string tagVal, string notes, string asset, string msiUrlStr,
            string sumsUrlStr, string sha, long declaredSize, int rev)
        {
            string msiFinal = "";
            string partPath = "";
            try
            {
                lock (stateLock)
                {
                    state = "downloading";
                    error = "";
                    errorCode = "";
                    progress = declaredSize > 0 ? 0 : -1;
                    downloaded = 0;
                    total = declaredSize;
                }
                LogI("[update] download start file=" + asset + " size=" + declaredSize);
                NotifyHost();

                Uri msiUri;
                if (!TryParseUri(msiUrlStr, out msiUri) || !IsAllowedUrl(msiUri, mockMode, false))
                {
                    LogI("[update] url rejected host=" + SafeHostFromString(msiUrlStr));
                    FailDownload("url_not_allowed", declaredSize, ver);
                    return;
                }
                try { Directory.CreateDirectory(updatesDir); }
                catch (Exception)
                {
                    LogI("[update] io failed op=mkdir");
                    FailDownload("io", declaredSize, ver);
                    return;
                }
                msiFinal = Path.Combine(updatesDir, asset);
                partPath = msiFinal + ".part";
                TryDeleteFile(partPath);
                TryDeleteFile(msiFinal);

                string failCode = "";
                long got = 0;
                long tot = declaredSize;
                string failDetail = "";
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    if (IsCancelled(rev))
                    {
                        TryDeleteFile(partPath);
                        return;
                    }
                    string attemptCode = DownloadAttempt(msiUri, msiFinal, partPath, declaredSize, rev,
                        out got, out tot, out failDetail);
                    if (attemptCode.Length == 0)
                    {
                        failCode = "";
                        break;
                    }
                    if (attemptCode == "cancelled")
                    {
                        TryDeleteFile(partPath);
                        return;
                    }
                    failCode = attemptCode;
                    TryDeleteFile(partPath);
                    bool retriable = attemptCode == "network" || attemptCode == "timeout" || attemptCode == "http";
                    if (attempt == 0 && retriable)
                    {
                        WaitRetry(retryDelayMs, rev);
                        if (IsCancelled(rev))
                        {
                            TryDeleteFile(partPath);
                            return;
                        }
                        continue;
                    }
                    break;
                }
                if (failCode.Length != 0)
                {
                    FailDownload(failCode, declaredSize, ver);
                    return;
                }
                LogI("[update] download complete file=" + asset + " bytes=" + got);

                lock (stateLock)
                {
                    state = "verifying";
                    downloaded = got;
                    if (tot > 0) total = tot;
                    progress = 100;
                }
                NotifyHost();

                string actual;
                try { actual = ComputeSha256Hex(partPath); }
                catch (Exception)
                {
                    TryDeleteFile(partPath);
                    LogI("[update] io failed op=hash");
                    FailDownload("io", declaredSize, ver);
                    return;
                }
                if (!string.Equals(actual, sha, StringComparison.OrdinalIgnoreCase))
                {
                    TryDeleteFile(partPath);
                    TryDeleteFile(msiFinal);
                    TryDeleteFile(Path.Combine(updatesDir, SUMS_NAME));
                    LogI("[update] sha256 mismatch expected=" + Hex12(sha) + " actual=" + Hex12(actual) + " file=" + asset);
                    FailDownload("sha_mismatch", declaredSize, ver);
                    return;
                }
                try
                {
                    TryDeleteFile(msiFinal);
                    File.Move(partPath, msiFinal);
                }
                catch (Exception)
                {
                    TryDeleteFile(partPath);
                    LogI("[update] io failed op=move");
                    FailDownload("io", declaredSize, ver);
                    return;
                }
                LogI("[update] verified version=" + ver + " sha256=" + Hex12(actual) + "...");
                lock (stateLock)
                {
                    msiPath = msiFinal;
                    expectedSha = sha;
                    state = "ready";
                    progress = 100;
                    downloaded = got;
                    total = tot > 0 ? tot : got;
                    error = "";
                    errorCode = "";
                }
                LogI("[update] ready version=" + ver);
                NotifyHost();
                AfterReady(ver);
            }
            catch (Exception ex)
            {
                LogI("[update] download error: " + ex.GetType().Name);
                TryDeleteFile(partPath);
                if (StateName != "error") FailDownload("io", declaredSize, ver);
            }
        }

        private string DownloadAttempt(Uri msiUri, string finalPath, string partPath, long declaredSize, int rev,
            out long got, out long tot, out string detail)
        {
            got = 0;
            tot = declaredSize;
            detail = "";
            HttpOpenResult r;
            try
            {
                r = OpenHttp(msiUri, "application/octet-stream", false,
                    DOWNLOAD_HEADER_TIMEOUT_MS, DOWNLOAD_READ_TIMEOUT_MS);
            }
            catch (UpdateFailureException ex)
            {
                detail = ex.StageDetail;
                if (ex.Code == "url_not_allowed") LogI("[update] url rejected " + ex.StageDetail);
                else if (ex.Code == "http") LogI("[update] http " + ex.StageDetail + " api=download");
                else LogI("[update] download failed code=" + ex.Code + " ex=" + ex.StageDetail);
                return ex.Code;
            }
            if (r.Status < 200 || r.Status >= 300)
            {
                int st = r.Status;
                try { r.Response.Close(); } catch (Exception) { }
                LogI("[update] http status=" + st + " api=download");
                return "http";
            }
            long contentLen = -1;
            try { contentLen = r.Response.ContentLength; }
            catch (Exception) { contentLen = -1; }
            if (contentLen > MAX_MSI_BYTES)
            {
                try { r.Response.Close(); } catch (Exception) { }
                LogI("[update] size mismatch expected=" + MAX_MSI_BYTES + " actual=" + contentLen);
                return "size_mismatch";
            }
            if (contentLen > 0) tot = contentLen;
            else tot = declaredSize;

            FileStream fs = null;
            try
            {
                try
                {
                    fs = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920);
                }
                catch (Exception)
                {
                    LogI("[update] io failed op=create");
                    return "io";
                }
                Stopwatch sw = Stopwatch.StartNew();
                byte[] buf = new byte[81920];
                Stream s = r.Response.GetResponseStream();
                if (s == null)
                {
                    LogI("[update] download failed code=network ex=stream");
                    return "network";
                }
                long lastPush = 0;
                int lastProg = int.MinValue;
                while (true)
                {
                    if (IsCancelled(rev)) return "cancelled";
                    if (sw.ElapsedMilliseconds > DOWNLOAD_TOTAL_TIMEOUT_MS)
                    {
                        LogI("[update] download failed code=timeout");
                        return "timeout";
                    }
                    int n;
                    try { n = s.Read(buf, 0, buf.Length); }
                    catch (Exception ex)
                    {
                        bool isTimeout = ex is WebException && ((WebException)ex).Status == WebExceptionStatus.Timeout;
                        LogI("[update] download failed code=" + (isTimeout ? "timeout" : "network"));
                        return isTimeout ? "timeout" : "network";
                    }
                    if (n <= 0) break;
                    got += n;
                    if (got > MAX_MSI_BYTES)
                    {
                        LogI("[update] size mismatch expected=" + MAX_MSI_BYTES + " actual=" + got);
                        return "size_mismatch";
                    }
                    try { fs.Write(buf, 0, n); }
                    catch (Exception)
                    {
                        LogI("[update] io failed op=write");
                        return "io";
                    }
                    int prog = tot > 0 ? (int)(got * 100 / tot) : -1;
                    if (prog > 100) prog = 100;
                    long now = NowMs();
                    bool push = false;
                    if (now - lastPush >= 200) push = true;
                    else if (prog >= 0 && lastProg >= 0 && prog - lastProg >= 1) push = true;
                    if (push)
                    {
                        lastPush = now;
                        lastProg = prog;
                        lock (stateLock)
                        {
                            downloaded = got;
                            total = tot > 0 ? tot : 0;
                            progress = prog;
                        }
                        NotifyHost();
                    }
                }
                if (contentLen > 0 && got != contentLen)
                {
                    LogI("[update] size mismatch expected=" + contentLen + " actual=" + got);
                    return "size_mismatch";
                }
                if (declaredSize > 0 && got != declaredSize)
                {
                    LogI("[update] size mismatch expected=" + declaredSize + " actual=" + got);
                    return "size_mismatch";
                }
                return "";
            }
            finally
            {
                if (fs != null)
                {
                    try { fs.Close(); } catch (Exception) { }
                    try { fs.Dispose(); } catch (Exception) { }
                }
                try { r.Response.Close(); } catch (Exception) { }
            }
        }

        private void RunDownloadRetryFlow()
        {
            int rev = CurrentRevision();
            string ver, tagVal, notes, asset, msiUrl, sumsUrl;
            long declared;
            bool fallbackCheck = false;
            lock (stateLock)
            {
                if (state != "error" && state != "available") return;
                ver = version;
                tagVal = candidateTag;
                notes = candidateNotesUrl;
                asset = candidateAsset;
                msiUrl = candidateMsiUrl;
                sumsUrl = candidateSumsUrl;
                declared = candidateDeclaredSize;
                if (string.IsNullOrEmpty(ver) || string.IsNullOrEmpty(asset)
                    || string.IsNullOrEmpty(msiUrl) || string.IsNullOrEmpty(sumsUrl))
                {
                    fallbackCheck = true;
                }
            }
            if (fallbackCheck)
            {
                RunCheckFlow(true);
                return;
            }
            Uri sumsUri;
            if (!TryParseUri(sumsUrl, out sumsUri) || !IsAllowedUrl(sumsUri, mockMode, false))
            {
                LogI("[update] url rejected host=" + SafeHostFromString(sumsUrl));
                FailDownload("url_not_allowed", declared, ver);
                return;
            }
            long deadline = cliMode ? NowMs() + CLI_BUDGET_MS : 0;
            string sha;
            Outcome sumsFail = FetchSums(sumsUri, asset, rev, deadline, out sha);
            if (sumsFail != null)
            {
                if (sumsFail.Kind == "cancelled") return;
                FailDownload(sumsFail.ErrorCode, declared, ver);
                return;
            }
            DoDownload(ver, tagVal, notes, asset, msiUrl, sumsUrl, sha, declared, rev);
        }

        private void AfterReady(string ver)
        {
            bool run = false;
            bool defer = false;
            string source = "";
            lock (stateLock)
            {
                if (state != "ready") return;
                if (installRequested)
                {
                    run = true;
                    source = string.IsNullOrEmpty(installSource) ? "user" : installSource;
                }
                else if (autoInstall && !autoInstallAttempted)
                {
                    autoInstallAttempted = true;
                    run = true;
                    source = "auto";
                }
                if (run && sessionLocked)
                {
                    defer = true;
                    pendingInstallAfterUnlock = true;
                    installSource = source;
                    if (source == "auto") installRequested = false;
                }
            }
            if (!run) return;
            if (defer)
            {
                if (source == "auto") LogI("[update] autoInstall deferred (locked)");
                else LogI("[update] install deferred (locked)");
                return;
            }
            TriggerInstall(source);
        }

        private void RunInstallFlow()
        {
            string source = "user";
            lock (stateLock)
            {
                if (state == "installing") return;
                if (state == "available" || state == "downloading" || state == "verifying")
                {
                    return;
                }
                if (state != "ready") return;
                if (!string.IsNullOrEmpty(installSource)) source = installSource;
            }
            TriggerInstall(source);
        }

        private void TriggerInstall(string source)
        {
            string ver, msi, sha;
            lock (stateLock)
            {
                if (state != "ready") return;
                if (installDispatched) return;
                installDispatched = true;
                ver = version;
                msi = msiPath;
                sha = expectedSha;
            }
            if (string.IsNullOrEmpty(msi) || !File.Exists(msi))
            {
                LogI("[update] io failed op=missing");
                lock (stateLock) { installDispatched = false; }
                FailDownload("io", 0, ver);
                return;
            }
            string actual;
            try { actual = ComputeSha256Hex(msi); }
            catch (Exception)
            {
                LogI("[update] io failed op=hash");
                lock (stateLock) { installDispatched = false; }
                FailDownload("io", 0, ver);
                return;
            }
            if (!string.Equals(actual, sha, StringComparison.OrdinalIgnoreCase))
            {
                TryDeleteFile(msi);
                TryDeleteFile(Path.Combine(updatesDir, SUMS_NAME));
                LogI("[update] sha256 mismatch expected=" + Hex12(sha) + " actual=" + Hex12(actual) + " file=" + Path.GetFileName(msi));
                lock (stateLock) { installDispatched = false; }
                FailDownload("sha_mismatch", 0, ver);
                return;
            }
            if (source == "user")
            {
                LogI("[update] install requested source=user version=" + ver);
            }
            else
            {
                LogI("[update] auto-install requested version=" + ver);
            }
            if (host != null) host.PostBeginInstallUpdate(ver, msi);
        }

        // ---- 网络 ----

        private HttpOpenResult OpenHttp(Uri start, string accept, bool isApi, int timeoutMs, int readTimeoutMs)
        {
            Uri current = start;
            for (int hop = 0; hop <= MAX_REDIRECTS; hop++)
            {
                if (!IsAllowedUrl(current, mockMode, isApi))
                {
                    throw new UpdateFailureException("url_not_allowed", "host=" + SafeHost(current));
                }
                HttpWebRequest req = CreateRequest(current, accept, isApi, timeoutMs, readTimeoutMs);
                HttpWebResponse resp = null;
                WebException webEx = null;
                try
                {
                    resp = (HttpWebResponse)req.GetResponse();
                }
                catch (WebException we)
                {
                    webEx = we;
                    resp = we.Response as HttpWebResponse;
                }
                catch (Exception ex)
                {
                    throw new UpdateFailureException("network", ex.GetType().Name);
                }
                if (resp == null)
                {
                    if (webEx != null && webEx.Status == WebExceptionStatus.Timeout)
                    {
                        throw new UpdateFailureException("timeout", "timeout");
                    }
                    string detail = webEx != null ? webEx.Status.ToString() : "unknown";
                    throw new UpdateFailureException("network", detail);
                }
                int status = (int)resp.StatusCode;
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)
                {
                    string loc = null;
                    try { loc = resp.Headers["Location"]; }
                    catch (Exception) { }
                    try { resp.Close(); } catch (Exception) { }
                    if (string.IsNullOrEmpty(loc) || hop >= MAX_REDIRECTS)
                    {
                        throw new UpdateFailureException("http", "redirect");
                    }
                    Uri next;
                    try { next = new Uri(current, loc); }
                    catch (Exception) { throw new UpdateFailureException("url_not_allowed", "host=redirect"); }
                    current = next;
                    continue;
                }
                HttpOpenResult result = new HttpOpenResult();
                result.Response = resp;
                result.Status = status;
                return result;
            }
            throw new UpdateFailureException("http", "redirect");
        }

        private HttpWebRequest CreateRequest(Uri uri, string accept, bool isApi, int timeoutMs, int readTimeoutMs)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(uri);
            req.Method = "GET";
            req.AllowAutoRedirect = false;
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = readTimeoutMs;
            req.AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate;
            req.UserAgent = "MijingXingyi-Updater/" + CurrentVersion + " (Windows NT 10.0; Win64; x64)";
            try { req.Accept = accept; }
            catch (Exception) { }
            if (isApi)
            {
                try { req.Headers["X-GitHub-Api-Version"] = "2022-11-28"; }
                catch (Exception) { }
            }
            if (mockMode)
            {
                req.Proxy = null;
            }
            else
            {
                try { req.Proxy = WebRequest.DefaultWebProxy; }
                catch (Exception) { }
            }
            req.KeepAlive = false;
            return req;
        }

        private HttpSmallResult HttpGetBytes(Uri uri, string accept, bool isApi, int maxBytes,
            int timeoutMs, int readTimeoutMs, int attempts, long deadlineMs, int rev)
        {
            UpdateFailureException last = null;
            for (int attempt = 0; attempt < attempts; attempt++)
            {
                if (IsCancelled(rev)) return null;
                try
                {
                    HttpOpenResult r = OpenHttp(uri, accept, isApi, timeoutMs, readTimeoutMs);
                    HttpSmallResult res = new HttpSmallResult();
                    res.Status = r.Status;
                    try { res.RetryAfter = r.Response.Headers["Retry-After"]; }
                    catch (Exception) { res.RetryAfter = null; }
                    try { res.RateLimitReset = r.Response.Headers["X-RateLimit-Reset"]; }
                    catch (Exception) { res.RateLimitReset = null; }
                    if (r.Status >= 200 && r.Status < 300)
                    {
                        try { res.Body = ReadLimited(r.Response, maxBytes); }
                        finally { try { r.Response.Close(); } catch (Exception) { } }
                        return res;
                    }
                    try { r.Response.Close(); } catch (Exception) { }
                    res.Body = new byte[0];
                    if (r.Status >= 500)
                    {
                        UpdateFailureException httpEx = new UpdateFailureException("http", "status=" + r.Status);
                        if (attempt < attempts - 1 && CanRetry(deadlineMs))
                        {
                            WaitRetry(retryDelayMs, rev);
                            if (IsCancelled(rev)) return null;
                            last = httpEx;
                            continue;
                        }
                        throw httpEx;
                    }
                    return res;
                }
                catch (UpdateFailureException ex)
                {
                    last = ex;
                    bool retriable = ex.Code == "timeout" || ex.Code == "network";
                    if (!retriable) throw;
                    if (attempt < attempts - 1 && CanRetry(deadlineMs))
                    {
                        WaitRetry(retryDelayMs, rev);
                        if (IsCancelled(rev)) return null;
                        continue;
                    }
                    throw;
                }
            }
            throw last != null ? last : new UpdateFailureException("network", "retry");
        }

        private byte[] ReadLimited(HttpWebResponse resp, int maxBytes)
        {
            try
            {
                Stream s = resp.GetResponseStream();
                if (s == null) return new byte[0];
                using (s)
                {
                    using (MemoryStream ms = new MemoryStream())
                    {
                        byte[] buf = new byte[8192];
                        long count = 0;
                        while (true)
                        {
                            int n = s.Read(buf, 0, buf.Length);
                            if (n <= 0) break;
                            count += n;
                            if (count > maxBytes)
                            {
                                throw new UpdateFailureException("size_mismatch", "expected=" + maxBytes + " actual=" + count);
                            }
                            ms.Write(buf, 0, n);
                        }
                        return ms.ToArray();
                    }
                }
            }
            catch (UpdateFailureException) { throw; }
            catch (WebException we)
            {
                throw new UpdateFailureException(we.Status == WebExceptionStatus.Timeout ? "timeout" : "network", we.Status.ToString());
            }
            catch (IOException)
            {
                throw new UpdateFailureException("network", "read");
            }
            catch (Exception ex)
            {
                throw new UpdateFailureException("network", ex.GetType().Name);
            }
        }

        private long ComputeRateLimitDelayMs(HttpSmallResult res, out long retryAfterSec)
        {
            retryAfterSec = 0;
            long delayMs = 0;
            if (!string.IsNullOrEmpty(res.RetryAfter))
            {
                long sec;
                if (long.TryParse(res.RetryAfter.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out sec) && sec > 0)
                {
                    retryAfterSec = sec;
                    delayMs = sec * 1000;
                }
                else
                {
                    DateTime dt;
                    if (DateTime.TryParse(res.RetryAfter, CultureInfo.InvariantCulture,
                        DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out dt))
                    {
                        long d = (long)(dt - DateTime.UtcNow).TotalMilliseconds;
                        if (d > 0)
                        {
                            delayMs = d;
                            retryAfterSec = d / 1000;
                        }
                    }
                }
            }
            if (!string.IsNullOrEmpty(res.RateLimitReset))
            {
                long reset;
                if (long.TryParse(res.RateLimitReset.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out reset))
                {
                    long nowSec = NowMs() / 1000;
                    long d = (reset - nowSec) * 1000;
                    if (d > delayMs) delayMs = d;
                    long sec = d / 1000;
                    if (sec > retryAfterSec) retryAfterSec = sec;
                }
            }
            if (delayMs < 0) delayMs = 0;
            if (retryAfterSec < 0) retryAfterSec = 0;
            return delayMs;
        }

        private bool CanRetry(long deadlineMs)
        {
            if (deadlineMs <= 0) return true;
            return NowMs() + retryDelayMs + 3000 <= deadlineMs;
        }

        private void WaitRetry(int ms, int rev)
        {
            if (ms < 0) ms = 0;
            long until = NowMs() + ms;
            while (!IsCancelled(rev))
            {
                long remain = until - NowMs();
                if (remain <= 0) break;
                wake.WaitOne(remain > 200 ? 200 : (int)remain);
            }
        }

        private void Enqueue(int kind, bool manual)
        {
            Op op = new Op();
            op.Kind = kind;
            op.Manual = manual;
            lock (queueLock) { queue.Enqueue(op); }
            try { wake.Set(); } catch (Exception) { }
        }

        private void NotifyHost()
        {
            if (host != null) host.NotifyUpdateStateChanged();
        }

        private int CurrentRevision()
        {
            return Thread.VolatileRead(ref revision);
        }

        private bool IsCancelled(int rev)
        {
            return disposing || Thread.VolatileRead(ref revision) != rev;
        }

        // ---- 设置与目录维护 ----

        private void LoadSettings()
        {
            bool ac = true;
            bool ai = false;
            string last = "";
            try
            {
                if (File.Exists(settingPath))
                {
                    string text = File.ReadAllText(settingPath, Encoding.UTF8);
                    if (!string.IsNullOrEmpty(text) && text[0] == '\uFEFF') text = text.Substring(1);
                    string[] lines = text.Split(new char[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                    for (int i = 0; i < lines.Length; i++)
                    {
                        string line = lines[i].Trim();
                        int eq = line.IndexOf('=');
                        if (eq <= 0) continue;
                        string k = line.Substring(0, eq).Trim();
                        string v = line.Substring(eq + 1).Trim();
                        if (string.Equals(k, "autoCheck", StringComparison.OrdinalIgnoreCase)) ac = ParseBoolSetting(v, true);
                        else if (string.Equals(k, "autoInstall", StringComparison.OrdinalIgnoreCase)) ai = ParseBoolSetting(v, false);
                        else if (string.Equals(k, "lastCheckUtc", StringComparison.OrdinalIgnoreCase)) last = v;
                    }
                }
            }
            catch (Exception) { }
            lock (stateLock)
            {
                autoCheck = ac;
                autoInstall = ai;
                lastCheckUtc = last;
            }
        }

        private static bool ParseBoolSetting(string v, bool def)
        {
            if (v == "1" || string.Equals(v, "true", StringComparison.OrdinalIgnoreCase)) return true;
            if (v == "0" || string.Equals(v, "false", StringComparison.OrdinalIgnoreCase)) return false;
            return def;
        }

        private void SaveSettings()
        {
            if (!Enabled || cliMode || suppressLog) return;
            string content;
            lock (stateLock)
            {
                content = "autoCheck=" + (autoCheck ? "1" : "0") + "\n"
                    + "autoInstall=" + (autoInstall ? "1" : "0") + "\n"
                    + "lastCheckUtc=" + (lastCheckUtc ?? "") + "\n";
            }
            lock (settingsLock)
            {
                if (!WriteAtomic(settingPath, Encoding.UTF8.GetBytes(content)))
                {
                    LogI("[update] persist setting failed");
                }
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
                try { if (File.Exists(tmp)) File.Delete(tmp); }
                catch (Exception) { }
                return false;
            }
        }

        private bool PrepareUpdatesDirOnInit()
        {
            try
            {
                Directory.CreateDirectory(updatesDir);
                string[] msis = Directory.GetFiles(updatesDir, "*.msi");
                for (int i = 0; i < msis.Length; i++) TryDeleteFile(msis[i]);
                string[] parts = Directory.GetFiles(updatesDir, "*.part");
                for (int i = 0; i < parts.Length; i++) TryDeleteFile(parts[i]);
                TryDeleteFile(Path.Combine(updatesDir, SUMS_NAME));
                string logPath = Path.Combine(updatesDir, INSTALL_LOG_NAME);
                if (File.Exists(logPath))
                {
                    try
                    {
                        if (new FileInfo(logPath).Length > 64 * 1024) File.Delete(logPath);
                    }
                    catch (Exception) { }
                }
                return true;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private void CleanPackageFiles()
        {
            try
            {
                if (!Directory.Exists(updatesDir)) return;
                string[] msis = Directory.GetFiles(updatesDir, "*.msi");
                for (int i = 0; i < msis.Length; i++) TryDeleteFile(msis[i]);
                string[] parts = Directory.GetFiles(updatesDir, "*.part");
                for (int i = 0; i < parts.Length; i++) TryDeleteFile(parts[i]);
                TryDeleteFile(Path.Combine(updatesDir, SUMS_NAME));
            }
            catch (Exception) { }
        }

        private static void TryDeleteFile(string path)
        {
            try { if (!string.IsNullOrEmpty(path) && File.Exists(path)) File.Delete(path); }
            catch (Exception) { }
        }

        private bool ValidateMockApiBase()
        {
            Uri u;
            if (!TryParseUri(apiBase, out u) || !IsLoopbackUri(u) || !IsAllowedUrl(u, true, true))
            {
                configBad = true;
                return false;
            }
            return true;
        }

        // ---- 日志 ----

        private void LogI(string msg)
        {
            if (suppressLog) return;
            Log.Info(msg);
        }

        // ---- CLI：--check-update ----

        public static int RunCheckCli(string[] args)
        {
            try
            {
                UpdateManager um = new UpdateManager(true);
                if (um.testDisabled)
                {
                    CliWrite(um.CliJson("disabled", true, "", "", "", "", "", "", ""));
                    return 0;
                }
                if (um.mockDirMissing)
                {
                    CliWrite(um.CliJson("error", false, "", "", "", "", "", "config", "mock mode requires MIJING_UPDATE_DIR"));
                    return 1;
                }
                try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; }
                catch (Exception) { }
                if (um.mockMode) um.ValidateMockApiBase();
                int rev = um.CurrentRevision();
                Outcome o = um.PerformCheck(rev);
                if (o.Kind == "available")
                {
                    CliWrite(um.CliJson("available", true, o.Version, o.Tag, o.Asset, o.NotesUrl, o.Sha256, "", ""));
                    return 0;
                }
                if (o.Kind == "up_to_date")
                {
                    CliWrite(um.CliJson("up_to_date", true, "", "", "", "", "", "", ""));
                    return 0;
                }
                if (o.Kind == "cancelled")
                {
                    CliWrite(um.CliJson("error", false, "", "", "", "", "", "cancelled", ""));
                    return 1;
                }
                CliWrite(um.CliJson("error", false, o.Version ?? "", o.Tag ?? "", o.Asset ?? "",
                    o.NotesUrl ?? "", "", o.ErrorCode ?? "", ErrorTextFor(o.ErrorCode)));
                return 1;
            }
            catch (Exception ex)
            {
                try
                {
                    string json = "{\"ok\":false,\"state\":\"error\",\"currentVersion\":\"" + JsonEscapeAscii(Program.APP_VERSION)
                        + "\",\"version\":\"\",\"tag\":\"\",\"asset\":\"\",\"notesUrl\":\"\",\"errorCode\":\"internal\",\"error\":\""
                        + JsonEscapeAscii(ex.GetType().Name) + "\",\"sumsOk\":false,\"sha256\":\"\"}";
                    CliWrite(json);
                }
                catch (Exception) { }
                return 1;
            }
        }

        private static void CliWrite(string line)
        {
            try
            {
                Console.Out.WriteLine(line);
                Console.Out.Flush();
            }
            catch (Exception) { }
        }

        private string CliJson(string st, bool ok, string ver, string tagVal, string asset, string notes,
            string sha, string errCode, string errMsg)
        {
            StringBuilder sb = new StringBuilder();
            sb.Append("{");
            sb.Append("\"ok\":").Append(ok ? "true" : "false");
            sb.Append(",\"state\":\"").Append(JsonEscapeAscii(st)).Append("\"");
            sb.Append(",\"currentVersion\":\"").Append(JsonEscapeAscii(CurrentVersion)).Append("\"");
            sb.Append(",\"version\":\"").Append(JsonEscapeAscii(ver)).Append("\"");
            sb.Append(",\"tag\":\"").Append(JsonEscapeAscii(tagVal)).Append("\"");
            sb.Append(",\"asset\":\"").Append(JsonEscapeAscii(asset)).Append("\"");
            sb.Append(",\"notesUrl\":\"").Append(JsonEscapeAscii(notes)).Append("\"");
            sb.Append(",\"errorCode\":\"").Append(JsonEscapeAscii(errCode)).Append("\"");
            sb.Append(",\"error\":\"").Append(JsonEscapeAscii(errMsg)).Append("\"");
            sb.Append(",\"sumsOk\":").Append(st == "available" ? "true" : "false");
            sb.Append(",\"sha256\":\"").Append(JsonEscapeAscii(sha)).Append("\"");
            sb.Append("}");
            return sb.ToString();
        }

        private static string JsonEscapeAscii(string s)
        {
            if (s == null) return "";
            StringBuilder sb = new StringBuilder(s.Length + 8);
            for (int i = 0; i < s.Length; i++)
            {
                char c = s[i];
                if (c == '"') sb.Append("\\\"");
                else if (c == '\\') sb.Append("\\\\");
                else if (c == '\n') sb.Append("\\n");
                else if (c == '\r') sb.Append("\\r");
                else if (c == '\t') sb.Append("\\t");
                else if (c < 0x20 || c > 0x7E) sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                else sb.Append(c);
            }
            return sb.ToString();
        }

        // ---- 纯函数（internal static，供 CLI / 测试 / 自检） ----

        internal static bool TryParseSemver(string text, out Semver version)
        {
            version = null;
            if (string.IsNullOrEmpty(text)) return false;
            string s = text.Trim();
            if (s.Length == 0) return false;
            if (s[0] == 'v' || s[0] == 'V') s = s.Substring(1);
            if (s.Length == 0) return false;
            Match m = SemverRegex.Match(s);
            if (!m.Success) return false;
            int major, minor, patch;
            if (!int.TryParse(m.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out major)) return false;
            if (!int.TryParse(m.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out minor)) return false;
            if (!int.TryParse(m.Groups[3].Value, NumberStyles.None, CultureInfo.InvariantCulture, out patch)) return false;
            string[] pre = null;
            if (m.Groups[4].Success)
            {
                string[] parts = m.Groups[4].Value.Split('.');
                pre = new string[parts.Length];
                for (int i = 0; i < parts.Length; i++)
                {
                    string p = parts[i];
                    if (p.Length == 0) return false;
                    bool allDigits = true;
                    for (int j = 0; j < p.Length; j++)
                    {
                        if (p[j] < '0' || p[j] > '9') { allDigits = false; break; }
                    }
                    if (allDigits)
                    {
                        if (p.Length > 1 && p[0] == '0') return false;
                        if (p.Length > 9) return false;
                    }
                    pre[i] = p;
                }
            }
            Semver v = new Semver();
            v.Major = major;
            v.Minor = minor;
            v.Patch = patch;
            v.Pre = pre;
            v.Raw = s;
            v.Core = major + "." + minor + "." + patch;
            version = v;
            return true;
        }

        internal static int CompareSemver(Semver a, Semver b)
        {
            if (ReferenceEquals(a, b)) return 0;
            if (a == null) return -1;
            if (b == null) return 1;
            if (a.Major != b.Major) return a.Major < b.Major ? -1 : 1;
            if (a.Minor != b.Minor) return a.Minor < b.Minor ? -1 : 1;
            if (a.Patch != b.Patch) return a.Patch < b.Patch ? -1 : 1;
            bool aPre = a.Pre != null && a.Pre.Length > 0;
            bool bPre = b.Pre != null && b.Pre.Length > 0;
            if (!aPre && !bPre) return 0;
            if (aPre && !bPre) return -1;
            if (!aPre && bPre) return 1;
            int n = a.Pre.Length < b.Pre.Length ? a.Pre.Length : b.Pre.Length;
            for (int i = 0; i < n; i++)
            {
                string x = a.Pre[i];
                string y = b.Pre[i];
                bool xn = IsNumericId(x);
                bool yn = IsNumericId(y);
                int c;
                if (xn && yn)
                {
                    long xv, yv;
                    long.TryParse(x, NumberStyles.None, CultureInfo.InvariantCulture, out xv);
                    long.TryParse(y, NumberStyles.None, CultureInfo.InvariantCulture, out yv);
                    c = xv < yv ? -1 : (xv > yv ? 1 : 0);
                }
                else if (xn && !yn)
                {
                    c = -1;
                }
                else if (!xn && yn)
                {
                    c = 1;
                }
                else
                {
                    c = string.CompareOrdinal(x, y);
                }
                if (c != 0) return c < 0 ? -1 : 1;
            }
            if (a.Pre.Length == b.Pre.Length) return 0;
            return a.Pre.Length < b.Pre.Length ? -1 : 1;
        }

        private static bool IsNumericId(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            for (int i = 0; i < s.Length; i++)
            {
                if (s[i] < '0' || s[i] > '9') return false;
            }
            return true;
        }

        internal static bool IsAllowedUrl(Uri uri, bool mockMode, bool isApiRequest)
        {
            if (uri == null) return false;
            try
            {
                if (!uri.IsAbsoluteUri) return false;
                string scheme = uri.Scheme.ToLowerInvariant();
                if (scheme != "http" && scheme != "https") return false;
                if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
                string host = NormalizeHost(uri.Host);
                if (host.Length == 0) return false;
                bool loopback = IsLoopbackHostName(host);
                if (mockMode && loopback) return true;
                if (scheme != "https") return false;
                if (!uri.IsDefaultPort) return false;
                if (isApiRequest) return host == "api.github.com";
                if (host == "api.github.com") return false;
                if (host == "github.com") return true;
                if (host == "objects.githubusercontent.com") return true;
                if (host == "release-assets.githubusercontent.com") return true;
                return false;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private static string NormalizeHost(string host)
        {
            if (string.IsNullOrEmpty(host)) return "";
            string h = host;
            if (h.Length >= 2 && h[0] == '[' && h[h.Length - 1] == ']') h = h.Substring(1, h.Length - 2);
            return h.TrimEnd('.').ToLowerInvariant();
        }

        private static bool IsLoopbackHostName(string normalizedHost)
        {
            return normalizedHost == "127.0.0.1" || normalizedHost == "::1" || normalizedHost == "localhost";
        }

        private static bool IsLoopbackUri(Uri uri)
        {
            if (uri == null) return false;
            try { return IsLoopbackHostName(NormalizeHost(uri.Host)); }
            catch (Exception) { return false; }
        }

        internal static bool IsAssetNameValid(string name, string version)
        {
            if (string.IsNullOrEmpty(name) || string.IsNullOrEmpty(version)) return false;
            string expected = MSI_PREFIX + version + MSI_SUFFIX;
            if (!string.Equals(name, expected, StringComparison.Ordinal)) return false;
            if (name.IndexOf('/') >= 0 || name.IndexOf('\\') >= 0 || name.IndexOf("..", StringComparison.Ordinal) >= 0) return false;
            return true;
        }

        internal static Dictionary<string, string> ParseChecksums(string content)
        {
            Dictionary<string, string> map = new Dictionary<string, string>(StringComparer.Ordinal);
            if (content == null) return map;
            string text = content;
            if (text.Length > 0 && text[0] == '\uFEFF') text = text.Substring(1);
            text = text.Replace("\uFEFF", "");
            string[] lines = text.Split('\n');
            for (int i = 0; i < lines.Length; i++)
            {
                string line = lines[i];
                if (line.Length > 0 && line[line.Length - 1] == '\r') line = line.Substring(0, line.Length - 1);
                line = line.Trim();
                if (line.Length == 0) continue;
                int sep = -1;
                for (int j = 0; j < line.Length; j++)
                {
                    char ch = line[j];
                    if (ch == ' ' || ch == '\t')
                    {
                        sep = j;
                        break;
                    }
                }
                if (sep <= 0) return new Dictionary<string, string>(StringComparer.Ordinal);
                string hex = line.Substring(0, sep);
                if (!Hex64Regex.IsMatch(hex)) return new Dictionary<string, string>(StringComparer.Ordinal);
                string rest = line.Substring(sep).TrimStart(' ', '\t');
                if (rest.StartsWith("*", StringComparison.Ordinal)) rest = rest.Substring(1);
                rest = rest.Trim();
                if (rest.Length == 0) return new Dictionary<string, string>(StringComparer.Ordinal);
                if (rest.IndexOf('/') >= 0 || rest.IndexOf('\\') >= 0 || rest.IndexOf("..", StringComparison.Ordinal) >= 0)
                {
                    return new Dictionary<string, string>(StringComparer.Ordinal);
                }
                string lower = hex.ToLowerInvariant();
                string existing;
                if (map.TryGetValue(rest, out existing))
                {
                    if (!string.Equals(existing, lower, StringComparison.Ordinal))
                    {
                        return new Dictionary<string, string>(StringComparer.Ordinal);
                    }
                    continue;
                }
                map[rest] = lower;
            }
            return map;
        }

        internal static string ComputeSha256Hex(string filePath)
        {
            using (SHA256 sha = SHA256.Create())
            {
                using (FileStream fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.Read, 81920))
                {
                    byte[] hash = sha.ComputeHash(fs);
                    StringBuilder sb = new StringBuilder(hash.Length * 2);
                    for (int i = 0; i < hash.Length; i++)
                    {
                        sb.Append(hash[i].ToString("x2", CultureInfo.InvariantCulture));
                    }
                    return sb.ToString();
                }
            }
        }

        internal static string ErrorTextFor(string code)
        {
            if (code == "network") return "无法连接更新服务器";
            if (code == "timeout") return "检查更新超时";
            if (code == "http") return "更新服务器响应异常";
            if (code == "rate_limited") return "更新服务繁忙，请稍后再试";
            if (code == "parse") return "更新信息解析失败";
            if (code == "asset_missing") return "未找到适用于本机的更新安装包";
            if (code == "url_not_allowed") return "更新源不受信任，已取消";
            if (code == "sha_missing") return "校验文件无效，已取消更新";
            if (code == "size_mismatch") return "安装包大小异常，已取消更新";
            if (code == "sha_mismatch") return "安装包校验失败，已取消更新";
            if (code == "io") return "无法保存更新文件";
            if (code == "launch_failed") return "无法启动安装程序";
            return "更新失败";
        }

        // ---- 杂项工具 ----

        private Outcome ErrorOutcome(string code)
        {
            Outcome o = new Outcome();
            o.Kind = "error";
            o.ErrorCode = code;
            return o;
        }

        private Outcome CancelledOutcome()
        {
            Outcome o = new Outcome();
            o.Kind = "cancelled";
            o.Cancelled = true;
            return o;
        }

        private static bool TryParseUri(string text, out Uri uri)
        {
            uri = null;
            if (string.IsNullOrEmpty(text)) return false;
            try
            {
                uri = new Uri(text, UriKind.Absolute);
                return true;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private static string SafeHost(Uri uri)
        {
            if (uri == null) return "invalid";
            try
            {
                string h = uri.Host;
                return string.IsNullOrEmpty(h) ? "invalid" : h;
            }
            catch (Exception)
            {
                return "invalid";
            }
        }

        private static string SafeHostFromString(string text)
        {
            Uri u;
            if (TryParseUri(text, out u)) return SafeHost(u);
            return "invalid";
        }

        private static bool TryToInt64(object o, out long v)
        {
            v = 0;
            if (o == null) return false;
            try
            {
                if (o is int) { v = (int)o; return true; }
                if (o is long) { v = (long)o; return true; }
                if (o is decimal) { v = Convert.ToInt64((decimal)o); return true; }
                if (o is double) { v = Convert.ToInt64((double)o); return true; }
                if (o is float) { v = Convert.ToInt64((float)o); return true; }
                if (o is string)
                {
                    return long.TryParse((string)o, NumberStyles.Integer, CultureInfo.InvariantCulture, out v);
                }
                return false;
            }
            catch (Exception)
            {
                return false;
            }
        }

        private static string Hex12(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Length <= 12 ? s : s.Substring(0, 12);
        }

        private static long NowMs()
        {
            return DateTime.UtcNow.Ticks / TimeSpan.TicksPerMillisecond;
        }

        private static string NowUtcString()
        {
            return DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        }

        private static string SafeEnv(string name)
        {
            try
            {
                string v = Environment.GetEnvironmentVariable(name);
                return v == null ? "" : v.Trim();
            }
            catch (Exception)
            {
                return "";
            }
        }

        private static int ReadIntEnv(string name, int def, int min)
        {
            string s = SafeEnv(name);
            if (s.Length == 0) return def;
            int v;
            if (!int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out v)) return def;
            if (v < min) v = min;
            return v;
        }
    }
}
