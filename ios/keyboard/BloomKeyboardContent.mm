#import <React/RCTEventEmitter.h>
#import <React/RCTBridgeModule.h>
#import "BloomKeyboardImageReceiver.h"

@interface BloomKeyboardContent : RCTEventEmitter
@end

@implementation BloomKeyboardContent {
  NSMutableDictionary<NSNumber *, id> *_receivers;
}
RCT_EXPORT_MODULE(BloomKeyboardContentV1)
- (instancetype)init { return [super initWithDisabledObservation]; }
+ (BOOL)requiresMainQueueSetup { return NO; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[@"bloomKeyboardImage", @"bloomKeyboardImageError"]; }

RCT_EXPORT_METHOD(bind:(nonnull NSNumber *)editorTag receiver:(nonnull NSNumber *)receiverId) {
  if (@available(iOS 14.0, macCatalyst 14.0, *)) {
    [self bindEditor:editorTag receiver:receiverId];
  }
}

- (void)bindEditor:(NSNumber *)editorTag receiver:(NSNumber *)receiverId API_AVAILABLE(ios(14.0), macCatalyst(14.0)) {
  if (!_receivers) _receivers = [NSMutableDictionary new];
  [_receivers[receiverId] unbind];
  UIView *editor = [self.viewRegistry_DEPRECATED viewForReactTag:editorTag];
  if (!editor) { [_receivers removeObjectForKey:receiverId]; return; }
  __weak BloomKeyboardContent *weakSelf = self;
  _receivers[receiverId] = [BloomKeyboardImageReceiver bindToEditor:editor receive:^(NSDictionary *image) {
    [weakSelf sendEventWithName:@"bloomKeyboardImage" body:@{@"receiverId":receiverId, @"image":image}];
  } reject:^(NSString *reason) {
    [weakSelf sendEventWithName:@"bloomKeyboardImageError" body:@{@"receiverId":receiverId, @"reason":reason}];
  }];
}

RCT_EXPORT_METHOD(unbind:(nonnull NSNumber *)receiverId) {
  [_receivers[receiverId] unbind];
  [_receivers removeObjectForKey:receiverId];
}

- (void)invalidate {
  dispatch_async(dispatch_get_main_queue(), ^{
    for (id receiver in self->_receivers.allValues) [receiver unbind];
    [self->_receivers removeAllObjects];
  });
  [super invalidate];
}
@end
