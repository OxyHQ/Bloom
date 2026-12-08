// The Fabric component that hosts a SwiftUI island in the React Native app (ADR 0003,
// "Interop during a migration"; docs/native-runtime-api.mdx, "Islands"): `BloomIsland`, with
// JSON props and theme values come from this instance. Direct events go to its Fabric
// event emitter. Hosts using islandKey also receive the keyed BloomIslandsModule event. Its spec is
// BloomIslandViewNativeComponent.ts, beside it; React Native's codegen writes the C++ props and
// the descriptor it uses.
//
#import <React/RCTViewComponentView.h>
#import <React/UIView+React.h>
#import <react/renderer/components/BloomIslandSpec/ComponentDescriptors.h>
#import <react/renderer/components/BloomIslandSpec/Props.h>
#import <react/renderer/components/BloomIslandSpec/RCTComponentViewHelpers.h>
#import "BloomIsland-Swift.h"
#import <react/renderer/components/BloomIslandSpec/EventEmitters.h>
#import "BloomIslandsModule.h"

using namespace facebook::react;

// SwiftUI exports controls through UIAccessibilityContainer; UIKit children can be real views.
static id firstReadableControl(id element, NSHashTable *seen, CGRect viewport)
{
  if (!element || [seen containsObject:element] || [element accessibilityElementsHidden]) return nil;
  [seen addObject:element];
  if ([element isKindOfClass:UIView.class] && ([(UIView *)element isHidden] || [(UIView *)element alpha] <= 0)) return nil;
  UIAccessibilityTraits traits = [element accessibilityTraits];
  if ([element isAccessibilityElement] && (traits & (UIAccessibilityTraitHeader | UIAccessibilityTraitButton)) &&
      !(traits & UIAccessibilityTraitNotEnabled) && CGRectIntersectsRect(viewport, [element accessibilityFrame]))
    return element;
  NSInteger count = [element accessibilityElementCount];
  if (count != NSNotFound) {
    for (NSInteger i = 0; i < count; ++i) {
      id match = firstReadableControl([element accessibilityElementAtIndex:i], seen, viewport);
      if (match) return match;
    }
  }
  if ([element isKindOfClass:UIView.class]) {
    for (UIView *child in [(UIView *)element subviews]) {
      id match = firstReadableControl(child, seen, viewport);
      if (match) return match;
    }
  }
  return nil;
}

@interface BloomIslandComponentView : RCTViewComponentView <RCTBloomIslandViewProtocol>
@end

@implementation BloomIslandComponentView {
  BloomIslandBridge *_island;
  UIViewController *_controller;
  NSString *_key;
  NSMutableArray<UIView<RCTComponentViewProtocol> *> *_children;
  BOOL _usesSlots;
  BOOL _focusOnReveal;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<BloomIslandComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps = std::make_shared<const BloomIslandProps>();
    _props = defaultProps;
    _key = @"";
    _children = [NSMutableArray new];
    _island = [BloomIslandBridge new];
    _controller = _island.viewController;
    __weak BloomIslandComponentView *weakSelf = self;
    _island.onContentSizeChange = ^(CGSize size) {
      BloomIslandComponentView *view = weakSelf;
      if (!view || !view->_eventEmitter || !view->_island.measureContent) return;
      const auto emitter = std::static_pointer_cast<const BloomIslandEventEmitter>(view->_eventEmitter);
      emitter->onIslandContentSizeChange({.width = (float)size.width, .height = (float)size.height});
    };
    _island.onEvent = ^(NSString *name, NSString *payload) {
      BloomIslandComponentView *strongSelf = weakSelf;
      if (!strongSelf) return;
      if (strongSelf->_eventEmitter) {
        const auto emitter = std::static_pointer_cast<const BloomIslandEventEmitter>(strongSelf->_eventEmitter);
        emitter->onIslandEvent({.name = name.UTF8String, .payload = payload.UTF8String});
      }
      if (strongSelf->_key.length) {
        [BloomIslandsModule emitEventWithKey:strongSelf->_key name:name payload:payload];
      }
    };
    _controller.view.frame = self.bounds;
    _controller.view.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.contentView = _controller.view;
  }
  return self;
}

- (void)didMoveToWindow
{
  [super didMoveToWindow];
  // The hosting controller joins the nearest containing view controller, so SwiftUI's environment
  // (trait collection, safe area, presentation) is the app's.
  UIViewController *parent = self.reactViewController;
  if (self.window && parent && _controller.parentViewController == nil) {
    [parent addChildViewController:_controller];
    [_controller didMoveToParentViewController:parent];
  } else if (!self.window && _controller.parentViewController) {
    [_controller willMoveToParentViewController:nil];
    [_controller removeFromParentViewController];
  }
}

- (void)mountChildComponentView:(UIView<RCTComponentViewProtocol> *)child index:(NSInteger)index
{
  [_children insertObject:child atIndex:index];
  if (_usesSlots) [_island mountSlot:child atIndex:index];
  else [super mountChildComponentView:child index:index];
}

- (void)unmountChildComponentView:(UIView<RCTComponentViewProtocol> *)child index:(NSInteger)index
{
  if (_usesSlots) [_island unmountSlot:child];
  else [super unmountChildComponentView:child index:index];
  [_children removeObjectAtIndex:index];
}

- (void)setUsesSlots:(BOOL)useSlots
{
  if (_usesSlots == useSlots) return;
  if (useSlots) {
    for (NSInteger i = (NSInteger)_children.count - 1; i >= 0; --i)
      [super unmountChildComponentView:_children[i] index:i];
    for (NSUInteger i = 0; i < _children.count; ++i) [_island mountSlot:_children[i] atIndex:i];
  } else {
    [_island clearSlots];
    for (NSUInteger i = 0; i < _children.count; ++i) [super mountChildComponentView:_children[i] index:i];
  }
  _usesSlots = useSlots;
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  _key = @"";
  [_island clearSlots];
  [_children removeAllObjects];
  _usesSlots = NO;
  _focusOnReveal = NO;
  _island.measureContent = NO;
  [_island updateWithName:@"" key:@"" props:@"{}" preset:@"" scheme:@"" colors:@""];
}

static NSString *str(const std::string &s) { return [NSString stringWithUTF8String:s.c_str()]; }

- (void)updateProps:(Props::Shared const &)props oldProps:(Props::Shared const &)oldProps
{
  const auto &next = *std::static_pointer_cast<const BloomIslandProps>(props);
  _key = str(next.islandKey);
  [self setUsesSlots:next.hostContentSlots];
  _island.measureContent = next.measureContent;
  [_island updateWithName:str(next.island)
                          key:_key
                        props:str(next.props)
                       preset:str(next.themePreset)
                       scheme:str(next.themeScheme)
                       colors:str(next.themeColors)];
  [super updateProps:props oldProps:oldProps];
  if (_focusOnReveal != next.focusFirstAccessibleChild) {
    _focusOnReveal = next.focusFirstAccessibleChild;
    if (_focusOnReveal && UIAccessibilityIsVoiceOverRunning()) {
      __weak BloomIslandComponentView *weakSelf = self;
      dispatch_async(dispatch_get_main_queue(), ^{
        BloomIslandComponentView *view = weakSelf;
        if (!view || !view.window || !view->_focusOnReveal) return;
        [view layoutIfNeeded];
        CGRect viewport = UIAccessibilityConvertFrameToScreenCoordinates(view.bounds, view);
        id target = firstReadableControl(view->_controller.view, [NSHashTable hashTableWithOptions:NSPointerFunctionsObjectPointerPersonality], viewport);
        if (target) UIAccessibilityPostNotification(UIAccessibilityLayoutChangedNotification, target);
      });
    }
  }
}

@end

Class<RCTComponentViewProtocol> BloomIslandCls(void)
{
  return BloomIslandComponentView.class;
}
