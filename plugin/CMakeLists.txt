# Sine Grand as a plug-in: VST3 on Windows and macOS, Audio Unit on macOS.
#   git clone --depth 1 https://github.com/iPlug2/iPlug2
#   cd iPlug2/Dependencies/IPlug && ./download-vst3-sdk.sh v3.8.1_build_84
#   cmake -S plugin -B build/plugin -DIPLUG2_DIR=<path to iPlug2>
#   cmake --build build/plugin --config Release
cmake_minimum_required(VERSION 3.18)
project(SineGrand VERSION 1.1.0)
set(IPLUG2_DIR "" CACHE PATH "where iPlug2 is")
if(NOT EXISTS "${IPLUG2_DIR}/iPlug2.cmake")
  message(FATAL_ERROR "Tell me where iPlug2 is: -DIPLUG2_DIR=<path>")
endif()
include(${IPLUG2_DIR}/iPlug2.cmake)
find_package(iPlug2 REQUIRED)
find_package(Python3 REQUIRED COMPONENTS Interpreter)
if(APPLE)                                                   # a few faults of iPlug2 that only show on a Mac, each explained in the patch
  file(STRINGS ${IPLUG2_DIR}/IPlug/AUv2/IPlugAU.cpp mended REGEX "SineGrand:")
  if(NOT mended)
    message(FATAL_ERROR "Mend iPlug2 first: git -C ${IPLUG2_DIR} apply ${CMAKE_CURRENT_SOURCE_DIR}/iplug2-mac.patch")
  endif()
endif()

# The numbers and the window become part of the program, so the plug-in has no loose files
set(made ${CMAKE_CURRENT_BINARY_DIR}/made)
set(root ${CMAKE_CURRENT_SOURCE_DIR}/..)
file(MAKE_DIRECTORY ${made})
file(GLOB ui CONFIGURE_DEPENDS ${root}/ui/*)
set(banks ${root}/data/salamander.bin ${root}/data/steinway-near.bin ${root}/data/steinway-far.bin)      # in the order of PIANOS in engine/settings.js
set(numbers "")
set(i 0)
foreach(file ${banks})
  add_custom_command(OUTPUT ${made}/numbers${i}.cpp DEPENDS ${file} embed.cmake
    COMMAND ${CMAKE_COMMAND} -DIN=${file} -DOUT=${made}/numbers${i}.cpp -DNAME=Numbers${i} -P ${CMAKE_CURRENT_SOURCE_DIR}/embed.cmake)
  list(APPEND numbers ${made}/numbers${i}.cpp)
  math(EXPR i "${i} + 1")
endforeach()
add_custom_command(OUTPUT ${made}/page_data.cpp DEPENDS ${ui} ${root}/engine/settings.js ${root}/tools/build.py embed.cmake
  COMMAND ${Python3_EXECUTABLE} ${root}/tools/build.py --plugin ${made}/page.html
  COMMAND ${CMAKE_COMMAND} -DIN=${made}/page.html -DOUT=${made}/page_data.cpp -DNAME=Page -P ${CMAKE_CURRENT_SOURCE_DIR}/embed.cmake)

iplug_add_plugin(${PROJECT_NAME}
  SOURCES SineGrand.cpp SineGrand.h engine.h engine.cpp effects.h effects.cpp settings.h numbers.cpp kernel.h ${numbers} ${made}/page_data.cpp
  FORMATS VST3 AU
  UI WEBVIEW
  DEFINES VST3_NUM_MIDI_IN_CHANS=16 VST3_NUM_CC_CHANS=16 RESULT_DIAGNOSTICS_LEVEL=0   # no folder names of this computer in the program; notes and pedal on any MIDI channel
)

# iPlug2 lets every plug-in in every program share one folder for its window, and WebView2 refuses to open a second one there with other start options. See windowFolder in SineGrand.cpp
if(WIN32)
  set_source_files_properties(${IPLUG_DIR}/Extras/WebView/IPlugWebView_win.cpp PROPERTIES COMPILE_DEFINITIONS WebViewCachePath=SineGrandWindowFolder)
endif()

# On Linux plug-ins often share one process with the DAW and its libraries: show only the three names that a DAW asks for, so that nothing of ours is mixed up with theirs.
# nodelete: GTK and WebKit cannot be taken out of a running program, so the plug-in stays in memory until the DAW ends
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
  file(WRITE ${made}/names.map "{ global: GetPluginFactory; ModuleEntry; ModuleExit; local: *; };\n")
  target_link_options(${PROJECT_NAME}-vst3 PRIVATE -Wl,--version-script=${made}/names.map -Wl,-z,nodelete -Wl,--as-needed -s)
endif()

# Offline checks of the engine alone, see test/render.cpp
add_executable(render EXCLUDE_FROM_ALL test/render.cpp engine.cpp effects.cpp numbers.cpp ${numbers})
target_compile_features(render PRIVATE cxx_std_17)

# A small plug-in host for the checks, see test/host.cpp
set(sdk ${IPLUG2_DIR}/Dependencies/IPlug/VST3_SDK)
set(vst ${sdk}/public.sdk/source/vst)
if(WIN32)
  set(system ${vst}/hosting/module_win32.cpp ${sdk}/public.sdk/source/common/threadchecker_win32.cpp)
elseif(APPLE)
  set(system ${vst}/hosting/module_mac.mm ${sdk}/public.sdk/source/common/threadchecker_mac.mm)
  set_source_files_properties(${vst}/hosting/module_mac.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
else()
  set(system ${vst}/hosting/module_linux.cpp ${sdk}/public.sdk/source/common/threadchecker_linux.cpp)
endif()
set(parts engine.cpp effects.cpp numbers.cpp ${numbers} ${system}
  ${vst}/hosting/eventlist.cpp ${vst}/hosting/hostclasses.cpp ${vst}/hosting/module.cpp ${vst}/hosting/parameterchanges.cpp
  ${vst}/hosting/plugprovider.cpp ${vst}/hosting/pluginterfacesupport.cpp ${vst}/hosting/processdata.cpp ${vst}/hosting/connectionproxy.cpp
  ${vst}/utility/stringconvert.cpp ${vst}/vstinitiids.cpp ${sdk}/public.sdk/source/common/memorystream.cpp
  ${sdk}/public.sdk/source/common/commonstringconvert.cpp ${sdk}/public.sdk/source/common/commoniids.cpp ${sdk}/pluginterfaces/base/coreiids.cpp
  ${sdk}/pluginterfaces/base/funknown.cpp ${sdk}/pluginterfaces/base/ustring.cpp ${sdk}/base/source/fobject.cpp ${sdk}/base/source/fstring.cpp
  ${sdk}/base/source/fdebug.cpp ${sdk}/base/source/updatehandler.cpp ${sdk}/base/source/baseiids.cpp ${sdk}/base/thread/source/flock.cpp)
add_executable(host EXCLUDE_FROM_ALL test/host.cpp ${parts})
target_compile_features(host PRIVATE cxx_std_17)
target_include_directories(host PRIVATE ${sdk})
target_compile_definitions(host PRIVATE RELEASE)
if(WIN32)
  target_compile_definitions(host PRIVATE NOMINMAX _CRT_SECURE_NO_WARNINGS _SILENCE_ALL_CXX17_DEPRECATION_WARNINGS)
  target_link_libraries(host PRIVATE ole32 shell32 user32 gdi32 uuid)
elseif(APPLE)
  target_link_libraries(host PRIVATE "-framework Cocoa")
  # The Audio Unit and its window, and the window of the VST3, see test/au.mm and test/vst3.mm
  add_executable(au EXCLUDE_FROM_ALL test/au.mm)
  add_executable(vst3window EXCLUDE_FROM_ALL test/vst3.mm ${parts})
  target_include_directories(vst3window PRIVATE ${sdk})
  target_compile_definitions(vst3window PRIVATE RELEASE)
  foreach(check au vst3window)
    target_compile_features(${check} PRIVATE cxx_std_17)
    set_source_files_properties(test/au.mm test/vst3.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
    target_link_libraries(${check} PRIVATE "-framework Cocoa" "-framework AudioToolbox" "-framework CoreAudio" "-framework WebKit" "-framework CoreAudioKit")
  endforeach()
else()
  find_package(X11 REQUIRED COMPONENTS Xtst)
  target_include_directories(host PRIVATE ${WEBKITGTK_INCLUDE_DIRS})
  target_link_libraries(host PRIVATE X11::X11 X11::Xtst ${CMAKE_DL_LIBS} pthread)
endif()
