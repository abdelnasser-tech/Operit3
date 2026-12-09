import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/main/screens/OperitMainScreen.dart';

void main() {
  test('keyboard open: first back closes the keyboard only', () {
    expect(
      decideBackPressOutcome(
        keyboardVisible: true,
        drawerOpen: false,
        hasLayoutBackAction: false,
        canPop: true,
        isChatScreen: true,
      ),
      BackPressOutcome.closeKeyboard,
    );
  });

  test('keyboard open wins over drawer, router and exit prompt', () {
    expect(
      decideBackPressOutcome(
        keyboardVisible: true,
        drawerOpen: true,
        hasLayoutBackAction: true,
        canPop: true,
        isChatScreen: true,
      ),
      BackPressOutcome.closeKeyboard,
    );
  });

  test(
    'keyboard closed, no drawer, on the chat screen: first back shows the exit prompt',
    () {
      expect(
        decideBackPressOutcome(
          keyboardVisible: false,
          drawerOpen: false,
          hasLayoutBackAction: false,
          canPop: false,
          isChatScreen: true,
        ),
        BackPressOutcome.exitPrompt,
      );
    },
  );

  test(
    'keyboard closed on a non-chat screen: first back goes back to chat',
    () {
      expect(
        decideBackPressOutcome(
          keyboardVisible: false,
          drawerOpen: false,
          hasLayoutBackAction: false,
          canPop: false,
          isChatScreen: false,
        ),
        BackPressOutcome.resetToChat,
      );
    },
  );

  test('keyboard closed with the drawer open: first back closes the drawer', () {
    expect(
      decideBackPressOutcome(
        keyboardVisible: false,
        drawerOpen: true,
        hasLayoutBackAction: false,
        canPop: false,
        isChatScreen: false,
      ),
      BackPressOutcome.closeDrawer,
    );
  });

  test('keyboard closed with a router entry to pop: first back pops it', () {
    expect(
      decideBackPressOutcome(
        keyboardVisible: false,
        drawerOpen: false,
        hasLayoutBackAction: false,
        canPop: true,
        isChatScreen: false,
      ),
      BackPressOutcome.routerBack,
    );
  });
}
