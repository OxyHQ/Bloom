#import <UIKit/UIKit.h>

#if __has_include(<React/RCTView.h>)
#import <React/RCTView.h>
#define BloomReadingBase RCTView
#else
#define BloomReadingBase UIView
#endif

@class BloomProgressiveBlur;

/// Only the scrollable reading surface goes in this host. Chrome and wallpaper are siblings.
@interface BloomReadingContent : BloomReadingBase
@property(nonatomic, copy, nullable) NSString *readingKey;
+ (void)edgeDidChange:(nonnull BloomProgressiveBlur *)edge;
+ (void)removeEdge:(nonnull BloomProgressiveBlur *)edge;
@end
#undef BloomReadingBase
