Pod::Spec.new do |s|
  s.name           = 'AppfaTrueDepth'
  s.version        = '0.1.0'
  s.summary        = 'On-device iOS ARKit TrueDepth 3D face mesh & rear LiDAR depth bridge for Appfa'
  s.description    = 'Captures normalized 3D facial mesh anchors via ARFaceTrackingConfiguration and rear LiDAR depth stats via ARWorldTrackingConfiguration.'
  s.author         = 'Appfa'
  s.homepage       = 'https://github.com/appfa'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ARKit', 'AVFoundation'
  s.source_files   = '**/*.swift'
end
