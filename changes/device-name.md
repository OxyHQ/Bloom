---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Device.current.name`'
---

- `Device.current.name`: the name the person gave the device ("Nate's Pixel"), what a paired phone is listed under. On Android it is
  the system's device name (`Settings.Global.DEVICE_NAME`), else its Bluetooth name, else the model, with no permission asked; on iOS
  `UIDevice.name`, which from iOS 16 says the model ("iPhone") unless the app holds Apple's user-assigned device name entitlement;
  none on the web.
