require 'json'

package = JSON.parse(File.read(File.join(__dir__, '../../package.json')))
Pod::Spec.new do |spec|
  spec.name = 'BloomGlassMotion'
  spec.version = package['version']
  spec.summary = 'Bloom matched surface presentation for UIKit.'
  spec.license = package['license']
  spec.author = 'Oxy'
  spec.homepage = 'https://bloom.oxy.so'
  spec.source = { :git => 'https://github.com/OxyHQ/Bloom.git' }
  spec.platform = :ios, '16.4'
  spec.dependency 'ExpoModulesCore'
  spec.static_framework = true
  spec.source_files = '*.swift'
  spec.swift_version = '5.9'
end
