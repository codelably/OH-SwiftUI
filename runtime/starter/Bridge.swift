// Keep the C entry point independent of the application code.
@_cdecl("ohswiftui_answer")
public func exportedAnswer() -> Int32 {
    answer()
}
