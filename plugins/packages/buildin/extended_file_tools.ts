/* METADATA
{
    "api_version": "2.0.0",
    "name": "extended_file_tools",
    "display_name": {"zh":"Extended File Tools","en":"Extended File Tools"},
    "description": {
        "zh": "Extended file tools: file_exists / move_file / copy_file / file_info / unzip_files / zip_files / open_file / share_file (removed from default file tools).",
        "en": "Extended file tools: file_exists / move_file / copy_file / file_info / unzip_files / zip_files / open_file / share_file (removed from default file tools)."
    },
    "category": "File",
    "enabledByDefault": true,
    "tools": [
        {
            "name": "file_exists",
            "display": {"label": {"zh": "Check file", "en": "Check file"}, "icon": "file", "targetParameter": "path"},
            "description": {"zh":"Check if a file or directory exists.","en":"Check if a file or directory exists."},
            "parameters": [
                {"name":"path","description":{"zh":"Target path","en":"Target path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false}
            ]
        },
        {
            "name": "move_file",
            "display": {"label": {"zh": "Move file", "en": "Move file"}, "icon": "file", "targetParameter": "source"},
            "description": {"zh":"Move or rename a file/directory.","en":"Move or rename a file/directory."},
            "parameters": [
                {"name":"source","description":{"zh":"Source path","en":"Source path"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination path","en":"Destination path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false}
            ]
        },
        {
            "name": "copy_file",
            "display": {"label": {"zh": "Copy file", "en": "Copy file"}, "icon": "file", "targetParameter": "source"},
            "description": {"zh":"Copy a file/directory (supports cross-environment copy).","en":"Copy a file/directory (supports cross-environment copy)."},
            "parameters": [
                {"name":"source","description":{"zh":"Source path","en":"Source path"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination path","en":"Destination path"},"type":"string","required":true},
                {"name":"recursive","description":{"zh":"可选：是否递归，默认 false","en":"Optional: recursive (default: false)"},"type":"boolean","required":false},
                {"name":"source_environment","description":{"zh":"可选：源环境 android、linux，或 repo:<id>","en":"Optional: source environment android, linux, or repo:<id>"},"type":"string","required":false},
                {"name":"dest_environment","description":{"zh":"可选：目标环境 android、linux，或 repo:<id>","en":"Optional: destination environment android, linux, or repo:<id>"},"type":"string","required":false}
            ]
        },
        {
            "name": "file_info",
            "display": {"label": {"zh": "File info", "en": "File info"}, "icon": "file", "targetParameter": "path"},
            "description": {"zh":"Get file/directory info.","en":"Get file/directory info."},
            "parameters": [
                {"name":"path","description":{"zh":"Target path","en":"Target path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false}
            ]
        },
        {
            "name": "zip_files",
            "display": {"label": {"zh": "Zip files", "en": "Zip files"}, "icon": "package", "targetParameter": "source"},
            "description": {"zh":"Zip files/directories.","en":"Zip files/directories."},
            "parameters": [
                {"name":"source","description":{"zh":"Source path (VFS path)","en":"Source path (VFS path)"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination zip path (VFS path)","en":"Destination zip path (VFS path)"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false},
                {"name":"include_root_directory","description":{"zh":"When zipping a directory, keep the source directory name as the top-level folder, default true","en":"When zipping a directory, keep the source directory name as the top-level folder, default true"},"type":"boolean","required":false}
            ]
        },
        {
            "name": "unzip_files",
            "display": {"label": {"zh": "Unzip files", "en": "Unzip files"}, "icon": "package", "targetParameter": "source"},
            "description": {"zh":"Unzip an archive.","en":"Unzip an archive."},
            "parameters": [
                {"name":"source","description":{"zh":"Zip file path (VFS path)","en":"Zip file path (VFS path)"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination directory (VFS path)","en":"Destination directory (VFS path)"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false}
            ]
        },
        {
            "name": "open_file",
            "display": {"label": {"zh": "Open file", "en": "Open file"}, "icon": "file", "targetParameter": "path"},
            "description": {"zh":"Open a file with system default app.","en":"Open a file with system default app."},
            "parameters": [
                {"name":"path","description":{"zh":"File path (VFS path)","en":"File path (VFS path)"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false}
            ]
        },
        {
            "name": "share_file",
            "display": {"label": {"zh": "Share file", "en": "Share file"}, "icon": "file", "targetParameter": "path"},
            "description": {"zh":"Share a file with other apps.","en":"Share a file with other apps."},
            "parameters": [
                {"name":"path","description":{"zh":"File path (VFS path)","en":"File path (VFS path)"},"type":"string","required":true},
                {"name":"title","description":{"zh":"Optional: share title","en":"Optional: share title"},"type":"string","required":false},
                {"name":"environment","description":{"zh":"可选：android、linux，或 repo:<id>（SAF 文档树）","en":"Optional: android, linux, or repo:<id> (SAF document tree)"},"type":"string","required":false}
            ]
        }
    ]
}*/

/**
 * Implements extended file tools through the shared v2 VFS host API.
 *
 * Parity with Operit 1 (examples/extended_file_tools.ts, commit a3613c8):
 * all eight tools are present, and every tool takes the optional
 * `environment` selector Operit 1 has, with `copy_file` additionally taking
 * `recursive` (default false, as in Operit 1) plus per-side
 * `source_environment` / `dest_environment` for cross-environment copies.
 *
 * Operit 1 selects the filesystem with the `environment` argument
 * (StandardFileSystemTools: blank means Android, "linux" delegates to
 * LinuxFileSystemTools for the Ubuntu PRoot user space, "repo:<id>"
 * delegates to SafFileSystemTools for an authorized SAF document tree).
 * Operit 3 has no such argument on Tools.Files: its VFS is one unified
 * namespace, and the environment is addressed by path instead:
 * Android lives under /virtual/android/..., the Linux user space under
 * /virtual/linux/..., and SAF trees under /virtual/android/documents/<id>/...
 * (see core/crates/foundation/vfs/src/PathMapper.rs and
 * plugins/packages/buildin/super_admin/src/tools.ts). This package
 * translates Operit 1's `environment` argument into those VFS paths, so a
 * model calling with environment "linux" really operates in the Linux user
 * space instead of silently operating on Android paths. A path that already
 * addresses a VFS namespace (/virtual/..., /mnt/..., node:..., cas:...) is
 * left untouched, and an unknown environment is a hard error, never a
 * silent fallback to Android.
 *
 * Operit 1 limits carried over verbatim (LinuxFileSystemTools):
 * opening a file is not supported in the Linux environment (use readFile
 * instead) and sharing a file is not supported in the Linux environment.
 * The file_exists success rule is Operit 1's too: success follows the
 * existence result, so a missing path reports success false instead of
 * success true with exists false.
 */
const ExtendedFileTools = (function () {
    interface ToolResponse<T> {
        success: boolean;
        message: string;
        data: T;
    }

    interface PathParams {
        path: string;
        environment?: string;
    }

    interface TransferParams {
        source: string;
        destination: string;
        environment?: string;
    }

    interface CopyParams {
        source: string;
        destination: string;
        recursive?: boolean;
        source_environment?: string;
        dest_environment?: string;
    }

    interface ZipParams extends TransferParams {
        include_root_directory?: boolean;
    }

    interface ShareParams extends PathParams {
        title?: string;
    }

    /** A normalized environment selector: android, linux, or repo:<id>. */
    type FileEnvironment = "android" | "linux" | string;

    /** Normalizes an environment argument, defaulting to Android like Operit 1. */
    function normalizeEnvironment(environment?: string): FileEnvironment {
        const value = (environment ?? "").trim();
        if (value === "") {
            return "android";
        }
        const lower = value.toLowerCase();
        if (lower === "android" || lower === "linux") {
            return lower;
        }
        if (lower.startsWith("repo:")) {
            const id = value.slice("repo:".length).trim();
            if (id === "") {
                throw new Error("Invalid environment \"repo:\": a SAF document tree id is required, for example repo:my-docs.");
            }
            return `repo:${id}`;
        }
        throw new Error(`Unknown environment "${environment}": use "android", "linux", or "repo:<id>".`);
    }

    /** Whether a path already addresses a VFS namespace and must not be rewritten. */
    function isQualifiedVfsPath(path: string): boolean {
        return path.startsWith("/virtual/")
            || path.startsWith("/mnt/")
            || path.startsWith("node:")
            || path.startsWith("cas:")
            || path.startsWith("content:");
    }

    /**
     * Translates an Operit 1 style path + environment pair into the Operit 3
     * VFS path the host actually operates on. Android paths pass through
     * unchanged (the existing Operit 3 behaviour); Linux paths are rooted
     * under /virtual/linux; repo:<id> paths are rooted under the matching
     * SAF tree at /virtual/android/documents/<id>.
     */
    function resolveEnvironmentPath(path: string, environment?: string): string {
        const env = normalizeEnvironment(environment);
        if (env === "android" || isQualifiedVfsPath(path)) {
            return path;
        }
        if (env === "linux") {
            if (path.startsWith("/")) {
                return `/virtual/linux${path}`;
            }
            return `/virtual/linux/${path}`;
        }
        const id = env.slice("repo:".length);
        if (path.startsWith("/")) {
            return `/virtual/android/documents/${id}${path}`;
        }
        return `/virtual/android/documents/${id}/${path}`;
    }

    /** Operit 1's Linux limit: opening a file is not supported there. */
    function linuxOpenNotSupported(): ToolResponse<never> {
        return { success: false, message: "Opening files is not supported in Linux environment. Use readFile instead.", data: undefined as never };
    }

    /** Operit 1's Linux limit: sharing a file is not supported there. */
    function linuxShareNotSupported(): ToolResponse<never> {
        return { success: false, message: "File sharing is not supported in Linux environment", data: undefined as never };
    }

    /** Checks whether a VFS path exists; success follows the existence result, as in Operit 1. */
    async function file_exists(params: PathParams): Promise<ToolResponse<FileExistsData>> {
        const path = resolveEnvironmentPath(params.path, params.environment);
        const result = await Tools.Files.exists(path);
        return { success: !!result && (result.exists ?? true), message: "Check complete", data: result };
    }

    /** Moves or renames a file or directory, across environments when asked. */
    async function move_file(params: TransferParams): Promise<ToolResponse<FileOperationData>> {
        const source = resolveEnvironmentPath(params.source, params.environment);
        const destination = resolveEnvironmentPath(params.destination, params.environment);
        const result = await Tools.Files.move(source, destination);
        return { success: result.successful, message: result.details, data: result };
    }

    /**
     * Copies a file or directory. Recursive defaults to false, as in
     * Operit 1 (Operit 3's Core default copy tool defaults it to true, so
     * the value is always passed explicitly here). Each side is resolved
     * in its own environment, so android-to-linux copies work.
     */
    async function copy_file(params: CopyParams): Promise<ToolResponse<FileOperationData>> {
        const source = resolveEnvironmentPath(params.source, params.source_environment);
        const destination = resolveEnvironmentPath(params.destination, params.dest_environment);
        const recursive = params.recursive ?? false;
        const result = await Tools.Files.copy(source, destination, recursive);
        return { success: result.successful, message: result.details, data: result };
    }

    /** Reads metadata for a file or directory. */
    async function file_info(params: PathParams): Promise<ToolResponse<FileInfoData>> {
        const path = resolveEnvironmentPath(params.path, params.environment);
        const result = await Tools.Files.info(path);
        return { success: true, message: "File info retrieved", data: result };
    }

    /** Creates a ZIP archive with the requested root directory layout. */
    async function zip_files(params: ZipParams): Promise<ToolResponse<FileOperationData>> {
        const source = resolveEnvironmentPath(params.source, params.environment);
        const destination = resolveEnvironmentPath(params.destination, params.environment);
        const result = await Tools.Files.zip(source, destination, params.include_root_directory);
        return { success: result.successful, message: result.details, data: result };
    }

    /** Extracts a ZIP archive to a VFS directory. */
    async function unzip_files(params: TransferParams): Promise<ToolResponse<FileOperationData>> {
        const source = resolveEnvironmentPath(params.source, params.environment);
        const destination = resolveEnvironmentPath(params.destination, params.environment);
        const result = await Tools.Files.unzip(source, destination);
        return { success: result.successful, message: result.details, data: result };
    }

    /** Opens a VFS file using the host's system handler. Not supported in the Linux environment. */
    async function open_file(params: PathParams): Promise<ToolResponse<FileOperationData>> {
        if (normalizeEnvironment(params.environment) === "linux") {
            return linuxOpenNotSupported();
        }
        const path = resolveEnvironmentPath(params.path, params.environment);
        const result = await Tools.Files.open(path);
        return { success: result.successful, message: result.details, data: result };
    }

    /** Shares a VFS file through the host with an optional title. Not supported in the Linux environment. */
    async function share_file(params: ShareParams): Promise<ToolResponse<FileOperationData>> {
        if (normalizeEnvironment(params.environment) === "linux") {
            return linuxShareNotSupported();
        }
        const path = resolveEnvironmentPath(params.path, params.environment);
        const result = await Tools.Files.share(path, params.title);
        return { success: result.successful, message: result.details, data: result };
    }

    /** Completes a tool invocation and reports host errors to the caller. */
    async function completeTool<P, T>(func: (params: P) => Promise<ToolResponse<T>>, params: P): Promise<void> {
        try {
            complete(await func(params));
        } catch (error: unknown) {
            complete({ success: false, message: String(error) });
        }
    }

    /**
     * Reports package availability without performing file operations.
     * Mirrors Operit 1's main(): one entry per tool, marked not tested,
     * since actually running them would move, copy, open, or share files.
     */
    async function main(): Promise<void> {
        complete({
            success: true,
            message: "Extended file tools package loaded (no destructive tests run)",
            data: {
                results: [
                    { tool: "file_exists", result: { success: null, message: "Not tested" } },
                    { tool: "move_file", result: { success: null, message: "Not tested (moves/renames files)" } },
                    { tool: "copy_file", result: { success: null, message: "Not tested (copies files)" } },
                    { tool: "file_info", result: { success: null, message: "Not tested" } },
                    { tool: "zip_files", result: { success: null, message: "Not tested (writes a zip file)" } },
                    { tool: "unzip_files", result: { success: null, message: "Not tested (writes extracted files)" } },
                    { tool: "open_file", result: { success: null, message: "Not tested (opens the system app)" } },
                    { tool: "share_file", result: { success: null, message: "Not tested (opens the share sheet)" } },
                ],
            },
        });
    }

    return {
        /** Completes a VFS existence check. */
        file_exists: (params: PathParams) => completeTool(file_exists, params),
        /** Completes a VFS move or rename. */
        move_file: (params: TransferParams) => completeTool(move_file, params),
        /** Completes a VFS copy, optionally recursive and cross-environment. */
        copy_file: (params: CopyParams) => completeTool(copy_file, params),
        /** Completes a VFS file-info read. */
        file_info: (params: PathParams) => completeTool(file_info, params),
        /** Completes a VFS archive operation. */
        zip_files: (params: ZipParams) => completeTool(zip_files, params),
        /** Completes a VFS extraction operation. */
        unzip_files: (params: TransferParams) => completeTool(unzip_files, params),
        /** Completes a host file open operation. */
        open_file: (params: PathParams) => completeTool(open_file, params),
        /** Completes a host file share operation. */
        share_file: (params: ShareParams) => completeTool(share_file, params),
        main,
    };
})();

exports.file_exists = ExtendedFileTools.file_exists;
exports.move_file = ExtendedFileTools.move_file;
exports.copy_file = ExtendedFileTools.copy_file;
exports.file_info = ExtendedFileTools.file_info;
exports.zip_files = ExtendedFileTools.zip_files;
exports.unzip_files = ExtendedFileTools.unzip_files;
exports.open_file = ExtendedFileTools.open_file;
exports.share_file = ExtendedFileTools.share_file;
exports.main = ExtendedFileTools.main;
