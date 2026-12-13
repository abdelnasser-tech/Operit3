"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "toolbox_tools",
    "display_name": { "en": "Toolbox Tools" },
    "description": {
        "en": "Operit 1 Toolbox parity: calculator, statistics, unit conversion, hex dump/search/patch, table file conversion (csv, tsv, json, markdown), readable web page reader, ffmpeg/ffprobe presets, SQL viewer, HTML packager, Android intent, send broadcast, performance monitor, UI debugger, tool tester, help, and avatar backend inspection. Every option has a stored default in Toolbox settings, none is hidden."
    },
    "category": "Utility",
    "tools": [
        { "name": "calculator", "description": { "en": "Evaluate a math expression exactly instead of estimating: + - * / % ^, parentheses, implicit multiplication (2pi), postfix factorial (5!), constants pi tau e phi, functions sin cos tan asin acos atan atan2 sinh cosh tanh sqrt cbrt abs ln log log2 log10 exp floor ceil round trunc sign min max pow hypot gcd lcm mod fact deg rad. Trig uses the configured angle unit unless angle_unit is given." }, "parameters": [
            { "name": "expression", "description": { "en": "Expression, e.g. sqrt(2)^2 + sin(30) or 2pi*r." }, "type": "string", "required": true },
            { "name": "angle_unit", "description": { "en": "deg, rad, or grad for trig. Default is the configured unit (deg)." }, "type": "string", "required": false },
            { "name": "notation", "description": { "en": "auto, fixed, scientific, or engineering. Default is the configured notation (auto)." }, "type": "string", "required": false },
            { "name": "decimal_places", "description": { "en": "Decimal places for fixed, scientific, and engineering notation, 0-15. Default is the configured value (10)." }, "type": "number", "required": false },
            { "name": "significant_digits", "description": { "en": "Significant digits for auto notation, 1-17. Default is the configured value (12)." }, "type": "number", "required": false },
            { "name": "variables_json", "description": { "en": "JSON object of variable values, e.g. {\"r\": 3}. Names are case-insensitive." }, "type": "string", "required": false }
        ] },
        { "name": "statistics", "description": { "en": "Descriptive statistics for a list of numbers: count, sum, mean, median, mode, min, max, range, population and sample variance and standard deviation, quartiles, and IQR." }, "parameters": [
            { "name": "values", "description": { "en": "Numbers separated by commas, spaces, or newlines, or a JSON array like [1, 2, 3]." }, "type": "string", "required": true }
        ] },
        { "name": "unit_convert", "description": { "en": "Convert between units: length, mass, volume, time, speed, area, data, energy, pressure, angle, and temperature (c, f, k). Use unit_list for every unit name." }, "parameters": [
            { "name": "value", "description": { "en": "Value to convert." }, "type": "number", "required": true },
            { "name": "from", "description": { "en": "Source unit, e.g. lb, mi, gal, f, gib." }, "type": "string", "required": true },
            { "name": "to", "description": { "en": "Target unit in the same category, e.g. kg, km, l, c, gb." }, "type": "string", "required": true },
            { "name": "decimal_places", "description": { "en": "Decimal places in the formatted result, 0-15. Default is the configured value (6). The raw result is also returned." }, "type": "number", "required": false }
        ] },
        { "name": "unit_list", "description": { "en": "List every unit unit_convert accepts, grouped by category." }, "parameters": [] },
        { "name": "hex_dump", "description": { "en": "Hex dump a file (or base64 data): address, hex bytes, and ASCII gutter. Read-only." }, "parameters": [
            { "name": "path", "description": { "en": "File path to dump. Give path or data_base64." }, "type": "string", "required": false },
            { "name": "data_base64", "description": { "en": "Base64 data to dump instead of a file." }, "type": "string", "required": false },
            { "name": "offset", "description": { "en": "Start byte offset. Default 0." }, "type": "number", "required": false },
            { "name": "length", "description": { "en": "Bytes to dump. Default is to the end, capped by the configured max bytes." }, "type": "number", "required": false },
            { "name": "bytes_per_line", "description": { "en": "8, 16, or 32. Default is the configured value (16)." }, "type": "number", "required": false },
            { "name": "uppercase", "description": { "en": "Uppercase hex. Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "show_ascii", "description": { "en": "Show the ASCII gutter. Default is the configured value (true)." }, "type": "boolean", "required": false }
        ] },
        { "name": "hex_search", "description": { "en": "Search a file (or base64 data) for a hex byte pattern or a text string. Returns every match offset, decimal and hex. Read-only." }, "parameters": [
            { "name": "path", "description": { "en": "File path to search. Give path or data_base64." }, "type": "string", "required": false },
            { "name": "data_base64", "description": { "en": "Base64 data to search instead of a file." }, "type": "string", "required": false },
            { "name": "hex_pattern", "description": { "en": "Hex bytes to find, e.g. 89504e47 or 89 50 4e 47. Give hex_pattern or text_pattern." }, "type": "string", "required": false },
            { "name": "text_pattern", "description": { "en": "UTF-8 text to find instead of hex bytes." }, "type": "string", "required": false },
            { "name": "max_matches", "description": { "en": "Stop after this many matches, 1-10000. Default 100." }, "type": "number", "required": false }
        ] },
        { "name": "hex_patch", "description": { "en": "Patch bytes in a file at an offset with hex bytes or UTF-8 text. Reports old and new bytes. Use dry_run to preview without writing, output_path to write a copy instead of editing in place." }, "parameters": [
            { "name": "path", "description": { "en": "File to patch." }, "type": "string", "required": true },
            { "name": "offset", "description": { "en": "Byte offset to patch at." }, "type": "number", "required": true },
            { "name": "hex_bytes", "description": { "en": "Replacement hex bytes, e.g. deadbeef. Give hex_bytes or text." }, "type": "string", "required": false },
            { "name": "text", "description": { "en": "Replacement UTF-8 text instead of hex bytes." }, "type": "string", "required": false },
            { "name": "allow_extend", "description": { "en": "Allow the patch to grow the file past its current end (gap filled with zero bytes). Default false." }, "type": "boolean", "required": false },
            { "name": "output_path", "description": { "en": "Write the patched bytes here instead of editing path in place." }, "type": "string", "required": false },
            { "name": "dry_run", "description": { "en": "Preview old and new bytes without writing anything. Default false." }, "type": "boolean", "required": false }
        ] },
        { "name": "file_convert", "description": { "en": "Convert a table between csv, tsv, json (array of objects), and markdown table formats. Reads text or a file, returns the converted text, and writes it when output_path is given." }, "parameters": [
            { "name": "text", "description": { "en": "Table text to convert. Give text or input_path." }, "type": "string", "required": false },
            { "name": "input_path", "description": { "en": "File to read the table from instead of text." }, "type": "string", "required": false },
            { "name": "output_path", "description": { "en": "Write the converted table to this file as well as returning it." }, "type": "string", "required": false },
            { "name": "from_format", "description": { "en": "csv, tsv, json, or markdown. Default is the configured format (csv)." }, "type": "string", "required": false },
            { "name": "to_format", "description": { "en": "csv, tsv, json, or markdown. Default is the configured format (json)." }, "type": "string", "required": false },
            { "name": "delimiter", "description": { "en": "csv delimiter: comma, semicolon, pipe, or tab character. Default is the configured delimiter (comma). Ignored for tsv." }, "type": "string", "required": false },
            { "name": "header_row", "description": { "en": "First row is a header row. Default is the configured value (true). Markdown output always has a header." }, "type": "boolean", "required": false },
            { "name": "infer_types", "description": { "en": "Infer numbers, booleans, and null from cells. Default is the configured value (true)." }, "type": "boolean", "required": false },
            { "name": "json_indent", "description": { "en": "JSON indent spaces, 0-8. Default is the configured value (2)." }, "type": "number", "required": false }
        ] },
        { "name": "reader_fetch", "description": { "en": "Fetch a web page and return its readable text: title, description, headings, paragraphs, and lists, with navigation and scripts stripped. Raw mode fetches HTML directly and extracts locally; visit mode uses the host page visit. This is not a browser and does not run page JavaScript in raw mode." }, "parameters": [
            { "name": "url", "description": { "en": "Page URL, http or https." }, "type": "string", "required": true },
            { "name": "mode", "description": { "en": "raw or visit. Default is the configured mode (raw)." }, "type": "string", "required": false },
            { "name": "max_chars", "description": { "en": "Output cap in characters, 1000-200000. Default is the configured value (30000)." }, "type": "number", "required": false },
            { "name": "include_links", "description": { "en": "Append the page link list. Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "include_image_links", "description": { "en": "Append image URLs. Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "user_agent", "description": { "en": "User agent override. Default is the configured value (empty means host default)." }, "type": "string", "required": false },
            { "name": "user_agent_preset", "description": { "en": "Host user agent preset, visit mode only. Default is the configured value (empty means host default)." }, "type": "string", "required": false },
            { "name": "headers_json", "description": { "en": "JSON object of extra request headers, e.g. {\"Accept-Language\": \"en\"}." }, "type": "string", "required": false }
        ] },
        { "name": "ffmpeg_run", "description": { "en": "Run ffmpeg in the terminal environment with a preset: convert, extract_audio, trim, resize, gif, thumbnail, extract_frames, or custom. Only options you set become flags. Use dry_run to see the exact command without running it. Needs ffmpeg installed in the terminal environment; ffmpeg_probe checks the input first." }, "parameters": [
            { "name": "preset", "description": { "en": "convert, extract_audio, trim, resize, gif, thumbnail, extract_frames, or custom." }, "type": "string", "required": true },
            { "name": "input", "description": { "en": "Input media path in the terminal environment." }, "type": "string", "required": true },
            { "name": "output", "description": { "en": "Output path. For extract_frames use a pattern like frame-%04d.png." }, "type": "string", "required": true },
            { "name": "video_codec", "description": { "en": "Video codec token, e.g. libx264, libx265, copy. Unset means ffmpeg default for the output format." }, "type": "string", "required": false },
            { "name": "audio_codec", "description": { "en": "Audio codec token, e.g. aac, libmp3lame, copy. Unset means ffmpeg default." }, "type": "string", "required": false },
            { "name": "crf", "description": { "en": "Constant rate factor, 0-51. Unset means encoder default." }, "type": "number", "required": false },
            { "name": "encoder_preset", "description": { "en": "Encoder preset token, e.g. ultrafast, medium, slow. Unset means encoder default." }, "type": "string", "required": false },
            { "name": "video_bitrate", "description": { "en": "Video bitrate token, e.g. 2M or 800k." }, "type": "string", "required": false },
            { "name": "audio_bitrate", "description": { "en": "Audio bitrate token, e.g. 128k." }, "type": "string", "required": false },
            { "name": "width", "description": { "en": "Output width in pixels, 2-16384. Height scales to keep aspect when height is unset." }, "type": "number", "required": false },
            { "name": "height", "description": { "en": "Output height in pixels, 2-16384. Width scales to keep aspect when width is unset." }, "type": "number", "required": false },
            { "name": "fps", "description": { "en": "Frames per second, 0.01-240." }, "type": "number", "required": false },
            { "name": "start_seconds", "description": { "en": "Trim start in seconds. Trim preset only." }, "type": "number", "required": false },
            { "name": "duration_seconds", "description": { "en": "Trim or gif duration in seconds." }, "type": "number", "required": false },
            { "name": "timestamp_seconds", "description": { "en": "Thumbnail timestamp in seconds. Default 0." }, "type": "number", "required": false },
            { "name": "overwrite", "description": { "en": "Overwrite an existing output (-y). When false, ffmpeg refuses to overwrite (-n). Default is the configured value (false)." }, "type": "boolean", "required": false },
            { "name": "extra_args", "description": { "en": "Extra raw ffmpeg arguments appended before the output path. Default is the configured value (empty)." }, "type": "string", "required": false },
            { "name": "binary", "description": { "en": "ffmpeg binary name or path. Default is the configured value (ffmpeg)." }, "type": "string", "required": false },
            { "name": "timeout_ms", "description": { "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (300000)." }, "type": "number", "required": false },
            { "name": "dry_run", "description": { "en": "Return the exact command without running it. Default false." }, "type": "boolean", "required": false }
        ] },
        { "name": "ffmpeg_probe", "description": { "en": "Run ffprobe on a media file and return format and stream info as JSON." }, "parameters": [
            { "name": "input", "description": { "en": "Media path in the terminal environment." }, "type": "string", "required": true },
            { "name": "binary", "description": { "en": "ffprobe binary name or path. Default is the configured value (ffprobe)." }, "type": "string", "required": false },
            { "name": "timeout_ms", "description": { "en": "Timeout in milliseconds, 1000-3600000. Default is the configured value (300000)." }, "type": "number", "required": false }
        ] },
        {"name": "sql_inspect", "description": {"en": "Inspect a SQLite database file header without any binary: page size, encoding, WAL mode, schema cookie and format, user version, application id, freelist pages, and the SQLite version that wrote it. Read-only."}, "parameters": [{"name": "path", "description": {"en": "SQLite database file path."}, "type": "string", "required": true}]},
        {"name": "sql_query", "description": {"en": "SQL viewer: run sqlite3 in the terminal environment against a database file. Modes: tables, schema, indexes, views, triggers, pragma, integrity, query. Read-only by default (one SELECT/WITH/EXPLAIN/PRAGMA, write keywords rejected, -readonly passed); set readonly false only for deliberate writes. SELECT without LIMIT gets the configured max rows."}, "parameters": [{"name": "path", "description": {"en": "SQLite database file path in the terminal environment."}, "type": "string", "required": true}, {"name": "mode", "description": {"en": "tables, schema, indexes, views, triggers, pragma, integrity, or query. Default tables."}, "type": "string", "required": false}, {"name": "query", "description": {"en": "SQL statement for mode query."}, "type": "string", "required": false}, {"name": "table", "description": {"en": "Table name for mode schema or pragma, e.g. pragma table_info for one table."}, "type": "string", "required": false}, {"name": "pragma", "description": {"en": "PRAGMA name for mode pragma. Default table_list."}, "type": "string", "required": false}, {"name": "readonly", "description": {"en": "Read-only guard. Default is the configured value (true)."}, "type": "boolean", "required": false}, {"name": "max_rows", "description": {"en": "Row cap for SELECT without LIMIT, 1-100000. Default is the configured value (200)."}, "type": "number", "required": false}, {"name": "output_format", "description": {"en": "json, table, csv, or list. Default is the configured format (json)."}, "type": "string", "required": false}, {"name": "binary", "description": {"en": "sqlite3 binary name or path. Default is the configured value (sqlite3)."}, "type": "string", "required": false}, {"name": "timeout_ms", "description": {"en": "Timeout in milliseconds, 1000-600000. Default is the configured value (60000)."}, "type": "number", "required": false}, {"name": "dry_run", "description": {"en": "Return the exact command without running it. Default false."}, "type": "boolean", "required": false}]},
        {"name": "html_package", "description": {"en": "HTML packager: inline local stylesheets, scripts, and images into one self-contained HTML file. External http references are left alone and reported, missing local files are reported and left as references, never silently dropped. Returns the packaged HTML and writes it when output_path is given."}, "parameters": [{"name": "input_path", "description": {"en": "HTML file to package. Give input_path or html."}, "type": "string", "required": false}, {"name": "html", "description": {"en": "HTML text to package instead of a file."}, "type": "string", "required": false}, {"name": "base_dir", "description": {"en": "Directory local assets resolve against. Default is the input file directory, or empty for html text."}, "type": "string", "required": false}, {"name": "output_path", "description": {"en": "Write the packaged HTML here as well as returning it."}, "type": "string", "required": false}, {"name": "inline_css", "description": {"en": "Inline local stylesheets. Default is the configured value (true)."}, "type": "boolean", "required": false}, {"name": "inline_js", "description": {"en": "Inline local scripts. Default is the configured value (true)."}, "type": "boolean", "required": false}, {"name": "inline_images", "description": {"en": "Inline local images as data URIs. Default is the configured value (true)."}, "type": "boolean", "required": false}, {"name": "minify", "description": {"en": "Collapse whitespace outside pre, textarea, script, and style. Default is the configured value (false)."}, "type": "boolean", "required": false}, {"name": "strip_comments", "description": {"en": "Remove HTML comments. Default is the configured value (false)."}, "type": "boolean", "required": false}, {"name": "title", "description": {"en": "Set or replace the page title. Empty keeps the page title."}, "type": "string", "required": false}, {"name": "charset", "description": {"en": "Charset meta when the page has none. Default is the configured value (utf-8)."}, "type": "string", "required": false}, {"name": "ensure_viewport", "description": {"en": "Add a viewport meta when missing. Default is the configured value (true)."}, "type": "boolean", "required": false}]},
        {"name": "android_intent", "description": {"en": "Android intent tool: build and run an am command for an activity, service, or foreground service, with every am option exposed. Runs in the terminal environment, so it needs an Android shell there; dry_run returns the exact command without running it."}, "parameters": [{"name": "kind", "description": {"en": "activity, service, or foreground-service. Default activity. Use send_broadcast for broadcasts."}, "type": "string", "required": false}, {"name": "action", "description": {"en": "Intent action, e.g. android.intent.action.VIEW."}, "type": "string", "required": false}, {"name": "data_uri", "description": {"en": "Intent data URI, e.g. https://example.com or tel:+15551234567."}, "type": "string", "required": false}, {"name": "mime_type", "description": {"en": "Intent MIME type, e.g. text/plain."}, "type": "string", "required": false}, {"name": "categories", "description": {"en": "Comma separated intent categories."}, "type": "string", "required": false}, {"name": "component", "description": {"en": "Explicit component package/class, e.g. com.example/.MainActivity."}, "type": "string", "required": false}, {"name": "package", "description": {"en": "Restrict resolution to this package."}, "type": "string", "required": false}, {"name": "flags", "description": {"en": "Comma separated flags: numbers, hex like 0x10000000, or am long flags like --activity-clear-top."}, "type": "string", "required": false}, {"name": "extras_json", "description": {"en": "JSON object of extras. Values infer type (string, int, float, boolean, arrays), or use {type, value} with type string, int, long, boolean, float, uri, component, string-array, int-array."}, "type": "string", "required": false}, {"name": "user", "description": {"en": "current, all, foreground, or a numeric user id. Default is the configured value (current)."}, "type": "string", "required": false}, {"name": "wait", "description": {"en": "Activity only: wait for launch and report timing (-W). Default false."}, "type": "boolean", "required": false}, {"name": "grant_read_uri_permission", "description": {"en": "Grant read URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "grant_write_uri_permission", "description": {"en": "Grant write URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "grant_persistable_uri_permission", "description": {"en": "Grant persistable URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "grant_prefix_uri_permission", "description": {"en": "Grant prefix URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "include_stopped_packages", "description": {"en": "Include stopped packages. Default false."}, "type": "boolean", "required": false}, {"name": "exclude_stopped_packages", "description": {"en": "Exclude stopped packages. Default false."}, "type": "boolean", "required": false}, {"name": "debug_log_resolution", "description": {"en": "Log intent resolution (-D). Default false."}, "type": "boolean", "required": false}, {"name": "selector", "description": {"en": "Use selector intent form. Default false."}, "type": "boolean", "required": false}, {"name": "dry_run", "description": {"en": "Return the exact command without running it. Default is the configured value (false)."}, "type": "boolean", "required": false}, {"name": "timeout_ms", "description": {"en": "Timeout in milliseconds, 1000-600000. Default is the configured value (60000)."}, "type": "number", "required": false}]},
        {"name": "send_broadcast", "description": {"en": "Send an Android broadcast with am broadcast, every option exposed including receiver_permission. Runs in the terminal environment, so it needs an Android shell there; dry_run returns the exact command without running it."}, "parameters": [{"name": "action", "description": {"en": "Broadcast action, e.g. com.example.ACTION_PING."}, "type": "string", "required": false}, {"name": "data_uri", "description": {"en": "Intent data URI."}, "type": "string", "required": false}, {"name": "mime_type", "description": {"en": "Intent MIME type."}, "type": "string", "required": false}, {"name": "categories", "description": {"en": "Comma separated intent categories."}, "type": "string", "required": false}, {"name": "component", "description": {"en": "Explicit receiver component package/class."}, "type": "string", "required": false}, {"name": "package", "description": {"en": "Restrict delivery to this package."}, "type": "string", "required": false}, {"name": "flags", "description": {"en": "Comma separated flags: numbers, hex like 0x10000000, or am long flags."}, "type": "string", "required": false}, {"name": "extras_json", "description": {"en": "JSON object of extras, same typing rules as android_intent."}, "type": "string", "required": false}, {"name": "user", "description": {"en": "current, all, foreground, or a numeric user id. Default is the configured value (current)."}, "type": "string", "required": false}, {"name": "receiver_permission", "description": {"en": "Only receivers holding this permission get the broadcast."}, "type": "string", "required": false}, {"name": "grant_read_uri_permission", "description": {"en": "Grant read URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "grant_write_uri_permission", "description": {"en": "Grant write URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "grant_persistable_uri_permission", "description": {"en": "Grant persistable URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "grant_prefix_uri_permission", "description": {"en": "Grant prefix URI permission. Default false."}, "type": "boolean", "required": false}, {"name": "include_stopped_packages", "description": {"en": "Include stopped packages. Default false."}, "type": "boolean", "required": false}, {"name": "exclude_stopped_packages", "description": {"en": "Exclude stopped packages. Default false."}, "type": "boolean", "required": false}, {"name": "debug_log_resolution", "description": {"en": "Log intent resolution (-D). Default false."}, "type": "boolean", "required": false}, {"name": "selector", "description": {"en": "Use selector intent form. Default false."}, "type": "boolean", "required": false}, {"name": "dry_run", "description": {"en": "Return the exact command without running it. Default is the configured value (false)."}, "type": "boolean", "required": false}, {"name": "timeout_ms", "description": {"en": "Timeout in milliseconds, 1000-600000. Default is the configured value (60000)."}, "type": "number", "required": false}]},
        {"name": "performance_monitor", "description": {"en": "Performance monitor: collect cpu (per-core busy percent), memory (used percent), battery (level, status, health, voltage, temperature), thermal, storage, uptime, and load in one terminal command. Sections that fail are reported with raw output, not hidden."}, "parameters": [{"name": "sections", "description": {"en": "Comma separated sections: cpu, memory, battery, thermal, storage, uptime, load. Default is the configured list (all)."}, "type": "string", "required": false}, {"name": "timeout_ms", "description": {"en": "Timeout in milliseconds, 1000-600000. Default is the configured value (60000)."}, "type": "number", "required": false}, {"name": "dry_run", "description": {"en": "Return the exact command without running it. Default false."}, "type": "boolean", "required": false}]},
        {"name": "ui_debugger", "description": {"en": "UI debugger: dump the current screen hierarchy with uiautomator and parse it into nodes (class, package, text, content description, resource id, bounds, clickable, scrollable, focused, checked, password), or parse supplied xml or an existing dump file. Live dump needs an Android shell in the terminal environment."}, "parameters": [{"name": "xml", "description": {"en": "Hierarchy XML text to parse instead of dumping live."}, "type": "string", "required": false}, {"name": "dump_path", "description": {"en": "Device path for the dump file, or an existing dump to parse when parse_existing is true. Default is the configured path (/sdcard/window_dump.xml)."}, "type": "string", "required": false}, {"name": "parse_existing", "description": {"en": "Parse the file at dump_path instead of dumping the current screen. Default false."}, "type": "boolean", "required": false}, {"name": "only_clickable", "description": {"en": "Clickable and long-clickable nodes only. Default is the configured value (false)."}, "type": "boolean", "required": false}, {"name": "only_with_text", "description": {"en": "Nodes with text or a content description only. Default is the configured value (false)."}, "type": "boolean", "required": false}, {"name": "search_text", "description": {"en": "Only nodes whose text, description, resource id, or class contains this, case-insensitive."}, "type": "string", "required": false}, {"name": "max_nodes", "description": {"en": "Node cap, 1-10000. Default is the configured value (500). Truncation is marked."}, "type": "number", "required": false}, {"name": "timeout_ms", "description": {"en": "Timeout in milliseconds, 1000-600000. Default is the configured value (60000)."}, "type": "number", "required": false}, {"name": "dry_run", "description": {"en": "Return the exact dump command without running it. Default false."}, "type": "boolean", "required": false}]},
        {"name": "tool_test", "description": {"en": "Tool tester: run one Toolbox tool by name with params_json, repeat it, and report per-run success, error, and milliseconds plus the last result. Only Toolbox tools run, never arbitrary code."}, "parameters": [{"name": "tool", "description": {"en": "Toolbox tool name, e.g. calculator, sql_inspect, unit_convert."}, "type": "string", "required": true}, {"name": "params_json", "description": {"en": "JSON object of parameters for the tool. Default {}."}, "type": "string", "required": false}, {"name": "repeat", "description": {"en": "Run count, 1-20. Default is the configured value (1)."}, "type": "number", "required": false}]},
        {"name": "toolbox_help", "description": {"en": "Help for Toolbox tools. Topics: overview, sql, html, intent, performance, ui, tool_test, avatar, settings. No topic returns the overview."}, "parameters": [{"name": "topic", "description": {"en": "Help topic name."}, "type": "string", "required": false}]},
        {"name": "avatar_inspect", "description": {"en": "Identify which Operit 1 avatar backend a file belongs to from its header: DragonBones, WebP (animated or still), MP4, glTF, GLB, FBX, MMD PMX/PMD, GIF, PNG/APNG, JPEG, SVG. Reports dimensions and version where the header carries them and whether Operit 3 can render that backend in chat today. Detection only, it does not claim a renderer exists."}, "parameters": [{"name": "path", "description": {"en": "Avatar or image file path. Give path or data_base64."}, "type": "string", "required": false}, {"name": "data_base64", "description": {"en": "Base64 file data instead of a path."}, "type": "string", "required": false}, {"name": "file_name", "description": {"en": "Original file name, used in messages when data_base64 is given."}, "type": "string", "required": false}]},
        {"name": "avatar_emotion_resolve", "description": {"en": "Resolve an emotion name to an animation or sticker the avatar actually has: your emotion map first, then a same-name match, then the configured fallback chain. Returns null with the tried list when nothing matches, never inventing an animation."}, "parameters": [{"name": "emotion", "description": {"en": "Emotion name, e.g. happy, sad, angry."}, "type": "string", "required": true}, {"name": "available_json", "description": {"en": "JSON array of animation or sticker names the avatar has."}, "type": "string", "required": true}, {"name": "map_json", "description": {"en": "JSON object mapping emotion names to animation names. Default {}."}, "type": "string", "required": false}, {"name": "fallback", "description": {"en": "Comma separated fallback chain. Default is the configured chain (neutral,idle,default)."}, "type": "string", "required": false}]},
        { "name": "get_toolbox_settings", "description": { "en": "Show every Toolbox default: angle unit, notation, hex dump, table conversion, reader, ffmpeg, SQL viewer, HTML packager, intent, performance, UI debugger, tool tester, and avatar options." }, "parameters": [] },
        { "name": "update_toolbox_settings", "description": { "en": "Change Toolbox settings. Only the fields given are changed. Every option is exposed, none is hidden." }, "parameters": [
            { "name": "angle_unit", "description": { "en": "deg, rad, or grad." }, "type": "string", "required": false },
            { "name": "notation", "description": { "en": "auto, fixed, scientific, or engineering." }, "type": "string", "required": false },
            { "name": "decimal_places", "description": { "en": "0-15." }, "type": "number", "required": false },
            { "name": "significant_digits", "description": { "en": "1-17." }, "type": "number", "required": false },
            { "name": "unit_decimal_places", "description": { "en": "0-15." }, "type": "number", "required": false },
            { "name": "hex_bytes_per_line", "description": { "en": "8, 16, or 32." }, "type": "number", "required": false },
            { "name": "hex_uppercase", "description": { "en": "Uppercase hex output." }, "type": "boolean", "required": false },
            { "name": "hex_show_ascii", "description": { "en": "Show ASCII gutter in hex dumps." }, "type": "boolean", "required": false },
            { "name": "hex_max_bytes", "description": { "en": "Largest file hex tools load, 1024-16777216 bytes." }, "type": "number", "required": false },
            { "name": "convert_from_format", "description": { "en": "csv, tsv, json, or markdown." }, "type": "string", "required": false },
            { "name": "convert_to_format", "description": { "en": "csv, tsv, json, or markdown." }, "type": "string", "required": false },
            { "name": "convert_delimiter", "description": { "en": "comma, semicolon, pipe, or tab character." }, "type": "string", "required": false },
            { "name": "convert_header_row", "description": { "en": "First table row is a header." }, "type": "boolean", "required": false },
            { "name": "convert_infer_types", "description": { "en": "Infer numbers, booleans, and null from cells." }, "type": "boolean", "required": false },
            { "name": "convert_json_indent", "description": { "en": "0-8 spaces." }, "type": "number", "required": false },
            { "name": "reader_mode", "description": { "en": "raw or visit." }, "type": "string", "required": false },
            { "name": "reader_max_chars", "description": { "en": "1000-200000." }, "type": "number", "required": false },
            { "name": "reader_include_links", "description": { "en": "Append link list." }, "type": "boolean", "required": false },
            { "name": "reader_include_image_links", "description": { "en": "Append image URLs." }, "type": "boolean", "required": false },
            { "name": "reader_user_agent", "description": { "en": "User agent override, empty means host default." }, "type": "string", "required": false },
            { "name": "reader_user_agent_preset", "description": { "en": "Host preset for visit mode, empty means host default." }, "type": "string", "required": false },
            { "name": "ffmpeg_binary", "description": { "en": "ffmpeg binary name or path." }, "type": "string", "required": false },
            { "name": "ffprobe_binary", "description": { "en": "ffprobe binary name or path." }, "type": "string", "required": false },
            { "name": "ffmpeg_timeout_ms", "description": { "en": "1000-3600000." }, "type": "number", "required": false },
            { "name": "ffmpeg_overwrite", "description": { "en": "Pass -y instead of -n." }, "type": "boolean", "required": false },
            { "name": "ffmpeg_extra_args", "description": { "en": "Extra raw ffmpeg arguments, empty for none." }, "type": "string", "required": false },
            {"name": "sqlite_binary", "description": {"en": "sqlite3 binary name or path."}, "type": "string", "required": false},
            {"name": "sqlite_readonly", "description": {"en": "SQL viewer read-only by default."}, "type": "boolean", "required": false},
            {"name": "sqlite_max_rows", "description": {"en": "SQL row cap, 1-100000."}, "type": "number", "required": false},
            {"name": "sqlite_output_format", "description": {"en": "json, table, csv, or list."}, "type": "string", "required": false},
            {"name": "sqlite_timeout_ms", "description": {"en": "1000-600000."}, "type": "number", "required": false},
            {"name": "html_inline_css", "description": {"en": "Inline local stylesheets by default."}, "type": "boolean", "required": false},
            {"name": "html_inline_js", "description": {"en": "Inline local scripts by default."}, "type": "boolean", "required": false},
            {"name": "html_inline_images", "description": {"en": "Inline local images by default."}, "type": "boolean", "required": false},
            {"name": "html_minify", "description": {"en": "Minify packaged HTML by default."}, "type": "boolean", "required": false},
            {"name": "html_strip_comments", "description": {"en": "Strip HTML comments by default."}, "type": "boolean", "required": false},
            {"name": "html_charset", "description": {"en": "Charset meta when missing."}, "type": "string", "required": false},
            {"name": "html_ensure_viewport", "description": {"en": "Add viewport meta when missing."}, "type": "boolean", "required": false},
            {"name": "intent_dry_run", "description": {"en": "Intent commands print only by default."}, "type": "boolean", "required": false},
            {"name": "intent_user", "description": {"en": "current, all, foreground, or a user id."}, "type": "string", "required": false},
            {"name": "intent_timeout_ms", "description": {"en": "1000-600000."}, "type": "number", "required": false},
            {"name": "perf_sections", "description": {"en": "Comma separated performance sections."}, "type": "string", "required": false},
            {"name": "perf_timeout_ms", "description": {"en": "1000-600000."}, "type": "number", "required": false},
            {"name": "ui_dump_path", "description": {"en": "UI debugger dump path."}, "type": "string", "required": false},
            {"name": "ui_only_clickable", "description": {"en": "Clickable nodes only by default."}, "type": "boolean", "required": false},
            {"name": "ui_only_with_text", "description": {"en": "Text nodes only by default."}, "type": "boolean", "required": false},
            {"name": "ui_max_nodes", "description": {"en": "1-10000."}, "type": "number", "required": false},
            {"name": "ui_timeout_ms", "description": {"en": "1000-600000."}, "type": "number", "required": false},
            {"name": "tool_test_repeat", "description": {"en": "1-20."}, "type": "number", "required": false},
            {"name": "avatar_max_bytes", "description": {"en": "Largest avatar file avatar_inspect loads."}, "type": "number", "required": false},
            {"name": "avatar_emotion_fallback", "description": {"en": "Comma separated emotion fallback chain."}, "type": "string", "required": false}
        ] }
    ]
}*/
Object.defineProperty(exports, "__esModule", { value: true });
const config_js_1 = require("../config.js");
const toolbox_js_1 = require("../toolbox.js");
const devtools_js_1 = require("../devtools.js");
function deps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
function config() {
    return (0, config_js_1.loadToolboxConfig)(deps());
}
function wrap(handler, params) {
    return handler(params).then((result) => { complete(result); }, (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); });
}
function requireText(value, name) {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error(name + " is required and must be non-empty text");
    }
    return value;
}
function oneOf(value, allowed, fallback, name) {
    if (value === undefined)
        return fallback;
    if (typeof value === "string" && allowed.includes(value))
        return value;
    throw new Error(name + " must be one of " + allowed.join(", ") + ", got " + JSON.stringify(value));
}
async function calculatorTool(params) {
    const cfg = await config();
    const expression = requireText(params.expression, "expression");
    const angleUnit = oneOf(params.angle_unit, ["deg", "rad", "grad"], cfg.angleUnit, "angle_unit");
    const notation = oneOf(params.notation, ["auto", "fixed", "scientific", "engineering"], cfg.notation, "notation");
    let variables = {};
    if (params.variables_json !== undefined) {
        const parsed = JSON.parse(requireText(params.variables_json, "variables_json"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("variables_json must be a JSON object of numbers");
        }
        for (const [key, value] of Object.entries(parsed)) {
            if (typeof value !== "number")
                throw new Error("Variable " + key + " is not a number");
            variables[key.toLowerCase()] = value;
        }
    }
    const result = (0, toolbox_js_1.calculate)(expression, { angleUnit, variables });
    const formatted = (0, toolbox_js_1.formatNumber)(result, {
        notation,
        decimalPlaces: typeof params.decimal_places === "number" ? params.decimal_places : cfg.decimalPlaces,
        significantDigits: typeof params.significant_digits === "number" ? params.significant_digits : cfg.significantDigits,
    });
    return {
        success: true,
        results: expression + " = " + formatted,
        expression,
        result,
        formatted,
        angle_unit: angleUnit,
        notation,
    };
}
async function statisticsTool(params) {
    const raw = requireText(params.values, "values").trim();
    let values;
    if (raw.startsWith("[")) {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed) || parsed.some((v) => typeof v !== "number")) {
            throw new Error("values JSON array must contain only numbers");
        }
        values = parsed;
    }
    else {
        values = raw.split(/[\s,;]+/).filter(Boolean).map((part) => {
            const value = Number(part);
            if (!Number.isFinite(value))
                throw new Error("Not a number: " + JSON.stringify(part));
            return value;
        });
    }
    const result = (0, toolbox_js_1.statistics)(values);
    return {
        success: true,
        results: "count " + result.count + ", mean " + result.mean + ", median " + result.median +
            ", stdev (sample) " + (result.stdevSample ?? "n/a") + ", min " + result.min + ", max " + result.max,
        ...result,
    };
}
async function unitConvertTool(params) {
    const cfg = await config();
    if (typeof params.value !== "number")
        throw new Error("value is required and must be a number");
    const conversion = (0, toolbox_js_1.convertUnit)(params.value, requireText(params.from, "from"), requireText(params.to, "to"));
    const places = typeof params.decimal_places === "number" ? params.decimal_places : cfg.unitDecimalPlaces;
    const formatted = (0, toolbox_js_1.formatNumber)(conversion.result, { notation: "fixed", decimalPlaces: places });
    return {
        success: true,
        results: conversion.value + " " + conversion.from + " = " + formatted + " " + conversion.to,
        ...conversion,
        formatted,
    };
}
async function unitListTool() {
    const units = (0, toolbox_js_1.listUnits)();
    return {
        success: true,
        results: Object.entries(units).map(([category, names]) => category + ": " + names.join(", ")).join("\n"),
        units,
    };
}
async function loadBytes(params, cfg) {
    let bytes;
    let source;
    if (typeof params.data_base64 === "string" && params.data_base64 !== "") {
        bytes = (0, toolbox_js_1.bytesFromBase64)(params.data_base64);
        source = "base64 data";
    }
    else if (typeof params.path === "string" && params.path !== "") {
        const file = await Tools.Files.readBinary(params.path);
        bytes = (0, toolbox_js_1.bytesFromBase64)(file.contentBase64);
        source = params.path;
    }
    else {
        throw new Error("Give path or data_base64");
    }
    if (bytes.length > cfg.hexMaxBytes) {
        throw new Error(source + " is " + bytes.length + " bytes, over the configured hex max of " +
            cfg.hexMaxBytes + " bytes; raise hex_max_bytes in Toolbox settings to load it");
    }
    return { bytes, source };
}
async function hexDumpTool(params) {
    const cfg = await config();
    const { bytes, source } = await loadBytes(params, cfg);
    const offset = typeof params.offset === "number" ? params.offset : 0;
    const dump = (0, toolbox_js_1.hexDump)(bytes, {
        offset,
        length: typeof params.length === "number" ? params.length : undefined,
        bytesPerLine: typeof params.bytes_per_line === "number" ? params.bytes_per_line : cfg.hexBytesPerLine,
        uppercase: typeof params.uppercase === "boolean" ? params.uppercase : cfg.hexUppercase,
        showAscii: typeof params.show_ascii === "boolean" ? params.show_ascii : cfg.hexShowAscii,
    });
    return {
        success: true,
        results: source + " (" + bytes.length + " bytes), offset " + offset + ":\n" + (dump || "(no bytes in range)"),
        source,
        size: bytes.length,
        offset,
        dump,
    };
}
async function hexSearchTool(params) {
    const cfg = await config();
    const { bytes, source } = await loadBytes(params, cfg);
    let pattern;
    let patternDescription;
    if (typeof params.hex_pattern === "string" && params.hex_pattern !== "") {
        pattern = (0, toolbox_js_1.parseHexBytes)(params.hex_pattern);
        patternDescription = "hex " + params.hex_pattern;
    }
    else if (typeof params.text_pattern === "string" && params.text_pattern !== "") {
        pattern = (0, toolbox_js_1.textToBytes)(params.text_pattern);
        patternDescription = "text " + JSON.stringify(params.text_pattern);
    }
    else {
        throw new Error("Give hex_pattern or text_pattern");
    }
    const maxMatches = typeof params.max_matches === "number"
        ? Math.min(10000, Math.max(1, Math.floor(params.max_matches)))
        : 100;
    const matches = (0, toolbox_js_1.hexSearch)(bytes, pattern, maxMatches);
    return {
        success: true,
        results: matches.length === 0
            ? "No match for " + patternDescription + " in " + source + " (" + bytes.length + " bytes)"
            : matches.length + " match(es) for " + patternDescription + " in " + source + " at offset(s): " +
                matches.map((m) => m + " (0x" + m.toString(16) + ")").join(", "),
        source,
        size: bytes.length,
        matches,
    };
}
async function hexPatchTool(params) {
    const cfg = await config();
    const path = requireText(params.path, "path");
    if (typeof params.offset !== "number")
        throw new Error("offset is required and must be a number");
    let patch;
    if (typeof params.hex_bytes === "string" && params.hex_bytes !== "") {
        patch = (0, toolbox_js_1.parseHexBytes)(params.hex_bytes);
    }
    else if (typeof params.text === "string" && params.text !== "") {
        patch = (0, toolbox_js_1.textToBytes)(params.text);
    }
    else {
        throw new Error("Give hex_bytes or text");
    }
    const file = await Tools.Files.readBinary(path);
    const bytes = (0, toolbox_js_1.bytesFromBase64)(file.contentBase64);
    if (bytes.length > cfg.hexMaxBytes) {
        throw new Error(path + " is " + bytes.length + " bytes, over the configured hex max of " + cfg.hexMaxBytes);
    }
    const result = (0, toolbox_js_1.hexPatch)(bytes, params.offset, patch, params.allow_extend === true);
    const outputPath = typeof params.output_path === "string" && params.output_path !== ""
        ? params.output_path
        : path;
    const dryRun = params.dry_run === true;
    if (!dryRun) {
        await Tools.Files.writeBinary(outputPath, (0, toolbox_js_1.base64FromBytes)(result.bytes));
    }
    return {
        success: true,
        results: (dryRun ? "Dry run, nothing written. " : "Patched " + outputPath + ". ") +
            "Offset " + result.offset + ": " + (result.oldHex || "(past end)") + " -> " + result.newHex +
            (result.extended ? " (file extended to " + result.bytes.length + " bytes)" : ""),
        path,
        output_path: outputPath,
        offset: result.offset,
        old_hex: result.oldHex,
        new_hex: result.newHex,
        extended: result.extended,
        size: result.bytes.length,
        dry_run: dryRun,
    };
}
async function fileConvertTool(params) {
    const cfg = await config();
    let text;
    if (typeof params.text === "string" && params.text !== "") {
        text = params.text;
    }
    else if (typeof params.input_path === "string" && params.input_path !== "") {
        const file = await Tools.Files.read(params.input_path);
        text = typeof file === "string" ? file : file.content;
    }
    else {
        throw new Error("Give text or input_path");
    }
    const from = oneOf(params.from_format, ["csv", "tsv", "json", "markdown"], cfg.convertFromFormat, "from_format");
    const to = oneOf(params.to_format, ["csv", "tsv", "json", "markdown"], cfg.convertToFormat, "to_format");
    const delimiter = params.delimiter === undefined
        ? cfg.convertDelimiter
        : oneOf(params.delimiter, [",", ";", "|", "\t"], cfg.convertDelimiter, "delimiter");
    const conversion = (0, toolbox_js_1.convertTable)(text, from, to, {
        delimiter,
        headerRow: typeof params.header_row === "boolean" ? params.header_row : cfg.convertHeaderRow,
        inferTypes: typeof params.infer_types === "boolean" ? params.infer_types : cfg.convertInferTypes,
        jsonIndent: typeof params.json_indent === "number" ? params.json_indent : cfg.convertJsonIndent,
    });
    let writtenTo = null;
    if (typeof params.output_path === "string" && params.output_path !== "") {
        await Tools.Files.write(params.output_path, conversion.text);
        writtenTo = params.output_path;
    }
    return {
        success: true,
        results: "Converted " + conversion.rows + " row(s), columns: " + conversion.columns.join(", ") +
            ", " + from + " to " + to + (writtenTo ? ", written to " + writtenTo : "") + ":\n" + conversion.text,
        ...conversion,
        output_path: writtenTo,
    };
}
async function readerFetchTool(params) {
    const cfg = await config();
    const url = requireText(params.url, "url");
    if (!/^https?:\/\//i.test(url))
        throw new Error("url must start with http:// or https://");
    const mode = oneOf(params.mode, ["raw", "visit"], cfg.readerMode, "mode");
    const maxChars = typeof params.max_chars === "number" ? params.max_chars : cfg.readerMaxChars;
    const includeLinks = typeof params.include_links === "boolean" ? params.include_links : cfg.readerIncludeLinks;
    const includeImageLinks = typeof params.include_image_links === "boolean"
        ? params.include_image_links
        : cfg.readerIncludeImageLinks;
    const userAgent = typeof params.user_agent === "string" ? params.user_agent : cfg.readerUserAgent;
    const userAgentPreset = typeof params.user_agent_preset === "string"
        ? params.user_agent_preset
        : cfg.readerUserAgentPreset;
    let headers = {};
    if (params.headers_json !== undefined) {
        const parsed = JSON.parse(requireText(params.headers_json, "headers_json"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("headers_json must be a JSON object of header strings");
        }
        for (const [key, value] of Object.entries(parsed)) {
            if (typeof value !== "string")
                throw new Error("Header " + key + " is not a string");
            headers[key] = value;
        }
    }
    if (userAgent)
        headers = { "User-Agent": userAgent, ...headers };
    let title = "";
    let description = "";
    let text = "";
    let links = [];
    let imageLinks = [];
    let truncated = false;
    let statusCode = null;
    if (mode === "visit") {
        const visited = await Tools.Net.visit({
            url,
            include_image_links: includeImageLinks,
            headers: Object.keys(headers).length > 0 ? headers : undefined,
            user_agent_preset: userAgentPreset || undefined,
            user_agent: userAgent || undefined,
        });
        title = visited.title ?? "";
        description = visited.metadata?.description ?? "";
        text = visited.content ?? "";
        truncated = visited.contentTruncated === true;
        if (text.length > maxChars) {
            text = text.slice(0, maxChars) + "\n\n[Truncated at " + maxChars + " characters]";
            truncated = true;
        }
        if (includeLinks) {
            links = (visited.links ?? []).map((link) => ({
                text: String(link.text ?? ""),
                url: String(link.url ?? ""),
            }));
        }
        if (includeImageLinks)
            imageLinks = visited.imageLinks ?? [];
    }
    else {
        const response = await Tools.Net.http({
            url,
            method: "GET",
            headers: Object.keys(headers).length > 0 ? headers : undefined,
            follow_redirects: true,
        });
        statusCode = response.statusCode;
        if (response.statusCode < 200 || response.statusCode >= 300) {
            throw new Error("Fetching " + url + " returned HTTP " + response.statusCode + " " + response.statusMessage);
        }
        const extracted = (0, toolbox_js_1.extractReadable)(response.content ?? "", {
            maxChars,
            includeLinks,
            includeImageLinks,
            baseUrl: response.url || url,
        });
        title = extracted.title;
        description = extracted.description;
        text = extracted.text;
        links = extracted.links;
        imageLinks = extracted.imageLinks;
        truncated = extracted.truncated;
    }
    const sections = [];
    if (title)
        sections.push("# " + title);
    if (description)
        sections.push(description);
    sections.push(text || "(no readable text found)");
    if (includeLinks && links.length > 0) {
        sections.push("Links:\n" + links.map((link) => "- " + link.text + ": " + link.url).join("\n"));
    }
    if (includeImageLinks && imageLinks.length > 0) {
        sections.push("Images:\n" + imageLinks.map((image) => "- " + image).join("\n"));
    }
    return {
        success: true,
        results: sections.join("\n\n"),
        url,
        mode,
        title,
        description,
        text,
        links,
        image_links: imageLinks,
        truncated,
        status_code: statusCode,
    };
}
async function runTerminal(command, timeoutMs) {
    const result = await Tools.System.terminal.hiddenExec(command, {
        executorKey: "toolbox",
        timeoutMs,
    });
    return { output: result.output ?? "", exitCode: result.exitCode ?? -1 };
}
async function ffmpegRunTool(params) {
    const cfg = await config();
    const preset = oneOf(params.preset, ["convert", "extract_audio", "trim", "resize", "gif", "thumbnail", "extract_frames", "custom"], "convert", "preset");
    const command = (0, toolbox_js_1.buildFfmpegCommand)({
        binary: typeof params.binary === "string" && params.binary !== "" ? params.binary : cfg.ffmpegBinary,
        preset,
        input: requireText(params.input, "input"),
        output: requireText(params.output, "output"),
        overwrite: typeof params.overwrite === "boolean" ? params.overwrite : cfg.ffmpegOverwrite,
        videoCodec: typeof params.video_codec === "string" ? params.video_codec : undefined,
        audioCodec: typeof params.audio_codec === "string" ? params.audio_codec : undefined,
        crf: typeof params.crf === "number" ? params.crf : undefined,
        encoderPreset: typeof params.encoder_preset === "string" ? params.encoder_preset : undefined,
        videoBitrate: typeof params.video_bitrate === "string" ? params.video_bitrate : undefined,
        audioBitrate: typeof params.audio_bitrate === "string" ? params.audio_bitrate : undefined,
        width: typeof params.width === "number" ? params.width : undefined,
        height: typeof params.height === "number" ? params.height : undefined,
        fps: typeof params.fps === "number" ? params.fps : undefined,
        startSeconds: typeof params.start_seconds === "number" ? params.start_seconds : undefined,
        durationSeconds: typeof params.duration_seconds === "number" ? params.duration_seconds : undefined,
        timestampSeconds: typeof params.timestamp_seconds === "number" ? params.timestamp_seconds : undefined,
        extraArgs: typeof params.extra_args === "string" ? params.extra_args : cfg.ffmpegExtraArgs,
    });
    if (params.dry_run === true) {
        return { success: true, results: "Dry run, nothing executed:\n" + command, command, dry_run: true };
    }
    const timeoutMs = typeof params.timeout_ms === "number" ? params.timeout_ms : cfg.ffmpegTimeoutMs;
    const { output, exitCode } = await runTerminal(command, timeoutMs);
    if (exitCode !== 0) {
        throw new Error("ffmpeg exited with code " + exitCode + ". Command: " + command +
            "\nOutput (last 2000 chars): " + output.slice(-2000) +
            "\nIf ffmpeg is not installed in the terminal environment, install it there or set ffmpeg_binary in Toolbox settings.");
    }
    return {
        success: true,
        results: "ffmpeg finished: " + String(params.output) + "\nCommand: " + command +
            (output ? "\nOutput (last 2000 chars): " + output.slice(-2000) : ""),
        command,
        exit_code: exitCode,
        output: output.slice(-8000),
    };
}
async function ffmpegProbeTool(params) {
    const cfg = await config();
    const command = (0, toolbox_js_1.buildFfprobeCommand)(typeof params.binary === "string" && params.binary !== "" ? params.binary : cfg.ffprobeBinary, requireText(params.input, "input"));
    const timeoutMs = typeof params.timeout_ms === "number" ? params.timeout_ms : cfg.ffmpegTimeoutMs;
    const { output, exitCode } = await runTerminal(command, timeoutMs);
    if (exitCode !== 0) {
        throw new Error("ffprobe exited with code " + exitCode + ". Command: " + command +
            "\nOutput (last 2000 chars): " + output.slice(-2000));
    }
    let probe = null;
    try {
        probe = JSON.parse(output);
    }
    catch {
        probe = null;
    }
    return { success: true, results: output, command, exit_code: exitCode, probe };
}
async function getSettings() {
    const cfg = await config();
    return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}
const SETTING_FIELDS = [
    ["angle_unit", "angleUnit"],
    ["notation", "notation"],
    ["decimal_places", "decimalPlaces"],
    ["significant_digits", "significantDigits"],
    ["unit_decimal_places", "unitDecimalPlaces"],
    ["hex_bytes_per_line", "hexBytesPerLine"],
    ["hex_uppercase", "hexUppercase"],
    ["hex_show_ascii", "hexShowAscii"],
    ["hex_max_bytes", "hexMaxBytes"],
    ["convert_from_format", "convertFromFormat"],
    ["convert_to_format", "convertToFormat"],
    ["convert_delimiter", "convertDelimiter"],
    ["convert_header_row", "convertHeaderRow"],
    ["convert_infer_types", "convertInferTypes"],
    ["convert_json_indent", "convertJsonIndent"],
    ["reader_mode", "readerMode"],
    ["reader_max_chars", "readerMaxChars"],
    ["reader_include_links", "readerIncludeLinks"],
    ["reader_include_image_links", "readerIncludeImageLinks"],
    ["reader_user_agent", "readerUserAgent"],
    ["reader_user_agent_preset", "readerUserAgentPreset"],
    ["ffmpeg_binary", "ffmpegBinary"],
    ["ffprobe_binary", "ffprobeBinary"],
    ["ffmpeg_timeout_ms", "ffmpegTimeoutMs"],
    ["ffmpeg_overwrite", "ffmpegOverwrite"],
    ["ffmpeg_extra_args", "ffmpegExtraArgs"],
    ["sqlite_binary", "sqliteBinary"],
    ["sqlite_readonly", "sqliteReadonly"],
    ["sqlite_max_rows", "sqliteMaxRows"],
    ["sqlite_output_format", "sqliteOutputFormat"],
    ["sqlite_timeout_ms", "sqliteTimeoutMs"],
    ["html_inline_css", "htmlInlineCss"],
    ["html_inline_js", "htmlInlineJs"],
    ["html_inline_images", "htmlInlineImages"],
    ["html_minify", "htmlMinify"],
    ["html_strip_comments", "htmlStripComments"],
    ["html_charset", "htmlCharset"],
    ["html_ensure_viewport", "htmlEnsureViewport"],
    ["intent_dry_run", "intentDryRun"],
    ["intent_user", "intentUser"],
    ["intent_timeout_ms", "intentTimeoutMs"],
    ["perf_sections", "perfSections"],
    ["perf_timeout_ms", "perfTimeoutMs"],
    ["ui_dump_path", "uiDumpPath"],
    ["ui_only_clickable", "uiOnlyClickable"],
    ["ui_only_with_text", "uiOnlyWithText"],
    ["ui_max_nodes", "uiMaxNodes"],
    ["ui_timeout_ms", "uiTimeoutMs"],
    ["tool_test_repeat", "toolTestRepeat"],
    ["avatar_max_bytes", "avatarMaxBytes"],
    ["avatar_emotion_fallback", "avatarEmotionFallback"],
];
async function updateSettings(params) {
    const cfg = await config();
    const overrides = {};
    for (const [param, field] of SETTING_FIELDS) {
        if (params[param] !== undefined)
            overrides[field] = params[param];
    }
    const next = (0, config_js_1.normalizeToolboxConfig)({ ...cfg, ...overrides });
    await (0, config_js_1.saveToolboxConfig)(deps(), next);
    return { success: true, results: "Toolbox settings saved.", ...next };
}
function boolParam(params, name, fallback) {
    return typeof params[name] === "boolean" ? params[name] : fallback;
}
function numParam(params, name, fallback) {
    return typeof params[name] === "number" ? params[name] : fallback;
}
function strParam(params, name, fallback = "") {
    return typeof params[name] === "string" ? params[name] : fallback;
}
function csvParam(params, name) {
    const raw = strParam(params, name);
    return raw.split(",").map((part) => part.trim()).filter(Boolean);
}
async function sqlInspectTool(params) {
    const path = requireText(params.path, "path");
    const file = await Tools.Files.readBinary(path);
    const bytes = (0, toolbox_js_1.bytesFromBase64)(file.contentBase64);
    const header = (0, devtools_js_1.parseSqliteHeader)(bytes.slice(0, 100));
    const sizePages = header.databaseSizePages;
    return {
        success: true,
        results: path + ": SQLite, page size " + header.pageSize + ", " + sizePages + " page(s), " +
            header.encoding + (header.walMode ? ", WAL mode" : "") + ", schema format " + header.schemaFormat +
            ", user version " + header.userVersion + ", file " + bytes.length + " bytes",
        path,
        file_bytes: bytes.length,
        ...header,
    };
}
async function sqlQueryTool(params) {
    const cfg = await config();
    const mode = oneOf(params.mode, ["tables", "schema", "indexes", "views", "triggers", "pragma", "integrity", "query"], "tables", "mode");
    const command = (0, devtools_js_1.buildSqliteCommand)({
        binary: strParam(params, "binary") || cfg.sqliteBinary,
        path: requireText(params.path, "path"),
        mode,
        table: strParam(params, "table") || undefined,
        query: strParam(params, "query") || undefined,
        pragma: strParam(params, "pragma") || undefined,
        readonly: boolParam(params, "readonly", cfg.sqliteReadonly),
        maxRows: numParam(params, "max_rows", cfg.sqliteMaxRows),
        outputFormat: oneOf(params.output_format, ["json", "table", "csv", "list"], cfg.sqliteOutputFormat, "output_format"),
    });
    if (params.dry_run === true) {
        return { success: true, results: "Dry run, nothing executed:\n" + command, command, dry_run: true, mode };
    }
    const timeoutMs = numParam(params, "timeout_ms", cfg.sqliteTimeoutMs);
    const { output, exitCode } = await runTerminal(command, timeoutMs);
    if (exitCode !== 0) {
        throw new Error("sqlite3 exited with code " + exitCode + ". Command: " + command +
            "\nOutput: " + output.slice(-2000) +
            "\nIf sqlite3 is not installed in the terminal environment, install it there or set sqlite_binary in Toolbox settings. sql_inspect works without it.");
    }
    let rows = null;
    try {
        rows = JSON.parse(output);
    }
    catch {
        rows = null;
    }
    return {
        success: true,
        results: output.trim() === "" ? "(no rows)" : output,
        command,
        mode,
        exit_code: exitCode,
        rows,
    };
}
async function htmlPackageTool(params) {
    const cfg = await config();
    let html;
    let baseDir = strParam(params, "base_dir");
    if (typeof params.html === "string" && params.html !== "") {
        html = params.html;
    }
    else if (typeof params.input_path === "string" && params.input_path !== "") {
        const file = await Tools.Files.read(params.input_path);
        html = typeof file === "string" ? file : file.content;
        if (baseDir === "") {
            const slash = params.input_path.lastIndexOf("/");
            baseDir = slash >= 0 ? params.input_path.slice(0, slash) : "";
        }
    }
    else {
        throw new Error("Give input_path or html");
    }
    const inlineCss = boolParam(params, "inline_css", cfg.htmlInlineCss);
    const inlineJs = boolParam(params, "inline_js", cfg.htmlInlineJs);
    const inlineImages = boolParam(params, "inline_images", cfg.htmlInlineImages);
    const refs = (0, devtools_js_1.listHtmlAssetRefs)(html);
    const assets = {};
    const loadText = async (ref) => {
        const path = baseDir ? baseDir.replace(/\/$/, "") + "/" + ref : ref;
        try {
            const file = await Tools.Files.read(path);
            assets[ref] = { text: typeof file === "string" ? file : file.content };
        }
        catch { /* missing assets are reported by packageHtml */ }
    };
    const loadBinary = async (ref) => {
        const path = baseDir ? baseDir.replace(/\/$/, "") + "/" + ref : ref;
        try {
            const file = await Tools.Files.readBinary(path);
            assets[ref] = { base64: file.contentBase64, mime: (0, devtools_js_1.mimeForPath)(ref) };
        }
        catch { /* missing assets are reported by packageHtml */ }
    };
    if (inlineCss)
        for (const ref of refs.css)
            await loadText(ref);
    if (inlineJs)
        for (const ref of refs.js)
            await loadText(ref);
    if (inlineImages) {
        for (const ref of refs.images)
            await loadBinary(ref);
        // CSS url() references inside inlined stylesheets and style blocks.
        const cssText = Object.values(assets).map((asset) => asset.text ?? "").join("\n") + html;
        for (const match of cssText.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
            const ref = (0, devtools_js_1.normalizeAssetRef)(match[1]);
            if (ref && !assets[ref] && !/^(?:https?:)?\/\//i.test(match[1]) && !match[1].startsWith("data:")) {
                await loadBinary(ref);
            }
        }
    }
    const packaged = (0, devtools_js_1.packageHtml)(html, assets, {
        inlineCss,
        inlineJs,
        inlineImages,
        minify: boolParam(params, "minify", cfg.htmlMinify),
        stripComments: boolParam(params, "strip_comments", cfg.htmlStripComments),
        title: strParam(params, "title") || undefined,
        charset: strParam(params, "charset") || cfg.htmlCharset,
        ensureViewport: boolParam(params, "ensure_viewport", cfg.htmlEnsureViewport),
    });
    let writtenTo = null;
    if (typeof params.output_path === "string" && params.output_path !== "") {
        await Tools.Files.write(params.output_path, packaged.html);
        writtenTo = params.output_path;
    }
    const summary = "Packaged " + packaged.originalBytes + " bytes into " + packaged.packagedBytes + " bytes" +
        (writtenTo ? ", written to " + writtenTo : "") +
        ". Inlined: " + (packaged.inlined.join(", ") || "none") +
        (packaged.missing.length ? ". Missing, left as references: " + packaged.missing.join(", ") : "") +
        (packaged.skippedExternal.length ? ". External, left alone: " + packaged.skippedExternal.join(", ") : "");
    return {
        success: true,
        results: writtenTo ? summary : summary + "\n\n" + packaged.html,
        html: packaged.html,
        inlined: packaged.inlined,
        missing: packaged.missing,
        skipped_external: packaged.skippedExternal,
        original_bytes: packaged.originalBytes,
        packaged_bytes: packaged.packagedBytes,
        output_path: writtenTo,
    };
}
async function amTool(params, broadcast) {
    const cfg = await config();
    const kind = broadcast
        ? "broadcast"
        : oneOf(params.kind, ["activity", "service", "foreground-service"], "activity", "kind");
    const command = (0, devtools_js_1.buildAmCommand)({
        kind,
        action: strParam(params, "action") || undefined,
        dataUri: strParam(params, "data_uri") || undefined,
        mimeType: strParam(params, "mime_type") || undefined,
        categories: csvParam(params, "categories"),
        component: strParam(params, "component") || undefined,
        packageName: strParam(params, "package") || undefined,
        flags: csvParam(params, "flags"),
        extras: (0, devtools_js_1.parseIntentExtras)(params.extras_json),
        user: strParam(params, "user") || cfg.intentUser,
        wait: boolParam(params, "wait", false),
        receiverPermission: strParam(params, "receiver_permission") || undefined,
        includeStoppedPackages: boolParam(params, "include_stopped_packages", false),
        excludeStoppedPackages: boolParam(params, "exclude_stopped_packages", false),
        grantReadUriPermission: boolParam(params, "grant_read_uri_permission", false),
        grantWriteUriPermission: boolParam(params, "grant_write_uri_permission", false),
        grantPersistableUriPermission: boolParam(params, "grant_persistable_uri_permission", false),
        grantPrefixUriPermission: boolParam(params, "grant_prefix_uri_permission", false),
        debugLogResolution: boolParam(params, "debug_log_resolution", false),
        selector: boolParam(params, "selector", false),
    });
    const dryRun = boolParam(params, "dry_run", cfg.intentDryRun);
    if (dryRun) {
        return { success: true, results: "Dry run, nothing executed:\n" + command, command, dry_run: true, kind };
    }
    const timeoutMs = numParam(params, "timeout_ms", cfg.intentTimeoutMs);
    const { output, exitCode } = await runTerminal(command, timeoutMs);
    if (exitCode !== 0) {
        throw new Error("am exited with code " + exitCode + ". Command: " + command +
            "\nOutput: " + output.slice(-2000) +
            "\nIntent commands need an Android shell in the terminal environment. In a Linux terminal without am this fails; use dry_run to get the exact command.");
    }
    return {
        success: true,
        results: (broadcast ? "Broadcast sent. " : "Intent started. ") + "Command: " + command +
            (output.trim() ? "\nOutput: " + output.slice(-2000) : ""),
        command,
        kind,
        exit_code: exitCode,
        output: output.slice(-8000),
    };
}
async function performanceMonitorTool(params) {
    const cfg = await config();
    const requested = csvParam(params, "sections");
    const wanted = requested.length > 0 ? requested : cfg.perfSections.split(",").map((part) => part.trim()).filter(Boolean);
    const sections = [];
    for (const name of wanted) {
        sections.push(oneOf(name, ["cpu", "memory", "battery", "thermal", "storage", "uptime", "load"], "cpu", "sections"));
    }
    const command = (0, devtools_js_1.buildPerformanceCommand)(sections);
    if (params.dry_run === true) {
        return { success: true, results: "Dry run, nothing executed:\n" + command, command, dry_run: true, sections };
    }
    const timeoutMs = numParam(params, "timeout_ms", cfg.perfTimeoutMs);
    const { output, exitCode } = await runTerminal(command, timeoutMs);
    const raw = (0, devtools_js_1.splitPerformanceOutput)(output);
    const parsed = {};
    const lines = [];
    for (const section of sections) {
        const text = raw[section] ?? "";
        try {
            if (section === "cpu") {
                const cpu = (0, devtools_js_1.parseProcStat)(text);
                parsed.cpu = cpu;
                lines.push("CPU busy " + cpu.cpu.busyPercent + "% across " + cpu.cores.length + " core(s): " +
                    cpu.cores.map((core, i) => "cpu" + i + " " + core.busyPercent + "%").join(", "));
            }
            else if (section === "memory") {
                const memory = (0, devtools_js_1.parseMemInfo)(text);
                parsed.memory = memory;
                lines.push("Memory used " + (memory.usedPercent ?? "?") + "% of " +
                    (memory.totalKb ? Math.round(memory.totalKb / 1024) + " MB" : "unknown total") +
                    ", available " + (memory.availableKb ? Math.round(memory.availableKb / 1024) + " MB" : "unknown"));
            }
            else if (section === "battery") {
                const battery = (0, devtools_js_1.parseDumpsysBattery)(text);
                parsed.battery = battery;
                lines.push("Battery " + (battery.percent ?? "?") + "%, " + (battery.status ?? "status unknown") +
                    (battery.temperatureC !== null ? ", " + battery.temperatureC + " C" : "") +
                    (battery.voltageMv !== null ? ", " + battery.voltageMv + " mV" : ""));
            }
            else if (section === "load") {
                const fields = text.split(/\s+/);
                parsed.load = { load1: Number(fields[0]) || null, load5: Number(fields[1]) || null, load15: Number(fields[2]) || null, raw: text };
                lines.push("Load average " + fields.slice(0, 3).join(" "));
            }
            else if (section === "uptime") {
                const seconds = Number(text.split(/\s+/)[0]);
                parsed.uptime = { uptimeSeconds: Number.isFinite(seconds) ? seconds : null, raw: text };
                lines.push("Uptime " + (Number.isFinite(seconds) ? Math.round(seconds / 360) / 10 + " hours" : text));
            }
            else {
                parsed[section] = { raw: text };
                lines.push(section + ":\n" + text.slice(0, 2000));
            }
        }
        catch (error) {
            parsed[section] = { raw: text, parse_error: error instanceof Error ? error.message : String(error) };
            lines.push(section + " could not be parsed on this device. Raw output:\n" + text.slice(0, 2000));
        }
    }
    return {
        success: true,
        results: lines.join("\n"),
        command,
        sections,
        exit_code: exitCode,
        ...parsed,
        raw,
    };
}
async function uiDebuggerTool(params) {
    const cfg = await config();
    const options = {
        onlyClickable: boolParam(params, "only_clickable", cfg.uiOnlyClickable),
        onlyWithText: boolParam(params, "only_with_text", cfg.uiOnlyWithText),
        searchText: strParam(params, "search_text"),
        maxNodes: numParam(params, "max_nodes", cfg.uiMaxNodes),
    };
    let xml;
    let command = null;
    if (typeof params.xml === "string" && params.xml !== "") {
        xml = params.xml;
    }
    else if (params.parse_existing === true) {
        const path = strParam(params, "dump_path") || cfg.uiDumpPath;
        const file = await Tools.Files.read(path);
        xml = typeof file === "string" ? file : file.content;
    }
    else {
        command = (0, devtools_js_1.buildUiDumpCommand)(strParam(params, "dump_path") || cfg.uiDumpPath);
        if (params.dry_run === true) {
            return { success: true, results: "Dry run, nothing executed:\n" + command, command, dry_run: true };
        }
        const timeoutMs = numParam(params, "timeout_ms", cfg.uiTimeoutMs);
        const { output, exitCode } = await runTerminal(command, timeoutMs);
        if (!/<hierarchy\b/.test(output)) {
            throw new Error("uiautomator dump produced no hierarchy (exit " + exitCode + "). Command: " + command +
                "\nOutput: " + output.slice(-2000) +
                "\nLive dumps need an Android shell in the terminal environment, or pass xml / parse_existing with a dump file.");
        }
        xml = output.slice(output.indexOf("<hierarchy"));
    }
    const parsed = (0, devtools_js_1.parseUiHierarchy)(xml, options);
    const describe = parsed.nodes.map((node) => "  ".repeat(node.depth) + "[" + node.index + "] " + (node.className.split(".").pop() || node.className) +
        (node.text ? " text=" + JSON.stringify(node.text) : "") +
        (node.contentDesc ? " desc=" + JSON.stringify(node.contentDesc) : "") +
        (node.resourceId ? " id=" + node.resourceId : "") +
        " bounds=" + node.bounds +
        (node.clickable ? " clickable" : "") + (node.scrollable ? " scrollable" : "") +
        (node.focused ? " focused" : "") + (node.password ? " password" : ""));
    return {
        success: true,
        results: parsed.totalNodes + " node(s) total, " + parsed.nodes.length + " shown" +
            (parsed.truncated ? " (truncated at max_nodes)" : "") + ":\n" + describe.join("\n"),
        command,
        total_nodes: parsed.totalNodes,
        shown_nodes: parsed.nodes.length,
        truncated: parsed.truncated,
        nodes: parsed.nodes,
    };
}
async function toolboxHelpTool(params) {
    const topic = (0, devtools_js_1.helpForTopic)(strParam(params, "topic"));
    return {
        success: true,
        results: topic.title + "\n\n" + topic.body +
            "\n\nTopics: " + devtools_js_1.HELP_TOPICS.map((entry) => entry.topic).join(", "),
        topic: topic.topic,
        topics: devtools_js_1.HELP_TOPICS.map((entry) => entry.topic),
    };
}
async function avatarInspectTool(params) {
    const cfg = await config();
    let bytes;
    let source;
    if (typeof params.data_base64 === "string" && params.data_base64 !== "") {
        bytes = (0, toolbox_js_1.bytesFromBase64)(params.data_base64);
        source = strParam(params, "file_name") || "base64 data";
    }
    else if (typeof params.path === "string" && params.path !== "") {
        const file = await Tools.Files.readBinary(params.path);
        bytes = (0, toolbox_js_1.bytesFromBase64)(file.contentBase64);
        source = params.path;
    }
    else {
        throw new Error("Give path or data_base64");
    }
    if (bytes.length > cfg.avatarMaxBytes) {
        throw new Error(source + " is " + bytes.length + " bytes, over the configured avatar max of " +
            cfg.avatarMaxBytes + " bytes; raise avatar_max_bytes in Toolbox settings to inspect it");
    }
    const inspection = (0, devtools_js_1.inspectAvatarBytes)(bytes, source);
    return {
        success: true,
        results: source + " (" + bytes.length + " bytes): backend " + inspection.backend +
            (inspection.animated === null ? "" : inspection.animated ? ", animated" : ", still") +
            (inspection.width && inspection.height ? ", " + inspection.width + "x" + inspection.height : "") +
            (inspection.version ? ", version " + inspection.version : "") +
            ". " + inspection.detail + " " + inspection.rendererNote,
        source,
        size: bytes.length,
        ...inspection,
    };
}
async function avatarEmotionResolveTool(params) {
    const cfg = await config();
    const emotion = requireText(params.emotion, "emotion");
    const availableRaw = JSON.parse(requireText(params.available_json, "available_json"));
    if (!Array.isArray(availableRaw) || availableRaw.some((v) => typeof v !== "string")) {
        throw new Error("available_json must be a JSON array of animation name strings");
    }
    let map = {};
    if (params.map_json !== undefined && params.map_json !== "") {
        const parsed = JSON.parse(requireText(params.map_json, "map_json"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("map_json must be a JSON object mapping emotions to animation names");
        }
        for (const [key, value] of Object.entries(parsed)) {
            if (typeof value !== "string")
                throw new Error("Map value for " + key + " is not a string");
            map[key] = value;
        }
    }
    const fallbackRaw = strParam(params, "fallback") || cfg.avatarEmotionFallback;
    const fallback = fallbackRaw.split(",").map((part) => part.trim()).filter(Boolean);
    const resolution = (0, devtools_js_1.resolveAvatarEmotion)(emotion, map, availableRaw, fallback);
    return {
        success: true,
        results: resolution.resolved
            ? "Emotion " + resolution.requested + " resolves to " + JSON.stringify(resolution.resolved) +
                " via " + resolution.source + " (tried: " + resolution.tried.join(", ") + ")"
            : "Emotion " + resolution.requested + " has no matching animation (tried: " +
                resolution.tried.join(", ") + "). Available: " + availableRaw.join(", "),
        ...resolution,
    };
}
const TOOL_HANDLERS = {
    calculator: calculatorTool,
    statistics: statisticsTool,
    unit_convert: unitConvertTool,
    unit_list: () => unitListTool(),
    hex_dump: hexDumpTool,
    hex_search: hexSearchTool,
    hex_patch: hexPatchTool,
    file_convert: fileConvertTool,
    reader_fetch: readerFetchTool,
    ffmpeg_run: ffmpegRunTool,
    ffmpeg_probe: ffmpegProbeTool,
    sql_inspect: sqlInspectTool,
    sql_query: sqlQueryTool,
    html_package: htmlPackageTool,
    android_intent: (params) => amTool(params, false),
    send_broadcast: (params) => amTool(params, true),
    performance_monitor: performanceMonitorTool,
    ui_debugger: uiDebuggerTool,
    toolbox_help: toolboxHelpTool,
    avatar_inspect: avatarInspectTool,
    avatar_emotion_resolve: avatarEmotionResolveTool,
    get_toolbox_settings: () => getSettings(),
    update_toolbox_settings: updateSettings,
};
async function toolTestTool(params) {
    const cfg = await config();
    const toolName = requireText(params.tool, "tool");
    if (toolName === "tool_test")
        throw new Error("tool_test cannot test itself");
    const handler = TOOL_HANDLERS[toolName];
    if (!handler) {
        throw new Error("Unknown Toolbox tool " + JSON.stringify(toolName) +
            "; tools: " + Object.keys(TOOL_HANDLERS).join(", ") + ", tool_test");
    }
    let toolParams = {};
    if (params.params_json !== undefined && params.params_json !== "") {
        const parsed = JSON.parse(requireText(params.params_json, "params_json"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("params_json must be a JSON object of tool parameters");
        }
        toolParams = parsed;
    }
    const repeat = Math.min(20, Math.max(1, Math.floor(numParam(params, "repeat", cfg.toolTestRepeat)) || 1));
    const runs = [];
    let lastResult = null;
    for (let run = 1; run <= repeat; run++) {
        const started = Date.now();
        try {
            lastResult = await handler(toolParams);
            runs.push({ run, success: true, milliseconds: Date.now() - started });
        }
        catch (error) {
            runs.push({
                run,
                success: false,
                milliseconds: Date.now() - started,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }
    const passed = runs.filter((entry) => entry.success).length;
    const averageMs = Math.round(runs.reduce((sum, entry) => sum + entry.milliseconds, 0) / runs.length);
    return {
        success: passed === repeat,
        results: "tool_test " + toolName + ": " + passed + "/" + repeat + " run(s) passed, average " +
            averageMs + " ms" +
            runs.filter((entry) => !entry.success).map((entry) => "\nRun " + entry.run + " failed: " + entry.error).join(""),
        tool: toolName,
        repeat,
        passed,
        average_milliseconds: averageMs,
        runs,
        last_result: lastResult,
    };
}
exports.calculator = (params) => wrap(calculatorTool, params);
exports.statistics = (params) => wrap(statisticsTool, params);
exports.unit_convert = (params) => wrap(unitConvertTool, params);
exports.unit_list = () => wrap(unitListTool, undefined);
exports.hex_dump = (params) => wrap(hexDumpTool, params);
exports.hex_search = (params) => wrap(hexSearchTool, params);
exports.hex_patch = (params) => wrap(hexPatchTool, params);
exports.file_convert = (params) => wrap(fileConvertTool, params);
exports.reader_fetch = (params) => wrap(readerFetchTool, params);
exports.ffmpeg_run = (params) => wrap(ffmpegRunTool, params);
exports.ffmpeg_probe = (params) => wrap(ffmpegProbeTool, params);
exports.sql_inspect = (params) => wrap(sqlInspectTool, params);
exports.sql_query = (params) => wrap(sqlQueryTool, params);
exports.html_package = (params) => wrap(htmlPackageTool, params);
exports.android_intent = (params) => wrap((p) => amTool(p, false), params);
exports.send_broadcast = (params) => wrap((p) => amTool(p, true), params);
exports.performance_monitor = (params) => wrap(performanceMonitorTool, params);
exports.ui_debugger = (params) => wrap(uiDebuggerTool, params);
exports.tool_test = (params) => wrap(toolTestTool, params);
exports.toolbox_help = (params) => wrap(toolboxHelpTool, params);
exports.avatar_inspect = (params) => wrap(avatarInspectTool, params);
exports.avatar_emotion_resolve = (params) => wrap(avatarEmotionResolveTool, params);
exports.get_toolbox_settings = () => wrap(getSettings, undefined);
exports.update_toolbox_settings = (params) => wrap(updateSettings, params);
