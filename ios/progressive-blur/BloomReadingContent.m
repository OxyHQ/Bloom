#import "BloomReadingContent.h"
#import "BloomProgressiveBlur.h"
#import "BloomProgressiveEdgeRamp.h"
#import <QuartzCore/QuartzCore.h>

static NSHashTable<BloomReadingContent *> *hosts;
static NSHashTable<BloomProgressiveBlur *> *edges;

@interface BloomReadingContent ()
- (void)updateMask;
@end

@implementation BloomReadingContent {
  CALayer *_readingMask;
  NSArray<NSValue *> *_topFrames;
  NSArray<NSValue *> *_bottomFrames;
  CGRect _lastBounds;
  CADisplayLink *_keyboardFrames;
  CFTimeInterval _keyboardEnd;
}

+ (void)initialize {
  if (self != BloomReadingContent.class) return;
  hosts = NSHashTable.weakObjectsHashTable;
  edges = NSHashTable.weakObjectsHashTable;
}

+ (void)edgeDidChange:(BloomProgressiveBlur *)edge {
  if (edge.window && edge.readingKey.length && edge.strength > 0) [edges addObject:edge];
  else [edges removeObject:edge];
  for (BloomReadingContent *host in hosts) [host updateMask];
}

+ (void)removeEdge:(BloomProgressiveBlur *)edge {
  [edges removeObject:edge];
  for (BloomReadingContent *host in hosts) [host updateMask];
}

- (void)setReadingKey:(NSString *)readingKey {
  if ([_readingKey isEqualToString:readingKey]) return;
  _readingKey = [readingKey copy];
  [self updateMask];
}

- (void)didMoveToWindow {
  [super didMoveToWindow];
  [NSNotificationCenter.defaultCenter removeObserver:self name:UIKeyboardWillChangeFrameNotification object:nil];
  [_keyboardFrames invalidate];
  _keyboardFrames = nil;
  if (self.window) {
    [hosts addObject:self];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(keyboardWillMove:)
                                              name:UIKeyboardWillChangeFrameNotification object:nil];
  } else {
    [hosts removeObject:self];
  }
  for (BloomReadingContent *host in hosts) [host updateMask];
  [self updateMask];
}

- (void)layoutSubviews {
  [super layoutSubviews];
  [self updateMask];
}

// UIKit moves the composer's ancestor without laying out the edge on each keyboard frame.
- (void)keyboardWillMove:(NSNotification *)note {
  if (!_readingMask || !self.window) return;
  NSTimeInterval duration = [note.userInfo[UIKeyboardAnimationDurationUserInfoKey] doubleValue];
  if (duration <= 0) { [self setNeedsLayout]; return; }
  _keyboardEnd = CACurrentMediaTime() + duration;
  if (_keyboardFrames) return;
  _keyboardFrames = [CADisplayLink displayLinkWithTarget:self selector:@selector(followKeyboard:)];
  [_keyboardFrames addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
}

- (void)followKeyboard:(CADisplayLink *)clock {
  if (clock.timestamp >= _keyboardEnd || !self.window) {
    [_keyboardFrames invalidate];
    _keyboardFrames = nil;
  }
  [self updateMask];
}

// The ramp reveals just the reading content, so an underlying photo or flat theme is untouched.
static CALayer *EdgeMask(CGRect bounds, CGRect edge, BOOL bottom) {
  CAShapeLayer *mask = [CAShapeLayer layer];
  mask.frame = (CGRect){CGPointZero,bounds.size};
  UIBezierPath *visible = [UIBezierPath bezierPathWithRect:mask.bounds];
  [visible appendPath:[UIBezierPath bezierPathWithRect:edge]];
  mask.fillRule = kCAFillRuleEvenOdd;
  mask.path = visible.CGPath;
  CGFloat length = MIN(BloomProgressiveEdgeLength, edge.size.height);
  CAGradientLayer *ramp = [CAGradientLayer layer];
  ramp.frame = CGRectMake(CGRectGetMinX(edge), bottom ? CGRectGetMinY(edge) : CGRectGetMaxY(edge)-length,
                          CGRectGetWidth(edge), length);
  NSMutableArray *locations = [NSMutableArray array];
  NSMutableArray *colors = [NSMutableArray array];
  for (NSUInteger i=0;i<sizeof(BloomMaskStops)/sizeof(BloomMaskStops[0]);i++) {
    [locations addObject:@(BloomMaskStops[i])];
    [colors addObject:(id)[UIColor colorWithWhite:0 alpha:1-BloomMaskGrayAlpha[2*i+1]].CGColor];
  }
  ramp.locations = locations;
  ramp.colors = colors;
  ramp.startPoint = CGPointMake(.5, bottom ? 1 : 0);
  ramp.endPoint = CGPointMake(.5, bottom ? 0 : 1);
  [mask addSublayer:ramp];
  return mask;
}

- (void)updateMask {
  NSMutableArray *tops = [NSMutableArray array];
  NSMutableArray *bottoms = [NSMutableArray array];
  if (self.window && self.readingKey.length && !CGRectIsEmpty(self.bounds)) {
    for (BloomProgressiveBlur *edge in edges) {
      if (edge.window != self.window || ![edge.readingKey isEqualToString:self.readingKey]) continue;
      CALayer *destination = self.layer.presentationLayer;
      CALayer *source = edge.layer.presentationLayer;
      CGRect frame = _keyboardFrames && source && destination
        ? [destination convertRect:source.bounds fromLayer:source]
        : [self convertRect:edge.bounds fromView:edge];
      if (CGRectIsEmpty(CGRectIntersection(self.bounds,frame))) continue;
      frame = CGRectOffset(frame,-self.bounds.origin.x,-self.bounds.origin.y);
      [(edge.fromBottom ? bottoms : tops) addObject:[NSValue valueWithCGRect:frame]];
    }
  }
  if (CGRectEqualToRect(_lastBounds,self.bounds) && [_topFrames isEqualToArray:tops] && [_bottomFrames isEqualToArray:bottoms]) return;
  _lastBounds = self.bounds;
  _topFrames = [tops copy];
  _bottomFrames = [bottoms copy];
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  CALayer *outer = nil;
  for (NSArray *frames in @[tops,bottoms]) {
    for (NSValue *value in frames) {
      CALayer *next = EdgeMask(self.bounds,value.CGRectValue,frames == bottoms);
      next.mask = outer;
      outer = next;
    }
  }
  if (outer || self.layer.mask == _readingMask) self.layer.mask = outer;
  _readingMask = outer;
  [CATransaction commit];
}
@end
