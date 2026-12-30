cmake_minimum_required(VERSION 3.16)
project(oh_swift_ui LANGUAGES CXX)
if(NOT OHOS_ARCH STREQUAL "arm64-v8a")
  message(FATAL_ERROR "OH-SwiftUI requires arm64-v8a")
endif()

string(TOLOWER "${CMAKE_BUILD_TYPE}" variant)
set(swift "${CMAKE_CURRENT_LIST_DIR}/../../../../build/swift/source/${variant}/${OHOS_ARCH}")
set(out "${CMAKE_LIBRARY_OUTPUT_DIRECTORY}")
# The Hvigor task validates inputs first. Copy only when the library changed.
add_custom_target(oh_swift_ui_stage
  COMMAND "${CMAKE_COMMAND}" -Dswift=${swift} -Dout=${out} -P "${CMAKE_CURRENT_LIST_DIR}/stage.cmake"
  BYPRODUCTS "${out}/libanswer.so" "${out}/libswiftCore.so"
  VERBATIM)
add_library(oh_swift_ui SHARED bridge.cpp counter.cpp counter_surface.cpp)
if(EXISTS "${CMAKE_CURRENT_LIST_DIR}/counter_frame.h")
  target_compile_definitions(oh_swift_ui PRIVATE OH_OPEN_SWIFTUI OH_SWIFT_PAGE)
  target_link_libraries(oh_swift_ui PRIVATE libEGL.so libuv.so libimage_source.so libpixelmap.so)
endif()
add_dependencies(oh_swift_ui oh_swift_ui_stage)
target_compile_features(oh_swift_ui PRIVATE cxx_std_17)
set_target_properties(oh_swift_ui PROPERTIES BUILD_WITH_INSTALL_RPATH TRUE INSTALL_RPATH "$ORIGIN")
target_link_libraries(oh_swift_ui PRIVATE libace_napi.z.so libace_ndk.z.so
  libnative_drawing.so libhilog_ndk.z.so "${out}/libanswer.so")
