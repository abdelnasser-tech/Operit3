import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/system/ShowerControlSettingsPanel.dart';

void main() {
  group('ShowerControlSettings', () {
    test('defaults keep existing flows working with guards on', () {
      const settings = ShowerControlSettings();
      expect(settings.requireAgentToken, isFalse);
      expect(settings.leaseIdleSeconds, 300);
      expect(settings.observationMaxAgeSeconds, 120);
      expect(settings.requireObservationReceipt, isTrue);
      expect(settings.confirmHighRisk, isTrue);
      expect(settings.confirmationExpirySeconds, 300);
      expect(settings.pipPreview, isFalse);
      expect(settings.auditMaxEntries, 500);
      expect(settings.onboardingCodeMinutes, 15);
      expect(settings.blockedApps, isEmpty);
      expect(settings.readOnlyApps, isEmpty);
      expect(settings.highRiskKeywords, contains('checkout'));
    });

    test('round trips every field', () {
      const settings = ShowerControlSettings(
        requireAgentToken: true,
        leaseIdleSeconds: 0,
        observationMaxAgeSeconds: 0,
        requireObservationReceipt: false,
        confirmHighRisk: false,
        confirmationExpirySeconds: 60,
        pipPreview: true,
        auditMaxEntries: 0,
        onboardingCodeMinutes: 5,
        blockedApps: <String>['com.bank.app'],
        readOnlyApps: <String>['com.mail.app'],
        highRiskApps: <String>['com.shop.app'],
        highRiskKeywords: <String>['pay'],
      );
      final restored = ShowerControlSettings.fromJson(settings.toJson());
      expect(restored.toJson(), settings.toJson());
    });

    test('missing and malformed values fall back to defaults', () {
      final settings = ShowerControlSettings.fromJson(<String, Object?>{
        'leaseIdleSeconds': -5,
        'blockedApps': 'not a list',
      });
      expect(settings.leaseIdleSeconds, 0);
      expect(settings.blockedApps, isEmpty);
      expect(
        ShowerControlSettings.fromJson(null).confirmHighRisk,
        isTrue,
      );
    });
  });
}
