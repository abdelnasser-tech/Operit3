import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/chat/viewmodel/ChatMessageLookupRequests.dart';

void main() {
  test('opening a chat search request is consumable once by the chat screen', () {
    ChatMessageLookupRequests.open('chat-1');
    final request = ChatMessageLookupRequests.requests.value;
    expect(request, isNotNull);
    expect(request!.chatId, 'chat-1');
    expect(request.favoritesOnly, isFalse);
    expect(ChatMessageLookupRequests.consume(request), isTrue);
    expect(ChatMessageLookupRequests.requests.value, isNull);
    // A consumed request cannot be consumed again.
    expect(ChatMessageLookupRequests.consume(request), isFalse);
  });

  test('opening a favorites-only search keeps the flag', () {
    ChatMessageLookupRequests.open('chat-2', favoritesOnly: true);
    final request = ChatMessageLookupRequests.requests.value;
    expect(request!.chatId, 'chat-2');
    expect(request.favoritesOnly, isTrue);
    expect(ChatMessageLookupRequests.consume(request), isTrue);
  });
}
