// Runs a compiled Blood program safely: no shell, a timeout, and an output limit.
// Needs .NET Core 3.0 or newer. Older frameworks skip this file, so it cannot break their build.
#if NETCOREAPP
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace BloodSidecar
{
    public static class SidecarCaller
    {
        private const int StderrLimit = 64 * 1024;

        /// <summary>Returns the program's output as UTF-8 text when it exits with code 0.</summary>
        /// <exception cref="TimeoutException">The program took longer than timeoutMs and was stopped.</exception>
        /// <exception cref="IOException">It could not start, failed, or printed more than maxBytes.</exception>
        public static string Run(string program, IEnumerable<string> args, string input = "", int timeoutMs = 5000, int maxBytes = 1024 * 1024)
        {
            if (string.IsNullOrWhiteSpace(program)) throw new ArgumentException("program must be a non-empty string.", nameof(program));
            if (args == null) throw new ArgumentNullException(nameof(args));
            if (input == null) throw new ArgumentNullException(nameof(input));
            if (timeoutMs <= 0) throw new ArgumentOutOfRangeException(nameof(timeoutMs), "timeoutMs must be positive.");
            if (maxBytes <= 0) throw new ArgumentOutOfRangeException(nameof(maxBytes), "maxBytes must be positive.");

            var info = new ProcessStartInfo(program)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            foreach (string arg in args) info.ArgumentList.Add(arg);

            using (var process = new Process { StartInfo = info })
            {
                var clock = Stopwatch.StartNew();
                try
                {
                    process.Start();
                }
                catch (Exception e) when (e is Win32Exception || e is InvalidOperationException)
                {
                    throw new IOException("Could not start sidecar \"" + program + "\": " + e.Message, e);
                }

                // Read and write at the same time, so large input and output cannot block each other.
                byte[] inputBytes = Encoding.UTF8.GetBytes(input);
                Background(() => WriteAll(process.StandardInput.BaseStream, inputBytes));
                Task<byte[]> errors = Background(() => ReadUpTo(process.StandardError.BaseStream, StderrLimit, true));
                Task<byte[]> output = Background(() => ReadUpTo(process.StandardOutput.BaseStream, maxBytes + 1L, false));

                bool outputEnded = output.Wait(Remaining(clock, timeoutMs));
                if (outputEnded && output.Result.Length > maxBytes)
                {
                    Stop(process);
                    throw new IOException("Sidecar output exceeded " + maxBytes + " bytes.");
                }
                if (!outputEnded || !process.WaitForExit(Remaining(clock, timeoutMs)))
                {
                    Stop(process);
                    throw new TimeoutException("Sidecar timed out after " + timeoutMs + " ms.");
                }
                if (process.ExitCode != 0)
                {
                    string detail = errors.Wait(1000) ? Encoding.UTF8.GetString(errors.Result).Trim() : "";
                    throw new IOException("Sidecar exited with code " + process.ExitCode + (detail.Length > 0 ? ": " + detail : "."));
                }
                return Encoding.UTF8.GetString(output.Result);
            }
        }

        private static int Remaining(Stopwatch clock, int timeoutMs)
        {
            return (int)Math.Max(0, timeoutMs - clock.ElapsedMilliseconds);
        }

        // Own threads, so waiting on a program cannot use up the thread pool of a busy web server.
        private static Task<T> Background<T>(Func<T> work)
        {
            return Task.Factory.StartNew(work, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        }

        private static bool WriteAll(Stream stdin, byte[] bytes)
        {
            try
            {
                using (stdin) stdin.Write(bytes, 0, bytes.Length);
                return true;
            }
            catch (Exception e) when (e is IOException || e is ObjectDisposedException)
            {
                return false; // The program may stop reading early; its exit code decides if that is a failure.
            }
        }

        // With drain, keeps reading after the limit without storing, so the program never blocks on a full pipe.
        private static byte[] ReadUpTo(Stream stream, long limit, bool drain)
        {
            using (var kept = new MemoryStream())
            {
                var buffer = new byte[16 * 1024];
                try
                {
                    int read;
                    while ((drain || kept.Length < limit) && (read = stream.Read(buffer, 0, buffer.Length)) > 0)
                    {
                        kept.Write(buffer, 0, (int)Math.Min(read, limit - kept.Length));
                    }
                }
                catch (Exception e) when (e is IOException || e is ObjectDisposedException)
                {
                    // The pipe closed because the program was stopped.
                }
                return kept.ToArray();
            }
        }

        private static void Stop(Process process)
        {
            try
            {
#if NETCOREAPP3_0_OR_GREATER
                process.Kill(true);
#else
                process.Kill();
#endif
                process.WaitForExit(1000);
            }
            catch (Exception e) when (e is InvalidOperationException || e is Win32Exception || e is AggregateException)
            {
                // It already exited.
            }
        }
    }
}
#endif
