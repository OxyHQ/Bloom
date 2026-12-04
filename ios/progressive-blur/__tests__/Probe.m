#import <UIKit/UIKit.h>
#import "BloomReadingContent.h"
#import "BloomProgressiveBlur.h"

@interface ReadingProbe : UIResponder <UIApplicationDelegate, UIWindowSceneDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

// Return RGBA bytes for a region in window coordinates, including its composed masks.
static NSData *Pixels(UIWindow *window, CGRect frame) {
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = 1;
  UIImage *image = [[[UIGraphicsImageRenderer alloc] initWithSize:frame.size format:format]
    imageWithActions:^(UIGraphicsImageRendererContext *renderer) {
      CGContextTranslateCTM(renderer.CGContext,-frame.origin.x,-frame.origin.y);
      [window drawViewHierarchyInRect:window.bounds afterScreenUpdates:YES];
    }];
  size_t w = CGImageGetWidth(image.CGImage), h = CGImageGetHeight(image.CGImage);
  NSMutableData *bytes = [NSMutableData dataWithLength:w*h*4];
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef ctx = CGBitmapContextCreate(bytes.mutableBytes,w,h,8,w*4,space,
                                            kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big);
  CGContextDrawImage(ctx,CGRectMake(0,0,w,h),image.CGImage);
  CGContextRelease(ctx);
  CGColorSpaceRelease(space);
  return bytes;
}

static void CheckRegion(UIWindow *window, UIView *wall, BloomReadingContent *host,
                        CGRect region, BOOL expectInk) {
  CGRect frame = [wall convertRect:region toView:window];
  host.hidden = YES;
  NSData *base = Pixels(window,frame);
  host.hidden = NO;
  NSData *image = Pixels(window,frame);
  const uint8_t *a = base.bytes, *b = image.bytes;
  NSUInteger changed = 0;
  for (NSUInteger i = 0; i < base.length; i += 4) {
    if (abs(a[i]-b[i])>1 || abs(a[i+1]-b[i+1])>1 || abs(a[i+2]-b[i+2])>1) changed++;
  }
  if ((changed > 0) != expectInk) {
    NSLog(@"FAIL %@ foreground ink=%lu",NSStringFromCGRect(region),(unsigned long)changed);
    exit(1);
  }
}

static BloomProgressiveBlur *Edge(UIView *root, CGRect frame, BOOL bottom) {
  BloomProgressiveBlur *edge = [[BloomProgressiveBlur alloc] initWithFrame:frame];
  edge.readingKey = @"active";
  edge.fromBottom = bottom;
  edge.strength = 90;
  [root addSubview:edge];
  return edge;
}

@implementation ReadingProbe
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session
      options:(UISceneConnectionOptions *)options {
  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  UIViewController *controller = [UIViewController new];
  self.window.rootViewController = controller;
  [self.window makeKeyAndVisible];
  dispatch_async(dispatch_get_main_queue(), ^{
    UIView *root = controller.view;
    CGRect frame = CGRectMake(30,60,264,420);
    UIView *wall = [[UIView alloc] initWithFrame:frame];
    wall.backgroundColor = UIColor.systemIndigoColor;
    [root addSubview:wall];
    UIView *stripe = [[UIView alloc] initWithFrame:CGRectMake(85,0,85,420)];
    stripe.backgroundColor = UIColor.systemGrayColor;
    [wall addSubview:stripe];
    BloomReadingContent *host = [[BloomReadingContent alloc] initWithFrame:frame];
    host.readingKey = @"active";
    [root addSubview:host];
    UIScrollView *scroll = [[UIScrollView alloc] initWithFrame:host.bounds];
    scroll.showsVerticalScrollIndicator = NO;
    scroll.contentSize = CGSizeMake(264,1000);
    [host addSubview:scroll];
    for (NSInteger y=0;y<1000;y+=36) {
      UILabel *text = [[UILabel alloc] initWithFrame:CGRectMake(0,y,264,36)];
      text.font = [UIFont boldSystemFontOfSize:28];
      text.text = @"A readable row";
      text.textColor = UIColor.whiteColor;
      [scroll addSubview:text];
    }
    BloomProgressiveBlur *top = Edge(root,CGRectMake(30,60,264,106),NO);
    BloomProgressiveBlur *bottom = Edge(root,CGRectMake(30,365,264,115),YES);
    for (NSNumber *appearance in @[@(UIUserInterfaceStyleDark),@(UIUserInterfaceStyleLight)]) {
      self.window.overrideUserInterfaceStyle = appearance.integerValue;
      for (NSNumber *offset in @[@0,@35,@109]) {
        scroll.contentOffset = CGPointMake(0,offset.integerValue);
        [root layoutIfNeeded];
        CheckRegion(self.window,wall,host,CGRectMake(2,2,250,55),NO);
        CheckRegion(self.window,wall,host,CGRectMake(2,357,250,58),NO);
        CheckRegion(self.window,wall,host,CGRectMake(2,120,250,175),YES);
      }
    }
    [top removeFromSuperview];
    CheckRegion(self.window,wall,host,CGRectMake(2,2,250,55),YES);
    CheckRegion(self.window,wall,host,CGRectMake(2,357,250,58),NO);
    host.readingKey = @"unrelated";
    CheckRegion(self.window,wall,host,CGRectMake(2,357,250,58),YES);
    host.readingKey = @"active";
    [bottom removeFromSuperview];
    CheckRegion(self.window,wall,host,CGRectMake(2,357,250,58),YES);
    puts("PASS reading content, wallpaper, two edges, scroll, theme, isolation and detach");
    exit(0);
  });
}
@end

int main(int argc, char **argv) {
  @autoreleasepool { return UIApplicationMain(argc,argv,nil,NSStringFromClass(ReadingProbe.class)); }
}
