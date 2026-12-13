// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../theme/OperitGlassSurface.dart';
import '../../packages/components/StoreVisuals.dart';

/// Memory spaces for the active profile identity.
///
/// Switching the profile identity above switches the whole runtime
/// data space, including memory. Inside one identity, memory is one
/// shared global library used by every chat, plus optional extra
/// shared libraries that characters can mount. Selecting a library
/// here switches the browsing and editing target below: counts,
/// search, USER.md and export all act on the selected owner.
class MemorySpacesCard extends StatefulWidget {
  const MemorySpacesCard({super.key, required this.clients});

  final GeneratedCoreProxyClients clients;

  @override
  State<MemorySpacesCard> createState() => _MemorySpacesCardState();
}

class _MemoryStore {
  const _MemoryStore({required this.id, required this.name});

  final String id;
  final String name;

  String get ownerKey => 'shared:$id';
  bool get isGlobal => id == 'global';
}

class _MemorySpacesCardState extends State<MemorySpacesCard> {
  List<_MemoryStore> _stores = const <_MemoryStore>[];
  String _selectedId = 'global';
  bool _loading = true;
  bool _busy = false;
  String? _error;
  int? _selectedTotal;
  List<String> _searchTitles = const <String>[];
  final TextEditingController _searchController = TextEditingController();

  _MemoryStore? get _selected {
    for (final store in _stores) {
      if (store.id == _selectedId) return store;
    }
    return _stores.isEmpty ? null : _stores.first;
  }

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<Object?> _call(String method, Map<String, Object?> payload) {
    return widget.clients.application.packageManager().invokeToolPkgPublicApi(
      packageName: 'com.operit.memory_base',
      methodName: method,
      payload: payload,
    );
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final raw = await _call('memory.shared.list', const <String, Object?>{});
      final stores = <_MemoryStore>[];
      if (raw is List) {
        for (final entry in raw) {
          if (entry is Map && entry['id'] is String) {
            final name = entry['name'];
            stores.add(
              _MemoryStore(
                id: entry['id'] as String,
                name: name is String && name.isNotEmpty
                    ? name
                    : entry['id'] as String,
              ),
            );
          }
        }
      }
      if (!mounted) return;
      setState(() {
        _stores = stores;
        if (!stores.any((store) => store.id == _selectedId) &&
            stores.isNotEmpty) {
          _selectedId = stores.first.id;
        }
        _loading = false;
      });
      await _loadSelectedTotal();
    } catch (error) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'Memory package is not available: $error';
        });
      }
    }
  }

  Future<void> _loadSelectedTotal() async {
    final selected = _selected;
    if (selected == null) return;
    try {
      final raw = await _call('memory.list', <String, Object?>{
        'ownerKey': selected.ownerKey,
        'limit': 1,
      });
      if (!mounted) return;
      setState(() {
        _selectedTotal = raw is Map && raw['total'] is num
            ? (raw['total'] as num).toInt()
            : null;
      });
    } catch (_) {
      if (mounted) setState(() => _selectedTotal = null);
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (error, stackTrace) {
      debugPrint('Memory space action failed: $error\n$stackTrace');
      if (mounted) setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<String?> _nameDialog(String title, String initial) {
    final controller = TextEditingController(text: initial);
    return showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: controller,
          autofocus: true,
          maxLength: 80,
          decoration: const InputDecoration(labelText: 'Library name'),
          onSubmitted: (value) => Navigator.of(context).pop(value.trim()),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(controller.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    ).whenComplete(controller.dispose);
  }

  Future<void> _create() async {
    final name = await _nameDialog('New memory library', '');
    if (name == null || name.isEmpty || !mounted) return;
    await _run(() async {
      final raw = await _call('memory.shared.create', <String, Object?>{
        'name': name,
      });
      await _load();
      if (raw is Map && raw['id'] is String && mounted) {
        setState(() {
          _selectedId = raw['id'] as String;
          _searchTitles = const <String>[];
        });
        await _loadSelectedTotal();
      }
    });
  }

  Future<void> _rename(_MemoryStore store) async {
    final name = await _nameDialog('Rename memory library', store.name);
    if (name == null || name.isEmpty || name == store.name || !mounted) {
      return;
    }
    await _run(() async {
      await _call('memory.shared.rename', <String, Object?>{
        'id': store.id,
        'name': name,
      });
      await _load();
    });
  }

  Future<void> _delete(_MemoryStore store) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: Icon(
          Icons.delete_outline_rounded,
          color: Theme.of(context).colorScheme.error,
        ),
        title: Text('Delete ${store.name}?'),
        content: const Text(
          'The library and every memory in it are deleted. Character '
          'mounts of this library are detached. This cannot be undone.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
              foregroundColor: Theme.of(context).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _run(() async {
      await _call('memory.shared.delete', <String, Object?>{'id': store.id});
      if (mounted) {
        setState(() {
          _selectedId = 'global';
          _searchTitles = const <String>[];
        });
      }
      await _load();
    });
  }

  Future<void> _search() async {
    final selected = _selected;
    final query = _searchController.text.trim();
    if (selected == null || query.isEmpty) return;
    await _run(() async {
      final raw = await _call('memory.search', <String, Object?>{
        'ownerKey': selected.ownerKey,
        'query': query,
      });
      final titles = <String>[];
      if (raw is Map && raw['items'] is List) {
        for (final item in raw['items'] as List) {
          if (item is Map && item['title'] is String) {
            titles.add(item['title'] as String);
          }
        }
      }
      if (mounted) setState(() => _searchTitles = titles);
    });
  }

  Future<void> _editUserProfile() async {
    final selected = _selected;
    if (selected == null) return;
    await _run(() async {
      final raw = await _call('memory.user.read', <String, Object?>{
        'ownerKey': selected.ownerKey,
      });
      final content = raw is Map && raw['content'] is String
          ? raw['content'] as String
          : '';
      if (!mounted) return;
      final controller = TextEditingController(text: content);
      final saved = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('USER.md · ${selected.name}'),
          content: SizedBox(
            width: 640,
            child: TextField(
              controller: controller,
              minLines: 12,
              maxLines: 20,
              style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
              decoration: const InputDecoration(
                labelText: 'USER.md content',
                alignLabelWithHint: true,
              ),
            ),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Save USER.md'),
            ),
          ],
        ),
      );
      final next = controller.text;
      controller.dispose();
      if (saved != true) return;
      await _call('memory.user.write', <String, Object?>{
        'ownerKey': selected.ownerKey,
        'content': next,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Saved USER.md for ${selected.name}.'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    });
  }

  Future<void> _export() async {
    final selected = _selected;
    if (selected == null) return;
    await _run(() async {
      final raw = await _call('memory.export', <String, Object?>{
        'ownerKey': selected.ownerKey,
      });
      final content = raw is Map && raw['content'] is String
          ? raw['content'] as String
          : '';
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('Export · ${selected.name}'),
          content: SizedBox(
            width: 640,
            child: SingleChildScrollView(
              child: SelectableText(
                content,
                style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
              ),
            ),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: content));
                if (context.mounted) Navigator.of(context).pop();
              },
              child: const Text('Copy JSON'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Close'),
            ),
          ],
        ),
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final selected = _selected;
    return OperitGlassSurface(
      color: storeCardColor(scheme),
      borderRadius: storeCardRadius,
      border: Border.all(color: storeCardBorderColor(scheme)),
      material: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(Icons.psychology_outlined, color: scheme.primary),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Memory spaces',
                    style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                FilledButton.tonalIcon(
                  onPressed: _busy || _loading ? null : _create,
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('New library'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            const Text(
              'Switching the profile identity above switches the whole '
              'data space, including memory. Inside this identity, the '
              'global library is used by every chat. Extra shared '
              'libraries can be mounted by characters. Selecting a '
              'library switches the search, USER.md and export target '
              'below.',
            ),
            if (_loading) ...<Widget>[
              const SizedBox(height: 12),
              const LinearProgressIndicator(minHeight: 2),
            ],
            if (_error != null) ...<Widget>[
              const SizedBox(height: 8),
              Text(_error!, style: TextStyle(color: scheme.error)),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(
                  onPressed: _busy ? null : _load,
                  child: const Text('Retry'),
                ),
              ),
            ],
            const SizedBox(height: 10),
            if (!_loading && _stores.isEmpty && _error == null)
              const Text('No memory libraries found.'),
            for (final store in _stores)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                  store.isGlobal
                      ? Icons.public_outlined
                      : Icons.groups_outlined,
                  color: store.id == _selectedId ? scheme.primary : null,
                ),
                title: Text(store.name),
                subtitle: Text(
                  store.isGlobal
                      ? '${store.ownerKey} · used by every chat'
                      : '${store.ownerKey} · shared library',
                ),
                selected: store.id == _selectedId,
                onTap: _busy
                    ? null
                    : () {
                        setState(() {
                          _selectedId = store.id;
                          _searchTitles = const <String>[];
                          _selectedTotal = null;
                        });
                        unawaited(_loadSelectedTotal());
                      },
                trailing: Wrap(
                  spacing: 0,
                  children: <Widget>[
                    IconButton(
                      tooltip: 'Rename library',
                      icon: const Icon(Icons.edit_outlined),
                      onPressed: _busy ? null : () => unawaited(_rename(store)),
                    ),
                    IconButton(
                      tooltip: store.isGlobal
                          ? 'The global library cannot be deleted'
                          : 'Delete library',
                      icon: const Icon(Icons.delete_outline_rounded),
                      onPressed: _busy || store.isGlobal
                          ? null
                          : () => unawaited(_delete(store)),
                    ),
                  ],
                ),
              ),
            if (selected != null) ...<Widget>[
              const Divider(height: 24),
              Text(
                'Selected: ${selected.name} (${selected.ownerKey})'
                '${_selectedTotal == null ? '' : ' · $_selectedTotal memories'}',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 10),
              Row(
                children: <Widget>[
                  Expanded(
                    child: TextField(
                      controller: _searchController,
                      decoration: const InputDecoration(
                        labelText: 'Search selected library',
                        prefixIcon: Icon(Icons.search_rounded),
                      ),
                      onSubmitted: (_) => unawaited(_search()),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.tonal(
                    onPressed: _busy ? null : _search,
                    child: const Text('Search'),
                  ),
                ],
              ),
              if (_searchTitles.isNotEmpty) ...<Widget>[
                const SizedBox(height: 8),
                Text('${_searchTitles.length} matches'),
                for (final title in _searchTitles.take(20))
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.note_outlined, size: 18),
                    title: Text(title),
                  ),
              ],
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: <Widget>[
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _editUserProfile,
                    icon: const Icon(Icons.person_outline_rounded, size: 18),
                    label: const Text('Edit USER.md'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _export,
                    icon: const Icon(Icons.download_outlined, size: 18),
                    label: const Text('Export JSON'),
                  ),
                  TextButton.icon(
                    onPressed: _busy ? null : _load,
                    icon: const Icon(Icons.refresh_rounded, size: 18),
                    label: const Text('Refresh'),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
