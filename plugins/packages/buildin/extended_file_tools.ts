/* METADATA
{
    "api_version": "2.0.0",
    "name": "extended_file_tools",
    "display_name": {"zh":"Extended File Tools","en":"Extended File Tools"},
    "description": {
        "zh": "Extended file tools using v2 VFS: file_exists / move_file / copy_file / file_info / unzip_files / zip_files / open_file / share_file. The android/linux environment selects the Android filesystem or the Linux terminal filesystem (/virtual/linux); repo:<name> selects an attached local storage repository.",
        "en": "Extended file tools using v2 VFS: file_exists / move_file / copy_file / file_info / unzip_files / zip_files / open_file / share_file. The android/linux environment selects the Android filesystem or the Linux terminal filesystem (/virtual/linux); repo:<name> selects an attached local storage repository."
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
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false}
            ]
        },
        {
            "name": "move_file",
            "display": {"label": {"zh": "Move file", "en": "Move file"}, "icon": "file", "targetParameter": "source"},
            "description": {"zh":"Move or rename a file/directory.","en":"Move or rename a file/directory."},
            "parameters": [
                {"name":"source","description":{"zh":"Source path","en":"Source path"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination path","en":"Destination path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false}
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
                {"name":"source_environment","description":{"zh":"可选：源环境 android/linux/repo:<仓库名>","en":"Optional: source environment android/linux/repo:<name>"},"type":"string","required":false},
                {"name":"dest_environment","description":{"zh":"可选：目标环境 android/linux/repo:<仓库名>","en":"Optional: destination environment android/linux/repo:<name>"},"type":"string","required":false}
            ]
        },
        {
            "name": "file_info",
            "display": {"label": {"zh": "File info", "en": "File info"}, "icon": "info", "targetParameter": "path"},
            "description": {"zh":"Get file/directory info.","en":"Get file/directory info."},
            "parameters": [
                {"name":"path","description":{"zh":"Target path","en":"Target path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false}
            ]
        },
        {
            "name": "zip_files",
            "display": {"label": {"zh": "Zip files", "en": "Zip files"}, "icon": "package", "targetParameter": "source"},
            "description": {"zh":"Zip files/directories.","en":"Zip files/directories."},
            "parameters": [
                {"name":"source","description":{"zh":"Source path","en":"Source path"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination zip path","en":"Destination zip path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false},
                {"name":"include_root_directory","description":{"zh":"When zipping a directory, keep the source directory name as the top-level folder, default true","en":"When zipping a directory, keep the source directory name as the top-level folder, default true"},"type":"boolean","required":false}
            ]
        },
        {
            "name": "unzip_files",
            "display": {"label": {"zh": "Unzip files", "en": "Unzip files"}, "icon": "package", "targetParameter": "source"},
            "description": {"zh":"Unzip an archive.","en":"Unzip an archive."},
            "parameters": [
                {"name":"source","description":{"zh":"Zip file path","en":"Zip file path"},"type":"string","required":true},
                {"name":"destination","description":{"zh":"Destination directory","en":"Destination directory"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false}
            ]
        },
        {
            "name": "open_file",
            "display": {"label": {"zh": "Open file", "en": "Open file"}, "icon": "file", "targetParameter": "path"},
            "description": {"zh":"Open a file with system default app.","en":"Open a file with system default app."},
            "parameters": [
                {"name":"path","description":{"zh":"File path","en":"File path"},"type":"string","required":true},
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false}
            ]
        },
        {
            "name": "share_file",
            "display": {"label": {"zh": "Share file", "en": "Share file"}, "icon": "file", "targetParameter": "path"},
            "description": {"zh":"Share a file with other apps.","en":"Share a file with other apps."},
            "parameters": [
                {"name":"path","description":{"zh":"File path","en":"File path"},"type":"string","required":true},
                {"name":"title","description":{"zh":"Optional: share title","en":"Optional: share title"},"type":"string","required":false},
                {"name":"environment","description":{"zh":"可选：android/linux/repo:<仓库名>","en":"Optional: android/linux/repo:<name>"},"type":"string","required":false}
            ]
        }
    ]
}*/

/** Implements extended file tools through the shared v2 VFS host API. */
const ExtendedFileTools = (function () {
    interface ToolResponse<T> {
        success: boolean;
        message: string;
        data: T;
    }

    type FileEnvironment = 'android' | 'linux' | `repo:${string}`;

    interface PathParams {
        path: string;
        environment?: FileEnvironment;
    }

    interface TransferParams {
        source: string;
        destination: string;
        environment?: FileEnvironment;
    }

    interface CopyParams {
        source: string;
        destination: string;
        recursive?: boolean;
        source_environment?: FileEnvironment;
        dest_environment?: FileEnvironment;
    }

    interface ZipParams extends TransferParams {
        include_root_directory?: boolean;
    }

    interface ShareParams extends PathParams {
        title?: string;
    }

    /**
     * Normalizes an environment selector, defaulting to Android like
     * Operit 1: blank means android, android/linux are case-insensitive,
     * and repo:<name> keeps the repository name's own case for the mount
     * catalog lookup. Anything else is a hard error, never a silent
     * Android fallback.
     */
    function normalizeEnvironment(value: string | undefined, name: string): string | undefined {
        if (value === undefined) {
            return undefined;
        }
        const trimmed = value.trim();
        if (trimmed === '') {
            return undefined;
        }
        const lower = trimmed.toLowerCase();
        if (lower === 'android' || lower === 'linux') {
            return lower;
        }
        if (lower.startsWith('repo:')) {
            const repoName = trimmed.slice('repo:'.length).trim();
            if (repoName !== '') {
                return `repo:${repoName}`;
            }
        }
        throw new Error(`Invalid ${name}: expected "android", "linux", or "repo:<repositoryName>", got "${value}"`);
    }

    /** Rejects any environment value other than android, linux, or repo:<name>. */
    function validateEnvironment(value: string | undefined, name: string): void {
        normalizeEnvironment(value, name);
    }

    /**
     * Rejects a copy between a repository environment and the Linux
     * environment, in either direction, with the Operit 1 exact error.
     * Operit 1 refuses the combination because a SAF repository cannot be
     * addressed from the Linux terminal filesystem, and vice versa.
     */
    function validateCopyEnvironments(sourceRaw: string | undefined, destinationRaw: string | undefined): void {
        const source = normalizeEnvironment(sourceRaw, 'source_environment');
        const destination = normalizeEnvironment(destinationRaw, 'dest_environment');
        const isRepo = (value: string | undefined): boolean => value !== undefined && value.startsWith('repo:');
        const isLinux = (value: string | undefined): boolean => value === 'linux';
        if ((isRepo(source) || isRepo(destination)) && (isLinux(source) || isLinux(destination))) {
            throw new Error('Repository environment cannot be used with linux environment');
        }
    }

    interface VfsMount {
        name: string;
        vfsPath: string;
        backend: string;
        namespace: string;
    }

    /**
     * Cached mount catalog for repo: resolution, loaded once per package
     * invocation through Tools.Files.listMounts. The existing
     * Tools.Files.list call cannot serve this: it lists directory entries
     * by namespace segment (the mount id), never the human name.
     */
    let cachedMounts: VfsMount[] | null = null;

    async function listRepoMounts(): Promise<VfsMount[]> {
        if (cachedMounts !== null) {
            return cachedMounts;
        }
        const result = await Tools.Files.listMounts();
        cachedMounts = result.mounts ?? [];
        return cachedMounts;
    }

    /** Finds a mount by name, exact match first, then case-insensitive, matching Operit 1. */
    function findRepoMount(mounts: VfsMount[], name: string): VfsMount | undefined {
        return mounts.find((mount) => mount.name === name)
            ?? mounts.find((mount) => mount.name.toLowerCase() === name.toLowerCase());
    }

    /**
     * Maps a repo: path into the mount it names. Paths inside a repository
     * are absolute from the repository root, like Operit 1: `/` is the root
     * and `/work/index.html` is that file inside the repository.
     */
    async function resolveRepoPath(path: string, repoName: string): Promise<string> {
        const mounts = await listRepoMounts();
        const mount = findRepoMount(mounts, repoName);
        if (mount === undefined) {
            throw new Error(`Unknown repository "${repoName}": no attached local storage repository with that name`);
        }
        if (path === '' || path === '/') {
            return mount.vfsPath;
        }
        return mount.vfsPath + (path.startsWith('/') ? path : '/' + path);
    }

    /**
     * Maps a plain path into the Linux terminal filesystem, /virtual/linux,
     * or into an attached repository for a repo:<name> environment.
     * Operit 1 maps a linux environment path into the proot rootfs; Operit 3
     * addresses that same rootfs through the /virtual/linux VFS mount, so the
     * translation happens here, in front of the v2 VFS host API, which takes
     * no environment argument. Paths that already name a VFS mount, such as
     * /virtual/linux or /operitapp, are used as given. An android environment
     * never changes the path.
     */
    async function resolveEnvironmentPath(path: string, environmentRaw: string | undefined): Promise<string> {
        const environment = normalizeEnvironment(environmentRaw, 'environment');
        if (path.startsWith('/virtual/') || path.startsWith('/mnt/')
            || path.startsWith('node:') || path.startsWith('cas:') || path.startsWith('content:')) {
            return path;
        }
        if (environment === 'linux') {
            if (path.startsWith('/virtual/') || path.startsWith('/mnt/linux')) {
                return path;
            }
            if (path === '' || path === '/') {
                return '/virtual/linux';
            }
            return '/virtual/linux' + (path.startsWith('/') ? path : '/' + path);
        }
        if (environment !== undefined && environment.startsWith('repo:')) {
            const repoName = environment.slice('repo:'.length);
            if (repoName.trim() === '') {
                throw new Error('Invalid environment: repository name is empty in "repo:"');
            }
            return resolveRepoPath(path, repoName);
        }
        return path;
    }

    /** Checks whether a VFS path exists; success follows the existence result, as in Operit 1. */
    async function file_exists(params: PathParams): Promise<ToolResponse<FileExistsData>> {
        validateEnvironment(params.environment, 'environment');
        const result = await Tools.Files.exists(await resolveEnvironmentPath(params.path, params.environment));
        return { success: !!result && (result.exists ?? true), message: 'Check complete', data: result };
    }

    /** Moves or renames a file or directory inside one environment. */
    async function move_file(params: TransferParams): Promise<ToolResponse<FileOperationData>> {
        validateEnvironment(params.environment, 'environment');
        const result = await Tools.Files.move(
            await resolveEnvironmentPath(params.source, params.environment),
            await resolveEnvironmentPath(params.destination, params.environment)
        );
        return { success: result.successful, message: result.details, data: result };
    }

    /**
     * Copies a file or directory, resolving each side in its own environment
     * so an android to linux copy (or the reverse) crosses environments.
     */
    async function copy_file(params: CopyParams): Promise<ToolResponse<FileOperationData>> {
        validateEnvironment(params.source_environment, 'source_environment');
        validateEnvironment(params.dest_environment, 'dest_environment');
        validateCopyEnvironments(params.source_environment, params.dest_environment);
        const result = await Tools.Files.copy(
            await resolveEnvironmentPath(params.source, params.source_environment),
            await resolveEnvironmentPath(params.destination, params.dest_environment),
            params.recursive ?? false
        );
        return { success: result.successful, message: result.details, data: result };
    }

    /** Returns file or directory info without treating absence as a tool failure. */
    async function file_info(params: PathParams): Promise<ToolResponse<FileInfoData>> {
        validateEnvironment(params.environment, 'environment');
        const result = await Tools.Files.info(await resolveEnvironmentPath(params.path, params.environment));
        return { success: true, message: 'File info retrieved', data: result };
    }

    /** Creates a ZIP archive with the requested root directory layout. */
    async function zip_files(params: ZipParams): Promise<ToolResponse<FileOperationData>> {
        validateEnvironment(params.environment, 'environment');
        const result = await Tools.Files.zip(
            await resolveEnvironmentPath(params.source, params.environment),
            await resolveEnvironmentPath(params.destination, params.environment),
            params.include_root_directory
        );
        return { success: result.successful, message: result.details, data: result };
    }

    /** Extracts a ZIP archive to a VFS directory. */
    async function unzip_files(params: TransferParams): Promise<ToolResponse<FileOperationData>> {
        validateEnvironment(params.environment, 'environment');
        const result = await Tools.Files.unzip(
            await resolveEnvironmentPath(params.source, params.environment),
            await resolveEnvironmentPath(params.destination, params.environment)
        );
        return { success: result.successful, message: result.details, data: result };
    }

    /**
     * Opens a VFS file using the host's system handler. Operit 1 does not
     * support opening files in the Linux environment, so that case fails
     * here with the same message instead of opening the wrong file.
     */
    async function open_file(params: PathParams): Promise<ToolResponse<FileOperationData>> {
        validateEnvironment(params.environment, 'environment');
        if (normalizeEnvironment(params.environment, 'environment') === 'linux') {
            return { success: false, message: 'Opening files is not supported in Linux environment. Use readFile instead.', data: { operation: 'open', path: params.path, successful: false, details: 'Opening files is not supported in Linux environment. Use readFile instead.' } };
        }
        const result = await Tools.Files.open(await resolveEnvironmentPath(params.path, params.environment));
        return { success: result.successful, message: result.details, data: result };
    }

    /**
     * Shares a VFS file through the host with an optional title. Operit 1
     * does not support sharing files from the Linux environment, so that
     * case fails here with the same message.
     */
    async function share_file(params: ShareParams): Promise<ToolResponse<FileOperationData>> {
        validateEnvironment(params.environment, 'environment');
        if (normalizeEnvironment(params.environment, 'environment') === 'linux') {
            return { success: false, message: 'File sharing is not supported in Linux environment', data: { operation: 'share', path: params.path, successful: false, details: 'File sharing is not supported in Linux environment' } };
        }
        const result = await Tools.Files.share(await resolveEnvironmentPath(params.path, params.environment), params.title);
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
            message: 'Extended file tools package loaded (no destructive tests run)',
            data: {
                results: [
                    { tool: 'file_exists', result: { success: null, message: 'Not tested' } },
                    { tool: 'move_file', result: { success: null, message: 'Not tested (moves/renames files)' } },
                    { tool: 'copy_file', result: { success: null, message: 'Not tested (copies files)' } },
                    { tool: 'file_info', result: { success: null, message: 'Not tested' } },
                    { tool: 'zip_files', result: { success: null, message: 'Not tested (writes a zip file)' } },
                    { tool: 'unzip_files', result: { success: null, message: 'Not tested (writes extracted files)' } },
                    { tool: 'open_file', result: { success: null, message: 'Not tested (opens the system app)' } },
                    { tool: 'share_file', result: { success: null, message: 'Not tested (opens the share sheet)' } },
                ],
            },
        });
    }

    return {
        /** Completes a VFS existence check. */
        file_exists: (params: PathParams) => completeTool(file_exists, params),
        /** Completes a VFS move or rename. */
        move_file: (params: TransferParams) => completeTool(move_file, params),
        /** Completes a VFS copy, including cross-environment copies. */
        copy_file: (params: CopyParams) => completeTool(copy_file, params),
        /** Completes a VFS file info lookup. */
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
