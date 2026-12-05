#import "BloomProgressiveEdgeRamp.h"
#import "BloomProgressiveBlur.h"
#import "BloomReadingContent.h"

@implementation BloomProgressiveBlur {
  UIVisualEffectView *_effect;
  UIViewPropertyAnimator *_animator;
  CGRect _maskBounds;
  BOOL _hasExplicitAppearance;
  UIImageView *_ramp;
}

- (instancetype)initWithFrame:(CGRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.userInteractionEnabled = NO;
    self.isAccessibilityElement = NO;
    self.accessibilityElementsHidden = YES;
    _effect = [[UIVisualEffectView alloc] initWithEffect:nil];
    [self addSubview:_effect];
    _ramp = [[UIImageView alloc] init];
    _ramp.contentMode = UIViewContentModeScaleToFill;
    _maskBounds = CGRectNull;
  }
  return self;
}

// UIKit forwards a mask on the effect itself to the backdrop. Masking its parent breaks sampling.
+ (UIImage *)rampFromBottom:(BOOL)fromBottom {
  static UIImage *images[2];
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
    format.scale = 1;
    UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(1, 101) format:format];
    images[0] = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
      CGColorSpaceRef space = CGColorSpaceCreateDeviceGray();
      CGGradientRef gradient = CGGradientCreateWithColorComponents(space, BloomMaskGrayAlpha,
        BloomMaskStops, sizeof(BloomMaskStops) / sizeof(BloomMaskStops[0]));
      CGContextDrawLinearGradient(context.CGContext, gradient, CGPointMake(0, 0.5), CGPointMake(0, 100.5), 0);
      CGGradientRelease(gradient);
      CGColorSpaceRelease(space);
    }];
    images[1] = [UIImage imageWithCGImage:images[0].CGImage scale:1 orientation:UIImageOrientationDown];
  });
  return images[fromBottom ? 1 : 0];
}

- (void)setFromBottom:(BOOL)fromBottom {
  if (_fromBottom == fromBottom) return;
  _fromBottom = fromBottom;
  _maskBounds = CGRectNull;
  [self setNeedsLayout];
}

+ (UIImage *)maskForHeight:(CGFloat)height fromBottom:(BOOL)fromBottom {
  UIImage *ramp = [self rampFromBottom:fromBottom];
  if (height <= BloomProgressiveEdgeLength) return ramp;
  // UIKit samples only alpha here. One pixel per point along the edge is sufficient.
  CGFloat rasterHeight = ceil(height);
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = 1;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc]
    initWithSize:CGSizeMake(1, rasterHeight) format:format];
  return [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
    CGFloat solidHeight = rasterHeight - BloomProgressiveEdgeLength;
    [UIColor.blackColor setFill];
    UIRectFill(CGRectMake(0, fromBottom ? BloomProgressiveEdgeLength : 0, 1, solidHeight));
    [ramp drawInRect:CGRectMake(0, fromBottom ? 0 : solidHeight, 1, BloomProgressiveEdgeLength)];
  }];
}

- (void)layoutSubviews {
  [super layoutSubviews];
  if (self.readingKey.length) {
    [BloomReadingContent edgeDidChange:self];
    return;
  }
  _effect.frame = self.bounds;
  if (!CGRectEqualToRect(_maskBounds, _effect.bounds) && !CGRectIsEmpty(_effect.bounds)) {
    if (CGRectIsNull(_maskBounds) || _maskBounds.size.height != _effect.bounds.size.height) {
      _ramp.image = [self.class maskForHeight:_effect.bounds.size.height fromBottom:_fromBottom];
    }
    _maskBounds = _effect.bounds;
    _ramp.frame = _maskBounds;
    // UIKit copies the mask; reassign it after changing its image or frame.
    _effect.maskView = _ramp;
  }
}

- (void)updateEffect {
  [_animator stopAnimation:YES];
  _animator = nil;
  _effect.effect = nil;
  _effect.hidden = self.readingKey.length > 0;
  [BloomReadingContent edgeDidChange:self];
  if (!self.window || _strength <= 0 || _effect.hidden) return;
  UIBlurEffectStyle style = UIBlurEffectStyleRegular;
  if (_hasExplicitAppearance) style = _dark ? UIBlurEffectStyleDark : UIBlurEffectStyleLight;
  UIBlurEffect *blur = [UIBlurEffect effectWithStyle:style];
  __weak UIVisualEffectView *target = _effect;
  _animator = [[UIViewPropertyAnimator alloc] initWithDuration:1 curve:UIViewAnimationCurveLinear animations:^{
    target.effect = blur;
  }];
  _animator.fractionComplete = MIN(1, _strength / 100);
}

- (void)setReadingKey:(NSString *)readingKey {
  if ([_readingKey isEqualToString:readingKey]) return;
  _readingKey = [readingKey copy];
  [self updateEffect];
  [self setNeedsLayout];
}
- (void)didMoveToWindow { [super didMoveToWindow]; [self updateEffect]; }
- (void)setDark:(BOOL)dark {
  if (_hasExplicitAppearance && _dark == dark) return;
  _hasExplicitAppearance = YES;
  _dark = dark;
  [self updateEffect];
}
- (void)setStrength:(CGFloat)strength {
  if (_strength == strength) return;
  _strength = strength;
  [self updateEffect];
}
- (void)dealloc { [_animator stopAnimation:YES]; }
@end
