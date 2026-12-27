import WidgetKit
import SwiftUI
import UIKit

struct Pick: Decodable {
    let start, end: Double
    let label, title, detail, id, image: String
}
struct Picks: Decodable {
    let list: [Pick]
    let rtl: Bool
    let empty: String
}
struct Entry: TimelineEntry {
    let date: Date
    let pick: Pick?
    let rtl: Bool
    let empty: String
}
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), pick: nil, rtl: false, empty: "Starloom")
    }
    func entries() -> [Entry] {
        let now = Date()
        guard let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.app.starloom.skymap"),
              let data = try? Data(contentsOf: root.appendingPathComponent("night.json")),
              let picks = try? JSONDecoder().decode(Picks.self, from: data) else {
            return [Entry(date: now, pick: nil, rtl: false, empty: "Starloom")]
        }
        let ms = now.timeIntervalSince1970 * 1000
        let changes = Set(picks.list.flatMap { [$0.start, $0.end] }.filter { $0 > ms })
        return ([ms] + changes.sorted()).map { time in
            Entry(date: Date(timeIntervalSince1970: time / 1000),
                  pick: picks.list.first { $0.start <= time && time < $0.end },
                  rtl: picks.rtl, empty: picks.empty)
        }
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(entries()[0])
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: entries(), policy: .never))
    }
}
struct NightView: View {
    @Environment(\.widgetFamily) var size
    let entry: Entry
    let background = LinearGradient(colors: [Color(red: 0.13, green: 0.2, blue: 0.36),Color(red: 0.02, green: 0.04, blue: 0.12)], startPoint: .topLeading, endPoint: .bottomTrailing)
    var content: some View {
        let p = entry.pick
        return HStack {
            if size == .systemMedium {
                if let data = Data(base64Encoded: p?.image ?? ""), let image = UIImage(data: data) {
                    Image(uiImage: image).resizable().scaledToFit().frame(width: 84)
                } else {
                    Image(systemName: "sparkles").font(.largeTitle).foregroundColor(.yellow)
                }
            }
            VStack(alignment: .leading, spacing: 6) {
                Text("✦ " + (p?.label ?? "Starloom")).font(.caption).foregroundColor(Color(red: 1, green: 0.85, blue: 0.58))
                Text(p?.title ?? entry.empty).font(.headline).lineLimit(2)
                Text(p?.detail ?? "").font(.caption).lineLimit(3)
            }.minimumScaleFactor(0.75)
        }
        .foregroundColor(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .environment(\.layoutDirection, entry.rtl ? .rightToLeft : .leftToRight)
        .widgetURL(URL(string: "starloom://sky?id=" + (p?.id ?? "")))
    }
    var body: some View {
        if #available(iOS 17, *) {
            content.containerBackground(for: .widget) { background }
        } else {
            content.padding().background(background)
        }
    }
}
@main struct NightWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "StarloomNight", provider: Provider()) { NightView(entry: $0) }
            .configurationDisplayName("Starloom")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
