#import <React/RCTViewManager.h>
#import "BloomProgressiveBlur.h"

@interface BloomProgressiveBlurManager : RCTViewManager
@end

@implementation BloomProgressiveBlurManager
RCT_EXPORT_MODULE(BloomProgressiveBlurV1)
- (UIView *)view { return [[BloomProgressiveBlur alloc] initWithFrame:CGRectZero]; }
RCT_EXPORT_VIEW_PROPERTY(fromBottom, BOOL)
RCT_EXPORT_VIEW_PROPERTY(dark, BOOL)
RCT_EXPORT_VIEW_PROPERTY(strength, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(readingKey, NSString)
@end

#import "BloomReadingContent.h"
@interface BloomReadingContentManager : RCTViewManager
@end
@implementation BloomReadingContentManager
RCT_EXPORT_MODULE(BloomReadingContentV1)
- (UIView *)view { return [[BloomReadingContent alloc] initWithFrame:CGRectZero]; }
RCT_EXPORT_VIEW_PROPERTY(readingKey, NSString)
@end
