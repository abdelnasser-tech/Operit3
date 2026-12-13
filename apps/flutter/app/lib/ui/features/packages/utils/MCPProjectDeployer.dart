// ignore_for_file: file_names

import 'dart:convert';
import 'dart:io';

/// MCP deployer analysis, ported from Operit 1 MCPDeployer,
/// MCPProjectAnalyzer, and MCPConfigGenerator. The Rust analyzer
/// and generator exist in Core but were never exposed to the UI, so
/// this mirrors their detection rules in Dart: project type from
/// marker files, main entry from package metadata or convention,
/// TypeScript output path from tsconfig, Python module from
/// pyproject or layout, and a README mcpServers example when one
/// is present. Generated args are absolute paths and Python gets
/// PYTHONPATH, because the saved ServerConfig has no cwd field.
enum McpProjectType { python, typescript, nodejs, unknown }

class McpProjectAnalysis {
  const McpProjectAnalysis({
    required this.directory,
    required this.type,
    required this.suggestedServerId,
    required this.command,
    required this.args,
    required this.envKeys,
    required this.markers,
    required this.configExample,
    required this.warnings,
  });

  final String directory;
  final McpProjectType type;
  final String suggestedServerId;
  final String command;
  final List<String> args;

  /// Environment variable names found in .env.example, .env.sample,
  /// or the README config example. Values are never read from .env.
  final List<String> envKeys;

  /// Marker files that were found, for display.
  final List<String> markers;

  /// A validated mcpServers example from the README, when present.
  final String? configExample;
  final List<String> warnings;

  String get typeLabel => switch (type) {
    McpProjectType.python => 'Python',
    McpProjectType.typescript => 'TypeScript',
    McpProjectType.nodejs => 'Node.js',
    McpProjectType.unknown => 'Unknown',
  };
}

String _join(String dir, String name) =>
    dir.endsWith('/') ? '$dir$name' : '$dir/$name';

String _baseName(String path) {
  final trimmed = path.endsWith('/') && path.length > 1
      ? path.substring(0, path.length - 1)
      : path;
  final slash = trimmed.lastIndexOf('/');
  return slash < 0 ? trimmed : trimmed.substring(slash + 1);
}

String _serverIdFrom(String name) {
  final cleaned = name
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9_-]+'), '-')
      .replaceAll(RegExp(r'^-+|-+$'), '');
  return cleaned.isEmpty ? 'mcp-server' : cleaned;
}

Future<bool> _isFile(String path) async =>
    (await FileSystemEntity.type(path)) == FileSystemEntityType.file;

Future<String?> _readText(String path) async {
  try {
    return await File(path).readAsString();
  } catch (_) {
    return null;
  }
}

Future<List<String>> _childNames(String dir) async {
  try {
    return await Directory(
      dir,
    ).list(followLinks: false).map((entity) => _baseName(entity.path)).toList();
  } catch (_) {
    return const <String>[];
  }
}

/// Extracts the first README JSON block that parses and contains an
/// mcpServers object, matching the Rust analyzer validation.
String? extractMcpConfigExample(String readme) {
  final fence = RegExp(r'```(?:json)?\s*\n([\s\S]*?)```');
  for (final match in fence.allMatches(readme)) {
    final body = match.group(1)?.trim() ?? '';
    if (!body.contains('mcpServers')) continue;
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map && decoded['mcpServers'] is Map) {
        return const JsonEncoder.withIndent('  ').convert(decoded);
      }
    } catch (_) {
      continue;
    }
  }
  return null;
}

List<String> _envKeysFrom(String text) {
  final keys = <String>[];
  for (final line in text.split('\n')) {
    final trimmed = line.trim();
    if (trimmed.isEmpty || trimmed.startsWith('#')) continue;
    final match = RegExp(
      r'^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=',
    ).firstMatch(trimmed);
    if (match != null && !keys.contains(match.group(1))) {
      keys.add(match.group(1)!);
    }
  }
  return keys;
}

/// Analyzes one local project folder. Throws a [StateError] with a
/// readable message when the folder cannot be read at all.
Future<McpProjectAnalysis> analyzeMcpProject(String directory) async {
  final dir = directory.trim();
  if (dir.isEmpty) {
    throw StateError('Choose a project folder first.');
  }
  if ((await FileSystemEntity.type(dir)) != FileSystemEntityType.directory) {
    throw StateError(
      'Folder not found or not readable: $dir. '
      'On Android, pick a folder the app can read, or type a '
      'workspace path.',
    );
  }

  const markerNames = <String>[
    'package.json',
    'tsconfig.json',
    'pyproject.toml',
    'requirements.txt',
    'setup.py',
    'Cargo.toml',
    'go.mod',
  ];
  final markers = <String>[];
  for (final name in markerNames) {
    if (await _isFile(_join(dir, name))) markers.add(name);
  }
  final children = await _childNames(dir);
  bool hasExt(String ext) =>
      children.any((name) => name.toLowerCase().endsWith('.$ext'));
  final hasTsFiles = hasExt('ts') || hasExt('tsx');
  final hasJsFiles = hasExt('js') || hasExt('mjs') || hasExt('cjs');
  final hasPyFiles = hasExt('py');

  Map<String, Object?>? packageJson;
  final packageText = await _readText(_join(dir, 'package.json'));
  if (packageText != null) {
    try {
      final decoded = jsonDecode(packageText);
      if (decoded is Map) packageJson = Map<String, Object?>.from(decoded);
    } catch (_) {
      packageJson = null;
    }
  }
  final dependencies = <String>{
    for (final section in <String>['dependencies', 'devDependencies'])
      if (packageJson?[section] is Map)
        ...(packageJson![section] as Map).keys.map((key) => '$key'),
  };
  final hasTypeScriptDependency =
      dependencies.contains('typescript') ||
      dependencies.contains('@modelcontextprotocol/sdk') && hasTsFiles;

  final type =
      markers.contains('tsconfig.json') || hasTsFiles || hasTypeScriptDependency
      ? McpProjectType.typescript
      : markers.contains('package.json') || hasJsFiles
      ? McpProjectType.nodejs
      : markers.contains('requirements.txt') ||
            markers.contains('pyproject.toml') ||
            markers.contains('setup.py') ||
            hasPyFiles
      ? McpProjectType.python
      : McpProjectType.unknown;

  final warnings = <String>[];
  var command = '';
  var args = <String>[];

  String? packageName;
  final rawName = packageJson?['name'];
  if (rawName is String && rawName.isNotEmpty) {
    packageName = rawName.split('/').last;
  }

  if (type == McpProjectType.typescript || type == McpProjectType.nodejs) {
    command = 'node';
    String? mainFile;
    final bin = packageJson?['bin'];
    if (bin is String && bin.isNotEmpty) mainFile = bin;
    if (bin is Map && bin.isNotEmpty) {
      final first = bin.values.first;
      if (first is String) mainFile = first;
    }
    final main = packageJson?['main'];
    if (mainFile == null && main is String && main.isNotEmpty) {
      mainFile = main;
    }
    if (type == McpProjectType.typescript) {
      var outDir = 'dist';
      var rootDir = 'src';
      final tsconfig = await _readText(_join(dir, 'tsconfig.json'));
      if (tsconfig != null) {
        final out = RegExp(r'"outDir"\s*:\s*"([^"]+)"').firstMatch(tsconfig);
        final root = RegExp(r'"rootDir"\s*:\s*"([^"]+)"').firstMatch(tsconfig);
        if (out != null) outDir = out.group(1)!;
        if (root != null) rootDir = root.group(1)!;
      }
      String? mainTs;
      for (final candidate in <String>[
        '$rootDir/index.ts',
        'src/index.ts',
        'index.ts',
        '$rootDir/main.ts',
        'src/main.ts',
        'main.ts',
        '$rootDir/server.ts',
        'src/server.ts',
        'server.ts',
      ]) {
        if (await _isFile(_join(dir, candidate))) {
          mainTs = candidate;
          break;
        }
      }
      final compiled = mainTs == null
          ? '$outDir/index.js'
          : '$outDir/${mainTs.replaceFirst(RegExp('^${RegExp.escape(rootDir)}/'), '').replaceFirst(RegExp(r'^src/'), '').replaceAll(RegExp(r'\.tsx?$'), '.js')}';
      final entry = mainFile != null && mainFile.endsWith('.js')
          ? mainFile
          : compiled;
      args = <String>[_join(dir, entry.replaceFirst(RegExp(r'^\./'), ''))];
      if (!await _isFile(args.first)) {
        warnings.add(
          'Compiled entry ${args.first} does not exist yet. '
          'Build the project first, for example npm run build, '
          'or edit the arguments below.',
        );
      }
    } else {
      mainFile ??=
          <String>[
            'index.js',
            'server.js',
            'app.js',
            'main.js',
            'dist/index.js',
            'build/index.js',
          ].firstWhere(
            (candidate) => children.contains(candidate.split('/').first),
            orElse: () => 'index.js',
          );
      args = <String>[_join(dir, mainFile.replaceFirst(RegExp(r'^\./'), ''))];
      if (!await _isFile(args.first)) {
        warnings.add(
          'Entry ${args.first} does not exist. Edit the arguments '
          'below to point at the real entry file.',
        );
      }
    }
  } else if (type == McpProjectType.python) {
    final venvPython = _join(dir, '.venv/bin/python');
    final venvPythonAlt = _join(dir, 'venv/bin/python');
    command = await _isFile(venvPython)
        ? venvPython
        : await _isFile(venvPythonAlt)
        ? venvPythonAlt
        : 'python3';
    String? module;
    final pyproject = await _readText(_join(dir, 'pyproject.toml'));
    if (pyproject != null) {
      final name = RegExp(
        r'^\s*name\s*=\s*"([^"]+)"',
        multiLine: true,
      ).firstMatch(pyproject);
      if (name != null) {
        module = name.group(1)!.replaceAll('-', '_').toLowerCase();
        packageName ??= name.group(1);
      }
    }
    if (module == null) {
      final srcChildren = await _childNames(_join(dir, 'src'));
      for (final child in srcChildren) {
        if (await _isFile(_join(dir, 'src/$child/__init__.py'))) {
          module = child;
          break;
        }
      }
    }
    if (module == null) {
      for (final candidate in <String>[
        'main.py',
        'server.py',
        'app.py',
        '__main__.py',
      ]) {
        if (children.contains(candidate)) {
          module = candidate == '__main__.py'
              ? _baseName(dir).replaceAll('-', '_').toLowerCase()
              : candidate.replaceAll('.py', '');
          break;
        }
      }
    }
    module ??= _baseName(dir).replaceAll('-', '_').toLowerCase();
    args = <String>['-m', module];
    if (markers.contains('requirements.txt')) {
      warnings.add(
        'requirements.txt found. Install dependencies into the '
        'project venv before starting, or the server will fail '
        'on import.',
      );
    }
  } else {
    warnings.add(
      'No Python, Node.js, or TypeScript markers found. '
      'Set the command and arguments manually below.',
    );
  }

  String? readme;
  for (final candidate in <String>[
    'README.md',
    'readme.md',
    'INSTALL.md',
    'docs/README.md',
  ]) {
    readme = await _readText(_join(dir, candidate));
    if (readme != null) break;
  }
  final configExample = readme == null ? null : extractMcpConfigExample(readme);

  final envKeys = <String>[];
  for (final candidate in <String>['.env.example', '.env.sample']) {
    final text = await _readText(_join(dir, candidate));
    if (text != null) {
      for (final key in _envKeysFrom(text)) {
        if (!envKeys.contains(key)) envKeys.add(key);
      }
    }
  }
  if (configExample != null) {
    try {
      final decoded = jsonDecode(configExample) as Map;
      final servers = decoded['mcpServers'] as Map;
      for (final server in servers.values) {
        if (server is Map && server['env'] is Map) {
          for (final key in (server['env'] as Map).keys) {
            if (!envKeys.contains('$key')) envKeys.add('$key');
          }
        }
      }
    } catch (_) {
      // The example was already validated; ignore shape drift here.
    }
  }

  return McpProjectAnalysis(
    directory: dir,
    type: type,
    suggestedServerId: _serverIdFrom(packageName ?? _baseName(dir)),
    command: command,
    args: args,
    envKeys: envKeys,
    markers: markers,
    configExample: configExample,
    warnings: warnings,
  );
}

/// Builds the mcpServers JSON for one deployed project, in the exact
/// shape mergeConfigFromJsonWithScope and ServerConfig accept.
String buildMcpDeployConfig({
  required String serverId,
  required String command,
  required List<String> args,
  required Map<String, String> env,
  required List<String> autoApprove,
  required bool disabled,
}) {
  final config = <String, Object?>{
    'mcpServers': <String, Object?>{
      serverId.trim(): <String, Object?>{
        'command': command.trim(),
        'args': args
            .map((arg) => arg.trim())
            .where((arg) => arg.isNotEmpty)
            .toList(growable: false),
        'env': env,
        'disabled': disabled,
        'autoApprove': autoApprove
            .map((tool) => tool.trim())
            .where((tool) => tool.isNotEmpty)
            .toList(growable: false),
      },
    },
  };
  return const JsonEncoder.withIndent('  ').convert(config);
}

/// Parses KEY=value or KEY: value lines from the deploy form.
/// Blank lines and comments are skipped. A line without a
/// separator is an error the caller shows, never silently dropped.
Map<String, String> parseMcpEnvLines(String text) {
  final env = <String, String>{};
  for (final line in text.split('\n')) {
    final trimmed = line.trim();
    if (trimmed.isEmpty || trimmed.startsWith('#')) continue;
    final equals = trimmed.indexOf('=');
    final colon = trimmed.indexOf(':');
    final separator = equals > 0
        ? equals
        : colon > 0
        ? colon
        : -1;
    if (separator <= 0) {
      throw FormatException(
        'Environment line needs KEY=value format: $trimmed',
      );
    }
    final key = trimmed.substring(0, separator).trim();
    if (!RegExp(r'^[A-Za-z_][A-Za-z0-9_]*$').hasMatch(key)) {
      throw FormatException('Invalid environment variable name: $key');
    }
    env[key] = trimmed.substring(separator + 1).trim();
  }
  return env;
}
