#import <UIKit/UIKit.h>
#import <React/RCTViewManager.h>

@interface BloomProgressiveBlur : UIView
@property(nonatomic) BOOL dark;
@property(nonatomic) BOOL fromBottom;
@property(nonatomic) CGFloat strength;
@end

@implementation BloomProgressiveBlur {
  UIVisualEffectView *_effect;
  UIViewPropertyAnimator *_animator;
  CGRect _maskBounds;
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
    _ramp.image = [self.class rampFromBottom:NO];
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
      NSArray *colors = @[(__bridge id)UIColor.blackColor.CGColor,
                          (__bridge id)[UIColor colorWithWhite:0 alpha:0.9].CGColor,
                          (__bridge id)[UIColor colorWithWhite:0 alpha:0.5].CGColor,
                          (__bridge id)[UIColor colorWithWhite:0 alpha:0.2].CGColor,
                          (__bridge id)UIColor.clearColor.CGColor];
      CGFloat stops[] = {0, 0.2, 0.5, 0.8, 1};
      CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
      CGGradientRef gradient = CGGradientCreateWithColors(space, (__bridge CFArrayRef)colors, stops);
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
  _ramp.image = [self.class rampFromBottom:fromBottom];
  _maskBounds = CGRectNull;
  [self setNeedsLayout];
}

- (void)layoutSubviews {
  [super layoutSubviews];
  _effect.frame = self.bounds;
  if (!CGRectEqualToRect(_maskBounds, _effect.bounds)) {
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
  if (!self.window || _strength <= 0) return;
  UIBlurEffect *blur = [UIBlurEffect effectWithStyle:_dark ? UIBlurEffectStyleDark : UIBlurEffectStyleLight];
  __weak UIVisualEffectView *target = _effect;
  _animator = [[UIViewPropertyAnimator alloc] initWithDuration:1 curve:UIViewAnimationCurveLinear animations:^{
    target.effect = blur;
  }];
  _animator.fractionComplete = MIN(1, _strength / 100);
}

- (void)didMoveToWindow { [super didMoveToWindow]; [self updateEffect]; }
- (void)setDark:(BOOL)dark {
  if (_dark == dark) return;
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

@interface BloomProgressiveBlurManager : RCTViewManager
@end

@implementation BloomProgressiveBlurManager
RCT_EXPORT_MODULE(BloomProgressiveBlurV1)
- (UIView *)view { return [[BloomProgressiveBlur alloc] initWithFrame:CGRectZero]; }
RCT_EXPORT_VIEW_PROPERTY(fromBottom, BOOL)
RCT_EXPORT_VIEW_PROPERTY(dark, BOOL)
RCT_EXPORT_VIEW_PROPERTY(strength, CGFloat)
@end
