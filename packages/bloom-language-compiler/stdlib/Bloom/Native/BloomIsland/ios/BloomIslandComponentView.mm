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
#import "BloomIntrinsicShadowNode.h"
#import "BloomIslandsModule.h"

using namespace facebook::react;

@interface BloomIslandComponentView : RCTViewComponentView <RCTBloomIslandViewProtocol>
@end

@implementation BloomIslandComponentView {
  BloomIslandBridge *_island;
  UIViewController *_controller;
  NSString *_key;
  NSMutableArray<UIView<RCTComponentViewProtocol> *> *_children;
  BOOL _usesSlots;
  BOOL _sizesToContent;
  BOOL _reportsContentSize;
  BOOL _committedHeightThisTurn;
  NSUInteger _generation;
  CGSize _observedSize;
  CGFloat _submittedHeight;
  bloom::IslandNode::ConcreteState::Shared _heightState;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<bloom::IslandDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps = std::make_shared<const BloomIslandProps>();
    _props = defaultProps;
    _key = @"";
    _submittedHeight = -1;
    _children = [NSMutableArray new];
    _island = [BloomIslandBridge new];
    _controller = _island.viewController;
    __weak BloomIslandComponentView *weakSelf = self;
    _island.onContentSizeChange = ^(CGSize size) {
      BloomIslandComponentView *view = weakSelf;
      if (!view || !view->_island.measureContent) return;
      view->_observedSize = size;
      [view submitObservedSize:EventQueue::UpdateMode::unstable_Immediate];
      if (view->_reportsContentSize && view->_eventEmitter) {
        const auto emitter = std::static_pointer_cast<const BloomIslandEventEmitter>(view->_eventEmitter);
        emitter->onIslandContentSizeChange({.width = (float)size.width, .height = (float)size.height});
      }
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

// SwiftUI measures its visible tree. Submit the size directly to Fabric without waiting for
// a JS event and render. A second change in the same turn is coalesced: feedback between a
// parent and child must never synchronously relayout the tree without a bound.
- (void)submitObservedSize:(EventQueue::UpdateMode)mode
{
  if (!_sizesToContent || !_heightState || _committedHeightThisTurn || _observedSize.width <= 0) return;
  const CGFloat pixel = 1 / MAX(self.traitCollection.displayScale, 1);
  if (std::abs(_observedSize.width - self.bounds.size.width) > pixel / 2) return;
  const float height = (float)_observedSize.height;
  if (!std::isfinite(height) || height < 0 || _submittedHeight == height) return;
  _submittedHeight = height;
  if (mode == EventQueue::UpdateMode::unstable_Immediate) {
    _committedHeightThisTurn = YES;
    const NSUInteger generation = _generation;
    __weak BloomIslandComponentView *weakSelf = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      BloomIslandComponentView *view = weakSelf;
      if (!view || view->_generation != generation) return;
      view->_committedHeightThisTurn = NO;
      [view submitObservedSize:EventQueue::UpdateMode::Asynchronous];
    });
  }
  _heightState->updateState([height](const bloom::IntrinsicHeight &previous)
      -> std::shared_ptr<const bloom::IntrinsicHeight> {
    if (previous.height == height) return nullptr;
    return std::make_shared<const bloom::IntrinsicHeight>(bloom::IntrinsicHeight{height});
  }, mode);
}

- (void)layoutSubviews
{
  [super layoutSubviews];
  [self submitObservedSize:EventQueue::UpdateMode::unstable_Immediate];
}

- (void)updateState:(State::Shared const &)state oldState:(State::Shared const &)oldState
{
  [super updateState:state oldState:oldState];
  _heightState = std::static_pointer_cast<const bloom::IslandNode::ConcreteState>(state);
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
  _sizesToContent = NO;
  _reportsContentSize = NO;
  _committedHeightThisTurn = NO;
  _observedSize = CGSizeZero;
  _submittedHeight = -1;
  _heightState.reset();
  _generation++;
  _island.measureContent = NO;
  [_island updateWithName:@"" key:@"" props:@"{}" preset:@"" scheme:@"" colors:@""];
}

static NSString *str(const std::string &s) { return [NSString stringWithUTF8String:s.c_str()]; }

- (void)updateProps:(Props::Shared const &)props oldProps:(Props::Shared const &)oldProps
{
  const auto &next = *std::static_pointer_cast<const BloomIslandProps>(props);
  _key = str(next.islandKey);
  [self setUsesSlots:next.hostContentSlots];
  _reportsContentSize = next.measureContent;
  if (!_sizesToContent && next.sizeToContent) _submittedHeight = -1;
  _sizesToContent = next.sizeToContent;
  _island.measureContent = _reportsContentSize || _sizesToContent;
  [_island updateWithName:str(next.island)
                          key:_key
                        props:str(next.props)
                       preset:str(next.themePreset)
                       scheme:str(next.themeScheme)
                       colors:str(next.themeColors)];
  [super updateProps:props oldProps:oldProps];
}

@end

Class<RCTComponentViewProtocol> BloomIslandCls(void)
{
  return BloomIslandComponentView.class;
}
