import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/system/ChatSyncSettingsPanel.dart';

void main() {
  group('Chat Sync settings', () {
    test('private workspace deletion is off by default', () {
      const settings = ChatSyncSettings();
      expect(settings.deletePrivateWorkspaceWithChat, isFalse);
      expect(ChatSyncSettings.fromJson(null).deletePrivateWorkspaceWithChat,
          isFalse);
      expect(
          ChatSyncSettings.fromJson(const <String, Object?>{})
              .deletePrivateWorkspaceWithChat,
          isFalse);
    });

    test('round trips through json', () {
      const settings = ChatSyncSettings(deletePrivateWorkspaceWithChat: true);
      final restored = ChatSyncSettings.fromJson(settings.toJson());
      expect(restored.deletePrivateWorkspaceWithChat, isTrue);
    });

    test('unknown values fall back to defaults', () {
      final restored = ChatSyncSettings.fromJson(const <String, Object?>{
        'deletePrivateWorkspaceWithChat': 'yes',
        'futureField': 1,
      });
      expect(restored.deletePrivateWorkspaceWithChat, isFalse);
    });
  });
}
