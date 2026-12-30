import EventKit
import EventKitUI
import Capacitor

/// Opens the system's own "new event" sheet, filled in, over the app. The user picks the calendar and saves.
/// From iOS 17 the sheet runs outside the app and needs no permission; earlier versions ask for calendar access first.
@objc(CalendarPlugin)
public class CalendarPlugin: CAPPlugin, CAPBridgedPlugin, EKEventEditViewDelegate {
    public let identifier = "CalendarPlugin"
    public let jsName = "Calendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "add", returnType: CAPPluginReturnPromise)
    ]

    private let store = EKEventStore()

    /// Resolves with shown: false when the sheet cannot be opened, so the page can offer the event as a file instead.
    @objc func add(_ call: CAPPluginCall) {
        guard let title = call.getString("title"), let start = call.getDouble("start"), let end = call.getDouble("end") else {
            call.reject("Missing event details")
            return
        }
        let notes = call.getString("notes")
        let open = {
            DispatchQueue.main.async {
                guard let page = self.bridge?.viewController, page.presentedViewController == nil else {
                    call.resolve(["shown": false])
                    return
                }
                let event = EKEvent(eventStore: self.store)
                event.title = title
                event.notes = notes
                event.startDate = Date(timeIntervalSince1970: start / 1000)
                event.endDate = Date(timeIntervalSince1970: end / 1000)
                let sheet = EKEventEditViewController()
                sheet.eventStore = self.store
                sheet.event = event
                sheet.editViewDelegate = self
                page.present(sheet, animated: true) { call.resolve(["shown": true]) }
            }
        }
        if #available(iOS 17, *) {
            open()
        } else {
            store.requestAccess(to: .event) { granted, _ in
                if granted { open() } else { call.resolve(["shown": false]) }
            }
        }
    }

    public func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
        controller.dismiss(animated: true)
    }
}
