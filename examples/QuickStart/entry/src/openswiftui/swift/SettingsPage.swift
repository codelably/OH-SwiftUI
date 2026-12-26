import OpenSwiftUICore

struct Profile: Encodable, Equatable {
    var name = ""
    var city = ""
    var largeText = false

    var nameLength: Int { name.count }
    var valid: Bool {
        !name.allSatisfy(\.isWhitespace) && nameLength <= 24 && city.count <= 24
    }
    var preview: String {
        [name, city].filter { !$0.allSatisfy(\.isWhitespace) }.joined(separator: " · ")
    }
}

// ArkUI owns composition, selection and focus. Swift only receives committed edits.
struct SettingsPage: View {
    @State private var draft = Profile()
    let actions: SettingsActions

    var body: some View {
        let _ = actions.connect($draft)
        Text(draft.preview).lineLimit(2)
    }
}
