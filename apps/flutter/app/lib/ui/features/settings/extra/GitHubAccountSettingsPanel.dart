// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../packages/model/GitHubAccountState.dart';
import '../../packages/screens/GitHubOAuthLoginDialog.dart';
import 'ExtraSettingsWidgets.dart';

/// Shows the signed-in GitHub account as "Name · @login", or "@login"
/// when the account has no display name.
String formatGitHubAccountLabel(String login, String? name) {
  final clean = name?.trim() ?? '';
  if (clean.isEmpty) {
    return '@$login';
  }
  return '$clean · @$login';
}

/// The GitHub account state a [GitHubAccountSettingsPanel] shows, kept
/// behind an interface so the panel can be tested without Core.
abstract class GitHubAccountView {
  bool get loaded;
  bool get loggedIn;
  String? get login;
  String? get displayName;
  String? get avatarUrl;
  Object? get error;
  Future<void> refresh();
  Future<void> logout();
}

/// The real account view, backed by [GitHubAccountState].
class CoreGitHubAccountView implements GitHubAccountView {
  CoreGitHubAccountView(GeneratedCoreProxyClients clients)
    : _state = GitHubAccountState.of(clients);

  final GitHubAccountState _state;

  @override
  bool get loaded => _state.loaded;

  @override
  bool get loggedIn => _state.loggedIn;

  @override
  String? get login => _state.user?.login;

  @override
  String? get displayName => _state.user?.name;

  @override
  String? get avatarUrl => _state.user?.avatarUrl;

  @override
  Object? get error => _state.error;

  @override
  Future<void> refresh() => _state.refresh();

  @override
  Future<void> logout() => _state.logout();
}

/// GitHub Account settings screen.
///
/// Operit 1 had a GitHub account settings entry; Operit 2 has the
/// pieces but no dedicated screen: the OAuth login dialog
/// (`GitHubOAuthLoginDialog.dart`, already verified present) and the
/// signed-in account state (`GitHubAccountState`) are only surfaced
/// inside the profile panel and the market creator center. This screen
/// puts them in Settings: the signed-in account, sign in, sign out, and
/// refresh. The account is what publishing and the creator center need.
class GitHubAccountSettingsPanel extends StatefulWidget {
  const GitHubAccountSettingsPanel({
    super.key,
    this.account,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
    this.onSignIn,
  });

  /// The account view to show. Tests pass a fake; the panel builds the
  /// real Core-backed view from [clients] when none is given.
  final GitHubAccountView? account;

  final GeneratedCoreProxyClients clients;

  /// Called when Sign in is tapped. Tests pass a fake; the panel opens
  /// the GitHub OAuth login dialog when none is given.
  final Future<void> Function()? onSignIn;

  @override
  State<GitHubAccountSettingsPanel> createState() =>
      _GitHubAccountSettingsPanelState();
}

class _GitHubAccountSettingsPanelState
    extends State<GitHubAccountSettingsPanel> {
  late final GitHubAccountView _account =
      widget.account ?? CoreGitHubAccountView(widget.clients);

  bool _loading = true;
  bool _working = false;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      await _account.refresh();
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
        });
      }
    }
  }

  Future<void> _signIn() async {
    if (_working) {
      return;
    }
    setState(() {
      _working = true;
    });
    try {
      if (widget.onSignIn != null) {
        await widget.onSignIn!();
      } else {
        await showGitHubOAuthLoginDialog(
          context: context,
          clients: widget.clients,
          onLoginCompleted: _load,
        );
      }
      await _load();
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    } finally {
      if (mounted) {
        setState(() {
          _working = false;
        });
      }
    }
  }

  Future<void> _signOut() async {
    if (_working) {
      return;
    }
    setState(() {
      _working = true;
    });
    try {
      await _account.logout();
      await _load();
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    } finally {
      if (mounted) {
        setState(() {
          _working = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final error = _account.error;
    final status = _loading
        ? 'Loading GitHub account...'
        : error != null
        ? 'Could not load the GitHub account: $error'
        : _account.loggedIn && _account.login != null
        ? formatGitHubAccountLabel(_account.login!, _account.displayName)
        : 'Not signed in';
    final avatarUrl = _account.avatarUrl;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        ExtraSettingsSectionCard(
          title: 'GitHub Account',
          subtitle:
              'The signed-in GitHub account that publishing and the creator center need.',
          children: <Widget>[
            ListTile(
              key: const ValueKey('github-account-status'),
              contentPadding: EdgeInsets.zero,
              dense: true,
              leading: _account.loggedIn && avatarUrl != null
                  ? CircleAvatar(
                      radius: 20,
                      backgroundImage: NetworkImage(avatarUrl),
                    )
                  : const CircleAvatar(
                      radius: 20,
                      child: Icon(Icons.code_rounded),
                    ),
              title: const Text('GitHub account'),
              subtitle: Text(status),
              trailing: _loading || _working
                  ? const SizedBox.square(
                      dimension: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : _account.loggedIn
                  ? TextButton(
                      key: const ValueKey('github-account-sign-out'),
                      onPressed: _signOut,
                      child: const Text('Sign out'),
                    )
                  : TextButton(
                      key: const ValueKey('github-account-sign-in'),
                      onPressed: _signIn,
                      child: const Text('Sign in'),
                    ),
            ),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                key: const ValueKey('github-account-refresh'),
                onPressed: _loading || _working ? null : _load,
                icon: const Icon(Icons.refresh_rounded, size: 18),
                label: const Text('Refresh'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
