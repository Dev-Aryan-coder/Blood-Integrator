# frozen_string_literal: true

# Runs the Blood program on a small sample: ruby try_sidecar.rb [program] [args...]
# Status: UNTESTED.

require_relative 'call_sidecar'

program = ARGV.first || File.join(__dir__, 'bin', 'blood-wordcount')
puts Sidecar.run(program, ARGV.drop(1), input: "hello world\nsecond line\n").strip
