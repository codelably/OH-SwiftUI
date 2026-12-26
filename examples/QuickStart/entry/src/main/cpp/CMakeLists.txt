cmake_minimum_required(VERSION 3.16)
project(quickstart LANGUAGES CXX)

if(NOT OHOS_ARCH STREQUAL "arm64-v8a")
  message(FATAL_ERROR "QuickStart currently requires arm64-v8a")
endif()
find_program(NODE node NO_CMAKE_FIND_ROOT_PATH REQUIRED)
get_filename_component(ROOT "${CMAKE_CURRENT_SOURCE_DIR}/../../../../../.." ABSOLUTE)
set(OUTPUT "${CMAKE_LIBRARY_OUTPUT_DIRECTORY}")

# Run the same input checks for every native build. The driver caches the Swift
# module separately, so ArkTS-only edits do not rebuild the Swift library.
if(OHSWIFT_MODE STREQUAL "openswiftui")
  add_custom_target(swift_module
    COMMAND "${NODE}" "${ROOT}/toolchain/openswiftui/core.cjs" stage "${OUTPUT}"
    BYPRODUCTS "${OUTPUT}/libanswer.so" "${OUTPUT}/libswiftCore.so"
    VERBATIM)
else()
  add_custom_target(swift_module
    COMMAND "${NODE}" "${ROOT}/cli/oh-swift-ui.cjs" build --swift-only
            --mode "${OHSWIFT_MODE}" --native "${OHOS_SDK_NATIVE}"
            --out "${OUTPUT}" --work "${CMAKE_CURRENT_BINARY_DIR}/swift"
    BYPRODUCTS "${OUTPUT}/libanswer.so" "${OUTPUT}/libswiftCore.so"
    VERBATIM)
endif()

set(HOST "${ROOT}/kits/oh-swift-ui/src/main/cpp")
add_library(quickstart SHARED quickstart.cpp "${HOST}/counter.cpp" "${HOST}/counter_surface.cpp")
target_include_directories(quickstart PRIVATE "${HOST}")
if(OHSWIFT_MODE STREQUAL "openswiftui")
  target_compile_definitions(quickstart PRIVATE OH_OPEN_SWIFTUI)
endif()
target_compile_features(quickstart PRIVATE cxx_std_17)
set_target_properties(quickstart PROPERTIES BUILD_WITH_INSTALL_RPATH TRUE INSTALL_RPATH "$ORIGIN")
add_dependencies(quickstart swift_module)
target_link_libraries(quickstart PRIVATE libace_napi.z.so libace_ndk.z.so
  libnative_drawing.so libhilog_ndk.z.so "${OUTPUT}/libanswer.so")
