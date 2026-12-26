# Third-party notices

The [MIT license](LICENSE) covers original OH-SwiftUI code. The offline CLI also includes the following third-party software under its own terms. License texts are bundled in [licenses](licenses/).

## Windows compiler

- The Swift 6.0.3 Windows x64 frontend, Swift runtime and SwiftSyntax libraries come from the [Swift release](https://www.swift.org/install/windows/). See [Swift](licenses/Swift.txt) and [SwiftSyntax](licenses/SwiftSyntax.txt). Copyright Apple Inc. and the Swift project authors.
- The compiler uses [LLVM and Clang](licenses/LLVM.txt), [cmark-gfm](licenses/cmark-gfm.txt) and [zlib](licenses/Zlib.txt). Only the frontend and its required non-system DLLs are included.
- The Microsoft Visual C++ runtime and the HarmonyOS SDK are supplied separately by the developer.

## OHOS target and page SDK

- The ARM64 target modules, compatibility headers, runtime libraries and startup object are selected from [swift-toolchain-ohos 6.0.3-ohos.1](https://atomgit.com/gcw_hL6s3dcK/swift-toolchain-ohos/releases/tag/payload-6.0.3-ohos.1). See its [license](licenses/OHOS-LICENSE.txt) and [notice](licenses/OHOS-NOTICE.txt). The build normalizes nonportable library search paths to `$ORIGIN`.
- The runtime includes [Swift](licenses/Swift.txt), [Foundation](licenses/Foundation.txt), [Swift Foundation](licenses/SwiftFoundation.txt), [libdispatch and BlocksRuntime](licenses/libdispatch.txt), [Foundation ICU](licenses/ICU.txt) and [Unicode ICU data and notices](licenses/Unicode.txt).
- The page SDK includes [OpenSwiftUI](licenses/OpenSwiftUI.txt), [Compute](licenses/Compute.txt), [OpenAttributeGraph](licenses/OpenAttributeGraph.txt), [OpenCombine](licenses/OpenCombine.txt), [OpenCoreGraphics](licenses/OpenCoreGraphics.txt), [OpenObservation](licenses/OpenObservation.txt), [OpenRenderBox](licenses/OpenRenderBox.txt), [Swift runtime headers](licenses/SwiftRuntimeHeaders.txt) and [Swift Logging 1.6.2](licenses/swift-log-1.6.2.txt). The SDK includes OHOS adaptations for rendering, module imports and compiler compatibility.

The pinned source revisions and build-time adaptations are recorded in the [toolchain directory](https://github.com/codelably/OH-SwiftUI/tree/master/toolchain/openswiftui). Keep the applicable copyright and license notices with redistributed components.
