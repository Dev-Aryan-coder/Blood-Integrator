// Runs the Blood program on a small sample. Status: UNTESTED.
// rustc --edition 2021 try_sidecar.rs -o bin/try-sidecar && ./bin/try-sidecar [program] [args...]
mod call_sidecar;

use call_sidecar::{run_sidecar, Options};

fn main() {
    let given: Vec<String> = std::env::args().skip(1).collect();
    let program = given.first().map_or("./bin/blood-wordcount", String::as_str);
    let args: Vec<&str> = given.iter().skip(1).map(String::as_str).collect();
    let options = Options {
        input: "hello world\nsecond line\n",
        ..Options::default()
    };
    match run_sidecar(program, &args, options) {
        Ok(output) => println!("{}", output.trim()),
        Err(message) => {
            eprintln!("{message}");
            std::process::exit(1);
        }
    }
}
