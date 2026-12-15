import UIKit
import Capacitor

/// The app's web view, with the plugins that live in the app itself rather than in a package.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MotionPlugin())
    }
}
