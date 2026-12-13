"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "code_runner_tools",
    "display_name": {
        "en": "Code Runner Tools"
    },
    "description": {
        "en": "Operit 1 Code Runner on the Operit 2 host: JavaScript in-process and via Node, Python in a persistent venv, Ruby, Go, Rust, C, and C++, from code strings or files, with Node and Python package installers and a per-language self-test. Every option has a stored default in Code Runner settings, none is hidden. Languages run in the terminal environment and must be installed there, the self-test reports which are present."
    },
    "category": "Development",
    "tools": [
        {
            "name": "run_javascript_es5",
            "description": {
                "en": "Run JavaScript in-process, no terminal needed. Captures console.log, warn, error, and the final return value. Promises are awaited."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "JavaScript code to execute."
                    },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "run_javascript_file",
            "description": {
                "en": "Run a JavaScript file in-process. Captures console output and the return value."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the JavaScript file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "run_javascript_node",
            "description": {
                "en": "Run JavaScript with Node.js in the persistent Node workspace, so installed packages resolve. Returns output and exit code."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "JavaScript code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "node_flags",
                    "description": {
                        "en": "Node interpreter flags, e.g. --trace-warnings. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_javascript_node_file",
            "description": {
                "en": "Run a JavaScript file with Node.js from the persistent Node workspace."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the JavaScript file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "node_flags",
                    "description": {
                        "en": "Node interpreter flags. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "install_node_packages",
            "description": {
                "en": "Install packages into the persistent Node workspace ($HOME/.code_runner/node by default)."
            },
            "parameters": [
                {
                    "name": "packages",
                    "description": {
                        "en": "Package names separated by |, e.g. axios|lodash|@types/node."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "save_dev",
                    "description": {
                        "en": "Install as dev dependency. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "package_manager",
                    "description": {
                        "en": "pnpm, npm, yarn, or bun. Default is the configured manager (pnpm)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds. Default is the configured value."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "install_python_packages",
            "description": {
                "en": "Install Python packages into the persistent venv (~/.code_runner/py by default) with pip."
            },
            "parameters": [
                {
                    "name": "packages",
                    "description": {
                        "en": "Package names separated by |, e.g. numpy|pydantic==2.*."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "upgrade",
                    "description": {
                        "en": "Upgrade already installed packages, pip -U. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "pip_flags",
                    "description": {
                        "en": "Extra raw pip flags, e.g. --index-url URL."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds. Default is the configured value."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "run_python",
            "description": {
                "en": "Run Python in the persistent venv, so installed packages resolve."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "Python code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "python_flags",
                    "description": {
                        "en": "Python interpreter flags, e.g. -O or -u. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_python_file",
            "description": {
                "en": "Run a Python file in the persistent venv."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the Python file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "python_flags",
                    "description": {
                        "en": "Python interpreter flags. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_ruby",
            "description": {
                "en": "Run Ruby code."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "Ruby code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "ruby_flags",
                    "description": {
                        "en": "Ruby interpreter flags, e.g. --jit. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_ruby_file",
            "description": {
                "en": "Run a Ruby file."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the Ruby file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "ruby_flags",
                    "description": {
                        "en": "Ruby interpreter flags. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_go",
            "description": {
                "en": "Compile and run Go code."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "Go code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "build_flags",
                    "description": {
                        "en": "Go build flags, e.g. -ldflags=-s. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_go_file",
            "description": {
                "en": "Compile and run a Go file."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the Go file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "build_flags",
                    "description": {
                        "en": "Go build flags. Default is the configured value (empty)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_rust",
            "description": {
                "en": "Compile and run Rust code as a single-file Cargo project with no dependencies."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "Rust code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "cargo_flags",
                    "description": {
                        "en": "Cargo build flags. Default is the configured value (--release). Empty string means debug build."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_rust_file",
            "description": {
                "en": "Compile and run a Rust file as a single-file Cargo project."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the Rust file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "cargo_flags",
                    "description": {
                        "en": "Cargo build flags. Default is the configured value (--release). Empty string means debug build."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_c",
            "description": {
                "en": "Compile and run C code."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "C code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "compile_flags",
                    "description": {
                        "en": "Compile flags. Default is the configured value (-O3 -march=native -fopenmp)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_c_file",
            "description": {
                "en": "Compile and run a C file."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the C file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "compile_flags",
                    "description": {
                        "en": "Compile flags. Default is the configured value (-O3 -march=native -fopenmp)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_cpp",
            "description": {
                "en": "Compile and run C++ code."
            },
            "parameters": [
                {
                    "name": "script",
                    "description": {
                        "en": "C++ code to execute."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "compile_flags",
                    "description": {
                        "en": "Compile flags. Default is the configured value (-O3 -march=native -fopenmp)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "run_cpp_file",
            "description": {
                "en": "Compile and run a C++ file."
            },
            "parameters": [
                {
                    "name": "file_path",
                    "description": {
                        "en": "Path to the C++ file in the terminal environment."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "compile_flags",
                    "description": {
                        "en": "Compile flags. Default is the configured value (-O3 -march=native -fopenmp)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "script_args",
                    "description": {
                        "en": "Arguments passed to the program, separated by |, e.g. arg1|arg with space|--name=alice."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdin",
                    "description": {
                        "en": "Text fed to the program on standard input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (120000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "working_directory",
                    "description": {
                        "en": "Directory to run in. Default is the terminal default."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "env",
                    "description": {
                        "en": "Environment variables as an object, e.g. {\"FOO\": \"bar\"}."
                    },
                    "type": "object",
                    "required": false
                }
            ]
        },
        {
            "name": "main",
            "description": {
                "en": "Self-test every language: version check plus a hello run. Languages not installed are reported as not installed, not as failures."
            },
            "parameters": [
                {
                    "name": "languages",
                    "description": {
                        "en": "Comma-separated subset: javascript, node, python, ruby, go, rust, c, cpp. Default is all."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "get_code_runner_settings",
            "description": {
                "en": "Show every Code Runner default: timeouts, workspaces, binaries, flags, mirror, and output cap."
            },
            "parameters": []
        },
        {
            "name": "update_code_runner_settings",
            "description": {
                "en": "Change Code Runner settings. Only fields given change. Every option is exposed, none is hidden."
            },
            "parameters": [
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Default timeout, 1000-3600000 ms."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "executor_key",
                    "description": {
                        "en": "Hidden executor key, commands share one login context."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "temp_dir",
                    "description": {
                        "en": "Temporary script and build directory."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "node_workspace_dir",
                    "description": {
                        "en": "Persistent Node workspace directory."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "python_venv_dir",
                    "description": {
                        "en": "Persistent Python venv directory."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "keep_temp_files",
                    "description": {
                        "en": "Keep temporary files after runs, for debugging."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "max_output_chars",
                    "description": {
                        "en": "Output cap, 1000-1000000 characters. Truncation is marked."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "node_binary",
                    "description": {
                        "en": "Node binary name or path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "node_flags",
                    "description": {
                        "en": "Default Node flags, empty for none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "node_package_manager",
                    "description": {
                        "en": "pnpm, npm, yarn, or bun."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "python_binary",
                    "description": {
                        "en": "Python binary used to create the venv."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "python_flags",
                    "description": {
                        "en": "Default Python flags, empty for none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "ruby_binary",
                    "description": {
                        "en": "Ruby binary name or path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "ruby_flags",
                    "description": {
                        "en": "Default Ruby flags, empty for none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "go_binary",
                    "description": {
                        "en": "Go binary name or path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "go_build_flags",
                    "description": {
                        "en": "Default Go build flags, empty for none."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "cargo_binary",
                    "description": {
                        "en": "Cargo binary name or path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "cargo_flags",
                    "description": {
                        "en": "Default Cargo flags, empty string means debug build."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "rust_edition",
                    "description": {
                        "en": "2015, 2018, 2021, or 2024."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "cargo_mirror",
                    "description": {
                        "en": "none, ustc, or custom. Operit 1 forced ustc."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "cargo_mirror_index",
                    "description": {
                        "en": "Custom mirror registry index URL."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "rustup_auto_default",
                    "description": {
                        "en": "Run rustup default stable when no toolchain is configured."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "c_compiler",
                    "description": {
                        "en": "C compiler binary name or path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "c_compile_flags",
                    "description": {
                        "en": "Default C compile flags."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "cpp_compiler",
                    "description": {
                        "en": "C++ compiler binary name or path."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "cpp_compile_flags",
                    "description": {
                        "en": "Default C++ compile flags."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("../config.js");
const runner = __importStar(require("../runner.js"));
function fileDeps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
async function deps() {
    const config = await (0, config_js_1.loadCodeRunnerConfig)(fileDeps());
    return {
        config,
        exec: async (command, timeoutMs) => {
            const result = await Tools.System.terminal.hiddenExec(command, {
                executorKey: config.executorKey,
                timeoutMs,
            });
            return {
                output: result.output ?? "",
                exitCode: typeof result.exitCode === "number" ? result.exitCode : 1,
                timedOut: result.timedOut === true,
            };
        },
        readFile: async (path) => {
            const file = await Tools.Files.read(path);
            return typeof file === "string" ? file : file.content ?? "";
        },
        now: () => Date.now(),
        random: () => Math.random(),
    };
}
function wrap(handler) {
    return (params) => handler(params ?? {}).then((result) => { complete({ success: true, data: result }); }, (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); });
}
function tool(fn) {
    return wrap(async (params) => fn(await deps(), params));
}
async function getSettings() {
    return (0, config_js_1.loadCodeRunnerConfig)(fileDeps());
}
const FIELD_MAP = {
    timeout_ms: "timeoutMs",
    executor_key: "executorKey",
    temp_dir: "tempDir",
    node_workspace_dir: "nodeWorkspaceDir",
    python_venv_dir: "pythonVenvDir",
    keep_temp_files: "keepTempFiles",
    max_output_chars: "maxOutputChars",
    node_binary: "nodeBinary",
    node_flags: "nodeFlags",
    node_package_manager: "nodePackageManager",
    python_binary: "pythonBinary",
    python_flags: "pythonFlags",
    ruby_binary: "rubyBinary",
    ruby_flags: "rubyFlags",
    go_binary: "goBinary",
    go_build_flags: "goBuildFlags",
    cargo_binary: "cargoBinary",
    cargo_flags: "cargoFlags",
    rust_edition: "rustEdition",
    cargo_mirror: "cargoMirror",
    cargo_mirror_index: "cargoMirrorIndex",
    rustup_auto_default: "rustupAutoDefault",
    c_compiler: "cCompiler",
    c_compile_flags: "cCompileFlags",
    cpp_compiler: "cppCompiler",
    cpp_compile_flags: "cppCompileFlags",
};
async function updateSettings(params) {
    const stored = await (0, config_js_1.loadCodeRunnerConfig)(fileDeps());
    const next = { ...stored };
    for (const [param, field] of Object.entries(FIELD_MAP)) {
        if (params[param] !== undefined)
            next[field] = params[param];
    }
    const normalized = (0, config_js_1.normalizeCodeRunnerConfig)(next);
    await (0, config_js_1.saveCodeRunnerConfig)(fileDeps(), normalized);
    return normalized;
}
exports.run_javascript_es5 = tool((_d, p) => runner.runJavascriptEs5(p));
exports.run_javascript_file = tool(runner.runJavascriptFile);
exports.run_javascript_node = tool(runner.runJavascriptNode);
exports.run_javascript_node_file = tool(runner.runJavascriptNodeFile);
exports.install_node_packages = tool(runner.installNodePackages);
exports.install_python_packages = tool(runner.installPythonPackages);
exports.run_python = tool(runner.runPython);
exports.run_python_file = tool(runner.runPythonFile);
exports.run_ruby = tool(runner.runRuby);
exports.run_ruby_file = tool(runner.runRubyFile);
exports.run_go = tool(runner.runGo);
exports.run_go_file = tool(runner.runGoFile);
exports.run_rust = tool(runner.runRust);
exports.run_rust_file = tool(runner.runRustFile);
exports.run_c = tool(runner.runC);
exports.run_c_file = tool(runner.runCFile);
exports.run_cpp = tool(runner.runCpp);
exports.run_cpp_file = tool(runner.runCppFile);
exports.main = tool(runner.codeRunnerSelfTest);
exports.get_code_runner_settings = wrap(getSettings);
exports.update_code_runner_settings = wrap(updateSettings);
