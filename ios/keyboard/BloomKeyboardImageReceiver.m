#import "BloomKeyboardImageReceiver.h"

#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static const NSUInteger MaxImageBytes = 20 * 1024 * 1024;

static UITextView *FindTextView(UIView *root) {
  if ([root isKindOfClass:UITextView.class]) return (UITextView *)root;
  for (UIView *child in root.subviews) {
    UITextView *field = FindTextView(child);
    if (field) return field;
  }
  return nil;
}

static NSURL *CacheDirectory(void) {
  NSFileManager *files = NSFileManager.defaultManager;
  NSURL *root = [files URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *cache = [root URLByAppendingPathComponent:@"BloomKeyboardImages" isDirectory:YES];
  if (![files createDirectoryAtURL:cache withIntermediateDirectories:YES attributes:nil error:nil]) return nil;
  // Files stay readable while the draft waits to send. Run this sweep once per process,
  // on the item provider's worker queue, only if someone actually selects an image.
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    for (NSURL *entry in [files contentsOfDirectoryAtURL:cache includingPropertiesForKeys:@[NSURLContentModificationDateKey] options:0 error:nil]) {
      NSDate *modified = nil;
      [entry getResourceValue:&modified forKey:NSURLContentModificationDateKey error:nil];
      if (modified && modified.timeIntervalSinceNow < -7 * 86400) [files removeItemAtURL:entry error:nil];
    }
  });
  return cache;
}

API_AVAILABLE(ios(14.0), macCatalyst(14.0))
static NSDictionary *ReadImage(NSURL *source, NSString *providedName, NSString **reason) {
  *reason = @"unreadable";
  NSNumber *size = nil;
  NSNumber *regular = nil;
  [source getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
  [source getResourceValue:&regular forKey:NSURLIsRegularFileKey error:nil];
  if (size.unsignedLongLongValue > MaxImageBytes) { *reason = @"too-large"; return nil; }
  if (!regular.boolValue || size.unsignedLongLongValue == 0) return nil;

  CGImageSourceRef image = CGImageSourceCreateWithURL((__bridge CFURLRef)source, NULL);
  if (!image) return nil;
  NSString *identifier = (__bridge NSString *)CGImageSourceGetType(image);
  UTType *type = identifier ? [UTType typeWithIdentifier:identifier] : nil;
  // Preserve the original payload of compressed and animated images.
  BOOL original = type && [@[UTTypePNG, UTTypeJPEG, UTTypeGIF, UTTypeWebP] containsObject:type];
  BOOL needsConversion = [type conformsToType:UTTypeHEIF] || [type conformsToType:UTTypeHEIC];
  NSURL *cache = (original || needsConversion) ? CacheDirectory() : nil;
  UTType *outputType = original ? type : UTTypePNG;
  NSURL *out = [cache URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:outputType.preferredFilenameExtension]];
  BOOL copied = NO;
  if (out && original && CGImageSourceGetCount(image) > 0) {
    copied = [NSFileManager.defaultManager copyItemAtURL:source toURL:out error:nil];
  } else if (out && needsConversion) {
    // HEIC representations of stickers become bounded transparent PNGs supported by the chat API.
    NSDictionary *options = @{(__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
      (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform:@YES,
      (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize:@2048};
    CGImageRef thumbnail = CGImageSourceCreateThumbnailAtIndex(image, 0, (__bridge CFDictionaryRef)options);
    if (thumbnail) {
      CGImageDestinationRef dest = CGImageDestinationCreateWithURL((__bridge CFURLRef)out, (__bridge CFStringRef)UTTypePNG.identifier, 1, NULL);
      if (dest) {
        CGImageDestinationAddImage(dest, thumbnail, NULL);
        copied = CGImageDestinationFinalize(dest);
        CFRelease(dest);
      }
      CGImageRelease(thumbnail);
    }
  }
  CFRelease(image);
  NSNumber *written = nil;
  [out getResourceValue:&written forKey:NSURLFileSizeKey error:nil];
  if (!copied || written.unsignedLongLongValue == 0 || written.unsignedLongLongValue > MaxImageBytes) {
    if (written.unsignedLongLongValue > MaxImageBytes) *reason = @"too-large";
    if (out) [NSFileManager.defaultManager removeItemAtURL:out error:nil];
    return nil;
  }
  NSString *name = providedName.lastPathComponent.stringByDeletingPathExtension;
  if (!name.length) name = @"image";
  return @{@"uri":out.absoluteString, @"size":written, @"mimeType":outputType.preferredMIMEType,
    @"name":[name stringByAppendingPathExtension:outputType.preferredFilenameExtension]};
}

@implementation BloomKeyboardImageReceiver {
  __weak UITextView *_field;
  UIPasteConfiguration *_previous;
  UIPasteConfiguration *_installed;
  void (^_receive)(NSDictionary *);
  void (^_reject)(NSString *);
  NSMutableSet<NSProgress *> *_loads;
}

+ (instancetype)bindToEditor:(UIView *)editor receive:(void (^)(NSDictionary *))receive reject:(void (^)(NSString *))reject {
  UITextView *field = FindTextView(editor);
  // Other editors may have a rich-text paste owner. Preserve it.
  if (!field || field.pasteDelegate) return nil;
  BloomKeyboardImageReceiver *receiver = [self new];
  receiver->_loads = [NSMutableSet new];
  receiver->_receive = [receive copy];
  receiver->_reject = [reject copy];
  receiver->_field = field;
  receiver->_previous = field.pasteConfiguration;
  NSArray *existing = field.pasteConfiguration.acceptableTypeIdentifiers ?: @[UTTypePlainText.identifier];
  UIPasteConfiguration *configuration = [[UIPasteConfiguration alloc] initWithAcceptableTypeIdentifiers:existing];
  [configuration addAcceptableTypeIdentifiers:@[UTTypeImage.identifier]];
  field.pasteConfiguration = configuration;
  receiver->_installed = field.pasteConfiguration;
  field.pasteDelegate = receiver;
  return receiver;
}

- (void)unbind {
  _receive = nil;
  _reject = nil;
  if (_field.pasteDelegate == self) {
    _field.pasteDelegate = nil;
    if (_field.pasteConfiguration == _installed) _field.pasteConfiguration = _previous;
  }
  for (NSProgress *load in _loads) [load cancel];
  [_loads removeAllObjects];
}

- (void)textPasteConfigurationSupporting:(id<UITextPasteConfigurationSupporting>)field
                       transformPasteItem:(id<UITextPasteItem>)item {
  NSItemProvider *provider = item.itemProvider;
  NSString *preferredIdentifier = provider.registeredTypeIdentifiers.firstObject;
  UTType *preferred = preferredIdentifier ? [UTType typeWithIdentifier:preferredIdentifier] : nil;
  // A copied link or text selection may also advertise a preview image.
  if ([preferred conformsToType:UTTypeText] || [preferred conformsToType:UTTypeURL] ||
      ![provider hasItemConformingToTypeIdentifier:UTTypeImage.identifier]) {
    [item setDefaultResult];
    return;
  }
  // Request an offered compressed representation explicitly; a generic image request may
  // transcode an animated GIF or WebP to a still image.
  NSString *imageIdentifier = UTTypeImage.identifier;
  for (NSString *identifier in provider.registeredTypeIdentifiers) {
    UTType *type = [UTType typeWithIdentifier:identifier];
    if (type && [@[UTTypeGIF, UTTypeWebP, UTTypePNG, UTTypeJPEG] containsObject:type]) {
      imageIdentifier = identifier;
      break;
    }
  }
  [item setNoResult]; // UIKit must keep the text, selection and marked IME text intact.
  __weak typeof(self) weakSelf = self;
  NSString *name = provider.suggestedName ?: @"";
  __block __weak NSProgress *pending;
  NSProgress *progress = [provider loadFileRepresentationForTypeIdentifier:imageIdentifier completionHandler:^(NSURL *url, NSError *error) {
    NSString *reason = @"unreadable";
    NSDictionary *image = url && !error ? ReadImage(url, name, &reason) : nil;
    dispatch_async(dispatch_get_main_queue(), ^{
      typeof(self) owner = weakSelf;
      if (owner && pending) [owner->_loads removeObject:pending];
      if (owner && owner->_receive) {
        if (image) owner->_receive(image);
        else owner->_reject(reason);
      } else if (image) {
        [NSFileManager.defaultManager removeItemAtURL:[NSURL URLWithString:image[@"uri"]] error:nil];
      }
    });
  }];
  pending = progress;
  if (progress) [_loads addObject:progress];
}
@end
