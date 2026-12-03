require 'json'
require 'pathname'

# The app can place a small podspec in a stable local RN package and generate under its build directory.
def bloom_island_podspec(host, pod_root = host, supporting_products: [])
  host = Pathname.new(File.expand_path(host))
  sources = (host + 'ios').relative_path_from(Pathname.new(File.expand_path(pod_root)))
  products = (JSON.parse((host + 'islands.json').read) + supporting_products).uniq
  Pod::Spec.new do |s|
    s.name = 'BloomIsland'
    s.version = '1.0.0'
    s.summary = 'Hosts compiled Bloom SwiftUI views in React Native Fabric'
    s.homepage = 'https://github.com/OxyHQ/Bloom'
    s.author = 'Oxy'
    s.license = 'SEE LICENSE IN LICENSE'
    s.source = { :git => 'https://github.com/OxyHQ/Bloom.git' }
    s.ios.deployment_target = '16.4'
    s.swift_version = '6.0'
    s.static_framework = true
    s.source_files = "#{sources}/*.{h,mm,swift}"
    s.private_header_files = "#{sources}/BloomIntrinsicShadowNode.h"
    install_modules_dependencies(s)
    spm_dependency(s, url: (host.parent + 'BloomRuntime').to_s, requirement: {}, products: ['BloomUI'])
    spm_dependency(s, url: host.parent.to_s, requirement: {}, products: products)
  end
end
