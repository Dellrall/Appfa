import ExpoModulesCore
import ARKit
import AVFoundation

/**
 * On-device iOS ARKit TrueDepth & Rear LiDAR bridge for Appfa.
 *
 * Important iOS privacy boundary:
 * - Raw Face ID biometric templates are locked in Apple's Secure Enclave and inaccessible.
 * - ARKit's ARFaceTrackingConfiguration DOES expose the TrueDepth camera's 1,220-vertex
 *   3D face mesh (ARFaceAnchor.geometry.vertices) on the front camera (25-60cm).
 * - On iPhone Pro / iPad Pro, ARWorldTrackingConfiguration exposes rear LiDAR sceneDepth
 *   (0.5m-5m) for distance & depth normalization alongside RGB face embeddings.
 */
public class AppfaTrueDepthModule: Module {
  private var activeSession: ARSession?
  private var captureDelegate: SingleFrameARCaptureDelegate?

  public func definition() -> ModuleDefinition {
    Name("AppfaTrueDepth")

    Function("getSensorCapabilities") { () -> [String: Any] in
      let supportsTrueDepth = ARFaceTrackingConfiguration.isSupported
      let supportsLidar = ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
      return [
        "platform": "ios",
        "supportsTrueDepth": supportsTrueDepth,
        "supportsLidar": supportsLidar,
        "trueDepthVertexCount": supportsTrueDepth ? 1220 : 0,
        "notes": supportsTrueDepth
          ? "TrueDepth 3D face mesh ready (front camera, 0.25m–0.6m)."
          : "TrueDepth unavailable on this device; RGB 128D matching remains active."
      ]
    }

    AsyncFunction("captureTrueDepthFaceMesh") { (timeoutMs: Double, promise: Promise) in
      guard ARFaceTrackingConfiguration.isSupported else {
        promise.reject(
          "ERR_TRUEDEPTH_UNSUPPORTED",
          "ARKit TrueDepth face tracking is not supported on this iOS device."
        )
        return
      }

      DispatchQueue.main.async {
        let session = ARSession()
        let delegate = SingleFrameARCaptureDelegate(
          mode: .trueDepthFace,
          timeoutSeconds: max(1.0, timeoutMs / 1000.0)
        ) { result in
          session.pause()
          self.activeSession = nil
          self.captureDelegate = nil
          switch result {
          case .success(let payload):
            promise.resolve(payload)
          case .failure(let error):
            promise.reject("ERR_TRUEDEPTH_CAPTURE", error.localizedDescription)
          }
        }

        self.activeSession = session
        self.captureDelegate = delegate
        session.delegate = delegate

        let config = ARFaceTrackingConfiguration()
        config.isLightEstimationEnabled = true
        session.run(config, options: [.resetTracking, .removeExistingAnchors])
      }
    }

    AsyncFunction("captureRearLidarDepth") { (timeoutMs: Double, promise: Promise) in
      guard ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) else {
        promise.reject(
          "ERR_LIDAR_UNSUPPORTED",
          "Rear LiDAR sceneDepth is only available on iPhone Pro / iPad Pro devices."
        )
        return
      }

      DispatchQueue.main.async {
        let session = ARSession()
        let delegate = SingleFrameARCaptureDelegate(
          mode: .rearLidarDepth,
          timeoutSeconds: max(1.0, timeoutMs / 1000.0)
        ) { result in
          session.pause()
          self.activeSession = nil
          self.captureDelegate = nil
          switch result {
          case .success(let payload):
            promise.resolve(payload)
          case .failure(let error):
            promise.reject("ERR_LIDAR_CAPTURE", error.localizedDescription)
          }
        }

        self.activeSession = session
        self.captureDelegate = delegate
        session.delegate = delegate

        let config = ARWorldTrackingConfiguration()
        config.frameSemantics.insert(.sceneDepth)
        session.run(config, options: [.resetTracking])
      }
    }
  }
}

private enum CaptureMode {
  case trueDepthFace
  case rearLidarDepth
}

private final class SingleFrameARCaptureDelegate: NSObject, ARSessionDelegate {
  private let mode: CaptureMode
  private var completion: ((Result<[String: Any], Error>) -> Void)?
  private var timeoutWorkItem: DispatchWorkItem?

  // Matches ARKIT_CANONICAL_VERTEX_INDICES in @appfa/core/src/depth3d.ts
  private let canonicalIndices: [(String, Int)] = [
    ("noseTip", 9),
    ("noseBridge", 14),
    ("browCenter", 17),
    ("upperLip", 24),
    ("chin", 1049),
    ("leftEyeInner", 1109),
    ("leftEyeOuter", 1094),
    ("rightEyeInner", 1061),
    ("rightEyeOuter", 1076),
    ("leftCheek", 874),
    ("rightCheek", 444),
    ("leftJaw", 991),
    ("rightJaw", 562),
  ]

  init(
    mode: CaptureMode,
    timeoutSeconds: Double,
    completion: @escaping (Result<[String: Any], Error>) -> Void
  ) {
    self.mode = mode
    self.completion = completion
    super.init()

    let work = DispatchWorkItem { [weak self] in
      self?.finish(.failure(NSError(
        domain: "AppfaTrueDepth",
        code: 408,
        userInfo: [NSLocalizedDescriptionKey: "Timed out waiting for ARKit depth frame."]
      )))
    }
    self.timeoutWorkItem = work
    DispatchQueue.main.asyncAfter(deadline: .now() + timeoutSeconds, execute: work)
  }

  private func finish(_ result: Result<[String: Any], Error>) {
    guard let cb = completion else { return }
    completion = nil
    timeoutWorkItem?.cancel()
    timeoutWorkItem = nil
    cb(result)
  }

  func session(_ session: ARSession, didUpdate anchors: [ARAnchor]) {
    guard mode == .trueDepthFace else { return }
    guard let faceAnchor = anchors.compactMap({ $0 as? ARFaceAnchor }).first else { return }

    let vertices = faceAnchor.geometry.vertices
    guard vertices.count >= 1200 else { return }

    var meshDict: [String: [String: Double]] = [:]
    for (key, index) in canonicalIndices where index < vertices.count {
      let v = vertices[index]
      meshDict[key] = [
        "x": Double(v.x),
        "y": Double(v.y),
        "z": Double(v.z),
      ]
    }

    let zDistanceMeters = Double(abs(faceAnchor.transform.columns.3.z))
    finish(.success([
      "sensor": "ios-truedepth-arkit",
      "vertexCount": vertices.count,
      "distanceMeters": zDistanceMeters,
      "mesh": meshDict,
    ]))
  }

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    guard mode == .rearLidarDepth else { return }
    guard let depthMap = frame.sceneDepth?.depthMap else { return }

    CVPixelBufferLockBaseAddress(depthMap, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(depthMap, .readOnly) }

    let width = CVPixelBufferGetWidth(depthMap)
    let height = CVPixelBufferGetHeight(depthMap)
    guard let baseAddress = CVPixelBufferGetBaseAddress(depthMap) else { return }

    let floatBuffer = baseAddress.assumingMemoryBound(to: Float32.self)
    let centerIndex = (height / 2) * width + (width / 2)
    let centerDistanceMeters = Double(floatBuffer[centerIndex])

    finish(.success([
      "sensor": "ios-lidar-scenedepth",
      "width": width,
      "height": height,
      "centerDistanceMeters": centerDistanceMeters,
    ]))
  }

  func session(_ session: ARSession, didFailWithError error: Error) {
    finish(.failure(error))
  }
}
