// 秘境星仪 — 全局滚轮低级钩子（WH_MOUSE_LL，独立线程 + 消息循环）
// 壁纸窗口收不到真实鼠标事件，滚轮是离散事件无法轮询，故用全局钩子监听；
// 回调只做入队（极快返回，避免触发 LowLevelHooksTimeout），由 UI 线程轮询 tick 消费。
// Windows 约定：HIWORD(mouseData) 有符号值，向上滚（远离用户）= +120，向下滚 = -120。
using System;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Threading;

namespace MijingXingyi
{
    internal class WheelHook
    {
        private readonly ConcurrentQueue<int> queue = new ConcurrentQueue<int>();
        private readonly object sync = new object();
        private Thread thread;
        private IntPtr hookHandle = IntPtr.Zero;
        private uint threadId;
        private LowLevelMouseProc proc; // 委托保活，防止被 GC 回收
        private volatile bool running;
        private volatile bool stopping;

        public bool IsActive
        {
            get { return running; }
        }

        // 非阻塞启动：不在 UI 线程等待钩子线程就绪；成功/失败由钩子线程自行记录日志
        public void Start()
        {
            lock (sync)
            {
                if (running) return;
                if (thread != null && thread.IsAlive) return;
                if (thread != null)
                {
                    // 残留的已退出线程引用：清理后允许重试
                    thread = null;
                    threadId = 0;
                }
                stopping = false;
                proc = HookProc;
                Thread t = new Thread(HookThreadProc);
                t.IsBackground = true;
                t.Name = "XgWheelHook";
                thread = t;
                try
                {
                    t.Start();
                }
                catch (Exception ex)
                {
                    Log.Error("[wheel] start hook thread failed: " + ex.Message);
                    thread = null;
                    threadId = 0;
                }
            }
        }

        public void Stop(string reason)
        {
            Thread t;
            uint tid;
            bool wasRunning = running;
            lock (sync)
            {
                t = thread;
                if (t == null)
                {
                    DiscardQueue();
                    return;
                }
                if (stopping) return;
                stopping = true;
                tid = threadId;
                running = false;
            }
            try
            {
                if (tid != 0)
                {
                    NativeMethods.PostThreadMessageW(tid, NativeMethods.WM_QUIT, IntPtr.Zero, IntPtr.Zero);
                }
            }
            catch (Exception ex)
            {
                Log.Warn("[wheel] PostThreadMessage failed: " + ex.Message);
            }
            bool exited = false;
            try
            {
                exited = t.Join(1500);
            }
            catch (Exception)
            {
                try { exited = !t.IsAlive; }
                catch (Exception) { exited = false; }
            }
            // 清空未消费的滚轮事件
            DiscardQueue();
            if (!exited)
            {
                // 超时：保留 thread/threadId 引用，旧线程仍可能持有钩子；
                // 其退出时会在 finally 中清理自身引用，之后可重新 Start
                Log.Warn("[wheel] hook thread did not exit in 1.5s; keeping reference");
                return;
            }
            lock (sync)
            {
                if (ReferenceEquals(thread, t))
                {
                    thread = null;
                    threadId = 0;
                    stopping = false;
                }
            }
            if (wasRunning)
            {
                Log.Info("[wheel] hook stopped" + (string.IsNullOrEmpty(reason) ? "" : " (" + reason + ")"));
            }
        }

        private void DiscardQueue()
        {
            int dummy;
            while (queue.TryDequeue(out dummy)) { }
        }

        public bool TryDequeue(out int delta)
        {
            return queue.TryDequeue(out delta);
        }

        private void HookThreadProc()
        {
            try
            {
                lock (sync)
                {
                    if (stopping)
                    {
                        // Start 后立刻 Stop：不安装钩子直接退出
                        if (ReferenceEquals(thread, Thread.CurrentThread))
                        {
                            thread = null;
                            threadId = 0;
                            stopping = false;
                        }
                        return;
                    }
                    threadId = (uint)NativeMethods.GetCurrentThreadId();
                }
                // 先强制创建线程消息队列，确保后续 PostThreadMessage(WM_QUIT) 不会丢失
                MSG dummy;
                NativeMethods.PeekMessageW(out dummy, IntPtr.Zero, 0, 0, 0);
                if (stopping) return;
                IntPtr hMod = NativeMethods.GetModuleHandleW(null);
                IntPtr h = NativeMethods.SetWindowsHookExW(NativeMethods.WH_MOUSE_LL, proc, hMod, 0);
                if (h == IntPtr.Zero)
                {
                    Log.Error("[wheel] SetWindowsHookEx(WH_MOUSE_LL) failed: win32=" + Marshal.GetLastWin32Error());
                    return;
                }
                hookHandle = h;
                running = true;
                Log.Info("[wheel] global wheel hook started");

                MSG msg;
                while (true)
                {
                    int r = NativeMethods.GetMessageW(out msg, IntPtr.Zero, 0, 0);
                    if (r == 0 || r == -1) break;
                    if (msg.message == NativeMethods.WM_QUIT) break;
                    // 低级钩子回调由系统在消息循环中直接调用，无需 Translate/Dispatch 处理输入
                }
            }
            catch (Exception ex)
            {
                Log.Error("[wheel] hook thread exception: " + ex);
            }
            finally
            {
                running = false;
                if (hookHandle != IntPtr.Zero)
                {
                    try { NativeMethods.UnhookWindowsHookEx(hookHandle); }
                    catch (Exception) { }
                    hookHandle = IntPtr.Zero;
                }
                // 失败/退出路径统一清理自身引用，保证后续 Start 可重试
                lock (sync)
                {
                    if (ReferenceEquals(thread, Thread.CurrentThread))
                    {
                        thread = null;
                        threadId = 0;
                        stopping = false;
                    }
                }
            }
        }

        private IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam)
        {
            try
            {
                if (nCode >= 0 && wParam.ToInt64() == NativeMethods.WM_MOUSEWHEEL)
                {
                    MSLLHOOKSTRUCT info = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));
                    int delta = unchecked((short)((info.mouseData >> 16) & 0xFFFF));
                    if (delta != 0)
                    {
                        queue.Enqueue(delta);
                    }
                }
            }
            catch (Exception)
            {
                // 钩子回调内绝不抛异常
            }
            return NativeMethods.CallNextHookEx(hookHandle, nCode, wParam, lParam);
        }
    }
}
