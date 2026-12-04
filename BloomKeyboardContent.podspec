require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |spec|
  spec.name = 'BloomKeyboardContent'
  spec.version = package['version']
  spec.summary = 'Receive keyboard images in a Bloom chat composer.'
  spec.license = package['license']
  spec.author = 'Oxy'
  spec.homepage = 'https://bloom.oxy.so'
  spec.source = { :git => 'https://github.com/OxyHQ/Bloom.git' }
  spec.platform = :ios, '13.4'
  spec.source_files = 'ios/keyboard/*.{h,m,mm}'
  spec.private_header_files = 'ios/keyboard/*.h'
  spec.frameworks = 'UIKit', 'ImageIO'
  spec.weak_frameworks = 'UniformTypeIdentifiers'
  spec.dependency 'React-Core'
end
