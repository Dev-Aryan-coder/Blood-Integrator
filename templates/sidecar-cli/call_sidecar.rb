# frozen_string_literal: true

# Runs a compiled Blood program safely: no shell, a timeout, and an output limit.
# Status: UNTESTED. Written without Ruby at hand, so try it before you rely on it.
# Needs Ruby 2.7 or newer. Uses only the standard library.

require 'open3'

module Sidecar
  class Error < StandardError; end

  STDERR_LIMIT = 64 * 1024

  # Returns the program's output when it exits with code 0. Raises Sidecar::Error when anything goes wrong.
  def self.run(program, args = [], input: '', timeout: 5, max_bytes: 1024 * 1024)
    raise ArgumentError, 'program must be a non-empty string' unless program.is_a?(String) && !program.empty?
    raise ArgumentError, 'timeout must be a positive number' unless timeout.is_a?(Numeric) && timeout.finite? && timeout.positive?
    raise ArgumentError, 'max_bytes must be a positive integer' unless max_bytes.is_a?(Integer) && max_bytes.positive?

    deadline = now + timeout
    # The [program, program] form starts the program directly, so no shell ever sees the arguments.
    Open3.popen3([program, program], *args) do |stdin, stdout, stderr, process|
      [stdin, stdout, stderr].each(&:binmode)
      # Read and write at the same time, so large input and output cannot block each other.
      background { write_all(stdin, input) }
      errors = background { read_and_drain(stderr, STDERR_LIMIT) }
      output = background { stdout.read(max_bytes + 1) || '' }

      if output.join(remaining(deadline)) && output.value.bytesize > max_bytes
        stop(process)
        raise Error, "sidecar output exceeded #{max_bytes} bytes"
      end
      unless output.join(0) && process.join(remaining(deadline))
        stop(process)
        raise Error, "sidecar timed out after #{timeout} seconds"
      end

      status = process.value
      unless status.success?
        reason = status.exited? ? "code #{status.exitstatus}" : "signal #{status.termsig}"
        detail = errors.join(1) ? errors.value.dup.force_encoding(Encoding::UTF_8).scrub.strip : ''
        raise Error, "sidecar exited with #{reason}#{detail.empty? ? '' : ": #{detail}"}"
      end
      output.value.dup.force_encoding(Encoding::UTF_8)
    end
  rescue SystemCallError => e
    raise Error, "could not run sidecar \"#{program}\": #{e.message}"
  end

  class << self
    private

    def now
      Process.clock_gettime(Process::CLOCK_MONOTONIC)
    end

    def remaining(deadline)
      [deadline - now, 0].max
    end

    def background
      Thread.new do
        Thread.current.report_on_exception = false
        yield
      end
    end

    def write_all(stdin, input)
      stdin.write(input)
    rescue Errno::EPIPE, Errno::EINVAL, IOError
      nil # The program may stop reading early; its exit code decides if that is a failure.
    ensure
      begin
        stdin.close
      rescue SystemCallError, IOError
        nil
      end
    end

    # Keeps reading after the limit without storing, so the program never blocks on a full pipe.
    def read_and_drain(stream, limit)
      kept = stream.read(limit) || ''
      nil while stream.read(64 * 1024)
      kept
    end

    def stop(process)
      Process.kill(:KILL, process.pid)
    rescue Errno::ESRCH
      nil # It already exited.
    end
  end
end
