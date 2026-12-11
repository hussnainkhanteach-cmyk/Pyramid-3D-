cmake_minimum_required(VERSION 3.21)
project(MiniForge3D LANGUAGES CXX)
if(NOT WIN32)
  message(FATAL_ERROR "MiniForge 3D desktop can only be built on Windows.")
endif()
set(WEBVIEW2_SDK_DIR "" CACHE PATH "Root directory of the Microsoft.Web.WebView2 NuGet package")
set(WEB_ASSETS_DIR "" CACHE PATH "Directory containing the built Angular browser application")
if(NOT EXISTS "${WEBVIEW2_SDK_DIR}/build/native/include/WebView2.h")
  message(FATAL_ERROR "Set WEBVIEW2_SDK_DIR to an extracted Microsoft.Web.WebView2 NuGet package.")
endif()
if(NOT EXISTS "${WEB_ASSETS_DIR}/index.html")
  message(FATAL_ERROR "Set WEB_ASSETS_DIR to the built browser output containing index.html.")
endif()
if(CMAKE_SIZEOF_VOID_P EQUAL 8)
  set(WEBVIEW2_ARCH x64)
else()
  set(WEBVIEW2_ARCH x86)
endif()
set(WEBVIEW2_LOADER "${WEBVIEW2_SDK_DIR}/build/native/${WEBVIEW2_ARCH}/WebView2LoaderStatic.lib")
if(NOT EXISTS "${WEBVIEW2_LOADER}")
  message(FATAL_ERROR "WebView2 loader library not found: ${WEBVIEW2_LOADER}")
endif()
add_executable(MiniForge3D WIN32 src/main.cpp)
target_compile_features(MiniForge3D PRIVATE cxx_std_17)
target_compile_definitions(MiniForge3D PRIVATE UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)
target_include_directories(MiniForge3D PRIVATE "${WEBVIEW2_SDK_DIR}/build/native/include")
target_link_libraries(MiniForge3D PRIVATE "${WEBVIEW2_LOADER}" ole32 shell32 user32)
add_custom_command(
  TARGET MiniForge3D POST_BUILD
  COMMAND "${CMAKE_COMMAND}" -E copy_directory
    "${WEB_ASSETS_DIR}"
    "$<TARGET_FILE_DIR:MiniForge3D>/web"
  VERBATIM
)
