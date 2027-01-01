import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Safe Java 17+ wrapper for calling a compiled sidecar binary.
 * Uses ProcessBuilder with an explicit argument list (no shell), timeout, and byte cap.
 */
public final class SidecarCaller {
    private SidecarCaller() {}

    public static String run(
            String binaryPath,
            List<String> args,
            String input,
            long timeoutMs,
            int maxBytes) throws IOException, InterruptedException {
        if (binaryPath == null || binaryPath.isBlank()) {
            throw new IllegalArgumentException("binaryPath must be a non-empty string.");
        }
        if (timeoutMs <= 0) {
            throw new IllegalArgumentException("timeoutMs must be positive.");
        }
        if (maxBytes <= 0 || maxBytes == Integer.MAX_VALUE) {
            throw new IllegalArgumentException("maxBytes must be between 1 and Integer.MAX_VALUE - 1.");
        }
        List<String> command = new ArrayList<>();
        command.add(binaryPath);
        if (args != null) {
            command.addAll(args);
        }

        ProcessBuilder pb = new ProcessBuilder(command);
        Process process = pb.start();

        ByteArrayOutputStream stdout = new ByteArrayOutputStream();
        ByteArrayOutputStream stderr = new ByteArrayOutputStream();

        // Start readers before writing stdin so large bidirectional payloads cannot deadlock.
        Thread outReader = new Thread(() -> readBounded(process.getInputStream(), stdout, maxBytes + 1, process::destroyForcibly));
        Thread errReader = new Thread(() -> readBounded(process.getErrorStream(), stderr, maxBytes, null));
        outReader.setDaemon(true);
        errReader.setDaemon(true);
        outReader.start();
        errReader.start();

        Thread inWriter = null;
        if (input != null && !input.isEmpty()) {
            byte[] inputBytes = input.getBytes(StandardCharsets.UTF_8);
            inWriter = new Thread(() -> {
                try (OutputStream stdin = process.getOutputStream()) {
                    stdin.write(inputBytes);
                    stdin.flush();
                } catch (IOException ignored) {
                    // Child exited early or closed stdin; exit/timeout checks report the failure.
                }
            });
            inWriter.setDaemon(true);
            inWriter.start();
        } else {
            process.getOutputStream().close();
        }

        boolean finished = process.waitFor(timeoutMs, TimeUnit.MILLISECONDS);
        if (!finished) {
            process.destroyForcibly();
            if (inWriter != null) inWriter.join(1000);
            outReader.join(1000);
            errReader.join(1000);
            throw new IOException("Sidecar timed out after " + timeoutMs + "ms.");
        }

        if (inWriter != null) inWriter.join(1000);
        outReader.join();
        errReader.join();

        if (stdout.size() > maxBytes) {
            throw new IOException("Sidecar stdout exceeded " + maxBytes + " bytes.");
        }
        int exitCode = process.exitValue();
        if (exitCode != 0) {
            String errText = stderr.toString(StandardCharsets.UTF_8).trim();
            String suffix = errText.isEmpty() ? "" : ": " + errText;
            throw new IOException("Sidecar exited with code " + exitCode + suffix);
        }
        return stdout.toString(StandardCharsets.UTF_8);
    }

    private static void readBounded(InputStream in, ByteArrayOutputStream out, int limit, Runnable onLimit) {
        byte[] buf = new byte[4096];
        int total = 0;
        try {
            int n;
            while ((n = in.read(buf)) != -1) {
                int remaining = limit - total;
                if (remaining > 0) {
                    int toWrite = Math.min(n, remaining);
                    out.write(buf, 0, toWrite);
                    total += toWrite;
                    // Stop endless output right away instead of reading it until the timeout.
                    if (total == limit && onLimit != null) onLimit.run();
                }
            }
        } catch (IOException ignored) {
            // Stream closed when process terminated; exit/timeout checks report the failure.
        }
    }

    public static void main(String[] args) throws Exception {
        if (args.length < 1) {
            System.err.println("Usage: java SidecarCaller <binary> [args...]");
            System.exit(2);
        }
        List<String> forwarded = new ArrayList<>();
        for (int i = 1; i < args.length; i++) {
            forwarded.add(args[i]);
        }
        System.out.print(run(args[0], forwarded, "", 5000, 1024 * 1024));
    }
}
