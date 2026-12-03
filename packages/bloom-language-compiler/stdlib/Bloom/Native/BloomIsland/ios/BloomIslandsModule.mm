// The `BloomIslands` native module, as Android's: `setProps(key, json)` and
// `setTheme(key, preset, scheme)` feed a keyed island's data and theme off React's commit
// (BloomUI's `BloomIslandStore`), and islands' events reach JavaScript as `DeviceEventEmitter`'s
// `BloomIslandEvent` ({ key, name, payload }), which Mention's FeedIslandList listens to.
//
#import "BloomIslandsModule.h"
#import "BloomIsland-Swift.h"

static __weak BloomIslandsModule *shared;

@implementation BloomIslandsModule {
  BOOL _listening;
}

RCT_EXPORT_MODULE(BloomIslands)

+ (BOOL)requiresMainQueueSetup { return YES; }

- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

- (instancetype)init
{
  if (self = [super init]) shared = self;
  return self;
}

- (NSDictionary *)constantsToExport
{
  return @{@"directEventVersion": @1, @"islandContentSizeVersion": @1, @"intrinsicHeightVersion": @1, @"hostContentSlotsVersion": @1, @"registeredIslands": [BloomIslandBridge registeredNames]};
}

- (NSArray<NSString *> *)supportedEvents { return @[ @"BloomIslandEvent" ]; }

- (void)startObserving { _listening = YES; }

- (void)stopObserving { _listening = NO; }

+ (void)emitEventWithKey:(NSString *)key name:(NSString *)name payload:(NSString *)payload
{
  BloomIslandsModule *module = shared;
  if (!module || !module->_listening) return;
  [module sendEventWithName:@"BloomIslandEvent" body:@{ @"key" : key ?: @"", @"name" : name, @"payload" : payload }];
}

RCT_EXPORT_METHOD(setProps:(NSString *)key json:(NSString *)json)
{
  [BloomIslandBridge setProps:key json:json];
}

// `prepare(key, island)`: Android composes a keyed island ahead of its host (a screen about to
// be pushed), so the host draws it laid out at once (Bloom #1080). A no-op here until iOS wants
// it: the host composes when it mounts, as before.
RCT_EXPORT_METHOD(prepare:(NSString *)key island:(NSString *)island)
{
}

RCT_EXPORT_METHOD(setTheme:(NSString *)key preset:(nullable NSString *)preset scheme:(nullable NSString *)scheme)
{
  [BloomIslandBridge setTheme:key preset:preset scheme:scheme];
}

@end
