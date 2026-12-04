#import <ImageIO/ImageIO.h>
#import <UIKit/UIKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import "BloomKeyboardImageReceiver.h"

static void Check(BOOL condition, NSString *name) {
  fprintf(stderr, "%s %s\n", condition ? "PASS" : "FAIL", name.UTF8String);
  if (!condition) exit(1);
}

static BOOL WaitUntil(BOOL (^done)(void)) {
  NSDate *end = [NSDate dateWithTimeIntervalSinceNow:4];
  while (!done() && end.timeIntervalSinceNow > 0) {
    [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.01]];
  }
  return done();
}

static NSItemProvider *Provider(NSURL *file, UTType *type) {
  NSItemProvider *item = [NSItemProvider new];
  item.suggestedName = file.lastPathComponent;
  [item registerFileRepresentationForTypeIdentifier:type.identifier fileOptions:0
    visibility:NSItemProviderRepresentationVisibilityOwnProcess
    loadHandler:^NSProgress *(void (^done)(NSURL *, BOOL, NSError *)) {
      done(file, NO, nil);
      return nil;
    }];
  return item;
}

static NSData *MakeImage(UTType *type, NSArray<UIColor *> *colors) {
  NSMutableData *data = [NSMutableData data];
  CGImageDestinationRef destination = CGImageDestinationCreateWithData(
      (__bridge CFMutableDataRef)data, (__bridge CFStringRef)type.identifier, colors.count, NULL);
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(4, 4)];
  for (UIColor *color in colors) {
    UIImage *frame = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
      [color setFill]; [context fillRect:CGRectMake(0, 0, 4, 4)];
    }];
    CGImageDestinationAddImage(destination, frame.CGImage, NULL);
  }
  Check(CGImageDestinationFinalize(destination), [@"generated test media " stringByAppendingString:type.identifier]);
  CFRelease(destination);
  return data;
}

@interface InputProbe : UIResponder<UIApplicationDelegate, UIWindowSceneDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation InputProbe
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  UIViewController *screen = [UIViewController new];
  self.window.rootViewController = screen;
  [self.window makeKeyAndVisible];
  UITextView *field = [[UITextView alloc] initWithFrame:CGRectMake(0, 0, 200, 60)];
  [screen.view addSubview:field];
  [field becomeFirstResponder];
  field.text = @"Keep 🙂 draft";
  field.selectedRange = NSMakeRange(5, 2);
  NSArray *originalTypes = field.pasteConfiguration.acceptableTypeIdentifiers;
  __block NSMutableArray *received = [NSMutableArray new];
  __block NSMutableArray *refused = [NSMutableArray new];
  BloomKeyboardImageReceiver *receiver = [BloomKeyboardImageReceiver bindToEditor:screen.view
    receive:^(NSDictionary *image) { [received addObject:image]; }
    reject:^(NSString *reason) { [refused addObject:reason]; }];
  Check(receiver != nil, @"opted into images on the existing editor");

  NSData *bytes = MakeImage(UTTypeGIF, @[UIColor.redColor, UIColor.blueColor]);
  NSURL *file = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:@"fixture.gif"]];
  [bytes writeToURL:file atomically:YES];
  [field pasteItemProviders:@[Provider(file, UTTypeGIF)]];
  Check(WaitUntil(^BOOL { return received.count > 0; }), @"public UIKit paste delivered the selected image");
  NSDictionary *image = received.firstObject;
  NSURL *cached = [NSURL URLWithString:image[@"uri"]];
  Check([bytes isEqual:[NSData dataWithContentsOfURL:cached]], @"the original two-frame GIF remains byte-identical");
  Check([image[@"mimeType"] isEqual:@"image/gif"] && [image[@"name"] isEqual:@"fixture.gif"], @"retained actual type and name");
  Check([field.text isEqual:@"Keep 🙂 draft"] && NSEqualRanges(field.selectedRange, NSMakeRange(5, 2)),
        @"the drafted text and selected emoji are intact");
  Check(field.isFirstResponder, @"the original editor kept focus");

  NSItemProvider *emoji = [[NSItemProvider alloc] initWithObject:@"🚀"];
  [emoji registerFileRepresentationForTypeIdentifier:UTTypeGIF.identifier fileOptions:0
    visibility:NSItemProviderRepresentationVisibilityOwnProcess
    loadHandler:^NSProgress *(void (^done)(NSURL *, BOOL, NSError *)) { done(file, NO, nil); return nil; }];
  [field pasteItemProviders:@[emoji]];
  Check(WaitUntil(^BOOL { return [field.text isEqual:@"Keep 🚀 draft"]; }), @"Unicode uses the standard selected text range");
  Check(received.count == 1 && refused.count == 0, @"typing did not attach another image");

  NSData *heic = MakeImage(UTTypeHEIC, @[UIColor.greenColor]);
  [heic writeToURL:file atomically:YES];
  [field pasteItemProviders:@[Provider(file, UTTypeHEIC)]];
  Check(WaitUntil(^BOOL { return received.count == 2; }), @"an image supplied as HEIC is accepted");
  NSDictionary *converted = received.lastObject;
  NSURL *png = [NSURL URLWithString:converted[@"uri"]];
  CGImageSourceRef decoded = CGImageSourceCreateWithURL((__bridge CFURLRef)png, NULL);
  Check([converted[@"mimeType"] isEqual:@"image/png"] && decoded && CGImageSourceGetCount(decoded) == 1 &&
        CFEqual(CGImageSourceGetType(decoded), (__bridge CFStringRef)UTTypePNG.identifier), @"HEIC produced a readable single PNG");
  if (decoded) CFRelease(decoded);
  [NSFileManager.defaultManager removeItemAtURL:png error:nil];
  [@"not an image" writeToURL:file atomically:YES encoding:NSUTF8StringEncoding error:nil];
  [field pasteItemProviders:@[Provider(file, UTTypePNG)]];
  Check(WaitUntil(^BOOL { return refused.count == 1; }) && [refused.lastObject isEqual:@"unreadable"],
        @"invalid media is declined");
  [[NSMutableData dataWithLength:20 * 1024 * 1024 + 1] writeToURL:file atomically:YES];
  [field pasteItemProviders:@[Provider(file, UTTypePNG)]];
  Check(WaitUntil(^BOOL { return refused.count == 2; }) && [refused.lastObject isEqual:@"too-large"],
        @"oversized media is rejected before decoding");
  [bytes writeToURL:file atomically:YES];
  NSItemProvider *delayed = [NSItemProvider new];
  __block void (^finish)(NSURL *, BOOL, NSError *);
  [delayed registerFileRepresentationForTypeIdentifier:UTTypeGIF.identifier fileOptions:0
    visibility:NSItemProviderRepresentationVisibilityOwnProcess
    loadHandler:^NSProgress *(void (^done)(NSURL *, BOOL, NSError *)) {
      dispatch_async(dispatch_get_main_queue(), ^{ finish = [done copy]; });
      return nil;
    }];
  [field pasteItemProviders:@[delayed]];
  Check(WaitUntil(^BOOL { return finish != nil; }), @"pending selection reached its own binding");
  [receiver unbind];
  finish(file, NO, nil);
  BloomKeyboardImageReceiver *next = [BloomKeyboardImageReceiver bindToEditor:field
    receive:^(NSDictionary *image) { [received addObject:image]; }
    reject:^(NSString *reason) { [refused addObject:reason]; }];
  [field pasteItemProviders:@[Provider(file, UTTypeGIF)]];
  Check(WaitUntil(^BOOL { return received.count > 2; }), @"the newly bound draft can receive another image");
  [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.10]];
  Check(received.count == 3 && refused.count == 2, @"a late selection never entered the next draft");
  [NSFileManager.defaultManager removeItemAtURL:[NSURL URLWithString:received.lastObject[@"uri"]] error:nil];
  [next unbind];
  Check(field.pasteDelegate == nil && (field.pasteConfiguration.acceptableTypeIdentifiers == originalTypes ||
        [field.pasteConfiguration.acceptableTypeIdentifiers isEqual:originalTypes]), @"original editor configuration restored");
  [NSFileManager.defaultManager removeItemAtURL:cached error:nil];
  [NSFileManager.defaultManager removeItemAtURL:file error:nil];
  exit(0);
}
@end

int main(int argc, char **argv) {
  @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(InputProbe.class)); }
}
