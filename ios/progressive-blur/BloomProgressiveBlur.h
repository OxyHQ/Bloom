#import <UIKit/UIKit.h>

@interface BloomProgressiveBlur : UIView
@property(nonatomic, copy, nullable) NSString *readingKey;
@property(nonatomic) BOOL dark;
@property(nonatomic) BOOL fromBottom;
@property(nonatomic) CGFloat strength;
@end

