import Foundation
import Capacitor
import CoreMotion

/// The phone's direction from CoreMotion, sent to the web page as the same alpha/beta/gamma angles a
/// DeviceOrientationEvent carries. Unlike the web events, it needs no tap to start: iOS lets an app read its own
/// motion sensors without asking, while web pages (this app's included) must ask from a tap on every launch.
/// The heading is measured from magnetic north; the page turns it into true north as it does for the web events.
@objc(MotionPlugin)
public class MotionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MotionPlugin"
    public let jsName = "Motion"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private let manager = CMMotionManager()
    /// Whether CoreMotion's rotation matrix turns phone coordinates into world ones (true) or the reverse (false).
    /// Worked out from the gravity reading, which is in phone coordinates, and kept once a reading shows it clearly.
    private var deviceToWorld: Bool?

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.manager.isDeviceMotionAvailable else { call.resolve(["ok": false]); return }
            let north = CMMotionManager.availableAttitudeReferenceFrames().contains(.xMagneticNorthZVertical)
            let frame: CMAttitudeReferenceFrame = north ? .xMagneticNorthZVertical : .xArbitraryCorrectedZVertical
            self.manager.stopDeviceMotionUpdates()
            self.manager.deviceMotionUpdateInterval = 1.0 / 60.0
            self.manager.startDeviceMotionUpdates(using: frame, to: .main) { [weak self] motion, _ in
                guard let self = self, let motion = motion else { return }
                if let angles = self.angles(motion) {
                    self.notifyListeners("orientation", data: ["alpha": angles.0, "beta": angles.1, "gamma": angles.2, "absolute": north])
                }
            }
            call.resolve(["ok": true, "absolute": north])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.manager.stopDeviceMotionUpdates(); call.resolve() }
    }

    /// alpha, beta, gamma in degrees, as defined for DeviceOrientationEvent (Z-X'-Y' angles of the phone in an
    /// east-north-up world, alpha 0 with the top of the phone to the north).
    private func angles(_ motion: CMDeviceMotion) -> (Double, Double, Double)? {
        let m = motion.attitude.rotationMatrix, g = motion.gravity
        let a = [[m.m11, m.m12, m.m13], [m.m21, m.m22, m.m23], [m.m31, m.m32, m.m33]]
        // "Up" seen from the phone is minus gravity. It is the matrix's last row if the matrix turns phone into world
        // coordinates, its last column if it turns world into phone coordinates.
        let errRow = hypot3(g.x + a[2][0], g.y + a[2][1], g.z + a[2][2])
        let errCol = hypot3(g.x + a[0][2], g.y + a[1][2], g.z + a[2][2])
        if deviceToWorld == nil && abs(errRow - errCol) > 0.3 { deviceToWorld = errRow < errCol }
        let rowWise = deviceToWorld ?? (errRow <= errCol)
        let d: [[Double]] = rowWise ? a : (0..<3).map { i in (0..<3).map { j in a[j][i] } }
        // CoreMotion's world: x north, y west, z up. The web's: x east, y north, z up.
        let r = [[-d[1][0], -d[1][1], -d[1][2]], d[0], d[2]]
        guard abs(r[2][2]) > 1e-9 || abs(r[2][0]) > 1e-9 else { return nil }
        let gamma = abs(r[2][2]) > 1e-9 ? atan(-r[2][0] / r[2][2]) : -Double.pi / 2
        let cg = cos(gamma)
        let cb = abs(cg) > 1e-6 ? r[2][2] / cg : -r[2][0] / sin(gamma)
        let beta = atan2(r[2][1], cb)
        let s: Double = cb >= 0 ? 1 : -1
        var alpha = atan2(-r[0][1] * s, r[1][1] * s) * 180 / Double.pi
        if alpha < 0 { alpha += 360 }
        return (alpha, beta * 180 / Double.pi, gamma * 180 / Double.pi)
    }

    private func hypot3(_ x: Double, _ y: Double, _ z: Double) -> Double { (x * x + y * y + z * z).squareRoot() }
}
