// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';

/// Minimum client version recorded for every marketplace publication.
const String marketMinimumAppVersion = '2.0.0';

/// Maximum client version recorded for every marketplace publication.
const String marketMaximumAppVersion = '2.99.99';
final Uri coreMarketAuthCompletionRedirectUri = Uri.parse(
  'https://api.operit.app/oauth/github/complete',
);

String firstNonBlank(Iterable<String> values) {
  for (final value in values) {
    final trimmed = value.trim();
    if (trimmed.isNotEmpty) {
      return trimmed;
    }
  }
  return '';
}

String artifactTypeLabel(String type) {
  return switch (type.trim()) {
    'package' => 'Package',
    'script' => 'Script',
    final value when value.isNotEmpty => value,
    _ => 'Artifact',
  };
}

/// Starts a broker transaction for one Flutter market browser surface.
Future<GitHubOAuthBrokerLoginStart> startCoreMarketAuthLogin({
  required GeneratedCoreProxyClients clients,
  Uri? completionRedirectUri,
}) async {
  final redirectUri =
      completionRedirectUri ?? coreMarketAuthCompletionRedirectUri;
  final broker = clients.servicesGitHubOAuthBrokerService;
  final start = await broker.startLogin(
    completionRedirectUri: redirectUri.toString(),
  );
  final authorizationUrl = Uri.tryParse(start.authorizationUrl);
  if (authorizationUrl == null ||
      authorizationUrl.scheme != 'https' ||
      authorizationUrl.host != 'github.com') {
    throw StateError('Invalid GitHub OAuth authorizationUrl');
  }
  return start;
}

/// Claims the GitHub OAuth broker transaction after the browser reaches its completion URL.
Future<String> completeCoreMarketAuthLogin({
  required GeneratedCoreProxyClients clients,
  required GitHubOAuthBrokerLoginStart start,
  required Uri completionUrl,
  Uri? completionRedirectUri,
}) async {
  final redirectUri =
      completionRedirectUri ?? coreMarketAuthCompletionRedirectUri;
  if (!isMarketAuthCompletionUri(completionUrl, redirectUri: redirectUri)) {
    throw StateError('GitHub OAuth callback destination is invalid');
  }
  final broker = clients.servicesGitHubOAuthBrokerService;
  final result = await broker.completeLogin(
    completion: GitHubOAuthBrokerLoginCompletion(
      attemptId: start.attemptId,
      completionUrl: completionUrl.toString(),
    ),
  );
  return result.login;
}

/// Returns whether one browser navigation reached the default OAuth completion destination.
bool isCoreMarketAuthCompletionUri(Uri uri) {
  return isMarketAuthCompletionUri(
    uri,
    redirectUri: coreMarketAuthCompletionRedirectUri,
  );
}

/// Returns whether a browser URL reached the callback destination for one login.
bool isMarketAuthCompletionUri(Uri uri, {required Uri redirectUri}) {
  return uri.scheme == redirectUri.scheme &&
      uri.host == redirectUri.host &&
      uri.port == redirectUri.port &&
      uri.path == redirectUri.path;
}

String formatMarketDate(String value) {
  final trimmed = value.trim();
  if (trimmed.isEmpty) {
    return '-';
  }
  return trimmed.length >= 10 ? trimmed.substring(0, 10) : trimmed;
}

/// Localizes the fixed market taxonomy while preserving unknown server categories.
({String name, String description}) marketCategoryText(
  MarketCategoryInfo category,
  AppLocalizations l10n,
) => switch (category.id) {
  'search_research' => (
    name: l10n.marketCategorySearch,
    description: l10n.marketCategorySearchDescription,
  ),
  'dev_code' => (
    name: l10n.marketCategoryDevelopment,
    description: l10n.marketCategoryDevelopmentDescription,
  ),
  'automation_workflow' => (
    name: l10n.marketCategoryAutomation,
    description: l10n.marketCategoryAutomationDescription,
  ),
  'docs_knowledge' => (
    name: l10n.marketCategoryDocuments,
    description: l10n.marketCategoryDocumentsDescription,
  ),
  'media_content' => (
    name: l10n.marketCategoryMedia,
    description: l10n.marketCategoryMediaDescription,
  ),
  'chat_communication' => (
    name: l10n.marketCategoryCommunication,
    description: l10n.marketCategoryCommunicationDescription,
  ),
  'integration_api' => (
    name: l10n.marketCategoryIntegration,
    description: l10n.marketCategoryIntegrationDescription,
  ),
  'system_data' => (
    name: l10n.marketCategorySystem,
    description: l10n.marketCategorySystemDescription,
  ),
  'business_productivity' => (
    name: l10n.marketCategoryProductivity,
    description: l10n.marketCategoryProductivityDescription,
  ),
  'life_entertainment' => (
    name: l10n.marketCategoryEntertainment,
    description: l10n.marketCategoryEntertainmentDescription,
  ),
  'other' => (
    name: l10n.marketCategoryOther,
    description: l10n.marketCategoryOtherDescription,
  ),
  _ => (
    name: _marketCategoryFallbackName(category),
    description: _marketCategoryFallbackDescription(category),
  ),
};

/// English category name for a bare category id, for surfaces that only
/// have the id (entry detail badge and metadata). Known ids use the same
/// localized taxonomy as the category grid instead of showing the raw
/// `search_research` style id.
String marketCategoryNameForId(String categoryId, AppLocalizations l10n) {
  final id = categoryId.trim();
  if (id.isEmpty) return '';
  return marketCategoryText(
    MarketCategoryInfo(id: id, name: '', description: null),
    l10n,
  ).name;
}

bool _hasCjk(String text) {
  for (final rune in text.runes) {
    if ((rune >= 0x3400 && rune <= 0x9FFF) ||
        (rune >= 0xF900 && rune <= 0xFAFF) ||
        (rune >= 0x3040 && rune <= 0x30FF) ||
        (rune >= 0xAC00 && rune <= 0xD7AF)) {
      return true;
    }
  }
  return false;
}

/// Unknown server categories carry a Chinese name. Show a readable English
/// label derived from the id instead, so the category stays visible and
/// selectable without leaking Chinese into the English UI.
String _marketCategoryFallbackName(MarketCategoryInfo category) {
  final name = category.name.trim();
  if (name.isNotEmpty && !_hasCjk(name)) return name;
  const acronyms = <String, String>{
    'ai': 'AI',
    'api': 'API',
    'mcp': 'MCP',
    'ui': 'UI',
    'a2a': 'A2A',
  };
  final words = category.id
      .split(RegExp(r'[_\-\s]+'))
      .where((word) => word.isNotEmpty)
      .map(
        (word) =>
            acronyms[word.toLowerCase()] ??
            '${word[0].toUpperCase()}${word.substring(1)}',
      )
      .toList(growable: false);
  return words.isEmpty ? 'Other' : words.join(' ');
}

String _marketCategoryFallbackDescription(MarketCategoryInfo category) {
  final description = category.description?.trim() ?? '';
  return _hasCjk(description) ? '' : description;
}
